/* rc.84 terms recovery: consent UI payload + re-confirmation, single-point
 * terms gate (all router modes/modalities), seeding/consent hardening. */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert';
import { signedInHome } from './local-session.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const HUB2 = require(path.join(ROOT, 'src/hub2.js'));
const R2 = require(path.join(ROOT, 'src/router2.js'));
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const C = require(path.join(ROOT, 'src/core.js'));
const { buildHubData } = require(path.join(ROOT, 'src/redesign-data.js'));

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); }
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika84terms-'));
const now = () => new Date().toISOString();
const addProvider = (db, id, name, url = 'https://example.com/v1', flag = 0) =>
  db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,?,?)').run(id, name || id, url, 'openai-compat', flag, now());

/* ---------------- unit: seeding / consent ---------------- */
{
  const db = openDb(path.join(tmp, 'unit.db'));
  HUB2.ensureSchema(db);
  addProvider(db, 'groq', 'Groq', 'https://api.groq.com/openai/v1', 1);
  addProvider(db, 'cerebras', 'Cerebras', 'https://api.cerebras.ai/v1', 1);
  // rc.49 auto-carried approval for groq; real owner approval for cerebras.
  db.prepare("INSERT INTO hub_provider_terms VALUES('groq','approved',1,?,'owner','Carried from existing terms_reviewed flag',?)").run(now(), now());
  HUB2.approveTerms(db, 'cerebras', true, 'owner');

  await test('seedTerms one-time migration invalidates auto-carried only, never zeroes others', () => {
    HUB2.seedTerms(db);
    assert.equal(HUB2.termsOf(db, 'groq').approved_internal, 0);
    assert.equal(db.prepare("SELECT terms_reviewed FROM providers WHERE id='groq'").get().terms_reviewed, 0);
    assert.equal(HUB2.termsOf(db, 'cerebras').approved_internal, 1);
    assert.equal(db.prepare("SELECT terms_reviewed FROM providers WHERE id='cerebras'").get().terms_reviewed, 1);
    assert.ok(db.prepare('SELECT v FROM settings WHERE k=?').get(HUB2.TERMS_SEED_MIGRATION_KEY));
    // Repeated seeding / listing / restart schema must not zero the flag or approval.
    HUB2.seedTerms(db); HUB2.termsList(db); HUB2.ensureSchema(db);
    assert.equal(HUB2.termsOf(db, 'cerebras').approved_internal, 1);
    assert.equal(db.prepare("SELECT terms_reviewed FROM providers WHERE id='cerebras'").get().terms_reviewed, 1);
  });

  await test('approveTerms validates provider exists + boolean', () => {
    assert.throws(() => HUB2.approveTerms(db, 'nope', true, 'owner'), /Provider not found/);
    assert.throws(() => HUB2.approveTerms(db, 'groq', 'yes', 'owner'), /must be true or false/);
    assert.equal(db.prepare("SELECT COUNT(*)c FROM hub_provider_terms WHERE provider_id='nope'").get().c, 0);
  });

  await test('re-confirmation lists only existing unapproved six, Groq excluded, approves nothing by reading', () => {
    addProvider(db, 'mistral', 'Mistral');
    const r = HUB2.termsReconfirmation(db);
    assert.equal(r.show, true);
    assert.equal(r.provenance_date, '2026-12-23');
    assert.deepEqual(r.providers.map(p => p.id), ['mistral']); // cerebras approved; others absent; groq never
    assert.equal(HUB2.termsOf(db, 'mistral').approved_internal, 0);
    assert.throws(() => HUB2.reconfirmTerms(db, ['groq'], 'owner'), /not in the 2026-12-23 approval/);
    assert.throws(() => HUB2.reconfirmTerms(db, ['openrouter'], 'owner'), /Provider not found/);
    assert.equal(HUB2.termsOf(db, 'mistral').approved_internal, 0); // failed bulk approved nothing
    HUB2.reconfirmTerms(db, ['mistral'], 'owner');
    assert.equal(HUB2.termsOf(db, 'mistral').approved_internal, 1);
    assert.match(HUB2.termsOf(db, 'mistral').notes, /re-confirmed the 2026-12-23/);
    assert.equal(HUB2.termsReconfirmation(db).show, false);
  });

  await test('base_url change flags re-confirm and suspends approval; same URL does not', () => {
    assert.equal(HUB2.flagTermsForBaseUrlChange(db, 'cerebras', 'https://api.cerebras.ai/v1', 'https://api.cerebras.ai/v1/'), false);
    assert.equal(HUB2.termsOf(db, 'cerebras').approved_internal, 1);
    assert.equal(HUB2.flagTermsForBaseUrlChange(db, 'cerebras', 'https://api.cerebras.ai/v1', 'https://other.example/v1'), true);
    const t = HUB2.termsOf(db, 'cerebras');
    assert.equal(t.approved_internal, 0);
    assert.equal(t.terms_class, 'needs_reconfirm');
    assert.equal(db.prepare("SELECT terms_reviewed FROM providers WHERE id='cerebras'").get().terms_reviewed, 0);
    assert.equal(HUB2.termsList(db).find(x => x.provider_id === 'cerebras').needs_reconfirm, true);
    // Never-approved provider: no flag needed, already public-only.
    assert.equal(HUB2.flagTermsForBaseUrlChange(db, 'groq', 'https://a/v1', 'https://b/v1'), false);
  });

  await test('clearTerms removes approvals (reset)', () => {
    assert.ok(HUB2.clearTerms(db) >= 1);
    assert.equal(db.prepare('SELECT COUNT(*)c FROM hub_provider_terms').get().c, 0);
  });
  db.close();
}

/* ---------------- unit: gate rule + router2 + HUB2.order ---------------- */
await test('termsAllows: public any, internal approved-or-local, confidential policy, restricted local', () => {
  const A = HUB2.termsAllows;
  assert.equal(A('public', {}), true);
  assert.equal(A('internal', {}), false);
  assert.equal(A('internal', { approved: true }), true);
  assert.equal(A('internal', { local: true }), true);
  assert.equal(A('confidential', { approved: true }), false); // default local-only
  assert.equal(A('confidential', { approved: true, confidentialRouting: 'approved_cloud' }), true);
  assert.equal(A('confidential', { confidentialRouting: 'approved_cloud' }), false);
  assert.equal(A('confidential', { local: true }), true);
  assert.equal(A('restricted', { approved: true, confidentialRouting: 'approved_cloud' }), false);
  assert.equal(A('restricted', { local: true }), true);
  assert.equal(A('secret-label', { approved: true }), false); // unknown -> confidential fail-closed
});

await test('router2 reject mirrors the gate', () => {
  const c = { id: 'x', approved: true, chat: true, canBill: false, hasKey: true };
  assert.equal(R2.reject(c, { classification: 'internal' }), 'TERMS_NOT_APPROVED');
  assert.equal(R2.reject({ ...c, termsApproved: true }, { classification: 'internal' }), null);
  assert.equal(R2.reject({ ...c, termsApproved: true }, { classification: 'restricted' }), 'PRIVACY');
  assert.equal(R2.reject({ ...c, termsApproved: true }, { classification: 'confidential' }), 'PRIVACY');
  assert.equal(R2.reject(c, { classification: 'confidential', confidentialRouting: 'approved_cloud' }), 'TERMS_NOT_APPROVED');
  assert.equal(R2.reject({ ...c, termsApproved: true }, { classification: 'confidential', confidentialRouting: 'approved_cloud' }), null);
  assert.equal(R2.reject(c, { classification: 'public' }), null);
  assert.equal(R2.reject({ ...c, local: true }, { classification: 'restricted' }), null);
});

{
  const db = openDb(path.join(tmp, 'order.db'));
  HUB2.ensureSchema(db);
  addProvider(db, 'cloud1'); addProvider(db, 'local1');
  HUB2.seedTerms(db);
  const m = (pid, cls) => ({ id: pid + '/m', provider_id: pid, upstream_id: 'm', capacity_class: cls, price_in: 0, price_out: 0, context_limit: 128000, capabilities: '{}', modality: 'chat' });
  const ctx = { reqModel: 'auto:free-first', profile: 'auto:free-first', body: {}, est: { tokens_in: 10, tokens_out: 10 }, overrides: {}, healthOf: () => ({ status: 'unknown' }), poolFor: () => null, ceilingUsd: 0, spentUsd: 0 };
  await test('HUB2.order gates internal/confidential/restricted, public passes', () => {
    assert.equal(HUB2.order(db, [m('cloud1', 'free')], { ...ctx, classification: 'internal' }).list.length, 0);
    assert.equal(HUB2.order(db, [m('cloud1', 'free')], { ...ctx, classification: 'public' }).list.length, 1);
    HUB2.approveTerms(db, 'cloud1', true, 'owner');
    assert.equal(HUB2.order(db, [m('cloud1', 'free')], { ...ctx, classification: 'internal' }).list.length, 1);
    assert.equal(HUB2.order(db, [m('cloud1', 'free')], { ...ctx, classification: 'confidential' }).list.length, 0);
    assert.equal(HUB2.order(db, [m('cloud1', 'free')], { ...ctx, classification: 'confidential', confidentialRouting: 'approved_cloud' }).list.length, 1);
    assert.equal(HUB2.order(db, [m('cloud1', 'free')], { ...ctx, classification: 'restricted', confidentialRouting: 'approved_cloud' }).list.length, 0);
    assert.equal(HUB2.order(db, [m('local1', 'local')], { ...ctx, classification: 'restricted' }).list.length, 1);
  });

  await test('redesign payload carries terms + re-confirmation, static pill gone, control wired', () => {
    addProvider(db, 'nvidia', 'NVIDIA NIM');
    HUB2.seedTerms(db);
    const data = buildHubData(db, 8317, () => null);
    const nv = data.seedProviders.find(p => p.id === 'nvidia');
    assert.equal(nv.terms.approved, false);
    assert.deepEqual(nv.terms.allowedClasses, ['public']);
    assert.equal(data.termsReconfirmation.show, true);
    assert.deepEqual(data.termsReconfirmation.providers.map(p => p.id), ['nvidia']);
    const overlays = fs.readFileSync(path.join(ROOT, 'public/redesign/app/40-overlays.js'), 'utf8');
    const views = fs.readFileSync(path.join(ROOT, 'public/redesign/app/10-views-core.js'), 'utf8');
    const events = fs.readFileSync(path.join(ROOT, 'public/redesign/app/60-events.js'), 'utf8');
    assert.ok(!overlays.includes('Standard traffic'));
    assert.ok(overlays.includes('Data terms approved for internal material'));
    assert.ok(overlays.includes('data-act="terms-approve"'));
    assert.ok(overlays.includes('data-act="terms-withdraw"'));
    assert.ok(views.includes('2026-12-23') || views.includes('provenance_date'));
    assert.ok(views.includes('Groq is not included'));
    assert.ok(views.includes('data-act="terms-reconfirm"'));
    assert.ok(events.includes('/api/providers/terms/reconfirm'));
    assert.ok(events.includes("'/terms'"));
  });
  db.close();
}

/* ---------------- integration: real hub, mock upstream ---------------- */
const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
let upstreamCalls = [];
const upstream = http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    let j = {}; try { j = JSON.parse(body || '{}'); } catch {}
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.url.endsWith('/models')) return send(200, { data: [{ id: 'chat1' }] });
    upstreamCalls.push({ url: req.url, model: j.model });
    if (req.url.includes('/embeddings')) return send(200, { data: [{ embedding: [0.1, 0.2] }], usage: { total_tokens: 3 } });
    if (req.url.includes('/images/')) return send(200, { data: [{ url: 'https://example.com/i.png' }] });
    return send(200, { choices: [{ message: { content: 'hello from ' + j.model } }], usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 } });
  });
});
await new Promise(r => upstream.listen(0, '127.0.0.1', r));
const up = `http://127.0.0.1:${upstream.address().port}/v1`;
{
  const db = openDb(path.join(data, 'nika.db'));
  const vkey = C.vaultKey(data);
  const key = (pid) => db.prepare("INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at) VALUES(?,?, 'main',?,'free',1,?,'[]',?,1,?)")
    .run(pid + '-key', pid, C.enc(vkey, 'test-key-123456'), now(), now(), now());
  const model = (id, pid, upId, cls, modality) => db.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,capabilities,approved,enabled,price_in,price_out,source,modality,created_at)
    VALUES(?,?,?,?,?,128000,?,1,1,0,0,'test',?,?)`)
    .run(id, pid, upId, upId, cls, JSON.stringify({ tools: true, json: true, modality }), modality, now());
  addProvider(db, 'cerebras', 'Cerebras', up); key('cerebras');
  model('cerebras/chat1', 'cerebras', 'chat1', 'free', 'chat');
  model('cerebras/embed1', 'cerebras', 'embed1', 'free', 'embeddings');
  model('cerebras/image1', 'cerebras', 'image1', 'free', 'image');
  addProvider(db, 'groq', 'Groq', up); key('groq');
  model('groq/chat1', 'groq', 'chat1', 'free', 'chat');
  db.prepare("INSERT INTO clients(id,name,kind,enabled,budget_usd,profile,created_at) VALUES('test-client','Test','external',1,0,'auto:free-first',?)").run(now());
  db.prepare("INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at) VALUES('tok1','test-client',?,'inference,models',0,?)").run(C.hash('nika_test_token'), now());
  const set = db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
  set.run('router_mode', 'legacy'); set.run('paid_ceiling_usd', '0');
  set.run('confidential_routing', 'local_only');
  set.run('watch_catalog', '0'); set.run('watch_provider_models', '0'); set.run('watch_official_pages', '0');
  set.run('health_probe_interval_min', '0');
  HUB2.ensureSchema(db); // cerebras+groq unapproved
  db.close();
}
const hubPort = 18484;
const hub = spawn(process.execPath, [path.join(ROOT, 'src/server.js')],
  { env: { ...process.env, NIKA_DATA: data, PORT: String(hubPort) }, stdio: ['ignore', 'pipe', 'pipe'] });
let hubLog = ''; hub.stdout.on('data', d => hubLog += d); hub.stderr.on('data', d => hubLog += d);
let cookie = '';
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${hubPort}/healthz`); if (r.ok) break; } catch {}
  await new Promise(r => setTimeout(r, 250));
}
{
  const home = await signedInHome(`http://127.0.0.1:${hubPort}`);
  cookie = home.consoleCookie || home.session || '';
  await test('served redesign carries re-confirmation + terms control, no Standard traffic', () => {
    assert.ok(home.html.includes('termsReconfirmation'), 'payload key');
    assert.ok(home.html.includes('Re-confirm your data-terms approval'));
    assert.ok(home.html.includes('Approve for internal material'));
    assert.ok(!home.html.includes('Standard traffic'));
    assert.ok(home.html.includes('Generate diagnostic bundle'), 'redesign Settings diagnostics button');
    assert.ok(home.html.includes('data-act="diagnostics-bundle"'));
  });
}
const api = async (method, p, body, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${hubPort}` + p, { method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
const chat = (classification, model = 'auto:free-first') => api('POST', '/v1/chat/completions',
  { model, messages: [{ role: 'user', content: 'hello there friend' }], nika: { classification } },
  { Authorization: 'Bearer nika_test_token' });

try {
  for (const mode of ['legacy', 'shadow', 'new']) {
    await test(`chat internal unapproved blocked in ${mode} mode, upstream untouched`, async () => {
      await api('POST', '/api/settings', { router_mode: mode });
      upstreamCalls = [];
      const r = await chat('internal');
      assert.equal(r.status, 403, JSON.stringify(r.json));
      assert.equal(r.json.error.code, 'provider_terms_not_approved');
      assert.match(r.json.error.message, /Configuration → Data terms → Approve for internal material/);
      assert.equal(upstreamCalls.length, 0);
    });
  }
  await test('chat public unapproved allowed; restricted approved-or-not local-only', async () => {
    upstreamCalls = [];
    const pub = await chat('public');
    assert.equal(pub.status, 200, JSON.stringify(pub.json));
    assert.ok(upstreamCalls.length >= 1);
    const res = await chat('restricted');
    assert.equal(res.status, 403);
    assert.equal(res.json.error.code, 'classification_blocked');
  });
  await test('embeddings + image modality + fusion internal unapproved blocked', async () => {
    upstreamCalls = [];
    const emb = await api('POST', '/v1/embeddings',
      { model: 'auto:free-first', input: 'hello', nika: { classification: 'internal' } },
      { Authorization: 'Bearer nika_test_token' });
    assert.equal(emb.status, 403, JSON.stringify(emb.json));
    assert.equal(emb.json.error.code, 'provider_terms_not_approved');
    const img = await api('POST', '/api/modalities/image/run',
      { prompt: 'a cat', classification: 'internal' });
    assert.equal(img.status, 403, JSON.stringify(img.json));
    assert.equal(img.json.error.code, 'provider_terms_not_approved');
    assert.match(img.json.error.message, /Data terms/);
    const fus = await api('POST', '/nika/v1/fusion',
      { prompt: 'hello', nika: { classification: 'internal' } },
      { Authorization: 'Bearer nika_test_token' });
    assert.equal(fus.status, 403, JSON.stringify(fus.json));
    assert.equal(upstreamCalls.length, 0);
  });
  await test('Quality Lab internal unapproved measures nothing, names the control', async () => {
    const suites = await api('GET', '/api/quality/compare');
    const suite = suites.json.suites[0];
    const r = await api('POST', `/api/quality/suites/${suite.id}/run`, { classification: 'internal' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.runs.length, 0);
    assert.match(r.json.note, /Data terms/);
  });
  await test('diagnostics bundle carries terms state + blocked eligibility, no secrets', async () => {
    const d = await api('GET', '/api/diagnostics/bundle');
    assert.equal(d.status, 200, JSON.stringify(d.json));
    const cere = d.json.providers_terms.find(x => x.id === 'cerebras');
    assert.equal(cere.approved_internal, 0);
    assert.ok(cere.approved_model_count >= 1);
    assert.deepEqual(d.json.terms_reconfirmation.providers.map(x => x.id), ['cerebras']);
    assert.ok(d.json.recent_blocked.some(x => String(x.error).startsWith('provider_terms_not_approved')));
    assert.ok(!JSON.stringify(d.json).includes('test-key-123456'));
  });
  await test('terms API validates boolean + provider exists', async () => {
    assert.equal((await api('POST', '/api/providers/cerebras/terms', {})).status, 400);
    assert.equal((await api('POST', '/api/providers/cerebras/terms', { approved_internal: 'yes' })).status, 400);
    assert.equal((await api('POST', '/api/providers/nope/terms', { approved_internal: true })).status, 404);
    const terms = await api('GET', '/api/providers/terms');
    assert.deepEqual(terms.json.reconfirmation.providers.map(p => p.id), ['cerebras']);
  });
  await test('re-confirm endpoint refuses Groq, approves listed cerebras in one call', async () => {
    const bad = await api('POST', '/api/providers/terms/reconfirm',
      { provider_ids: ['groq'], approved_internal: true });
    assert.equal(bad.status, 400);
    const ok = await api('POST', '/api/providers/terms/reconfirm',
      { provider_ids: ['cerebras'], approved_internal: true });
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.equal(ok.json.reconfirmation.show, false);
    const r = await chat('internal');
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.nika.provider, 'cerebras'); // groq still unapproved, never used for internal
  });
  await test('confidential: local-only default blocks approved cloud; approved_cloud allows approved, not unapproved', async () => {
    let r = await chat('confidential');
    assert.equal(r.status, 403);
    await api('POST', '/api/settings', { confidential_routing: 'approved_cloud' });
    r = await chat('confidential');
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.nika.provider, 'cerebras');
    // Withdraw -> confidential-cloud and internal both blocked again.
    const w = await api('POST', '/api/providers/cerebras/terms', { approved_internal: false });
    assert.equal(w.status, 200);
    r = await chat('confidential');
    assert.equal(r.status, 403);
    assert.equal(r.json.error.code, 'provider_terms_not_approved');
    r = await chat('restricted');
    assert.equal(r.status, 403);
    await api('POST', '/api/settings', { confidential_routing: 'local_only' });
  });
  await test('connect/upsert does not zero terms_reviewed; base_url change flags re-confirm', async () => {
    await api('POST', '/api/providers/cerebras/terms', { approved_internal: true });
    // Re-add same provider same URL via /api/providers (upsert path).
    await api('POST', '/api/providers', { id: 'cerebras', name: 'Cerebras', base_url: up });
    let terms = await api('GET', '/api/providers/terms');
    assert.equal(terms.json.terms.find(t => t.provider_id === 'cerebras').approved_internal, true);
    // Endpoint change suspends + flags.
    await api('POST', '/api/providers', { id: 'cerebras', name: 'Cerebras', base_url: up + '-moved' });
    terms = await api('GET', '/api/providers/terms');
    const t = terms.json.terms.find(x => x.provider_id === 'cerebras');
    assert.equal(t.approved_internal, false);
    assert.equal(t.needs_reconfirm, true);
    const r = await chat('internal');
    assert.equal(r.status, 403);
  });
  await test('reset connections clears approvals (no resurrection)', async () => {
    await api('POST', '/api/providers/cerebras/terms', { approved_internal: true });
    const r = await api('POST', '/api/reset-scope', { scope: 'connections', confirm: 'RESET CONNECTIONS' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const terms = await api('GET', '/api/providers/terms');
    assert.equal(terms.json.terms.filter(t => t.approved_internal).length, 0);
    assert.equal(terms.json.reconfirmation.show, false); // providers gone
  });
} finally {
  hub.kill('SIGKILL');
  upstream.close();
  if (fail) console.log('\nHUB LOG TAIL\n' + hubLog.slice(-2000));
}
console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
