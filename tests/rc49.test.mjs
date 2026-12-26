/* NIKA AI HUB rc.49 — T1-T22 + integration tests (actual runs, mock upstream).
 * T1,T2,T3,T5,T7,T8,T9,T11,T13,T14,T16 live in the router2 suite and
 * B1-B10 in the brain suite; this file covers T4,T6,T10,T12,T15,T17-T22
 * plus rc.49 integration (exact pin, terms gate, shadow, notifications,
 * update dismiss, Brain pause, capacity Unknown, per-minute labels). */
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
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const C = require(path.join(ROOT, 'src/core.js'));

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); }
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika49-'));
const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });

/* ---------- unit: buckets / leases / terms ---------- */
const db = openDb(path.join(tmp, 'unit.db'));
HUB2.ensureSchema(db);
db.prepare("INSERT INTO providers VALUES('p1','P1','https://example.com/v1','openai-compat',1,0,?)").run(new Date().toISOString());
HUB2.seedTerms(db);

await test('T4 one slot, 50 concurrent reserves -> exactly one lease', () => {
  HUB2.upsertBucket(db, { id: 't4', provider_id: 'p1', kind: 'requests_per_minute', limit_v: 1, window: 'minute', source: 'test' });
  let ok = 0;
  for (let i = 0; i < 50; i++) {
    const r = HUB2.reserve(db, { id: 'p1/m', provider_id: 'p1' }, { tokens_in: 10, tokens_out: 10 }, 'r' + i);
    if (r.ok) ok++;
  }
  assert.equal(ok, 1);
  const b = HUB2.bucketView(db.prepare("SELECT * FROM hub_quota_buckets WHERE id='t4'").get());
  assert.equal(b.label, 'requests per minute');
  assert.equal(b.remaining, 0);
});
await test('T15 neurons bucket full -> BUCKET_FULL with neurons/day label', () => {
  HUB2.upsertBucket(db, { id: 't15', provider_id: 'cloudflare', kind: 'neurons_per_day', limit_v: 100, window: 'day', source: 'test' });
  const r = HUB2.reserve(db, { id: 'cloudflare/m', provider_id: 'cloudflare' }, { tokens_in: 1000, tokens_out: 1000 }, 'r15');
  assert.equal(r.ok, false); assert.equal(r.reason, 'BUCKET_FULL');
  assert.equal(r.bucket.label, 'neurons per day');
});
await test('T17 restart releases stale leases, reserved back to 0', () => {
  const before = db.prepare("SELECT reserved FROM hub_quota_buckets WHERE id='t4'").get().reserved;
  assert.equal(before, 1);
  const out = HUB2.ensureSchema(db); // simulates restart recovery
  assert.ok(out.staleLeasesReleased >= 1);
  assert.equal(db.prepare("SELECT reserved FROM hub_quota_buckets WHERE id='t4'").get().reserved, 0);
});
await test('T6 limited-time with positive price can bill -> paid lane, $0 excludes', () => {
  const m = { id: 'p1/ltd', provider_id: 'p1', upstream_id: 'ltd', capacity_class: 'limited_time_paid', price_in: 0.5, price_out: 1, context_limit: 128000, capabilities: '{}' };
  const cand = HUB2.buildCandidate(db, m, { overrides: {}, healthOf: () => ({ status: 'unknown' }), poolFor: () => null });
  assert.equal(cand.canBill, true);
  assert.equal(HUB2.R2.laneOf(cand), 'paid');
  const o = HUB2.order(db, [m], { classification: 'public', reqModel: 'auto:free-first', profile: 'auto:free-first', body: {}, est: { tokens_in: 100, tokens_out: 100 }, overrides: {}, healthOf: () => ({ status: 'unknown' }), poolFor: () => null, ceilingUsd: 0, spentUsd: 0 });
  assert.equal(o.list.length, 0);
});
await test('T10 excluded model stays excluded after sync/restart', () => {
  const m = { id: 'p1/free', provider_id: 'p1', upstream_id: 'free', capacity_class: 'free', price_in: 0, price_out: 0, context_limit: 128000, capabilities: '{}' };
  HUB2.ensureSchema(db); HUB2.syncBuckets(db);
  const o = HUB2.order(db, [m], { classification: 'public', reqModel: 'auto:free-first', profile: 'auto:free-first', body: {}, est: { tokens_in: 10, tokens_out: 10 }, overrides: { 'p1/free': 'exclude' }, healthOf: () => ({ status: 'unknown' }), poolFor: () => null, ceilingUsd: 0, spentUsd: 0 });
  assert.equal(o.list.length, 0);
  assert.equal(o.rejected[0].reason, 'USER_EXCLUDED');
});
await test('terms: unapproved provider is public-only until owner approves', () => {
  assert.equal(HUB2.termsOf(db, 'p1').approved_internal, 0);
  const m = { id: 'p1/free', provider_id: 'p1', upstream_id: 'free', capacity_class: 'free', price_in: 0, price_out: 0, context_limit: 128000, capabilities: '{}' };
  const ctx = { reqModel: 'auto:free-first', profile: 'auto:free-first', body: {}, est: { tokens_in: 10, tokens_out: 10 }, overrides: {}, healthOf: () => ({ status: 'unknown' }), poolFor: () => null, ceilingUsd: 0, spentUsd: 0 };
  assert.equal(HUB2.order(db, [m], { ...ctx, classification: 'internal' }).list.length, 0);
  assert.equal(HUB2.order(db, [m], { ...ctx, classification: 'public' }).list.length, 1);
  HUB2.approveTerms(db, 'p1', true, 'owner');
  assert.equal(HUB2.order(db, [m], { ...ctx, classification: 'internal' }).list.length, 1);
});
await test('capacity Unknown is labelled Unknown, never null%', () => {
  const v = HUB2.bucketView({ id: 'x', kind: 'tokens', limit_v: null, used: 0, reserved: 0 });
  assert.equal(v.remaining_label, 'Unknown'); assert.equal(v.limit_label, 'Unknown');
});
db.close();

/* ---------- integration: mock upstream + real hub ---------- */
let upstreamCalls = [];
const upstream = http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    let j = {}; try { j = JSON.parse(body || '{}'); } catch {}
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.url.endsWith('/models')) return send(200, { data: [{ id: 'free1' }, { id: 'free2' }, { id: 'paid1' }, { id: 'local1' }, { id: 'un1' }] });
    if (req.url.includes('/ai/models/search')) return send(200, { result: [{ name: '@cf/test' }] });
    upstreamCalls.push({ url: req.url, model: j.model, tools: !!(j.tools && j.tools.length) });
    if (j.model === 'slow1') return setTimeout(() => send(200, { choices: [{ message: { content: 'slow' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }), 2500);
    if (j.tools && j.tools.length) return send(200, { choices: [{ message: { content: null, tool_calls: [{ id: 'call1', type: 'function', function: { name: 'get_time', arguments: '{}' } }] }, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 } });
    return send(200, { choices: [{ message: { content: 'hello from ' + j.model } }], usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 } });
  });
});
await new Promise(r => upstream.listen(0, '127.0.0.1', r));
const upPort = upstream.address().port;
const up = `http://127.0.0.1:${upPort}/v1`;

// seed hub DB
{
  const hdb = openDb(path.join(data, 'nika.db'));
  const vkey = C.vaultKey(data);
  const now = new Date().toISOString();
  const prov = (id, name) => hdb.prepare('INSERT INTO providers VALUES(?,?,?,?,1,0,?)').run(id, name, up, 'openai-compat', now);
  /* A connected provider: the owner's explicit Connect recorded verified_at
     and the key passed its test — exactly what routing eligibility requires. */
  const key = (pid) => hdb.prepare("INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at) VALUES(?,?, 'main',?,'free',1,?,'[]',?,1,?)").run(pid + '-key', pid, C.enc(vkey, 'test-key-123456'), now, now, now);
  const model = (id, pid, upId, cls, pin, pout) => hdb.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,capabilities,approved,enabled,price_in,price_out,source,modality,created_at)
    VALUES(?,?,?,?,?,128000,'{"tools":true,"vision":false,"json":true,"tool_test":{"passed":true,"tokens":8000}}',1,1,?,?,'test','chat',?)`).run(id, pid, upId, upId, cls, pin, pout, now);
  prov('mockfree', 'MockFree'); key('mockfree');
  model('mockfree/free1', 'mockfree', 'free1', 'free', 0, 0);
  model('mockfree/free2', 'mockfree', 'free2', 'free', 0, 0);
  model('mockfree/slow1', 'mockfree', 'slow1', 'free', 0, 0);
  prov('paidprov', 'PaidProv'); key('paidprov');
  model('paidprov/paid1', 'paidprov', 'paid1', 'paid', 1, 1);
  prov('localprov', 'LocalProv');
  /* A local runtime the owner explicitly connected: a keyless provider needs
     the same explicit-Connect proof as a keyed one, or it never routes. */
  hdb.prepare('INSERT INTO provider_verifications VALUES(?,?)').run('localprov', now);
  model('localprov/local1', 'localprov', 'local1', 'local', 0, 0);
  prov('unapproved', 'Unapproved'); key('unapproved');
  model('unapproved/un1', 'unapproved', 'un1', 'free', 0, 0);
  hdb.prepare("INSERT INTO clients(id,name,kind,enabled,budget_usd,profile,created_at) VALUES('test-client','Test','external',1,0,'auto:free-first',?)").run(now);
  hdb.prepare("INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at) VALUES('tok1','test-client',?,'inference,models',0,?)").run(C.hash('nika_test_token'), now);
  const set = hdb.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
  set.run('router_mode', 'new'); set.run('paid_ceiling_usd', '0');
  set.run('watch_catalog', '0'); set.run('watch_provider_models', '0'); set.run('watch_official_pages', '0');
  set.run('health_probe_interval_min', '0');
  HUB2.ensureSchema(hdb);
  HUB2.approveTerms(hdb, 'mockfree', true, 'owner');
  HUB2.approveTerms(hdb, 'paidprov', true, 'owner');
  // unapproved stays unapproved on purpose
  hdb.close();
}

let hub = null, hubPort = 18449, consoleToken = '';
async function startHub() {
  hub = spawn(process.execPath, [path.join(ROOT, 'src/server.js')],
    { env: { ...process.env, NIKA_DATA: data, PORT: String(hubPort) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; hub.stdout.on('data', d => log += d); hub.stderr.on('data', d => log += d);
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${hubPort}/healthz`); if (r.ok) break; } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  const home = await signedInHome(`http://127.0.0.1:${hubPort}`);
  consoleToken = home.consoleCookie || home.session || '';
  return { page: home.html, log };
}
async function stopHub() { if (hub) { hub.kill('SIGKILL'); hub = null; await new Promise(r => setTimeout(r, 400)); } }
const api = async (method, p, body, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${hubPort}` + p, { method,
    headers: { 'Content-Type': 'application/json', Cookie: consoleToken, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
  return { status: r.status, j, text, headers: r.headers };
};
const chat = (body, headers = {}) => api('POST', '/v1/chat/completions', body,
  { Authorization: 'Bearer nika_test_token', ...headers });

const first = await startHub();
await test('app boots rc.54, UI has clickable notification rows', () => {
  assert.ok(first.page.includes('note-open'), 'notification rows are buttons');
  assert.ok(first.page.includes(JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8')).version), 'version in UI');
});
await test('T21 priority: auto routes free lane first, attribution truthful', async () => {
  upstreamCalls = [];
  const r = await chat({ model: 'auto:free-first', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.nika.router_mode, 'new');
  assert.equal(r.j.nika.router_lane, 'free');
  assert.ok(!upstreamCalls.some(c => c.model === 'paid1'), 'paid never called at $0');
});
await test('exact pin: paid exact over $0 -> 403, no substitute called', async () => {
  upstreamCalls = [];
  const r = await chat({ model: 'paidprov/paid1', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.equal(r.status, 403, r.text);
  assert.equal(r.j.error.code, 'exact_model_unavailable');
  assert.equal(upstreamCalls.length, 0);
});
await test('exact pin with fallback allowed routes and says so', async () => {
  const r = await chat({ model: 'paidprov/paid1', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public', allow_fallback: true } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.nika.fallback_allowed, true);
});
await test('any-agent mapping: unknown Claude name maps to auto', async () => {
  const r = await chat({ model: 'openrouter/anthropic/claude-haiku-5.5', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.nika.mapped_to_auto, true);
});
await test('claude-hub-auto alias routes auto; exact alias stays exact', async () => {
  const models = await api('GET', '/v1/models', undefined, { Authorization: 'Bearer nika_test_token' });
  const alias = (models.j.data || []).find(m => m.hub_model_id === 'mockfree/free1');
  assert.ok(alias, 'claude alias listed');
  const r = await chat({ model: alias.id, messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.nika.hub_model, 'mockfree/free1');
  const auto = await chat({ model: 'claude-hub-auto', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.equal(auto.status, 200, auto.text);
});
await test('internal terms gate: unapproved provider not used for internal', async () => {
  const r = await chat({ model: 'unapproved/un1', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'internal' } });
  assert.equal(r.status, 403, r.text);
  const pub = await chat({ model: 'unapproved/un1', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.equal(pub.status, 200, pub.text);
});
await test('restricted is local only', async () => {
  upstreamCalls = [];
  const r = await chat({ model: 'auto:free-first', messages: [{ role: 'user', content: 'secret' }], nika: { classification: 'restricted' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.nika.hub_model, 'localprov/local1');
});
await test('T12 stream buffered tool call arrives as SSE tool chunk + DONE', async () => {
  const r = await chat({ model: 'auto:free-first', stream: true,
    messages: [{ role: 'user', content: 'time?' }],
    tools: [{ type: 'function', function: { name: 'get_time', parameters: { type: 'object', properties: {} } } }],
    nika: { classification: 'public' } });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.text.includes('tool_calls'), 'tool chunk present');
  assert.ok(r.text.includes('[DONE]'));
});
await test('T18 tool ack lost: idempotent retry replays, one upstream call', async () => {
  upstreamCalls = [];
  const body = { model: 'auto:free-first', messages: [{ role: 'user', content: 'time?' }],
    tools: [{ type: 'function', function: { name: 'get_time', parameters: { type: 'object', properties: {} } } }],
    nika: { classification: 'public' } };
  const a = await chat(body, { 'Idempotency-Key': 'ack-lost-1' });
  const b = await chat(body, { 'Idempotency-Key': 'ack-lost-1' });
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.equal(b.headers.get('x-nika-idempotent-replay'), 'true');
  assert.equal(upstreamCalls.length, 1);
});
await test('T22 contract shapes: chat / responses / messages / models', async () => {
  const c = await chat({ model: 'auto:free-first', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.ok(c.j.id && c.j.choices && c.j.usage && c.j.nika);
  const resp = await api('POST', '/v1/responses', { model: 'auto:free-first', input: 'hi', nika: { classification: 'public' } }, { Authorization: 'Bearer nika_test_token' });
  assert.equal(resp.status, 200, resp.text); assert.ok(resp.j.output && resp.j.output_text !== undefined);
  const msg = await api('POST', '/v1/messages', { model: 'auto:free-first', max_tokens: 64, messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } }, { Authorization: 'Bearer nika_test_token' });
  assert.equal(msg.status, 200, msg.text); assert.equal(msg.j.type, 'message'); assert.ok(Array.isArray(msg.j.content));
  const models = await api('GET', '/v1/models', undefined, { Authorization: 'Bearer nika_test_token' });
  assert.ok(Array.isArray(models.j.data));
});
await test('T20 key check: health stays Unknown (listing only)', async () => {
  const r = await api('POST', '/api/providers/mockfree/keys/mockfree-key/test', {});
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.health, 'unknown');
  assert.ok(r.j.last_checked_at);
});
await test('shadow mode logs disagreement, legacy rollback works', async () => {
  await api('POST', '/api/router/mode', { mode: 'shadow' });
  const r = await chat({ model: 'auto:free-first', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.equal(r.status, 200, r.text);
  const router = await api('GET', '/api/router');
  assert.equal(router.j.mode, 'shadow');
  assert.ok(router.j.shadow.length >= 1, 'shadow log written');
  await api('POST', '/api/router/mode', { mode: 'legacy' });
  const l = await chat({ model: 'auto:free-first', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.equal(l.status, 200, l.text);
  await api('POST', '/api/router/mode', { mode: 'new' });
});
await test('Brain status + Pause Brain switch', async () => {
  const b = await api('GET', '/api/brain');
  assert.equal(b.j.brain.available, true);
  assert.ok(b.j.brain.mode);
  const p = await api('POST', '/api/brain/pause', { paused: true });
  assert.equal(p.j.brain.paused, true);
  const r = await api('POST', '/api/brain/pause', { paused: false });
  assert.equal(r.j.brain.paused, false);
});
await test('notifications: mark all read clears unread', async () => {
  const hdb = openDb(path.join(data, 'nika.db'));
  HUB2.notify(hdb, { kind: 'model_vanished', title: 'x', desc: 'mockfree/free1 is no longer listed', model_id: 'mockfree/free1', provider_id: 'mockfree', page: 'models', dedupe_key: 'test-vanished' });
  hdb.close();
  const list = await api('GET', '/api/notifications');
  const n = list.j.notifications.find(x => x.kind === 'model_vanished');
  assert.ok(n, 'vanished notification present');
  assert.equal(n.title, 'A model is no longer listed by its provider');
  assert.ok(list.j.unread >= 1);
  const read = await api('POST', '/api/notifications/read', {});
  assert.equal(read.j.unread, 0);
});
await test('T19 cancel: client abort -> request marked cancelled', async () => {
  const ctrl = new AbortController();
  const p = fetch(`http://127.0.0.1:${hubPort}/v1/chat/completions`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer nika_test_token' },
    body: JSON.stringify({ model: 'mockfree/slow1', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } }),
    signal: ctrl.signal }).catch(() => null);
  await new Promise(r => setTimeout(r, 500)); ctrl.abort(); await p;
  await new Promise(r => setTimeout(r, 700));
  const hdb = openDb(path.join(data, 'nika.db'));
  const row = hdb.prepare("SELECT status FROM requests WHERE requested_model='mockfree/slow1' ORDER BY created_at DESC").get();
  hdb.close();
  assert.equal(row && row.status, 'cancelled');
});
await stopHub();
await startHub();
await test('notifications read state persists across restart', async () => {
  const list = await api('GET', '/api/notifications');
  assert.equal(list.j.unread, 0);
});
await test('update dismiss: same version does not repeat in bell', async () => {
  const d = await api('POST', '/api/update/dismiss', { version: '9.9.9' });
  assert.equal(d.j.dismissed_version, '9.9.9');
  const chk = await api('GET', '/api/update/check');
  assert.ok('show_in_bell' in chk.j);
  if (chk.j.latest === '9.9.9') assert.equal(chk.j.show_in_bell, false);
});
await test('Goal Auto: auto:goal infers coding, explicit goal wins, exact description', async () => {
  const r = await chat({ model: 'auto:goal', messages: [{ role: 'user', content: 'debug this typescript function' }], nika: { classification: 'public' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.nika.goal, 'coding'); assert.equal(r.j.nika.goal_source, 'inferred');
  const e = await chat({ model: 'auto:free-first', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public', goal: 'research' } });
  assert.equal(e.j.nika.goal, 'reasoning'); assert.equal(e.j.nika.goal_source, 'explicit');
  const models = await api('GET', '/v1/models', undefined, { Authorization: 'Bearer nika_test_token' });
  const g = models.j.data.find(m => m.id === 'auto:goal');
  assert.ok(g && g.display_name === 'NIKA Hub Goal Auto' && /routes by goal\/intent/.test(g.description));
});
await test('pending approval: discovered model notifies owner, not auto-added', async () => {
  const hdb = openDb(path.join(data, 'nika.db'));
  hdb.prepare("INSERT OR REPLACE INTO discovery_proposals(id,provider,model_id,display_name,status,created_at) VALUES('prop1','mockfree','mockfree/new1','new1','pending',?)").run(new Date().toISOString());
  hdb.close();
  const list = await api('GET', '/api/notifications');
  assert.ok(list.j.notifications.some(n => n.kind === 'model_awaiting_approval'));
  const brain = await api('GET', '/api/brain');
  assert.ok(brain.j.brain.pending_approvals >= 1);
  assert.ok(brain.j.brain.mode_description.includes(brain.j.brain.mode));
});
await test('backup: create + verify encrypted backup', async () => {
  const b = await api('POST', '/api/backup', { passphrase: 'test-pass-123' });
  assert.equal(b.status, 200, b.text); assert.ok(b.j.file);
  const v = await api('POST', '/api/backup/verify', { file: b.j.file, passphrase: 'test-pass-123' });
  assert.equal(v.status, 200, v.text);
});
await test('rollback: router legacy mode serves, then back to new', async () => {
  await api('POST', '/api/router/mode', { mode: 'legacy' });
  const l = await chat({ model: 'auto:free-first', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.equal(l.status, 200, l.text); assert.equal(l.j.nika.router_mode, 'legacy');
  await api('POST', '/api/router/mode', { mode: 'new' });
  const n = await chat({ model: 'auto:free-first', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.equal(n.j.nika.router_mode, 'new');
});
await test('rc53 Claude /v1/messages streaming + tools, model list', async () => {
  const models = await api('GET', '/v1/models', undefined, { 'x-api-key': 'nika_test_token' });
  assert.equal(models.status, 200, models.text);
  assert.ok(models.j.data.some(m => m.id === 'claude-hub-auto'));
  const r = await api('POST', '/v1/messages', { model: 'claude-hub-auto', max_tokens: 64, stream: true,
    messages: [{ role: 'user', content: 'time?' }],
    tools: [{ name: 'get_time', description: 'time', input_schema: { type: 'object', properties: {} } }] },
    { 'x-api-key': 'nika_test_token', 'anthropic-version': '2023-06-01' });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.text.includes('message_start') && r.text.includes('tool_use'), r.text.slice(0,300));
});
await test('rc53 Grok base /v1 chat_completions + client truth', async () => {
  const r = await chat({ model: 'auto:free-first', messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } });
  assert.equal(r.status, 200, r.text);
  const AC = require(path.join(ROOT, 'src/autoclients.js'));
  const defs = AC.clientDefs('/nonexistent-home', 'win32', {});
  const grok = defs.find(d => d.id === 'grok-build'); assert.ok(grok, 'grok def exists');
  const steps = AC.manualSteps(grok, 'http://127.0.0.1:8317');
  assert.equal(steps.values.base_url, 'http://127.0.0.1:8317/v1');
  const B44 = require(path.join(ROOT, 'src/base44.js'));
  const hdb = openDb(path.join(data, 'nika.db'));
  hdb.prepare("INSERT OR REPLACE INTO requests(id,client_id,requested_model,status,error,created_at,modality) VALUES('cx1','claude-desktop','claude-hub-auto','blocked','provider_terms_not_approved',?,'chat')").run(new Date().toISOString());
  const L = B44.liveData(hdb, hubPort, k => null);
  const cd = L.clients.find(c => c.id === 'claude-desktop');
  assert.equal(cd.state, 'detected'); assert.equal(cd.status, 'configured_not_working');
  assert.ok(cd.lastRequest && /terms/.test(cd.lastRequest.error));
  assert.ok(L.clients.some(c => c.id === 'grok-build'), 'grok row present');
  hdb.close();
});
await stopHub();
upstream.close();
console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
