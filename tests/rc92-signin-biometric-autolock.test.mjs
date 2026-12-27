import assert from 'node:assert';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('PASS', m); };
const AUTHPAGE = require('../src/authpage.js');
const page = AUTHPAGE.render({ mode: 'login', nonce: 'n', version: '1.0.0-rc.92', has_owner: true, username: 'awore', biometric: true });
const script = page.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
/* The rc.87-rc.91 killer: template literal ate regex backslashes, whole
   sign-in script failed to parse, every button dead. */
new Function(script); ok(true, 'served sign-in script parses');
ok(script.includes('replace(/\\+/g'), 'base64url regex escaped in served script');
ok(!/ style=/.test(page), 'no inline styles (nonce CSP)');
ok(page.includes('id="biometric"') && page.includes('Unlock with Windows Hello'), 'biometric unlock button rendered when enabled');
ok(page.includes('your password always works'), 'password fallback stated');

/* Simulated DOM click: Forgot toggles recovery panel. */
const els = {};
function el(id) {
  return els[id] ||= { id, hidden: id === 'recovery', disabled: false, textContent: '', value: '',
    style: {}, classList: { add() {}, remove() {}, toggle() {} }, dataset: {},
    setAttribute() {}, focus() {}, addEventListener(ev, fn) { (this._l ||= {})[ev] = fn; },
    click() { if (this._l && this._l.click) this._l.click({ preventDefault() {} }); } };
}
['splash','form','msg','user','pass','pass2','submit','title','lead','userLabel','hint2','field2',
 'tabLogin','tabSetup','forgot','recovery','recReq','recFile','recCode','recPass','recReset','biometric']
  .forEach(el);
els.user.value = 'awore';
let fetched = [];
const sandbox = {
  document: { getElementById: el, querySelectorAll: () => [] },
  location: { replace() {} }, navigator: {}, setTimeout, clearTimeout,
  fetch: (url) => { fetched.push(url); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, file: 'x' }) }); },
};
new Function('document', 'location', 'navigator', 'fetch', 'setTimeout', 'window', script)
  (sandbox.document, sandbox.location, sandbox.navigator, sandbox.fetch, setTimeout, { matchMedia: () => ({ matches: true }) });
ok(typeof els.forgot._l?.click === 'function', 'forgot click handler bound');
els.forgot.click();
ok(els.recovery.hidden === false, 'forgot click opens recovery panel');
els.recReq.click();
await new Promise(r => setTimeout(r, 20));
ok(fetched.includes('/api/auth/recovery/request'), 'write recovery code click fetches route');
ok(typeof els.biometric._l?.click === 'function', 'biometric click handler bound');

/* Console wiring: biometric toggle + sign-out + auto-lock watcher. */
const events = fs.readFileSync(new URL('../public/redesign/app/60-events.js', import.meta.url), 'utf8');
new Function(events.replace(/^boot\(\)\s*$/m, '')); ok(true, 'console events script parses');
for (const s of ["case 'biometric-toggle'", '/api/auth/biometric/status', '/api/auth/biometric/register/options',
  '/api/auth/biometric/register', '/api/auth/biometric/remove', "case 'sign-out'", '/api/auth/logout',
  'autoLockWatcher', '/api/auth/activity', 'Auto-lock soon', 'auto_lock_seconds'])
  ok(events.includes(s), 'events wired: ' + s);
const govern = fs.readFileSync(new URL('../public/redesign/app/30-views-govern.js', import.meta.url), 'utf8');
ok(govern.includes('Auto-lock after inactivity') && govern.includes('autoLockUnit') && govern.includes('minutes'),
  'Settings Privacy auto-lock seconds/minutes control');
const server = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
ok(server.includes("'auto_lock_seconds'") && server.includes('invalid_auto_lock'), 'server setting allowlist + validation');

/* Server idle expiry: session dies after idle limit, activity touch revives clock. */
const Database = (() => { try { return require('node:sqlite').DatabaseSync; } catch { return null; } })();
if (Database) {
  const db = new Database(':memory:');
  db.exec("CREATE TABLE settings(k TEXT PRIMARY KEY,v TEXT);");
  const LA = require('../src/localauth.js'); LA.ensureSchema(db);
  const created = LA.createOwner(db, { username: 'awore', password: 'password-999' });
  ok(created.ok && created.token, 'owner + session for idle test');
  const req = { headers: { cookie: 'nika_session=' + encodeURIComponent(created.token) } };
  ok(!!LA.currentSession(db, req, 60), 'session alive within idle limit');
  db.prepare("UPDATE local_sessions SET last_seen_at=?").run(new Date(Date.now() - 120000).toISOString());
  ok(!LA.currentSession(db, req, 60), 'session locked after idle limit');
  const again = LA.login(db, { username: 'awore', password: 'password-999' });
  const req2 = { headers: { cookie: 'nika_session=' + encodeURIComponent(again.token) } };
  db.prepare("UPDATE local_sessions SET last_seen_at=?").run(new Date(Date.now() - 30000).toISOString());
  ok(LA.touchSession(db, req2), 'activity touch accepted');
  ok(!!LA.currentSession(db, req2, 60), 'touched session stays alive');
  ok(!!LA.currentSession(db, req2, 0), 'auto-lock off (0) never idle-expires');
}
console.log(`\nrc92-signin-biometric-autolock: ${pass} PASS, 0 FAIL`);
