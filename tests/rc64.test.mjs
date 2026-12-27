/* rc64: F-05, CSP/HttpOnly cookie, genuine streaming, SSRF pin, token lifecycle */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os';
import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module'; import assert from 'node:assert';
import { signedInHome } from './local-session.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const { openDb } = require(path.join(ROOT, 'src/db.js'));
const C = require(path.join(ROOT, 'src/core.js'));
const HUB2 = require(path.join(ROOT, 'src/hub2.js'));
const PIN = require(path.join(ROOT, 'src/pinned.js'));
let pass=0,fail=0;
async function t(n,fn){try{await fn();pass++;console.log('PASS',n);}catch(e){fail++;console.log('FAIL',n,'-',e.message);}}
await t('version rc64',()=>assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8')).version,'1.0.0-rc.104'));
await t('SSRF private/metadata/numeric blocked, loopback only when allowed',async()=>{
  await assert.rejects(()=>PIN.resolveValidated('http://169.254.169.254/'),/metadata/);
  await assert.rejects(()=>PIN.resolveValidated('http://10.0.0.5/'),/private/);
  await assert.rejects(()=>PIN.resolveValidated('http://2130706433/'),/private/);
  await assert.rejects(()=>PIN.resolveValidated('http://127.0.0.1:9/'),/private/);
  const ok=await PIN.resolveValidated('http://127.0.0.1:9/',true);
  assert.equal(ok.address,'127.0.0.1');});
await t('SSRF pinned on provider/discovery/update paths, no check-then-fetch',()=>{
  const srv=fs.readFileSync(path.join(ROOT,'src/server.js'),'utf8');
  const disc=fs.readFileSync(path.join(ROOT,'src/discovery.js'),'utf8');
  const wave=fs.readFileSync(path.join(ROOT,'src/wave4.js'),'utf8');
  assert.ok((srv.match(/PIN\.pinnedFetch/g)||[]).length>=7);
  assert.ok(!/await fetch\(listUrl/.test(srv)&&!/await fetch\(chk\.download_url/.test(srv));
  assert.ok(disc.includes('fetchImpl=pinnedImpl')&&wave.includes('PIN.pinnedFetch'));});
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nika64-'));
const data=path.join(tmp,'data');fs.mkdirSync(data,{recursive:true});
const upstream=http.createServer((req,res)=>{
  let body='';req.on('data',c=>body+=c);req.on('end',()=>{
    let j={};try{j=JSON.parse(body||'{}');}catch{}
    if(j.stream){res.writeHead(200,{'Content-Type':'text/event-stream'});
      res.write('data: '+JSON.stringify({choices:[{delta:{content:'Hel'},finish_reason:null}]})+'\n\n');
      setTimeout(()=>{res.write('data: '+JSON.stringify({choices:[{delta:{content:'lo'},finish_reason:'stop'}],usage:{prompt_tokens:5,completion_tokens:2,total_tokens:7}})+'\n\n');
        res.end('data: [DONE]\n\n');},700);return;}
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({choices:[{message:{content:'hello'}}],usage:{prompt_tokens:5,completion_tokens:5,total_tokens:10}}));});});
await new Promise(r=>upstream.listen(0,'127.0.0.1',r));
const up=`http://127.0.0.1:${upstream.address().port}/v1`;
{const db=openDb(path.join(data,'nika.db'));const vkey=C.vaultKey(data);const now=new Date().toISOString();
 db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,0,?)').run('particle','particle',up,'openai-compat',now);
 db.prepare(`INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at) VALUES('k1','particle','main',?,'free',1,?,'[]',?,1,?)`).run(C.enc(vkey,'test-key-123456'),now,now,now);
 db.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,capabilities,approved,enabled,quality,speed,reliability,price_in,price_out,source,modality,created_at) VALUES('particle/gpt-oss-120b','particle','gpt-oss-120b','gpt-oss-120b','free',128000,'{"tools":true}',1,1,90,90,90,0,0,'test','chat',?)`).run(now);
 db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at) VALUES('claude-desktop','Claude Desktop','desktop',1,0,'auto:free-first',?)`).run(now);
 db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,suffix) VALUES('tok1','claude-desktop',?,'inference,models',0,?,'live')`).run(C.hash('nika_live_token_123456'),now);
 const set=db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
 for(const [k,v] of [['router_mode','new'],['paid_ceiling_usd','0'],['watch_catalog','0'],['watch_provider_models','0'],['watch_official_pages','0'],['health_probe_interval_min','0']])set.run(k,v);
 HUB2.ensureSchema(db);HUB2.approveTerms(db,'particle',true,'owner');db.close();}
const hubPort=18464;
const hub=spawn(process.execPath,[path.join(ROOT,'src/server.js')],{env:{...process.env,NIKA_DATA:data,PORT:String(hubPort)},stdio:['ignore','pipe','pipe']});
for(let i=0;i<60;i++){try{const r=await fetch(`http://127.0.0.1:${hubPort}/healthz`);if(r.ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
const H={Authorization:'Bearer nika_live_token_123456','Content-Type':'application/json'};
await t('CSP nonce, no unsafe-inline script, HttpOnly cookie, token absent from HTML',async()=>{
  const home=await signedInHome(`http://127.0.0.1:${hubPort}`);
  const r=home.page;const html=home.html;const csp=r.headers.get('content-security-policy')||'';
  assert.ok(csp.includes("'nonce-"),csp);assert.ok(!csp.includes("script-src 'self' 'unsafe-inline'"),csp);
  const cookie=r.headers.get('set-cookie')||'';
  assert.ok(/nika_console=/.test(cookie)&&/HttpOnly/.test(cookie)&&/SameSite=Strict/.test(cookie),cookie);
  const tok=cookie.match(/nika_console=([^;]+)/)[1];
  assert.ok(!html.includes(decodeURIComponent(tok)),'console token must not be in HTML');
  assert.ok(!html.includes('name="nika-console-token"'),'no token meta');
  globalThis.__cookie='nika_console='+tok;});
await t('console API works with cookie, rejected without',async()=>{
  const ok=await fetch(`http://127.0.0.1:${hubPort}/api/menu/state`,{headers:{Cookie:globalThis.__cookie}});
  assert.equal(ok.status,200,await ok.text());
  const no=await fetch(`http://127.0.0.1:${hubPort}/api/menu/state`);
  assert.equal(no.status,401);});
await t('genuine streaming: first delta before upstream completes',async()=>{
  const t0=Date.now();
  const r=await fetch(`http://127.0.0.1:${hubPort}/v1/messages`,{method:'POST',headers:H,
    body:JSON.stringify({model:'claude-hub-auto',max_tokens:64,stream:true,messages:[{role:'user',content:'Hello'}]})});
  assert.equal(r.status,200);
  const reader=r.body.getReader();let first='',firstAt=0,all='';
  while(true){const {done,value}=await reader.read();if(done)break;
    const s=new TextDecoder().decode(value);all+=s;
    if(!firstAt&&s.includes('Hel')){firstAt=Date.now()-t0;first=s;}}
  assert.ok(firstAt>0&&firstAt<600,'first delta at '+firstAt+'ms (upstream total 700ms)');
  assert.ok(all.includes('message_start')&&all.includes('content_block_delta')&&all.includes('message_stop'),all);
  assert.ok(!all.includes('nika.metadata'),'pure Anthropic SSE');});
await t('count_tokens estimate',async()=>{
  const r=await fetch(`http://127.0.0.1:${hubPort}/v1/messages/count_tokens`,{method:'POST',headers:H,
    body:JSON.stringify({model:'claude-hub-auto',messages:[{role:'user',content:'Hello world'}]})});
  assert.equal(r.status,200);const j=await r.json();assert.ok(j.input_tokens>0);});
await t('token lifecycle rotate/revoke via cookie auth',async()=>{
  const rot=await fetch(`http://127.0.0.1:${hubPort}/api/clients/claude-desktop/tokens/rotate`,
    {method:'POST',headers:{Cookie:globalThis.__cookie,'Content-Type':'application/json'},body:'{}'});
  assert.equal(rot.status,200,await rot.clone().text());const j=await rot.json();
  assert.ok(j.token&&j.token.startsWith('nika_'),'token shown once');
  const oldR=await fetch(`http://127.0.0.1:${hubPort}/v1/models`,{headers:{Authorization:'Bearer nika_live_token_123456'}});
  assert.equal(oldR.status,401,'old token rejected after rotate');
  const newR=await fetch(`http://127.0.0.1:${hubPort}/v1/models`,{headers:{Authorization:'Bearer '+j.token}});
  assert.equal(newR.status,200,'new token accepted');});
hub.kill('SIGKILL');upstream.close();
console.log(`\nrc64: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);
