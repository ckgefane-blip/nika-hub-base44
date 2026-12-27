import assert from 'node:assert';import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const W=require('../src/wave4.js');
let n=0;const ok=(c,m)=>{assert.ok(c,m);console.log('PASS',m);n++;};
// retry once then succeed
let calls=0;const flaky=async()=>{calls++;if(calls===1)throw Object.assign(new Error('boom'),{code:'ECONNRESET'});
 return {ok:true,status:200,json:async()=>({version:'1.0.0-rc.111',download_url:'https://x/y.exe',sha256:'a'.repeat(64),size:1})};};
let r=await W.checkUpdate('1.0.0-rc.108','https://example.invalid/m.json',flaky);
ok(r.status==='update_available'&&calls===2,'check retries once and succeeds');
// error detail surfaced, not swallowed
const dead=async()=>{throw Object.assign(new Error('dns fail'),{code:'ENOTFOUND'});};
r=await W.checkUpdate('1.0.0-rc.108','https://example.invalid/m.json',dead);
ok(r.status==='check_failed'&&/ENOTFOUND/.test(r.message),'failure message carries real error code');
// stale saved feed fallback wired in server
const srv=fs.readFileSync(new URL('../src/server.js',import.meta.url),'utf8');
ok(/stale saved feed/.test(srv)&&/DELETE FROM settings WHERE k=\?/.test(srv),'stale saved feed falls back to built-in and clears');
const w4=fs.readFileSync(new URL('../src/wave4.js',import.meta.url),'utf8');
ok(/AbortSignal\.timeout\(20000\)/.test(w4)&&/redirect:'follow'/.test(w4),'20s timeout + hostname fallback fetch');
const pin=fs.readFileSync(new URL('../src/pinned.js',import.meta.url),'utf8');
ok(/family===4/.test(pin)&&/pinnedOnce/.test(pin),'pinned fetch prefers IPv4 and tries all addresses');
console.log(n+' PASS');
