import assert from 'node:assert'
import fs from 'node:fs'
const read=(p)=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8')
let n=0;const ok=(c,m)=>{assert.ok(c,m);n++}
ok(JSON.parse(read('package.json')).version==='1.0.0-rc.104','rc104 version')
const server=read('src/server.js')
ok(server.includes('client_model_lists'),'persisted per-client list')
ok(server.includes("['free','local'].includes(GW.effectiveClass(m))"),'default free usable')
ok(server.includes('want.has(m.id)'),'saved selection filters picker')
ok(server.includes("route('POST','/api/client-model-lists'"),'apply API')
const views=read('public/redesign/app/10-views-core.js')
ok(views.includes('you determine the models'),'owner determines list')
ok(views.includes('type="checkbox" data-act="list-check"'),'checkboxes')
ok(views.includes('listsSearch')&&views.includes('Select all shown')&&views.includes('lists-clear'),'search select-all clear')
ok(views.includes('NIKA Hub Auto always stays on top'),'Auto top stated')
const events=read('public/redesign/app/60-events.js')
ok(events.includes("hubPost('/api/client-model-lists'"),'apply persists')
console.log('rc104-client-select-list',n,'PASS')
