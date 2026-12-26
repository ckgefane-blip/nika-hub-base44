/* rc.61 credentials-rejected trace: inbound Hub-token diagnosis + audit,
   upstream auth failover across providers, honest error translation. */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os';
import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module'; import assert from 'node:assert';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const C = require(path.join(ROOT, 'src/core.js'));
const GW = require(path.join(ROOT, 'src/gateway.js'));
const HUB2 = require(path.join(ROOT, 'src/hub2.js'));
let pass = 0, fail = 0;
async function t(n, fn) { try { await fn(); pass++; console.log('PASS', n); }
  catch (e) { fail++; console.log('FAIL', n, '-', e.message); } }

await t('version rc61', () => assert.equal(JSON.parse(
  fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version, '1.0.0-rc.104'));
await t('provider key whitespace/quotes trimmed in auth header', () => {
  assert.equal(GW.providerAuthHeaders('groq', '  "gsk_test123" \n').Authorization,
    'Bearer gsk_test123');
  assert.equal(GW.providerAuthHeaders('anthropic', ' sk-ant-x ')['x-api-key'], 'sk-ant-x');
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika61-'));
const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
let calls = [];
const upstream = http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    let j = {}; try { j = JSON.parse(body || '{}'); } catch {}
    const send = (code, obj) => { res.writeHead(code,
      { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    calls.push({ model: j.model, auth: req.headers.authorization || '' });
    if (String(j.model).startsWith('bad'))
      return send(401, { error: { message: 'Invalid API Key' } });
    return send(200, { choices: [{ message: { content: 'hello from ' + j.model } }],
      usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 } });
  });
});
await new Promise(r => upstream.listen(0, '127.0.0.1', r));
const up = `http://127.0.0.1:${upstream.address().port}/v1`;
{
  const db = openDb(path.join(data, 'nika.db')); const vkey = C.vaultKey(data);
  const now = new Date().toISOString();
  const prov = id => db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,0,?)')
    .run(id, id, up, 'openai-compat', now);
  /* Connected provider: the owner's explicit Connect recorded verified_at. */
  const key = pid => db.prepare(`INSERT INTO provider_keys(id,provider_id,label,
    secret_enc,capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at)
    VALUES(?,?,'main',?,'free',1,?,'[]',?,1,?)`)
    .run(pid + '-key', pid, C.enc(vkey, '  test-key-123456 \n'), now, now, now);
  const model = (id, pid, upId, q) => db.prepare(`INSERT INTO models(id,provider_id,
    upstream_id,display_name,capacity_class,context_limit,capabilities,approved,
    enabled,quality,speed,reliability,price_in,price_out,source,modality,created_at)
    VALUES(?,?,?,?, 'free',128000,'{"tools":true,"json":true}',1,1,?,?,?,0,0,'test','chat',?)`)
    .run(id, pid, upId, upId, q, q, q, now);
  prov('badprov'); key('badprov');
  for (let i = 1; i <= 8; i++) model('badprov/bad' + i, 'badprov', 'bad' + i, 99);
  prov('goodprov'); key('goodprov');
  model('goodprov/good1', 'goodprov', 'good1', 1);
  db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at)
    VALUES('claude-desktop','Claude Desktop','desktop',1,0,'auto:free-first',?)`).run(now);
  db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,suffix)
    VALUES('tok-live','claude-desktop',?,'inference,models',0,?,'live')`)
    .run(C.hash('nika_live_token_123456'), now);
  db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,suffix)
    VALUES('tok-old','claude-desktop',?,'inference,models',1,?,'old1')`)
    .run(C.hash('nika_old_token_123456'), now);
  const set = db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
  set.run('router_mode', 'new'); set.run('paid_ceiling_usd', '0');
  set.run('watch_catalog', '0'); set.run('watch_provider_models', '0');
  set.run('watch_official_pages', '0'); set.run('health_probe_interval_min', '0');
  HUB2.ensureSchema(db);
  HUB2.approveTerms(db, 'badprov', true, 'owner');
  HUB2.approveTerms(db, 'goodprov', true, 'owner');
  db.close();
}
const hubPort = 18461;
const hub = spawn(process.execPath, [path.join(ROOT, 'src/server.js')],
  { env: { ...process.env, NIKA_DATA: data, PORT: String(hubPort) },
    stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; hub.stdout.on('data', d => log += d); hub.stderr.on('data', d => log += d);
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${hubPort}/healthz`);
    if (r.ok) break; } catch {}
  await new Promise(r => setTimeout(r, 250));
}
const call = async (p, body, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${hubPort}` + p, { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body) });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
  return { status: r.status, j, text };
};
const msg = { model: 'claude-hub-auto', max_tokens: 64,
  messages: [{ role: 'user', content: 'Hello, what model are you?' }] };

await t('revoked Hub token: 401 names Hub token rotation, anthropic shape', async () => {
  const r = await call('/v1/messages', msg,
    { Authorization: 'Bearer nika_old_token_123456' });
  assert.equal(r.status, 401, r.text);
  assert.equal(r.j.type, 'error');
  assert.equal(r.j.error.type, 'authentication_error');
  assert.equal(r.j.error.auth_diag.reason, 'revoked_token');
  assert.match(r.j.error.message, /Hub token.*revoked\/rotated/);
  assert.match(r.j.error.message, /provider keys were not used/);
});
await t('unknown Hub token diagnosed, provider key as token diagnosed', async () => {
  const a = await call('/v1/messages', msg,
    { Authorization: 'Bearer nika_unknown_token_999' });
  assert.equal(a.j.error.auth_diag.reason, 'unknown_token');
  const b = await call('/v1/messages', msg,
    { Authorization: 'Bearer gsk_providerkey123456' });
  assert.equal(b.j.error.auth_diag.reason, 'not_a_hub_token');
  const c = await call('/v1/messages', msg, {});
  assert.equal(c.j.error.auth_diag.reason, 'missing_token');
});
await t('auth rejections audit-logged without token material', async () => {
  const db = openDb(path.join(data, 'nika.db'));
  const rows = db.prepare(
    "SELECT target,detail FROM audit_log WHERE action='auth.rejected'").all();
  db.close();
  assert.ok(rows.length >= 4, 'audit rows ' + rows.length);
  assert.ok(rows.some(r => r.detail.includes('revoked_token')));
  assert.ok(!JSON.stringify(rows).includes('nika_old_token'));
});
await t('all-auth failure: 502 provider_auth_failed, never 401/quota', async () => {
  // exact-pin a bad model with fallback allowed only within badprov is not
  // possible; use a fresh hub state via model scope: request bad exact pin
  const r = await call('/v1/chat/completions',
    { model: 'badprov/bad1', messages: [{ role: 'user', content: 'hi' }],
      nika: { classification: 'public' } },
    { Authorization: 'Bearer nika_live_token_123456' });
  assert.equal(r.status, 502, r.text);
  assert.equal(r.j.error.code, 'provider_auth_failed');
  assert.match(r.j.error.message, /accepted your Hub token/);
  assert.ok(Array.isArray(r.j.error.attempts) && r.j.error.attempts.length >= 1);
});
await t('dead-key provider does not burn budget: Auto reaches good provider', async () => {
  const db = openDb(path.join(data, 'nika.db'));
  db.prepare('UPDATE provider_keys SET cooldown_until=NULL').run();
  try { db.prepare('DELETE FROM hub_route_state').run(); } catch {}
  db.close();
  calls = [];
  const r = await call('/v1/messages', msg,
    { Authorization: 'Bearer nika_live_token_123456' });
  assert.equal(r.status, 200, r.text + ' calls=' + JSON.stringify(calls));
  const bad = calls.filter(c => String(c.model).startsWith('bad'));
  assert.ok(bad.length >= 1 && bad.length <= 2,
    'bad provider tried once-ish, got ' + bad.length);
  assert.ok(calls.some(c => c.model === 'good1'), 'good provider reached');
  assert.ok(calls.every(c => c.auth === 'Bearer test-key-123456'),
    'provider key trimmed: ' + JSON.stringify(calls));
});
hub.kill('SIGKILL'); upstream.close();
console.log(`\nrc61: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
