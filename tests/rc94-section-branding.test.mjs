import assert from 'node:assert'
import fs from 'node:fs'
const css = fs.readFileSync(new URL('../public/redesign/hub.css', import.meta.url), 'utf8')
const handover = fs.readFileSync(new URL('../HANDOVER.md', import.meta.url), 'utf8')
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
let n = 0
const ok = (c, m) => { assert.ok(c, m); n++ }
ok(/^1\.0\.0-rc\.(9[4-9]|\d{3,})$/.test(pkg.version), 'version rc.94+')
ok(css.includes('gentle section branding'), 'branding block present')
ok(/\.panel-head\s*\{[^}]*linear-gradient\(90deg, var\(--accent-soft\)/.test(css), 'panel header teal wash')
ok(/\.panel-title::before\s*\{[^}]*var\(--brand-teal\)/.test(css), 'panel title brand bar')
ok(/\.section-label::before/.test(css), 'section label brand bar')
ok(/\.kpi-strip\s*\{[^}]*inset 0 2px 0/.test(css), 'kpi accent line')
ok(/\.page-title::after/.test(css), 'page title rule')
ok(!/\.panel-head\s*\{[^}]*background:\s*var\(--brand-teal\)\s*;/.test(css), 'not loud solid teal header')
ok(handover.includes('Future repository structure'), 'handover repo structure recorded')
ok(handover.includes('nika-hub-base44-'), 'development repo name as owner wrote it')
ok(handover.includes('FUTURE PLAN, NO ACTION NOW'), 'future plan, no action now')
console.log(`rc94-section-branding ${n} PASS`)
