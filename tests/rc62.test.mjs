/* rc.62: Auto walks past 403/429 models to a working one; 403 pair-block
   persists and leaves picker/Auto; exact non-chat (Lyria) is 422. */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os';
import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module'; import assert from 'node:assert';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const C = require(path.join(ROOT, 'src/core.js'));
const HUB2 = require(path.join(ROOT, 'src/hub2.js'));
let pass = 0, fail = 0;
async function t(n, fn) { try { await fn(); pass++; console.log('PASS', n); }
  catch (e) { fail++; console.log('FAIL', n, '-', e.message); } }
await t('version rc62', () => assert.equal(JSON.parse(
  fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version, '1.0.0-rc.82'));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika62-'));
const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
let calls = [];
const upstream = http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    let j = {}; try { j = JSON.parse(body || '{}'); } catch {}
    const send = (code, obj) => { res.writeHead(code,
      { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    calls.push(j.model);
    if (String(j.model).startsWith('groqbad'))
      return send(500, { error: { message: 'Groq upstream internal error' } });
    if (String(j.model).startsWith('nvbad'))
      return send(403, { error: { message: 'Forbidden: model not entitled' } });
    if (String(j.model).startsWith('rl'))
      return send(429, { error: { message: 'Rate limit exceeded' } });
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
  /* A connected provider: the owner's explicit Connect recorded verified_at
     and the key passed its test; routing only uses connected providers. */
  const key = pid => db.prepare(`INSERT INTO provider_keys(id,provider_id,label,
    secret_enc,capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at)
    VALUES(?,?,'main',?,'free',1,?,'[]',?,1,?)`)
    .run(pid + '-key', pid, C.enc(vkey, 'test-key-123456'), now, now, now);
  const model = (id, pid, upId, q, modality = 'chat') =>
    db.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,
      capacity_class,context_limit,capabilities,approved,enabled,quality,speed,
      reliability,price_in,price_out,source,modality,created_at)
      VALUES(?,?,?,?, 'free',128000,'{"tools":true,"json":true}',1,1,?,?,?,0,0,'test',?,?)`)
    .run(id, pid, upId, upId, q, q, q, modality, now);
  prov('nvidia'); key('nvidia');
  model('nvidia/nvbad1', 'nvidia', 'nvbad1', 99);
  prov('nvidia-denied'); key('nvidia-denied');
  model('nvidia-denied/nvbad2', 'nvidia-denied', 'nvbad2', 0);
  prov('groq'); key('groq');
  model('groq/groqbad', 'groq', 'groqbad', 100);
  prov('google'); key('google');
  for (let i = 1; i <= 8; i++) model('google/rl' + i, 'google', 'rl' + i, 98);
  model('google/lyria-3', 'google', 'lyria-3', 97, 'audio');
  prov('particle'); key('particle');
  model('particle/gpt-oss-120b', 'particle', 'gpt-oss-120b', 1);
  db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at)
    VALUES('claude-desktop','Claude Desktop','desktop',1,0,'auto:free-first',?)`).run(now);
  db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,suffix)
    VALUES('tok-live','claude-desktop',?,'inference,models',0,?,'live')`)
    .run(C.hash('nika_live_token_123456'), now);
  const set = db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
  set.run('router_mode', 'new'); set.run('paid_ceiling_usd', '0');
  set.run('watch_catalog', '0'); set.run('watch_provider_models', '0');
  set.run('watch_official_pages', '0'); set.run('health_probe_interval_min', '0');
  HUB2.ensureSchema(db);
  for (const p of ['nvidia', 'nvidia-denied', 'google', 'particle', 'groq'])
    HUB2.approveTerms(db, p, true, 'owner');
  db.close();
}
const hubPort = 18462;
const hub = spawn(process.execPath, [path.join(ROOT, 'src/server.js')],
  { env: { ...process.env, NIKA_DATA: data, PORT: String(hubPort) },
    stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${hubPort}/healthz`);
    if (r.ok) break; } catch {}
  await new Promise(r => setTimeout(r, 250));
}
const H = { Authorization: 'Bearer nika_live_token_123456',
  'Content-Type': 'application/json' };
const call = async (p, body, method = 'POST') => {
  const r = await fetch(`http://127.0.0.1:${hubPort}` + p,
    { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
  return { status: r.status, j, text };
};
const msg = m => ({ model: m, max_tokens: 64,
  messages: [{ role: 'user', content: 'Hello, what model are you?' }] });

await t('picker excludes Lyria (non-chat)', async () => {
  const r = await call('/v1/models', null, 'GET');
  assert.equal(r.status, 200, r.text);
  assert.ok(!JSON.stringify(r.j.data).includes('lyria'), 'lyria not listed');
  assert.ok(JSON.stringify(r.j.data).includes('gpt-oss'), 'gpt-oss listed');
});
await t('exact Lyria is 422 capability, not 403/429, no upstream call', async () => {
  calls = [];
  const r = await call('/v1/messages', msg('google/lyria-3'));
  assert.equal(r.status, 422, r.text);
  assert.equal(r.j.error.code, 'capability_unsatisfiable');
  assert.ok(!calls.includes('lyria-3'));
});
await t('Auto walks past NVIDIA 403 + eight 429s to gpt-oss', async () => {
  calls = [];
  const r = await call('/v1/messages', msg('claude-hub-auto'));
  assert.equal(r.status, 200, r.text + ' calls=' + JSON.stringify(calls));
  assert.ok(calls.includes('groqbad'), 'Groq 500 attempted: '+JSON.stringify(calls));
  assert.ok(calls.includes('nvbad1'), 'nvbad attempted: '+JSON.stringify(calls));
  assert.ok(calls.includes('gpt-oss-120b'), 'reached good model');
  assert.ok(!calls.includes('lyria-3'), 'lyria never in Auto');
});
await t('403 pair-block persists: NVIDIA model leaves picker', async () => {
  const db = openDb(path.join(data, 'nika.db'));
  const row = db.prepare(
    "SELECT blocked_until FROM hub_route_state WHERE route_id='nvidia/nvbad1'").get();
  db.close();
  assert.ok(row && row.blocked_until > Date.now(), 'blocked_until future');
  const r = await call('/v1/models', null, 'GET');
  assert.ok(!JSON.stringify(r.j.data).includes('nvbad1'),
    'blocked model not in picker');
});
await t('second Auto does not retry blocked NVIDIA model', async () => {
  calls = [];
  const r = await call('/v1/messages', msg('claude-hub-auto'));
  assert.equal(r.status, 200, r.text);
  assert.ok(!calls.includes('nvbad1'), 'nvbad not retried: ' + calls);
});
await t('exact gpt-oss succeeds (known-good route)', async () => {
  const r = await call('/v1/messages', msg('particle/gpt-oss-120b'));
  assert.equal(r.status, 200, r.text);
});
await t('generic NVIDIA 403 is not misreported as bad credentials', async () => {
  const db = openDb(path.join(data, 'nika.db'));
  db.prepare("UPDATE models SET enabled=0 WHERE id<>?").run('nvidia-denied/nvbad2');
  db.close();
  calls = [];
  const r = await call('/v1/messages', msg('claude-hub-auto'));
  assert.equal(r.status, 502, r.text);
  assert.ok(calls.includes('nvbad2'), 'isolated generic 403 reached upstream');
  assert.equal(r.j.error.code, 'provider_failure', JSON.stringify(r.j));
});
hub.kill('SIGKILL'); upstream.close();
console.log(`\nrc62: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
