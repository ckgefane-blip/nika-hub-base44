import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url); const ROOT=path.join(path.dirname(new URL(import.meta.url).pathname),'..');
const HUB2=require(path.join(ROOT,'src/hub2.js')); const H=require(path.join(ROOT,'src/hero.js'));
const {openDb}=require(path.join(ROOT,'src/db.js')); const B44=require(path.join(ROOT,'src/base44.js'));
let pass=0,fail=0; const test=(n,f)=>{try{f();pass++;console.log('PASS '+n)}catch(e){fail++;console.log('FAIL '+n+' :: '+e.message)}};
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nika52-')); const db=openDb(path.join(tmp,'t.db'));
HUB2.ensureSchema(db);
const now=new Date().toISOString();
db.prepare("INSERT INTO providers VALUES('cloudflare','Cloudflare Workers AI','https://api.cloudflare.com/client/v4/accounts/x/ai/v1','openai-compat',1,1,?)").run(now);
db.prepare("INSERT INTO providers VALUES('groq','Groq','https://api.groq.com/openai/v1','openai-compat',1,1,?)").run(now);
// simulate rc49 auto-carried approval
db.prepare("INSERT INTO hub_provider_terms VALUES('groq','approved',1,?,'owner','Carried from existing terms_reviewed flag',?)").run(now,now);
HUB2.seedTerms(db);
test('auto-carried approval invalidated, internal blocked',()=>{
 const t=HUB2.termsOf(db,'groq'); assert.equal(t.approved_internal,0); assert.match(t.notes,/not an owner approval/);
 assert.equal(db.prepare("SELECT terms_reviewed FROM providers WHERE id='groq'").get().terms_reviewed,0);});
test('explicit owner approval records who/when, withdraw clears',()=>{
 HUB2.approveTerms(db,'groq',true,'owner'); let t=HUB2.termsOf(db,'groq');
 assert.equal(t.approved_internal,1); assert.ok(t.approved_at); assert.equal(t.approved_by,'owner');
 HUB2.approveTerms(db,'groq',false,'owner'); t=HUB2.termsOf(db,'groq');
 assert.equal(t.approved_internal,0); assert.equal(t.approved_by,null); assert.match(t.notes,/withdrawn/);});
test('Lyria is audio, never chat',()=>{
 assert.equal(H.inferModality('lyria-3-pro-preview'),'audio');
 assert.ok(!H.modalitiesOf({id:'g/lyria-3',upstream_id:'lyria-3',modality:'chat',capabilities:'{}'}).includes('chat'));
 assert.equal(H.chatIncompatible({upstream_id:'lyria-3',capabilities:'{}'}),true);});
// seed keys/requests/models for liveData
db.prepare("INSERT INTO provider_keys(id,provider_id,label,secret_enc,enabled,created_at) VALUES('k1','cloudflare','main','x',1,?)").run(now);
db.prepare("INSERT INTO provider_keys(id,provider_id,label,secret_enc,enabled,created_at,last_test_at,last_test_ok,verified_at) VALUES('k2','groq','main','x',1,?,?,1,?)").run(now,now,now);
for(let i=0;i<4;i++)db.prepare("INSERT INTO requests(id,status,provider,upstream_model,latency_ms,cost_usd,created_at) VALUES(?,?,?,?,?,?,?)")
 .run('r'+i,i<3?'ok':'error','groq','m',i<3?100*(i+1):null,0,now);
const L=B44.liveData(db,8317,k=>({paid_ceiling_usd:'0'})[k]);
test('Cloudflare 0 models never checked = Not verified, Never checked',()=>{
 const cf=L.providers.find(p=>p.id==='cloudflare'); assert.equal(cf.status,'not_verified'); assert.equal(cf.checked,'Never checked');});
test('one counts source: configured/healthy/limited agree',()=>{
 assert.equal(L.providerCounts.configured,2); assert.equal(L.providerCounts.connected,1);
 assert.equal(L.providerCounts.notVerified,1); assert.match(L.healthSub,/1 of 2 connected/);});
test('KPI same window reconciles: 4 requests, 75%, p50 measured',()=>{
 const o=L.overviewStats.today; assert.equal(o.requests,4); assert.equal(o.successRate,75); assert.equal(o.p50,200);});
test('health reasons name cause, no connect/add advice',()=>{
 assert.ok(L.healthReasons.length); assert.ok(!/Connect a provider and Add/.test(JSON.stringify(L.healthReasons)));});
test('provider card original: no Data terms row, cap block, logo img',()=>{
 const pages=fs.readFileSync(path.join(ROOT,'public/base44/app-pages.js'),'utf8');
 const card=pages.slice(pages.indexOf('function providerCard'),pages.indexOf('function pageProviders'));
 assert.ok(!/Data terms/.test(card)); assert.ok(card.includes('class="cap"')); assert.ok(card.includes('Capacity not measured')||card.includes('capacityNote'));
 const app=fs.readFileSync(path.join(ROOT,'public/base44/app.js'),'utf8');
 assert.ok(app.includes('/provider-logos/')); assert.ok(app.includes('Approve for internal'));});
console.log(`\n${pass} PASS, ${fail} FAIL`); process.exit(fail?1:0);
