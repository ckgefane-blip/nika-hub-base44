'use strict';
/* NIKA Hub redesigned console — server-side assembly.
 *
 * The interface is the design source itself (public/redesign): one template,
 * one stylesheet, the app modules in load order, the icon set and the Russian
 * copy. This module inlines them into a single self-contained page — the same
 * shape the design's own build script produces — and replaces the demo data
 * block with the real workspace read from the Hub database.
 *
 * Nothing here talks to the network: the page is served by the same process
 * that serves /api, so the console cookie and every existing endpoint apply
 * unchanged. */
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', 'public', 'redesign');
const VERSION = (() => { try { return 'v' + require('../package.json').version; } catch { return 'Unknown'; } })();

const read = (p) => fs.readFileSync(path.join(DIR, p), 'utf8');
const b64 = (p) => fs.readFileSync(path.join(DIR, p)).toString('base64');

/* Every asset is inlined so the page stays one document, exactly like the
   design bundle: no extra requests, no path assumptions, works from the
   desktop build too. Read once at first render and kept for the process. */
let cache = null;
function parts() {
  if (cache) return cache;
  /* the design system first, then the old console's palette and type over it,
     then the first-run tour (its own surface, so it reads in either theme) */
  let css = read('hub.css') + '\n' + read('legacy-theme.css') + '\n' + read('onboarding.css');
  /* the stylesheet points at /fonts/*.woff2; inline them as the design build does */
  for (const f of fs.readdirSync(path.join(DIR, 'fonts')).filter((f) => f.endsWith('.woff2'))) {
    css = css.split(`url('/fonts/${f}')`).join(`url('data:font/woff2;base64,${b64('fonts/' + f)}')`);
  }
  const logos = {};
  for (const f of fs.readdirSync(path.join(DIR, 'logos')).filter((f) => f.endsWith('.svg')).sort()) {
    logos[f.replace(/\.svg$/, '')] = 'data:image/svg+xml;base64,' + b64('logos/' + f);
  }
  const appFiles = fs.readdirSync(path.join(DIR, 'app')).filter((f) => f.endsWith('.js')).sort();
  /* Modules are plain concatenated scripts (the design's own build does the
     same), so each one must be terminated before the next begins: a module
     ending in `boot()` followed by one starting with `(` would otherwise be
     parsed as a call on boot's return value. */
  const app = appFiles.map((f) => `\n/* ---- ${f} ---- */\n` + read('app/' + f)).join('\n;\n');
  cache = {
    template: read('template.html'),
    css,
    icons: read('icons.json'),
    i18n: read('i18n-ru.json'),
    logos: JSON.stringify(logos),
    /* the bridge is appended after the app so it can wrap what the app exposes,
       then the local account controls and the first-run tour */
    app: app + '\n;\n' + read('bridge.js') + '\n;\n' + read('onboarding.js'),
    brandLight: b64('brand/nika-hub-light.png'),
    brandDark: b64('brand/nika-hub-dark.png'),
  };
  return cache;
}

/* JSON placed inside a <script> block must never contain a literal close tag. */
const inlineJson = (v) => JSON.stringify(v).replace(/<\/script/gi, '<\\/script');

function render(db, port, setting, extra) {
  const p = parts();
  const data = require('./redesign-data').buildHubData(db, port, setting);
  const x = extra || {};
  /* The signed-in owner is the account menu's real subject — not a placeholder. */
  if (x.owner) {
    data.profile = Object.assign({}, data.profile, {
      name: x.owner.display_name || x.owner.username || 'Owner',
      role: 'This machine · local account',
    });
  }
  const onboarding = x.onboarding || { completed: true };
  return p.template
    .replace('/*__CSS__*/', () => p.css)
    .replace('/*__DATA__*/', () => inlineJson(data))
    .replace('/*__ONBOARDING__*/', () => inlineJson(onboarding))
    .replace('/*__ICONS__*/', () => p.icons)
    .replace('/*__I18N__*/', () => p.i18n)
    .replace('/*__LOGOS__*/', () => p.logos)
    .replace('/*__APP__*/', () => p.app)
    .replace('/*__BRAND_LIGHT__*/', () => p.brandLight)
    .replace('/*__BRAND_DARK__*/', () => p.brandDark)
    .replaceAll('__NIKA_VERSION__', VERSION.replace(/^v/, ''));
}

module.exports = { render, VERSION };
