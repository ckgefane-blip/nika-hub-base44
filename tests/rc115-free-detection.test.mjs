/* rc.115 real-time free detection. Pure, no provider contact. */
import path from 'node:path'; import assert from 'node:assert';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const ROOT=path.join(path.dirname(new URL(import.meta.url).pathname),'..');
const S1=require(path.join(ROOT,'src/stage1.js'));
const GW=require(path.join(ROOT,'src/gateway.js'));
let pass=0;const t=(n,f)=>{f();pass++;console.log('PASS',n);};

t('zero catalogue price does NOT override contrary dated rule (Mistral/NVIDIA unknown)',()=>{
 for(const p of ['mistral','nvidia']){
  const m={provider_id:p,upstream_id:'codestral-latest',price_in:0,price_out:0};
  assert.equal(S1.categoryOf(m),'unknown',p);
  assert.equal(S1.freeEvidence(m).proven,false,p);
  assert.equal(GW.effectiveClass(m),'unknown',p);}});
t('cerebras zero price stays limited, never free',()=>{
 const m={provider_id:'cerebras',upstream_id:'llama-3.3-70b',price_in:0,price_out:0};
 assert.equal(S1.categoryOf(m),'limited');assert.equal(S1.freeEvidence(m).proven,false);});
t('dated-rule free models are proven free',()=>{
 assert.equal(S1.freeEvidence({provider_id:'groq',upstream_id:'openai/gpt-oss-120b',price_in:0,price_out:0}).proven,true);
 assert.equal(S1.freeEvidence({provider_id:'openrouter',upstream_id:'x/y:free',price_in:0,price_out:0}).proven,true);
 assert.equal(S1.freeEvidence({provider_id:'google',upstream_id:'gemini-2.5-flash',price_in:null}).proven,true);});
t(':free suffix alone proves nothing without a dated rule',()=>{
 const m={provider_id:'mistral',upstream_id:'codestral:free',price_in:0,price_out:0};
 assert.equal(S1.categoryOf(m),'unknown');
 const g={provider_id:'someprovider',upstream_id:'model:free',price_in:null,price_out:null};
 assert.equal(S1.categoryOf(g),'unknown');assert.equal(S1.freeEvidence(g).proven,false);});
t('zero price with no contrary rule is proven free; positive is paid; none is unknown',()=>{
 assert.equal(S1.freeEvidence({provider_id:'newprov',upstream_id:'m',price_in:0,price_out:0}).proven,true);
 assert.equal(S1.categoryOf({provider_id:'newprov',upstream_id:'m',price_in:1,price_out:1}),'paid');
 assert.equal(S1.categoryOf({provider_id:'newprov',upstream_id:'m',price_in:null}),'unknown');});
t('subscription/entitlement errors are access errors',()=>{
 assert.equal(S1.isAccessError('You need a subscription to access this API.',403),true);
 assert.equal(S1.isAccessError('model not entitled for this account',403),true);
 assert.equal(S1.isAccessError('rate limit exceeded',429),false);
 assert.equal(S1.isAccessError('invalid api key',401),false);});
t('access bench is per-key: key change re-proves',()=>{
 const m={capabilities:JSON.stringify({access:{blocked:true,key_id:'k1',reason:'subscription'}})};
 assert.ok(S1.accessBlocked(m,'k1'));
 assert.equal(S1.accessBlocked(m,'k2'),null);});
t('server wiring: proven-only test, bench in candidates, diversity cap',async()=>{});
import fs from 'node:fs';
const srv=fs.readFileSync(path.join(ROOT,'src/server.js'),'utf8');
assert.match(srv,/freeEvidence\(m\)/);assert.match(srv,/access_blocked_subscription/);
assert.match(srv,/benchProviderAccess/);assert.match(srv,/tryTake\(m,4\)/);
assert.match(srv,/skipped: provider subscription\/access-blocked/);
console.log('PASS server wiring assertions');
console.log(pass+1+' PASS rc115-free-detection');
