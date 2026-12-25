/* Provider connection lifecycle — the owner's law, against the real server.
 *
 * A provider is Connected only after the owner's explicit Connect verified it.
 * Installation, startup, restarts, health checks, model discovery, dashboard
 * refreshes, imports and upgrades must never connect one, and a provider that
 * is not connected must never receive a request.
 *
 * Every assertion drives the real HTTP surface of src/server.js against a real
 * SQLite database and a mock upstream that counts the requests it receives, so
 * "no provider receives a request" is observed, not inferred.
 *
 * Contract: provider_keys.verified_at is written only by an explicit Connect;
 * last_test_ok alone is evidence and never a connection.
 */
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { createRequire } from 'module';
import { DatabaseSync } from 'node:sqlite';
import assert from 'assert';
import { signedInHome } from './local-session.mjs';

const require = createRequire(import.meta.url);
const C = require('../src/core.js');

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log('PASS', name); }
  catch (e) { fail++; console.log('FAIL', name, '—', e.message); }
};
const ta = async (name, fn) => {
  try { await fn(); pass++; console.log('PASS', name); }
  catch (e) { fail++; console.log('FAIL', name, '—', e.message); }
};

/* ------------------------------------------------------------ mock upstream */
const hits = { models: 0, chat: 0, by: {} };
const bump = (kind, provider) => {
  hits[kind]++;
  hits.by[provider] = hits.by[provider] || { models: 0, chat: 0 };
  hits.by[provider][kind]++;
};
const mock = http.createServer((req, res) => {
  const provider = req.headers['x-mock-provider'] || String(req.url).split('/')[1];
  let body = '';
  req.on('data', (c) => body += c);
  req.on('end', () => {
    if (req.url.endsWith('/models')) {
      bump('models', provider);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ data: [{ id: 'mock-1' }] }));
      return;
    }
    bump('chat', provider);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      choices: [{ message: { content: 'OK' } }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }));
  });
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
const mockPort = mock.address().port;

/* ------------------------------------------------------------- server helper */
const procs = [];
function spawnServer(dataDir, port) {
  /* A stale endpoint file from a previous run would report the old port, so a
     restart must publish a fresh one before the test trusts it. */
  try { fs.rmSync(path.join(dataDir, 'hub-endpoint.json'), { force: true }); } catch {}
  const env = { ...process.env, PORT: String(port), NIKA_DATA: dataDir, NIKA_WATCHERS: '0' };
  const p = spawn(process.execPath, ['src/server.js'], { cwd: path.join(process.cwd()), env, stdio: 'pipe' });
  p.log = '';
  p.stdout.on('data', (c) => p.log += c);
  p.stderr.on('data', (c) => p.log += c);
  procs.push(p);
  return p;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitForPort(dataDir, timeout = 15000) {
  const f = path.join(dataDir, 'hub-endpoint.json');
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (fs.existsSync(f)) {
      try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); if (j && j.port) return j.port; } catch {}
    }
    await sleep(60);
  }
  throw new Error('server did not publish an endpoint');
}
async function stopServer(p) {
  if (!p || p.exitCode !== null) return;
  const done = new Promise((r) => p.once('exit', r));
  p.kill('SIGTERM');
  await Promise.race([done, sleep(4000)]);
  if (p.exitCode === null) p.kill('SIGKILL');
}
const tmp = (name) => path.join(os.tmpdir(), 'nika-conn-' + process.pid + '-' + name);
const clean = (d) => { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} };

let port = 19700 + (process.pid % 200);
let data = tmp('main');
clean(data);
let srv = spawnServer(data, port);
let base = 'http://127.0.0.1:' + (await waitForPort(data));
const raw = globalThis.fetch.bind(globalThis);
let cookie = null;
const auth = async () => {
  if (cookie) return cookie;
  const home = await signedInHome(base, raw);
  cookie = home.consoleCookie || home.session || null;
  return cookie;
};
const get = async (p) => {
  const r = await raw(base + p, { headers: { cookie: await auth() } });
  return { status: r.status, j: await r.json().catch(() => ({})) };
};
const post = async (p, body) => {
  const r = await raw(base + p, {
    method: 'POST',
    headers: { cookie: await auth(), 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  return { status: r.status, j: await r.json().catch(() => ({})) };
};
const stateOf = async (id) => {
  const r = await get('/api/providers/lifecycle');
  const row = (r.j.providers || []).find((p) => p.id === id);
  return row ? row.state : null;
};
const connectedCount = async () => (await get('/api/overview')).j.connected_providers;
const chat = async (text) => {
  const token = fs.readFileSync(path.join(data, 'jael-ai-token.txt'), 'utf8').trim();
  const r = await raw(base + '/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'auto:free-first', messages: [{ role: 'user', content: text }], nika: { classification: 'public' } }),
  });
  return { status: r.status, j: await r.json().catch(() => ({})) };
};

/* ---------------------------------------------------------- 1. fresh install */
await ta('fresh installation: every provider is disconnected', async () => {
  const lc = await get('/api/providers/lifecycle');
  const bad = (lc.j.providers || []).filter((p) => p.state === 'connected' || p.verified);
  assert.deepEqual(bad.map((p) => p.id), [], 'no catalogue entry may be connected');
  assert.equal((lc.j.providers || []).length > 50, true, 'the catalogue is listed');
  assert.equal(await connectedCount(), 0, 'overview must report 0 connected');
  const ov = await get('/api/overview');
  assert.equal(ov.j.provider_keys, 0);
});

await ta('fresh installation: no provider receives a request', async () => {
  const r = await chat('hello');
  assert.notEqual(r.status, 200, 'a request with no connected provider must not succeed');
  assert.equal(hits.chat, 0, 'the upstream must not be called');
});

/* --------------------------------- 2. existing credentials do not connect */
const mk = (id, name) => ({
  id, name, base_url: `http://127.0.0.1:${mockPort}/${id}/v1`, api_key: 'sk-test-' + id,
});
await ta('existing credentials: provider stays disconnected until explicitly connected', async () => {
  await post('/api/providers', mk('mocka', 'Mock A'));
  await post('/api/providers', mk('mockb', 'Mock B'));
  await post('/api/models', { id: 'mocka/mock-1', provider_id: 'mocka', upstream_id: 'mock-1', capacity_class: 'free' });
  await post('/api/models', { id: 'mockb/mock-1', provider_id: 'mockb', upstream_id: 'mock-1', capacity_class: 'free' });
  assert.equal(await stateOf('mocka'), 'configured');
  assert.equal(await stateOf('mockb'), 'configured');
  assert.equal(await connectedCount(), 0, 'stored keys must not count as connected');
  const before = hits.chat;
  const r = await chat('should not be sent');
  assert.notEqual(r.status, 200, 'an unconnected provider must not answer');
  assert.equal(hits.chat, before, 'a stored credential must not receive a request');
});

await ta('health check: does not change connection state', async () => {
  await post('/api/models/health/check');
  assert.equal(await stateOf('mocka'), 'configured');
  assert.equal(await connectedCount(), 0, 'a health check must not connect a provider');
});

await ta('model discovery: does not connect providers', async () => {
  const d = await post('/api/discover', { provider_id: 'mocka' });
  assert.equal(d.status, 200);
  assert.equal(await stateOf('mocka'), 'configured');
  assert.equal(await connectedCount(), 0);
});

await ta('dashboard refresh: does not connect providers', async () => {
  for (let i = 0; i < 3; i++) {
    await get('/api/overview');
    await get('/api/providers');
    await get('/api/providers/lifecycle');
    await get('/api/models/hero');
  }
  assert.equal(await connectedCount(), 0);
  assert.equal(await stateOf('mocka'), 'configured');
  assert.equal(hits.chat, 0, 'a dashboard refresh must not send a provider a request');
});

/* --------------------------------------------- 3. explicit connect/disconnect */
await ta('explicit connect: verifies and connects only the selected provider', async () => {
  const r = await post('/api/providers/mocka/connect');
  assert.equal(r.j.ok, true, 'connect must verify: ' + JSON.stringify(r.j.test || r.j.error));
  assert.equal(r.j.state, 'connected');
  assert.equal(await stateOf('mocka'), 'connected');
  assert.equal(await stateOf('mockb'), 'configured', 'the other provider must stay disconnected');
  assert.equal(await connectedCount(), 1);
  const before = { a: hits.by.mocka?.chat || 0, b: hits.by.mockb?.chat || 0 };
  const c = await chat('route to mocka');
  assert.equal(c.status, 200, 'the connected provider must answer: ' + JSON.stringify(c.j.error || c.j));
  assert.equal(c.j.nika.provider, 'mocka');
  assert.equal((hits.by.mocka?.chat || 0), before.a + 1);
  assert.equal((hits.by.mockb?.chat || 0), before.b, 'the unconnected provider must get nothing');
});

/* ------------------------------------------------------------- 4. restart */
await ta('restart: an explicit choice persists, nothing else connects', async () => {
  await stopServer(srv);
  srv = spawnServer(data, port);
  base = 'http://127.0.0.1:' + (await waitForPort(data));
  cookie = null;
  assert.equal(await stateOf('mocka'), 'connected', 'the owner\'s explicit choice survives a restart');
  assert.equal(await stateOf('mockb'), 'configured', 'a credential-bearing provider must not connect on restart');
  assert.equal(await connectedCount(), 1);
});

await ta('restart: the automatic startup health probe connects nothing', async () => {
  // the probe fires ~15s after launch; wait for it, then read the real state
  await sleep(17000);
  assert.equal(await stateOf('mocka'), 'connected');
  assert.equal(await stateOf('mockb'), 'configured', 'the startup probe must not connect mockb');
  assert.equal(await connectedCount(), 1);
  const before = hits.by.mockb?.chat || 0;
  const r = await chat('still mocka');
  assert.equal(r.j.nika.provider, 'mocka');
  assert.equal((hits.by.mockb?.chat || 0), before);
});

/* ------------------------------------ 5. disconnect + failover eligibility */
await ta('explicit disconnect: immediately prevents routing', async () => {
  const r = await post('/api/providers/mocka/disconnect');
  assert.equal(r.j.ok, true);
  assert.equal(r.j.state, 'disconnected');
  assert.equal(await stateOf('mocka'), 'disconnected');
  assert.equal(await connectedCount(), 0);
  const before = hits.by.mocka?.chat || 0;
  const c = await chat('after disconnect');
  assert.notEqual(c.status, 200, 'a disconnected provider must not answer');
  assert.equal((hits.by.mocka?.chat || 0), before, 'a disconnected provider must receive no request');
});

await ta('failover: only an explicitly connected and verified provider is used', async () => {
  const r = await post('/api/providers/mockb/connect');
  assert.equal(r.j.state, 'connected');
  const before = { a: hits.by.mocka?.chat || 0, b: hits.by.mockb?.chat || 0 };
  const c = await chat('fail over to mockb');
  assert.equal(c.status, 200, 'the connected provider must answer: ' + JSON.stringify(c.j.error || c.j));
  assert.equal(c.j.nika.provider, 'mockb', 'routing must pick the connected provider');
  assert.equal((hits.by.mockb?.chat || 0), before.b + 1);
  assert.equal((hits.by.mocka?.chat || 0), before.a, 'the disconnected provider must stay out of failover');
});

/* ------------------------------------------------------------- 6. upgrade */
await ta('upgrade: an old enabled+tested provider is not silently connected', async () => {
  await stopServer(srv);
  const upData = tmp('upgrade');
  clean(upData);
  // 1. create the schema with a throwaway run, then stop it
  const seedPort = port + 1;
  let p = spawnServer(upData, seedPort);
  await waitForPort(upData);
  await stopServer(p);

  // 2. write the rows an older Hub left behind: provider enabled, key enabled
  //    and last_test_ok=1 — but no explicit-connect verification marker.
  const vkey = Buffer.from(fs.readFileSync(path.join(upData, 'vault.key'), 'utf8'), 'hex');
  const db = new DatabaseSync(path.join(upData, 'nika.db'));
  const now = new Date().toISOString();
  db.prepare('INSERT INTO providers VALUES(?,?,?,?,?,?,?)')
    .run('legacy', 'Legacy', `http://127.0.0.1:${mockPort}/legacy/v1`, 'openai-compat', 1, 0, now);
  db.prepare(`INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at,last_test_at,last_test_ok,last_error)
    VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .run('lk1', 'legacy', 'main', C.enc(vkey, 'sk-legacy'), 'free', 1, now, now, 1, null);
  db.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,capabilities,approved,enabled,quality,speed,reliability,source,modality,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run('legacy/mock-1', 'legacy', 'mock-1', 'mock-1', 'free', '{"modality":"chat"}', 1, 1, 50, 50, 50, 'owner', 'chat', now);
  db.close();

  // 3. boot the upgraded install
  srv = spawnServer(upData, port + 2);
  base = 'http://127.0.0.1:' + (await waitForPort(upData));
  cookie = null;
  data = upData;

  assert.equal(await stateOf('legacy'), 'configured', 'an upgraded provider must not arrive connected');
  assert.equal(await connectedCount(), 0);
  const before = hits.by.legacy?.chat || 0;
  const c = await chat('before connect after upgrade');
  assert.notEqual(c.status, 200, 'an upgraded, unverified provider must not answer');
  assert.equal((hits.by.legacy?.chat || 0), before, 'an upgraded provider must receive no request');

  // 4. the automatic startup probe must not promote it either
  await sleep(17000);
  assert.equal(await stateOf('legacy'), 'configured');
  assert.equal(await connectedCount(), 0, 'a health probe must never connect a provider');
  const after = await chat('still not connected');
  assert.notEqual(after.status, 200);
  assert.equal((hits.by.legacy?.chat || 0), before);
});

/* ------------------------------------------- 7. automatic reconnect stays off */
await ta('automatic reconnection is off by default', async () => {
  const s = (await get('/api/settings')).j.settings || {};
  assert.notEqual(String(s.auto_reconnect), '1', 'no auto-reconnect setting may be on');
  const ov = await get('/api/overview');
  assert.equal(ov.j.connected_providers, 0);
});

/* ------------------------- 8. keyless providers obey the same law (rc.77) */
/* A provider that needs no credential — a local runtime or an auth-free
   preset — used to read as Connected the moment its row was enabled, because
   "keyless" was treated as verification. Keyless is only a reason not to need
   a key; the owner's explicit Connect still has to record its proof. */
const mkKeyless = () => ({
  id: 'localk', name: 'Local K', kind: 'local',
  base_url: `http://127.0.0.1:${mockPort}/localk/v1`,
});
await ta('keyless: a catalogue auth-free preset is never connected by itself', async () => {
  const presets = (await get('/api/connect/presets')).j.presets || [];
  const free = presets.filter((p) => p.needs_key === false);
  assert.equal(free.length > 0, true, 'the catalogue has auth-free presets');
  assert.deepEqual(free.filter((p) => p.connected).map((p) => p.id), [],
    'an auth-free preset must not be connected before an explicit Connect');
  const lc = await get('/api/providers/lifecycle');
  const bad = (lc.j.providers || []).filter((p) => p.keyless && (p.state === 'connected' || p.verified));
  assert.deepEqual(bad.map((p) => p.id), [], 'no keyless provider may start connected');
});

await ta('keyless: adding one does not connect it and it receives no request', async () => {
  await post('/api/providers', mkKeyless());
  await post('/api/models', { id: 'localk/mock-1', provider_id: 'localk', upstream_id: 'mock-1', capacity_class: 'free' });
  assert.equal(await stateOf('localk'), 'not_configured');
  assert.equal(await connectedCount(), 0, 'a keyless row is not a connection');
  const before = hits.by.localk?.chat || 0;
  const r = await chat('keyless but unconnected');
  assert.notEqual(r.status, 200, 'an unconnected keyless provider must not answer');
  assert.equal((hits.by.localk?.chat || 0), before, 'it must receive no request');
});

await ta('keyless: health check and discovery do not connect it', async () => {
  await post('/api/models/health/check');
  await post('/api/discover', { provider_id: 'localk' });
  await get('/api/overview');
  assert.equal(await stateOf('localk'), 'not_configured');
  assert.equal(await connectedCount(), 0);
});

await ta('keyless: explicit Connect verifies the provider row, not a phantom key', async () => {
  const r = await post('/api/providers/localk/connect');
  assert.equal(r.j.ok, true, 'connect must verify: ' + JSON.stringify(r.j.test || r.j.error));
  assert.equal(r.j.state, 'connected');
  assert.equal(r.j.test.key_id, null, 'a keyless provider has no key id to mark');
  assert.equal(await stateOf('localk'), 'connected');
  assert.equal(await connectedCount(), 1);
  const keys = (await get('/api/providers/localk/keys')).j.keys || [];
  assert.deepEqual(keys, [], 'no key row may be invented for a keyless provider');
  const before = hits.by.localk?.chat || 0;
  const c = await chat('keyless route');
  assert.equal(c.status, 200, 'the connected keyless provider must answer: ' + JSON.stringify(c.j.error || c.j));
  assert.equal((hits.by.localk?.chat || 0), before + 1);
});

await ta('keyless: disconnect immediately removes routing eligibility', async () => {
  const r = await post('/api/providers/localk/disconnect');
  assert.equal(r.j.ok, true);
  /* A keyless provider has no key row to keep, so after Disconnect it reads as
     needing a Connect again rather than "disconnected with stored keys". What
     must hold is that it is no longer connected and no longer routable. */
  assert.notEqual(r.j.state, 'connected');
  assert.equal(await connectedCount(), 0);
  const before = hits.by.localk?.chat || 0;
  const c = await chat('after keyless disconnect');
  assert.notEqual(c.status, 200, 'a disconnected keyless provider must not answer');
  assert.equal((hits.by.localk?.chat || 0), before, 'it must receive no request');
});

await ta('keyless: an enabled row with no explicit-connect proof is not connected', async () => {
  /* The exact shape an older build left behind: provider enabled, no key,
     no proof. It must read "configured", never Connected, and never route. */
  const db = new DatabaseSync(path.join(data, 'nika.db'));
  db.prepare('UPDATE providers SET enabled=1 WHERE id=?').run('localk');
  db.prepare('DELETE FROM provider_verifications WHERE provider_id=?').run('localk');
  db.close();
  assert.equal(await stateOf('localk'), 'configured', 'enabled keyless without proof is not connected');
  assert.equal(await connectedCount(), 0);
  const before = hits.by.localk?.chat || 0;
  const c = await chat('enabled but unproven keyless');
  assert.notEqual(c.status, 200, 'an unproven keyless provider must not answer');
  assert.equal((hits.by.localk?.chat || 0), before, 'it must receive no request');
});

/* ---------------- 9. Connect answers with the provider's own catalogue */
/* The console's "choose models" step reads this answer. It used to be built
   from the Hub's already-approved models instead, so a fresh provider showed an
   empty catalogue and the misleading "every model is already in your list"
   notice. The Hub's answer must carry the ids the provider actually listed. */
await ta("connect returns the provider's real catalogue, not the approved list", async () => {
  const db = new DatabaseSync(path.join(data, 'nika.db'));
  db.prepare(`INSERT OR REPLACE INTO catalog_presets
    (id,name,base_url,auth,free_tier,docs_url,verified,setup_reason,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?)`)
    .run('catalogmock', 'Catalogue mock', `http://127.0.0.1:${mockPort}/catalogmock/v1`,
      'key', 'free', '', 0, '', new Date().toISOString());
  db.close();
  const r = await post('/api/connect/catalogmock', { api_key: 'sk-catalogue-mock-0001' });
  assert.equal(r.j.ok, true, 'connect must verify: ' + JSON.stringify(r.j.error || r.j.test || r.j));
  assert.equal(r.j.models_found >= 1, true, 'the provider listed at least one model');
  const ids = (r.j.models || []).map((m) => m.model_id + '|' + (m.upstream_id || ''));
  assert.equal(ids.some((x) => x.includes('mock-1')), true,
    'the catalogue carries the upstream model id: ' + JSON.stringify(ids));
  assert.equal((r.j.models || []).every((m) => m.state === 'pending' ? !!m.proposal_id : true), true,
    'a pending entry carries the proposal id the console adds it by');
  assert.equal((r.j.models || []).every((m) => m.state === 'pending' || m.state === 'approved'), true,
    'every entry states whether it is pending or already approved');
  assert.equal(await stateOf('catalogmock'), 'connected', 'a verified key is Connected');
});

/* --------------------------------------------------------------- teardown */
for (const p of procs) await stopServer(p);
mock.close();
clean(tmp('main'));
clean(tmp('upgrade'));
console.log(`\nprovider connection lifecycle: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
