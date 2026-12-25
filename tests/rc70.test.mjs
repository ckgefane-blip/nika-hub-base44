/* rc70: Discovery bulk Add buttons (owner: 100 waiting, no Add-all),
   single logo everywhere (welcome bitmap had bars+wordmark), cache purge. */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import assert from 'node:assert';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
let pass=0,fail=0;
async function t(n,fn){try{await fn();pass++;console.log('PASS',n)}catch(e){fail++;console.log('FAIL',n,e.message)}}
await t('version rc70',()=>assert.equal(JSON.parse(read('package.json')).version,'1.0.0-rc.100'));
await t('Discovery card has bulk Add buttons',()=>{
  const a=read('public/base44/app-features.js');
  for(const m of ['recommended','free','all'])
    assert.ok(a.includes('data-act="disc-bulk" data-mode="'+m+'"'),m);
  assert.ok(a.includes('Add all recommended')&&a.includes('Add all free')&&a.includes('Add all ('));
});
await t('bulk handler calls proposals/bulk with confirm for all',()=>{
  const g=read('public/base44/gateway-api-live.js');
  assert.ok(g.includes("act==='disc-bulk'"));
  assert.ok(g.includes("api('POST','/api/proposals/bulk',{action:'add',mode:mode,confirm_large:true})"));
  assert.ok(g.includes("mode==='all'")&&g.includes('window.confirm'));
  assert.ok(g.includes('still waiting'));
});
await t('single logo: update pop-up one img, welcome bitmap wordmark only',()=>{
  const srv=read('src/server.js');
  const seg=srv.slice(srv.indexOf("u.pathname==='/update-window'"),srv.indexOf('/* rc.48 favicon'));
  assert.equal((seg.match(/<img /g)||[]).length,1);
  const b=fs.readFileSync(path.join(ROOT,'electron/welcome.bmp'));
  assert.ok(b.length>1000&&b[0]===0x42&&b[1]===0x4d);
});
await t('cache: logo/favicon no-store, electron purge, installer icon-cache refresh',()=>{
  const srv=read('src/server.js');
  assert.ok(!srv.includes('max-age=86400'));
  assert.ok((srv.match(/no-store, no-cache, must-revalidate/g)||[]).length>=4);
  const m=read('electron/main.js');
  assert.ok(m.includes('clearCache()')&&m.includes('clearStorageData'));
  assert.ok(read('electron/installer.nsi').includes('ie4uinit.exe'));
});
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nika70-'));
const data=path.join(tmp,'data');fs.mkdirSync(data,{recursive:true});
const port=18470;
const hub=spawn(process.execPath,[path.join(ROOT,'src/server.js')],
  {env:{...process.env,NIKA_DATA:data,PORT:String(port)},stdio:['ignore','pipe','pipe']});
try{
  for(let i=0;i<60;i++){try{const r=await fetch(`http://127.0.0.1:${port}/healthz`);if(r.ok)break;}catch{}
    await new Promise(r=>setTimeout(r,250));}
  let cookie='';
  await t('live: console cookie + logo no-store header',async()=>{
    const r=await fetch(`http://127.0.0.1:${port}/update-window`);
    assert.equal(r.status,200);
    cookie=(r.headers.get('set-cookie')||'').split(';')[0];
    const lr=await fetch(`http://127.0.0.1:${port}/logo-dark.png`);
    assert.ok((lr.headers.get('cache-control')||'').includes('no-store'),lr.headers.get('cache-control'));
    const fr=await fetch(`http://127.0.0.1:${port}/favicon.ico`);
    assert.ok((fr.headers.get('cache-control')||'').includes('no-store'));});
  await t('live: bulk endpoint modes answer (empty proposals)',async()=>{
    for(const mode of ['recommended','free','all']){
      const r=await fetch(`http://127.0.0.1:${port}/api/proposals/bulk`,
        {method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},
         body:JSON.stringify({action:'add',mode,confirm_large:true})});
      assert.equal(r.status,200,mode);
      const j=await r.json();assert.equal(j.ok,true);assert.equal(j.mode,mode);}});
}finally{hub.kill();}
console.log(`\nrc70: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);
