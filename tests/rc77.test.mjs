/* NIKA Hub rc.77 — the local owner account, sessions, lockout and onboarding.
 *
 * Everything here runs against a real SQLite file in a temp directory and the
 * real src/localauth.js: no HTTP server, no mocks. The last block proves the
 * rc.76 upgrade path: an existing database keeps every provider key and
 * setting when the rc.77 schema is added on top.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const LA = require(path.join(ROOT, 'src/localauth.js'));
const { openDb } = require(path.join(ROOT, 'src/db.js'));

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika77-'));
const fresh = () => {
  const db = openDb(path.join(tmp, 'db-' + Math.random().toString(36).slice(2) + '.db'));
  LA.ensureSchema(db);
  return db;
};

await test('schema is additive and idempotent; rc.76 data survives', () => {
  const file = path.join(tmp, 'upgrade.db');
  const before = openDb(file);
  before.prepare("INSERT INTO providers VALUES('p1','P1','https://example.com/v1','openai-compat',1,0,?)").run('2026-01-01T00:00:00Z');
  before.prepare("INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at) VALUES('k1','p1','main','ENC','free',1,?)").run('2026-01-01T00:00:00Z');
  before.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('theme','dark')").run();
  const keysBefore = before.prepare('SELECT COUNT(*)c FROM provider_keys').get().c;

  LA.ensureSchema(before);
  LA.ensureSchema(before); // a second start must not duplicate or destroy anything

  assert.equal(before.prepare('SELECT COUNT(*)c FROM provider_keys').get().c, keysBefore);
  assert.equal(before.prepare("SELECT secret_enc FROM provider_keys WHERE id='k1'").get().secret_enc, 'ENC');
  assert.equal(before.prepare("SELECT v FROM settings WHERE k='theme'").get().v, 'dark');
  assert.equal(before.prepare('SELECT MAX(v) v FROM schema_version').get().v, 77);
  before.close();
});

await test('owner password is salted, scrypt-hashed and never stored in plaintext', () => {
  const db = fresh();
  const r = LA.createOwner(db, { username: 'Owner', password: 'correct-horse-9' });
  assert.ok(r.ok);
  const row = db.prepare('SELECT * FROM local_accounts').get();
  assert.equal(row.username, 'owner', 'username normalised');
  assert.equal(row.hash.length, 128, '64-byte scrypt hash as hex');
  assert.equal(row.salt.length, 32, '16-byte salt as hex');
  assert.ok(!row.hash.includes('correct-horse-9'));
  assert.equal(row.algo, 'scrypt');
  const params = JSON.parse(row.params);
  assert.deepEqual({ N: params.N, r: params.r, p: params.p, keylen: params.keylen }, { N: 16384, r: 8, p: 1, keylen: 64 });
  db.close();
});

await test('two owners with the same password get different salts and hashes', () => {
  const a = fresh(), b = fresh();
  LA.createOwner(a, { password: 'same-password-1' });
  LA.createOwner(b, { password: 'same-password-1' });
  const ra = a.prepare('SELECT salt,hash FROM local_accounts').get();
  const rb = b.prepare('SELECT salt,hash FROM local_accounts').get();
  assert.notEqual(ra.salt, rb.salt);
  assert.notEqual(ra.hash, rb.hash);
  a.close(); b.close();
});

await test('a weak password and a second owner are both refused', () => {
  const db = fresh();
  assert.equal(LA.createOwner(db, { password: 'short' }).code, 'weak_password');
  assert.ok(LA.createOwner(db, { password: 'long-enough-1' }).ok);
  const again = LA.createOwner(db, { password: 'another-long-1' });
  assert.equal(again.code, 'owner_exists');
  assert.equal(db.prepare('SELECT COUNT(*)c FROM local_accounts').get().c, 1);
  db.close();
});

await test('sign-in: right password opens a session, wrong password is refused', () => {
  const db = fresh();
  LA.createOwner(db, { password: 'owner-password-1' });
  assert.equal(LA.login(db, { password: 'nope-nope-1' }).code, 'bad_credentials');
  const ok = LA.login(db, { password: 'owner-password-1' });
  assert.ok(ok.ok);
  assert.equal(db.prepare('SELECT failed_attempts FROM local_accounts').get().failed_attempts, 0);
  db.close();
});

await test('five wrong passwords lock the account, even for the right password', () => {
  const db = fresh();
  LA.createOwner(db, { password: 'owner-password-2' });
  let last = null;
  for (let i = 0; i < LA.MAX_FAILS; i++) last = LA.login(db, { password: 'wrong-' + i + '-pass' });
  assert.equal(last.code, 'locked');
  assert.ok(last.retry_after > 0);
  assert.equal(LA.login(db, { password: 'owner-password-2' }).code, 'locked', 'lockout outranks a correct password');
  db.close();
});

await test('a successful sign-in clears the failure counter', () => {
  const db = fresh();
  LA.createOwner(db, { password: 'owner-password-3' });
  LA.login(db, { password: 'wrong-a-pass' });
  LA.login(db, { password: 'wrong-b-pass' });
  assert.equal(db.prepare('SELECT failed_attempts FROM local_accounts').get().failed_attempts, 2);
  assert.ok(LA.login(db, { password: 'owner-password-3' }).ok);
  assert.equal(db.prepare('SELECT failed_attempts FROM local_accounts').get().failed_attempts, 0);
  db.close();
});

await test('an expired lockout lets the owner back in', () => {
  const db = fresh();
  LA.createOwner(db, { password: 'owner-password-4' });
  for (let i = 0; i < LA.MAX_FAILS; i++) LA.login(db, { password: 'bad-' + i + '-pass' });
  assert.equal(LA.login(db, { password: 'owner-password-4' }).code, 'locked');
  db.prepare('UPDATE local_accounts SET locked_until=?').run(new Date(Date.now() - 1000).toISOString());
  const ok = LA.login(db, { password: 'owner-password-4' });
  assert.ok(ok.ok, 'lockout expired');
  db.close();
});

await test('only the session token hash is stored; the raw token is not', () => {
  const db = fresh();
  const created = LA.createOwner(db, { password: 'owner-password-5' });
  const token = created.token;
  const rows = db.prepare('SELECT * FROM local_sessions').all();
  assert.equal(rows.length, 1);
  assert.ok(!JSON.stringify(rows).includes(token), 'raw token must never be stored');
  assert.equal(rows[0].token_hash.length, 64, 'sha-256 hex');
  db.close();
});

await test('an expired session is refused and removed', () => {
  const db = fresh();
  const created = LA.createOwner(db, { password: 'owner-password-6' });
  db.prepare('UPDATE local_sessions SET expires_at=?').run(new Date(Date.now() - 1000).toISOString());
  const req = { headers: { cookie: LA.COOKIE + '=' + created.token } };
  assert.equal(LA.currentSession(db, req), null);
  assert.equal(db.prepare('SELECT COUNT(*)c FROM local_sessions').get().c, 0);
  db.close();
});

await test('the session cookie is HttpOnly, SameSite=Strict and path-scoped', () => {
  const h = LA.cookieHeader('tok', 1000);
  assert.match(h, /HttpOnly/);
  assert.match(h, /SameSite=Strict/);
  assert.match(h, /Path=\//);
  assert.match(LA.clearCookieHeader(), /Max-Age=0/);
});

await test('onboarding starts incomplete, can be completed and reset', () => {
  const db = fresh();
  LA.createOwner(db, { password: 'owner-password-7' });
  assert.equal(LA.onboardingDone(db), false);
  const done = LA.setOnboarding(db, true);
  assert.equal(done.completed, true);
  assert.ok(LA.onboardingDone(db));
  LA.setOnboarding(db, false);
  assert.equal(LA.onboardingDone(db), false, 'reopening the tour is remembered too');
  db.close();
});

await test('authentication makes no network call', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/localauth.js'), 'utf8');
  for (const mod of ['http', 'https', 'net', 'tls', 'dns', 'undici']) {
    assert.ok(!new RegExp("require\\(['\"]" + mod + "['\"]\\)").test(src), 'must not require ' + mod);
  }
  assert.ok(!/\bfetch\s*\(/.test(src), 'must not call fetch');
  assert.match(src, /require\('crypto'\)/);
});

console.log(`\nrc77: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
