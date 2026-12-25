/* rc67: immediate branded update pop-up with download progress.
   Owner: click Update -> pop-up immediately (Antigravity-style),
   download progress bar inside branded pop-up, not in bell panel. */
import fs from 'node:fs'; import http from 'node:http'; import crypto from 'node:crypto'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import assert from 'node:assert';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
let pass=0,fail=0;
async function t(n,fn){try{await fn();pass++;console.log('PASS',n)}catch(e){fail++;console.log('FAIL',n,e.message)}}
await t('version rc67',()=>assert.equal(JSON.parse(read('package.json')).version,'1.0.0-rc.100'));
await t('electron pops branded window immediately on update start',()=>{
  const m=read('electron/main.js');
  assert.ok(m.includes('function openUpdateWindow()'),'openUpdateWindow');
  assert.ok(m.includes("'/update-window?v='"),'loads update-window page');
  assert.ok(m.includes('alwaysOnTop:true')&&m.includes("title:'NIKA Hub Update'"),'pop-up window');
  assert.ok(m.includes('watchUpdateProgress()'),'watches progress');
  assert.ok(m.includes("['checking','downloading','verifying','installing']"),'opens at checking, before download');
  assert.ok(m.includes('},300);'),'300ms poll = immediate');
  assert.ok(m.includes('win.hide()'),'main hides, pop-up only like Setup');
});
await t('bell panel carries no download progress bar',()=>{
  const g=read('public/base44/gateway-api-live.js');
  const bell=g.slice(g.indexOf('function renderUpdateBell'),g.indexOf('function renderUpdateCard'));
  assert.ok(!bell.includes('updateBarHtml()'),'no bar in bell');
  assert.ok(!g.includes("notice('Downloading update"),'no bell toast progress');
  assert.ok(g.includes("bw.classList.remove('open')"),'bell closes on click');
});
await t('installer Setup window branded with logo bitmaps',()=>{
  const nsi=read('electron/installer.nsi');
  assert.ok(nsi.includes('MUI_HEADERIMAGE_BITMAP "header.bmp"'));
  assert.ok(nsi.includes('MUI_WELCOMEFINISHPAGE_BITMAP "welcome.bmp"'));
  for(const f of ['electron/header.bmp','electron/welcome.bmp']){
    const b=fs.readFileSync(path.join(ROOT,f));
    assert.ok(b.length>1000&&b[0]===0x42&&b[1]===0x4d,f+' is BMP');}
});
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nika67-'));
const data=path.join(tmp,'data');fs.mkdirSync(data,{recursive:true});
const port=18467;
const hub=spawn(process.execPath,[path.join(ROOT,'src/server.js')],
  {env:{...process.env,NIKA_DATA:data,PORT:String(port)},stdio:['ignore','pipe','pipe']});
try{
  for(let i=0;i<60;i++){try{const r=await fetch(`http://127.0.0.1:${port}/healthz`);if(r.ok)break;}catch{}
    await new Promise(r=>setTimeout(r,250));}
  await t('update-window page: branded logo + progress, nonce CSP, token absent',async()=>{
    const r=await fetch(`http://127.0.0.1:${port}/update-window`);
    assert.equal(r.status,200);
    const html=await r.text();
    assert.ok(html.includes('/logo-dark.png'),'brand wordmark logo');
    assert.ok(html.includes('/app-icon.png'),'brand icon');
    assert.ok(html.includes('Updating NIKA Hub'),'title');
    assert.ok(html.includes('role="progressbar"'),'progress bar in pop-up');
    assert.ok(html.includes('/api/update/progress'),'polls progress');
    const csp=r.headers.get('content-security-policy')||'';
    assert.ok(csp.includes("'nonce-")&&!csp.includes("script-src 'self' 'unsafe-inline'"),csp);
    const cookie=r.headers.get('set-cookie')||'';
    assert.ok(/nika_console=/.test(cookie)&&/HttpOnly/.test(cookie),cookie);
    const tok=cookie.match(/nika_console=([^;]+)/)[1];
    assert.ok(!html.includes(decodeURIComponent(tok)),'token not in pop-up HTML');
    globalThis.__c='nika_console='+tok;});
  await t('progress endpoint answers pop-up cookie',async()=>{
    const r=await fetch(`http://127.0.0.1:${port}/api/update/progress`,{headers:{Cookie:globalThis.__c}});
    assert.equal(r.status,200);
    const j=await r.json();assert.equal(j.current,'1.0.0-rc.100');});

  await t('live download progress phases for pop-up (mock feed, slow chunks)',async()=>{
    const payload=Buffer.alloc(2*1024*1024,7);
    const sha=crypto.createHash('sha256').update(payload).digest('hex');
    const feed=http.createServer((req,res)=>{
      if(req.url==='/manifest.json'){res.writeHead(200,{'Content-Type':'application/json'});
        return res.end(JSON.stringify({version:'1.0.0-rc.100',download_url:`http://127.0.0.1:${feed.address().port}/setup.exe`,sha256:sha,size:payload.length,notes:'mock'}));}
      res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':payload.length});
      let off=0;const iv=setInterval(()=>{const n=Math.min(256*1024,payload.length-off);
        res.write(payload.subarray(off,off+n));off+=n;
        if(off>=payload.length){clearInterval(iv);res.end();}},120);});
    await new Promise(r=>feed.listen(0,'127.0.0.1',r));
    try{
      const H={Cookie:globalThis.__c,'Content-Type':'application/json'};
      let r=await fetch(`http://127.0.0.1:${port}/api/update/settings`,{method:'POST',headers:H,
        body:JSON.stringify({manifest_url:`http://127.0.0.1:${feed.address().port}/manifest.json`})});
      assert.equal(r.status,200,await r.text());
      const seen=[];
      const apply=fetch(`http://127.0.0.1:${port}/api/update/apply`,{method:'POST',headers:H,body:'{}'});
      for(let i=0;i<40;i++){const pr=await (await fetch(`http://127.0.0.1:${port}/api/update/progress`,{headers:H})).json();
        seen.push(pr.phase+':'+pr.percent);
        if(pr.phase==='installing')break;
        await new Promise(r2=>setTimeout(r2,100));}
      const done=await apply;assert.equal(done.status,200,await done.text());
      assert.ok(seen.some(x=>x.startsWith('downloading:')&&!x.endsWith(':0')&&!x.endsWith(':100')),
        'intermediate download percent seen: '+seen.join(' '));
      console.log('  progress seen:',seen.join(' '));
    }finally{feed.close();}
  });
}finally{hub.kill();}
console.log(`\nrc67: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);
