import assert from 'node:assert'
import fs from 'node:fs'
const read=(p)=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8')
let n=0;const ok=(c,m)=>{assert.ok(c,m);n++}
ok(JSON.parse(read('package.json')).version==='1.0.0-rc.104','rc103 version')
const main=read('electron/main.js')
ok(main.includes('healthFails>=6'),'threshold 6 fails not 3')
ok(main.includes('watchdogCooldownUntil=Date.now()+5*60*1000'),'5min cooldown after Wait')
ok(main.includes('Auto-dismiss recovery'),'recovery recheck before dialog')
ok(main.includes('Math.min(30000,10000*Math.pow(2'),'backoff schedule')
ok(main.includes('AbortSignal.timeout(5000)'),'5s health timeout')
ok(main.includes('unresponsiveCooldownUntil'),'renderer dialog cooldown too')
ok(!main.includes('healthFails>=3'),'old repeat-popup threshold gone')
console.log('rc103-gateway-watchdog',n,'PASS')
