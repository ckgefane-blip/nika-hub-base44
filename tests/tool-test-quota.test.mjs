/* Tool-test quota: budget subtracts today's account-wide use, test records
   its own requests, second run same day sees reduced budget. Mock only. */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os';
import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module'; import assert from 'node:assert';
const require=createRequire(import.meta.url);
const ROOT=path.join(path.dirname(new URL(import.meta.url).pathname),'..');
const {openDb}=require(path.join(ROOT,'src/db.js'));
const C=require(path.join(ROOT,'src/core.js'));
const HUB2=require(path.join(ROOT,'src/hub2.js'));
let pass=0; const t=async(n,f)=>{await f();pass++;console.log('PASS',n);};
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nika-ttq-'));
const data=path.join(tmp,'data'); fs.mkdirSync(data,{recursive:true});
let calls=0;
const upstream=http.createServer((req,res)=>{let b='';req.on('data',c=>b+=c);req.on('end',()=>{
 calls++; let j={}; try{j=JSON.parse(b||'{}')}catch{}
 res.writeHead(200,{'Content-Type':'application/json'});
 res.end(JSON.stringify({choices:[{message:{content:'',tool_calls:[{id:'c1',type:'function',
  function:{name:'nika_probe',arguments:'{"ok":true}'}}]},finish_reason:'tool_calls'}],
  usage:{prompt_tokens:100,completion_tokens:10,total_tokens:110}}));});});
await new Promise(r=>upstream.listen(0,'127.0.0.1',r));
const up=`http://127.0.0.1:${upstream.address().port}/v1`;
{const db=openDb(path.join(data,'nika.db')); const vkey=C.vaultKey(data);
 const now=new Date().toISOString();
 db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,0,?)').run('openrouter','openrouter',up,'openai-compat',now);
 db.prepare(`INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at)
  VALUES('or-key','openrouter','main',?,'free',1,?,'[]',?,1,?)`).run(C.enc(vkey,'test-key-123456'),now,now,now);
 for(let i=0;i<12;i++)
  db.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,capabilities,approved,enabled,quality,speed,reliability,price_in,price_out,source,modality,created_at)
   VALUES(?,?,?,?, 'free',128000,'{"tools":true}',1,1,50,50,50,0,0,'test','chat',?)`)
   .run(`openrouter/m${i}:free`,'openrouter',`m${i}:free`,`m${i}:free`,now);
 HUB2.ensureSchema(db); HUB2.approveTerms(db,'openrouter',true,'owner');
 const set=db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
 set.run('watch_catalog','0');set.run('watch_provider_models','0');set.run('watch_official_pages','0');
 set.run('health_probe_interval_min','0');set.run('paid_ceiling_usd','0');
 /* 4 account requests already used today on OTHER models of same provider:
    budget = floor(50*0.2)-4 = 6 */
 for(let i=0;i<4;i++)
  db.prepare('INSERT INTO request_attempts VALUES(?,?,?,?,?,?,?,?)')
   .run('seed'+i,'seed-req'+i,'openrouter','openrouter/other:free','ok','',10,now);
 db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at)
  VALUES('admin','Admin','cli',1,0,'auto:free-first',?)`).run(now);
 db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,suffix)
  VALUES('atok','admin',?,'admin',0,?,'live')`).run(C.hash('nika_admin_token_123456'),now);
 db.close();}
const port=18511;
const hub=spawn(process.execPath,[path.join(ROOT,'src/server.js')],
 {env:{...process.env,NIKA_DATA:data,PORT:String(port)},stdio:['ignore','pipe','pipe']});
let log='';hub.stdout.on('data',d=>log+=d);hub.stderr.on('data',d=>log+=d);
const AH={Authorization:'Bearer nika_admin_token_123456'};
const get=async p=>(await fetch(`http://127.0.0.1:${port}${p}`,{headers:AH})).json();
const post=async(p,b)=>(await fetch(`http://127.0.0.1:${port}${p}`,{method:'POST',
 headers:{'Content-Type':'application/json',...AH},body:JSON.stringify(b)})).json();
async function waitDone(){for(let i=0;i<80;i++){const s=await get('/api/coding-tool-test/status');
 if(s.job?.done)return s.job; await new Promise(r=>setTimeout(r,250));}throw new Error('job timeout '+log.slice(-500));}
try{
 for(let i=0;i<60;i++){try{const r=await fetch(`http://127.0.0.1:${port}/healthz`);if(r.ok)break;}catch{}
  await new Promise(r=>setTimeout(r,250));}
 await t('preview budget subtracts today account-wide use (10-4=6)',async()=>{
  const p=await get('/api/coding-tool-test/preview');
  assert.equal(p.eligible,6,JSON.stringify(p).slice(0,400));
  assert.equal(p.models[0].account_requests_today,4);
  assert.equal(p.models[0].test_budget_remaining,6);});
 await t('first run records its own requests (attempts+ledger)',async()=>{
  const s=await post('/api/coding-tool-test/start',{confirm:true});
  assert.equal(s.total,6,JSON.stringify(s));
  const job=await waitDone(); assert.equal(job.results.length,6);
  assert.ok(job.results.every(r=>r.passed),JSON.stringify(job.results));
  assert.equal(calls,6);});
 await t('second run same day: budget exhausted by recorded use (6+6>=10)',async()=>{
  const p=await get('/api/coding-tool-test/preview');
  assert.equal(p.eligible,0,JSON.stringify(p).slice(0,400));
  const s=await post('/api/coding-tool-test/start',{confirm:true});
  assert.equal(s.total,0); assert.equal(calls,6,'no more provider calls');});
 await t('routing usage is provider-wide in source',async()=>{
  const src=fs.readFileSync(path.join(ROOT,'src/server.js'),'utf8');
  assert.match(src,/request_attempts WHERE provider=\?/);
  assert.match(src,/usage_ledger WHERE provider=\?/);
  assert.match(src,/coding_tool_test/);});
}finally{hub.kill('SIGTERM');upstream.close();}
console.log(pass+' PASS tool-test-quota');
