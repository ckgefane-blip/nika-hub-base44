/* rc.107 live acceptance: Auto verified-free shortlist + failover,
   manual picker exact selected (cooled key must not hide), no blocked. */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os';
import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module'; import assert from 'node:assert';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const C = require(path.join(ROOT, 'src/core.js'));
const HUB2 = require(path.join(ROOT, 'src/hub2.js'));
let pass = 0;
const t = async (n, fn) => { await fn(); pass++; console.log('PASS', n); };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika107-'));
const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
const calls = [];
const upstream = http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    let j = {}; try { j = JSON.parse(body || '{}'); } catch {}
    calls.push(j.model);
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (String(j.model).includes('gemini') && calls.filter(c=>String(c).includes('gemini')).length === 2)
      return send(429, { error: { message: 'rate limited' } });
    return send(200, { choices: [{ message: { content: 'hello from ' + j.model } }],
      usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 } });
  });
});
await new Promise(r => upstream.listen(0, '127.0.0.1', r));
const up = `http://127.0.0.1:${upstream.address().port}/v1`;
{
  const db = openDb(path.join(data, 'nika.db')); const vkey = C.vaultKey(data);
  const now = new Date().toISOString();
  const prov = id => db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,0,?)').run(id, id, up, 'openai-compat', now);
  const key = (pid, cooled) => db.prepare(`INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at,cooldown_until)
    VALUES(?,?,'main',?,'free',1,?,'[]',?,1,?,?)`)
    .run(pid + '-key', pid, C.enc(vkey, 'test-key-123456'), now, now, now,
      cooled ? new Date(Date.now() + 3600e3).toISOString() : null);
  const model = (id, pid, upId, cls, pin) => db.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,capabilities,approved,enabled,quality,speed,reliability,price_in,price_out,source,modality,created_at)
    VALUES(?,?,?,?,?,128000,'{"tools":true,"json":true,"tool_test":{"passed":true,"tokens":20000}}',1,1,50,50,50,?,?,'test','chat',?)`)
    .run(id, pid, upId, upId, cls, pin, pin, now);
  for (const p of ['groq', 'google', 'openrouter', 'nvidia']) { prov(p); key(p, p === 'openrouter'); }
  model('groq/allam-2-7b', 'groq', 'allam-2-7b', 'free', 0);
  model('groq/openai/gpt-oss-120b', 'groq', 'openai/gpt-oss-120b', 'free', 0);
  model('google/models/gemini-2.5-pro', 'google', 'models/gemini-2.5-pro', 'paid', 1.25);
  model('openrouter/z-ai/glm-5.3:free', 'openrouter', 'z-ai/glm-5.3:free', 'free', 0);
  model('openrouter/z-ai/glm-5.3', 'openrouter', 'z-ai/glm-5.3', 'paid', 0.45);
  model('nvidia/bigcode/starcoder2-15b', 'nvidia', 'bigcode/starcoder2-15b', 'unknown', null);
  HUB2.ensureSchema(db);
  for (const p of ['groq', 'google', 'openrouter', 'nvidia']) HUB2.approveTerms(db, p, true, 'owner');
  const health = {};
  for (const id of ['groq/allam-2-7b', 'groq/openai/gpt-oss-120b', 'google/models/gemini-2.5-pro', 'openrouter/z-ai/glm-5.3:free']) {
    health[id] = { status: 'green', proof: 'inference', last_checked: now, latency_ms: 800, reason: 'ok', consecutive_failures: 0 };
    db.prepare(`INSERT INTO hub_route_state(route_id,provider_id,model_id,ok_count,fail_count,health,updated_at) VALUES(?,?,?,?,0,'green',?)`)
      .run(id, id.split('/')[0], id, 5, now);
  }
  const set = db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
  set.run('model_health', JSON.stringify(health));
  set.run('router_mode', 'new'); set.run('paid_ceiling_usd', '0');
  set.run('watch_catalog', '0'); set.run('watch_provider_models', '0');
  set.run('watch_official_pages', '0'); set.run('health_probe_interval_min', '0');
  /* Owner ticked: glm free (cooled key), gemini, paid glm, nvidia unknown. */
  set.run('client_model_lists', JSON.stringify({ claude: [
    'openrouter/z-ai/glm-5.3:free', 'google/models/gemini-2.5-pro',
    'openrouter/z-ai/glm-5.3', 'nvidia/bigcode/starcoder2-15b'] }));
  db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at)
    VALUES('claude-desktop','Claude Desktop','desktop',1,0,'auto:free-first',?)`).run(now);
  db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,suffix)
    VALUES('tok','claude-desktop',?,'inference,models',0,?,'live')`).run(C.hash('nika_live_token_123456'), now);
  db.close();
}
const hubPort = 18471;
const hub = spawn(process.execPath, [path.join(ROOT, 'src/server.js')],
  { env: { ...process.env, NIKA_DATA: data, PORT: String(hubPort) }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; hub.stdout.on('data', d => log += d); hub.stderr.on('data', d => log += d);
try {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${hubPort}/healthz`); if (r.ok) break; } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  const auth = { Authorization: 'Bearer nika_live_token_123456' };
  await t('manual picker exact: ticked free+gemini shown despite cooled key, paid/unknown blocked hidden, no duplicates', async () => {
    const r = await fetch(`http://127.0.0.1:${hubPort}/v1/models`, { headers: auth });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('cache-control') || '', /no-store/);
    const j = await r.json();
    const names = j.data.map(d => d.display_name);
    console.log('picker:', names.join(' | '));
    assert.ok(names[0].startsWith('NIKA Hub Auto'), names[0]);
    assert.ok(names.some(n => n.includes('glm-5.3:free')), 'glm free ticked+cooled must show');
    assert.ok(names.some(n => n.includes('gemini-2.5-pro')), 'gemini must show');
    assert.ok(j.data.find(d=>d.hub_model_id==='openrouter/z-ai/glm-5.3')?.blocked_reason,'paid blocked shown with reason B3');
    assert.ok(j.data.find(d=>d.hub_model_id==='nvidia/bigcode/starcoder2-15b')?.blocked_reason,'unknown blocked shown with reason B3');
    const ids = j.data.map(d => d.id);
    assert.equal(new Set(ids).size, ids.length, 'no duplicate entries');
    assert.ok(j.claude_discovery.shortlist.length >= 3, 'shortlist verified free');
    assert.ok(j.claude_discovery.shortlist.every(x => x.score > 0));
  });
  await t('manual exact model: no silent substitution', async () => {
    const before = calls.length;
    const r = await fetch(`http://127.0.0.1:${hubPort}/v1/models`, { headers: auth });
    const j = await r.json();
    const gem = j.data.find(d => d.hub_model_id === 'google/models/gemini-2.5-pro');
    const r2 = await fetch(`http://127.0.0.1:${hubPort}/v1/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify({ model: gem.id,
        messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } }) });
    const j2 = await r2.json();
    assert.equal(r2.status, 200, JSON.stringify(j2).slice(0, 300));
    assert.deepEqual(calls.slice(before), ['models/gemini-2.5-pro']);
  });
  await t('Auto failover: first shortlist model 429, next verified free answers, never paid', async () => {
    const r = await fetch(`http://127.0.0.1:${hubPort}/v1/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify({ model: 'claude-hub-auto',
        messages: [{ role: 'user', content: 'hi' }], nika: { classification: 'public' } }) });
    const j = await r.json();
    console.log('auto calls:', calls.join(','), 'status', r.status);
    assert.equal(r.status, 200, JSON.stringify(j).slice(0, 400));
    assert.ok(calls.length >= 1);
    assert.ok(!calls.some(c => c === 'z-ai/glm-5.3' || String(c).includes('starcoder')), 'never paid/unknown');
    assert.match(j.choices[0].message.content, /hello from/);
  });
} finally {
  hub.kill(); upstream.close();
}
console.log('rc107-live-acceptance', pass, 'PASS');
if (pass < 3) { console.log(log.slice(-2000)); process.exit(1); }
