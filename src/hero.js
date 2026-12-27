'use strict';
// Phase 3 Models hero: modalities, honest token budget, routing strategy,
// owner fallback chains (auto:<name>) and routing pressure. Pure DB reads
// plus validated writes; server.js owns HTTP, audit and inference.
const crypto=require('crypto');
const C=require('./core');const GW=require('./gateway');const FR=require('./free-rank');const S1=require('./stage1');

const MODALITIES=[
 ['chat','Chat'],['image','Image'],['video','Video'],['audio','Audio'],
 ['embeddings','Embeddings'],['decision','Decision'],['search','Search'],
 ['fusion','Fusion']];
const MODALITY_IDS=MODALITIES.map(m=>m[0]);
const ALIASES={embedding:'embeddings',embed:'embeddings',text:'chat',
 completion:'chat',chat_completion:'chat',image_generation:'image',
 img:'image',speech:'audio',tts:'audio',stt:'audio',transcription:'audio',
 web_search:'search',rerank:'decision',classification:'decision',
 judge:'decision',ensemble:'fusion'};
const RESERVED_CHAINS=['free-first','best','private'];
const STRATEGY_PRESETS={
 balanced:{reliability:40,speed:20,intelligence:40},
 smartest:{reliability:20,speed:10,intelligence:70},
 fastest:{reliability:20,speed:70,intelligence:10},
 most_reliable:{reliability:70,speed:15,intelligence:15}};
const STRATEGY_NAMES=['manual','balanced','smartest','fastest','most_reliable','custom'];

const setting=(db,k)=>db.prepare('SELECT v FROM settings WHERE k=?').get(k)?.v;
const parseJson=(s,fallback)=>{try{const v=JSON.parse(s);return v??fallback}catch{return fallback}};
const fail=(code,message,status=400)=>Object.assign(new Error(message),{code,status});
const num=(v,d=50)=>Number.isFinite(+v)&&v!==null&&v!==undefined?+v:d;
const round2=v=>Math.round(v*100)/100;

// ---- Modality derivation -------------------------------------------------
function normalizeModality(v){
 if(typeof v!=='string')return null;
 const k=v.trim().toLowerCase().replace(/[\s-]+/g,'_');
 if(MODALITY_IDS.includes(k))return k;
 return ALIASES[k]||null;}
function modalitiesOf(model){
 const caps=parseJson(model?.capabilities,model?.capabilities||{});
 const out=[];const push=v=>{const m=normalizeModality(v);if(m&&!out.includes(m))out.push(m)};
 if(model&&typeof model.modality==='string')model.modality.split(/[+,]/).forEach(push);
 if(Array.isArray(caps))caps.forEach(push);
 else if(caps&&typeof caps==='object'){
  (Array.isArray(caps.modality)?caps.modality:[caps.modality]).forEach(push);
  (Array.isArray(caps.modalities)?caps.modalities:[]).forEach(push);
  const flags=[['embeddings',['embedding','embeddings']],['decision',['decision']],
   ['search',['search']],['video',['video']],['audio',['audio']],
   ['image',['image']],['fusion',['fusion']],['chat',['chat']]];
  for(const[mod,keys]of flags)if(keys.some(k=>caps[k]))push(mod);}
 const inferred=inferModality((model&&(model.upstream_id||model.display_name||model.id))||'');
 if(inferred!=='chat'&&out.includes('chat')&&out.length===1)return [inferred];
 return out.length?out:['chat'];}
function inferModality(name){const t=S1.typeOf({upstream_id:name});if(t!=='chat')return t==='embedding'?'embeddings':t;
 const n=String(name||'').toLowerCase();
 if(/ocr|embed|bge-|e5-|gte-|voyage|jina-embed/.test(n))return 'embeddings';
 if(/rerank|classif|moderation|guard|judge|decision/.test(n))return 'decision';
 if(/lyria|music|song|udio|suno|whisper|transcri|tts|speech|voice|audio|parakeet|canary|orpheus/.test(n))return 'audio';
 if(/video|sora|veo|kling|runway|pika|luma|wan-|hunyuan-video/.test(n))return 'video';
 if(/image|dall-e|gpt-image|imagen|flux|stable-diffusion|sdxl|midjourney|ideogram|recraft/.test(n))return 'image';
 if(/search|sonar|perplexity|tavily|exa|brave/.test(n))return 'search';
 return 'chat';}
// Models that cannot serve chat/completions even though discovery listed
// them as chat (live rc.27 failure: a Google model that only supports the
// Interactions API was picked first by auto:free-first and 400'd). These
// are excluded from chat routing entirely; they may still serve their own
// modality surface if one exists.
const NON_CHAT_NAME=/orpheus|ocr|lyria|music[-_ ]?gen|song[-_ ]?gen|udio|suno|interactions|deep[-_ ]?research|computer[-_ ]?use|robotics|native[-_ ]?audio|live[-_ ]?api|gemini-live|aqa|learnlm|medlm|paligemma|embedding|imagen|veo|tts|whisper|transcri/;
function chatIncompatible(model){
 if(!model)return false;
 const caps=parseJson(model.capabilities,model.capabilities||{});
 if(caps&&typeof caps==='object'&&!Array.isArray(caps)){
  if(caps.chat===false||caps.chat_completions===false||caps.interactions_only===true)return true;
  const methods=caps.supported_methods||caps.supportedGenerationMethods||caps.methods;
  if(Array.isArray(methods)&&methods.length&&!methods.some(m=>/generateContent|chat|completion/i.test(String(m))))return true;}
 const name=String(model.upstream_id||'')+' '+String(model.display_name||'')+' '+String(model.id||'');
 if(NON_CHAT_NAME.test(name.toLowerCase()))return true;
 const mods=modalitiesOf(model);
 return !mods.includes('chat');}
function modelCooldowns(db){const v=parseJson(setting(db,'model_cooldowns'),'{}');
 return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}
function modelCooldownUntil(db,modelId,nowMs=Date.now()){
 const c=modelCooldowns(db)[modelId];
 return c&&c.until>nowMs?c:null;}
// ---- Live model health: green live / yellow unstable / red dead --------
function modelHealth(db){const v=parseJson(setting(db,'model_health'),'{}');
 return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}
function healthOf(db,modelId){const h=modelHealth(db)[modelId]||{status:'unknown',last_checked:null,latency_ms:null,reason:'Not checked yet',consecutive_failures:0};
 return {...h,status:healthStatus(db,modelId),stored_status:h.status,proof:h.proof||null};}
// A red verdict is evidence with a shelf life, not a life sentence: after
// 30 min without a fresh check it decays to 'unknown' (routable, ranked
// behind green) so a model can earn its way back with a real request or
// the next probe. Without this, red models were excluded forever — they
// never got a request that could prove them live again (death spiral
// behind intermittent no_eligible_model). Unknown/yellow are routable.
const RED_TTL_MS=30*60*1000;
const GREEN_TTL_MS=30*60*1000; // green is inference proof with a shelf life
function healthStatus(db,modelId,nowMs=Date.now()){
 const h=modelHealth(db)[modelId]||{status:'unknown'};
 if(h.status==='red'&&h.last_checked&&nowMs-Date.parse(h.last_checked)>RED_TTL_MS)
  return 'unknown';
 // Green ONLY when inference-proven and fresh; a listing check is yellow.
 if(h.status==='green'&&h.proof!=='inference')return 'yellow';
 if(h.status==='green'&&h.last_checked&&nowMs-Date.parse(h.last_checked)>GREEN_TTL_MS)
  return 'yellow';
 return h.status;}
function healthNotifications(db){const v=parseJson(setting(db,'health_notifications'),'[]');
 return Array.isArray(v)?v:[];}
function setModelHealth(db,model,info={}){
 const all=modelHealth(db),prev=all[model.id]||{status:'unknown',consecutive_failures:0};
 const status=info.status||prev.status;
 const rec={status,proof:info.proof!==undefined?info.proof:(status==='green'?'inference':(prev.proof||null)),last_checked:new Date().toISOString(),
  latency_ms:info.latency_ms!==undefined?info.latency_ms:(prev.latency_ms??null),
  reason:String(info.reason||prev.reason||'').slice(0,200),
  consecutive_failures:status==='green'?0:(info.consecutive_failures!==undefined?info.consecutive_failures:(prev.consecutive_failures||0)),
  provider:model.provider_id,display_name:model.display_name||model.id};
 all[model.id]=rec;
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('model_health',JSON.stringify(all));
 let transition=null;
 if(prev.status!==status){transition={model_id:model.id,from:prev.status,to:status,at:rec.last_checked,reason:rec.reason};
  try{db.prepare('INSERT INTO health_events VALUES(?,?,?,?,?,?)')
   .run(crypto.randomUUID(),model.provider_id,model.id,'health_'+status,
    prev.status+' -> '+status+': '+rec.reason,rec.last_checked);}catch{}
  // Suddenly live again: notify + recommend. Baseline unknown->green is
  // not news (first check), red/yellow->green is.
  if(status==='green'&&(prev.status==='red'||prev.status==='yellow')){
   const notes=healthNotifications(db);
   notes.unshift({id:crypto.randomUUID(),model_id:model.id,provider:model.provider_id,
    display_name:model.display_name||model.id,kind:'model_live',seen:0,
    message:(model.display_name||model.id)+' is live again — recommended for routing.',
    at:rec.last_checked});
   db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)')
    .run('health_notifications',JSON.stringify(notes.slice(0,50)));}}
 return {health:rec,transition};}
function demoteModel(db,modelId,reason,ms=6*3600e3){
 const all=modelCooldowns(db);
 all[modelId]={until:Date.now()+ms,reason:String(reason||'model_incompatible').slice(0,200),at:new Date().toISOString()};
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('model_cooldowns',JSON.stringify(all));
 return all[modelId];}
function modalityOf(model){
 const mods=modalitiesOf(model);
 return mods.find(m=>m!=='chat')||'chat';
 const caps=parseJson(model?.capabilities,model?.capabilities||{});
 if(Array.isArray(caps)){
  for(const c of caps){const m=normalizeModality(c);if(m&&m!=='chat')return m;}
  return 'chat';}
 if(!caps||typeof caps!=='object')return 'chat';
 const declared=Array.isArray(caps.modality)?caps.modality:[caps.modality];
 for(const d of declared){const m=normalizeModality(d);if(m)return m;}
 const list=Array.isArray(caps.modalities)?caps.modalities:[];
 for(const d of list){const m=normalizeModality(d);if(m&&m!=='chat')return m;}
 // Capability flags, most specific first. vision/tools/json stay chat.
 const flags=[['embeddings',['embedding','embeddings']],
  ['decision',['decision']],['search',['search']],
  ['video',['video']],['audio',['audio']],
  ['image',['image']],['fusion',['fusion']]];
 for(const[mod,keys]of flags)if(keys.some(k=>caps[k]))return mod;
 return 'chat';}

// ---- Guardrail facts shared with routing ---------------------------------
function poolFor(db,modelId){
 // Same pool routing consumes from (server poolFor): earliest expiry first.
 return db.prepare("SELECT * FROM capacity_pools WHERE model_id=? ORDER BY (expires_at IS NOT NULL AND expires_at<=?) DESC, expires_at IS NULL, expires_at").get(modelId,new Date().toISOString())||null;}
function quotaExhausted(db,model,nowMs=Date.now()){
 const pool=poolFor(db,model.id);if(!pool)return false;
 if(pool.expires_at&&Date.parse(pool.expires_at)<nowMs)return true;
 // A passed reset clock replenishes the pool: a zero balance from the
 // previous period must not exclude the model forever.
 if(pool.reset_at&&Date.parse(pool.reset_at)<=nowMs)return false;
 if(pool.quota_tokens!==null&&pool.quota_tokens<=0)return true;
 return db.prepare('SELECT * FROM quota_windows WHERE pool_id=?').all(pool.id)
  .some(x=>x.limit_v!==null&&x.used>=x.limit_v&&(!x.reset_at||Date.parse(x.reset_at)>nowMs));}
function circuits(db){const s=parseJson(setting(db,'circuit_state'),'{}');
 return s&&typeof s==='object'&&!Array.isArray(s)?s:{};}
function openCircuits(db,nowMs=Date.now()){
 return Object.entries(circuits(db))
  .filter(([,c])=>c&&(c.benched||(c.state==='open'&&nowMs<(c.opened_until||0))))
  .map(([provider,c])=>({provider,state:c.benched?'benched':'open',benched:!!c.benched,
   failures:c.failures||0,opened_at:c.opened_at||null,
   opened_until:c.opened_until?new Date(c.opened_until).toISOString():null,
   last:c.last||null}));}
function circuitOpen(db,provider,nowMs=Date.now()){
 const c=circuits(db)[provider];
 return !!c&&(!!c.benched||(c.state==='open'&&nowMs<(c.opened_until||0)));}
// Eligible = what auto:best could actually call right now for a public
// request: approved+enabled, $0 ceiling, quota and circuit guardrails.
function eligible(db,model,nowMs=Date.now()){
 if(!model.approved||!model.enabled)return false;
 const ceiling=+setting(db,'paid_ceiling_usd')||0;
 const eff=GW.effectiveClass(model);
 if(ceiling<=0&&(eff==='paid'||(eff==='limited_time_paid'&&GW.costUsd(model,1000,1000)>0)))return false;
 const prov=db.prepare('SELECT enabled FROM providers WHERE id=?').get(model.provider_id);
 if(prov&&!prov.enabled)return false;
 if(setting(db,'external_routing_paused')==='1'&&GW.effectiveClass(model)!=='local')return false;
 if(quotaExhausted(db,model,nowMs))return false;
 if(circuitOpen(db,model.provider_id,nowMs))return false;
 return true;}

// ---- Routing strategy ------------------------------------------------------
function cleanWeights(w){
 if(!w||typeof w!=='object'||Array.isArray(w))return null;
 const out={};
 for(const k of['reliability','speed','intelligence']){
  const v=+w[k];if(!Number.isFinite(v)||v<0||v>100)return null;out[k]=v;}
 if(out.reliability+out.speed+out.intelligence<=0)return null;
 return out;}
function cleanManualOrder(db,v){
 if(v===undefined)return undefined;
 if(!Array.isArray(v)||v.some(x=>typeof x!=='string'||!x.trim()))
  throw fail('invalid_manual_order','manual_order must be an array of model ids');
 const ids=[...new Set(v.map(x=>x.trim()))];
 for(const id of ids)
  if(!db.prepare('SELECT id FROM models WHERE id=?').get(id))
   throw fail('unknown_model','manual_order model does not exist: '+id);
 return ids;}
function getStrategy(db){
 let name=setting(db,'routing_strategy');
 if(!STRATEGY_NAMES.includes(name))name='balanced';
 let weights=STRATEGY_PRESETS[name]
  ?{...STRATEGY_PRESETS[name]}
  :cleanWeights(parseJson(setting(db,'routing_weights'),null))||{...STRATEGY_PRESETS.balanced};
 if(name==='manual'){
  weights=cleanWeights(parseJson(setting(db,'routing_weights'),null))||{...STRATEGY_PRESETS.balanced};}
 let manual=parseJson(setting(db,'manual_order'),[]);
 if(!Array.isArray(manual))manual=[];
 manual=[...new Set(manual.filter(x=>typeof x==='string'))];
 return {name,weights,manual_order:manual};}
function setStrategy(db,input={}){
 const name=input.name;
 if(!STRATEGY_NAMES.includes(name))
  throw fail('invalid_strategy','name must be one of: '+STRATEGY_NAMES.join(', '));
 const cur=getStrategy(db);
 let weights;
 if(STRATEGY_PRESETS[name])weights={...STRATEGY_PRESETS[name]};
 else if(name==='custom'){
  weights=cleanWeights(input.weights);
  if(!weights)throw fail('invalid_weights',
   'custom weights need reliability, speed and intelligence, each 0-100, summing above 0');}
 else{ // manual: keep supplied valid weights, else previous, for the tail ranking
  weights=input.weights!==undefined?cleanWeights(input.weights):cur.weights;
  if(!weights)throw fail('invalid_weights',
   'weights need reliability, speed and intelligence, each 0-100, summing above 0');}
 const manual=input.manual_order!==undefined
  ?cleanManualOrder(db,input.manual_order):cur.manual_order;
 const put=db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)');
 put.run('routing_strategy',name);
 put.run('routing_weights',JSON.stringify(weights));
 put.run('manual_order',JSON.stringify(manual));
 return {name,weights,manual_order:manual};}
// Weighted reliability/speed/intelligence(quality) + the guardrail bonuses
// routing always had: capacity class, auto:best/private profile, expiry
// urgency, bandit. Manual order is applied by the caller as primary key.
function freeRankOf(db,model){
 let rs=null;try{rs=db.prepare('SELECT ok_count,fail_count,latency_ms FROM hub_route_state WHERE route_id=?').get(model.id);}catch{}
 const h=healthOf(db,model.id);
 return FR.rankFreeModel(model,{health:healthStatus(db,model.id),
  healthProof:h.proof,okCount:rs?.ok_count,failCount:rs?.fail_count,
  latencyMs:rs?.latency_ms??h.latency_ms});}
function score(db,model,opts={}){
 const strategy=opts.strategy||getStrategy(db);
 const w=strategy.weights,sum=w.reliability+w.speed+w.intelligence||100;
 const fr=freeRankOf(db,model);
 // Intelligence-level free ranking is the base; owner strategy weights
 // tilt it (intelligence weight amplifies the intelligence part).
 let s=fr.score+(fr.parts.intelligence/40)*(w.intelligence/sum)*20
  +(fr.parts.reliability/15)*(w.reliability/sum)*10
  +(fr.parts.latency/10)*(w.speed/sum)*10;
 s+={free:30,limited_time_paid:25,local:15,paid:0}[GW.effectiveClass(model)]||0;
 if(opts.profile==='auto:best')s+=fr.parts.intelligence*0.4;
 if(opts.profile==='auto:private'&&model.capacity_class==='local')s+=100;
 const expires=opts.expires_at||model.expires_at;
 if(expires){const days=(Date.parse(expires)-(opts.nowMs||Date.now()))/864e5;
  if(days<7)s+=20;if(days<2)s+=20;}
 const hs=healthStatus(db,model.id);
 if(hs==='red')s-=100;
 return s+C.banditScore(db,model.id);}
function rankModels(db,models,opts={}){
 const strategy=opts.strategy||getStrategy(db);
 const manualIdx=new Map(strategy.manual_order.map((id,i)=>[id,i]));
 return models.map(m=>({...m,_score:score(db,m,{...opts,strategy,
   expires_at:opts.expiresFor?opts.expiresFor(m):m.expires_at})}))
  .sort((a,b)=>{
   if(strategy.name==='manual'){
    const ai=manualIdx.has(a.id)?manualIdx.get(a.id):Infinity;
    const bi=manualIdx.has(b.id)?manualIdx.get(b.id):Infinity;
    if(ai!==bi)return ai-bi;}
   return b._score-a._score||String(a.id).localeCompare(String(b.id));});}

// ---- Curated best-working set (Awore: ~1000 models, 2/3 won't work) -----
function roleOf(model){
 const n=(String(model.upstream_id||'')+' '+String(model.display_name||'')).toLowerCase();
 const roles=[];
 if(/cod(e|er|ing)|devstral|starcoder|codex/.test(n))roles.push('coding');
 if(/think|reason|deepseek-r|\br1\b|o1|o3|o4|qwq/.test(n))roles.push('reasoning');
 if(/pro\b|ultra|max\b|opus|405b|235b|120b|70b|72b|large/.test(n))roles.push('heavy-duty');
 if(/flash|lite|mini|small|turbo|instant|haiku|nano|tiny|8b|7b|3b|1b/.test(n))roles.push('fastest');
 if(/vision|vl\b|multimodal|omni|pixtral|llava/.test(n))roles.push('vision');
 const mod=modalityOf(model);
 if(mod!=='chat')roles.push(mod);else if(!roles.length)roles.push('chat');
 return roles;}
function curatedScore(db,model){
 const health={...healthOf(db,model.id),status:healthStatus(db,model.id)};
 if(health.status==='red'||chatIncompatible(model))return null;
 const fr=freeRankOf(db,model);
 const parts={...fr.parts};
 parts.health=fr.parts.health*2; // curated scale: health/proof up to 40
 const pool=poolFor(db,model.id);
 parts.quota=pool&&pool.quota_tokens!==null?(pool.quota_tokens>0?8:0):4;
 parts.cost={free:10,limited_time_paid:8,local:6,paid:0}[GW.effectiveClass(model)]||0;
 const roles=roleOf(model);
 parts.relevance=Math.min(10,roles.length*4+(roles.includes('heavy-duty')?3:0)+(roles.includes('reasoning')?3:0));
 const n=String(model.upstream_id||'').toLowerCase();
 parts.penalty=/preview|beta|experimental|exp\b/.test(n)?-6:0;
 const total=Math.round(Object.values(parts).reduce((a,b)=>a+b,0)*10)/10;
 return {score:total,parts,roles,health:health.status};}
function modelOverrides(db){const v=parseJson(setting(db,'model_overrides'),'{}');
 return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}
function curated(db,opts={}){
 const all=db.prepare('SELECT * FROM models WHERE approved=1 AND enabled=1').all();
 const overrides=modelOverrides(db);
 const scored=all.filter(m=>overrides[m.id]!=='exclude')
  .map(m=>{let c=curatedScore(db,m);
   if(!c&&overrides[m.id]==='include')c={score:1,parts:{override:1},roles:roleOf(m),health:healthOf(db,m.id).status};
   return{m,c}}).filter(x=>x.c)
  .sort((a,b)=>b.c.score-a.c.score||String(a.m.id).localeCompare(String(b.m.id)));
 const dead=all.length-scored.length;
 const picked=new Map(),perProvider={};
 const take=(x,why)=>{if(picked.has(x.m.id))return;
  if((perProvider[x.m.provider_id]||0)>=8&&picked.size>=12)return;
  perProvider[x.m.provider_id]=(perProvider[x.m.provider_id]||0)+1;
  picked.set(x.m.id,{model_id:x.m.id,provider:x.m.provider_id,display_name:x.m.display_name,
   score:x.c.score,parts:x.c.parts,roles:x.c.roles,health:x.c.health,why});};
 // Best in every role first, then fill with overall best working.
 for(const role of['reasoning','heavy-duty','coding','fastest','vision','chat','embeddings','image','audio','video','search','decision'])
  scored.filter(x=>x.c.roles.includes(role)).slice(0,3).forEach(x=>take(x,'Best '+role));
 for(const x of scored){if(picked.size>=(opts.limit||24))break;take(x,'Top overall');}
 const list=[...picked.values()].sort((a,b)=>b.score-a.score);
 return {curated:list,overrides,total:all.length,working:scored.length,dead_or_incompatible:dead,
  hidden:all.length-list.length,
  explain:'Free-rank intelligence algorithm: intelligence 40 (measured quality or name-tier prior) + health/proof 20 (x2 in curated) + reliability 15 + latency 10 + context 10 + capability 5, plus quota/cost/role in curated. Same ranking drives live queue, routing and Playground recommended. Best 3 per role, then top overall, max 24, provider-capped.'};}
// ---- Fallback chains -------------------------------------------------------
function chainRow(r){
 if(!r)return null;
 const ids=parseJson(r.model_ids,[]);
 return {id:r.id,name:r.name,model_ids:Array.isArray(ids)?ids:[],
  callable:'auto:'+r.name,created_at:r.created_at};}
function listChains(db){
 try{return db.prepare('SELECT * FROM fallback_chains ORDER BY created_at,name').all().map(chainRow);}
 catch{return[];}}
function getChain(db,name){
 try{return chainRow(db.prepare('SELECT * FROM fallback_chains WHERE name=?').get(name));}
 catch{return null;}}
function cleanChainName(name){
 const n=typeof name==='string'?name.trim():'';
 if(!/^[a-z0-9-]{1,40}$/.test(n))
  throw fail('invalid_chain_name','Chain name must be a slug: lowercase letters, digits and hyphens, 1-40 characters');
 if(RESERVED_CHAINS.includes(n))
  throw fail('reserved_chain_name','"'+n+'" is a built-in virtual model (auto:'+n+'); pick another chain name');
 return n;}
function cleanChainModels(db,v){
 if(!Array.isArray(v)||!v.length||v.some(x=>typeof x!=='string'||!x.trim()))
  throw fail('invalid_model_ids','model_ids must be a non-empty array of approved model ids');
 const ids=[...new Set(v.map(x=>x.trim()))];
 for(const id of ids){
  const m=db.prepare('SELECT id,approved FROM models WHERE id=?').get(id);
  if(!m)throw fail('unknown_model','Chain model does not exist: '+id);
  if(!m.approved)throw fail('model_not_approved','Chain model is not approved: '+id+' — approve it in Models & Catalog first');}
 return ids;}
function createChain(db,input={}){
 const name=cleanChainName(input.name);
 const modelIds=cleanChainModels(db,input.model_ids);
 if(getChain(db,name))throw fail('chain_exists','Chain auto:'+name+' already exists',409);
 const at=new Date().toISOString();
 db.prepare('INSERT INTO fallback_chains(id,name,model_ids,created_at,updated_at) VALUES(?,?,?,?,?)')
  .run(name,name,JSON.stringify(modelIds),at,at);
 return getChain(db,name);}
function updateChain(db,id,input={}){
 const cur=chainRow(db.prepare('SELECT * FROM fallback_chains WHERE id=?').get(id));
 if(!cur)throw fail('not_found','Chain not found: '+id,404);
 const name=input.name!==undefined?cleanChainName(input.name):cur.name;
 const modelIds=input.model_ids!==undefined?cleanChainModels(db,input.model_ids):cur.model_ids;
 if(name!==cur.name&&getChain(db,name))
  throw fail('chain_exists','Chain auto:'+name+' already exists',409);
 db.prepare('UPDATE fallback_chains SET id=?,name=?,model_ids=?,updated_at=? WHERE id=?')
  .run(name,name,JSON.stringify(modelIds),new Date().toISOString(),id);
 return getChain(db,name);}
function deleteChain(db,id){
 const n=db.prepare('DELETE FROM fallback_chains WHERE id=?').run(id).changes;
 if(!n)throw fail('not_found','Chain not found: '+id,404);
 return {deleted:id};}

// ---- Live routing queue + switch events -------------------------------------
const SWITCH_REASONS=['failure','rate_limited_429','quota_exhausted',
 'circuit_open','manual_strategy'];
function getSwitches(db){
 const raw=parseJson(setting(db,'routing_switches'),[]);
 if(!Array.isArray(raw))return [];
 return raw.filter(s=>s&&typeof s==='object').slice(-100).reverse()
  .map(s=>({at:s.at||null,from_model:s.from_model||s.from||null,
   to_model:s.to_model||s.to||null,from:s.from_model||s.from||null,
   to:s.to_model||s.to||null,
   reason:SWITCH_REASONS.includes(s.reason)?s.reason:'failure',
   request_id:s.request_id||null}));}
function recordSwitch(db,ev={}){
 const reason=SWITCH_REASONS.includes(ev.reason)?ev.reason:'failure';
 const rec={at:ev.at||new Date().toISOString(),
  from_model:ev.from_model||ev.from||null,to_model:ev.to_model||ev.to||null,
  reason,request_id:ev.request_id||null};
 if(rec.from_model&&rec.from_model===rec.to_model)return null;
 const raw=parseJson(setting(db,'routing_switches'),[]);
 const list=Array.isArray(raw)?raw:[];
 const last=list[list.length-1];
 if(last&&(last.from_model||last.from)===rec.from_model
  &&(last.to_model||last.to)===rec.to_model&&last.reason===rec.reason
  &&(last.request_id||null)===rec.request_id)return null;
 list.push(rec);
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)')
  .run('routing_switches',JSON.stringify(list.slice(-100)));
 return {...rec,from:rec.from_model,to:rec.to_model};}
function queue(db,opts={}){
 const nowMs=opts.nowMs||Date.now();
 const strategy=getStrategy(db);
 const ceiling=+setting(db,'paid_ceiling_usd')||0;
 const paused=setting(db,'external_routing_paused')==='1';
 const openByProvider=new Map(openCircuits(db,nowMs).map(c=>[c.provider,c]));
 const usedBy=new Map(db.prepare(
  'SELECT model_id,COALESCE(SUM(tokens),0)t FROM usage_ledger GROUP BY model_id')
  .all().map(r=>[r.model_id,r.t]));
 const recentFail=new Set(db.prepare(
  "SELECT DISTINCT model_id FROM request_attempts WHERE status='error' AND at>?")
  .all(new Date(nowMs-30*60*1000).toISOString()).map(r=>r.model_id));
 const rows=db.prepare('SELECT * FROM models WHERE approved=1').all().filter(m=>modalitiesOf(m).includes('chat')).map(m=>{
  const pool=poolFor(db,m.id);
  const known=!!pool&&pool.quota_tokens!==null&&pool.quota_tokens!==undefined;
  const reasons=[];let status=null;
  if(!m.enabled){status='blocked';reasons.push('Model is disabled');}
  if(chatIncompatible(m)){status='blocked';
   reasons.push('Not chat-compatible (e.g. Interactions-API-only) — excluded from chat routing');}
  const health={...healthOf(db,m.id),status:healthStatus(db,m.id,nowMs)};
  if(health.status==='red'){status='blocked';
   reasons.push('Live check: dead/not working — excluded from routing'+(health.reason?' ('+health.reason+')':''));}
  const mcool=modelCooldownUntil(db,m.id,nowMs);
  if(mcool){status=status||'cooldown';
   reasons.push('Demoted after provider rejection until '+new Date(mcool.until).toISOString());}
  if(paused&&GW.effectiveClass(m)!=='local'){status=status||'blocked';
   reasons.push('External routing is paused — local only');}
  if(ceiling<=0&&(GW.effectiveClass(m)==='paid'||(GW.effectiveClass(m)==='limited_time_paid'&&GW.costUsd(m,1000,1000)>0))){status='blocked';
   reasons.push('Paid ceiling is $0 — never silent paid (incl. unknown-price/limited-time)');}
  const exhausted=quotaExhausted(db,m,nowMs);
  if(exhausted){status='exhausted';
   reasons.push(pool&&pool.expires_at&&Date.parse(pool.expires_at)<nowMs
    ?'Capacity pool expired':'Quota exhausted');}
  const circuit=openByProvider.get(m.provider_id)||null;
  if(circuit){if(!status)status='cooldown';
   reasons.push(circuit.benched?'Provider benched by owner — routing skips it until unbenched'
    :'Provider circuit breaker open until '+(circuit.opened_until||'soon'));}
  return {m,pool,known,used:usedBy.get(m.id)||0,status,reasons,circuit,
   health_status:health.status,health_checked:health.last_checked,health_latency:health.latency_ms,score:round2(score(db,m,{strategy,profile:'auto:free-first',nowMs,
    expires_at:pool?.expires_at}))};});
 const eligibleRows=rankModels(db,rows.filter(r=>!r.status).map(r=>r.m),
   {strategy,profile:'auto:free-first',nowMs,
    expiresFor:m=>poolFor(db,m.id)?.expires_at||null})
  .map(m=>rows.find(r=>r.m.id===m.id));
 // Live queue order IS the free-rank order (health/proof already in score);
 // no health-only resort may override intelligence ranking.
 const rest=rows.filter(r=>r.status)
  .sort((a,b)=>b.score-a.score||String(a.m.id).localeCompare(String(b.m.id)));
 const ordered=[...eligibleRows,...rest];
 const entries=ordered.map((r,i)=>{
  const isActive=i===0&&!r.status;
  const status=isActive?'active':(r.status||'queued');
  return {position:i+1,model_id:r.m.id,provider:r.m.provider_id,upstream_id:r.m.upstream_id,
   display_name:r.m.display_name,capacity_class:GW.effectiveClass(r.m),
   modality:modalityOf(r.m),status,
   quota_remaining:r.known?r.pool.quota_tokens:null,
   quota_total:r.known?r.pool.quota_tokens+r.used:null,
   reset_at:r.pool?.reset_at||null,
   health:r.health_status,health_status:r.health_status,
   last_checked:r.health_checked,latency_ms:r.health_latency,
   cooldown_until:r.circuit?r.circuit.opened_until:null,
   score:r.score,free_rank:freeRankOf(db,r.m),
   reason:isActive?'Next to serve for auto:free-first under the '+strategy.name.replace(/_/g,' ')+' strategy'
     :status==='queued'?'Queued behind '+i+' model(s) under the '+strategy.name.replace(/_/g,' ')+' strategy'
     :r.reasons.join('; ')};});
 let active=null;
 if(entries.length&&entries[0].status==='active'){
  const e=entries[0];
  const lastOk=db.prepare(
   "SELECT MAX(at)a FROM request_attempts WHERE model_id=? AND status='ok'").get(e.model_id)?.a||null;
  const lastBad=db.prepare(
   "SELECT MAX(at)a FROM request_attempts WHERE model_id=? AND status='error'").get(e.model_id)?.a||null;
  active={model_id:e.model_id,provider:e.provider,upstream_id:e.upstream_id,display_name:e.display_name,
   status:'active',quota_remaining:e.quota_remaining,quota_total:e.quota_total,
   reset_at:e.reset_at,health:e.health,cooldown_until:e.cooldown_until,
   last_success_at:lastOk,last_failure_at:lastBad};}
 return {active,entries,switches:getSwitches(db),
  basis:'Active is the first eligible model — the next to serve for '+
   'auto:free-first (public classification) under the current '+strategy.name+
   ' strategy, with $0 paid ceiling, quota, circuit-breaker and '+
   'external-pause guardrails applied. Blocked, exhausted and cooldown models are '+
   'listed after the eligible queue with their reason. On failure the '+
   'request continues to the next queued model automatically.',
  model:'auto:free-first',strategy:strategy.name,
  generated_at:new Date(nowMs).toISOString()};}

// ---- Hero payload ------------------------------------------------------------
function hero(db,opts={}){
 const nowMs=opts.nowMs||Date.now();
 const all=db.prepare('SELECT * FROM models ORDER BY display_name,id').all();
 const approved=all.filter(m=>m.approved);
 const strategy=getStrategy(db);
 // Modalities
 const eligibleChat=all.filter(m=>modalitiesOf(m).includes('chat')&&eligible(db,m,nowMs)).length;
 const modalities=MODALITIES.map(([id,label])=>{
  if(id==='fusion'){
   const count=eligibleChat>=2?eligibleChat:0;
   return {id,label,count,approved:count,status:count>=2?'ready':'unavailable'};}
  const inMod=all.filter(m=>modalitiesOf(m).includes(id));
  const appr=inMod.filter(m=>m.approved).length;
  return {id,label,count:inMod.length,approved:appr,
   status:appr>0?'ready':'empty'};});
 // Budget: pool quota_tokens is REMAINING (consumeQuota decrements it);
 // used is measured usage_ledger tokens; total = remaining + used.
 const usedBy=new Map(db.prepare(
  'SELECT model_id,COALESCE(SUM(tokens),0)t FROM usage_ledger GROUP BY model_id')
  .all().map(r=>[r.model_id,r.t]));
 const entries=approved.map(m=>{
  const pool=poolFor(db,m.id);
  const known=!!pool&&pool.quota_tokens!==null&&pool.quota_tokens!==undefined;
  const used=usedBy.get(m.id)||0;
  const remaining=known?pool.quota_tokens:null;
  return {m,pool,known,used,remaining,
   total:known?remaining+used:null};});
 // Totals sum known quota only, deduped by pool id so a shared pool's
 // remaining is never counted twice (used still sums per model).
 const byPool=new Map();
 for(const e of entries)if(e.known){
  const g=byPool.get(e.pool.id)||{remaining:e.remaining,used:0};
  g.used+=e.used;byPool.set(e.pool.id,g);}
 let totalKnown=0,usedTotal=0,remainingTotal=0;
 for(const g of byPool.values()){
  remainingTotal+=g.remaining;usedTotal+=g.used;
  totalKnown+=g.remaining+g.used;}
 const unknown=entries.filter(e=>!e.known).length;
 // Rank eligible models first (strategy/manual order), then the rest by
 // score — an exhausted or $0-blocked model never headlines the budget.
 const rankOpts={strategy,nowMs,expiresFor:m=>poolFor(db,m.id)?.expires_at||null};
 const ranked=[...rankModels(db,entries.filter(e=>eligible(db,e.m,nowMs)).map(e=>e.m),rankOpts),
  ...rankModels(db,entries.filter(e=>!eligible(db,e.m,nowMs)).map(e=>e.m),rankOpts)];
 const rankOf=new Map(ranked.map((m,i)=>[m.id,{rank:i+1,score:round2(m._score)}]));
 const models=entries.map(e=>({
   id:e.m.id,display_name:e.m.display_name,provider:e.m.provider_id,
   capacity_class:GW.effectiveClass(e.m),modality:modalityOf(e.m),modalities:modalitiesOf(e.m),
   quota_total:e.total,quota_used:e.used,quota_remaining:e.remaining,
   quota_known:e.known,reset_at:e.pool?.reset_at||null,
   expires_at:e.pool?.expires_at||null,
   reliability:num(e.m.reliability),speed:num(e.m.speed),
   quality:num(e.m.quality),
   score:rankOf.get(e.m.id).score,rank:rankOf.get(e.m.id).rank,
   enabled:!!e.m.enabled}))
  .sort((a,b)=>a.rank-b.rank);
 const budget={total_known:totalKnown,used:usedTotal,remaining:remainingTotal,
  pct_remaining:totalKnown>0?round2(remainingTotal/totalKnown*100):null,
  unknown_quota_count:unknown,
  basis:'Known quota only. A capacity pool\'s quota_tokens is the remaining '+
   'balance (owner-stated when the pool was created, decremented by the Hub '+
   'as it consumes); quota_used is measured usage_ledger tokens per model; '+
   'quota_total = remaining + used. Totals are deduped by capacity pool and '+
   'exclude '+unknown+' approved model(s) whose quota is unknown — unknown '+
   'is never counted as zero or invented.',
  models};
 // Pressure
 const since=new Date(nowMs-30*60*1000).toISOString();
 const failures=db.prepare(
  "SELECT * FROM request_attempts WHERE status='error' AND at>? ORDER BY at DESC")
  .all(since);
 const open=openCircuits(db,nowMs);
 const exhausted=approved.filter(m=>m.enabled&&quotaExhausted(db,m,nowMs)).length;
 const penalties=[
  ...failures.map(f=>({provider:f.provider,model_id:f.model_id,kind:'failure',
    detail:String(f.detail||'').slice(0,200),at:f.at})),
  ...open.map(c=>({provider:c.provider,model_id:null,kind:'circuit_open',
    detail:'Circuit breaker open after '+c.failures+' failure(s); probes resume '+
     (c.opened_until||'soon'),
    at:c.last||new Date(nowMs).toISOString()}))]
  .sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,20);
 const pressure={active:failures.length+open.length,
  failures_30m:failures.length,cooldowns:open.length+exhausted,
  penalties,circuits:open};
 return {modalities,budget,strategy,chains:listChains(db),pressure,
  queue:queue(db,{nowMs})};}

module.exports={MODALITIES,MODALITY_IDS,RESERVED_CHAINS,STRATEGY_PRESETS,
 STRATEGY_NAMES,modalityOf,poolFor,quotaExhausted,circuits,openCircuits,
 circuitOpen,eligible,healthStatus,RED_TTL_MS,GREEN_TTL_MS,getStrategy,setStrategy,score,rankModels,
 listChains,getChain,createChain,updateChain,deleteChain,hero,freeRankOf,modalitiesOf,chatIncompatible,modelCooldowns,modelCooldownUntil,demoteModel,modelHealth,healthOf,healthNotifications,setModelHealth,roleOf,curatedScore,curated,modelOverrides,inferModality,normalizeModality,
 SWITCH_REASONS,getSwitches,recordSwitch,queue,
 _id:()=>crypto.randomUUID()};
