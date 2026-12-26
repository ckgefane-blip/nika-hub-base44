import assert from 'node:assert';import fs from 'node:fs';let n=0;const ok=(c,m)=>{assert.ok(c,m);n++}
const s=fs.readFileSync(new URL('../src/server.js',import.meta.url),'utf8')
ok(s.includes("['claude','claude-desktop','claude-code']"),'apply all claude')
ok(s.includes('picker_count:picker.length'),'picker count returned')
ok(s.includes('Array.isArray(lists.claude)'),'any token fallback')
const e=fs.readFileSync(new URL('../public/redesign/app/60-events.js',import.meta.url),'utf8')
ok(e.includes('Applied to all Claude clients'),'confirmation toast')
ok(JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url))).version==='1.0.0-rc.107','rc106')
console.log('rc106-claude-list-all-clients',n,'PASS')
