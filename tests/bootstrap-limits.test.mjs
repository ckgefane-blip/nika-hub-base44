/* Bootstrap/limits/output/attempt tests. Mock/loopback only. */
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os';
import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module'; import assert from 'node:assert';
const require=createRequire(import.meta.url);
const ROOT=path.join(path.dirname(new URL(import.meta.url).pathname),'..');
const FIT=require(path.join(ROOT,'src/fit.js'));
const {openDb}=require(path.join(ROOT,'src/db.js'));
const C=require(path.join(ROOT,'src/core.js'));
let pass=0;const t=async(n,f)=>{await f();pass++;console.log('PASS',n);};

await t('unknown limits conservative, not unlimited, meta shown',async()=>{
 const f=FIT.fitCheck({provider_id:'x',upstream_id:'y'},{tokens_in:40000,tokens_out:512});
 assert.equal(f.ok,false);assert.match(f.reason,/unknown_limit_conservative/);
 assert.equal(f.limits.meta.kind,'unknown');assert.ok(f.limits.assumed.tpm>0);
 const ok=FIT.fitCheck({provider_id:'x',upstream_id:'y'},{tokens_in:1000,tokens_out:512});
 assert.equal(ok.ok,true);assert.equal(ok.assumed,true);});
await t('Groq official limits vs Claude-sized request',async()=>{
 const m={provider_id:'groq',upstream_id:'openai/gpt-oss-120b'};
 const lim=FIT.limitsWithMeta(m);
 assert.deepEqual([lim.rpm,lim.rpd,lim.tpm,lim.tpd],[10,100,8000,200000]);
 assert.equal(lim.meta.kind,'known-official');assert.ok(lim.meta.source&&lim.meta.date);
 const f=FIT.fitCheck(m,{tokens_in:20000,tokens_out:4096});
 assert.equal(f.reason,'request_exceeds_tpm');assert.equal(f.permanent,true);});
await t('large max_tokens clamped to fit, min output',async()=>{
 const f=FIT.fitCheck({provider_id:'groq',upstream_id:'openai/gpt-oss-120b'},
  {tokens_in:6000,tokens_out:64000});
 assert.equal(f.ok,true);assert.equal(f.clamped_out,2000);
 const g=FIT.fitCheck({capabilities:{limits:{context:10000,tpm:100000,tpd:100000,rpm:10,rpd:10}}},
  {tokens_in:9000,tokens_out:64000});
 assert.equal(g.ok,false); /* clamp below 1024 coding minimum: exclude, never truncate tool call */});
await t('upstream too-large never retryable 429, size skip',async()=>{
 assert.equal(FIT.isTooLarge({status:413,message:'Request too large'}),true);
 assert.equal(FIT.isTooLarge({status:429,message:'context length exceeded'}),true);
 const f=FIT.fitCheck({capabilities:{too_large_at_tokens:5000}},{tokens_in:6000,tokens_out:256});
 assert.equal(f.reason,'upstream_request_too_large');assert.equal(f.permanent,true);});
await t('text reply fails tool test, valid tool call passes',async()=>{
 const tools=[{type:'function',function:{name:'nika_probe',parameters:{}}}];
 assert.equal(FIT.validToolCall({content:'ok',tool_calls:[]},tools).ok,false);
 assert.equal(FIT.validToolCall({tool_calls:[{function:{name:'nika_probe',arguments:'not json'}}]},tools).ok,false);
 assert.equal(FIT.validToolCall({tool_calls:[{function:{name:'nika_probe',arguments:'{"ok":true}'}}]},tools).ok,true);});
await t('tool test per-key invalidation',async()=>{
 const m={capabilities:{tool_test:{passed:true,tokens:9000,key_id:'k1'}}};
 assert.equal(FIT.toolTested(m,8000,'k1').ok,true);
 assert.equal(FIT.toolTested(m,8000,'k2').reason,'tool_test_key_changed');});
await t('single attempt limit in retry controller',async()=>{
 const failed=[{provider:'a',status:429,retry_after:1,model_id:'a1'}];
 assert.equal(FIT.retryPlan(failed,{attemptsMade:6,maxAttempts:6}).reason,'attempt_limit');
 const src=fs.readFileSync(path.join(ROOT,'src/server.js'),'utf8');
 assert.match(src,/const MAX_ATTEMPTS=/);
 assert.doesNotMatch(src,/maxAttempts-1/);});

/* Empty database: start Hub, tool request to Auto, explicit answer. */
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nika-empty-'));
const data=path.join(tmp,'data');fs.mkdirSync(data,{recursive:true});
{const db=openDb(path.join(data,'nika.db'));const now=new Date().toISOString();
 db.prepare(`INSERT OR REPLACE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at)
  VALUES('claude-desktop','Claude Desktop','desktop',1,0,'auto:free-first',?)`).run(now);
 db.prepare(`INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,suffix)
  VALUES('tok','claude-desktop',?,'inference,models',0,?,'live')`).run(C.hash('nika_live_token_123456'),now);
 db.close();}
const port=18499;
const hub=spawn(process.execPath,[path.join(ROOT,'src/server.js')],
 {env:{...process.env,NIKA_DATA:data,PORT:String(port)},stdio:['ignore','pipe','pipe']});
let log='';hub.stdout.on('data',d=>log+=d);hub.stderr.on('data',d=>log+=d);
try{
 for(let i=0;i<60;i++){try{const r=await fetch(`http://127.0.0.1:${port}/healthz`);if(r.ok)break;}catch{}
  await new Promise(r=>setTimeout(r,250));}
 await t('empty DB Hub Auto tool request explicit, not silent',async()=>{
  const r=await fetch(`http://127.0.0.1:${port}/v1/chat/completions`,{method:'POST',
   headers:{Authorization:'Bearer nika_live_token_123456','Content-Type':'application/json'},
   body:JSON.stringify({model:'claude-hub-auto',max_tokens:512,
    messages:[{role:'user',content:'use tool'}],
    tools:[{type:'function',function:{name:'nika_probe',parameters:{type:'object',properties:{}}}}]})});
  const j=await r.json().catch(()=>({}));
  assert.ok(r.status>=400,JSON.stringify(j));
  assert.match(JSON.stringify(j),/no_eligible|No eligible|tool test|No model/i);});
}finally{hub.kill('SIGTERM');}
await t('tool test fitted to Groq limit, cannot serve typical Claude coding',async()=>{
 const plan=FIT.toolTestPlan({provider_id:'groq',upstream_id:'openai/gpt-oss-120b'});
 assert.equal(plan.total,8000);assert.equal(plan.can_serve_claude_coding,false);
 assert.match(plan.note,/cannot serve typical Claude/);});
await t('capacity labels verified vs assumed vs unverified',async()=>{
 assert.equal(FIT.fitCheck({provider_id:'groq',upstream_id:'openai/gpt-oss-120b'},{tokens_in:100,tokens_out:512}).capacity,'verified');
 const u=FIT.fitCheck({provider_id:'x',upstream_id:'y'},{tokens_in:100,tokens_out:512});
 assert.equal(u.capacity,'unverified');assert.match(u.capacity_label,/not verified/);});
await t('truncated tool call rejected, coding min output 1024',async()=>{
 assert.equal(FIT.MIN_OUTPUT,1024);
 assert.equal(FIT.validToolCall({finish_reason:'length',tool_calls:[{function:{name:'nika_probe',arguments:'{"ok":true}'}}]},[{function:{name:'nika_probe'}}]).reason,'truncated_tool_call');});
await t('empty pool exact message + test cap 10 account-wide',async()=>{
 const src=fs.readFileSync(path.join(ROOT,'src/server.js'),'utf8');
 assert.match(src,/No model has passed the coding tool test yet, so Auto will not guess/);
 assert.match(src,/Test free models for coding \(you start it; preview shows request count first\), or pick a manual model/);
 assert.match(src,/out\.length>=10/);assert.match(src,/rpd\*0\.2/);});
console.log(pass+' PASS bootstrap-limits');
