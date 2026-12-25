import './console-auth.mjs';
import fs from 'fs'; import http from 'http'; import { spawn } from 'child_process';
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n);};
fs.rmSync('/tmp/nika-test8',{recursive:true,force:true});
// mock upstream provider
const mock=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');
 if(req.url==='/client/v4/user/tokens/verify'){
  if(req.headers.authorization==='Bearer cf-invalid-token'){res.statusCode=401;return res.end(JSON.stringify({success:false,errors:[{code:10000,message:'Invalid API Token'}]}));}
  return res.end(JSON.stringify({success:true,result:{id:'mock-token-id',status:'active'},errors:[]}));
 }
 if(req.url.includes('/ai/models/search')&&req.headers.authorization==='Bearer cf-no-permission-key'){
  res.statusCode=403;return res.end(JSON.stringify({success:false,errors:[{code:10000,message:'Workers AI permission denied for this account'}]}));
 }
 if(req.url.includes('/ai/models/search')&&req.headers.authorization==='Bearer cf-invalid-token'){res.statusCode=401;return res.end(JSON.stringify({success:false,errors:[{code:10000,message:'Invalid API Token'}]}));}
 if(req.url.includes('/ai/models/search'))return res.end(JSON.stringify({result:[{name:'mock-cf',task:{name:'Text Generation'}}]}));
 if(req.url.endsWith('/models'))return res.end(JSON.stringify({data:[{id:'mock-llama-1'},{id:'mock-embed'}]}));
 if(req.url.endsWith('/update.json'))return res.end(JSON.stringify({version:'9.9.9',download_url:'https://example.com/setup.exe',sha256:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',size_bytes:100,notes:'Test notes'}));
 if(req.url.endsWith('/chat/completions'))return res.end(JSON.stringify({choices:[{message:{content:'OK'}}],usage:{total_tokens:5}}));
 res.statusCode=404;res.end('{}');});
await new Promise(r=>mock.listen(18441,'127.0.0.1',r));
const cwd=new URL('..',import.meta.url).pathname;
const srv=spawn('node',['src/server.js'],{cwd,env:{...process.env,PORT:'18341',NIKA_DATA:'/tmp/nika-test8',
 NIKA_PRESET_BASE_URL_OVERRIDES:JSON.stringify({groq:'http://127.0.0.1:18441/v1',cloudflare:'http://127.0.0.1:18441/ai/v1'})},stdio:'pipe'});
const B='http://127.0.0.1:18341';
let ready=false;
for(let i=0;i<120;i++){try{const health=await fetch(B+'/healthz');if(health.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}
if(!ready){srv.kill('SIGKILL');mock.close();throw new Error('Hub did not become ready within 30 seconds.');}
const j=async(p,o={})=>{const r=await fetch(B+p,o);return{r,j:await r.json().catch(()=>({}))};};
const post=(p,b,h={})=>j(p,{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify(b||{})});
const modelView=fs.readFileSync(cwd+'/public/redesign/app/10-views-core.js','utf8');
const settingsView=fs.readFileSync(cwd+'/public/redesign/app/30-views-govern.js','utf8');
const overlayView=fs.readFileSync(cwd+'/public/redesign/app/40-overlays.js','utf8');
const eventView=fs.readFileSync(cwd+'/public/redesign/app/60-events.js','utf8');
const serverSource=fs.readFileSync(cwd+'/src/server.js','utf8');
ok('manual Add Model button is in the active Models screen',modelView.includes('data-act="open-manual-model"'));
ok('manual Add Model modal exposes Cloudflare Account ID',overlayView.includes('id="manualModelAccountId"'));
ok('manual Add Model submits the separate Account ID',eventView.includes("hubPost('/api/models/manual', payload)")&&eventView.includes('payload.account_id = accountId'));
ok('Settings exposes the active update feed field',settingsView.includes('id="updateFeedUrl"')&&eventView.includes("hubPost('/api/update/settings', { manifest_url })"));
ok('default update feed is the official GitHub Releases manifest',serverSource.includes("DEFAULT_UPDATE_MANIFEST='https://github.com/ckgefane-blip/nika-hub-base44/releases/latest/download/update-manifest.json'"));
// manual add via preset (mock upstream via override)
let r=await post('/api/models/manual',{preset_id:'groq',model_id:'mock-llama-1',display_name:'Mock Llama',capacity_class:'free',api_key:'test-key-123',quota_tokens:100000});
ok('manual preset add ok',r.j.ok===true&&r.j.added===true&&r.j.model.id==='groq/mock-llama-1');
ok('manual test method models-list',r.j.test.method==='models-list');
r=await post('/api/models/manual',{preset_id:'cloudflare',model_id:'mock-cf',display_name:'Cloudflare Mock',capacity_class:'free',api_key:'cf-test-key-123',account_id:'0123456789abcdef0123456789abcdef'});
ok('Cloudflare manual add uses the dedicated Account ID',r.j.ok===true&&r.j.added===true&&r.j.test.method==='models-list'&&r.j.model.id==='cloudflare/mock-cf');
let providersResult=await j('/api/providers');
ok('manual Cloudflare model add leaves provider disconnected',providersResult.j.providers.some(p=>p.id==='cloudflare'&&Number(p.enabled)===0));
ok('key never returned',!JSON.stringify(r.j).includes('test-key-123'));
// Cloudflare must distinguish a valid token with insufficient account scope
// from an invalid/expired token and retain the upstream permission detail.
r=await post('/api/connect/cloudflare',{api_key:'cf-no-permission-key',account_id:'0123456789abcdef0123456789abcdef'});
ok('Cloudflare permission stage with diagnostic verify',r.j.ok===false&&r.j.stage==='permission');
ok('Cloudflare permission failure preserves the upstream status',r.j.stage==='permission'&&/HTTP 403/.test(r.j.error));
ok('Cloudflare permission guidance is visible to the owner',/Account Resources/.test(r.j.hint)&&/Workers AI Read or Write/.test(r.j.hint));
ok('Cloudflare rejected replacement does not connect provider',r.j.connected===false&&r.j.preserved_working_connection===false);
r=await post('/api/connect/cloudflare',{api_key:'cf-invalid-token',account_id:'0123456789abcdef0123456789abcdef'});
ok('Cloudflare invalid token fails at catalogue/chat gate (verify diagnostic only)',r.j.ok===false&&r.j.connected===false);
r=await post('/api/connect/cloudflare',{api_key:'cf-valid-token-123',account_id:'0123456789abcdef0123456789abcdef'});
ok('Cloudflare valid token and account permissions connect',r.j.ok===true&&r.j.connected===true&&r.j.models_found===1);
// manual add custom endpoint local
r=await post('/api/models/manual',{provider_name:'My Local',base_url:'http://127.0.0.1:18441/v1',model_id:'mock-llama-1',capacity_class:'local'});
ok('manual custom local add',r.j.ok===true&&r.j.model.capacity_class==='local');
// wrong model id rejected honestly, nothing added
r=await post('/api/models/manual',{preset_id:'groq',model_id:'does-not-exist',capacity_class:'free'});
ok('wrong model rejected',r.j.ok===false&&r.j.added===false&&/does not list/.test(r.j.test.detail));
// add anyway override
r=await post('/api/models/manual',{preset_id:'groq',model_id:'does-not-exist',capacity_class:'free',add_anyway:true});
ok('add anyway works',r.j.ok===true&&r.j.added===true);
// validation
r=await post('/api/models/manual',{preset_id:'groq',capacity_class:'free'});
ok('model id required',r.r.status===400);
r=await post('/api/models/manual',{model_id:'x',capacity_class:'bogus',base_url:'http://127.0.0.1:18441/v1',provider_name:'P'});
ok('capacity class validated',r.r.status===400);
// dropdown grouped includes manual models — after the owner explicitly connects
// the provider (adding a model never connects one).
r=await post('/api/providers/custom-my-local/connect',{});ok('local provider explicitly connected',r.j.ok===true);
await post('/api/providers/groq/connect',{});
const tok=fs.readFileSync('/tmp/nika-test8/jael-ai-token.txt','utf8').trim();
r=await j('/v1/models',{headers:{Authorization:'Bearer '+tok}});
ok('dropdown free group has manual',r.j.groups.free.some(m=>m.id==='groq/mock-llama-1'));
ok('dropdown local group has manual',r.j.groups.local.some(m=>m.id==='custom-my-local/mock-llama-1'));
// overview dynamic values
r=await j('/api/overview');
ok('overview proposals numeric',typeof r.j.proposals==='number');
ok('overview ceiling from settings',r.j.paid_ceiling_usd===0);
await post('/api/settings',{paid_ceiling_usd:25});
r=await j('/api/overview');ok('ceiling reflects setting change',r.j.paid_ceiling_usd===25);
await post('/api/settings',{paid_ceiling_usd:0,external_routing_paused:1});
r=await j('/api/overview');ok('paused reflects setting',r.j.external_routing_paused===true);
await post('/api/settings',{external_routing_paused:0});
// wired controls endpoints
r=await j('/api/security/scan');ok('security scan clean',r.j.clean===true);
r=await post('/api/reliability/circuits/groq/reset');ok('circuit reset',r.j.circuit==='closed');
// update check real implementation
ok('default update feed is configured without a not_set state',serverSource.includes('DEFAULT_UPDATE_MANIFEST=')&&!serverSource.includes("DEFAULT_UPDATE_MANIFEST='not_set'"));
r=await post('/api/update/settings',{manifest_url:'http://evil.example.com/x.json'});ok('update feed https enforced',r.r.status===400);
r=await post('/api/update/settings',{manifest_url:'http://127.0.0.1:18441/update.json'});ok('update feed saved',r.j.feed_set===true);
r=await j('/api/update/check');ok('update available semver',r.j.status==='update_available'&&r.j.latest==='9.9.9'&&r.j.download_url.includes('setup.exe'));
ok('settings update field UI',settingsView.includes('id="updateFeedUrl"')&&settingsView.includes('data-act="update-feed-save"'));
ok('bell update notification starts the existing popup installer flow',eventView.includes("kind === 'update_available') applyHubUpdate()")&&eventView.includes("function applyHubUpdate()")&&eventView.includes("pollUpdateProgress()"));
ok('manual Add Model command palette action',overlayView.includes("label: 'Add model manually'"));
console.log(`\nwave8: ${pass} pass, ${fail} fail`);
srv.kill();mock.close();process.exit(fail?1:0);
