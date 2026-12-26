import assert from 'node:assert';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const CS = require(path.join(ROOT, 'src/clientstatus.js'));
let pass = 0, fail = 0;
const t = (n, fn) => { try { fn(); pass++; console.log('PASS', n); }
  catch (e) { fail++; console.log('FAIL', n, '-', e.message); } };
const ctx = { version: '1.0.0-rc.101', bootId: 'boot-now',
  bootAt: '2026-12-23T07:00:00.000Z' };

t('version rc61', () => assert.equal(
  JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version,
  '1.0.0-rc.101'));
t('no request = not stale, not current', () => {
  const a = CS.assessLastRequest(null, ctx);
  assert.deepEqual([a.present, a.current, a.stale], [false, false, false]); });
t('pre-rc55 blocked request is stale older_version', () => {
  const a = CS.assessLastRequest({ id: 'r1', hub_version: '1.0.0-rc.52',
    boot_id: 'boot-old', created_at: '2026-12-23T01:22:10.824Z' }, ctx);
  assert.deepEqual([a.current, a.stale, a.reason],
    [false, true, 'older_version']); });
t('same version previous process is stale', () => {
  const a = CS.assessLastRequest({ id: 'r2', hub_version: '1.0.0-rc.101',
    boot_id: 'boot-old', created_at: '2026-12-23T08:00:00.000Z' }, ctx);
  assert.equal(a.reason, 'previous_process'); });
t('legacy unstamped pre-boot request is stale', () => {
  const a = CS.assessLastRequest({ id: 'r3', hub_version: null, boot_id: null,
    created_at: '2026-12-23T01:22:10.824Z' }, ctx);
  assert.equal(a.reason, 'before_current_process'); });
t('current boot request is current', () => {
  const a = CS.assessLastRequest({ id: 'r4', hub_version: '1.0.0-rc.101',
    boot_id: 'boot-now', created_at: '2026-12-23T07:05:00.000Z' }, ctx);
  assert.deepEqual([a.current, a.stale, a.reason], [true, false, 'current']); });
t('owner-cleared exact request is not current', () => {
  const a = CS.assessLastRequest({ id: 'r4', hub_version: '1.0.0-rc.101',
    boot_id: 'boot-now', created_at: '2026-12-23T07:05:00.000Z' },
    { ...ctx, clearedRequestId: 'r4' });
  assert.deepEqual([a.current, a.cleared, a.reason],
    [false, true, 'cleared_by_owner']); });
t('new request after clear is current again', () => {
  const a = CS.assessLastRequest({ id: 'r5', hub_version: '1.0.0-rc.101',
    boot_id: 'boot-now', created_at: '2026-12-23T07:06:00.000Z' },
    { ...ctx, clearedRequestId: 'r4' });
  assert.equal(a.current, true); });

/* liveData integration: stale failure must not display as current
   "not working"; history row preserved; current success connects. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika-rc60-'));
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const B44 = require(path.join(ROOT, 'src/base44.js'));
const db = openDb(path.join(tmp, 'nika.db'));
const set = (k, v) => db.prepare(
  'INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)').run(k, v);
const setting = k => db.prepare('SELECT v FROM settings WHERE k=?').get(k)?.v;
set('gateway_boot_id', 'boot-now'); set('gateway_boot_at', ctx.bootAt);
set('gateway_version', '1.0.0-rc.101');
db.prepare(`INSERT INTO requests(id,client_id,requested_model,classification,
  status,modality,error,created_at,hub_version,boot_id)
  VALUES(?,?,?,?,?,'chat',?,?,?,?)`).run('old-blocked', 'claude-desktop',
  'claude-hub-auto', 'confidential', 'blocked',
  'local_only_unavailable', '2026-12-23T01:22:10.824Z',
  '1.0.0-rc.52', 'boot-old');
const claude = () => B44.liveData(db, 8317, setting)
  .clients.find(c => c.id === 'claude-desktop');
t('stale blocked card = unverified + historical, not not-working', () => {
  const c = claude();
  assert.equal(c.status, 'configured_unverified');
  assert.equal(c.lastRequest.stale, true);
  assert.equal(c.lastRequest.staleReason, 'older_version');
  assert.match(c.note, /Historical request/);
  assert.match(c.note, /kept in Activity/); });
t('refresh marker clears display, history row preserved', () => {
  set('client_status_cleared_claude-desktop', JSON.stringify(
    { request_id: 'old-blocked', cleared_at: ctx.bootAt }));
  const c = claude();
  assert.equal(c.lastRequest.cleared, true);
  assert.match(c.note, /history only/);
  assert.equal(db.prepare(
    "SELECT COUNT(*) n FROM requests WHERE id='old-blocked'").get().n, 1); });
t('current-boot success connects', () => {
  db.prepare(`INSERT INTO requests(id,client_id,requested_model,classification,
    status,provider,upstream_model,modality,created_at,hub_version,boot_id)
    VALUES(?,?,?,?,?,?,?,'chat',?,?,?)`).run('new-ok', 'claude-desktop',
    'claude-hub-auto', 'internal', 'ok', 'google', 'gemini-x',
    '2026-12-23T07:05:00.000Z', '1.0.0-rc.101', 'boot-now');
  const c = claude();
  assert.equal(c.status, 'connected');
  assert.equal(c.lastRequest.current, true); });
t('current-boot failure is not-working (not hidden)', () => {
  db.prepare(`INSERT INTO requests(id,client_id,requested_model,classification,
    status,modality,error,created_at,hub_version,boot_id)
    VALUES(?,?,?,?,?,'chat',?,?,?,?)`).run('new-blocked', 'claude-desktop',
    'claude-hub-auto', 'restricted', 'blocked', 'classification_blocked',
    '2026-12-23T07:06:00.000Z', '1.0.0-rc.101', 'boot-now');
  const c = claude();
  assert.equal(c.status, 'configured_not_working');
  assert.equal(c.lastRequest.current, true); });

const server = fs.readFileSync(path.join(ROOT, 'src/server.js'), 'utf8');
const feats = fs.readFileSync(
  path.join(ROOT, 'public/base44/app-features.js'), 'utf8');
const live = fs.readFileSync(
  path.join(ROOT, 'public/base44/gateway-api-live.js'), 'utf8');
t('gateway evidence on healthz/runtime', () => {
  assert.match(server, /BOOT_ID=crypto\.randomUUID\(\)/);
  assert.match(server, /'\/healthz'.*gatewayEvidence/);
  assert.match(server, /'\/nika\/v1\/runtime'.*gatewayEvidence/); });
t('all request inserts stamped version+boot', () =>
  assert.ok((server.match(/hub_version,boot_id/g) || []).length >= 6));
t('status + refresh routes preserve history', () => {
  assert.match(server, /\/api\/clients\/:id\/status\/refresh/);
  assert.match(server, /preserved_history:true/);
  assert.doesNotMatch(server, /DELETE FROM requests WHERE client_id/); });
t('UI Refresh status button + handler + historical label', () => {
  assert.match(feats, /client-refresh-status/);
  assert.match(feats, /historical/);
  assert.match(live, /status\/refresh/); });

console.log(`rc60: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
