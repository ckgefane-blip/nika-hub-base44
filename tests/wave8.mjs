import './console-auth.mjs';
import fs from 'fs'; import http from 'http'; import { spawn } from 'child_process';
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n);};
fs.rmSync('/tmp/nika-test8',{recursive:true,force:true});
// mock upstream provider
const mock=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');
 if(req.url.endsWith('/models'))return res.end(JSON.stringify({data:[{id:'mock-llama-1'},{id:'mock-embed'}]}));
 if(req.url.endsWith('/update.json'))return res.end(JSON.stringify({version:'9.9.9',url:'https://example.com/setup.exe',notes:'Test notes'}));
 if(req.url.endsWith('/chat/completions'))return res.end(JSON.stringify({choices:[{message:{content:'OK'}}],usage:{total_tokens:5}}));
 res.statusCode=404;res.end('{}');});
await new Promise(r=>mock.listen(18441,'127.0.0.1',r));
const cwd=new URL('..',import.meta.url).pathname;
const srv=spawn('node',['src/server.js'],{cwd,env:{...process.env,PORT:'18341',NIKA_DATA:'/tmp/nika-test8',
 NIKA_PRESET_BASE_URL_OVERRIDES:JSON.stringify({groq:'http://127.0.0.1:18441/v1'})},stdio:'pipe'});
await new Promise(r=>setTimeout(r,900));
const B='http://127.0.0.1:18341';
const j=async(p,o={})=>{const r=await fetch(B+p,o);return{r,j:await r.json().catch(()=>({}))};};
const post=(p,b,h={})=>j(p,{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify(b||{})});
const home=await (await fetch(B+'/legacy')).text();
// dynamic pills: neutral loading initial, no hardcoded Healthy/$0/0
ok('pill initial Checking',home.includes('id="p-health"')&&home.includes('Checking…'));
ok('pill ceiling initial dash',home.includes('Paid ceiling: <b>—</b>'));
ok('pill proposals initial dash',home.includes('Proposals: <b id="p-inbox">—</b>'));
ok('no hardcoded Healthy pill HTML',!/<b>Healthy<\/b><\/span>/.test(home));
ok('pills refresh interval',home.includes('setInterval(refreshState,15000)'));
ok('manual add button wiring',home.includes('openManualAdd')&&home.includes('+ Add model')&&home.includes('/api/models/manual'));
ok('dead functions removed',!home.includes('function addProvider')&&!home.includes('function filterCat'));
ok('single wizard definition',(home.match(/function drawWizard/g)||[]).length===1);
// manual add via preset (mock upstream via override)
let r=await post('/api/models/manual',{preset_id:'groq',model_id:'mock-llama-1',display_name:'Mock Llama',capacity_class:'free',api_key:'test-key-123',quota_tokens:100000});
ok('manual preset add ok',r.j.ok===true&&r.j.added===true&&r.j.model.id==='groq/mock-llama-1');
ok('manual test method models-list',r.j.test.method==='models-list');
ok('key never returned',!JSON.stringify(r.j).includes('test-key-123'));
// manual add custom endpoint local
r=await post('/api/models/manual',{provider_name:'My Local',base_url:'http://127.0.0.1:18441/v1',model_id:'mock-embed',capacity_class:'local'});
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
await post('/api/providers/groq/connect',{});
const tok=fs.readFileSync('/tmp/nika-test8/jael-ai-token.txt','utf8').trim();
r=await j('/v1/models',{headers:{Authorization:'Bearer '+tok}});
ok('dropdown free group has manual',r.j.groups.free.some(m=>m.id==='groq/mock-llama-1'));
ok('dropdown local group has manual',r.j.groups.local.some(m=>m.id==='custom-my-local/mock-embed'));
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
r=await j('/api/update/check');ok('update not_set friendly',r.j.status==='not_set'&&/Settings & System/.test(r.j.message)&&!/NIKA_UPDATE_URL|not_configured/.test(r.j.message));
r=await post('/api/update/settings',{manifest_url:'http://evil.example.com/x.json'});ok('update feed https enforced',r.r.status===400);
r=await post('/api/update/settings',{manifest_url:'http://127.0.0.1:18441/update.json'});ok('update feed saved',r.j.feed_set===true);
r=await j('/api/update/check');ok('update available semver',r.j.status==='update_available'&&r.j.latest==='9.9.9'&&r.j.download_url.includes('setup.exe'));
const home2=await (await fetch(B+'/legacy')).text();
ok('settings update field UI',home2.includes('Save update feed')&&home2.includes('updurl'));
ok('no raw update stub in UI',!home2.includes('not_configured'));
console.log(`\nwave8: ${pass} pass, ${fail} fail`);
srv.kill();mock.close();process.exit(fail?1:0);
