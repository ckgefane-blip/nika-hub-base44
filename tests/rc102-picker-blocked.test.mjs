import assert from 'node:assert'
import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8')
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++ }
ok(JSON.parse(read('package.json')).version === '1.0.0-rc.103', 'rc102 version')
const S1 = require('../src/stage1.js')
const H = require('../src/hero.js')
ok(S1.typeOf({ upstream_id: 'canopylabs/orpheus-v1-english' }) === 'audio', 'Orpheus speech not chat')
ok(H.inferModality('canopylabs/orpheus-v1-english') === 'audio', 'hero Orpheus audio')
ok(H.chatIncompatible({ upstream_id: 'canopylabs/orpheus-v1-english', display_name: 'Orpheus' }), 'Orpheus chat-incompatible')
ok(S1.typeOf({ upstream_id: 'openai/gpt-oss-120b' }) === 'chat', 'gpt-oss still chat')
const server = read('src/server.js')
ok(server.includes("paidAllowed(m,1000,512,{manual:true,warned:true})"), 'picker excludes billing/ceiling blocked')
ok(server.includes("S1.typeOf(m)==='chat'"), 'picker chat only')
const views = read('public/redesign/app/10-views-core.js')
ok(views.includes('To unblock a Paid model'), 'billing panel paid unblock steps')
ok(views.includes('To unblock an Unknown model'), 'billing panel unknown unblock steps')
ok(views.includes('hidden from Claude/client pickers'), 'picker hiding explained')
console.log('rc102-picker-blocked', n, 'PASS')
