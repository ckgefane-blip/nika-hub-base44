'use strict';
// Discovery watchers: catalog diff, provider /models diff, official-page hash diff.
// Proposals carry evidence + reliability score, deduped by model_id+evidence hash.
const crypto=require('crypto');
const {PRESETS}=require('./catalog');const GW=require('./gateway');const H=require('./hero');const PIN=require('./pinned');const CF=require('./cloudflare');
const pinnedImpl=(url,opts={})=>PIN.pinnedFetch(url,{method:'GET',...opts},/127\.0\.0\.1|localhost/.test(String(url)));
const hash=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
const now=()=>new Date().toISOString();
const id=()=>crypto.randomUUID();
function reliabilityScore({source='provider_models',verifiedPreset=false,hasQuota=false,hasExpiry=false,termsKnown=false}={}){
 let s={provider_models:55,catalog:45,official_page:40}[source]||30;
 if(verifiedPreset)s+=20; if(hasQuota)s+=10; if(hasExpiry)s+=5; if(termsKnown)s+=10;
 return Math.min(100,s);}
function setting(db,k){return db.prepare('SELECT v FROM settings WHERE k=?').get(k)?.v;}
function setSetting(db,k,v){db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(k,String(v));}
function propose(db,{provider,model_id,display_name,capacity_class='paid',quota='Unknown',reset_info='Unknown',expires_at=null,score,evidence_url,terms_flag='review terms',price_in=null,price_out=null}){
 const dup=db.prepare("SELECT * FROM discovery_proposals WHERE model_id=? ORDER BY created_at DESC").get(model_id);
 if(dup){
  // Dismissed / remind-later is the owner's decision: never re-propose.
  // Remind re-proposes only after remind_until has passed.
  if(dup.status==='dismissed')return null;
  if(dup.status==='remind_later'){
   if(!dup.remind_until||Date.parse(dup.remind_until)>Date.now())return null;
   db.prepare("UPDATE discovery_proposals SET status='pending',capacity_class=?,price_in=?,price_out=? WHERE id=?")
    .run(capacity_class,price_in,price_out,dup.id);return dup.id;}
  if(dup.status==='pending'||dup.status==='added'){
   db.prepare('UPDATE discovery_proposals SET capacity_class=?,price_in=?,price_out=? WHERE id=?')
    .run(capacity_class,price_in,price_out,dup.id);return null;}}
 const pid=id();
 db.prepare(`INSERT INTO discovery_proposals(id,provider,model_id,display_name,capacity_class,quota,reset_info,expires_at,score,evidence_url,terms_flag,status,created_at,price_in,price_out)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  .run(pid,provider,model_id,display_name,capacity_class,quota,reset_info,expires_at,score,evidence_url,terms_flag,'pending',now(),price_in,price_out);
 return pid;}
// 1) Catalog diff: bundled presets vs last-seen snapshot hash per preset.
function watchCatalog(db){
 let added=0,changed=0;const hadSnapshot=!!setting(db,'watch_catalog_snapshot');const snap=JSON.parse(setting(db,'watch_catalog_snapshot')||'{}');
 for(const r of PRESETS){const [pid,name,url,free,docs,v,cls]=r;const h=hash(JSON.stringify(r));
  if(snap[pid]&&snap[pid]!==h){changed++;
   db.prepare('INSERT INTO alerts VALUES(?,?,?,?,?,?)').run(id(),'catalog_changed',`Catalog preset changed: ${name} — re-verify free tier/terms`,'info',0,now());}
  if(!snap[pid]&&hadSnapshot){ // genuinely new preset in a catalog update
   if(propose(db,{provider:pid,model_id:pid+'/__catalog__',display_name:name+' (new catalog preset)',capacity_class:cls||'unknown',
     quota:free,score:reliabilityScore({source:'catalog',verifiedPreset:!!v,hasQuota:free!=='Unknown'}),evidence_url:docs||url}))added++;}
  snap[pid]=h;}
 setSetting(db,'watch_catalog_snapshot',JSON.stringify(snap));
 setSetting(db,'watch_catalog_last',now());
 return {checked:PRESETS.length,changed,proposals_added:added};}
// 2) Provider /models diff for every configured provider.
async function watchProviderModels(db,{fetchImpl=pinnedImpl,decKey=null,ssrfCheck=null}={}){
 let checked=0,added=0,errors=[];
 const providers=db.prepare('SELECT * FROM providers WHERE enabled=1').all();
 for(const prov of providers){checked++;
  try{if(ssrfCheck)await ssrfCheck(prov.base_url,/127\.0\.0\.1|localhost/.test(prov.base_url));
   const key=db.prepare('SELECT * FROM provider_keys WHERE provider_id=? AND enabled=1').get(prov.id);
   const headers=key&&decKey?GW.providerAuthHeaders(prov.id,decKey(key)):{};
   const isCf=prov.id==='cloudflare'||/api\.cloudflare\.com/.test(prov.base_url);
   let j;
   if(isCf){let page=1,all=[];
    for(;page<=20;page++){const r=await fetchImpl(CF.cfSearchUrl(prov.base_url,page,100),{headers,signal:AbortSignal.timeout(15000)});
     const pj=await r.json().catch(()=>({}));
     if(!r.ok)throw new Error(CF.cfErrors(pj)||('models '+r.status));
     const res=pj.result||[];all=all.concat(res);
     const total=pj.result_info?.total_count||all.length;
     if(all.length>=total||res.length<100)break;}
    j={result:CF.cfChatModels(all).chat.map(m=>({name:m.id,task:m.task}))};
   }else{const r=await fetchImpl(prov.base_url.replace(/\/$/,'')+'/models',{headers,signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw new Error('models '+r.status);
    j=await r.json();}
   const seenKey='watch_models_'+prov.id;
   const prev=new Set(JSON.parse(setting(db,seenKey)||'[]'));const cur=[];
   const preset=db.prepare('SELECT * FROM catalog_presets WHERE id=?').get(prov.id);
   const listed=isCf?(j.result||[]).map(m=>({id:m.name||m.id})):(j.data||j.models||[]);
   for(const m of listed){const raw=typeof m==='string'?{id:m}:m;
    if(!raw.id)continue;cur.push(raw.id);const mid=prov.id+'/'+raw.id;
    const cls=GW.classifyDiscovered(prov.id,raw.id,raw,
     preset?.capacity_class&&preset.capacity_class!=='unknown'?preset.capacity_class:(key?.capacity_class||'unknown'));
    const existing=db.prepare('SELECT * FROM models WHERE id=?').get(mid);
    if(existing){ // refresh pricing evidence on approved models too
     if(cls.pricing_known||GW.isFreeSuffix(raw.id))
      db.prepare('UPDATE models SET capacity_class=?,price_in=?,price_out=? WHERE id=?')
       .run(cls.capacity_class,cls.price_in,cls.price_out,mid);
     continue;}
    if(propose(db,{provider:prov.id,model_id:mid,display_name:raw.name||raw.id,
      capacity_class:cls.capacity_class,price_in:cls.price_in,price_out:cls.price_out,
      score:reliabilityScore({source:'provider_models',verifiedPreset:!!preset?.verified}),
      evidence_url:prov.base_url+'/models'}))added++;}
   // Vanished models: demote (cooldown) + alert ONCE, never silently delete.
   for(const gone of prev)if(!cur.includes(gone)){
     const mid=prov.id+'/'+gone;
     const msg=`${mid} is no longer listed by its provider, so Hub paused it. Check the provider, then re-add it if it returns.`;
     const existing=db.prepare('SELECT * FROM models WHERE id=?').get(mid);
     if(existing&&existing.approved){H.demoteModel(db,mid,'No longer listed by its provider');
      H.setModelHealth(db,existing,{status:'yellow',reason:'Vanished from provider listing — demoted'});}
     if(!db.prepare("SELECT id FROM alerts WHERE kind='model_vanished' AND message=?").get(msg))
      db.prepare('INSERT INTO alerts VALUES(?,?,?,?,?,?)').run(id(),'model_vanished',msg,'warn',0,now());}
   setSetting(db,seenKey,JSON.stringify(cur));
  }catch(e){errors.push({provider:prov.id,error:String(e.message).slice(0,200)});}}
 setSetting(db,'watch_models_last',now());
 return {providers_checked:checked,proposals_added:added,errors};}
// 3) Official pages fetch + hash diff (docs/pricing pages from catalog presets).
async function watchOfficialPages(db,{fetchImpl=pinnedImpl,limit=92}={}){
 let checked=0,changed=0,errors=[];
 const presets=db.prepare("SELECT * FROM catalog_presets WHERE docs_url!='' ORDER BY verified DESC LIMIT ?").all(limit);
 for(const p of presets){checked++;const key='watch_page_'+p.id;
  try{const r=await fetchImpl(p.docs_url,{signal:AbortSignal.timeout(15000),headers:{'User-Agent':'NIKA-AI-HUB-discovery'}});
   if(!r.ok)throw new Error('page '+r.status);
   const text=(await r.text()).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
   const h=hash(text);const prev=setting(db,key);
   if(prev&&prev!==h){changed++;
    db.prepare('INSERT INTO alerts VALUES(?,?,?,?,?,?)').run(id(),'official_page_changed',
     `${p.name} official page changed (${p.docs_url}) — re-verify free tier/quota/terms before trusting catalog entry`,'info',0,now());
    propose(db,{provider:p.id,model_id:p.id+'/__page_change__'+h.slice(0,8),display_name:p.name+' — official page changed, review',
     capacity_class:p.capacity_class||'unknown',quota:p.free_tier,
     score:reliabilityScore({source:'official_page',verifiedPreset:!!p.verified}),evidence_url:p.docs_url,
     terms_flag:'page changed: re-review terms'});}
   setSetting(db,key,h);
  }catch(e){errors.push({provider:p.id,error:String(e.message).slice(0,160)});}}
 setSetting(db,'watch_pages_last',now());
 return {pages_checked:checked,changed,errors:errors.slice(0,20),error_count:errors.length};}
async function runWatchers(db,deps={},only=null){
 const out={};
 if((!only||only==='catalog')&&setting(db,'watch_catalog')!=='0')out.catalog=watchCatalog(db);
 if((!only||only==='models')&&setting(db,'watch_provider_models')!=='0')out.models=await watchProviderModels(db,deps);
 if((!only||only==='pages')&&setting(db,'watch_official_pages')!=='0')out.pages=await watchOfficialPages(db,deps);
 return out;}
function watcherStatus(db){return {
 catalog:{enabled:setting(db,'watch_catalog')!=='0',interval_min:+(setting(db,'watch_interval_min')||720),last:setting(db,'watch_catalog_last')||null},
 provider_models:{enabled:setting(db,'watch_provider_models')!=='0',interval_min:+(setting(db,'watch_models_interval_min')||60),last:setting(db,'watch_models_last')||null},
 official_pages:{enabled:setting(db,'watch_official_pages')!=='0',interval_min:+(setting(db,'watch_pages_interval_min')||1440),last:setting(db,'watch_pages_last')||null}};}
function startWatchers(db,deps={}){
 if(process.env.NIKA_WATCHERS==='0')return [];
 const timers=[];const every=(min,fn)=>{const t=setInterval(()=>{fn().catch(()=>{})},Math.max(1,min)*60000);t.unref?.();timers.push(t);};
 const st=watcherStatus(db);
 if(st.catalog.enabled)every(st.catalog.interval_min,async()=>watchCatalog(db));
 if(st.provider_models.enabled)every(st.provider_models.interval_min,()=>watchProviderModels(db,deps));
 if(st.official_pages.enabled)every(st.official_pages.interval_min,()=>watchOfficialPages(db,deps));
 return timers;}
module.exports={reliabilityScore,propose,watchCatalog,watchProviderModels,watchOfficialPages,runWatchers,watcherStatus,startWatchers,hash};
