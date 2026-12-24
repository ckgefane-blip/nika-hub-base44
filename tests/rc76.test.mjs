/* rc76: the rc.76 corrections, asserted against the real implementation.
 *
 *   F-15 — no 'unsafe-inline' anywhere in the served policy: script and style
 *          both carry a per-response nonce, the page carries no style
 *          attribute, and view declarations are applied through the CSSOM by
 *          a module that validates every property and url().
 *   F-20 — the deprecated monolithic Base44 UI is no longer served; its files
 *          stay in the repository byte-identical.
 *   Lifecycle — detection and registration only at startup, never a
 *          configuration write, one Configure control per detected agent, and
 *          detection / registration / configuration / verified connection kept
 *          as four separate facts.
 *   Release — one version (1.0.0-rc.79) across package and installer metadata,
 *          with the installer's owner-data guarantees intact.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const V = '1.0.0-rc.79';

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log('PASS', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
}

/* ---- release metadata ---------------------------------------------------- */
await t('package.json and the installer script read 1.0.0-rc.79', () => {
  assert.equal(JSON.parse(read('package.json')).version, V);
  const nsi = read('electron/installer.nsi');
  assert.ok(nsi.includes('!define APPVERSION "' + V + '"'), 'APPVERSION');
  assert.ok(nsi.includes('VIProductVersion "1.0.0.79"'), 'VIProductVersion');
  assert.ok(nsi.includes('VIFileVersion "1.0.0.79"'), 'VIFileVersion');
  assert.ok(nsi.includes('NIKA-AI-HUB-Setup-${APPVERSION}.exe'), 'OutFile follows APPVERSION');
});

/* ---- F-15: the served policy -------------------------------------------- */
const W5 = require('../src/wave5.js');
const CSP = W5.HEADERS['Content-Security-Policy'];

await t('F-15: the policy has no unsafe-inline and no unsafe-eval', () => {
  assert.ok(!/unsafe-inline/.test(CSP), CSP);
  assert.ok(!/unsafe-eval/.test(CSP), CSP);
  assert.ok(/script-src 'self'(;|$)/.test(CSP), 'script-src is self only');
  assert.ok(/style-src 'self'(;|$)/.test(CSP), 'style-src is self only');
  /* the rest of the hardening is unchanged */
  assert.ok(CSP.includes("frame-ancestors 'none'") && CSP.includes("base-uri 'self'") &&
    CSP.includes("form-action 'self'") && CSP.includes("default-src 'self'"), CSP);
});

await t('F-15: the policy allows the inlined console fonts', () => {
  /* src/redesign.js inlines the Inter woff2 files as data: URIs in the served
     stylesheet; without font-src data: the browser blocks every one of them
     and the console renders in a fallback face. */
  assert.ok(/font-src 'self' data:(;|$)/.test(CSP), CSP);
  assert.ok(read('src/redesign.js').includes('data:font/woff2;base64,'), 'fonts are inlined');
});

await t('F-15: both served pages nonce their script and style elements', () => {
  const srv = read('src/server.js');
  assert.ok(srv.includes(`.replace("style-src 'self'","style-src 'self' 'nonce-"+nonce+"'")`), 'style nonce in the policy');
  assert.ok(srv.includes(`.replaceAll('<style','<style nonce="'+nonce+'"')`), 'style elements nonced');
  assert.ok(srv.includes('<style nonce="${nonce}">'), 'update window styles nonced');
});

/* ---- F-20: the monolith is not served ----------------------------------- */
await t('F-20: /legacy redirects to the console and the preserved files stay', () => {
  const srv = read('src/server.js');
  assert.ok(srv.includes("if(u.pathname==='/legacy'){res.writeHead(302,{'Location':'/'"), 'redirect');
  assert.ok(!srv.includes("fs.readFileSync(path.join(__dirname,'..','public','index.html')"), 'legacy UI no longer rendered');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/index.html')), 'legacy file preserved');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/base44/REFERENCE-nika-ai-hub.html')), 'reference copy preserved');
});

/* ---- F-15: the style applier -------------------------------------------- */
const styleMod = { exports: {} };
new Function('module', 'globalThis', read('public/redesign/app/56-style-apply.js'))(styleMod, globalThis);
const S = styleMod.exports;

await t('F-15: the applier allows only the console’s own properties and safe urls', () => {
  assert.ok(S.PROPS.includes('width') && S.PROPS.includes('gap'), 'known properties listed');
  assert.ok(!S.PROPS.includes('behavior'), 'no legacy behaviour property');
  assert.ok(S.safeValue('width:42%'), 'plain value');
  assert.ok(S.safeValue('background:url(/logo-dark.png)'), 'same-origin url');
  assert.ok(S.safeValue('--logo-src:url(data:image/svg+xml;base64,AAAA)'), 'inline image');
  assert.ok(!S.safeValue('background:url(http://evil.example/x)'), 'off-origin url refused');
  assert.ok(!S.safeValue('background:url(//evil.example/x)'), 'protocol-relative url refused');
  assert.ok(!S.safeValue('width:expression(alert(1))'), 'expression refused');
  assert.ok(!S.safeValue('background:url(javascript:alert(1))'), 'javascript url refused');
});

await t('F-15: applying a spec keeps allowed declarations and drops the rest', () => {
  const set = [];
  const el = {
    nodeType: 1,
    getAttribute: () => 'width:42%;color:var(--ink);evil-prop:1;background:url(http://evil.example/x)',
    removeAttribute: () => { el.removed = true; },
    style: { setProperty: (p, v) => set.push([p, v]) },
  };
  S.apply(el);
  assert.equal(el.removed, true, 'attribute consumed once');
  assert.deepEqual(set, [['width', '42%'], ['color', 'var(--ink)']]);
});

await t('F-15: an inline image value keeps the semicolon inside its url()', () => {
  const set = [];
  const el = {
    nodeType: 1,
    getAttribute: () => 'width:18px;height:18px;--logo-src:url(data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)',
    removeAttribute: () => {},
    style: { setProperty: (p, v) => set.push([p, v]) },
  };
  S.apply(el);
  assert.deepEqual(set, [
    ['width', '18px'],
    ['height', '18px'],
    ['--logo-src', 'url(data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)'],
  ], JSON.stringify(set));
  assert.deepEqual(S.splitDecls('a:1;b:2'), ['a:1', 'b:2'], 'plain declarations still split');
});

await t('F-15: no view carries a style attribute any more', () => {
  const files = fs.readdirSync(path.join(ROOT, 'public/redesign/app')).filter((f) => f.endsWith('.js'));
  for (const f of files) {
    const body = read('public/redesign/app/' + f);
    assert.ok(!/style="/.test(body), f + ' still carries a style attribute');
  }
  assert.ok(files.includes('56-style-apply.js'), 'applier ships with the app');
  assert.ok(read('public/redesign/app/50-shell.js').includes('NikaStyle.applyTree'), 'applied during the paint');
  assert.ok(!/style="/.test(read('public/redesign/template.html')), 'template carries no style attribute');
});

/* ---- coding-agent lifecycle --------------------------------------------- */
await t('lifecycle: startup detects and registers, never configures', () => {
  const srv = read('src/server.js');
  assert.ok(/detectClients\('launch'\)/.test(srv), 'launch detection');
  assert.ok(!/runAutoClients\('launch'\)/.test(srv), 'launch must not configure clients');
  assert.ok(!/setInterval\(\(\)=>runAutoClients\('periodic'\)/.test(srv), 'periodic pass must not configure clients');
  assert.ok(/clients_detect_state/.test(srv), 'detection is recorded');
});

await t('lifecycle: detection registers a row and leaves native auth untouched', () => {
  const AC = require('../src/autoclients.js');
  const { DatabaseSync } = require('node:sqlite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nika-rc76-'));
  const db = new DatabaseSync(path.join(dir, 'rc76.db'));
  const { openDb } = require('../src/db.js');
  db.close();
  const live = openDb(path.join(dir, 'rc76.db'));
  const home = path.join(dir, 'home');
  const cfg = path.join(home, '.claude', 'settings.json');
  fs.mkdirSync(path.dirname(cfg), { recursive: true });
  const native = JSON.stringify({ env: { ANTHROPIC_API_KEY: 'owner-native-key' }, permissions: { allow: ['Bash'] } }, null, 2);
  fs.writeFileSync(cfg, native);
  const before = fs.readFileSync(cfg, 'utf8');
  const out = AC.detectAndRegister(live, { home, platform: 'linux', env: {} });
  assert.ok(out.detected.includes('claude-code'), 'detected: ' + out.detected.join(','));
  assert.ok(out.newly_registered.includes('claude-code'), 'registered');
  assert.equal(fs.readFileSync(cfg, 'utf8'), before, 'native config byte-identical');
  assert.ok(!fs.existsSync(cfg + '.nika-backup'), 'no backup written: nothing was changed');
  assert.equal(live.prepare('SELECT COUNT(*)c FROM client_tokens').get().c, 0, 'no Hub token issued by detection');
  const row = live.prepare("SELECT * FROM clients WHERE id='claude-code'").get();
  assert.ok(row && row.enabled === 1, 'row registered for the console');
  live.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

await t('lifecycle: the four states are separate facts and each agent has its own Configure', () => {
  const view = read('public/redesign/app/30-views-govern.js');
  for (const step of ['detected', 'registered', 'configured', 'verified'])
    assert.ok(view.includes("['" + step + "'"), 'lifecycle step ' + step);
  const rowFn = view.slice(view.indexOf('function clientRowHtml'), view.indexOf('function viewClients'));
  assert.ok(rowFn.includes('data-act="open-client"'), 'per-agent Configure control inside the row');
  assert.ok(rowFn.includes('lifecycleChips(c)'), 'the row draws the four states');
  const data = read('src/redesign-data.js');
  for (const k of ['detected', 'registered', 'configured', 'verified'])
    assert.ok(data.includes(k + ': !!'), 'payload carries ' + k);
});

/* ---- live server: policy, redirect, detection record -------------------- */
const testData = path.join(os.tmpdir(), 'nika-rc76-live');
fs.rmSync(testData, { recursive: true, force: true });
const port = 18390;
const srv = spawn(process.execPath, ['src/server.js'], {
  cwd: ROOT, env: { ...process.env, PORT: String(port), NIKA_DATA: testData, NIKA_WATCHERS: '0' }, stdio: 'ignore',
});
const base = 'http://127.0.0.1:' + port;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { try { const r = await fetch(base + '/healthz'); if (r.ok) break; } catch {} await wait(250); }

await t('live: the console answers with a nonce policy and no style attribute', async () => {
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
  const csp = r.headers.get('content-security-policy') || '';
  assert.ok(!/unsafe-inline/.test(csp), csp);
  const nonce = (csp.match(/script-src 'self' 'nonce-([^']+)'/) || [])[1];
  assert.ok(nonce, 'script nonce in the header: ' + csp);
  assert.ok(csp.includes("style-src 'self' 'nonce-" + nonce + "'"), 'style nonce in the header');
  const html = await r.text();
  assert.ok(!/ style="/.test(html), 'no style attribute in the served document');
  assert.ok(html.includes('<style nonce="' + nonce + '">'), 'stylesheet carries the nonce');
  assert.ok(!/<script(?![^>]*nonce=)/.test(html), 'every script carries the nonce');
});

await t('live: /legacy is a redirect, the console is the only interface', async () => {
  const r = await fetch(base + '/legacy', { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/');
});

await t('live: startup recorded detection and configured nothing', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(testData, 'nika.db'));
  const row = db.prepare("SELECT v FROM settings WHERE k='clients_detect_state'").get();
  assert.ok(row, 'detection recorded at startup');
  const state = JSON.parse(row.v);
  assert.equal(state.reason, 'launch');
  assert.ok(Array.isArray(state.detected), 'detected list');
  /* the seeded JAEL client keeps its own token; no detected agent gets one */
  assert.equal(db.prepare("SELECT COUNT(*)c FROM client_tokens WHERE client_id<>'jael-ai'").get().c, 0,
    'no token issued to a detected agent at startup');
  db.close();
});

/* ---- installer: owner data safety still holds at rc.76 ------------------ */
await t('installer keeps owner data outside the install folder and repairs in place', () => {
  const nsi = read('electron/installer.nsi');
  assert.ok(nsi.includes('InstallDir "$LOCALAPPDATA\\Programs\\NIKA AI HUB"'), 'per-user install dir');
  assert.ok(nsi.includes('rc.73 repair-in-place'), 'repair in place');
  assert.ok(!/\$APPDATA/.test(nsi), 'setup never touches %APPDATA% (owner data)');
  const un = nsi.slice(nsi.indexOf('Section "Uninstall"'));
  assert.ok(!/RMDir[^\n]*\$APPDATA|Delete[^\n]*\$APPDATA/.test(un), 'uninstall leaves owner data');
  assert.ok(nsi.includes('WriteUninstaller "$INSTDIR\\Uninstall.exe"'), 'uninstaller recreated on repair');
});

srv.kill();
await wait(200);
fs.rmSync(testData, { recursive: true, force: true });

console.log(`\nrc76: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
