import assert from 'node:assert';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const S1=require('../src/stage1.js');const GW=require('../src/gateway.js');
let n=0;const t=(name,fn)=>{fn();n++;console.log('PASS',name)};
// paid in free-preset provider not Free
t('paid-in-free-preset',()=>assert.equal(GW.classifyDiscovered('google','models/paid-x',{pricing:{prompt:'0.000001',completion:'0.000002'}},'free').capacity_class,'paid'));
t('no-evidence-unknown',()=>assert.equal(GW.classifyDiscovered('google','models/mystery',{},'free').capacity_class,'unknown'));
t('free-suffix',()=>assert.equal(S1.categoryOf({provider_id:'openrouter',upstream_id:'x:free'}),'free'));
t('mistral-unknown-not-paid',()=>assert.equal(S1.categoryOf({provider_id:'mistral',upstream_id:'mistral-large'}),'unknown'));
t('cerebras-limited',()=>assert.equal(S1.categoryOf({provider_id:'cerebras',upstream_id:'gpt-oss-120b'}),'limited'));
t('cloudflare-free-allowance',()=>assert.equal(S1.categoryOf({provider_id:'cloudflare',upstream_id:'@cf/meta/llama'}),'free'));
t('type-maintained',()=>{assert.equal(S1.typeOf({upstream_id:'nano-banana-pro'}),'image');
 assert.equal(S1.typeOf({upstream_id:'genie-4'}),'world');
 assert.equal(S1.typeOf({upstream_id:'antigravity-preview'}),'agent')});
// billing switch default OFF, never auto; paid blocked $0; unknown rules
const paid={provider_id:'google',upstream_id:'paid-x',price_in:1,price_out:1};
t('paid-blocked-billing-off',()=>assert.equal(S1.billingAllowed(paid,{manual:true,ceiling:10,est:1}).ok,false));
t('paid-blocked-zero-ceiling',()=>assert.equal(S1.billingAllowed(paid,{manual:true,billing:{google:{on:true}},ceiling:0,est:1}).ok,false));
t('paid-allowed-switch-on-ceiling',()=>assert.equal(S1.billingAllowed(paid,{manual:true,billing:{google:{on:true}},ceiling:10,est:1}).ok,true));
t('auto-never-paid',()=>assert.equal(S1.billingAllowed(paid,{manual:false,billing:{google:{on:true}},ceiling:10,est:1}).ok,false));
const unk={provider_id:'mistral',upstream_id:'mystery'};
t('unknown-blocked-unconfirmed',()=>assert.equal(S1.billingAllowed(unk,{manual:true,warned:true}).ok,false));
t('unknown-allowed-confirmed-no-billing',()=>assert.equal(S1.billingAllowed(unk,{manual:true,warned:true,billing:{mistral:{confirmed_no_billing:true}}}).ok,true));
// manual outside Include: server source assertion
import fs from 'node:fs';
const server=fs.readFileSync(new URL('../src/server.js',import.meta.url),'utf8');
t('include-exclude-auto-only',()=>{assert.ok(server.includes('Include/Exclude are Auto-only'));
 assert.ok(!server.includes("ov[m.id]!=='exclude'&&(!allow"));});
t('red-health-no-include-bypass',()=>assert.ok(!server.includes("healthStatus(db,m.id)==='red'&&ov[m.id]!=='include'")));
t('empty-200-failure',()=>{assert.equal(S1.isEmptyResult({content:'  ',tool_calls:[]}),true);
 assert.equal(S1.isEmptyResult({content:'hi'}),false);assert.ok(server.includes('EMPTY_RESPONSE'))});
t('monthly-spend',()=>assert.equal(S1.monthlySpend(
 [{at:'2026-11-30T00:00:00Z',cost_usd:5},{at:'2026-12-01T00:00:00Z',cost_usd:2}],
 new Date('2026-12-26T00:00:00Z')),2));
// flags clear + cooldown key (in-memory sqlite)
const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(':memory:');
db.exec(`CREATE TABLE hub_route_state(route_id TEXT PRIMARY KEY,provider_id TEXT,model_id TEXT,cooled_until INTEGER,exhausted INT,dead INT,suspect INT,context_cap INT,last_empty_at INT,blocked_until INT,updated_at TEXT);
INSERT INTO hub_route_state VALUES('m1','groq','gpt-oss',9999999999999,1,1,1,NULL,NULL,9999999999999,'x')`);
const HUB2=require('../src/hub2.js');
t('flags-clear-recheck',()=>{HUB2.clearRouteFlags(db,'groq','recheck');
 const r=db.prepare('SELECT * FROM hub_route_state').get();
 assert.equal(r.dead+r.exhausted+r.suspect,0);assert.equal(r.cooled_until,null)});
t('cooldown-key-provider-model',()=>{db.prepare("UPDATE hub_route_state SET cooled_until=?").run(Date.now()+60000);
 const st=HUB2.routerStateFromDb(db);assert.ok(st.cooledPools.has('groq:m1'))});
console.log(`stage1-safety-truth ${n} PASS`);
