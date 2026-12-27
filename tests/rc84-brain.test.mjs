/* rc.84 Brain honesty: OFF stops learning/supervision/score, failures
 * feed reliability, score is labelled reliability (not quality), voice
 * never claims log-only actions executed, sensors real-or-Unknown,
 * modes advisory, judge/prediction retired, guardrails wired. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createBrain } from '../src/brain.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const HUB2 = require(path.join(ROOT, 'src/hub2.js'));
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function harness({ sensors = {}, loggedOnly = false } = {}) {
  const actions = [];
  const brain = createBrain({
    sensors: () => sensors,
    actions: {
      execute: async (a) => {
        actions.push(a.kind);
        return loggedOnly ? { ok: true, executed: false, loggedOnly: true } : { ok: true };
      },
      notify: () => {},
    },
  });
  return { brain, actions };
}
const NORMAL = { internet: true, externalReadyRoutes: 3, localReady: true, localInstalled: true };

test('OFF (paused/killed): no learning recording, no adaptive order', () => {
  const { brain } = harness({ sensors: NORMAL });
  brain.recordOutcome({ id: 'a', providerId: 'p', modelId: 'm', status: 200 });
  brain.pause();
  assert.deepEqual(
    brain.recordOutcome({ id: 'b', providerId: 'p', modelId: 'm', status: 500 }),
    { recorded: false, reason: 'off' });
  assert.equal(brain.getState().learning.totalOutcomes, 1);
  assert.equal(brain.getState().learning.recording, false);
  assert.equal(brain.getState().learning.adaptive, false);
  assert.deepEqual(brain.suggestedOrder(['x', 'p:m']), ['x', 'p:m']);
  brain.resume(); brain.kill();
  assert.equal(brain.recordOutcome({ id: 'c', status: 200 }).recorded, false);
});

test('failure outcomes discriminate reliability; score labelled, quality null', () => {
  const { brain } = harness({ sensors: NORMAL });
  for (let i = 0; i < 4; i++)
    brain.recordOutcome({ id: 'ok' + i, providerId: 'p', modelId: 'good', status: 200, latencyMs: 100 });
  for (let i = 0; i < 4; i++)
    brain.recordOutcome({ id: 'bad' + i, providerId: 'p', modelId: 'bad', status: 503, latencyMs: 100 });
  const scores = brain.routeScores();
  assert.ok(scores['p:good'].score > scores['p:bad'].score);
  assert.equal(scores['p:bad'].failures, 4);
  assert.equal(scores['p:bad'].successes, 0);
  assert.equal(scores['p:good'].qualityScore, null);
  assert.equal(scores['p:good'].scoreKind, 'reliability');
  assert.match(scores['p:good'].scoreLabel, /reliability score.*quality not measured/);
  const learn = brain.getState().learning;
  assert.equal(learn.successes, 4); assert.equal(learn.failures, 4);
  assert.equal(learn.qualitySamples, 0);
  assert.deepEqual(brain.suggestedOrder(['p:bad', 'p:good']), ['p:good', 'p:bad']);
});

test('diagnosis records provider/key/model failures once; network/bad-request do not penalise', async () => {
  const { brain } = harness({ sensors: NORMAL, loggedOnly: true });
  // Same attempt id as a server brainOutcome would use: counted once.
  brain.recordOutcome({ id: 'r1:p/m:0', providerId: 'p', modelId: 'p/m', status: 503 });
  await brain.handleEvent({ type: 'error', id: 'r1:p/m:0', status: 503, providerId: 'p', modelId: 'p/m' });
  assert.equal(brain.routeScores()['p:p/m'].samples, 1);
  assert.equal(brain.routeScores()['p:p/m'].failures, 1);
  const voice = brain.getVoice().find((v) => v.key.startsWith('provider:'));
  assert.match(voice.did, /Logged .*Not executed by the Brain/);
  assert.doesNotMatch(voice.did, /^Cooled that route down and switched/);

  await brain.handleEvent({ type: 'error', id: 'r2', status: 400, code: 'invalid request', providerId: 'p', modelId: 'x' });
  assert.equal(brain.routeScores()['p:x'], undefined);

  const off = harness({ sensors: { ...NORMAL, internet: false }, loggedOnly: true });
  await off.brain.handleEvent({ type: 'error', id: 'r3', status: 503, providerId: 'p', modelId: 'y' });
  assert.equal(off.brain.routeScores()['p:y'], undefined); // network, not route fault
  const modeVoice = off.brain.getVoice().find((v) => v.key === 'mode:OFFLINE');
  assert.match(modeVoice.did, /Logged a recommendation/);
  assert.match(modeVoice.did, /Not executed by the Brain/);
});

test('logged-only key action: voice honest, key not claimed disabled', async () => {
  const { brain } = harness({ sensors: NORMAL, loggedOnly: true });
  await brain.handleEvent({ type: 'error', id: 'k1e', status: 401, code: 'invalid_api_key', keyId: 'key-1', providerId: 'p' });
  assert.deepEqual(brain.getState().disabledKeys, []);
  const voice = brain.getVoice('urgent').find((v) => v.key === 'key-rejected:key-1');
  assert.match(voice.did, /Logged the rejected key/);
  assert.match(voice.did, /did not disable the key itself/);
  assert.equal(brain.routeScores()['p:unknown'].failures, 1);
});

test('prediction retired; dormant state honest; mode advisory', () => {
  const { brain } = harness({ sensors: NORMAL });
  const pred = brain.predict({ routeKey: 'p:m' });
  assert.equal(pred.available, false); assert.equal(pred.retired, true);
  const st = brain.getState();
  assert.match(st.modeEffect, /advisory/);
  assert.match(st.dormant.judge, /retired\/not wired/);
  assert.match(st.dormant.prediction, /retired/);
  assert.match(st.dormant.guardrails, /wired in hub2\.order/);
});

test('hub2: q intelligence prior when Brain off (no Brain reliability), blended when on; restricted-external rejected (router2 + guardrail assertion)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika84-'));
  const db = openDb(path.join(tmp, 'unit.db'));
  HUB2.ensureSchema(db);
  db.prepare("INSERT INTO providers VALUES('p1','P1','https://example.com/v1','openai-compat',1,0,?)")
    .run(new Date().toISOString());
  HUB2.seedTerms(db); HUB2.approveTerms(db, 'p1', true, 'owner');
  const m = { id: 'p1/free', provider_id: 'p1', upstream_id: 'free', capacity_class: 'free',
    price_in: 0, price_out: 0, context_limit: 128000, capabilities: '{}' };
  const ctx = { overrides: {}, healthOf: () => ({ status: 'unknown' }), poolFor: () => null,
    brainScores: { 'p1:p1/free': { samples: 5, score: 0.1, scoreKind: 'reliability',
      scoreLabel: 'reliability score (answer quality not measured)' } } };
  const off = HUB2.buildCandidate(db, m, { ...ctx, brainEnabled: false });
  // Deterministic intelligence prior ranks free models; Brain reliability
  // (0.1) must NOT leak in while Brain is off.
  assert.equal(off.qKind, 'intelligence'); assert.ok(off.q > 0.1);
  const noScores = HUB2.buildCandidate(db, m, { ...ctx, brainScores: {} });
  assert.equal(noScores.q, off.q);
  const on = HUB2.buildCandidate(db, m, ctx);
  assert.ok(on.q < off.q && on.q > 0.1); // intelligence blended with Brain reliability
  assert.equal(on.qKind, 'intelligence+reliability');
  assert.match(on.qLabel, /intelligence prior \+ Brain reliability/);
  const scored = HUB2.R2.score(on, {}, {});
  assert.equal(scored.qKind, 'intelligence+reliability');

  // Restricted + external (terms-approved so router2 privacy gate passes):
  // wired guardrails must still drop it — restricted never goes external.
  const o = HUB2.order(db, [m], { classification: 'restricted', reqModel: 'auto:free-first',
    profile: 'auto:free-first', body: {}, est: { tokens_in: 10, tokens_out: 10 },
    overrides: {}, healthOf: () => ({ status: 'unknown' }), poolFor: () => null,
    ceilingUsd: 0, spentUsd: 0, brainScores: {} });
  assert.equal(o.list.length, 0);
  // Router2's LOCAL_ONLY gate fires first; the wired guardrail filter
  // is a post-order assertion that would drop it as
  // GUARDRAIL:send-restricted-external if it ever got through.
  assert.ok(o.rejected.some((r) => r.reason === 'LOCAL_ONLY'
    || r.reason === 'GUARDRAIL:send-restricted-external'
    || r.reason === 'TERMS_NOT_APPROVED')); // rc84 single-point terms gate fires first
  db.close();
});

test('hub2 sensors: internet unknown until probe, cooldown + free from real rows', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika84s-'));
  const db = openDb(path.join(tmp, 's.db'));
  HUB2.ensureSchema(db);
  const reset = new Date(Date.now() + 3600e3).toISOString();
  db.prepare('INSERT INTO capacity_pools(id,provider_id,model_id,capacity_class,quota_tokens,reset_at) VALUES(?,?,?,?,?,?)')
    .run('pool1', 'p1', 'p1/free', 'free', 60000, reset);
  db.prepare('INSERT INTO usage_ledger VALUES(?,?,?,?,?,?,?,?,?)')
    .run('u1', 'r1', 'c1', 'p1', 'p1/free', 6000, 0, 'free', new Date().toISOString());
  db.prepare('INSERT INTO hub_route_state(route_id,provider_id,model_id,cooled_until) VALUES(?,?,?,?)')
    .run('p1/free', 'p1', 'free', Date.now() + 60000);
  const snap = HUB2.brainSensors(db, { approvedModels: () => [], providerEnabled: () => true, hasUsableKey: () => true });
  assert.equal(snap.internet, HUB2.internetProbe.value); // null until measured, never assumed
  assert.equal(snap.dbTrusted, null); assert.equal(snap.keyTrusted, null);
  assert.equal(snap.free.remaining, 60000);
  assert.equal(snap.free.burnRatePerMinute, 100);
  assert.equal(snap.cooldownRoutes.length, 1);
  const probe = await HUB2.refreshInternetProbe(async () => false);
  assert.equal(probe.value, false); assert.ok(probe.checkedAt);
  const snap2 = HUB2.brainSensors(db, { approvedModels: () => [] });
  assert.equal(snap2.internet, false);
  await HUB2.refreshInternetProbe(async () => true);
  db.close();
});

test('hub2 Brain OFF/ON integration: learning, supervision, scores, voice, card payload', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika84b-'));
  const db = openDb(path.join(tmp, 'b.db'));
  HUB2.ensureSchema(db);
  HUB2.startBrain(db, { approvedModels: () => [], providerEnabled: () => true,
    hasUsableKey: () => true, probeHealth: async () => ({}) });
  // Default brain_enabled=0: OFF.
  let st = HUB2.brainStatus(db);
  assert.equal(st.enabled, false);
  assert.match(st.mode_effect, /advisory/);
  assert.match(st.dormant.judge, /retired/);
  assert.deepEqual(HUB2.brainScores(), {});
  assert.equal(HUB2.brainOutcome({ id: 'off1', providerId: 'p', modelId: 'm', status: 200 }).recorded, false);
  const cyclesBefore = HUB2.brainStatus(db).cycleCount || 0;
  HUB2.brainEvent({ type: 'manual' });
  await sleep(30);
  assert.equal(HUB2.brainStatus(db).cycleCount || 0, cyclesBefore); // no supervision while off

  // ON: success + failure recorded, scores labelled, mode voice logged-only.
  HUB2.brainSetEnabled(db, true);
  await sleep(50);
  assert.equal(HUB2.brainOutcome({ id: 'on1', providerId: 'p', modelId: 'm', status: 200 }).recorded, true);
  assert.equal(HUB2.brainOutcome({ id: 'on2', providerId: 'p', modelId: 'm', status: 503 }).recorded, true);
  const scores = HUB2.brainScores();
  assert.equal(scores['p:m'].samples, 2);
  assert.equal(scores['p:m'].failures, 1);
  assert.equal(scores['p:m'].scoreKind, 'reliability');
  st = HUB2.brainStatus(db);
  assert.equal(st.enabled, true);
  assert.equal(st.learning.successes, 1); assert.equal(st.learning.failures, 1);
  assert.match(st.score_label, /reliability/);
  const modeVoice = (st.voice || []).find((v) => /Logged|Not executed/.test(v.did || ''));
  assert.ok(modeVoice, 'mode voice must say logged/not executed: ' + JSON.stringify(st.voice));

  // Redesign payload carries the Brain card state.
  const data = require(path.join(ROOT, 'src/redesign-data.js'))
    .buildHubData(db, 8317, (k) => db.prepare('SELECT v FROM settings WHERE k=?').get(k)?.v);
  assert.equal(data.brain.enabled, true);
  assert.equal(data.brain.learning.failures, 1);
  assert.match(data.brain.scoreLabel, /reliability/);

  // OFF again: scores neutral, learning stops.
  HUB2.brainSetEnabled(db, false);
  assert.deepEqual(HUB2.brainScores(), {});
  assert.equal(HUB2.brainOutcome({ id: 'off2', providerId: 'p', modelId: 'm', status: 200 }).recorded, false);
  assert.equal(HUB2.brainStatus(db).learning.totalOutcomes, 2);
  db.close();
});

test('wiring present: server failure outcome, redesign Brain card + toggle', () => {
  const server = fs.readFileSync(path.join(ROOT, 'src/server.js'), 'utf8');
  assert.match(server, /Failure outcomes feed Brain learning/);
  assert.match(server, /brainOutcome\(\{id:rid\+':'\+m\.id\+':'\+ki,providerId:m\.provider_id,modelId:m\.id,\s*\n\s*status:e\.status\|\|0/);
  const overview = fs.readFileSync(path.join(ROOT, 'public/redesign/app/10-views-core.js'), 'utf8');
  assert.match(overview, /brainCardHtml/);
  assert.match(overview, /Off — no learning, no supervision, no adaptive score/);
  const bridge = fs.readFileSync(path.join(ROOT, 'public/redesign/bridge.js'), 'utf8');
  assert.match(bridge, /brain-toggle/);
  assert.match(bridge, /\/api\/brain\/enabled/);
});
