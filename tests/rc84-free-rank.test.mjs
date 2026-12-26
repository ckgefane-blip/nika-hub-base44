/* rc.84 free-model intelligence ranking: one algorithm for routing,
 * live queue, Playground ★; new-free-model notification once. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const FR = require(path.join(ROOT, 'src/free-rank.js'));
const HUB2 = require(path.join(ROOT, 'src/hub2.js'));
const HERO = require(path.join(ROOT, 'src/hero.js'));
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const { buildHubData } = require(path.join(ROOT, 'src/redesign-data.js'));
let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); }
}
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('intelligence tiers: frontier > reasoning/flint > small; preview penalised', () => {
  assert.ok(FR.intelligencePrior({ upstream_id: 'anthropic/claude-opus-4.8' }) > 0.9);
  assert.ok(FR.intelligencePrior({ upstream_id: 'recursive/flint-1.1:free' }) > 0.75);
  assert.ok(FR.intelligencePrior({ upstream_id: 'meta-llama/llama-3.1-8b-instruct' }) < 0.6);
  assert.ok(FR.intelligencePrior({ upstream_id: 'x-pro-preview' })
    < FR.intelligencePrior({ upstream_id: 'x-pro' }));
});
test('rank parts sum, health/proof/reliability/latency/context matter', () => {
  const base = { upstream_id: 'a/sonnet-x', context_limit: 200000, capabilities: '{"tools":true,"vision":true}' };
  const good = FR.rankFreeModel(base, { health: 'green', healthProof: 'inference', okCount: 20, failCount: 1, latencyMs: 800 });
  const bad = FR.rankFreeModel(base, { health: 'yellow', okCount: 1, failCount: 9, latencyMs: 9000 });
  assert.ok(good.score > bad.score + 15, good.explain + ' vs ' + bad.explain);
  assert.equal(Math.round(Object.values(good.parts).reduce((a, b) => a + b, 0) * 10) / 10, good.score);
  assert.match(good.explain, /intelligence .*\/40/);
});
test('measured quality overrides prior', () => {
  const m = { upstream_id: 'tiny-1b', quality: 96, qualityMeasured: true };
  assert.equal(FR.intelligence(m).source, 'measured');
  assert.ok(FR.intelligence(m).value > 0.9);
});

function seed() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika84fr-'));
  const db = openDb(path.join(tmp, 't.db'));
  HUB2.ensureSchema(db);
  const now = new Date().toISOString();
  db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,1,?)')
    .run('openrouter', 'OpenRouter', 'https://openrouter.ai/api/v1', 'openai-compat', now);
  db.prepare("INSERT INTO provider_keys(id,provider_id,label,secret_enc,enabled,created_at) VALUES('k1','openrouter','k','x',1,?)").run(now);
  HUB2.approveTerms(db, 'openrouter', true, 'owner');
  const model = (up, ctx) => db.prepare(
    `INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,capabilities,approved,enabled,price_in,price_out,quality,source,modality,created_at)
     VALUES(?,?,?,?, 'free',?,'{}',1,1,0,0,50,'test','chat',?)`)
    .run('openrouter/' + up, 'openrouter', up, up, ctx, now);
  model('meta-llama/llama-3.1-8b-instruct:free', 128000);
  model('recursive/flint-1.1:free', 262000);
  model('anthropic/claude-sonnet-4.5:free', 200000);
  return db;
}
test('live queue + Playground ★ use same intelligence order', () => {
  const db = seed();
  const q = HERO.queue(db);
  const ids = q.entries.filter(e => e.status === 'active' || e.status === 'queued')
    .map(e => e.model_id);
  assert.equal(ids[0], 'openrouter/anthropic/claude-sonnet-4.5:free', ids.join(','));
  assert.ok(ids.indexOf('openrouter/recursive/flint-1.1:free')
    < ids.indexOf('openrouter/meta-llama/llama-3.1-8b-instruct:free'));
  assert.ok(q.entries[0].free_rank.score > 0);
  const data = buildHubData(db, 8317, (k) => k === 'paid_ceiling_usd' ? '0' : null);
  const rec = data.models.find(m => m.playgroundRecommended);
  assert.equal(rec.id, ids[0]);
  assert.ok(rec.freeRankScore > 0 && rec.intelligence > 0.8);
  db.close();
});
test('router candidate q is intelligence prior (Brain off still ranks)', () => {
  const db = seed();
  const m = db.prepare("SELECT * FROM models WHERE id LIKE '%flint%'").get();
  const c = HUB2.buildCandidate(db, m, { overrides: {}, healthOf: () => ({ status: 'unknown' }),
    poolFor: () => null, brainEnabled: false, brainScores: {} });
  assert.ok(c.q > 0.75, 'q=' + c.q);
  assert.equal(c.qKind, 'intelligence');
  db.close();
});
test('new free model notification once, Connect/Add; paid stays approval kind', () => {
  const db = seed();
  const now = new Date().toISOString();
  const prop = (id, mid, cls, pin, pout) => db.prepare(
    `INSERT INTO discovery_proposals(id,provider,model_id,display_name,capacity_class,status,created_at,price_in,price_out)
     VALUES(?,'openrouter',?, ?,?,'pending',?,?,?)`).run(id, mid, mid, cls, now, pin, pout);
  prop('p1', 'openrouter/new/smart-pro:free', 'free', 0, 0);
  prop('p2', 'openrouter/paid/thing', 'paid', 3, 15);
  assert.equal(HUB2.syncPendingApprovals(db).notified, 2);
  assert.equal(HUB2.syncPendingApprovals(db).notified, 0); // once only
  const rows = db.prepare('SELECT kind,title,desc FROM hub_notifications').all();
  const free = rows.find(r => r.kind === 'free_model_available');
  assert.ok(free && /New free model available/.test(free.title));
  assert.match(free.desc, /Connect\/Add/);
  assert.ok(rows.some(r => r.kind === 'model_awaiting_approval'));
  const shell = read('public/redesign/app/50-shell.js');
  assert.match(shell, /free_model_available/);
  assert.match(shell, /Connect \/ Add/);
  db.close();
});
console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
