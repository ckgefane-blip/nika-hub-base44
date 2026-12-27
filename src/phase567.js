'use strict';
// Phase 5 modalities + Phase 6 keys depth + Phase 7 analytics/logs.
// Pure DB/crypto helpers; server.js owns HTTP, vault keys and upstream calls.
const crypto=require('crypto');
const C=require('./core');
const H=require('./hero');
const LIFE=require('./lifecycle');
const {getKeyUrl,searchTerms}=require('./catalog');

const MODALITY_DEFS={
 image:{label:'Image',path:'/images/generations',unit:'images',
  hint:'Generate images with an approved image model.'},
 video:{label:'Video',path:'/videos/generations',unit:'videos',
  hint:'Generate video with an approved video model. Some providers return a job to poll.'},
 audio:{label:'Audio',path:'/audio/speech',unit:'characters',
  hint:'Text to speech, or transcribe an audio file, with an approved audio model.'},
 embeddings:{label:'Embeddings',path:'/embeddings',unit:'tokens',
  hint:'Embed text and compare similarity with an approved embedding model.'},
 decision:{label:'Decision',path:'/rerank',unit:'documents',
  hint:'Classify or rerank with an approved decision model.'},
 search:{label:'Search',path:'/search',unit:'results',
  hint:'Search the web through an approved search model.'},
 fusion:{label:'Fusion',path:null,unit:'answers',
  hint:'Ask several chat models at once and compare or synthesise.'}};
const MODALITY_IDS=Object.keys(MODALITY_DEFS);

const parseJson=(s,f)=>{try{const v=JSON.parse(s);return v??f}catch{return f}};
const setting=(db,k)=>db.prepare('SELECT v FROM settings WHERE k=?').get(k)?.v;
function cleanScope(v){
 if(v===undefined||v===null||v==='')return [];
 const arr=Array.isArray(v)?v:String(v).split(/[,\n]/);
 return [...new Set(arr.map(x=>String(x).trim()).filter(Boolean))].slice(0,200);}
function keyScope(key){return cleanScope(parseJson(key?.model_scope,[]));}
function keyAllowsModel(key,model){
 const scope=keyScope(key);if(!scope.length)return true;
 return scope.includes(model.id)||scope.includes(model.upstream_id)
  ||scope.includes(model.provider_id+'/'+model.upstream_id);}

// ---- Keys overview / quota outlook ---------------------------------------
function keysOverview(db,opts={}){
 const nowMs=opts.nowMs||Date.now();
 const presets=db.prepare('SELECT * FROM catalog_presets ORDER BY verified DESC,name').all();
 const presetIds=new Set(presets.map(p=>p.id));
 const providers=db.prepare('SELECT * FROM providers ORDER BY name').all();
 const provById=new Map(providers.map(p=>[p.id,p]));
 const keys=db.prepare('SELECT * FROM provider_keys ORDER BY created_at').all();
 const models=db.prepare('SELECT * FROM models ORDER BY display_name').all();
 const pools=db.prepare('SELECT * FROM capacity_pools').all();
 const usage=(days)=>new Map(db.prepare(
  "SELECT provider,COALESCE(SUM(tokens),0)t,COUNT(*)n FROM usage_ledger WHERE at>=? GROUP BY provider")
  .all(new Date(nowMs-days*864e5).toISOString()).map(r=>[r.provider,r]));
 const u7=usage(7),u30=usage(30);
 const rows=[];
 const build=(base)=>{
  const prov=provById.get(base.id)||null;
  const pkeys=keys.filter(k=>k.provider_id===base.id);
  const pmodels=models.filter(m=>m.provider_id===base.id);
  const ppools=pools.filter(p=>p.provider_id===base.id);
  const knownPools=ppools.filter(p=>p.quota_tokens!==null&&p.quota_tokens!==undefined);
  const quotaRemaining=knownPools.length
   ?knownPools.reduce((a,p)=>a+(+p.quota_tokens||0),0):null;
  const balanceVals=pkeys.map(k=>k.balance).filter(v=>v!==null&&v!==undefined);
  const poolBalances=ppools.map(p=>p.balance).filter(v=>v!==null&&v!==undefined);
  const balance=balanceVals.length?balanceVals.reduce((a,v)=>a+(+v||0),0)
   :(poolBalances.length?poolBalances.reduce((a,v)=>a+(+v||0),0):null);
  const used7=u7.get(base.id)?.t||0,used30=u30.get(base.id)?.t||0;
  const dailyBurn=used30>0?used30/30:(used7>0?used7/7:0);
  const forecastDays=(quotaRemaining!==null&&dailyBurn>0)
   ?Math.round(quotaRemaining/dailyBurn*10)/10:null;
  const expiries=[...pkeys.map(k=>k.expires_at),...ppools.map(p=>p.expires_at)]
   .filter(Boolean).sort();
  const resets=ppools.map(p=>p.reset_at).filter(Boolean).sort();
  const nextExpiry=expiries.find(x=>Date.parse(x)>=nowMs)||expiries[0]||null;
  const expiryDays=nextExpiry?Math.round((Date.parse(nextExpiry)-nowMs)/864e5*10)/10:null;
  /* Connection is the lifecycle's Connected state — enabled plus a verified
     credential — never "enabled with any stored key". */
  const life=(()=>{try{return LIFE.stateOf(db,base.id,prov)}catch{return null}})();
  const connected=!!life&&life.state==='connected';
  const status=connected?'connected':(pkeys.length?'needs_test'
   :(base.verified===0?'setup_needed':'not_connected'));
  return {...base,connected,status,
   provider_enabled:prov?!!prov.enabled:false,
   base_url:(prov&&prov.base_url)||base.base_url||null,
   keys:pkeys.map(k=>({id:k.id,provider_id:k.provider_id,label:k.label,
    group_label:k.group_label||null,capacity_class:k.capacity_class,
    balance:k.balance,expires_at:k.expires_at,enabled:!!k.enabled,
    created_at:k.created_at,model_scope:keyScope(k),
    last_test_at:k.last_test_at||null,
    last_test_ok:k.last_test_ok===null||k.last_test_ok===undefined?null:!!k.last_test_ok,
    last_error:k.last_error||null,last_used_at:k.last_used_at||null,
    key:'•••••••• (vault-encrypted, never shown)'})),
   key_count:pkeys.length,enabled_keys:pkeys.filter(k=>k.enabled).length,
   models_approved:pmodels.filter(m=>m.approved).length,models_total:pmodels.length,
   models:pmodels.map(m=>({id:m.id,display_name:m.display_name,
    upstream_id:m.upstream_id,capacity_class:m.capacity_class,
    modality:H.modalityOf(m),modalities:H.modalitiesOf(m),
    approved:!!m.approved,enabled:!!m.enabled})),
   outlook:{balance,quota_remaining:quotaRemaining,
    quota_known:quotaRemaining!==null,pools:ppools.length,
    used_7d:used7,used_30d:used30,
    daily_burn:dailyBurn?Math.round(dailyBurn):0,
    forecast_days:forecastDays,
    next_reset:resets.find(x=>Date.parse(x)>=nowMs)||resets[0]||null,
    next_expiry:nextExpiry,expiry_days:expiryDays,
    basis:quotaRemaining===null
     ?'Quota unknown — no owner-stated pool for this provider. Unknown is never shown as zero.'
     :(dailyBurn>0?'Forecast = known remaining ÷ measured daily burn (30-day usage).'
      :'Known remaining shown; no measured burn yet, so no forecast is invented.')}};};
 for(const pr of presets)rows.push(build({...pr,get_key_url:getKeyUrl(pr),search_terms:searchTerms(pr),
  needs_key:pr.auth!=='none',
  account_specific:!pr.base_url||pr.base_url.includes('{'),custom:false}));
 for(const prov of providers)if(!presetIds.has(prov.id))rows.push(build({
  id:prov.id,name:prov.name,base_url:prov.base_url,auth:'api_key',
  free_tier:'Custom provider',docs_url:null,verified:1,setup_reason:'',
  capacity_class:(keys.find(k=>k.provider_id===prov.id)||{}).capacity_class||'free',
  get_key_url:null,needs_key:true,account_specific:false,custom:true}));
 // Filters (server-side truth; UI mirrors them)
 const q=String(opts.q||'').trim().toLowerCase();
 let out=rows;
 if(q)out=out.filter(r=>(r.name+' '+r.id+' '+r.capacity_class+' '+r.status+' '+(r.search_terms||''))
  .toLowerCase().includes(q));
 if(opts.status&&opts.status!=='all')out=out.filter(r=>r.status===opts.status);
 if(opts.capacity_class&&opts.capacity_class!=='all')
  out=out.filter(r=>r.capacity_class===opts.capacity_class);
 if(opts.verified==='verified')out=out.filter(r=>r.verified);
 if(opts.verified==='setup')out=out.filter(r=>!r.verified);
 if(opts.has_keys==='yes')out=out.filter(r=>r.key_count>0);
 if(opts.has_keys==='no')out=out.filter(r=>r.key_count===0);
 if(opts.expiry==='soon')out=out.filter(r=>r.outlook.expiry_days!==null
  &&r.outlook.expiry_days<=30);
 const summary={
  providers:rows.length,connected:rows.filter(r=>r.connected).length,
  keys:keys.length,enabled_keys:keys.filter(k=>k.enabled).length,
  balance_known:rows.filter(r=>r.outlook.balance!==null)
   .reduce((a,r)=>a+r.outlook.balance,0),
  quota_remaining_known:rows.filter(r=>r.outlook.quota_remaining!==null)
   .reduce((a,r)=>a+r.outlook.quota_remaining,0),
  expiring_30d:rows.filter(r=>r.outlook.expiry_days!==null
   &&r.outlook.expiry_days>=0&&r.outlook.expiry_days<=30).length,
  tested_ok:keys.filter(k=>k.last_test_ok===1).length,
  tested_failed:keys.filter(k=>k.last_test_ok===0).length};
 return {providers:out,total:rows.length,summary,
  note:'Keys are vault-encrypted and never returned. Balance/quota are owner-stated or measured; unknown stays unknown.'};}

// ---- Encrypted keys export/import bundle ----------------------------------
function encryptBundle(payload,passphrase){
 if(!passphrase||String(passphrase).length<8)
  throw Object.assign(new Error('Passphrase must be at least 8 characters.'),
   {code:'passphrase_too_short',status:400});
 const salt=crypto.randomBytes(16);
 const key=crypto.scryptSync(String(passphrase),salt,32);
 const iv=crypto.randomBytes(12);
 const c=crypto.createCipheriv('aes-256-gcm',key,iv);
 const e=Buffer.concat([c.update(JSON.stringify(payload),'utf8'),c.final()]);
 return 'NIKAKEYS1.'+Buffer.concat([salt,iv,c.getAuthTag(),e])
  .toString('base64');}
function decryptBundle(blob,passphrase){
 if(!passphrase)throw Object.assign(new Error('Passphrase required.'),
  {code:'passphrase_required',status:400});
 const text=String(blob||'').trim();
 let buf;try{buf=Buffer.from(text.startsWith('NIKAKEYS1.')?text.slice(10):text,'base64')}catch{buf=Buffer.alloc(0)}
 if(buf.length<16+12+16)
  throw Object.assign(new Error('Not a NIKA keys export file.'),
   {code:'invalid_export',status:400});
 const salt=buf.subarray(0,16),iv=buf.subarray(16,28),
  tag=buf.subarray(28,44),data=buf.subarray(44);
 const key=crypto.scryptSync(String(passphrase),salt,32);
 try{const d=crypto.createDecipheriv('aes-256-gcm',key,iv);d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(data),d.final()]).toString('utf8'));}
 catch{throw Object.assign(new Error('Wrong passphrase or corrupted export.'),
  {code:'decrypt_failed',status:400});}}

// ---- Analytics -------------------------------------------------------------
function pct(sorted,p){
 if(!sorted.length)return null;
 return sorted[Math.min(sorted.length-1,Math.floor(p*sorted.length))];}
function analytics(db,opts={}){
 const groupBy=['class','provider','client','modality'].includes(opts.group)?opts.group:'class';
 const days=Math.max(1,Math.min(365,+opts.days||30));
 const since=new Date(Date.now()-days*864e5).toISOString();
 const reqs=db.prepare('SELECT * FROM requests WHERE created_at>=? ORDER BY created_at')
  .all(since);
 const usage=db.prepare('SELECT * FROM usage_ledger WHERE at>=? ORDER BY at').all(since);
 const ok=reqs.filter(r=>r.status==='ok'||r.status==='cached');
 const failed=reqs.filter(r=>['error','blocked','interrupted'].includes(r.status));
 const fallbacks=reqs.filter(r=>r.fallback);
 const lats=reqs.map(r=>r.latency_ms).filter(v=>v!==null&&v!==undefined)
  .sort((a,b)=>a-b);
 const tokens=usage.reduce((a,u)=>a+(u.tokens||0),0);
 const cost=usage.reduce((a,u)=>a+(u.cost_usd||0),0);
 // Daily series, zero-filled so gaps are honest.
 const byDay=new Map();
 for(let i=days-1;i>=0;i--){
  const d=new Date(Date.now()-i*864e5).toISOString().slice(0,10);
  byDay.set(d,{day:d,requests:0,ok:0,failed:0,fallbacks:0,tokens:0,units:0});}
 for(const r of reqs){const d=String(r.created_at).slice(0,10);
  const row=byDay.get(d);if(!row)continue;row.requests++;
  if(r.status==='ok'||r.status==='cached')row.ok++;
  if(['error','blocked','interrupted'].includes(r.status))row.failed++;
  if(r.fallback)row.fallbacks++;row.units+=r.units||0;}
 for(const u of usage){const row=byDay.get(String(u.at).slice(0,10));
  if(row)row.tokens+=u.tokens||0;}
 const group=(rows,keyFn,extra)=>{
  const m=new Map();
  for(const r of rows){const k=keyFn(r)||'unknown';
   const g=m.get(k)||{key:k,requests:0,ok:0,failed:0,fallbacks:0,
    tokens:0,units:0,lat:[]};
   g.requests++;if(r.status==='ok'||r.status==='cached')g.ok++;
   if(['error','blocked','interrupted'].includes(r.status))g.failed++;
   if(r.fallback)g.fallbacks++;g.units+=r.units||0;
   if(r.latency_ms!==null&&r.latency_ms!==undefined)g.lat.push(r.latency_ms);
   m.set(k,g);}
  if(extra)extra(m);
  return [...m.values()].map(g=>{const lat=g.lat.sort((a,b)=>a-b);
   return {key:g.key,requests:g.requests,ok:g.ok,failed:g.failed,
    fallbacks:g.fallbacks,
    success_pct:g.requests?Math.round(g.ok/g.requests*1000)/10:null,
    tokens:g.tokens,units:g.units,
    latency_avg_ms:lat.length?Math.round(lat.reduce((a,v)=>a+v,0)/lat.length):null,
    latency_p50_ms:pct(lat,.5),latency_p95_ms:pct(lat,.95)};})
   .sort((a,b)=>b.requests-a.requests||b.tokens-a.tokens);};
 const addTokens=(field)=>(m)=>{for(const u of usage){
  const k=u[field]||'unknown';const g=m.get(k);
  if(g)g.tokens+=u.tokens||0;
  else m.set(k,{key:k,requests:0,ok:0,failed:0,fallbacks:0,
   tokens:u.tokens||0,units:0,lat:[]});}};
 const errors=new Map();
 for(const r of failed){const k=String(r.error||r.status).slice(0,120);
  errors.set(k,(errors.get(k)||0)+1);}
 return {days,since,
  summary:{requests:reqs.length,ok:ok.length,failed:failed.length,
   success_pct:reqs.length?Math.round(ok.length/reqs.length*1000)/10:null,
   fallbacks:fallbacks.length,
   failover_pct:reqs.length?Math.round(fallbacks.length/reqs.length*1000)/10:null,
   tokens_delivered:tokens,cost_usd:Math.round(cost*10000)/10000,
   paid_ceiling_usd:+setting(db,'paid_ceiling_usd')||0,
   latency_avg_ms:lats.length?Math.round(lats.reduce((a,v)=>a+v,0)/lats.length):null,
   latency_p50_ms:pct(lats,.5),latency_p95_ms:pct(lats,.95),
   units:reqs.reduce((a,r)=>a+(r.units||0),0)},
  series:[...byDay.values()],
  by_provider:group(reqs,r=>r.provider,addTokens('provider')),
  by_model:group(reqs,r=>r.upstream_model||r.requested_model,addTokens('model_id')),
  by_client:group(reqs,r=>r.client_id,addTokens('client_id')),
  by_modality:group(reqs,r=>r.modality||'chat'),
  by_classification:group(reqs,r=>r.classification),
  by_status:group(reqs,r=>r.status),
  top_errors:[...errors.entries()].map(([error,n])=>({error,n}))
   .sort((a,b)=>b.n-a.n).slice(0,10),
  ledger:C.ledger(db),
  group_by:groupBy,
  stacked:(()=>{const keyOf=u=>groupBy==='provider'?(u.provider||'unknown'):groupBy==='client'?(u.client_id||'unknown'):groupBy==='modality'?((reqs.find(r=>r.id===u.request_id)||{}).modality||'chat'):({free:'free',free_tail:'free',limited_time_paid:'limited_time_paid',paid:'paid',local:'local'}[u.capacity_class]||'unknown');
   const totals=new Map();for(const u of usage)totals.set(keyOf(u),(totals.get(keyOf(u))||0)+1);
   let keys=[...totals.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6).map(e=>e[0]);
   if(groupBy==='class')keys=['free','limited_time_paid','paid','local'].filter(k=>totals.has(k));
   const daysArr=[...byDay.keys()];const idx=new Map(daysArr.map((d,i)=>[d,i]));
   const series=keys.map(k=>({key:k,requests:totals.get(k)||0,values:daysArr.map(()=>0)}));
   const byKey=new Map(series.map(x=>[x.key,x]));
   for(const u of usage){const row=byKey.get(keyOf(u));const i=idx.get(String(u.at).slice(0,10));if(row&&i!==undefined)row.values[i]++;}
   return {days:daysArr,series,total:usage.length};})(),
  heatmap:(()=>{const grid=Array.from({length:7},()=>Array(24).fill(0));
   for(const r of reqs){const d=new Date(r.created_at);if(isNaN(d))continue;
    grid[(d.getUTCDay()+6)%7][d.getUTCHours()]++;}
   return {grid,max:Math.max(0,...grid.flat())};})(),
  burndown:(()=>{const pools=db.prepare("SELECT * FROM capacity_pools WHERE capacity_class='limited_time_paid'").all();
   const face=pools.reduce((a,p)=>a+(p.quota_tokens||0),0);
   const balance=pools.reduce((a,p)=>a+(p.balance||0),0);
   const expiry=pools.map(p=>p.expires_at).filter(Boolean).sort()[0]||null;
   const usedByDay=new Map();let used=0;
   for(const u of usage)if(u.capacity_class==='limited_time_paid'){used+=u.tokens||0;
    const d=String(u.at).slice(0,10);usedByDay.set(d,(usedByDay.get(d)||0)+(u.tokens||0));}
   let cum=0;const points=[...byDay.keys()].map(d=>{cum+=usedByDay.get(d)||0;
    return {day:d,remaining:face?Math.max(0,face-cum):null,used:cum};});
   const perDay=days?used/days:0;
   const daysLeft=expiry?Math.max(0,(Date.parse(expiry)-Date.now())/864e5):null;
   const projected=face&&daysLeft!==null?Math.max(0,face-used-perDay*daysLeft):null;
   return {face_tokens:face,balance_usd:balance,expiry,used_tokens:used,points,
    value_at_risk_tokens:projected,pools:pools.length};})(),
  cost_breakdown:(()=>{const bucket=c=>c==='quality-lab'?'Evaluation (internal)'
    :['nika-playground','playground','model-studio','probe','health-probe'].includes(c)?'Probes / retries':'Production';
   const m=new Map();for(const u of usage){const k=bucket(u.client_id);
    const g=m.get(k)||{purpose:k,requests:0,tokens:0,cost_usd:0};
    g.requests++;g.tokens+=u.tokens||0;g.cost_usd+=u.cost_usd||0;m.set(k,g);}
   const extra=db.prepare(`SELECT COUNT(*)c FROM request_attempts a JOIN requests r ON r.id=a.request_id
    WHERE r.created_at>=?`).get(since).c;
   const rows=['Production','Evaluation (internal)','Probes / retries'].map(k=>
    m.get(k)||{purpose:k,requests:0,tokens:0,cost_usd:0});
   rows.push({purpose:'Hedging overhead',requests:Math.max(0,extra-reqs.length),
    tokens:null,cost_usd:0});
   return rows.map(r=>({...r,cost_usd:Math.round(r.cost_usd*10000)/10000,
    share_pct:cost?Math.round(r.cost_usd/cost*1000)/10:null}));})(),
  ledger_detail:(()=>{const pools=db.prepare('SELECT * FROM capacity_pools').all();
   const led=C.ledger(db);const amt=l=>(led.lines.find(x=>x.line===l)||{}).amount||0;
   const deliv=c=>usage.filter(u=>u.capacity_class===c).reduce((a,u)=>a+(u.tokens||0),0);
   const freeQ=pools.filter(p=>p.capacity_class==='free').reduce((a,p)=>a+(p.quota_tokens||0),0);
   const ltQ=pools.filter(p=>p.capacity_class==='limited_time_paid').reduce((a,p)=>a+(p.quota_tokens||0),0);
   const ltExp=pools.filter(p=>p.capacity_class==='limited_time_paid').map(p=>p.expires_at).filter(Boolean).sort()[0];
   const pctOf=(u,q)=>q?Math.min(100,Math.round(u/q*100)):null;
   const fmtN=n=>n>=1e9?(n/1e9).toFixed(1).replace(/\.0$/,'')+'B':n>=1e6?(n/1e6).toFixed(1).replace(/\.0$/,'')+'M':n>=1e3?(n/1e3).toFixed(1).replace(/\.0$/,'')+'K':String(n);
   const fmtD=d=>d?new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'no expiry recorded';
   return [
    {line:'L1',category:'FREE',description:'Recurring free',value:freeQ?fmtN(freeQ)+' / month documented':'Not documented yet',usage_pct:pctOf(deliv('free'),freeQ),usage_text:freeQ?null:'—',counting:'Delivered requests',source:'Provider docs'},
    {line:'L2',category:'TAIL',description:'No-cap tail',value:'Unbounded, rate-limited',usage_pct:null,usage_text:'∞',counting:'Delivered requests',source:'Provider terms'},
    {line:'L3',category:'PROMO',description:'Limited-time face value',value:ltQ?fmtN(ltQ)+' tokens, expires '+fmtD(ltExp):'No limited-time credits recorded',usage_pct:pctOf(deliv('limited_time_paid'),ltQ),usage_text:ltQ?null:'—',counting:'Delivered requests',source:'Announcement'},
    {line:'L4',category:'PAID',description:'Paid budget remaining',value:'$'+(+setting(db,'paid_ceiling_usd')||0)+', protected',usage_pct:+setting(db,'paid_ceiling_usd')?pctOf(cost,+setting(db,'paid_ceiling_usd')):0,counting:'Delivered requests',source:'Account setting'},
    {line:'L5',category:'LOCAL',description:'Local availability',value:amt('L5')?amt('L5')+' approved local model(s)':'Not measured',usage_pct:null,usage_text:'—',counting:'Delivered requests',source:'Local system'},
    {line:'L6',category:'SAVE',description:'Cache & compression avoided',value:fmtN(amt('L6'))+' tokens, separate line',usage_pct:null,usage_text:'—',counting:'Avoided requests',source:'Gateway stats'},
    {line:'L7',category:'OVER',description:'Waste & overhead',value:fmtN(amt('L7'))+' tokens expired',usage_pct:null,usage_text:'—',counting:'Tool retries, routing',source:'Gateway stats'},
    {line:'L8',category:'DELIV',description:'Lifetime delivered',value:usage.length+' requests, '+fmtN(tokens)+' tokens',usage_pct:100,counting:'Delivered requests',source:'Gateway stats'}];})(),
  basis:'Measured Hub records only: requests + usage_ledger in the selected window. Empty means no recorded activity, never invented.'};}

// ---- Logs inspector ---------------------------------------------------------
function logs(db,f={}){
 const where=[],args=[];
 const add=(cond,v)=>{where.push(cond);args.push(v);};
 if(f.q){const like='%'+String(f.q).toLowerCase()+'%';
  where.push('(LOWER(COALESCE(requested_model,\'\')) LIKE ? OR LOWER(COALESCE(upstream_model,\'\')) LIKE ? OR LOWER(COALESCE(provider,\'\')) LIKE ? OR LOWER(COALESCE(client_id,\'\')) LIKE ? OR LOWER(COALESCE(error,\'\')) LIKE ? OR LOWER(id) LIKE ?)');
  args.push(like,like,like,like,like,like);}
 if(f.status&&f.status!=='all')add('status=?',f.status);
 if(f.client)add('client_id=?',f.client);
 if(f.provider)add('provider=?',f.provider);
 if(f.model){where.push('(requested_model=? OR upstream_model=?)');
  args.push(f.model,f.model);}
 if(f.modality&&f.modality!=='all')add("COALESCE(modality,'chat')=?",f.modality);
 if(f.classification&&f.classification!=='all')add('classification=?',f.classification);
 if(f.fallback==='1')where.push('fallback=1');
 if(f.from)add('created_at>=?',f.from);
 if(f.to)add('created_at<=?',f.to);
 const cond=where.length?' WHERE '+where.join(' AND '):'';
 const total=db.prepare('SELECT COUNT(*)c FROM requests'+cond).get(...args).c;
 const limit=Math.max(1,Math.min(500,+f.limit||100));
 const offset=Math.max(0,+f.offset||0);
 const rows=db.prepare(
  `SELECT r.*,(SELECT COUNT(*) FROM request_attempts a WHERE a.request_id=r.id) attempts
   FROM requests r${cond.replace(/\b(status|client_id|provider|requested_model|upstream_model|modality|classification|fallback|created_at|error|id)\b/g,'r.$1')}
   ORDER BY r.created_at DESC LIMIT ? OFFSET ?`).all(...args,limit,offset);
 const facets={
  status:db.prepare('SELECT status,COUNT(*)n FROM requests GROUP BY status ORDER BY n DESC').all(),
  client:db.prepare('SELECT client_id,COUNT(*)n FROM requests GROUP BY client_id ORDER BY n DESC').all(),
  provider:db.prepare("SELECT provider,COUNT(*)n FROM requests WHERE provider IS NOT NULL GROUP BY provider ORDER BY n DESC").all(),
  modality:db.prepare("SELECT COALESCE(modality,'chat') modality,COUNT(*)n FROM requests GROUP BY modality ORDER BY n DESC").all()};
 return {total,limit,offset,rows,facets};}
function csvEscape(v){
 const s=v===null||v===undefined?'':String(v);
 return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
function logsCsv(rows){
 const cols=['id','created_at','client_id','requested_model','provider',
  'upstream_model','modality','classification','status','fallback',
  'tokens_in','tokens_out','units','unit_label','latency_ms','error'];
 return cols.join(',')+'\n'+rows.map(r=>cols.map(c=>csvEscape(r[c])).join(',')).join('\n')+'\n';}
function analyticsCsv(a){
 const lines=['section,key,requests,ok,failed,fallbacks,success_pct,tokens,units,latency_avg_ms,latency_p50_ms,latency_p95_ms'];
 for(const sec of ['by_provider','by_model','by_client','by_modality','by_classification','by_status'])
  for(const r of a[sec])lines.push([sec,r.key,r.requests,r.ok,r.failed,
   r.fallbacks,r.success_pct,r.tokens,r.units,r.latency_avg_ms,
   r.latency_p50_ms,r.latency_p95_ms].map(csvEscape).join(','));
 for(const r of a.cost_breakdown||[])lines.push(['cost',r.purpose,r.requests,'','','',r.share_pct,r.tokens,'','','',r.cost_usd].map(csvEscape).join(','));
 for(const r of a.ledger_detail||[])lines.push(['ledger',r.line+' '+r.category,'','','','',r.usage_pct,'','','','',r.value].map(csvEscape).join(','));
 lines.push('day,day,requests,ok,failed,fallbacks,,tokens,units,,,');
 for(const d of a.series)lines.push(['series',d.day,d.requests,d.ok,d.failed,
  d.fallbacks,'',d.tokens,d.units,'','',''].map(csvEscape).join(','));
 return lines.join('\n')+'\n';}

module.exports={MODALITY_DEFS,MODALITY_IDS,cleanScope,keyScope,keyAllowsModel,
 keysOverview,encryptBundle,decryptBundle,analytics,logs,logsCsv,analyticsCsv};
