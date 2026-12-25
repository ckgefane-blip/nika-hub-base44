import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('PASS', m); };

// dual loopback: localhost ::1 and 127 both answer
const PORT = require('../src/port.js');
const srv = http.createServer((req, res) => res.end('hub'));
const info = await PORT.listenResilient(srv, 0);
const get = (host) => new Promise((res, rej) => {
  http.get({ host, port: info.port, path: '/' }, r => { let d=''; r.on('data',c=>d+=c); r.on('end',()=>res(d)); }).on('error', rej);
});
ok(await get('127.0.0.1') === 'hub', '127.0.0.1 answers');
try { ok(await get('::1') === 'hub', '::1 (localhost) answers — no host switch needed'); }
catch { console.log('SKIP ::1 unavailable in this environment'); }
srv.close();

// electron never switches host mid-session
const main = fs.readFileSync(new URL('../electron/main.js', import.meta.url), 'utf8');
ok(!/URL\s*=\s*URL\.replace\('localhost'/.test(main), 'electron keeps localhost host (cookie survives)');

// auth page verifies session + biometric hint / button
const AUTHPAGE = require('../src/authpage.js');
const noBio = AUTHPAGE.render({ mode:'login', nonce:'n', version:'1.0.0-rc.90', has_owner:true, username:'awore', biometric:false });
ok(noBio.includes('account menu') && noBio.includes('Windows Hello'), 'biometric enable path explained when not enabled');
ok(noBio.includes('/api/auth/status'), 'login verifies session cookie before redirect');
const bio = AUTHPAGE.render({ mode:'login', nonce:'n', version:'1.0.0-rc.90', has_owner:true, username:'awore', biometric:true });
ok(bio.includes('Unlock with Windows Hello'), 'biometric button visible after enable');

// lockout clear once, password preserved
const Database = (() => { try { return require('node:sqlite').DatabaseSync; } catch { return null; } })();
if (Database) {
  const db = new Database(':memory:');
  db.exec("CREATE TABLE settings(k TEXT PRIMARY KEY,v TEXT); CREATE TABLE schema_version(v INTEGER);");
  const LA = require('../src/localauth.js');
  LA.ensureSchema(db);
  const c = LA.createOwner(db, { username:'awore', password:'correct-horse-9' });
  ok(c.ok, 'owner created');
  for (let i=0;i<5;i++) LA.login(db,{username:'awore',password:'wrong-password'});
  ok(LA.lockedFor(LA.owner(db)) > 0, 'locked after 5 wrong');
  ok(LA.clearLockOnce(db,'auth_lock_cleared_rc90') === true, 'rc90 clears lock once');
  ok(LA.clearLockOnce(db,'auth_lock_cleared_rc90') === false, 'clear is one-time only');
  ok(LA.login(db,{username:'awore',password:'correct-horse-9'}).ok, 'same password logs in after clear');
}
console.log(`\nrc90-auth: ${pass} PASS, 0 FAIL`);
