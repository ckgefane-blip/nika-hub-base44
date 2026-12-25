import fs from 'node:fs'; import assert from 'node:assert'
const s=fs.readFileSync('public/redesign/app/50-shell.js','utf8')
assert(s.includes("p.status !== 'connected'"))
assert(s.includes('need${attentionCount === 1'))
assert(s.includes('title="${esc(attentionLabel)}"'))
assert(s.includes('aria-label="${esc(tip)}"'))
assert(JSON.parse(fs.readFileSync('package.json')).version==='1.0.0-rc.93')
console.log('rc93-badge 5 PASS')
