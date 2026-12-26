import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S2 = require('../src/stage2.js');
const fs = require('fs');
let pass = 0; const t = (name, fn) => { fn(); pass++; console.log('PASS', name); };
const mk = (id, provider, extra = {}) => ({ id, upstream_id: id, provider_id: provider,
  capacity_class: 'free', context_limit: 128000, capabilities: { tools: true }, ...extra });
const ctx = (over = {}) => () => ({ category: 'free', type: 'chat', health: 'green',
  healthProof: 'inference', okCount: 5, ...over });

t('shortlist max10 max4/provider', () => {
  const ms = [];
  for (let i = 0; i < 8; i++) ms.push(mk('a-model-' + i + '-70b', 'provA'));
  for (let i = 0; i < 8; i++) ms.push(mk('b-model-' + i + '-70b', 'provB'));
  for (let i = 0; i < 8; i++) ms.push(mk('c-model-' + i + '-70b', 'provC'));
  const sl = S2.buildShortlist(ms, ctx());
  assert.equal(sl.length, 10);
  for (const p of ['provA', 'provB', 'provC'])
    assert.ok(sl.filter(x => x.model.provider_id === p).length <= 4, p);
});
t('unverified/paid/limited/nonchat/red/cooled/exhausted excluded, never padded', () => {
  const ms = [mk('good-70b', 'p1'), mk('unverified-70b', 'p1'), mk('paid-70b', 'p1'),
    mk('img', 'p1'), mk('red-70b', 'p1'), mk('cooled-70b', 'p1'), mk('exh-70b', 'p1')];
  const sl = S2.buildShortlist(ms, m => {
    const base = { category: 'free', type: 'chat', health: 'green', healthProof: 'inference', okCount: 3 };
    if (m.id.startsWith('unverified')) return { ...base, healthProof: null, okCount: 0 };
    if (m.id.startsWith('paid')) return { ...base, category: 'paid' };
    if (m.id === 'img') return { ...base, type: 'image' };
    if (m.id.startsWith('red')) return { ...base, health: 'red' };
    if (m.id.startsWith('cooled')) return { ...base, cooldownUntil: Date.now() + 60000 };
    if (m.id.startsWith('exh')) return { ...base, exhausted: true };
    return base;
  });
  assert.deepEqual(sl.map(x => x.model.id), ['good-70b']);
});
t('smarter verified model ranks above small model (quality)', () => {
  const sl = S2.buildShortlist([mk('allam-2-7b', 'groq'), mk('gemini-2.5-pro', 'google'),
    mk('gpt-oss-120b', 'groq')], ctx());
  assert.notEqual(sl[0].model.id, 'allam-2-7b');
  assert.equal(sl[sl.length - 1].model.id, 'allam-2-7b');
});
t('picker: cooled key no longer hides ticked free models (source)', () => {
  const s = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  const disc = s.slice(s.indexOf('function discoveryEligible'), s.indexOf('function claudeDiscoveryEntry'));
  assert.ok(disc.includes('hasConfiguredKey(m)'));
  assert.ok(disc.includes('blocked_reason')) /* B3 picker parity: blocked shown with reason */;
  assert.ok(disc.includes('providerEnabled(m)')); /* B3 parity */
  assert.ok(s.includes("Cache-Control':'no-store'") || s.includes('no-store'));
  assert.ok(s.includes('/api/free-shortlist/refresh'));
});
t('one picker entry per model, no duplicate real+alias (source)', () => {
  const s = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  assert.ok(!s.includes('data.push(entry);\n  // Claude Desktop picker'));
  assert.ok(s.includes('alias_of:m.id'));
});
t('gateway auto-restarts on exit (source)', () => {
  const s = fs.readFileSync(new URL('../electron/main.js', import.meta.url), 'utf8');
  assert.ok(s.includes('gateway auto-restart'));
  assert.ok(s.includes('gatewayRestarts'));
});
const brain = await import('../src/brain.mjs');
t('Brain consumes notification pressure', () => {
  const calm = brain.candidateMode({ externalReadyRoutes: 5,
    notificationSignals: { acted: 0, waiting: 0, logged: 0, recent_acted: [] } });
  assert.equal(calm, 'NORMAL');
  const pressured = brain.candidateMode({ externalReadyRoutes: 5,
    notificationSignals: { acted: 3, waiting: 0, logged: 0,
      recent_acted: [{ kind: 'rate_limited' }, { kind: 'rate_limited' }] } });
  assert.equal(pressured, 'FRAGILE');
});
console.log(pass + ' PASS');
