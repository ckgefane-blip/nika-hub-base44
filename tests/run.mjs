import './console-auth.mjs';
import http from 'http';import fs from 'fs';import os from 'os';import path from 'path';import {fileURLToPath} from 'url';import {spawn} from 'child_process';
let pass=0,fail=0;const ok=(n,c)=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n)};
const mock=http.createServer((req,res)=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>{
 let b={};try{b=JSON.parse(d||'{}')}catch{}
 if(req.url.endsWith('/models')){res.end(JSON.stringify({data:[{id:'mock-1'}]}));return}
 if(req.url.endsWith('/embeddings')){res.end(JSON.stringify({object:'list',data:[{object:'embedding',index:0,embedding:[0.1,0.2,0.3]}]}));return}
 if(b.model==='bad-1'){res.statusCode=500;res.end(JSON.stringify({error:{message:'boom'}}));return}
 const reply=()=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:'OK from '+b.model}}],usage:{prompt_tokens:3,completion_tokens:3,total_tokens:6}}))};
 if(b.model==='slow-1')setTimeout(reply,700);else if(b.model==='glacial-1')setTimeout(reply,2500);else reply();});});
await new Promise(r=>mock.listen(0,'127.0.0.1',r));const mp=mock.address().port;
const testData=path.join(os.tmpdir(),'nika-test');
fs.rmSync(testData,{recursive:true,force:true});
const env={...process.env,PORT:'18317',NIKA_DATA:testData};
const srv=spawn(process.execPath,['src/server.js'],{cwd:path.join(path.dirname(fileURLToPath(import.meta.url)),'..'),env,stdio:'pipe'});
const B='http://127.0.0.1:18317';
let serverReady=false;
for(let i=0;i<120;i++){
 try{const ready=await fetch(B+'/healthz');if(ready.ok){serverReady=true;break;}}catch{}
 await new Promise(r=>setTimeout(r,250));
}
if(!serverReady){srv.kill('SIGKILL');throw new Error('Hub did not become ready within 30 seconds; see server startup logs.');}
const token=fs.readFileSync(path.join(testData,'jael-ai-token.txt'),'utf8');
const j=async(p,o={})=>{const r=await fetch(B+p,o);return{r,j:await r.json().catch(()=>({}))}};
const H={Authorization:'Bearer '+token,'Content-Type':'application/json'};
ok('healthz',(await j('/healthz')).j.status==='ok');
ok('capabilities per-client classification',(await j('/nika/v1/capabilities')).j.classification.per_client===true);
ok('unauthorized 401',(await j('/v1/models')).r.status===401);
let m=await j('/v1/models',{headers:H});ok('models virtual+empty msg',Array.isArray(m.j.data)&&!!m.j.empty_message);
await j('/api/providers',{method:'POST',headers:H,body:JSON.stringify({id:'mock',name:'Mock',base_url:`http://127.0.0.1:${mp}/v1`,api_key:'test'})});
// rc61+ lifecycle law: a stored credential is not a connection until the Hub has
// verified it, so the harness verifies the key exactly as the owner's Connect does.
await j('/api/providers/mock/connect',{method:'POST',headers:H,body:'{}'});
let disc=await j('/api/discover',{method:'POST',headers:H,body:JSON.stringify({provider_id:'mock'})});
ok('discover proposals',disc.j.proposals_added===1);
let props=await j('/api/proposals');ok('proposal inbox',props.j.proposals.length===1);
await j('/api/proposals/'+props.j.proposals[0].id+'/add',{method:'POST'});
m=await j('/v1/models',{headers:H});ok('add model dropdown',m.j.data.some(x=>x.id==='mock/mock-1'));
// local model for confidential
await j('/api/providers',{method:'POST',headers:H,body:JSON.stringify({id:'localmock',name:'Local',base_url:`http://127.0.0.1:${mp}/v1`})});
await j('/api/models',{method:'POST',headers:H,body:JSON.stringify({id:'local/mock',provider_id:'localmock',upstream_id:'mock-1',capacity_class:'local',quota_tokens:1000000})});
// rc.77: a keyless local runtime routes only after the owner's explicit Connect.
await j('/api/providers/localmock/connect',{method:'POST',headers:H,body:'{}'});
let chat=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'auto:free-first',messages:[{role:'user',content:'hi'}],nika:{classification:'public'}})});
ok('chat attribution',chat.j.nika?.provider==='mock'&&chat.j.choices[0].message.content.includes('OK'));
ok('attribution header',chat.r.headers.get('x-routed-via')==='mock');
let conf=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'auto:free-first',messages:[{role:'user',content:'secret plan'}],nika:{classification:'confidential'}})});
ok('confidential local only',conf.j.nika?.provider==='localmock');
let paid=await j('/api/models',{method:'POST',headers:H,body:JSON.stringify({id:'paid/x',provider_id:'mock',capacity_class:'paid'})});
let pc=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'paid/x',messages:[{role:'user',content:'hi'}],nika:{classification:'public'}})});
ok('$0 ceiling: exact paid never drawn/substituted',pc.r.status!==200&&pc.j.nika?.capacity_class!=='paid');
let stream=await fetch(B+'/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'mock/mock-1',stream:true,messages:[{role:'user',content:'hi2'}],nika:{classification:'public'}})});
const st=await stream.text();ok('SSE attribution events',st.includes('nika.attribution')&&st.includes('[DONE]'));
let ov=await j('/api/overview');ok('ledger L1-L8',ov.j.ledger.lines.length===8);
let clients=await j('/api/clients');ok('studio client #1',clients.j.clients[0].id==='jael-ai');
let bk=await j('/api/backup',{method:'POST',headers:H,body:JSON.stringify({passphrase:'test-pass'})});ok('encrypted backup',bk.j.bytes>0);

// ---- Wave 2 ----
let cat=await j('/api/catalog');ok('catalog 93 presets',cat.j.presets.length===93);
ok('catalog capacity classes',cat.j.presets.every(x=>x.capacity_class));
ok('setup-needed reasons honest',cat.j.presets.filter(x=>!x.verified).every(x=>x.setup_reason.includes('Setup needed')));
ok('official urls present',cat.j.presets.filter(x=>x.id!=='custom').every(x=>x.docs_url.startsWith('http')));
let wst=await j('/api/watchers');ok('watchers status toggles',wst.j.watchers.catalog.enabled&&wst.j.watchers.provider_models.interval_min===60);
let wr=await j('/api/watchers/run',{method:'POST',headers:H,body:JSON.stringify({only:'catalog'})});
ok('catalog watcher checks 93',wr.j.catalog.checked===93);
await j('/api/providers',{method:'POST',headers:H,body:JSON.stringify({id:'mock2',name:'Mock2',base_url:`http://127.0.0.1:${mp}/v1`})});
// rc.77: adding a provider leaves it disabled; the model watcher looks at
// enabled providers, so the owner's explicit Connect is what turns it on here.
await j('/api/providers/mock2/connect',{method:'POST',headers:H,body:'{}'});
wr=await j('/api/watchers/run',{method:'POST',headers:H,body:JSON.stringify({only:'models'})});
ok('models watcher proposes new',wr.j.models.proposals_added>=1);
let wr2=await j('/api/watchers/run',{method:'POST',headers:H,body:JSON.stringify({only:'models'})});
ok('watcher dedupe',wr2.j.models.proposals_added===0);
await j('/api/providers/mock2/disconnect',{method:'POST',headers:H,body:'{}'});
let props2=await j('/api/proposals');ok('proposal evidence+score',props2.j.proposals.every(x=>x.evidence_url&&x.score>0));
await j('/api/proposals/'+props2.j.proposals[0].id+'/remind',{method:'POST'});
ok('proposal remind later',!(await j('/api/proposals')).j.proposals.some(x=>x.id===props2.j.proposals[0].id));
await j('/api/watchers/settings',{method:'POST',headers:H,body:JSON.stringify({official_pages:false})});
ok('watcher toggle off',(await j('/api/watchers')).j.watchers.official_pages.enabled===false);
// chaos failover: bad first, good second via auto ranking (bad higher quality)
await j('/api/providers',{method:'POST',headers:H,body:JSON.stringify({id:'badprov',name:'Bad',base_url:`http://127.0.0.1:${mp}/v1`})});
await j('/api/models',{method:'POST',headers:H,body:JSON.stringify({id:'badprov/bad-1',provider_id:'badprov',upstream_id:'bad-1',capacity_class:'free'})});
let chaos=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'auto:free-first',messages:[{role:'user',content:'chaos '+Date.now()}],nika:{classification:'public'}})});
ok('chaos failover succeeds',chaos.r.status===200&&!!chaos.j.nika?.provider);
let routing=await j('/api/routing');ok('bandit persisted',Object.keys(routing.j.bandit).length>=2);
ok('routing candidates scored',routing.j.candidates.length>=3);
// quota exhaustion
await j('/api/models',{method:'POST',headers:H,body:JSON.stringify({id:'mock/quota-1',provider_id:'mock',upstream_id:'mock-1',capacity_class:'free',quota_tokens:1})});
await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'mock/quota-1',messages:[{role:'user',content:'q1 '+Date.now()}],nika:{classification:'public'}})});
let q2=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'mock/quota-1',messages:[{role:'user',content:'q2 '+Date.now()}],nika:{classification:'public'}})});
ok('quota exhausted exact model not drawn/substituted',q2.j.nika?.hub_model!=='mock/quota-1');
// expiry: past-expiry pool filtered; soon-expiry alert
await j('/api/models',{method:'POST',headers:H,body:JSON.stringify({id:'mock/expired-1',provider_id:'mock',upstream_id:'mock-1',capacity_class:'limited_time_paid',quota_tokens:9999,expires_at:new Date(Date.now()-864e5).toISOString()})});
let ex=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'mock/expired-1',messages:[{role:'user',content:'x'}],nika:{classification:'public'}})});
ok('expired exact capacity not drawn/substituted',ex.j.nika?.hub_model!=='mock/expired-1');
await j('/api/models',{method:'POST',headers:H,body:JSON.stringify({id:'mock/soon-1',provider_id:'mock',upstream_id:'mock-1',capacity_class:'limited_time_paid',quota_tokens:9999,expires_at:new Date(Date.now()+864e5).toISOString()})});
let al=await j('/api/alerts/check',{method:'POST'});ok('expiry alert created',al.j.alerts.some(a=>a.kind==='expiry'));
// classification adversarial
let adv=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'auto:free-first',messages:[{role:'user',content:'my api_key = sk-secretvalue123456'}],nika:{classification:'public'}})});
ok('secret in body forces local',adv.j.nika?.provider==='localmock');
let adv2=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'mock/mock-1',messages:[{role:'user',content:'hi'}],nika:{classification:'restricted'}})});
ok('restricted exact external fail-closed, no substitute',adv2.r.status!==200&&adv2.j.nika?.provider!=='mock');
let uv=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'auto:nope',messages:[{role:'user',content:'hi'}],nika:{classification:'public'}})});
ok('unknown virtual rejected',uv.r.status===400);
// surfaces
let resp=await j('/v1/responses',{method:'POST',headers:H,body:JSON.stringify({model:'mock/mock-1',input:'hi resp',nika:{classification:'public'}})});
ok('responses surface shape',resp.j.object==='response'&&resp.j.output[0].content[0].text.includes('OK'));
let msg=await j('/v1/messages',{method:'POST',headers:H,body:JSON.stringify({model:'mock/mock-1',messages:[{role:'user',content:'hi msg'}],nika:{classification:'public'}})});
ok('messages surface shape',msg.j.type==='message'&&msg.j.content[0].type==='text');
await j('/api/models',{method:'POST',headers:H,body:JSON.stringify({id:'mock/emb-1',provider_id:'mock',upstream_id:'emb-1',capacity_class:'free',capabilities:{embedding:true}})});
let emb=await j('/v1/embeddings',{method:'POST',headers:H,body:JSON.stringify({model:'mock/emb-1',input:'hello',nika:{classification:'public'}})});
ok('embeddings upstream',emb.j.data[0].embedding.length===3&&emb.j.nika.provider==='mock');
let emb2=await j('/v1/embeddings',{method:'POST',headers:H,body:JSON.stringify({model:'auto:free-first',input:'secret',nika:{classification:'confidential'}})});
ok('embeddings confidential fail-closed, no fake local-hash',emb2.r.status===403&&emb2.j.error?.code==='classification_blocked'&&!emb2.j.data);
// fusion
let fus=await j('/nika/v1/fusion',{method:'POST',headers:H,body:JSON.stringify({messages:[{role:'user',content:'fuse'}],nika:{classification:'public'}})});
ok('fusion multi-model attribution',fus.j.nika?.fusion&&fus.j.nika.answers.length>=2);
// compression
let comp=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'mock/mock-1',messages:[{role:'user',content:'hello     world    '+Date.now()}],nika:{classification:'public',compress:true}})});
ok('compression counted',comp.j.nika.compressed_tokens>0);
// hedging: slow ranked first? direct hedge with auto over slow+fast: add slow model high quality via DB-less route (quality default) - use hedge_ms and assert success+latency
await j('/api/models',{method:'POST',headers:H,body:JSON.stringify({id:'mock/slow-1',provider_id:'mock',upstream_id:'slow-1',capacity_class:'free'})});
let tH=Date.now();let hedge=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'auto:free-first',messages:[{role:'user',content:'hedge '+Date.now()}],nika:{classification:'public',hedge_ms:80}})});
ok('hedging returns success',hedge.r.status===200&&Date.now()-tH<2500);
// cancellation propagation
await j('/api/models',{method:'POST',headers:H,body:JSON.stringify({id:'mock/glacial-1',provider_id:'mock',upstream_id:'glacial-1',capacity_class:'free'})});
const ac=new AbortController();const cp=fetch(B+'/v1/chat/completions',{method:'POST',headers:H,signal:ac.signal,body:JSON.stringify({model:'mock/glacial-1',messages:[{role:'user',content:'cancel me'}],nika:{classification:'public'}})}).catch(()=>null);
setTimeout(()=>ac.abort(),150);await cp;await new Promise(r=>setTimeout(r,400));
let traffic=await j('/api/traffic');ok('cancellation recorded',traffic.j.requests.some(x=>x.status==='cancelled'));
// degraded mode
await j('/api/settings',{method:'POST',headers:H,body:JSON.stringify({degraded_mode:1})});
let deg=await j('/v1/chat/completions',{method:'POST',headers:H,body:JSON.stringify({model:'mock/mock-1',messages:[{role:'user',content:'deg '+Date.now()}],nika:{classification:'public'}})});
ok('degraded header truthful',deg.r.headers.get('x-nika-degraded')==='true');
await j('/api/settings',{method:'POST',headers:H,body:JSON.stringify({degraded_mode:0})});
// clients repair + quality + access/settings/agents
let rep=await j('/api/clients/jael-ai/repair',{method:'POST',headers:H,body:JSON.stringify({dry_run:true})});
ok('client repair dry-run',rep.j.dry_run&&rep.j.health.client==='jael-ai');
let suite=await j('/api/quality/suites',{method:'POST',headers:H,body:JSON.stringify({name:'smoke',prompts:['Say OK']})});
let qrun=await j('/api/quality/suites/'+suite.j.id+'/run',{method:'POST'});
ok('quality lab measured run',qrun.j.runs.length>=1&&qrun.j.runs.some(r=>r.score===100));
ok('access budgets endpoint',(await j('/api/access')).j.paid_ceiling_usd===0);
ok('agents endpoints mcp live',(await j('/api/agents')).j.endpoints.mcp.includes('/mcp'));
ok('settings endpoint',(await j('/api/settings')).j.settings.default_classification==='internal');
ok('capabilities fusion+watchers',(await j('/nika/v1/capabilities')).j.features.fusion===true);
let ov2=await j('/api/overview');ok('overview preset counts',ov2.j.presets===93&&ov2.j.presets_verified>=18);

// load smoke
let t0=Date.now(),errs=0;await Promise.all(Array.from({length:50},async()=>{const r=await fetch(B+'/healthz');if(!r.ok)errs++}));
console.log(`load smoke 50 req ${Date.now()-t0}ms errors=${errs}`);ok('load smoke',errs===0);
srv.kill();mock.close();console.log(`\n${pass} passed, ${fail} failed`);process.exit(fail?1:0);
