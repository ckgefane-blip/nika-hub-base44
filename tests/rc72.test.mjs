/* rc72: build version 1.0.0-rc.72 — one version across package metadata,
   the NSIS installer script and the running console's About/gateway display. */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import assert from 'node:assert';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const V='1.0.0-rc.72';
let pass=0,fail=0;
async function t(n,fn){try{await fn();pass++;console.log('PASS',n)}catch(e){fail++;console.log('FAIL',n,e.message)}}

await t('version rc72 in package.json',()=>assert.equal(JSON.parse(read('package.json')).version,V));
await t('installer script carries rc72 and no stale rc70',()=>{
  const nsi=read('electron/installer.nsi');
  assert.ok(nsi.includes('!define APPVERSION "'+V+'"'),'APPVERSION');
  assert.ok(nsi.includes('VIProductVersion "1.0.0.72"'),'VIProductVersion');
  assert.ok(nsi.includes('VIFileVersion "1.0.0.72"'),'VIFileVersion');
  assert.ok(!nsi.includes('1.0.0-rc.70'),'no rc70 left in installer');
  assert.ok(nsi.includes('NIKA-AI-HUB-Setup-${APPVERSION}.exe'),'OutFile follows APPVERSION');
});
await t('About/version display is fed by package.json',()=>{
  assert.ok(read('public/redesign/template.html').includes("__HUB_VERSION__ = '__NIKA_VERSION__'"),'template placeholder');
  assert.ok(read('src/redesign.js').includes("replaceAll('__NIKA_VERSION__', VERSION.replace(/^v/, ''))"),'substitution');
  assert.ok(read('electron/main.js').includes("require('../package.json').version"),'electron About panel');
});

// ---- live: the console the user opens reports rc.72 ---------------------
const port=8899, data=fs.mkdtempSync(path.join(os.tmpdir(),'nika-rc72-'));
const hub=spawn(process.execPath,[path.join(ROOT,'src/server.js')],
  {env:{...process.env,NIKA_DATA:data,PORT:String(port)},stdio:['ignore','pipe','pipe']});
try{
  for(let i=0;i<60;i++){try{const r=await fetch(`http://127.0.0.1:${port}/healthz`);if(r.ok)break;}catch{}
    await new Promise(r=>setTimeout(r,250));}
  const home=await fetch(`http://127.0.0.1:${port}/`);
  const html=await home.text();
  const cookie=(home.headers.get('set-cookie')||'').split(';')[0];

  await t('served console reports rc72 and no rc70',()=>{
    assert.equal(home.status,200);
    assert.ok(html.includes(V),'page carries '+V);
    assert.ok(!html.includes('1.0.0-rc.70'),'no rc70 in the page');
  });
  await t('runtime endpoints agree with rc72',async()=>{
    const r=await fetch(`http://127.0.0.1:${port}/api/menu/state`,{headers:{Cookie:cookie}});
    assert.equal(r.status,200);
    assert.equal((await r.json()).version,V);
  });
}finally{hub.kill();}
console.log(`\nrc72: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);
