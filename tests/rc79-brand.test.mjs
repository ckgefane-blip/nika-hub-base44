/* NIKA Hub rc.79 — whole-application brand compliance audit.
   The brand book (v1.0, OTSI Ltd.) is authoritative: Hub Navy #0B1F33,
   Signal Teal #17C3AE, Cloud #F5F8FA, White, Dark Gray #2A3A4A, Inter, plus
   the semantic status colours. This audit covers every surface the Hub
   actually serves — the console (public/redesign), the sign-in and splash
   page (src/authpage.js) and the update window (src/server.js) — in both
   themes, and the installer/uninstaller bitmaps.

   Deliberately out of scope, and why:
   - public/index.html and public/base44/* are the deprecated monolithic UI.
     src/server.js (F-20) no longer serves them; they are kept byte-identical.
   - Provider identity tints in src/base44.js (TINTS) are third-party marks
     (Anthropic orange, Google blue, …), not NIKA chrome. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + '\n  ' + e.message); } };
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

/* Brand palette + the semantic status colours the brand book defines. */
const BRAND = new Set(['0b1f33', '17c3ae', 'f5f8fa', 'ffffff', '2a3a4a', '6b7c8a',
  '0fa890', '5eead4', 'e6faf6', '0b0f14', '10283f', '18334d', 'd2dde7', 'a7b8c8',
  '1b344d', '2a4a68', '2eae5e', 'e8c547', 'e5484d', 'b3272c', '7a5c00', '1b6e42',
  'e7f4ec', 'fcf5df', 'fbebec', 'ff8a8d', 'dce5ed', 'c5d2de', 'edf3f7', 'e1eaf1',
  'f2a93b', '6b57d9', '8ec5ff']);
const LEGACY = /#(3d2b1f|c0d930|2e1f16|2a2320)\b/i;
/* Brand book screen scale: 40 / 28 / 20 / 16 / 13 px. */
const SCALE = new Set([13, 16, 20, 28, 40]);

const SURFACES = ['public/redesign/hub.css', 'public/redesign/onboarding.css',
  'public/redesign/icon.svg', 'src/authpage.js', 'src/server.js'];
const appDir = new URL('../public/redesign/app/', import.meta.url);
for (const f of fs.readdirSync(appDir).filter(n => n.endsWith('.js'))) SURFACES.push('public/redesign/app/' + f);

/* src/server.js also holds many non-UI payloads; only the update window's
   <style> block is a branded surface, so the scan is limited to it. */
const surfaceText = (p) => {
  const txt = read(p);
  if (p !== 'src/server.js') return txt;
  const i = txt.indexOf('<title>NIKA Hub Update</title>');
  const end = txt.indexOf('</style>', i);
  return i < 0 || end < 0 ? '' : txt.slice(i, end);
};

await t('no legacy brown/lime palette on any served surface', () => {
  for (const p of SURFACES) assert.ok(!LEGACY.test(surfaceText(p)), p + ' still carries the rc.78 brown/lime palette');
});

await t('every colour on a served surface is a brand-book colour', () => {
  const offenders = [];
  for (const p of SURFACES) {
    const txt = surfaceText(p);
    for (const m of txt.matchAll(/#([0-9a-fA-F]{6})\b/g)) {
      if (!BRAND.has(m[1].toLowerCase())) offenders.push(p + ' #' + m[1]);
    }
  }
  assert.deepEqual(offenders, [], 'off-brand colours: ' + [...new Set(offenders)].join(', '));
});

await t('every font size on a served surface is a brand-book step', () => {
  const offenders = [];
  for (const p of SURFACES.filter(p => /\.(css)$/.test(p) || p === 'src/authpage.js' || p === 'src/server.js')) {
    for (const m of surfaceText(p).matchAll(/font-size:\s*([0-9.]+)px|font:\s*([0-9.]+)px/g)) {
      const size = Number(m[1] || m[2]);
      if (!SCALE.has(size)) offenders.push(p + ' ' + size + 'px');
    }
  }
  assert.deepEqual(offenders, [], 'off-scale sizes: ' + [...new Set(offenders)].join(', '));
});

await t('the interface is set in Inter, not a substitute stack', () => {
  const css = read('public/redesign/hub.css');
  assert.ok(/--font:\s*var\(--font-inter\),\s*'Inter'/.test(css), 'hub.css --font starts with Inter');
  assert.ok(css.includes("url('/fonts/inter-latin.woff2')"), 'Inter is served from the app');
  assert.ok(!/font:\s*[0-9.]+px\s+system-ui/.test(css), 'no component falls back to system-ui first');
  const auth = read('src/authpage.js');
  assert.ok(/font-family:[^;]*Inter/.test(auth), 'sign-in page uses Inter');
  assert.ok(/@font-face\{font-family:Inter/.test(auth), 'sign-in page declares the Inter face');
  assert.ok(/readFileSync\([^)]*inter-latin\.woff2/.test(auth), 'sign-in page embeds the bundled Inter face (offline installer)');
});

await t('the bundled Inter face is actually served, not just referenced', () => {
  const server = read('src/server.js');
  assert.ok(server.includes("path.join(__dirname,'..','public','redesign','fonts'"), 'the Hub serves /fonts from public/redesign/fonts');
  assert.ok(server.includes("'Content-Type':'font/woff2'"), 'the face is served as font/woff2');
  const css = read('public/redesign/hub.css');
  const faces = [...css.matchAll(/src: url\('(\/fonts\/[a-z-]+\.woff2)'\)/g)].map(m => m[1]);
  assert.ok(faces.length >= 2, 'hub.css declares the Inter faces');
  for (const f of faces) assert.ok(fs.existsSync(new URL('../public/redesign' + f, import.meta.url)), f + ' exists in public/redesign/');
});

await t('light and dark themes both resolve to brand colours', () => {
  const css = read('public/redesign/hub.css');
  const light = css.slice(css.indexOf(':root {'), css.indexOf("[data-theme='dark'] {"));
  const dark = css.slice(css.indexOf("[data-theme='dark'] {"));
  assert.ok(/--bg:\s*#F5F8FA/i.test(light), 'light canvas is Cloud');
  assert.ok(/--ink:\s*#0B1F33/i.test(light), 'light ink is Hub Navy');
  assert.ok(/--accent:\s*#17C3AE/i.test(light), 'light accent is Signal Teal');
  assert.ok(/--bg:\s*#0B0F14/i.test(dark), 'dark canvas is brand near-black');
  assert.ok(/--surface:\s*#0B1F33/i.test(dark), 'dark surface is Hub Navy');
  assert.ok(/--accent:\s*#17C3AE/i.test(dark), 'dark accent is Signal Teal');
  assert.ok(!/#(3d2b1f|c0d930)/i.test(css), 'no legacy palette in the design system');
});

await t('the teal accent always carries navy ink, never white', () => {
  const css = read('public/redesign/hub.css');
  assert.ok(/--on-accent:\s*#0B1F33/i.test(css), 'light on-accent ink is navy');
  assert.ok(/--accent-ink:\s*#0B1F33/i.test(css), 'light accent ink is navy');
  const auth = read('src/authpage.js');
  assert.ok(/button\{[^}]*color:#0B1F33/.test(auth), 'sign-in primary button is navy on teal (7.5:1)');
});

await t('capacity and status indicators use the semantic tokens, not ad-hoc colours', () => {
  const overlays = read('public/redesign/app/40-overlays.js');
  assert.ok(!/#[0-9a-f]{6}/i.test(overlays), 'no hardcoded colour left in the overlay/capacity views');
  assert.ok(/used > 75 \? 'var\(--warn\)'/.test(overlays), 'the 75% capacity band is the brand warning colour');
  const css = read('public/redesign/hub.css');
  for (const tok of ['--status-healthy', '--status-warning', '--status-error', '--cap-free', '--cap-limited', '--cap-paid'])
    assert.ok(css.includes(tok + ':'), tok + ' is defined');
});

await t('the supplied logo artwork is used as delivered, never recoloured or retyped', () => {
  const auth = read('src/authpage.js');
  assert.ok(auth.includes('/logo-dark.png') && auth.includes('/logo-light.png'), 'sign-in uses the supplied logo files');
  assert.ok(!/class="word"/.test(auth), 'the wordmark is not retyped in CSS');
  const server = read('src/server.js');
  assert.ok(server.includes('/logo-dark.png'), 'the update window uses the supplied reversed logo');
  const gen = read('scripts/installer-branding.mjs');
  assert.ok(!/recolour|recolor/i.test(gen) || /never recolour/i.test(gen), 'installer branding does not recolour the mark');
  for (const f of ['public/redesign/brand/nika-hub-dark.png', 'public/redesign/brand/nika-hub-light.png', 'public/logo-dark.png', 'public/logo-light.png'])
    assert.ok(fs.existsSync(new URL('../' + f, import.meta.url)), f + ' exists');
});

await t('installer and uninstaller bitmaps are navy with unrecoloured teal bars', () => {
  for (const f of ['welcome', 'unwelcome', 'header', 'unheader']) {
    const d = fs.readFileSync(new URL('../electron/' + f + '.bmp', import.meta.url));
    const off = d.readUInt32LE(10), w = d.readInt32LE(18), h = d.readInt32LE(22), rs = Math.floor((24 * w + 31) / 32) * 4;
    const px = (x, y) => { const o = off + y * rs + x * 3; return [d[o + 2], d[o + 1], d[o]].join(','); };
    assert.equal(px(2, h - 3), '11,31,51', f + ' background is #0B1F33');
    let teal = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px(x, y) === '23,195,174') teal++;
    assert.ok(teal > 150, f + ' carries the #17C3AE logo bars (' + teal + ' px)');
  }
});

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
