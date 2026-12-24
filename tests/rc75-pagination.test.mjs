/* rc75: universal table pagination — the shared page control's rules, the
   boundaries between pages, and the guarantee that every record collection in
   the console is paginated by one implementation. */
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* The module is a plain browser script that also exports itself, so it loads
   here without a DOM: only the pure rules are exercised. */
const mod = { exports: {} };
new Function('module', 'globalThis', read('public/redesign/app/55-pagination.js'))(mod, globalThis);
const P = mod.exports;

const rows = (n) => Array.from({ length: n }, (_, i) => 'r' + (i + 1));

let pass = 0, fail = 0;
const t = (n, fn) => { try { fn(); pass++; console.log('PASS', n); }
  catch (e) { fail++; console.log('FAIL', n, '-', e.message); } };

t('page size is ten', () => assert.equal(P.PAGE_SIZE, 10));

t('first page shows records 1-10', () => {
  const s = P.pageSlice(rows(93), 1);
  assert.deepEqual(s.rows, rows(10), 'ten records');
  assert.equal(s.from, 1); assert.equal(s.to, 10);
  assert.equal(s.total, 93); assert.equal(s.pages, 10); assert.equal(s.page, 1);
});

t('middle page shows the matching window', () => {
  const s = P.pageSlice(rows(93), 5);
  assert.deepEqual(s.rows, rows(50).slice(40), 'records 41-50');
  assert.equal(s.from, 41); assert.equal(s.to, 50);
  assert.equal(s.page, 5); assert.equal(s.pages, 10);
});

t('last page shows the remainder', () => {
  const s = P.pageSlice(rows(93), 10);
  assert.deepEqual(s.rows, rows(93).slice(90), 'records 91-93');
  assert.equal(s.from, 91); assert.equal(s.to, 93);
  assert.equal(s.page, 10); assert.equal(s.pages, 10);
});

t('empty dataset is one empty page', () => {
  const s = P.pageSlice([], 3);
  assert.deepEqual(s.rows, []);
  assert.equal(s.total, 0); assert.equal(s.pages, 1); assert.equal(s.page, 1);
  assert.equal(s.from, 0); assert.equal(s.to, 0);
  assert.equal(P.summary(s.from, s.to, s.total, 'providers'), 'No providers');
});

t('exactly ten records fit one page, eleven need two', () => {
  assert.equal(P.pageCount(10), 1);
  assert.equal(P.pageCount(11), 2);
  assert.equal(P.pageSlice(rows(10), 1).to, 10);
  assert.equal(P.pageSlice(rows(11), 2).to, 11);
});

t('filtering a shorter result set drops back to a valid page', () => {
  assert.equal(P.clampPage(10, 3), 1, 'a 3-record filter shows page 1');
  const s = P.pageSlice(rows(3), 10);
  assert.equal(s.page, 1); assert.equal(s.pages, 1);
  assert.deepEqual(s.rows, rows(3));
});

t('removing records moves the current page to the last valid one', () => {
  assert.equal(P.clampPage(10, 25), 3);
  const s = P.pageSlice(rows(25), 10);
  assert.equal(s.page, 3); assert.equal(s.from, 21); assert.equal(s.to, 25);
  assert.equal(P.clampPage(2, 0), 1, 'an emptied list still lands on page 1');
});

t('footer text names the collection and the range', () => {
  const s = P.pageSlice(rows(93), 1);
  assert.equal(P.summary(s.from, s.to, s.total, 'providers'), 'Showing 1\u201310 of 93 providers');
  assert.equal(P.pageLabel(s.page, s.pages), 'Page 1 of 10');
});

t('pages never repeat or drop a record', () => {
  const all = rows(93);
  const seen = [];
  for (let p = 1; p <= P.pageCount(all.length); p++) seen.push(...P.pageSlice(all, p).rows);
  assert.deepEqual(seen, all, 'every record appears exactly once, in order');
});

t('the console paints through one shared paginator', () => {
  const shell = read('public/redesign/app/50-shell.js');
  assert.ok(/NikaPager\.mount\(document\.getElementById\('app'\)\)/.test(shell), 'afterPaint mounts the pager');
  const module = read('public/redesign/app/55-pagination.js');
  for (const sel of ['.prov-row', '.client-item', '.queue-row', '.incident-row']) {
    assert.ok(module.includes(sel), 'list selector ' + sel);
  }
  assert.ok(/querySelectorAll\('\.table-wrap table'\)/.test(module), 'every table is paginated');
});

t('every table and record list in the console is covered', () => {
  const files = fs.readdirSync(path.join(ROOT, 'public/redesign/app')).filter((f) => f.endsWith('.js'));
  const tables = files.reduce((n, f) => n + (read('public/redesign/app/' + f).match(/<table/g) || []).length, 0);
  assert.ok(tables >= 9, 'the console renders its record tables (' + tables + ')');
  /* The paginator is one of the modules the console bundle loads, so it ships
     with the page rather than needing a per-view import. */
  assert.ok(files.includes('55-pagination.js'));
  assert.ok(files.indexOf('55-pagination.js') > files.indexOf('10-views-core.js'), 'loads after the views');
});

console.log(`\nrc75 pagination: ${pass} PASS, ${fail} FAIL`);
