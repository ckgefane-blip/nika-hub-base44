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

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
