/* rc71: brand assets restored (desktop icon, favicon, installer bitmaps,
   logo PNGs the console already routes) and the corrected shared classifier
   exposed in the redesigned Security & audit page through the real endpoint.
   Rule ids + counts only; matched values are never returned. */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import assert from 'node:assert';
import { signedInHome } from './local-session.mjs';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
let pass=0,fail=0;
async function t(n,fn){try{await fn();pass++;console.log('PASS',n)}catch(e){fail++;console.log('FAIL',n,e.message)}}

// ---- brand assets -------------------------------------------------------
await t('brand assets exist and are non-empty',()=>{
  for(const rel of ['public/app-icon.png','public/favicon.png','public/favicon.ico',
    'public/logo-dark.png','public/logo-light.png','electron/icon.png','electron/icon.ico']){
    const p=path.join(ROOT,rel);
    assert.ok(fs.existsSync(p)&&fs.statSync(p).size>1000,'missing/empty: '+rel);}
  for(const rel of ['public/app-icon.png','public/favicon.png','public/logo-dark.png','electron/icon.png']){
    const b=fs.readFileSync(path.join(ROOT,rel));
    assert.deepEqual([...b.subarray(0,4)],[0x89,0x50,0x4e,0x47],rel+' is PNG');}
  const ico=fs.readFileSync(path.join(ROOT,'public/favicon.ico'));
  assert.equal(ico.readUInt16LE(2),1,'ICO type');
  assert.ok(ico.readUInt16LE(4)>=4,'ICO carries several sizes');
});
await t('installer bitmaps are BMPs',()=>{
  for(const f of ['electron/header.bmp','electron/welcome.bmp']){
    const b=fs.readFileSync(path.join(ROOT,f));
    assert.ok(b.length>1000&&b[0]===0x42&&b[1]===0x4d,f+' is BMP');}
});

// ---- redesigned Security & audit carries the shared classifier ----------
await t('security page renders the classifier card and action',()=>{
  const s=read('public/base44/app-screens.js');
  assert.ok(s.includes('function classifierCard()'));
  assert.ok(s.includes('data-act="cls-run"'));
  assert.ok(s.includes('data-act="cls-input"'));
  assert.ok(s.includes('data-act="cls-declared"'));
  assert.ok(s.includes("if (a === 'cls-run')"));
  assert.ok(s.includes('classifierCard()+'),'card mounted in pageSecurity');
});
await t('gateway seam calls the real classify endpoint',()=>{
  const g=read('public/base44/gateway-api-live.js');
  assert.ok(g.includes("classifyText:function(input)"));
  assert.ok(g.includes("api('POST','/api/security/classify-test'"));
});
await t('endpoint returns the redacted rule trace, never values',()=>{
  const s=read('src/server.js');
  const seg=s.slice(s.indexOf("'/api/security/classify-test'"),s.indexOf('const backupMeta'));
  assert.ok(seg.includes('rules:det.rules'),'rules trace returned');
});

// ---- live endpoint: corrected shared rules ------------------------------
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nika71-'));
const data=path.join(tmp,'data');fs.mkdirSync(data,{recursive:true});
const port=18471;
const hub=spawn(process.execPath,[path.join(ROOT,'src/server.js')],
  {env:{...process.env,NIKA_DATA:data,PORT:String(port)},stdio:['ignore','pipe','pipe']});
const PW='hunt'+'er2';
try{
  for(let i=0;i<60;i++){try{const r=await fetch(`http://127.0.0.1:${port}/healthz`);if(r.ok)break;}catch{}
    await new Promise(r=>setTimeout(r,250));}
  const home=await signedInHome(`http://127.0.0.1:${port}`);
  const cookie=home.consoleCookie||home.session||'';
  const classify=async(text,declared)=>{
    const r=await fetch(`http://127.0.0.1:${port}/api/security/classify-test`,
      {method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},
       body:JSON.stringify({text,declared})});
    const raw=await r.text();
    assert.equal(r.status,200,raw);
    return {raw,j:JSON.parse(raw)};
  };

  await t('live: version-like text is not PII',async()=>{
    const {j}=await classify('pkg@1.0.0-rc.70 released','internal');
    assert.ok(!(j.matches||[]).some(m=>m.kind==='pii'),'no PII match');
    assert.deepEqual(j.rules||[],[]);
    assert.equal(j.effective,'internal');
  });
  await t('live: word containing sk- is not a key',async()=>{
    const {j}=await classify('task-classification-rules','internal');
    assert.ok(!(j.matches||[]).some(m=>m.kind==='secrets'),'no secret match');
  });
  await t('live: prose "password is required" is not a secret',async()=>{
    const {j}=await classify('password is required','internal');
    assert.ok(!(j.matches||[]).some(m=>m.kind==='secrets'),'no secret match');
  });
  await t('live: literal labelled password raises to restricted with rule trace',async()=>{
    const {raw,j}=await classify('db config: password: '+PW,'internal');
    const sec=(j.matches||[]).find(m=>m.kind==='secrets');
    assert.ok(sec,'secrets match');
    assert.equal(j.effective,'restricted');
    assert.equal(j.local_only,true);
    const rule=(j.rules||[]).find(r=>r.rule_id==='secrets.labelled_value');
    assert.ok(rule&&rule.count>=1,'labelled_value rule in trace');
    assert.ok(!raw.includes(PW),'matched value never returned');
  });
  await t('live: assets answer 200',async()=>{
    for(const u of ['/app-icon.png','/favicon.ico','/favicon.png','/logo-dark.png','/logo-light.png']){
      const r=await fetch(`http://127.0.0.1:${port}${u}`);
      assert.equal(r.status,200,u);
      assert.ok((r.headers.get('cache-control')||'').includes('no-store'),u+' no-store');}
  });
}finally{hub.kill();}
console.log(`\nrc71: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);
