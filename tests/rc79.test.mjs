/* NIKA Hub rc.79 — the whole app obeys the brand book palette.
   Hub Navy #0B1F33, Signal Teal #17C3AE (brand book v1.0). rc.77/rc.78 shipped
   brown #3D2B1F + lime #C0D930, which is not the NIKA Hub identity. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + '\n  ' + e.message); } };
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const SURFACES = ['src/authpage.js', 'public/redesign/onboarding.css', 'public/redesign/onboarding.js',
  'public/redesign/legacy-theme.css', 'electron/installer.nsi', 'scripts/installer-branding.mjs'];
const OFF_BRAND = [/#3d2b1f/i, /#c0d930/i, /#2e1f16/i, /#2a2320/i, /#12946e/i, /#2a2d2f/i, /0x0030D9C0/i];

await t('no brown, lime or ash-grey/green colours remain on any branded surface', () => {
  for (const f of SURFACES) for (const re of OFF_BRAND) assert.ok(!re.test(read(f)), f + ' still has ' + re);
});
await t('sign-in page is Hub Navy + Signal Teal with navy text on the teal button', () => {
  const s = read('src/authpage.js');
  assert.ok(/background:#0B1F33/.test(s) && /background:#17C3AE/.test(s));
  assert.ok(/button\{[^}]*color:#0B1F33/.test(s), 'navy on teal (7.5:1), never white on teal');
  assert.ok(s.includes('/logo-dark.png') || s.includes("'dark'"), 'reversed logo asset, not retyped text');
  assert.ok(!/class="word"/.test(s), 'the name is not retyped in CSS');
});
await t('installer bitmaps are navy with the unrecoloured teal bars', () => {
  for (const f of ['welcome', 'unwelcome', 'header', 'unheader']) {
    const d = fs.readFileSync(new URL('../electron/' + f + '.bmp', import.meta.url));
    const off = d.readUInt32LE(10), w = d.readInt32LE(18), h = d.readInt32LE(22), rs = Math.floor((24 * w + 31) / 32) * 4;
    const px = (x, y) => { const o = off + y * rs + x * 3; return [d[o + 2], d[o + 1], d[o]].join(','); };
    assert.equal(px(2, h - 3), '11,31,51', f + ' background is #0B1F33');
    let teal = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px(x, y) === '23,195,174') teal++;
    assert.ok(teal > 150, f + ' carries #17C3AE (' + teal + ' px)');
  }
});
await t('sign-in form offers the first-time create-account path', () => {
  const s = read('src/authpage.js');
  assert.ok(s.includes('id="tabLogin"') && s.includes('id="tabSetup"'), 'both entry points are rendered');
  assert.ok(/role="tab"/.test(s), 'a real tab control, not a bare link');
  assert.ok(/MODE==='setup'\?'\/api\/auth\/setup':'\/api\/auth\/login'/.test(s), 'same local auth endpoints');
  assert.ok(s.includes('owner_exists'), 'an existing owner is refused with a clear message');
  assert.ok(s.includes('has_owner'), 'the server tells the page whether an owner exists');
});
await t('console dark theme comes only from the brand palette in hub.css', () => {
  assert.ok(/--bg: #0B0F14/.test(read('public/redesign/hub.css')));
  assert.ok(!/\[data-theme=.dark.\]\s*\{/.test(read('public/redesign/legacy-theme.css')), 'no dark palette override');
});
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
