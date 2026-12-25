/* rc.84 Playground restored in served redesign: nav, exact-model selector,
 * real /api/playground/chat wiring. Backend endpoint pre-existed; the
 * redesign had dropped the page, leaving no exact-model chat test surface. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const { render: assemblePage } = require(path.join(ROOT, 'src/redesign.js'));

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); }
}
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const core = read('public/redesign/app/00-core.js');
const views = read('public/redesign/app/10-views-core.js');
const shell = read('public/redesign/app/50-shell.js');
const events = read('public/redesign/app/60-events.js');

test('Gateway nav has Playground page', () => {
  assert.match(core, /playground: \{ title: 'Playground', eyebrow: 'Gateway' \}/);
  assert.match(core, /\{ page: 'playground', label: 'Playground'/);
});
test('shell routes playground page', () => {
  assert.match(shell, /case 'playground':\s*\n\s*return viewPlayground\(\)/);
});
test('view offers exact model per provider plus Auto', () => {
  assert.match(views, /function viewPlayground\(\)/);
  assert.match(views, /auto:free-first/);
  assert.match(views, /optgroup label=/);
  assert.match(views, /playgroundEligible/);
  assert.match(views, /Recommended test/);
  assert.match(views, /id="playgroundPrompt"/);
});
test('recommended models are visible buttons, default Cerebras', () => {
  assert.match(views, /★ Recommended test models — one per provider/);
  assert.match(views, /data-act="playground-pick"/);
  assert.match(views, /recommended\.find\(\(m\) => m\.provider === 'cerebras'\)/);
  assert.match(views, /Model \(all eligible\)/);
  assert.match(events, /case 'playground-pick':/);
  assert.match(events, /el\.id === 'playgroundModel'/);
});
test('send posts real playground chat, internal classification', () => {
  assert.match(events, /case 'playground-send':/);
  assert.match(events, /hubFetch\('POST', '\/api\/playground\/chat'/);
  assert.match(events, /classification: 'internal'/);
  assert.match(events, /stream: false/);
});
test('assembled served page contains Playground', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika84pg-'));
  const db = openDb(path.join(tmp, 't.db'));
  const html = assemblePage(db, 8317, () => null, {});
  assert.match(html, /Playground/);
  assert.match(html, /viewPlayground/);
  assert.match(html, /playground-send/);
  db.close();
});

test('selector only eligible chat models, reasons computed server-side', () => {
  const rd = read('src/redesign-data.js');
  assert.match(rd, /playgroundEligible/);
  assert.match(rd, /data terms not approved/);
  assert.match(rd, /paid ceiling is \$0/);
  assert.match(rd, /not a chat model/);
  assert.match(rd, /playgroundRecommended/);
});
test('OCR is non-chat; exact refusal carries exact reason', () => {
  const hero = read('src/hero.js'); const server = read('src/server.js');
  assert.match(hero, /NON_CHAT_NAME=\/ocr\|/);
  assert.match(server, /function exactIneligibleReason/);
  assert.match(server, /exact_reason:exactReason/);
  assert.match(server, /is not eligible right now: '/);
  assert.doesNotMatch(server, /is not eligible right now and no substitute/);
});

test('recommended eligibility unified with router: SUSPECT/PAID_OFF/subscription excluded, proven first', () => {
  const HUB2 = require(path.join(ROOT, 'src/hub2.js'));
  const { buildHubData } = require(path.join(ROOT, 'src/redesign-data.js'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nika84pg2-'));
  const db = openDb(path.join(tmp, 't.db'));
  HUB2.ensureSchema(db);
  const now = new Date().toISOString();
  for (const pid of ['google','nvidia','mistral','openrouter']) {
    db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,1,?)').run(pid, pid, 'https://example.com/v1', 'openai-compat', now);
    db.prepare("INSERT INTO provider_keys(id,provider_id,label,secret_enc,enabled,created_at) VALUES(?,?, 'k','x',1,?)").run(pid+'-key', pid, now);
    HUB2.approveTerms(db, pid, true, 'owner');
  }
  const model = (pid, up, cls, pin, pout, q) => db.prepare(
    `INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,capabilities,approved,enabled,price_in,price_out,quality,source,modality,created_at)
     VALUES(?,?,?,?,?,128000,'{}',1,1,?,?,?,'test','chat',?)`)
    .run(pid+'/'+up, pid, up, up, cls, pin, pout, q, now);
  model('google','models/gemini-3-flash-preview','free',0,0,99);
  model('google','models/gemini-2.5-flash','free',0,0,80);
  model('nvidia','bigcode/starcoder2-15b','limited_time_paid',null,null,99);
  model('nvidia','meta/llama-3.1-8b-instruct','free',0,0,70);
  model('mistral','codestral-2508','free',0,0,99);
  model('mistral','mistral-small-latest','free',0,0,70);
  model('openrouter','google/gemma-4-26b-a4b-it:free','free',0,0,99);
  model('openrouter','meta-llama/llama-3.3-70b-instruct:free','free',0,0,70);
  const rs = (id, pid, up, patch) => db.prepare(
    `INSERT INTO hub_route_state(route_id,provider_id,model_id,ok_count,fail_count,suspect,last_error,updated_at)
     VALUES(?,?,?,?,?,?,?,?)`).run(id, pid, up, patch.ok||0, patch.fail||0, patch.suspect||0, patch.err||null, now);
  rs('google/models/gemini-3-flash-preview','google','models/gemini-3-flash-preview',{suspect:1,err:'unsupported'});
  rs('mistral/codestral-2508','mistral','codestral-2508',{fail:1,err:'You need a subscription to access this API.'});
  rs('openrouter/meta-llama/llama-3.3-70b-instruct:free','openrouter','meta-llama/llama-3.3-70b-instruct:free',{ok:3});
  const data = buildHubData(db, 8317, (k) => k === 'paid_ceiling_usd' ? '0' : null);
  const byId = Object.fromEntries(data.models.map(m => [m.id, m]));
  assert.equal(byId['google/models/gemini-3-flash-preview'].playgroundEligible, false);
  assert.match(byId['google/models/gemini-3-flash-preview'].playgroundReason, /SUSPECT/);
  assert.equal(byId['google/models/gemini-2.5-flash'].playgroundRecommended, true);
  assert.equal(byId['nvidia/bigcode/starcoder2-15b'].playgroundEligible, false);
  assert.match(byId['nvidia/bigcode/starcoder2-15b'].playgroundReason, /PAID_OFF|paid ceiling/);
  assert.equal(byId['nvidia/meta/llama-3.1-8b-instruct'].playgroundRecommended, true);
  assert.equal(byId['mistral/codestral-2508'].playgroundEligible, false);
  assert.match(byId['mistral/codestral-2508'].playgroundReason, /subscription/);
  assert.equal(byId['mistral/mistral-small-latest'].playgroundRecommended, true);
  // Proven (ok_count>0) beats higher-quality unproven for the ★ pick.
  assert.equal(byId['openrouter/meta-llama/llama-3.3-70b-instruct:free'].playgroundRecommended, true);
  assert.equal(byId['openrouter/google/gemma-4-26b-a4b-it:free'].playgroundRecommended, false);
  db.close();
});
test('upstream provider error detail surfaced (OpenRouter metadata)', () => {
  const server = read('src/server.js');
  assert.match(server, /metadata/);
  assert.match(server, /provider_name/);
  assert.match(server, /provider returned error/);
  assert.match(server, /subscription_required/);
  assert.match(server, /router_suspect/);
});

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
