import fs from 'node:fs'; import assert from 'node:assert'; import vm from 'node:vm'
const s = fs.readFileSync('public/redesign/app/50-shell.js', 'utf8')
const css = fs.readFileSync('public/redesign/hub.css', 'utf8')
assert(s.includes("p.status !== 'connected'"))
assert(s.includes('need${attentionCount === 1'))
assert(/^1\.0\.0-rc\.(9[3-9]|\d{3,})$/.test(JSON.parse(fs.readFileSync('package.json')).version))
// Colours: green connected, amber attention, red when any not connected; active state keeps them.
for (const cls of ['.nav-badge.ok', '.nav-badge.warn', '.nav-badge.danger', '.nav-link.active .nav-badge.ok', '.nav-link.active .nav-badge.danger'])
  assert(css.includes(cls), cls)
assert(css.includes('background: var(--ok-soft)'))
assert(css.includes('background: var(--warn-soft)'))
assert(css.includes('background: var(--danger-soft)'))

function render(providers) {
  const ctx = {
    state: { providers, models: [], groups: {}, page: 'providers', mobileNav: false, collapsed: false, settings: { port: 8317 } },
    NAV_GROUPS: [{ id: 'g', label: 'Gateway', items: [{ page: 'providers', label: 'Providers', icon: 'plug', badge: 'providers' }] }],
    ui: { popover: null }, window: {},
    esc: (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
    icon: () => '', brandLockup: () => '', dot: () => '',
  }
  vm.createContext(ctx)
  vm.runInContext(s + '\n;globalThis.__html = sidebarHtml()', ctx)
  return ctx.__html
}
const P = (...statuses) => statuses.map((status) => ({ status }))

// Connected green + not-connected red, both labelled.
let html = render(P('connected', 'connected', 'connected', 'rate_limited', 'not_verified', 'disconnected'))
assert(html.includes('<span class="nav-badge ok" title="3 configured providers connected" aria-label="3 configured providers connected">3</span>'), html)
assert(html.includes('<span class="nav-badge danger" title="3 configured providers need attention (1 rate limited, 1 not verified, 1 not connected)" aria-label="3 configured providers need attention (1 rate limited, 1 not verified, 1 not connected)">3</span>'), html)
assert(html.includes('aria-label="Providers — 3 configured providers connected; 3 configured providers need attention'), html)

// Attention only amber/yellow when none is offline (rate limited / not verified).
html = render(P('connected', 'rate_limited', 'not_verified'))
assert(html.includes('<span class="nav-badge ok"'), html)
assert(html.includes('<span class="nav-badge warn" title="2 configured providers need attention (1 rate limited, 1 not verified)"'), html)
assert(!html.includes('nav-badge danger'), html)

// All connected: green only. None configured: no badges.
html = render(P('connected'))
assert(html.includes('<span class="nav-badge ok" title="1 configured provider connected" aria-label="1 configured provider connected">1</span>'), html)
assert(!html.includes('need attention'), html)
html = render([])
assert(!html.includes('nav-badge'), html)
console.log('rc93-badge PASS')
