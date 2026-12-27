/* rc.63: Claude token lifecycle (create->auth->rotate->old rejected->
   revoke->rejected), card refresh wiring, manual Setup steps, and
   Antigravity-style bell update (/UPDATE visible Setup progress). */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os';
import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module'; import assert from 'node:assert';
import { signedInHome } from './local-session.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const C = require(path.join(ROOT, 'src/core.js'));
const HUB2 = require(path.join(ROOT, 'src/hub2.js'));
let pass = 0, fail = 0;
async function t(n, fn) { try { await fn(); pass++; console.log('PASS', n); }
  catch (e) { fail++; console.log('FAIL', n, '-', e.message); } }
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

await t('version rc63', () => assert.equal(JSON.parse(read('package.json')).version, '1.0.0-rc.104'));
await t('UI: reveal-once modal + copy + reload refresh', () => {
  const s = read('public/base44/gateway-api-live.js');
  assert.ok(s.includes('showTokenOnce') && s.includes('data-tok-copy'));
  assert.ok(s.includes("inp.value='';ov.remove();location.reload()"));
  assert.ok(!s.includes("notice('Token created and copied (shown once): '"), 'no plaintext in notice');
});
await t('UI: rotation + revoke require confirmation', () => {
  const s = read('public/base44/gateway-api-live.js');
  assert.ok(s.includes('confirmRotate') && s.includes('stops working immediately'));
  assert.ok(s.includes("act==='client-token-rotate'"));
  assert.ok(read('public/base44/app-features.js').includes('Rotate token'));
});
await t('UI: manual Connect is Setup steps, no guide notice, no dead handler', () => {
  const live = read('public/base44/gateway-api-live.js');
  const feat = read('public/base44/app-features.js');
  assert.ok(!live.includes('manual setup steps are in the User guide'));
  assert.ok(feat.includes("c.manual") && feat.includes('>Setup steps</button>'));
  assert.ok(!feat.includes('Tokens are created by the Hub backend'));
});
await t('update UX: /UPDATE visible Setup, not silent /S', () => {
  const srv = read('src/server.js'), nsi = read('electron/installer.nsi');
  assert.ok(srv.includes("spawn(file,['/UPDATE']")&&srv.includes('windowsHide:false'),'direct visible Setup spawn');
  assert.ok(!srv.includes('&" /S",0,True'), 'no silent launch');
  assert.ok(srv.includes("'NIKA AI HUB.exe'"), 'real exe name');
  assert.ok(nsi.includes('"/UPDATE"') && nsi.includes('SkipIfUpdate'));
  assert.ok(nsi.includes('SetAutoClose true') && nsi.includes('$UpdateMode == 1'));
  assert.ok(nsi.includes('Installing, please wait...'));
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika63-'));
const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
const upstream = http.createServer((req, res) => {
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: 'hello' } }],
      usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 } }));
  });
});
await new Promise(r => upstream.listen(0, '127.0.0.1', r));
const up = `http://127.0.0.1:${upstream.address().port}/v1`;
{
  const db = openDb(path.join(data, 'nika.db')); const vkey = C.vaultKey(data);
  const now = new Date().toISOString();
  db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,0,?)').run('particle', 'particle', up, 'openai-compat', now);
  db.prepare(`INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at)
    VALUES('particle-key','particle','main',?,'free',1,?,'[]',?,1,?)`).run(C.enc(vkey, 'test-key-123456'), now, now, now);
  db.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,
    capabilities,approved,enabled,quality,speed,reliability,price_in,price_out,source,modality,created_at)
    VALUES('particle/gpt-oss-120b','particle','gpt-oss-120b','gpt-oss-120b','free',128000,
    '{"tools":true}',1,1,50,50,50,0,0,'test','chat',?)`).run(now);
  db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at)
    VALUES('claude-desktop','Claude Desktop','desktop',1,0,'auto:free-first',?)`).run(now);
  const set = db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
  set.run('router_mode', 'new'); set.run('paid_ceiling_usd', '0');
  set.run('watch_catalog', '0'); set.run('watch_provider_models', '0');
  set.run('watch_official_pages', '0'); set.run('health_probe_interval_min', '0');
  HUB2.ensureSchema(db); HUB2.approveTerms(db, 'particle', true, 'owner');
  db.close();
}
const hubPort = 18463;
const hub = spawn(process.execPath, [path.join(ROOT, 'src/server.js')],
  { env: { ...process.env, NIKA_DATA: data, PORT: String(hubPort) }, stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${hubPort}/healthz`); if (r.ok) break; } catch {}
  await new Promise(r => setTimeout(r, 250));
}
const home = await signedInHome(`http://127.0.0.1:${hubPort}`);
const page = home.html;
const ccookie = home.consoleCookie || home.session || '';
const api = async (p, body, method = 'POST') => {
  const r = await fetch(`http://127.0.0.1:${hubPort}` + p, { method,
    headers: { 'Content-Type': 'application/json', Cookie: ccookie },
    body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
  return { status: r.status, j, text };
};
const infer = async tok => {
  const r = await fetch(`http://127.0.0.1:${hubPort}/v1/messages`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
    body: JSON.stringify({ model: 'claude-hub-auto', max_tokens: 64,
      messages: [{ role: 'user', content: 'Hello' }] }) });
  return { status: r.status, text: await r.text() };
};
let tok1 = '', tok2 = '';
await t('create token provisions credential (was No token yet)', async () => {
  const r = await api('/api/clients/claude-desktop/tokens/rotate', {});
  assert.equal(r.status, 200, r.text); tok1 = r.j.token;
  assert.ok(tok1 && tok1.length > 10);
});
await t('card state shows masked token after create (refresh source)', async () => {
  const r = await api('/api/clients/claude-desktop/status', null, 'GET');
  assert.equal(r.status, 200, r.text);
  assert.ok(!JSON.stringify(r.j).includes(tok1), 'no plaintext in status');
});
await t('new token authenticates real inference (Bearer)', async () => {
  const r = await infer(tok1); assert.equal(r.status, 200, r.text);
});
await t('rotate: new token works, old token rejected', async () => {
  const r = await api('/api/clients/claude-desktop/tokens/rotate', {});
  tok2 = r.j.token; assert.ok(tok2 && tok2 !== tok1);
  assert.equal((await infer(tok1)).status, 401);
  assert.equal((await infer(tok2)).status, 200);
});
await t('revoke: token rejected', async () => {
  const r = await api('/api/clients/claude-desktop/tokens/revoke', {});
  assert.equal(r.status, 200, r.text);
  assert.equal((await infer(tok2)).status, 401);
});
await t('plaintext token never in audit log', async () => {
  const db = openDb(path.join(data, 'nika.db'));
  const rows = db.prepare('SELECT detail FROM audit_log').all();
  db.close();
  assert.ok(!JSON.stringify(rows).includes(tok1) && !JSON.stringify(rows).includes(tok2));
});
hub.kill('SIGKILL'); upstream.close();
console.log(`\nrc63: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
