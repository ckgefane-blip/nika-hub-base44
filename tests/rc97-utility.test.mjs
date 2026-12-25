import assert from 'node:assert';import fs from 'node:fs';import {fork} from 'node:child_process';import os from 'node:os';import path from 'node:path';
const main=fs.readFileSync('electron/main.js','utf8');
assert(!main.includes("require('../src/server')"),'server must not load in main');
assert(main.includes('utilityProcess.fork'),'utility process');
assert(main.includes('Restart gateway'),'watchdog dialog');
assert(main.includes('heartbeat'),'heartbeat');
const shell=fs.readFileSync('public/redesign/app/50-shell.js','utf8');
assert(shell.includes('requestAnimationFrame')&&shell.includes('paintNow'),'paint coalescing');
assert.equal(JSON.parse(fs.readFileSync('package.json','utf8')).version,'1.0.0-rc.100');
// functional: gateway boots in child, healthz answers, kill works
const data=fs.mkdtempSync(path.join(os.tmpdir(),'nika97-'));
const child=fork('src/server-process.js',[],{env:{...process.env,NIKA_DATA:data,PORT:'0'},silent:true});
const info=await new Promise((res,rej)=>{const t=setTimeout(()=>rej(new Error('timeout')),20000);
 child.on('message',m=>{if(m.type==='booted')child.send({type:'start',port:0});
  if(m.type==='ready'){clearTimeout(t);res(m.info)} if(m.type==='error'){clearTimeout(t);rej(new Error(m.message))}});});
assert(info.url&&info.port>0,'ready info '+JSON.stringify(info));
const r=await fetch(info.url+'/healthz');assert(r.ok,'healthz');
child.kill();await new Promise(r=>child.on('exit',r));
console.log('rc97-utility PASS');
