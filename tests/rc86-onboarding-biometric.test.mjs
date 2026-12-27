/* rc.86/87: full-screen onboarding + optional Windows Hello biometric unlock.
   Simulated platform authenticator: real EC P-256 key, CBOR attestation
   (fmt none), signed assertion — server verification is exercised for real. */
import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('PASS', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); } };

/* --- onboarding: full-screen branded, skippable/revisitable preserved --- */
const css = fs.readFileSync(path.join(ROOT, 'public/redesign/onboarding.css'), 'utf8');
const js = fs.readFileSync(path.join(ROOT, 'public/redesign/onboarding.js'), 'utf8');
t('onboarding scrim is full-screen Hub Navy', () =>
  assert.ok(css.includes('.nika-tour-scrim{position:fixed;inset:0;background:#0B1F33')));
t('onboarding card fills viewport, no radius', () =>
  assert.ok(css.includes('width:100%;height:100%') && css.includes('border-radius:0')));
t('onboarding brand teal + logo lockup', () =>
  assert.ok(css.includes('#17C3AE') && js.includes("logo.alt = 'NIKA Hub'")));
t('skip/back/next + escape + persist preserved', () =>
  assert.ok(js.includes('Skip for now') && js.includes('Escape') &&
    js.includes('/api/onboarding/complete') && js.includes('window.NikaOnboarding')));
t('biometric toggle in account menu handler', () =>
  assert.ok(js.includes('biometric-toggle') && js.includes('navigator.credentials.create')));

/* --- WebAuthn simulated authenticator --- */
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT)");
const LOCAL_AUTH = require(path.join(ROOT, 'src/localauth.js'));
const WEBAUTHN = require(path.join(ROOT, 'src/webauthn.js'));
LOCAL_AUTH.ensureSchema(db);
const owner = LOCAL_AUTH.createOwner(db, { username: 'owner', password: 'correct horse battery' });
assert.ok(owner.ok);

function cborEncode(v) {
  if (typeof v === 'number') {
    if (v >= 0) return v < 24 ? Buffer.from([v]) : Buffer.from([0x18, v]);
    const n = -1 - v; return n < 24 ? Buffer.from([0x20 | n]) : Buffer.from([0x38, n]);
  }
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([Buffer.from([0x60 | b.length]), b]); }
  if (Buffer.isBuffer(v)) {
    const head = v.length < 24 ? Buffer.from([0x40 | v.length])
      : v.length < 256 ? Buffer.from([0x58, v.length]) : Buffer.from([0x59, v.length >> 8, v.length & 255]);
    return Buffer.concat([head, v]);
  }
  if (v instanceof Map) {
    const parts = [Buffer.from([0xa0 | v.size])];
    for (const [k, val] of v) parts.push(cborEncode(k), cborEncode(val));
    return Buffer.concat(parts);
  }
  throw new Error('cbor encode unsupported');
}

const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = publicKey.export({ format: 'jwk' });
const credId = crypto.randomBytes(32);
const cose = new Map([[1, 2], [3, -7], [-1, 1],
  [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
function authData(signCount, withCred) {
  const rpHash = crypto.createHash('sha256').update('localhost').digest();
  const flags = withCred ? 0x45 : 0x05; // UP+UV (+AT)
  const head = Buffer.alloc(37); rpHash.copy(head, 0); head[32] = flags;
  head.writeUInt32BE(signCount, 33);
  if (!withCred) return head;
  const len = Buffer.alloc(2); len.writeUInt16BE(credId.length, 0);
  return Buffer.concat([head, Buffer.alloc(16), len, credId, cborEncode(cose)]);
}
const clientData = (type, challenge) => Buffer.from(JSON.stringify(
  { type, challenge, origin: 'http://localhost:8317', crossOrigin: false }));

let regOpts;
t('registration options: platform, UV required, RP localhost', () => {
  regOpts = WEBAUTHN.registrationOptions(db, owner.account);
  assert.equal(regOpts.rp.id, 'localhost');
  assert.equal(regOpts.authenticatorSelection.authenticatorAttachment, 'platform');
  assert.equal(regOpts.authenticatorSelection.userVerification, 'required');
});
t('registration verifies and stores public key only', () => {
  const att = cborEncode(new Map([['fmt', 'none'], ['attStmt', new Map()],
    ['authData', authData(0, true)]]));
  const r = WEBAUTHN.verifyRegistration(db, owner.account, {
    clientDataJSON: clientData('webauthn.create', regOpts.challenge).toString('base64url'),
    attestationObject: att.toString('base64url'), transports: ['internal'] });
  assert.equal(r.id, credId.toString('base64url'));
  assert.equal(WEBAUTHN.credentials(db).length, 1);
});
t('assertion verifies; biometric login issues session', () => {
  const o = WEBAUTHN.authOptions(db);
  const cd = clientData('webauthn.get', o.challenge);
  const ad = authData(1, false);
  const sig = crypto.sign('sha256',
    Buffer.concat([ad, crypto.createHash('sha256').update(cd).digest()]),
    { key: privateKey, dsaEncoding: 'der' });
  WEBAUTHN.verifyAssertion(db, { id: credId.toString('base64url'),
    clientDataJSON: cd.toString('base64url'),
    authenticatorData: ad.toString('base64url'), signature: sig.toString('base64url') });
  const login = LOCAL_AUTH.biometricLogin(db);
  assert.ok(login.ok && login.token);
});
t('replayed challenge rejected', () => {
  const o = WEBAUTHN.authOptions(db);
  const cd = clientData('webauthn.get', o.challenge);
  const ad = authData(2, false);
  const sig = crypto.sign('sha256',
    Buffer.concat([ad, crypto.createHash('sha256').update(cd).digest()]),
    { key: privateKey, dsaEncoding: 'der' });
  const resp = { id: credId.toString('base64url'),
    clientDataJSON: cd.toString('base64url'),
    authenticatorData: ad.toString('base64url'), signature: sig.toString('base64url') };
  WEBAUTHN.verifyAssertion(db, resp);
  assert.throws(() => WEBAUTHN.verifyAssertion(db, resp), /challenge/);
});
t('password fallback untouched', () => {
  assert.ok(LOCAL_AUTH.login(db, { username: 'owner', password: 'correct horse battery' }).ok);
  assert.ok(!LOCAL_AUTH.login(db, { username: 'owner', password: 'wrong password here' }).ok);
});
t('remove disables biometric, password still works', () => {
  assert.equal(WEBAUTHN.removeAll(db), 1);
  assert.equal(WEBAUTHN.authOptions(db), null);
  assert.ok(LOCAL_AUTH.login(db, { username: 'owner', password: 'correct horse battery' }).ok);
});
t('auth page offers Windows Hello only when enabled; electron uses localhost', () => {
  const page = fs.readFileSync(path.join(ROOT, 'src/authpage.js'), 'utf8');
  const main = fs.readFileSync(path.join(ROOT, 'electron/main.js'), 'utf8');
  assert.ok(page.includes('Unlock with Windows Hello') && page.includes('o.biometric'));
  assert.ok(main.includes("http://localhost:"));
});

console.log(`\nrc86-onboarding-biometric: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
