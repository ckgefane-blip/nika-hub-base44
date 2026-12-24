/* rc73: build version 1.0.0-rc.76 — one version across package metadata,
   the NSIS installer script and the running console's About/gateway display.
   Plus the owner's confidential-traffic policy: 'local_only' stays the
   fail-closed default, 'approved_cloud' is an explicit opt-in that lets
   CONFIDENTIAL content use the owner's approved providers, and RESTRICTED
   content (credentials) stays local-only under either policy. */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import assert from 'node:assert';
import { openDb } from '../src/db.js'; import C from '../src/core.js';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const V = '1.0.0-rc.76';
let pass = 0, fail = 0;
async function t(n, fn) {
  try { await fn(); pass++; console.log('PASS', n) }
  catch (e) { fail++; console.log('FAIL', n, e.message) }
}

await t('version rc73 in package.json', () =>
  assert.equal(JSON.parse(read('package.json')).version, V));
await t('installer script carries rc73 and no stale rc72', () => {
  const nsi = read('electron/installer.nsi');
  assert.ok(nsi.includes('!define APPVERSION "' + V + '"'), 'APPVERSION');
  assert.ok(nsi.includes('VIProductVersion "1.0.0.76"'), 'VIProductVersion');
  assert.ok(nsi.includes('VIFileVersion "1.0.0.76"'), 'VIFileVersion');
  assert.ok(!/1\.0\.0-rc\.7[0123]/.test(nsi), 'no earlier rc left in installer');
  assert.ok(nsi.includes('NIKA-AI-HUB-Setup-${APPVERSION}.exe'), 'OutFile follows APPVERSION');
});
await t('confidential_routing is an allowlisted, validated setting', () => {
  const s = read('src/server.js');
  assert.ok(s.includes("'confidential_routing'"), 'allowlist entry');
  assert.ok(s.includes('confidential_routing must be local_only or approved_cloud'), 'validation');
});
await t('default policy is local_only', () => {
  const s = read('src/server.js');
  assert.ok(s.includes("setting('confidential_routing')||'local_only'"), 'default');
  assert.ok(s.includes("if(classification==='restricted')return true;"), 'restricted always local');
});

// ---- shared classifier: false positives corrected centrally --------------
await t('type annotations are not credentials', () => {
  for (const text of ['password: str', 'access_token: bytes', 'api_key: SecretStr',
    'secret: str = os.environ["X"]', 'account_number: int', 'patient_id: str',
    'token: Optional[str]', 'const token = await getToken()'])
    assert.equal(C.classifyRequest('internal', { user: text }).classification, 'internal', text);
});
await t('genuine PII and credentials are still detected', () => {
  assert.equal(C.classifyRequest('internal', { user: 'contact awore@example.com' }).classification, 'confidential');
  assert.equal(C.classifyRequest('internal', { user: 'My salary is 450000 naira' }).classification, 'confidential');
  assert.equal(C.classifyRequest('internal', { user: 'password: q7' }).classification, 'restricted');
  assert.equal(C.classifyRequest('internal', { user: 'sk-' + 'a'.repeat(24) }).classification, 'restricted');
});

// ---- live: a confidential request with no local model --------------------
const TOKEN = 'nika_rc73_token_123456';
function seed(data, extraSettings = {}) {
  fs.mkdirSync(data, { recursive: true });
  const db = openDb(path.join(data, 'nika.db'));
  const now = new Date().toISOString();
  db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at)
    VALUES('claude-desktop','Claude Desktop','desktop',1,0,'auto:free-first',?)`).run(now);
  db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at)
    VALUES('tok-rc73','claude-desktop',?,'inference,models',0,?)`)
    .run(C.hash(TOKEN), now);
  const set = db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
  set.run('paid_ceiling_usd', '0');
  set.run('watch_catalog', '0'); set.run('watch_provider_models', '0');
  set.run('watch_official_pages', '0');
  set.run('health_probe_interval_min', '0');
  for (const [k, v] of Object.entries(extraSettings)) set.run(k, v);
  db.close();
}
async function withHub(port, data, fn) {
  const hub = spawn(process.execPath, [path.join(ROOT, 'src/server.js')],
    { env: { ...process.env, NIKA_DATA: data, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  hub.stdout.on('data', c => log += c); hub.stderr.on('data', c => log += c);
  try {
    for (let i = 0; i < 80; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}/healthz`); if (r.ok) break; } catch {}
      await new Promise(r => setTimeout(r, 250));
    }
    const call = async body => {
      const r = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify(body) });
      const text = await r.text(); let j = null;
      try { j = JSON.parse(text); } catch {}
      return { status: r.status, j, text };
    };
    return await fn(call, () => log);
  } finally { hub.kill(); }
}
const chat = text => ({ model: 'auto:free-first', max_tokens: 32,
  messages: [{ role: 'user', content: text }] });
const PII = 'contact a@example.co.uk and confirm.';
const SECRET = 'password: q7';

const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'nika-rc73-a-'));
seed(path.join(dirA, 'data'));
await withHub(18481, path.join(dirA, 'data'), async (call) => {
  await t('default: confidential content fails closed with a named reason', async () => {
    const r = await call(chat(PII));
    assert.equal(r.status, 403, r.text.slice(0, 300));
    assert.equal(r.j.error.code, 'classification_blocked');
    assert.ok(/Fail-closed/.test(r.j.error.message), r.j.error.message);
    assert.ok(/pii\.email/.test(r.j.error.message), 'names the raising rule: ' + r.j.error.message);
    assert.ok(!r.text.includes('a@example.co.uk'), 'matched value never returned');
  });
  await t('default: credential content stays restricted', async () => {
    const r = await call(chat(SECRET));
    assert.equal(r.status, 403, r.text.slice(0, 300));
    assert.equal(r.j.error.code, 'classification_blocked');
  });
});

const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'nika-rc73-b-'));
seed(path.join(dirB, 'data'), { confidential_routing: 'approved_cloud' });
await withHub(18482, path.join(dirB, 'data'), async (call) => {
  await t('approved_cloud: confidential content is no longer classification-blocked', async () => {
    const r = await call(chat(PII));
    assert.notEqual(r.status, 403, r.text.slice(0, 300));
    assert.notEqual(r.j?.error?.code, 'classification_blocked', r.text.slice(0, 300));
    assert.equal(r.j.error.code, 'no_eligible_model');
  });
  await t('approved_cloud: restricted credentials still fail closed', async () => {
    const r = await call(chat(SECRET));
    assert.equal(r.status, 403, r.text.slice(0, 300));
    assert.equal(r.j.error.code, 'classification_blocked');
    assert.ok(/Fail-closed/.test(r.j.error.message));
  });
});

console.log(`\nrc73: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
