'use strict';
/* NIKA Hub — local owner authentication.

   The Hub is a private, single-owner Windows application: authentication is
   decided on this machine, against this machine's own SQLite database. There
   is no email address, no cloud identity provider and no network call
   anywhere in this module — only node:crypto and the local file system.

   Stored material (table local_accounts):
     salt  16 random bytes, hex
     hash  scrypt(password, salt, 64 bytes, N=16384 r=8 p=1), hex
     algo/params record exactly how the hash was produced, so a future
             upgrade can verify old rows and re-hash on next sign-in.

   Sessions (table local_sessions) hold only the SHA-256 of a 32-byte random
   token; the token itself lives in the HttpOnly, SameSite=Strict cookie and
   never in the database, so a copy of nika.db cannot be replayed as a login.

   Lockout: 5 wrong passwords lock the account for 60 s; each further wrong
   attempt while locked adds a minute, capped at 15 minutes. A successful
   sign-in clears the counter. Nothing here is rate-limited by IP: this is a
   single-machine application and the owner is the only person at it.
*/
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const COOKIE = 'nika_session';
const SESSION_MS = 12 * 60 * 60 * 1000; // 12 hours
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const MAX_FAILS = 5;
const LOCK_BASE_MS = 60 * 1000;
const LOCK_MAX_MS = 15 * 60 * 1000;
const MIN_PASSWORD = 8;

function ensureSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS local_accounts(
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT,
    salt TEXT NOT NULL,
    hash TEXT NOT NULL,
    algo TEXT NOT NULL DEFAULT 'scrypt',
    params TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT,
    last_login_at TEXT,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT);
CREATE TABLE IF NOT EXISTS local_sessions(
    token_hash TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    last_seen_at TEXT);
CREATE INDEX IF NOT EXISTS local_sessions_expiry ON local_sessions(expires_at);`);
  /* Additive, versioned marker: the schema only ever grows. No existing table
     is dropped or rewritten, so an rc.76 database keeps every provider key,
     vault entry, client token and setting it already had. */
  try {
    const row = db.prepare('SELECT MAX(v) v FROM schema_version').get();
    const current = Number(row && row.v) || 0;
    if (current < 77) db.prepare('INSERT INTO schema_version(v) VALUES(?)').run(77);
  } catch (e) { /* schema_version is optional for this module */ }
}

const normUser = (u) => String(u == null ? '' : u).trim().toLowerCase();

function scryptHash(password, saltHex, params) {
  const p = params || SCRYPT;
  return crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), p.keylen, {
    N: p.N, r: p.r, p: p.p, maxmem: 256 * 1024 * 1024,
  }).toString('hex');
}

function owner(db) {
  return db.prepare('SELECT * FROM local_accounts ORDER BY created_at LIMIT 1').get() || null;
}

function hasOwner(db) {
  return !!owner(db);
}

function lockedFor(account) {
  if (!account || !account.locked_until) return 0;
  const until = Date.parse(account.locked_until);
  if (!Number.isFinite(until)) return 0;
  return Math.max(0, until - Date.now());
}

/* ---------- sessions ---------- */
function issueSession(db, account) {
  const token = crypto.randomBytes(32).toString('base64url');
  const nowMs = Date.now();
  db.prepare('INSERT INTO local_sessions(token_hash,account_id,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?)')
    .run(hashToken(token), account.id, new Date(nowMs).toISOString(), new Date(nowMs + SESSION_MS).toISOString(), new Date(nowMs).toISOString());
  db.prepare('DELETE FROM local_sessions WHERE expires_at < ?').run(new Date(nowMs).toISOString());
  return token;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function sessionToken(req) {
  const raw = String((req.headers && req.headers.cookie) || '');
  const m = raw.match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : '';
}

function currentSession(db, req, idleSeconds) {
  const token = sessionToken(req);
  if (!token) return null;
  const row = db.prepare('SELECT * FROM local_sessions WHERE token_hash=?').get(hashToken(token));
  if (!row) return null;
  /* rc.92 auto-lock: owner-set idle limit. last_seen_at moves only on real
     user activity (POST /api/auth/activity), never on API polling, so an
     idle console locks even while background requests keep running. */
  const idle = Number(idleSeconds) || 0;
  if (idle > 0 && row.last_seen_at && Date.now() - Date.parse(row.last_seen_at) > idle * 1000) {
    db.prepare('DELETE FROM local_sessions WHERE token_hash=?').run(row.token_hash);
    return null;
  }
  if (Date.parse(row.expires_at) < Date.now()) {
    db.prepare('DELETE FROM local_sessions WHERE token_hash=?').run(row.token_hash);
    return null;
  }
  const account = db.prepare('SELECT * FROM local_accounts WHERE id=?').get(row.account_id);
  if (!account) return null;
  return { token, row, account };
}

function cookieHeader(token, maxAgeMs) {
  const parts = [
    COOKIE + '=' + encodeURIComponent(token),
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
  ];
  if (maxAgeMs === 0) parts.push('Max-Age=0');
  else parts.push('Max-Age=' + Math.floor(maxAgeMs / 1000));
  return parts.join('; ');
}

function clearCookieHeader() {
  return cookieHeader('', 0);
}

/* ---------- account lifecycle ---------- */
function validatePassword(password) {
  const p = String(password || '');
  if (p.length < MIN_PASSWORD) return 'Password must be at least ' + MIN_PASSWORD + ' characters.';
  if (p.length > 200) return 'Password must be 200 characters or fewer.';
  return null;
}

function createOwner(db, opts) {
  const username = normUser(opts.username) || 'owner';
  const password = String(opts.password || '');
  if (hasOwner(db)) return { ok: false, code: 'owner_exists', message: 'This Hub already has an owner account.' };
  const pwErr = validatePassword(password);
  if (pwErr) return { ok: false, code: 'weak_password', message: pwErr };
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = scryptHash(password, salt);
  const id = crypto.randomUUID();
  const ts = new Date().toISOString();
  db.prepare('INSERT INTO local_accounts(id,username,display_name,salt,hash,algo,params,created_at,updated_at,failed_attempts) VALUES(?,?,?,?,?,?,?,?,?,0)')
    .run(id, username, opts.display_name || username, salt, hash, 'scrypt', JSON.stringify(SCRYPT), ts, ts);
  const account = db.prepare('SELECT * FROM local_accounts WHERE id=?').get(id);
  const token = issueSession(db, account);
  return { ok: true, account, token };
}

function login(db, opts) {
  const wanted = normUser(opts.username);
  const account = (wanted && db.prepare('SELECT * FROM local_accounts WHERE lower(username)=?').get(wanted)) || owner(db);
  if (!account) return { ok: false, code: 'no_owner', message: 'No owner account exists yet. Create one to start.' };
  const locked = lockedFor(account);
  if (locked > 0) {
    return {
      ok: false, code: 'locked',
      message: 'Too many wrong passwords. Try again in ' + Math.ceil(locked / 1000) + ' s.',
      retry_after: Math.ceil(locked / 1000),
    };
  }
  const username = normUser(opts.username);
  const password = String(opts.password || '');
  const expected = Buffer.from(account.hash, 'hex');
  let params = SCRYPT;
  try { params = JSON.parse(account.params) || SCRYPT; } catch (e) {}
  const actual = Buffer.from(scryptHash(password, account.salt, params), 'hex');
  const userOk = !username || username === normUser(account.username);
  const passOk = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  if (!userOk || !passOk) {
    const fails = (account.failed_attempts || 0) + 1;
    let lockedUntil = null;
    if (fails >= MAX_FAILS) {
      const extra = Math.min(LOCK_MAX_MS, LOCK_BASE_MS * Math.pow(2, fails - MAX_FAILS));
      lockedUntil = new Date(Date.now() + extra).toISOString();
    }
    db.prepare('UPDATE local_accounts SET failed_attempts=?, locked_until=? WHERE id=?')
      .run(fails, lockedUntil, account.id);
    return {
      ok: false,
      code: lockedUntil ? 'locked' : 'bad_credentials',
      message: lockedUntil
        ? 'Owner name or password does not match. The account is locked for ' + Math.ceil((Date.parse(lockedUntil) - Date.now()) / 1000) + ' s after ' + fails + ' failed attempts.'
        : 'Owner name or password does not match. ' + (MAX_FAILS - fails) + ' attempt' + (MAX_FAILS - fails === 1 ? '' : 's') + ' left before the account locks.',
      attempts_left: Math.max(0, MAX_FAILS - fails),
      retry_after: lockedUntil ? Math.ceil((Date.parse(lockedUntil) - Date.now()) / 1000) : null,
    };
  }
  const ts = new Date().toISOString();
  db.prepare('UPDATE local_accounts SET failed_attempts=0, locked_until=NULL, last_login_at=? WHERE id=?').run(ts, account.id);
  /* Transparent upgrade: if the stored hash was made with older parameters,
     re-hash with the current ones now that the plaintext is known. */
  if (params.N !== SCRYPT.N || params.r !== SCRYPT.r || params.p !== SCRYPT.p || params.keylen !== SCRYPT.keylen) {
    const salt = crypto.randomBytes(16).toString('hex');
    db.prepare('UPDATE local_accounts SET salt=?, hash=?, params=?, updated_at=? WHERE id=?')
      .run(salt, scryptHash(password, salt), JSON.stringify(SCRYPT), ts, account.id);
  }
  const fresh = db.prepare('SELECT * FROM local_accounts WHERE id=?').get(account.id);
  const token = issueSession(db, fresh);
  return { ok: true, account: fresh, token };
}

/* Biometric (Windows Hello) success path: same session issuance as password
   login, clears lockout. Caller must have verified the WebAuthn assertion. */
function biometricLogin(db) {
  const account = owner(db);
  if (!account) return { ok: false, code: 'no_owner', message: 'No owner account exists yet.' };
  const ts = new Date().toISOString();
  db.prepare('UPDATE local_accounts SET failed_attempts=0, locked_until=NULL, last_login_at=? WHERE id=?').run(ts, account.id);
  const fresh = db.prepare('SELECT * FROM local_accounts WHERE id=?').get(account.id);
  return { ok: true, account: fresh, token: issueSession(db, fresh) };
}

function logout(db, req) {
  const token = sessionToken(req);
  if (token) db.prepare('DELETE FROM local_sessions WHERE token_hash=?').run(hashToken(token));
}

function changePassword(db, opts) {
  const account = owner(db);
  if (!account) return { ok: false, code: 'no_owner', message: 'No owner account exists yet.' };
  const check = login(db, { username: account.username, password: opts.current });
  if (!check.ok) return check;
  const pwErr = validatePassword(opts.next);
  if (pwErr) return { ok: false, code: 'weak_password', message: pwErr };
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('UPDATE local_accounts SET salt=?, hash=?, params=?, updated_at=? WHERE id=?')
    .run(salt, scryptHash(String(opts.next), salt), JSON.stringify(SCRYPT), new Date().toISOString(), account.id);
  /* every other session is invalidated; the caller keeps the one it just made */
  db.prepare('DELETE FROM local_sessions WHERE account_id=?').run(account.id);
  const token = issueSession(db, account);
  return { ok: true, token };
}

/* ---------- onboarding state (settings table, so it rides the same safe
   migration as every other owner setting) ---------- */
function onboardingDone(db) {
  const row = db.prepare("SELECT v FROM settings WHERE k='onboarding_completed'").get();
  return !!(row && row.v === '1');
}

function setOnboarding(db, done) {
  const ts = new Date().toISOString();
  const up = db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)');
  up.run('onboarding_completed', done ? '1' : '0');
  up.run('onboarding_completed_at', done ? ts : '');
  return { completed: !!done, completed_at: done ? ts : null };
}

/* rc.90 one-time recovery: rc.89's host-switch loop made correct
   passwords look rejected, and repeated tries could lock the owner
   out. Clear lockout once on upgrade; password/hash untouched. */
function clearLockOnce(db, marker) {
  try {
    const row = db.prepare('SELECT v FROM settings WHERE k=?').get(marker);
    if (row && row.v === '1') return false;
    db.prepare('UPDATE local_accounts SET failed_attempts=0, locked_until=NULL').run();
    db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)').run(marker, '1');
    return true;
  } catch (e) { return false; }
}

/* rc.91 local recovery: proof is reading a one-time code file from this
   PC's Hub data folder. Only the code hash is stored; reset updates only
   the owner row, preserving providers/keys/settings/history. */
function requestRecovery(db, dataDir) {
  const account = owner(db);
  if (!account) return { ok:false, code:'no_owner', message:'No owner account exists yet.' };
  let code=''; while(code.length<12) code+=crypto.randomBytes(9).toString('base64url').replace(/[^A-Za-z0-9]/g,'').toUpperCase(); code=code.slice(0,12);
  const expires = Date.now() + 15*60*1000;
  const up = db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)');
  up.run('auth_recovery_hash', hashToken(code));
  up.run('auth_recovery_expires', String(expires));
  const file = path.join(dataDir, 'nika-recovery-code.txt');
  fs.mkdirSync(dataDir, { recursive:true });
  fs.writeFileSync(file, 'NIKA Hub owner recovery code (valid 15 minutes, single use):\n' + code + '\n', { mode:0o600 });
  return { ok:true, file, expires_at:new Date(expires).toISOString() };
}
function resetWithRecovery(db, opts) {
  const account = owner(db);
  if (!account) return { ok:false, code:'no_owner', message:'No owner account exists yet.' };
  const row = db.prepare("SELECT v FROM settings WHERE k='auth_recovery_hash'").get();
  const exp = db.prepare("SELECT v FROM settings WHERE k='auth_recovery_expires'").get();
  if (!row || !exp || Date.now() > Number(exp.v)) return { ok:false, code:'recovery_expired', message:'Recovery code expired or not requested. Request a new code.' };
  const given = Buffer.from(hashToken(String(opts.code||'').trim().toUpperCase()), 'hex');
  const want = Buffer.from(row.v, 'hex');
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want))
    return { ok:false, code:'recovery_bad_code', message:'Recovery code does not match the code in the file on this PC.' };
  const pwErr = validatePassword(opts.password);
  if (pwErr) return { ok:false, code:'weak_password', message:pwErr };
  const salt = crypto.randomBytes(16).toString('hex');
  const ts = new Date().toISOString();
  db.prepare('UPDATE local_accounts SET salt=?, hash=?, params=?, updated_at=?, failed_attempts=0, locked_until=NULL WHERE id=?')
    .run(salt, scryptHash(String(opts.password), salt), JSON.stringify(SCRYPT), ts, account.id);
  db.prepare("DELETE FROM settings WHERE k IN ('auth_recovery_hash','auth_recovery_expires')").run();
  db.prepare('DELETE FROM local_sessions WHERE account_id=?').run(account.id);
  const fresh = db.prepare('SELECT * FROM local_accounts WHERE id=?').get(account.id);
  return { ok:true, account:fresh, token:issueSession(db, fresh) };
}

function status(db, req) {
  const account = owner(db);
  const session = currentSession(db, req);
  return {
    has_owner: !!account,
    authenticated: !!session,
    username: session ? session.account.username : null,
    display_name: session ? (session.account.display_name || session.account.username) : null,
    locked_for_seconds: account ? Math.ceil(lockedFor(account) / 1000) : 0,
    failed_attempts: account ? account.failed_attempts || 0 : 0,
    onboarding_completed: onboardingDone(db),
    last_login_at: account ? account.last_login_at || null : null,
    created_at: account ? account.created_at : null,
    min_password: MIN_PASSWORD,
  };
}

module.exports = {
  COOKIE, SESSION_MS, MIN_PASSWORD, MAX_FAILS,
  ensureSchema, hasOwner, owner, status, createOwner, login, logout, changePassword,
  currentSession, sessionToken, cookieHeader, clearCookieHeader, biometricLogin,
  touchSession(db, req) {
    const s = currentSession(db, req);
    if (!s) return false;
    db.prepare('UPDATE local_sessions SET last_seen_at=? WHERE token_hash=?')
      .run(new Date().toISOString(), s.row.token_hash);
    return true;
  },
  onboardingDone, setOnboarding, lockedFor, clearLockOnce, requestRecovery, resetWithRecovery, normUser,
};
