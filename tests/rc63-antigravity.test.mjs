/* rc.63 regression suite for the rc.62 engineering audit corrections (F-01..F-19).
 * Supports --static mode so static/pure checks run even on Node <24 without node:sqlite. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { signedInHome } from './local-session.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC_ONLY = process.argv.includes('--static');
const nodeMajor = Number(process.versions.node.split('.')[0]);

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
}

const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

await test('version bumped to 1.0.0-rc.100 in package.json & installer.nsi', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '1.0.0-rc.100');
  const nsi = read('electron/installer.nsi');
  assert.ok(nsi.includes('!define APPVERSION "1.0.0-rc.100"'));
  assert.ok(nsi.includes('VIProductVersion "1.0.0.87"'));
});

await test('F-01 rc64: console token HttpOnly cookie, never renderer-visible', () => {
  const srv = read('src/server.js');
  assert.ok(srv.includes('HttpOnly; SameSite=Strict'));
  const main = read('electron/main.js');
  assert.ok(main.includes("cookies.get({url:URL,name:'nika_console'})"));
  assert.ok(!read('src/base44.js').includes('window.__nikaConsoleToken="__NIKA_CONSOLE_TOKEN__";'));
});

await test('F-02/F-03: Claude Desktop Connect opens setupModal; token create warns & refreshes', () => {
  const live = read('public/base44/gateway-api-live.js');
  assert.ok(live.includes('[data-act="client-setup"][data-id="\'+id+\'"]'), 'Connect opens setupModal');
  assert.ok(/revoke/i.test(live) && live.includes('confirmRotate'), 'rotation warning present');
  assert.ok(live.includes('showTokenOnce'), 'card token create shows persistent copyable modal');
  assert.ok(live.includes('location.reload'), 'card reload on close');
});

await test('F-04/F-05 rc64: truthful traffic_verified & historical unverified preserved', () => {
  const srv = read('src/server.js');
  assert.ok(srv.includes("CS.assessLastRequest(lr,{...bootCtx"));
  assert.ok(srv.includes("lr.status==='ok'||lr.status==='cached'"));
  const b44 = read('src/base44.js');
  assert.ok(b44.includes('const hasToken = !!(tokenAgg[c.id] && tokenAgg[c.id].n > 0);'));
  assert.ok(b44.includes('(lr || auto.status === \'connected\' || (hasToken && manual))'));
});

await test('F-06/F-07: /v1/messages pure Anthropic SSE & Anthropic error envelope', () => {
  const srv = read('src/server.js');
  assert.ok(srv.includes("const ierr=(_res,code,ecode,msg,extra={})=>{"));
  assert.ok(srv.includes("type:'error',error:{type:t,code:ecode"));
  // In messages streaming branch, message_stop returns before nika.metadata / [DONE].
  const streamIdx = srv.indexOf("if(format==='messages'){\n   res.write(`event: message_start");
  const stopIdx = srv.indexOf("event: message_stop", streamIdx);
  const doneIdx = srv.indexOf("data: [DONE]", stopIdx);
  const nikaMetaIdx = srv.indexOf("event: nika.metadata", streamIdx);
  assert.ok(streamIdx > 0 && stopIdx > streamIdx && nikaMetaIdx > stopIdx && doneIdx > stopIdx,
    'messages SSE returns after message_stop before nika.metadata and [DONE]');
});

await test('F-08/F-09: icon assets exist, unpacked in electron-builder, server guards readFileSync', () => {
  for (const rel of ['electron/icon.ico', 'electron/icon.png', 'public/app-icon.png', 'public/favicon.ico', 'public/favicon.png']) {
    const p = path.join(ROOT, rel);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 1000, 'missing/empty: ' + rel);
  }
  const eb = JSON.parse(read('electron/electron-builder.json'));
  assert.ok(eb.asarUnpack.includes('electron/icon.png'));
  assert.ok(eb.asarUnpack.includes('electron/icon.ico'));
  const srv = read('src/server.js');
  assert.ok(srv.includes("'/app-icon.png'].includes(u.pathname)){const f=path.join(__dirname,'..','public',u.pathname.slice(1));if(fs.existsSync(f))"));
});

await test('F-10/F-12/F-14: vault.key backup, closeAllConnections on restart, openExternal scheme check', () => {
  const srv = read('src/server.js');
  assert.ok(srv.includes("pre-restore-'+stamp+'-vault.key"));
  assert.ok(srv.includes('server.closeAllConnections'));
  const main = read('electron/main.js');
  assert.ok(main.includes("u.protocol==='https:'||u.protocol==='http:'"));
});

await test('F-11: /v1/models annotates terms_approved_internal & terms_status', () => {
  const srv = read('src/server.js');
  assert.ok(srv.includes('terms_approved_internal:termsApproved'));
  assert.ok(srv.includes("terms_status:termsApproved?'approved':'public_only'"));
});

await test('F-13: backup uses NKB3 random salt format in server.js & cli.js', () => {
  const srv = read('src/server.js');
  const cli = read('src/cli.js');
  assert.ok(srv.includes("Buffer.from('NKB3')") && srv.includes('crypto.randomBytes(16)'));
  assert.ok(cli.includes("==='NKB3'"));
});

await test('F-16: ssrfCheck blocks metadata, bracketed IPv6, ::ffff:127.0.0.1, 0.0.0.0, numeric IPs', async () => {
  const C = require(path.join(ROOT, 'src/core.js'));
  for (const url of [
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]:8317/v1',
    'http://[::ffff:127.0.0.1]:8317/v1',
    'http://0.0.0.0:8317/v1',
    'http://127.0.0.1:8317/v1',
    'http://2130706433/v1',
    'http://0x7f000001/v1',
    'file:///etc/passwd',
  ]) {
    await assert.rejects(() => C.ssrfCheck(url, false), /ssrf_blocked/, 'should block ' + url);
  }
  await C.ssrfCheck('http://127.0.0.1:11434/v1', true);
});

await test('F-18/F-19: user-visible branding updated to NIKA Hub & USER-GUIDE matches code', () => {
  assert.ok(read('README.md').startsWith('# NIKA Hub'));
  assert.ok(read('INSTALL.md').startsWith('# NIKA Hub'));
  assert.ok(read('docs/USER-GUIDE.md').startsWith('# NIKA Hub'));
  assert.ok(read('docs/USER-GUIDE.md').includes('default is *internal* for external clients'));
  assert.ok(read('START-NIKA-AI-HUB.bat').includes('title NIKA Hub'));
});

if (STATIC_ONLY || nodeMajor < 24) {
  console.log(`\nrc63 static: ${pass} PASS, ${fail} FAIL (Node ${process.versions.node}; live integration skipped — requires Node >=24)`);
  process.exit(fail ? 1 : 0);
}

// Live integration tests (Node >=24 only)
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const C = require(path.join(ROOT, 'src/core.js'));
const HUB2 = require(path.join(ROOT, 'src/hub2.js'));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika63-'));
const data = path.join(tmp, 'data'); fs.mkdirSync(data, { recursive: true });
const upstream = http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      choices: [{ message: { content: 'hello from rc63 mock' } }],
      usage: { prompt_tokens: 4, completion_tokens: 5, total_tokens: 9 },
    }));
  });
});
await new Promise(r => upstream.listen(0, '127.0.0.1', r));
const up = `http://127.0.0.1:${upstream.address().port}/v1`;
{
  const db = openDb(path.join(data, 'nika.db')); const vkey = C.vaultKey(data);
  const now = new Date().toISOString();
  db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,0,?)').run('mockp', 'MockP', up, 'openai-compat', now);
  /* Connected provider: the owner's explicit Connect recorded verified_at. */
  db.prepare("INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at) VALUES('k1','mockp','main',?,'free',1,?,'[]',?,1,?)")
    .run(C.enc(vkey, 'test-key-123456'), now, now, now);
  db.prepare("INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,capabilities,approved,enabled,quality,speed,reliability,price_in,price_out,source,modality,created_at) VALUES('mockp/m1','mockp','m1','m1','free',128000,'{\"tools\":true}',1,1,90,90,90,0,0,'test','chat',?)")
    .run(now);
  db.prepare("INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at) VALUES('claude-desktop','Claude Desktop','desktop',1,0,'auto:free-first',?)").run(now);
  db.prepare("INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,suffix) VALUES('t1','claude-desktop',?,'inference,models',0,?,'live')")
    .run(C.hash('nika_rc63_tok_12345'), now);
  const set = db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
  set.run('router_mode', 'new'); set.run('paid_ceiling_usd', '0');
  set.run('watch_catalog', '0'); set.run('watch_provider_models', '0');
  set.run('watch_official_pages', '0'); set.run('health_probe_interval_min', '0');
  HUB2.ensureSchema(db);
  db.close();
}
const port = 18463;
const hub = spawn(process.execPath, [path.join(ROOT, 'src/server.js')],
  { env: { ...process.env, NIKA_DATA: data, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${port}/healthz`); if (r.ok) break; } catch {}
  await new Promise(r => setTimeout(r, 250));
}
const H = { Authorization: 'Bearer nika_rc63_tok_12345', 'Content-Type': 'application/json' };
await test('live F-01 rc64: GET / sets HttpOnly cookie, token absent from HTML', async () => {
  const home = await signedInHome(`http://127.0.0.1:${port}`);
  const html = home.html;
  assert.match(home.page.headers.get('set-cookie') || '', /nika_console=[^;]+; HttpOnly/);
  assert.ok(!html.includes('name="nika-console-token"'));
});
await test('live F-09: GET /app-icon.png and /favicon.ico return 200', async () => {
  assert.equal((await fetch(`http://127.0.0.1:${port}/app-icon.png`)).status, 200);
  assert.equal((await fetch(`http://127.0.0.1:${port}/favicon.ico`)).status, 200);
});
await test('live F-07/F-11: unapproved terms returns Anthropic error envelope on /v1/messages & annotated /v1/models', async () => {
  const m = await (await fetch(`http://127.0.0.1:${port}/v1/models`, { headers: H })).json();
  const row = m.data.find(x => x.id === 'mockp/m1');
  assert.equal(row.terms_status, 'public_only');
  assert.equal(row.terms_approved_internal, false);
  const r = await fetch(`http://127.0.0.1:${port}/v1/messages`, {
    method: 'POST', headers: H,
    body: JSON.stringify({ model: 'claude-hub-auto', max_tokens: 32, messages: [{ role: 'user', content: 'hi' }] }),
  });
  assert.equal(r.status, 403);
  const j = await r.json();
  assert.equal(j.type, 'error');
  assert.equal(j.error.type, 'permission_error');
});
await test('live F-06: /v1/messages stream:true emits pure Anthropic SSE', async () => {
  const r = await fetch(`http://127.0.0.1:${port}/v1/messages`, {
    method: 'POST', headers: H,
    body: JSON.stringify({ model: 'claude-hub-auto', stream: true, max_tokens: 32,
      nika: { classification: 'public' }, messages: [{ role: 'user', content: 'hi' }] }),
  });
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.ok(text.startsWith('event: message_start'));
  assert.ok(text.includes('event: message_stop'));
  assert.ok(!text.includes('nika.metadata'));
  assert.ok(!text.includes('data: [DONE]'));
});
hub.kill('SIGKILL'); upstream.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\nrc63 full: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
