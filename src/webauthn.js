'use strict';
/* NIKA Hub — optional biometric unlock (Windows Hello / platform passkey).

   Local only: WebAuthn with RP ID "localhost" (the desktop shell loads the
   console from http://localhost:<port>, a secure context). The private key
   never leaves Windows Hello / the platform authenticator; this Hub stores
   only the credential id and public key in its own database. Password
   sign-in always remains available as fallback. No network, no cloud. */
const crypto = require('crypto');

const RP_ID = 'localhost';
const RP_NAME = 'NIKA Hub';
const challenges = new Map(); // challenge -> {purpose, expires}

function ensureSchema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS webauthn_credentials(
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    public_key_jwk TEXT NOT NULL,
    sign_count INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    created_at TEXT NOT NULL,
    last_used_at TEXT)`);
}

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const unb64u = (s) => Buffer.from(String(s || ''), 'base64url');

function newChallenge(purpose) {
  const c = b64u(crypto.randomBytes(32));
  challenges.set(c, { purpose, expires: Date.now() + 5 * 60 * 1000 });
  for (const [k, v] of challenges) if (v.expires < Date.now()) challenges.delete(k);
  return c;
}
function takeChallenge(c, purpose) {
  const row = challenges.get(String(c || ''));
  challenges.delete(String(c || ''));
  return !!(row && row.purpose === purpose && row.expires >= Date.now());
}

/* Minimal CBOR decoder (maps, arrays, strings, bytes, ints, bool/null) —
   enough for attestationObject and COSE keys. */
function cborDecode(buf, offset) {
  let pos = offset || 0;
  function read() {
    const ib = buf[pos++];
    const major = ib >> 5;
    let arg = ib & 31;
    if (arg === 24) arg = buf[pos++];
    else if (arg === 25) { arg = buf.readUInt16BE(pos); pos += 2; }
    else if (arg === 26) { arg = buf.readUInt32BE(pos); pos += 4; }
    else if (arg === 27) { arg = Number(buf.readBigUInt64BE(pos)); pos += 8; }
    else if (arg > 27) throw new Error('cbor: unsupported additional info');
    switch (major) {
      case 0: return arg;
      case 1: return -1 - arg;
      case 2: { const v = buf.subarray(pos, pos + arg); pos += arg; return Buffer.from(v); }
      case 3: { const v = buf.toString('utf8', pos, pos + arg); pos += arg; return v; }
      case 4: { const a = []; for (let i = 0; i < arg; i++) a.push(read()); return a; }
      case 5: { const m = new Map(); for (let i = 0; i < arg; i++) { const k = read(); m.set(k, read()); } return m; }
      case 7: return arg === 20 ? false : arg === 21 ? true : arg === 22 ? null : arg;
      default: throw new Error('cbor: unsupported major type ' + major);
    }
  }
  const value = read();
  return { value, bytesRead: pos - (offset || 0) };
}

function coseToJwk(cose) {
  const kty = cose.get(1), alg = cose.get(3);
  if (kty === 2) { // EC2
    const crv = cose.get(-1);
    const curve = crv === 1 ? 'P-256' : crv === 2 ? 'P-384' : crv === 3 ? 'P-521' : null;
    if (!curve) throw new Error('unsupported EC curve');
    return { kty: 'EC', crv: curve, x: b64u(cose.get(-2)), y: b64u(cose.get(-3)), alg };
  }
  if (kty === 3) { // RSA
    return { kty: 'RSA', n: b64u(cose.get(-1)), e: b64u(cose.get(-2)), alg };
  }
  if (kty === 1) { // OKP Ed25519
    return { kty: 'OKP', crv: 'Ed25519', x: b64u(cose.get(-2)), alg };
  }
  throw new Error('unsupported COSE key type ' + kty);
}

function parseAuthData(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 37) throw new Error('authenticator data too short');
  const rpIdHash = buf.subarray(0, 32);
  const flags = buf[32];
  const signCount = buf.readUInt32BE(33);
  let rest = buf.subarray(37);
  let credentialId = null, publicKeyJwk = null;
  if (flags & 0x40) { // AT: attested credential data
    const credIdLen = rest.readUInt16BE(16);
    credentialId = rest.subarray(18, 18 + credIdLen);
    const cose = cborDecode(rest, 18 + credIdLen);
    publicKeyJwk = coseToJwk(cose.value);
  }
  return { rpIdHash, flags, signCount, credentialId, publicKeyJwk };
}

function checkClientData(clientDataJSON, type, purpose) {
  const cd = JSON.parse(Buffer.from(clientDataJSON).toString('utf8'));
  if (cd.type !== type) throw new Error('unexpected clientData type');
  if (!takeChallenge(cd.challenge, purpose)) throw new Error('challenge expired or unknown — try again');
  const origin = new URL(cd.origin);
  if (!['localhost', '127.0.0.1'].includes(origin.hostname)) throw new Error('origin is not this Hub');
  return cd;
}
function checkRpAndFlags(auth) {
  const expect = crypto.createHash('sha256').update(RP_ID).digest();
  if (!crypto.timingSafeEqual(Buffer.from(auth.rpIdHash), expect)) throw new Error('RP ID mismatch');
  if (!(auth.flags & 0x01)) throw new Error('user presence not verified');
  if (!(auth.flags & 0x04)) throw new Error('biometric/PIN user verification required');
}

function credentials(db) {
  ensureSchema(db);
  return db.prepare('SELECT id, sign_count, transports, created_at, last_used_at FROM webauthn_credentials ORDER BY created_at').all();
}

function registrationOptions(db, account) {
  ensureSchema(db);
  return {
    challenge: newChallenge('register'),
    rp: { id: RP_ID, name: RP_NAME },
    user: { id: b64u(Buffer.from(account.id)), name: account.username, displayName: account.display_name || account.username },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }, { type: 'public-key', alg: -8 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
    attestation: 'none',
    timeout: 120000,
    excludeCredentials: credentials(db).map((c) => ({ type: 'public-key', id: c.id })),
  };
}

function verifyRegistration(db, account, response) {
  ensureSchema(db);
  const att = cborDecode(unb64u(response.attestationObject)).value;
  checkClientData(unb64u(response.clientDataJSON), 'webauthn.create', 'register');
  const auth = parseAuthData(att.get('authData'));
  checkRpAndFlags(auth);
  if (!auth.credentialId || !auth.publicKeyJwk) throw new Error('no credential in attestation');
  const id = b64u(auth.credentialId);
  db.prepare('INSERT OR REPLACE INTO webauthn_credentials(id,account_id,public_key_jwk,sign_count,transports,created_at) VALUES(?,?,?,?,?,?)')
    .run(id, account.id, JSON.stringify(auth.publicKeyJwk), auth.signCount,
      JSON.stringify(response.transports || []), new Date().toISOString());
  return { id };
}

function authOptions(db) {
  const creds = credentials(db);
  if (!creds.length) return null;
  return {
    challenge: newChallenge('auth'),
    rpId: RP_ID,
    allowCredentials: creds.map((c) => ({ type: 'public-key', id: c.id })),
    userVerification: 'required',
    timeout: 120000,
  };
}

function verifyAssertion(db, response) {
  ensureSchema(db);
  const row = db.prepare('SELECT * FROM webauthn_credentials WHERE id=?').get(String(response.id || ''));
  if (!row) throw new Error('unknown credential');
  const clientDataJSON = unb64u(response.clientDataJSON);
  checkClientData(clientDataJSON, 'webauthn.get', 'auth');
  const authData = unb64u(response.authenticatorData);
  const auth = parseAuthData(authData);
  checkRpAndFlags(auth);
  if (auth.signCount > 0 && row.sign_count > 0 && auth.signCount <= row.sign_count) {
    throw new Error('signature counter did not increase (possible cloned credential)');
  }
  const jwk = JSON.parse(row.public_key_jwk);
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const signed = Buffer.concat([authData, crypto.createHash('sha256').update(clientDataJSON).digest()]);
  const sig = unb64u(response.signature);
  let ok = false;
  if (jwk.kty === 'EC') ok = crypto.verify('sha256', signed, { key, dsaEncoding: 'der' }, sig);
  else if (jwk.kty === 'RSA') ok = crypto.verify('sha256', signed, { key, padding: crypto.constants.RSA_PKCS1_PADDING }, sig);
  else if (jwk.kty === 'OKP') ok = crypto.verify(null, signed, key, sig);
  if (!ok) throw new Error('signature verification failed');
  db.prepare('UPDATE webauthn_credentials SET sign_count=?, last_used_at=? WHERE id=?')
    .run(auth.signCount, new Date().toISOString(), row.id);
  return row;
}

function removeAll(db) {
  ensureSchema(db);
  return db.prepare('DELETE FROM webauthn_credentials').run().changes;
}

module.exports = {
  RP_ID, ensureSchema, credentials, registrationOptions, verifyRegistration,
  authOptions, verifyAssertion, removeAll, cborDecode, coseToJwk, parseAuthData,
};
