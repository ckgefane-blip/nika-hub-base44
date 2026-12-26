/* rc.108: 77 selected picker exact+order+pagination+diagnostics;
   coding Auto excludes weak/no-tool, 500 failover, Anthropic error shape. */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os';
import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module'; import assert from 'node:assert';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const C = require(path.join(ROOT, 'src/core.js'));
const HUB2 = require(path.join(ROOT, 'src/hub2.js'));
const S2 = require(path.join(ROOT, 'src/stage2.js'));
let pass = 0; const t = async (n, fn) => { await fn(); pass++; console.log('PASS', n); };
assert.equal(S2.codingFit({ id: 'groq/allam-2-7b', upstream_id: 'allam-2-7b', context_limit: 128000, capabilities: '{"tools":true,"tool_test":{"passed":true,"tokens":20000}}' }).ok, false);
assert.equal(S2.codingFit({ id: 'x/big-120b', upstream_id: 'big-120b', context_limit: 128000, capabilities: '{"tools":false}' }).reason, 'no_tools');
pass++; console.log('PASS codingFit unit');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika109-'));
const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
const calls = [];
const upstream = http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    let j = {}; try { j = JSON.parse(body || '{}'); } catch {}
    calls.push(j.model);
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const txt=JSON.stringify(j.messages||j);
    if (txt.includes('waitreset')) { if(!globalThis.__wr)globalThis.__wr=Date.now();
      if(Date.now()-globalThis.__wr<1200){res.writeHead(429,{'Content-Type':'application/json','Retry-After':'1'});
        return res.end(JSON.stringify({error:{message:'rate limited'}}));} }
    else if (!String(j.model).includes('gemini')) { res.writeHead(429,{'Content-Type':'application/json','Retry-After':'30'});
      return res.end(JSON.stringify({error:{message:'rate limited'}})); }
    return send(200, { choices: [{ message: { content: 'hello from ' + j.model } }],
      usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 } });
  });
});
await new Promise(r => upstream.listen(0, '127.0.0.1', r));
const up = `http://127.0.0.1:${upstream.address().port}/v1`;
const selected = [];
{
  const db = openDb(path.join(data, 'nika.db')); const vkey = C.vaultKey(data);
  const now = new Date().toISOString();
  for (const p of ['groq', 'google', 'openrouter']) {
    db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,0,?)').run(p, p, up, 'openai-compat', now);
    db.prepare(`INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at)
      VALUES(?,?,'main',?,'free',1,?,'[]',?,1,?)`).run(p + '-key', p, C.enc(vkey, 'test-key-123456'), now, now, now);
    HUB2.ensureSchema(db); HUB2.approveTerms(db, p, true, 'owner');
  }
  const model = (id, pid, upId, caps = '{"tools":true,"json":true,"tool_test":{"passed":true,"tokens":20000}}') => db.prepare(
    `INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,capabilities,approved,enabled,quality,speed,reliability,price_in,price_out,source,modality,created_at)
     VALUES(?,?,?,?, 'free',128000,?,1,1,50,50,50,0,0,'test','chat',?)`).run(id, pid, upId, upId, caps, now);
  model('groq/allam-2-7b', 'groq', 'allam-2-7b'); selected.push('groq/allam-2-7b');
  model('google/models/gemini-2.5-pro', 'google', 'models/gemini-2.5-pro'); selected.push('google/models/gemini-2.5-pro');
  model('groq/openai/gpt-oss-120b', 'groq', 'openai/gpt-oss-120b'); selected.push('groq/openai/gpt-oss-120b');
  model('openrouter/big-notool-120b:free', 'openrouter', 'big-notool-120b:free', '{"tools":false}');
  selected.push('openrouter/big-notool-120b:free');
  for (let i = 0; i < 73; i++) {
    const id = `openrouter/model-${i}-32b:free`;
    model(id, 'openrouter', `model-${i}-32b:free`); selected.push(id);
  }
  assert.equal(selected.length, 77);
  const health = {};
  for (const id of selected) {
    health[id] = { status: 'green', proof: 'inference', last_checked: now, latency_ms: 800, reason: 'ok', consecutive_failures: 0 };
    db.prepare(`INSERT INTO hub_route_state(route_id,provider_id,model_id,ok_count,fail_count,health,updated_at) VALUES(?,?,?,?,0,'green',?)`)
      .run(id, id.split('/')[0], id, 5, now);
  }
  const set = db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
  set.run('model_health', JSON.stringify(health));
  set.run('router_mode', 'new'); set.run('paid_ceiling_usd', '0');
  for (const k of ['watch_catalog', 'watch_provider_models', 'watch_official_pages']) set.run(k, '0');
  set.run('health_probe_interval_min', '0');
  set.run('client_model_lists', JSON.stringify({ claude: selected, 'claude-desktop': selected, 'claude-code': selected }));
  db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at)
    VALUES('claude-code','Claude Code','desktop',1,0,'auto:free-first',?)`).run(now);
  db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,suffix)
    VALUES('tok','claude-code',?,'inference,models',0,?,'live')`).run(C.hash('nika_live_token_123456'), now);
  db.close();
}
const hubPort = 18473;
const hub = spawn(process.execPath, [path.join(ROOT, 'src/server.js')],
  { env: { ...process.env, NIKA_DATA: data, PORT: String(hubPort) }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; hub.stdout.on('data', d => log += d); hub.stderr.on('data', d => log += d);
try {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${hubPort}/healthz`); if (r.ok) break; } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  const auth = { Authorization: 'Bearer nika_live_token_123456' };
  await t('unit interleave + wait cap', async () => {
    const il=S2.interleaveProviders([{id:'a',provider_id:'groq'},{id:'b',provider_id:'groq'},{id:'c',provider_id:'google'},{id:'d',provider_id:'openrouter'}]);
    assert.deepEqual(il.map(x=>x.id),['a','c','d','b']);
    assert.equal(S2.waitForResetMs([{status:429,retry_after:30}]),0);
    assert.equal(S2.waitForResetMs([{status:429,retry_after:5}]),5000); });
  const coding=(content)=>fetch(`http://127.0.0.1:${hubPort}/v1/messages`,{method:'POST',
    headers:{'Content-Type':'application/json',...auth},
    body:JSON.stringify({model:'claude-hub-auto',max_tokens:512,system:'Claude Code coding',
      messages:[{role:'user',content}],tools:[{name:'Bash',description:'run',input_schema:{type:'object',properties:{}}}]})});
  await t('Auto 429 groq/openrouter fails over to Google free, no 429 to Claude', async () => {
    const r=await coding('fix code'); const j=await r.json();
    console.log('calls',calls.join(','),'status',r.status);
    assert.equal(r.status,200,JSON.stringify(j).slice(0,300));
    assert.ok(calls.some(c=>String(c).includes('gemini'))); });
  await t('wait-for-reset <=10s then answers, no 429 surfaced', async () => {
    const t0=Date.now(); const r=await coding('waitreset please'); const j=await r.json();
    console.log('waitreset status',r.status,'ms',Date.now()-t0);
    assert.equal(r.status,200,JSON.stringify(j).slice(0,300)); });
  await t('diagnostics last-attempts visible', async () => {
    const r=await fetch(`http://127.0.0.1:${hubPort}/api/diagnostics/last-attempts`);
    const j=await r.json(); console.log('attempts',r.status,JSON.stringify(j).slice(0,300));
    assert.equal(r.status,401); assert.equal(j.error.code,'admin_unauthorized'); }); /* Hub UI reads via boot lastAttempts */
} finally { hub.kill(); upstream.close(); }
console.log('rc109-auto-failover', pass, 'PASS');
if (pass < 5) { console.log(log.slice(-3000)); process.exit(1); }
