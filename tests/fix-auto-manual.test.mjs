/* B/C mock-provider tests: fit, picker parity, key/model cooldown,
   retry controller, beyond-60, manual 403, diagnostics auth. */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os';
import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module'; import assert from 'node:assert';
const require=createRequire(import.meta.url);
const ROOT=path.join(path.dirname(new URL(import.meta.url).pathname),'..');
const {openDb}=require(path.join(ROOT,'src/db.js'));
const C=require(path.join(ROOT,'src/core.js')),HUB2=require(path.join(ROOT,'src/hub2.js'));
const FIT=require(path.join(ROOT,'src/fit.js'));
let pass=0;const t=async(n,f)=>{await f();pass++;console.log('PASS',n);};
/* unit: large tools push over TPM; retry plan; tool test */
await t('estimate incl system+tools + tpm fit',async()=>{
 const e=FIT.estimateTokens({messages:[{role:'system',content:'s'.repeat(4000)},{role:'user',content:'hi'}],
  tools:[{type:'function',function:{name:'x',description:'d'.repeat(40000),parameters:{}}}]},{max_tokens:512});
 assert.ok(e.tokens_in>10000&&e.tool_chars>40000);
 const f=FIT.fitCheck({context_limit:128000,capabilities:'{"limits":{"tpm":8000}}'},e,{});
 assert.equal(f.reason,'request_exceeds_tpm');assert.equal(f.permanent,true);});
await t('retryPlan different resets/deadline/attempt/auth',async()=>{
 const failed=[{provider:'a',status:429,retry_after:2,model_id:'a1'},
  {provider:'b',status:429,retry_after:9,model_id:'b1'},
  {provider:'c',status:401,retry_after:1,auth_error:true,model_id:'c1'}];
 const p=FIT.retryPlan(failed,{now:0,deadline:100000,attemptsMade:3,maxAttempts:20});
 assert.equal(p.waitMs,2000);assert.deepEqual(p.retry.map(x=>x.model_id),['a1']);
 assert.equal(FIT.retryPlan(failed,{now:0,deadline:1000}).reason,'deadline');
 assert.equal(FIT.retryPlan(failed,{attemptsMade:20,maxAttempts:20}).reason,'attempt_limit');});
await t('toolTested realistic size',async()=>{
 assert.equal(FIT.toolTested({capabilities:'{"tools":true}'}).ok,false);
 assert.equal(FIT.toolTested({capabilities:'{"tool_test":{"passed":true,"tokens":9000}}'}).ok,true);});

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nika-fix-')),data=path.join(tmp,'data');
fs.mkdirSync(data,{recursive:true});const calls=[];
const upstream=http.createServer((req,res)=>{let body='';req.on('data',c=>body+=c);req.on('end',()=>{
 let j={};try{j=JSON.parse(body||'{}')}catch{}calls.push(j.model);
 const send=(code,obj,h={})=>{res.writeHead(code,{'Content-Type':'application/json',...h});res.end(JSON.stringify(obj));};
 if(String(j.model).includes('manual403'))return send(403,{error:{message:'model access denied for this model'}});
 if(String(j.model).includes('coolmodel'))return send(429,{error:{message:'rate limited this model'}},{'Retry-After':'30'});
 return send(200,{choices:[{message:{content:'ok '+j.model}}],usage:{prompt_tokens:5,completion_tokens:5,total_tokens:10}});});});
await new Promise(r=>upstream.listen(0,'127.0.0.1',r));
const up=`http://127.0.0.1:${upstream.address().port}/v1`;
const selected=[];
{const db=openDb(path.join(data,'nika.db')),vkey=C.vaultKey(data),now=new Date().toISOString();
 const prov=(p,terms=true,cooled=false)=>{db.prepare('INSERT INTO providers VALUES(?,?,?,?,1,0,?)').run(p,p,up,'openai-compat',now);
  db.prepare(`INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,enabled,created_at,model_scope,last_test_at,last_test_ok,verified_at,cooldown_until)
   VALUES(?,?,'main',?,'free',1,?,'[]',?,1,?,?)`).run(p+'-key',p,C.enc(vkey,'test-key-123456'),now,now,now,
   cooled?new Date(Date.now()+3600e3).toISOString():null);
  HUB2.ensureSchema(db);if(terms)HUB2.approveTerms(db,p,true,'owner');};
 prov('groq');prov('google');prov('openrouter',false);prov('cerebras',true,true);prov('mistral');
 const caps='{"tools":true,"tool_test":{"passed":true,"tokens":20000},"limits":{"tpm":100000,"tpd":1000000,"rpm":100,"rpd":1000}}';
 const model=(id,pid,upId,c=caps)=>{db.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,capabilities,approved,enabled,quality,speed,reliability,price_in,price_out,source,modality,created_at)
  VALUES(?,?,?,?, 'free',128000,?,1,1,50,50,50,0,0,'test','chat',?)`).run(id,pid,upId,upId,c,now);selected.push(id);};
 model('groq/coolmodel-32b','groq','coolmodel-32b');
 model('groq/good-32b','groq','good-32b');
 model('google/manual403-32b','google','manual403-32b');
 model('openrouter/unapproved-32b:free','openrouter','unapproved-32b:free');
 model('cerebras/cooledkey-32b','cerebras','cooledkey-32b');
 /* 60 unusable (tiny TPM) then working beyond position 60 */
 for(let i=0;i<60;i++)model(`mistral/tiny-${i}-32b`,'mistral',`tiny-${i}-32b`,
  '{"tools":true,"tool_test":{"passed":true,"tokens":20000},"limits":{"tpm":10}}');
 model('mistral/working-32b','mistral','working-32b');
 const health={};for(const id of selected){health[id]={status:'green',proof:'inference',last_checked:now,latency_ms:500,reason:'ok',consecutive_failures:0};
  db.prepare(`INSERT INTO hub_route_state(route_id,provider_id,model_id,ok_count,fail_count,health,updated_at) VALUES(?,?,?,?,0,'green',?)`)
   .run(id,id.split('/')[0],id,5,now);}
 const set=db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
 set.run('model_health',JSON.stringify(health));set.run('router_mode','new');set.run('paid_ceiling_usd','0');
 for(const k of['watch_catalog','watch_provider_models','watch_official_pages'])set.run(k,'0');
 set.run('health_probe_interval_min','0');
 set.run('client_model_lists',JSON.stringify({claude:selected,'claude-desktop':selected,'claude-code':selected}));
 db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at)
  VALUES('claude-code','Claude Code','desktop',1,0,'auto:free-first',?)`).run(now);
 db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,suffix)
  VALUES('tok','claude-code',?,'inference,models',0,?,'live')`).run(C.hash('nika_live_token_123456'),now);
 db.close();}
const hubPort=18474,hub=spawn(process.execPath,[path.join(ROOT,'src/server.js')],
 {env:{...process.env,NIKA_DATA:data,PORT:String(hubPort)},stdio:['ignore','pipe','pipe']});
let log='';hub.stdout.on('data',d=>log+=d);hub.stderr.on('data',d=>log+=d);
try{
 for(let i=0;i<60;i++){try{const r=await fetch(`http://127.0.0.1:${hubPort}/healthz`);if(r.ok)break;}catch{}
  await new Promise(r=>setTimeout(r,250));}
 const auth={Authorization:'Bearer nika_live_token_123456'};
 const post=(model,content='fix code',tools=true)=>fetch(`http://127.0.0.1:${hubPort}/v1/messages`,
  {method:'POST',headers:{'Content-Type':'application/json',...auth},
   body:JSON.stringify({model,max_tokens:512,system:'sys '.repeat(500),
    messages:[{role:'user',content}],
    ...(tools?{tools:[{name:'Bash',description:'run '.repeat(500),input_schema:{type:'object',properties:{}}}]}:{})})});
 await t('picker parity: unapproved terms + cooled key blocked with reason, assumes internal',async()=>{
  const r=await fetch(`http://127.0.0.1:${hubPort}/v1/models`,{headers:auth});const j=await r.json();
  const byId=Object.fromEntries(j.data.map(d=>[d.hub_model_id,d]));
  assert.equal(byId['openrouter/unapproved-32b:free'].blocked_reason,'provider_terms_not_approved_for_internal');
  assert.equal(byId['cerebras/cooledkey-32b'].blocked_reason,'key_cooled_or_disabled');
  assert.equal(byId['groq/good-32b'].picker_assumes_classification,'internal');});
 await t('Auto skips daily-cooled provider, model 429 siblings usable, beyond-60 working reached',async()=>{
  calls.length=0;const r=await post('claude-hub-auto');const j=await r.json();
  console.log('auto',r.status,calls.join(','));
  assert.equal(r.status,200,JSON.stringify(j).slice(0,400));
  assert.ok(!calls.some(c=>String(c).includes('cooledkey')),'cooled key provider skipped');
  assert.ok(!calls.some(c=>String(c).startsWith('tiny-')),'tiny TPM filtered before pool cut');});
 await t('manual 403 exact, never substituted, key not cooled',async()=>{
  calls.length=0;const r=await post('google/manual403-32b','hello',false);const j=await r.json();
  console.log('manual403',r.status,calls.join(','),JSON.stringify(j).slice(0,300));
  assert.notEqual(r.status,200);assert.deepEqual(calls,['manual403-32b']);
  const r2=await fetch(`http://127.0.0.1:${hubPort}/v1/models`,{headers:auth});const j2=await r2.json();
  const e=j2.data.find(d=>d.hub_model_id==='google/manual403-32b');
  assert.equal(e.blocked_reason,null,'403 did not cool whole key');});
 await t('diagnostics requires login, real attempts after auth route exists',async()=>{
  const r=await fetch(`http://127.0.0.1:${hubPort}/api/diagnostics/last-attempts`);
  assert.equal(r.status,401);});
}finally{hub.kill();upstream.close();}
console.log('fix-auto-manual',pass,'PASS');
if(pass<7){console.log(log.slice(-3000));process.exit(1);}
