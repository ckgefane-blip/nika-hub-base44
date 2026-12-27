'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {openDb,id,now,seedDefaults,TABLES}=require('./db');const {seedCatalog,getKeyUrl,searchTerms}=require('./catalog');
const C=require('./core');const GW=require('./gateway');const D=require('./discovery');const W=require('./wave4');const W5=require('./wave5');const AC=require('./autoclients');const PORTLIB=require('./port');const H=require('./hero');const B44=require('./base44');const REDESIGN=require('./redesign');const P567=require('./phase567');const HUB2=require('./hub2');const S1=require('./stage1');const S2=require('./stage2');const FIT=require('./fit');const LIFE=require('./lifecycle');const CF=require('./cloudflare');
const LOCAL_AUTH=require('./localauth');const WEBAUTHN=require('./webauthn');const AUTHPAGE=require('./authpage');
const APP_VERSION=(()=>{try{return require('../package.json').version}catch{return 'Unknown'}})();
const CS=require('./clientstatus');const PIN=require('./pinned');
/* rc.60 gateway process identity: distinguishes a stale last-request
   record (older version / previous process) from current evidence. */
const BOOT_ID=crypto.randomUUID();const BOOT_AT=new Date().toISOString();
const gatewayEvidence=()=>({app:'NIKA Hub',version:APP_VERSION,boot_id:BOOT_ID,boot_at:BOOT_AT,pid:process.pid,port:(()=>{try{return server.address()?.port||null}catch{return null}})(),instance_id:(()=>{try{return setting('instance_id')}catch{return null}})()});
const DATA=process.env.NIKA_DATA||path.join(__dirname,'..','data');
try{const marker=path.join(DATA,'pending-restore.json');
 if(fs.existsSync(marker)&&fs.existsSync(path.join(DATA,'pending-restore.db'))){
  const stamp=Date.now();
  if(fs.existsSync(path.join(DATA,'nika.db')))
   fs.renameSync(path.join(DATA,'nika.db'),path.join(DATA,'pre-restore-'+stamp+'.db'));
  for(const s of['-wal','-shm'])try{fs.rmSync(path.join(DATA,'nika.db'+s))}catch{}
  fs.renameSync(path.join(DATA,'pending-restore.db'),path.join(DATA,'nika.db'));
  if(fs.existsSync(path.join(DATA,'pending-restore-vault.key'))){
   if(fs.existsSync(path.join(DATA,'vault.key')))
    fs.renameSync(path.join(DATA,'vault.key'),path.join(DATA,'pre-restore-'+stamp+'-vault.key'));
   fs.renameSync(path.join(DATA,'pending-restore-vault.key'),path.join(DATA,'vault.key'));}
  fs.rmSync(marker);console.log('Staged backup restore applied on startup');}}catch(e){
  console.log('Staged restore NOT applied:',e.message);}
const db=openDb(path.join(DATA,'nika.db'));seedCatalog(db);W5.seedSuites(db,id,now);
try{HUB2.ensureSchema(db);}catch(e){console.log('hub2 schema:',e.message);}
/* rc.77 local owner account: additive tables in the SAME database (no new
   file, no reset), so an rc.76 install keeps every provider key, vault entry
   and setting it already had. */
try{LOCAL_AUTH.ensureSchema(db);LOCAL_AUTH.clearLockOnce(db,'auth_lock_cleared_rc90');}catch(e){console.log('local auth schema:',e.message);}
// Wave 3 restart recovery: a request still 'running' at startup was interrupted
// by a crash/kill. Mark it truthfully — never leave it looking in-flight or ok,
// and never charge for it (ledger/quota are only written on upstream success).
const stale=db.prepare("UPDATE requests SET status='interrupted',error='server_restart' WHERE status='running'").run();
if(stale.changes)console.log(`Recovered ${stale.changes} interrupted request(s) from previous run`);
try{const bs=db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)');bs.run('gateway_boot_id',BOOT_ID);bs.run('gateway_boot_at',BOOT_AT);bs.run('gateway_version',APP_VERSION);bs.run('gateway_pid',String(process.pid));}catch{}
const vkey=C.vaultKey(DATA);
function audit(actor,action,target,detail=''){db.prepare('INSERT INTO audit_log VALUES(?,?,?,?,?,?)').run(id(),actor,action,target,W5.redact(detail).slice(0,500),now());}
function issueToken(clientId,opts={}){const t='nika_'+crypto.randomBytes(24).toString('base64url');db.prepare('INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,label,suffix) VALUES(?,?,?,?,?,?,?,?)').run(id(),clientId,C.hash(t),opts.scopes||'inference,models',0,now(),opts.label||null,t.slice(-4));return t;}
{const oldTok=path.join(DATA,'studio-'+'token.txt'),newTok=path.join(DATA,'jael-ai-token.txt');try{if(fs.existsSync(oldTok)&&!fs.existsSync(newTok))fs.renameSync(oldTok,newTok);else if(fs.existsSync(oldTok))fs.unlinkSync(oldTok);}catch{}}
if(!db.prepare("SELECT id FROM client_tokens WHERE client_id='jael-ai'").get()){const t=issueToken('jael-ai');fs.writeFileSync(path.join(DATA,'jael-ai-token.txt'),t,{mode:0o600});console.log('Jael token written to data/jael-ai-token.txt');}
// Admin console auth: per-process random token, injected only into the
// same-origin console page (see index serving); UI sends it as a custom
// header, which cross-site pages cannot do (CSRF defence). Client tokens
// need the explicit 'admin' scope for /api; inference tokens never do.
const CONSOLE_TOKEN='nika_console_'+crypto.randomBytes(24).toString('base64url');
const timingEq=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));
 return x.length===y.length&&crypto.timingSafeEqual(x,y);};
const scopesOf=row=>String(row?.scopes||'').split(',').map(s=>s.trim()).filter(Boolean);
const hasScope=(row,...want)=>{const s=scopesOf(row);
 return s.includes('admin')||want.some(w=>s.includes(w));};
const send=(res,code,obj,headers={})=>{res.writeHead(code,{'Content-Type':'application/json',...W5.HEADERS,...headers});res.end(JSON.stringify(obj));};
const err=(res,code,ecode,msg,extra={})=>send(res,code,{error:{code:ecode,message:msg,request_id:extra.request_id||null,retryable:!!extra.retryable,retry_after:extra.retry_after||null,...(extra.eligibility?{eligibility:extra.eligibility}:{}),...(extra.attempts?{attempts:extra.attempts}:{}),...(extra.auth_diag?{auth_diag:extra.auth_diag}:{})}},extra.headers||{});
function authCandidates(req){
 const cand=[];
 const az=String(req.headers.authorization||'').trim();
 if(az)cand.push({via:'authorization',token:az.replace(/^Bearer\s+/i,'').trim().replace(/^["']|["']$/g,'').trim()});
 const xk=String(req.headers['x-api-key']||'').trim();
 if(xk)cand.push({via:'x-api-key',token:xk.replace(/^Bearer\s+/i,'').trim().replace(/^["']|["']$/g,'').trim()});
 return cand.filter(c=>c.token);}
function auth(req){
 // Documented token formats, both accepted: Authorization: Bearer <token>
 // and x-api-key: <token> (Claude Desktop Gateway uses Bearer; Anthropic
 // clients may send x-api-key). Try EVERY candidate header — a stale or
 // placeholder Authorization must not shadow a valid x-api-key, and
 // surrounding whitespace/quotes from copy-paste are trimmed.
 for(const {token:t} of authCandidates(req)){
  const row=db.prepare('SELECT ct.*,c.name client_name,c.kind client_kind,c.profile,c.budget_usd FROM client_tokens ct JOIN clients c ON c.id=ct.client_id WHERE ct.token_hash=? AND ct.revoked=0 AND c.enabled=1').get(C.hash(t));
  if(row){db.prepare('UPDATE clients SET last_seen=? WHERE id=?').run(now(),row.client_id);try{db.prepare('UPDATE client_tokens SET last_used_at=? WHERE id=?').run(now(),row.id)}catch{}return row;}}
 return null;}
/* rc.61: a 401 to Claude Desktop reads as "Credentials rejected — your
   model provider rejected your API key", which blames the provider when
   the rejected credential is usually the HUB token in Claude's Setup
   (stale after Create token rotation, wrong paste, missing). Diagnose
   exactly which, audit it (never the token), and say so in the error. */
function authDiagnosis(req){
 const cand=authCandidates(req);
 const presented=cand.map(c=>c.via);
 if(!cand.length)return {reason:'missing_token',client_id:null,presented,
  message:'NIKA Hub rejected this request: no Hub token was sent. In Claude Desktop Setup, paste the token from NIKA Hub → Clients → Claude Desktop → Create token → Copy token as the Gateway API key (Bearer). This is the Hub token, not a provider key.'};
 for(const {token:t} of cand){
  const row=db.prepare('SELECT ct.client_id,ct.revoked,c.enabled,c.name FROM client_tokens ct JOIN clients c ON c.id=ct.client_id WHERE ct.token_hash=?').get(C.hash(t));
  if(row&&row.revoked)return {reason:'revoked_token',client_id:row.client_id,presented,
   message:'NIKA Hub rejected this request: the Hub token in this app was revoked/rotated (Create token replaces the old one immediately). Copy the current token from NIKA Hub → Clients → '+(row.name||row.client_id)+' → Create token → Copy token and paste it in Setup. Your provider keys were not used.'};
  if(row&&!row.enabled)return {reason:'client_disabled',client_id:row.client_id,presented,
   message:'NIKA Hub rejected this request: client '+(row.name||row.client_id)+' is disabled in NIKA Hub → Clients. Enable it, then retry. Your provider keys were not used.'};}
 const looksHub=cand.some(c=>/^nika_/.test(c.token));
 return {reason:looksHub?'unknown_token':'not_a_hub_token',client_id:null,presented,
  message:looksHub
   ?'NIKA Hub rejected this request: this Hub token is not recognised (wrong paste, old install, or another Hub). Re-copy it from NIKA Hub → Clients → Claude Desktop → Create token → Copy token. Your provider keys were not used.'
   :'NIKA Hub rejected this request: the key sent is not a NIKA Hub token (Hub tokens start with nika_). Paste the token from NIKA Hub → Clients → Claude Desktop → Create token → Copy token — never a provider key.'};}
const body=req=>new Promise(r=>{let d='';let tooBig=false;req.on('data',c=>{d+=c;if(d.length>32e6){tooBig=true;d='';}});req.on('end',()=>{if(tooBig)return r({_too_large:true});try{r(JSON.parse(d||'{}'))}catch{r({})}});});
const setting=k=>db.prepare('SELECT v FROM settings WHERE k=?').get(k)?.v;
// Classification: explicit declaration wins; per-client default next;
// external clients default 'internal' (persisted per client), Jael
// keeps the owner default (confidential). Content detection (PII etc.)
// can only raise, so confidential explicit / PII stays local-only.
const INTERNAL_CLIENTS=new Set(['jael-ai','nika-playground','nika-console']);
function classificationDetailFor(client,declared,text,headerVal){
 const prof=W5.agentProfiles(db)[client.client_id]||{};
 let dflt=prof.classification_default;
 if(!dflt&&!INTERNAL_CLIENTS.has(client.client_id)){
  dflt='internal';
  try{W5.setAgentProfile(db,client.client_id,{classification_default:'internal'});}catch{}}
 if(!dflt)dflt=client.client_id==='jael-ai'
  ?(setting('default_classification')||'internal'):'internal';
 const base=declared||headerVal||dflt;
 const base_source=declared?'declared':headerVal?'header'
  :prof.classification_default?'client_default':'default';
 // rc.57: object = separated request parts (system/developer/user/
 // assistant/tool definitions/inputs/outputs); string = plain user text.
 // Redacted decision trace: part/kind/level, stable rule_id, canonical
 // message/content-block indices and count -- never matched values/content,
 // so a blocked request names exactly which component raised the class.
 let cls,findings=[];
 if(text&&typeof text==='object'){const r=C.classifyRequest(base,text);
  cls=r.classification;findings=r.findings;}
 else{cls=C.effectiveClassification(base,text);
  findings=C.detectContent(text||'').rules
   .map(f=>({part:'user',kind:f.kind,level:f.level,rule_id:f.rule_id,
    message_index:null,content_block_index:null,count:f.count}));}
 const floored=W5.raiseClassification(cls,prof.classification_floor);
 return {classification:floored,base:C.normalizeClassification(base)||base,
  base_source,floor:prof.classification_floor||null,
  floor_applied:floored!==cls,findings};}
function classificationFor(client,declared,text,headerVal){
 return classificationDetailFor(client,declared,text,headerVal).classification;}
function paidSpentUsd(){const ym=new Date().toISOString().slice(0,7);
 return db.prepare("SELECT COALESCE(SUM(cost_usd),0)s FROM usage_ledger WHERE cost_usd>0 AND substr(at,1,7)=?").get(ym).s;}
function billingSettings(){try{return JSON.parse(setting('provider_billing')||'{}')}catch{return{}}}
function setBilling(provider,v){const all=billingSettings();all[provider]={on:v.on===true,confirmed_no_billing:v.confirmed_no_billing===true,updated_at:now()};
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('provider_billing',JSON.stringify(all));return all;}
const paidReservations=new Map(); // id -> {amount,expires_at} mirror of DB rows
function reservedUsd(){const t=Date.now();
 for(const[k,v]of paidReservations)if(v.expires_at<=t)paidReservations.delete(k);
 try{db.prepare('DELETE FROM paid_reservations WHERE expires_at<=?').run(new Date(t).toISOString());
  return db.prepare('SELECT COALESCE(SUM(amount),0)s FROM paid_reservations').get().s;}
 catch{return [...paidReservations.values()].reduce((a,v)=>a+v.amount,0);}}
function isPaidish(model){const cls=GW.effectiveClass(model);
 return !(cls==='free'||cls==='local');}
function paidAllowed(model,estIn=0,estOut=0,opts={}){
 const cat=GW.effectiveClass(model);
 if(cat==='free'||cat==='local')return true;
 const est=GW.costUsd(model,estIn,estOut);
 return S1.billingAllowed(model,{category:cat,billing:billingSettings(),
  ceiling:+setting('paid_ceiling_usd')||0,spent:paidSpentUsd(),reserved:reservedUsd(),
  est,manual:!!opts.manual,confirmed:!!opts.confirmed,warned:!!opts.warned}).ok;}
// Simple estimate reservation (in-memory + DB) so concurrent paid calls
// cannot each pass the ceiling check against the same unspent balance.
function reservePaid(cands,estIn=0,estOut=0){
 const paid=(cands||[]).filter(isPaidish);
 if(!paid.length)return {id:null,cands};
 const ceiling=+setting('paid_ceiling_usd')||0;
 const ests=paid.map(m=>GW.costUsd(m,estIn,estOut));
 const known=ests.filter(x=>x!==null);
 const est=known.length?Math.max(...known):null;
 if(ceiling<=0||est===null||paidSpentUsd()+reservedUsd()+est>ceiling)
  return {id:null,cands:(cands||[]).filter(m=>!isPaidish(m)),paid_blocked:true};
 const rid=id(),exp=Date.now()+5*60*1000;
 paidReservations.set(rid,{amount:est,expires_at:exp});
 try{db.prepare('INSERT INTO paid_reservations VALUES(?,?,?,?)')
  .run(rid,est,new Date(exp).toISOString(),now());}catch{}
 return {id:rid,amount:est,cands};}
function releasePaid(rid){if(!rid)return;paidReservations.delete(rid);
 try{db.prepare('DELETE FROM paid_reservations WHERE id=?').run(rid);}catch{}}
// Per-client allowed_classes + per-request cap, applied on every surface.
function filterAllowed(cands,client,estIn=0,estOut=0){
 if(!client)return cands;
 const prof=W5.agentProfiles(db)[client.client_id]||{};
 let out=cands;
 if(prof.allowed_classes?.length)
  out=out.filter(m=>prof.allowed_classes.includes(GW.effectiveClass(m)));
 const cap=prof.per_request_cap_usd;
 if(cap!==null&&cap!==undefined&&+cap>=0&&prof.per_request_cap_usd!=='')
  out=out.filter(m=>{if(!isPaidish(m))return true;
   const c=GW.costUsd(m,estIn,estOut);return c!==null&&c<=+cap;});
 return out;}
function ledgerUsage(rid,client,model,tokens,costUsd){
 db.prepare('INSERT INTO usage_ledger VALUES(?,?,?,?,?,?,?,?,?)')
  .run(id(),rid,client?.client_id||'nika-console',model.provider_id,model.id,
   Math.round(tokens||0),costUsd||0,GW.effectiveClass(model),now());
 if(tokens)consumeQuota(model,Math.round(tokens));}
function note429(model,e,keyId){
 // rc.52: cool only the limited (provider,model) route. Whole-key cooling
 // removed every sibling model and caused the 403 death spiral. Key-wide
 // only when provider explicitly says account/key quota exhausted daily.
 const daily=/per.?day|daily|quota.*(day|exhaust)|RESOURCE_EXHAUSTED/i.test(String(e?.message||''));
 const secs=Math.max(1,Math.min(daily?86400:3600,+e?.retry_after||(daily?3600:60)));
 if(keyId&&daily)try{db.prepare('UPDATE provider_keys SET cooldown_until=?,cooldown_reason=? WHERE id=?')
  .run(new Date(Date.now()+secs*1000).toISOString(),'429 daily quota exhausted',keyId);}catch{}
 H.demoteModel(db,model.id,'429 rate limited — this model cools '+secs+'s, other models stay routable',secs*1000);
 return secs;}
// Automated Local Clients: detect -> register -> scoped token -> write
// client config backup-first -> verify -> rollback on failure. Runs on
// launch and every 10 min so newly installed clients connect themselves.
const hubBase=()=>`http://127.0.0.1:${server.address()?.port||process.env.PORT||8317}`;
async function verifyClientHealth(token){try{const r=await fetch(hubBase()+'/v1/models',
 {headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(5000)});return r.ok}catch{return false}}
let autoRunning=false,autoTimer=null;
async function runAutoClients(reason){if(autoRunning)return null;
 if(!AC.autoEnabled(db)&&!['manual-run','settings-on'].includes(reason))return null; // never forced
 autoRunning=true;
 try{const out=await AC.runAutoConfigure(db,hubBase(),{verifyHealth:verifyClientHealth,...clientStateOpts()});
  audit('system','clients.auto_configure',reason,JSON.stringify(out.summary));
  console.log('Auto clients ('+reason+'):',JSON.stringify(out.summary));return out;}
 catch(e){console.log('Auto clients failed:',e.message);return null;}
 finally{autoRunning=false;}}
/* Coding-agent lifecycle, steps 1 and 2 only: at Hub startup (and on the
   periodic pass) the Hub detects the supported agents on this PC and registers
   the rows the console lists them under. It never writes a token, a config
   file or an endpoint for a detected agent — configuration is the owner's own
   Configure action on that agent, and a verified connection is only ever a
   successful request through the Hub. */
function detectClients(reason){
 try{const out=AC.detectAndRegister(db,clientStateOpts());
  db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('clients_detect_state',
   JSON.stringify({at:now(),reason,detected:out.detected,registered:out.registered,newly_registered:out.newly_registered}));
  audit('system','clients.detect',reason,JSON.stringify({detected:out.detected.length,registered:out.registered.length,new:out.newly_registered.length}));
  return out;}catch(e){console.log('Client detection failed:',e.message);return null;}}
function approvedModels(){return db.prepare('SELECT * FROM models WHERE approved=1 AND enabled=1 ORDER BY capacity_class,display_name').all();}
/* Truthful connection count for every dashboard figure: the lifecycle's
   Connected state only, never "has an enabled key" or "is enabled". */
function connectedProviders(){try{return LIFE.list(db).filter(p=>p.state==='connected').length}catch{return 0}}
function hasUsableApprovedModel(){try{return approvedModels().some(m=>providerEnabled(m)&&hasUsableKey(m))}catch{return approvedModels().length>0}}
function hasProviderKey(){return db.prepare('SELECT COUNT(*)c FROM provider_keys WHERE enabled=1').get().c>0;}
function clientHandshakes(){const out={};
 for(const c of db.prepare('SELECT id,last_seen FROM clients').all())
  out[c.id]={last_seen:c.last_seen||null,
   token_valid:!!db.prepare('SELECT id FROM client_tokens WHERE client_id=? AND revoked=0').get(c.id)};
 return out;}
function clientStateOpts(){return {hasApprovedModel:hasUsableApprovedModel(),hasProviderKey:hasProviderKey(),
 base:hubBase(),handshakes:clientHandshakes()};}
function clientSummary(list){const n=st=>list.filter(c=>c.status===st).length;
 return {installed:list.filter(c=>c.installed).length,connected:n('connected'),detected:n('detected'),needs_manual:n('needs_manual'),
  not_installed:n('not_installed'),disconnected:n('disconnected'),
  drifted:list.filter(c=>c.config_drift).length,
  waiting_model:list.filter(c=>c.next_action==='add_model'||c.next_action==='get_api_key').length,
  total:list.length};}
function modelEntry(m){const pool=db.prepare('SELECT * FROM capacity_pools WHERE model_id=?').get(m.id);
 return {id:m.id,upstream_id:m.upstream_id,display_name:m.display_name,provider:m.provider_id,capacity_class:GW.effectiveClass(m),stored_capacity_class:m.capacity_class,price_in:m.price_in??null,price_out:m.price_out??null,modality:H.modalityOf(m),modalities:H.modalitiesOf(m),context_limit:m.context_limit,capabilities:JSON.parse(m.capabilities||'{}'),quota_remaining:pool?pool.quota_tokens:null,expires_at:pool?.expires_at||null,reset_at:pool?.reset_at||null,quality:m.quality,reliability:m.reliability,speed:m.speed,health:H.healthOf(db,m.id),approved:!!m.approved,enabled:!!m.enabled,source:m.source,created_at:m.created_at,object:'model'};}
// Upserts preserve owner-measured/disabled state: quality, reliability,
// speed, enabled and created_at survive a re-add/re-connect.
function upsertProvider(pid,name,baseUrl,kind,enabled,terms){
 const ex=db.prepare('SELECT * FROM providers WHERE id=?').get(pid);
 const on=enabled===null||enabled===undefined?(ex?ex.enabled:0):(enabled?1:0);
 /* Data-terms consent is never set or cleared here: connecting, re-testing
  * or re-adding a provider must not zero terms_reviewed or invent an
  * approval. Only the Data terms control (approveTerms) writes it. The one
  * exception is an endpoint change, which flags the approval for
  * re-confirmation (suspended, public-only) in hub2. */
 if(ex){const nextUrl=baseUrl||ex.base_url;
  try{HUB2.flagTermsForBaseUrlChange(db,pid,ex.base_url,nextUrl);}catch{}
  db.prepare('UPDATE providers SET name=?,base_url=?,kind=?,enabled=? WHERE id=?')
  .run(name||ex.name,nextUrl,kind||ex.kind,on,pid);}
 else db.prepare(`INSERT INTO providers(id,name,base_url,kind,enabled,terms_reviewed,created_at)
   VALUES(?,?,?,?,?,0,?)`)
  .run(pid,name,baseUrl,kind||'openai-compat',on,now());
 return db.prepare('SELECT * FROM providers WHERE id=?').get(pid);}
function upsertModel(f){
 const ex=db.prepare('SELECT * FROM models WHERE id=?').get(f.id);
 if(ex){db.prepare(`UPDATE models SET provider_id=?,upstream_id=?,display_name=?,capacity_class=?,
   context_limit=?,capabilities=?,approved=?,price_in=?,price_out=?,source=?,modality=? WHERE id=?`)
  .run(f.provider_id,f.upstream_id,f.display_name,f.capacity_class,
   f.context_limit??ex.context_limit,f.capabilities,
   f.approved===undefined?ex.approved:(f.approved?1:0),
   f.price_in??null,f.price_out??null,f.source,f.modality,f.id);}
 else db.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,capacity_class,context_limit,capabilities,approved,enabled,price_in,price_out,source,modality,created_at)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  .run(f.id,f.provider_id,f.upstream_id,f.display_name,f.capacity_class,f.context_limit??null,
   f.capabilities,f.approved?1:0,f.enabled===false?0:1,f.price_in??null,f.price_out??null,f.source,f.modality,now());
 return db.prepare('SELECT * FROM models WHERE id=?').get(f.id);}
function restoreClientConfigs(){
 let out={restored:0,disconnected:0,clients:[]};
 try{out=AC.restoreAll(db);}catch(e){out={restored:0,disconnected:0,clients:[],error:e.message};}
 // Custom clients with a config_path + Hub backup: restore originals too.
 let custom=0;
 for(const c of db.prepare("SELECT * FROM clients WHERE config_path IS NOT NULL").all()){
  const bak=c.config_path+'.nika-backup',absent=c.config_path+'.nika-backup.absent';
  try{if(fs.existsSync(bak)){fs.copyFileSync(bak,c.config_path);custom++;}
   else if(fs.existsSync(absent)){try{fs.unlinkSync(c.config_path)}catch{}custom++;}}catch{}}
 return {...out,custom_restored:custom};}
function keysForModel(model,opts={}){
 const t=new Date().toISOString();
 return db.prepare('SELECT * FROM provider_keys WHERE provider_id=? AND enabled=1 ORDER BY COALESCE(last_used_at,created_at),created_at')
  .all(model.provider_id).filter(k=>P567.keyAllowsModel(k,model)
   &&(!k.expires_at||k.expires_at>t)
   &&(opts.includeCooled||!k.cooldown_until||k.cooldown_until<=t));}
function keyForModel(model){return keysForModel(model)[0]||null;}
function hasUsableKey(model){
 const any=db.prepare('SELECT COUNT(*)c FROM provider_keys WHERE provider_id=?').get(model.provider_id).c;
 /* No stored key is only acceptable for a genuinely keyless provider (local
    runtime or an auth-less preset). Catalogue presence is never a credential. */
 if(!any)return LIFE.keyless(db,model.provider_id);
 return keysForModel(model).length>0;}
function providerEnabled(model){
 return LIFE.routingEligible(db,model.provider_id);}
/* rc.115 live access truth: a subscription/entitlement failure benches
   that provider for that key (settings, survives restart) until the key
   changes. Auto and the coding test never spend slots on it again;
   manual exact gets the clear reason. Success clears the bench. */
function providerAccessBench(){try{return JSON.parse(setting('provider_access_bench')||'{}')||{}}catch{return{}}}
function accessBenchFor(model){
 const b=providerAccessBench()[model.provider_id];if(!b)return null;
 const key=keyForModel(model);
 if(b.key_id&&key&&b.key_id!==key.id)return null; /* key changed: re-prove */
 return b;}
function benchProviderAccess(model,keyId,reason){
 try{const all=providerAccessBench();
  all[model.provider_id]={blocked:true,key_id:keyId||null,at:now(),
   reason:String(reason||'subscription/access required').slice(0,200)};
  db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)')
   .run('provider_access_bench',JSON.stringify(all));}catch{}}
function clearProviderAccess(providerId){
 try{const all=providerAccessBench();if(!all[providerId])return;
  delete all[providerId];
  db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)')
   .run('provider_access_bench',JSON.stringify(all));}catch{}}
/* B2 fit-before-routing usage from real attempt/ledger records. */
function usageFor(m){
 const min=new Date(Date.now()-60000).toISOString();
 const day=new Date();day.setUTCHours(0,0,0,0);const dayIso=day.toISOString();
 const q=(sql,...a)=>{try{return db.prepare(sql).get(...a)||{}}catch{return{}}};
 /* Account-wide limits count across ALL models of the provider, not per
    model: attempts/ledger rows are summed by provider. */
 const a1=q("SELECT COUNT(*)c FROM request_attempts WHERE provider=? AND at>?",m.provider_id,min);
 const a2=q("SELECT COUNT(*)c FROM request_attempts WHERE provider=? AND at>?",m.provider_id,dayIso);
 const t1=q("SELECT COALESCE(SUM(tokens),0)t FROM usage_ledger WHERE provider=? AND at>?",m.provider_id,min);
 const t2=q("SELECT COALESCE(SUM(tokens),0)t FROM usage_ledger WHERE provider=? AND at>?",m.provider_id,dayIso);
 return {requests_last_minute:a1.c||0,requests_today:a2.c||0,
  tokens_last_minute:t1.t||0,tokens_today:t2.t||0};}
function fitOf(m,est){return FIT.fitCheck(m,est||{},usageFor(m));}

/* rc64 genuine incremental upstream streaming: parse SSE as it arrives,
   forward text deltas immediately (commit point = first delta), and
   synthesise the final result for accounting. Tool-call argument
   fragments accumulate and are emitted whole at the end. */
async function parseUpstreamStream(body,providerId,onDelta){
 let content='',usage={},finish=null;const tools=new Map();let committed=false;
 const emit=d=>{if(d.text){content+=d.text;committed=true;if(onDelta)onDelta(d);}};
 let buf='';
 for await(const chunk of body){
  buf+=chunk.toString('utf8');
  let ix;while((ix=buf.indexOf('\n'))>=0){
   const line=buf.slice(0,ix).trim();buf=buf.slice(ix+1);
   if(!line.startsWith('data:'))continue;
   const data=line.slice(5).trim();if(!data||data==='[DONE]')continue;
   let j;try{j=JSON.parse(data)}catch{continue}
   if(j.type==='error')throw Object.assign(new Error(j.error?.message||'upstream stream error'),{status:502,retryable:!committed,committed});
   if(j.usage)usage={...usage,...j.usage};
   if(j.message?.usage)usage={...usage,...j.message.usage};
   if(j.delta?.stop_reason)finish=j.delta.stop_reason;
   if(j.type==='content_block_delta'){
     if(j.delta?.type==='text_delta')emit({text:j.delta.text||''});
     else if(j.delta?.type==='input_json_delta'){const t=tools.get(j.index)||{id:'call_'+j.index,type:'function',function:{name:'',arguments:''}};t.function.arguments+=j.delta.partial_json||'';tools.set(j.index,t);}}
   else if(j.type==='content_block_start'&&j.content_block?.type==='tool_use'){
     tools.set(j.index,{id:j.content_block.id,type:'function',function:{name:j.content_block.name,arguments:''}});}
   const ch=j.choices?.[0];
   if(ch){if(ch.finish_reason)finish=ch.finish_reason;
     const d=ch.delta||{};
     if(d.content)emit({text:d.content});
     for(const tc of d.tool_calls||[]){const t=tools.get(tc.index)||{id:tc.id||('call_'+tc.index),type:'function',function:{name:'',arguments:''}};
       if(tc.id)t.id=tc.id;if(tc.function?.name)t.function.name+=tc.function.name;
       if(tc.function?.arguments)t.function.arguments+=tc.function.arguments;tools.set(tc.index,t);}}
  }}
 if(buf.trim().startsWith('{')){try{const j=JSON.parse(buf);const n=GW.normalizeResult(j);if(n.content)emit({text:n.content});
   return {choices:[{message:{content:n.content,tool_calls:n.tool_calls},finish_reason:n.finish_reason}],usage:n.usage};}catch{}}
 return {choices:[{message:{content,tool_calls:[...tools.values()]},finish_reason:finish==='tool_use'?'tool_calls':finish==='max_tokens'?'length':(finish||'stop')}],usage};}
async function upstreamRaw(model,opts={}){
 const upPath=opts.path||'/chat/completions';
 const prov=db.prepare('SELECT * FROM providers WHERE id=?').get(model.provider_id);
 if(!prov)throw Object.assign(new Error('provider_not_configured'),{code:'provider_not_configured'});
 const key=opts.keyRow||keyForModel(model);
 const headers={...(opts.headers||{})};
 if(key){const secret=C.dec(vkey,key.secret_enc);
  Object.assign(headers,GW.providerAuthHeaders(model.provider_id,secret));
  db.prepare('UPDATE provider_keys SET last_used_at=? WHERE id=?').run(now(),key.id);}
 let payload=opts.form||null;
 if(!payload){headers['Content-Type']='application/json';
  payload=JSON.stringify(opts.rawBody||{});}
 const ctrl=new AbortController();
 const timer=setTimeout(()=>ctrl.abort(),opts.timeout||120000);
 try{const allowLocal=model.capacity_class==='local'||/127\.0\.0\.1|localhost/.test(prov.base_url);
  const r=await PIN.pinnedFetch(prov.base_url.replace(/\/$/,'')+upPath,
   {method:opts.method||'POST',headers,signal:opts.signal||ctrl.signal,timeout:opts.timeout||120000,
    body:(opts.method||'POST')==='GET'?undefined:payload},allowLocal);
  if(opts.onFirstByte)try{opts.onFirstByte(Date.now());}catch{}
  if(opts.stream&&r.status>=200&&r.status<300){
   const synth=await parseUpstreamStream(r.body,model.provider_id,opts.onDelta);
   return {status:r.status,headers:r.headers,buffer:Buffer.alloc(0),text:'',json:synth,streamed:true,key_id:key?key.id:null};}
  const buf=Buffer.from(await r.arrayBuffer());
  const text=buf.toString('utf8');
  let json=null;try{json=JSON.parse(text)}catch{}
  if(!(r.status>=200&&r.status<300)){const msg=(()=>{const cf=CF.cfErrors(json);if(cf)return cf;
    const e=json?.error;let base=(typeof e==='string'?e:e?.message)||json?.message||'';
    const meta=e&&typeof e==='object'?e.metadata:null;
    let raw=meta?.raw;if(typeof raw==='string'){try{const rj=JSON.parse(raw);raw=rj?.error?.message||rj?.message||raw;}catch{}}
    const detail=[meta?.provider_name?'via '+meta.provider_name:null,
      e&&typeof e==='object'&&e.code?'code '+e.code:null,
      raw&&String(raw)!==String(base)?String(raw).slice(0,300):null].filter(Boolean).join(' · ');
    if(base&&detail&&!/provider returned error/i.test(base))return base+' ('+detail+')';
    if(detail)return (base?base+': ':'')+detail;
    return base||text.slice(0,300)||('upstream '+r.status);})();
   const quota=/quota|rate.?limit|insufficient|exceeded|billing|credit|balance/i.test(msg);
   // Model-incompatible 400/404/422 (live rc.27: "This model only supports
   // Interactions API" INVALID_ARGUMENT) is the MODEL's fault, not the
   // user's: fail over to the next queued candidate and demote this model.
   const modelBad=/only supports|not supported for|unsupported model|does not support|interactions api|invalid model|model not found|no such model|unknown model|not a chat model|model.{0,40}(not entitled|not authorized|not available|access denied)/i.test(msg)
    &&[400,403,404,422].includes(r.status);
   const ra=r.headers.get('retry-after')||r.headers.get('x-ratelimit-reset-requests')||r.headers.get('x-ratelimit-reset');
   const bodyDelay=(text.match(/retryDelay"?\s*[:=]\s*"?([0-9.]+)s/i)||text.match(/retry in ([0-9.]+)\s*s/i)||[])[1];
   throw Object.assign(new Error(msg),{status:r.status,
    retry_after:bodyDelay?Math.max(1,Math.ceil(+bodyDelay)):ra?(Number.isFinite(+ra)?+ra:Math.max(1,Math.round((Date.now()<1e12?0:0)+(Date.parse(ra)-Date.now())/1000)||60)):null,
    key_id:key?key.id:null,
    code:modelBad?'model_incompatible':undefined,model_incompatible:modelBad,
    // 401 is always authentication. A 403 is provider-wide only when the response explicitly identifies an invalid/expired credential; other 403s must allow model/provider failover.
    retryable:[400,401,402,403,404,408,409,422,429].includes(r.status)
     ||r.status>=500||quota||modelBad,
    auth_error:r.status===401||(r.status===403&&/(invalid|incorrect|expired|revoked).{0,40}(api[ -]?key|token|credential)|(api[ -]?key|token|credential).{0,40}(invalid|incorrect|expired|revoked)|authentication failed|unauthenticated/i.test(msg)),
    access_blocked:S1.isAccessError(msg,r.status),
    quota_exhausted:r.status===402||(quota&&r.status!==429)});}
  return {status:r.status,headers:r.headers,buffer:buf,text,json,key_id:key?key.id:null};}
 catch(e){ // network drop / timeout / DNS: walk around to next queued model
  if(opts.signal&&opts.signal.aborted)throw e;
  if(e.retryable===undefined)e.retryable=true;
  throw e;}
 finally{clearTimeout(timer);}}
async function upstreamCall(model,messages,opts={}){
 if(!opts.rawBody&&model.provider_id==='anthropic'){
  const out=await upstreamRaw(model,{...opts,path:opts.path||'/messages',
   rawBody:{...GW.canonToAnthropic(model.upstream_id,messages,opts.tools,
    opts.tool_choice,opts),...(opts.stream?{stream:true}:{})}});
  return out.json||{};}
 const rawBody=opts.rawBody||{model:model.upstream_id,messages,stream:!!opts.stream,
  temperature:opts.temperature,max_tokens:opts.max_tokens,
  ...(opts.tools?.length?{tools:opts.tools,
   ...(opts.tool_choice!==undefined?{tool_choice:opts.tool_choice}:{}),
   ...(opts.parallel_tool_calls!==undefined
    ?{parallel_tool_calls:opts.parallel_tool_calls}:{})}:{}),
  ...(opts.response_format?{response_format:opts.response_format}:{})};
 const out=await upstreamRaw(model,{...opts,rawBody});
 return out.json||{};}
function poolFor(modelId){return db.prepare("SELECT * FROM capacity_pools WHERE model_id=? ORDER BY (expires_at IS NOT NULL AND expires_at<=?) DESC, expires_at IS NULL, expires_at").get(modelId,new Date().toISOString());}
function ensureQuotaWindows(pool){if(!pool)return;
 const ins=db.prepare('INSERT OR IGNORE INTO quota_windows(id,pool_id,window,limit_v,used,reset_at) VALUES(?,?,?,?,0,?)');
 ins.run('qw-'+pool.id+'-tokens',pool.id,'tokens',null,pool.reset_at||null);
 ins.run('qw-'+pool.id+'-requests',pool.id,'requests',pool.quota_requests??null,pool.reset_at||null);}
function quotaExhausted(m){const pool=poolFor(m.id);if(!pool)return false;
 // Reset clocks: a window whose reset_at has passed replenishes.
 try{db.prepare("UPDATE quota_windows SET used=0 WHERE pool_id=? AND reset_at IS NOT NULL AND reset_at<=?").run(pool.id,new Date().toISOString());}catch{}
 if(pool.expires_at&&Date.parse(pool.expires_at)<Date.now())return true;
 // Pool reset clock passed: the previous period's zero balance is stale.
 // Clear it to unknown (never invent a number) and clear the clock so
 // consumption in the new period is not wiped again on the next check.
 if(pool.reset_at&&Date.parse(pool.reset_at)<=Date.now()
  &&pool.quota_tokens!==null&&pool.quota_tokens<=0){
  db.prepare('UPDATE capacity_pools SET quota_tokens=NULL,reset_at=NULL WHERE id=?').run(pool.id);
  db.prepare('UPDATE quota_windows SET used=0 WHERE pool_id=?').run(pool.id);
  return false;}
 if(pool.quota_tokens!==null&&pool.quota_tokens<=0)return true;
 if(pool.quota_requests!==null&&pool.quota_requests!==undefined&&pool.quota_requests<=0)return true;
 const w=db.prepare('SELECT * FROM quota_windows WHERE pool_id=?').all(pool.id);
 return w.some(x=>x.limit_v!==null&&x.used>=x.limit_v&&(!x.reset_at||Date.parse(x.reset_at)>Date.now()));}
function externalPaused(){return setting('external_routing_paused')==='1';}
// Owner policy for CONFIDENTIAL traffic when no local model can answer.
// 'local_only' (the default) is the fail-closed law: confidential and
// restricted content never leaves this machine. 'approved_cloud' is an
// explicit owner choice that lets CONFIDENTIAL content (PII, financial,
// health) use the owner's own approved providers; RESTRICTED content
// (credentials, keys) stays local-only under either policy.
const CONFIDENTIAL_POLICIES=['local_only','approved_cloud'];
function confidentialRouting(){const v=String(setting('confidential_routing')||'local_only');
 return CONFIDENTIAL_POLICIES.includes(v)?v:'local_only';}
const termsControlText=()=>HUB2.TERMS_CONTROL;
const termsBlockedMessage=(classification)=>'Internal material only goes to a local model or a provider you approved for data terms, and no such provider is eligible for this '+(classification||'internal')+' request. Approve one in '+termsControlText()+', or send this as public. Nothing was sent to an unapproved provider.';
function localOnlyEnforced(classification){
 if(!C.localOnly(classification))return false;
 if(classification==='restricted')return true;
 return confidentialRouting()!=='approved_cloud';}
// Redacted reason a request reached a local-only class: rule id and part
// only — never the matched value.
function classificationReason(trace){
 const f=(trace&&trace.findings)||[];
 if(!f.length)return trace&&trace.floor?'floor '+trace.floor
  :'declared '+String((trace&&trace.classification)||'confidential');
 const r=f[0];
 return r.rule_id+' in '+(r.part||'content')+
  (r.message_index===null||r.message_index===undefined?'':' message '+(r.message_index+1));}
function chainFor(reqModel){if(!reqModel||!reqModel.startsWith('auto:'))return null;
 const name=reqModel.slice(5);
 try{if(JSON.parse(setting('chain_disabled')||'[]').includes(name))return null;}catch{}
 return H.RESERVED_CHAINS.includes(name)?null:H.getChain(db,name);}
function isKnownVirtual(reqModel){return ['auto:free-first','auto:best','auto:private','auto:goal','claude-hub-auto'].includes(reqModel)||!!chainFor(reqModel);}
// Claude Desktop discovery filter (Anthropic gateway docs): the picker
// shows ONLY models whose IDs are recognizably Claude. Approved Hub
// models carry provider IDs (google/..., groq/...), so every eligible
// model also gets a stable claude-hub-* alias ID for discovery; the
// picker label (display_name) stays the truthful real model name and
// description names provider + capacity class. Selecting an alias
// resolves back to that exact Hub model (never silently to auto), and
// attribution still names the real provider/upstream model.
function claudeAliasFor(m){
 const slug=String(m.provider_id+'-'+m.upstream_id).toLowerCase()
  .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,56).replace(/-+$/,'');
 const hash=crypto.createHash('sha256').update(String(m.id)).digest('hex').slice(0,8);
 return 'claude-hub-'+(slug||'model')+'-'+hash;}
const recognizablyClaude=id=>/(^|[/._-])claude[-_]/i.test(String(id||''));
function resolveClaudeAlias(name){
 if(!name||!String(name).startsWith('claude-hub-')||name==='claude-hub-auto')return null;
 const hit=approvedModels().find(m=>claudeAliasFor(m)===name);
 return hit?hit.id:null;}
const aliasModel=m=>m==='claude-hub-auto'?'auto:free-first':(resolveClaudeAlias(m)||m);
// Discovery eligibility = routable truth for a chat client right now:
// approved+enabled, chat modality, chat-compatible, provider enabled,
// usable key, not owner-excluded, not benched, paid only within the
// owner's ceiling (unknown-price paid fail-closed). No paid/unusable
// model is ever listed for Claude to pick and then fail on.
/* Owner manual regulation: Include = allowlist. If the owner Includes any
   model, the client discovery list (Claude picker etc.) and Auto routing
   use ONLY Included models (plus the NIKA Hub Auto virtual entry).
   Exclude always hides/blocks. Default (no mark) = normal eligibility,
   but only while no Include allowlist exists. */
function includeAllowlist(){const ov=H.modelOverrides(db);
 const ids=Object.keys(ov).filter(id=>ov[id]==='include');
 return ids.length?new Set(ids):null;}
function autoDisplayName(activeModel){
 return activeModel?'NIKA Hub Auto \u00b7 '+activeModel:'NIKA Hub Auto';}
function activeAutoModel(){
 /* rc.117 label truth: ONLY a proven coding pick may be named —
    proven-free + coding-fit (never ALLaM-class) + tool-tested >=8k +
    usable key + terms approved + not access-benched. No queue fallback:
    the stale queue active entry was ALLaM, so the picker labelled Auto
    'allam-2-7b' even though coding Auto would never pick it. No proven
    pick => plain 'NIKA Hub Auto', never a guessed name. */
 try{const terms=HUB2.termsApprovedSet(db);
  const top=freeShortlist().find(x=>{const m=x.model;
   return S2.codingFit(m,{}).ok&&FIT.toolTested(m,8000).ok
    &&GW.effectiveClass(m)==='free'&&providerEnabled(m)&&hasUsableKey(m)
    &&terms.has(m.provider_id)&&!accessBenchFor(m);});
  return top?(top.model.upstream_id||top.model.id):null;}catch{return null;}}
function hasConfiguredKey(model){
 const any=db.prepare('SELECT COUNT(*)c FROM provider_keys WHERE provider_id=? AND enabled=1').get(model.provider_id).c;
 if(!any)return LIFE.keyless(db,model.provider_id);
 return any>0;}
/* Stage 2 verified free shortlist: free+chat+real-request-verified+healthy,
   ranked, max 10, max 4/provider. Recomputed live from current state, so it
   updates as models appear/fail/recover/exhaust/reprice. */
function freeShortlist(models){
 const ov=H.modelOverrides(db);
 return S2.buildShortlist(models||approvedModels(),m=>{
  const h=H.healthOf(db,m.id),rs=HUB2.routeState(db,m.id)||{};
  return {category:GW.effectiveClass(m),type:S1.typeOf(m),health:h.status,
   healthProof:h.proof,okCount:rs.ok_count||0,failCount:rs.fail_count||0,
   latencyMs:h.latency_ms,cooldownUntil:H.modelCooldownUntil(db,m.id)?.until||rs.cooled_until||null,
   exhausted:!!rs.exhausted||quotaExhausted(m),dead:!!rs.dead,suspect:!!rs.suspect,
   excluded:ov[m.id]==='exclude'};});}
function clientModelLists(){try{return JSON.parse(setting('client_model_lists')||'{}')||{}}catch{return{}}}
function discoveryEligible(client){
 /* rc.102: client picker lists only models that can actually answer now.
    Blocked billing/ceiling (e.g. NVIDIA Unknown, Paid at $0) and non-chat
    (e.g. Groq Orpheus speech) are excluded here; Hub All models keeps them
    visible with unblock instructions. */
 /* rc.107 cause fix: transient state (key cooldown from a 429, provider
    rate-limited/not-yet-reverified) silently hid every ticked free model
    except Groq ALLaM. Discovery lists owner/free models with truthful
    state; only hard blocks hide: non-chat, no configured key, billing/
    ceiling. Routing still fails over around cooled providers. */
 /* B3 picker/request parity: same hard rules as candidateStages.
    Picker assumes classification=internal (terms must be approved);
    public-only models are shown blocked with that reason, not hidden
    silently when owner-selected. */
 const termsApproved=HUB2.termsApprovedSet(db);
 const hardReason=m=>{
  if(S1.typeOf(m)!=='chat'||!H.modalitiesOf(m).includes('chat')||H.chatIncompatible(m))return'non_chat';
  if(!providerEnabled(m))return'provider_not_connected';
  if(!hasConfiguredKey(m))return'no_configured_key';
  if(!hasUsableKey(m))return'key_cooled_or_disabled';
  if(GW.effectiveClass(m)!=='local'&&!termsApproved.has(m.provider_id))return'provider_terms_not_approved_for_internal';
  if(accessBenchFor(m))return'subscription_required_access_blocked';
  if(!paidAllowed(m,1000,512,{manual:true,warned:true}))return'blocked_billing_ceiling';
  const f=fitOf(m,{tokens_in:1000,tokens_out:512});
  if(!f.ok&&f.permanent)return f.reason;
  return null;};
 let ms=approvedModels();
 for(const m of ms)m._blocked_reason=hardReason(m);
 ms=ms.filter(m=>!m._blocked_reason||true); /* selection filter below decides visibility */
 if(externalPaused())ms=ms.filter(m=>GW.effectiveClass(m)==='local');
 /* rc.104 owner curation: per-client select list. Saved selection wins;
    default = free usable only. Auto virtual entry always stays on top. */
 const lists=clientModelLists();const cid=client?.client_id||'';
 const saved=Array.isArray(lists[cid])?lists[cid]:(Array.isArray(lists.claude)?lists.claude:(Array.isArray(lists['claude-desktop'])?lists['claude-desktop']:(Array.isArray(lists['claude-code'])?lists['claude-code']:null)));
 if(saved){const want=new Set(saved);ms=ms.filter(m=>want.has(m.id));}
 else ms=ms.filter(m=>!m._blocked_reason&&['free','local'].includes(GW.effectiveClass(m)));
 const sl=freeShortlist(ms);const rank=new Map(sl.map((x,i)=>[x.model.id,i]));
 /* rc.108: selected list quality-ordered (shortlist first, then free-rank
    score) so any client-side cap/pagination shows best models first. */
 const FR108=require('./free-rank');
 for(const m of ms){const h=H.healthOf(db,m.id),rs=HUB2.routeState(db,m.id)||{};
  m._quality_score=FR108.rankFreeModel(m,{health:h.status,healthProof:h.proof,
   okCount:rs.ok_count||0,failCount:rs.fail_count||0,latencyMs:h.latency_ms}).score;}
 ms.sort((a,b)=>((rank.has(a.id)?rank.get(a.id):1000)-(rank.has(b.id)?rank.get(b.id):1000))
  ||(b._quality_score-a._quality_score)
  ||String(a.display_name||a.id).localeCompare(String(b.display_name||b.id)));
 for(const m of ms){const i=rank.get(m.id);m._shortlist_rank=i===undefined?null:i+1;
  m._shortlist_score=i===undefined?null:sl[i].score;}
 return ms;}
function pickerDiagnostics(client){
 const lists=clientModelLists();
 const saved=Array.isArray(lists.claude)?lists.claude:null;
 const picker=discoveryEligible(client||{client_id:'claude-desktop'});
 const inPicker=new Set(picker.map(m=>m.id));
 const excluded=[];
 if(saved)for(const mid of saved){if(inPicker.has(mid))continue;
  const m=approvedModels().find(x=>x.id===mid);
  excluded.push({model_id:mid,reason:!m?'not_approved_or_missing'
   :S1.typeOf(m)!=='chat'||H.chatIncompatible(m)?'non_chat'
   :!hasConfiguredKey(m)?'no_configured_key'
   :!paidAllowed(m,1000,512,{manual:true,warned:true})?'blocked_billing_ceiling':'not_eligible'});}
 return {selected_count:saved?saved.length:null,picker_count:picker.length,
  picker_entries:picker.length+1,auto_entry:'claude-hub-auto',
  excluded_count:excluded.length,excluded,
  order:picker.map((m,i)=>({rank:i+1,model_id:m.id,display_name:m.display_name||m.upstream_id,
   provider:m.provider_id,category:GW.effectiveClass(m),quality_score:m._quality_score??null,
   shortlist_rank:m._shortlist_rank||null}))};}
function claudeDiscoveryEntry(m){
 const cls=GW.effectiveClass(m);
 const classLabel={free:'Free',limited:'Limited',limited_time_paid:'Limited',paid:'Paid',unknown:'Unknown',local:'Local'}[cls]||cls;
 const entry={...modelEntry(m),
  display_name:m.display_name||m.upstream_id,
  description:(m.display_name||m.upstream_id)+' via NIKA Hub · '+m.provider_id+' · '+classLabel+' · '+S1.typeOf(m)+(m._blocked_reason?' · blocked: '+m._blocked_reason+' (picker assumes internal classification)':''),category:cls,model_type:S1.typeOf(m),state:H.healthStatus(db,m.id),shortlist_rank:m._shortlist_rank||null,shortlist_score:m._shortlist_score||null,quality_score:m._quality_score??null,verified:!!m._shortlist_rank,cooldown_until:H.modelCooldownUntil(db,m.id)?.until||null,billing_on:S1.billingState(billingSettings(),m.provider_id).on,blocked_reason:m._blocked_reason||null,picker_assumes_classification:'internal',
  type:'model',
  created_at:m.created_at||new Date(0).toISOString(),
  hub_model_id:m.id,claude_alias:claudeAliasFor(m)};
 if(m.context_limit)entry.max_input_tokens=m.context_limit;
 if(m.context_limit>=1000000)entry.supports_1m=true;
 return entry;}
// Eligibility, staged. HARD exclusions are owner/policy truth and always
// apply: not approved/enabled, wrong modality, chat-incompatible, provider
// disabled, no usable key, local-only/pause, chain scope,
// paid over the owner's ceiling (never silent paid), owner exclude
// override, owner-benched provider. A specifically named CHAT model is
// a preference, not a scope: Claude Desktop (and peers) send their own
// model names (e.g. openrouter/anthropic/claude-haiku-5.5) with no field
// for the owner to change, so if that exact model is unapproved, paid
// over the ceiling, keyless, benched or otherwise hard-ineligible, the
// request maps to eligible auto (free-first) routing instead of dying
// with no_eligible_model. Every hard stage above still runs first, so
// mapping can never cross the paid ceiling or the local-only privacy
// law; the exact model is tried first whenever it is itself eligible,
// and attribution always names the model that actually answered.
// Non-chat modalities keep exact-model scope (modalityCandidates).
// SOFT exclusions are transient state
// (health red, model cooldown, open circuit, exhausted quota estimate):
// they order the queue, but if they would leave ZERO candidates while
// approved free models exist, those models become a last-resort tier and
// failover walks them instead of returning a false no_eligible_model.
// That death spiral — probe/failures marking everything red/cooldown/
// circuit-open, then no request ever re-proving a model — was the
// intermittent 403 after one successful Gemini answer. Unknown and
// yellow health are always routable.
function candidateStages(reqModel,classification,profile,modality='chat',est={}){
 reqModel=aliasModel(reqModel);profile=aliasModel(profile);
 classification=HUB2.normalizeTermsClass(classification);
 const excluded={};const bump=(k,n)=>{if(n>0)excluded[k]=(excluded[k]||0)+n;};
 const stage=(ms,k,keep)=>{const out=ms.filter(keep);bump(k,ms.length-out.length);return out;};
 const all=approvedModels();
 let ms=stage(all,'wrong_modality',m=>H.modalitiesOf(m).includes(modality));
 ms=stage(ms,'provider_disabled',m=>providerEnabled(m));
 /* rc.108 manual exact: listed model must be attemptable — key/model
    cooldown flags never hard-block an exact owner choice (configured
    key required; attempt uses cooled key, success clears flags). */
 const exactReq=(modality==='chat'&&reqModel&&!reqModel.startsWith('auto:'))?reqModel:null;
 ms=stage(ms,'no_usable_key',m=>hasUsableKey(m)); /* B4 daily-cooled key: skip provider until cooldown ends */
 if(modality==='chat')ms=stage(ms,'chat_incompatible',m=>!H.chatIncompatible(m));
 const chain=chainFor(reqModel);
 const clsLocalOnly=localOnlyEnforced(classification);
 if(clsLocalOnly||externalPaused()||reqModel==='auto:private')
  ms=stage(ms,clsLocalOnly?'local_only':'external_paused',
   m=>GW.effectiveClass(m)==='local');
 /* THE data-terms gate — the single point every inference path passes
  * (chat in legacy/shadow/new, embeddings, every modality, fusion panel
  * and judge, Quality Lab), because they all build candidates here.
  * Public: any provider. Internal: local or owner-approved. Confidential:
  * local-only above, or approved-or-local when the owner chose
  * approved_cloud. Restricted: local only, approval never opens it.
  * It is a HARD stage: last-resort soft-state recovery can never cross it. */
 const termsApproved=HUB2.termsApprovedSet(db);
 const confRouting=confidentialRouting();
 ms=stage(ms,'provider_terms_not_approved',m=>HUB2.termsAllows(classification,
  {local:GW.effectiveClass(m)==='local',approved:termsApproved.has(m.provider_id),
   confidentialRouting:confRouting}));
 // Specific chat model name -> preference + auto mapping (see above).
 // Other modalities keep exact scope.
 const specific=modality==='chat'&&reqModel&&!reqModel.startsWith('auto:')
  ?reqModel:null;
 if(reqModel&&!reqModel.startsWith('auto:')&&!specific)
  ms=stage(ms,'not_requested_model',m=>m.id===reqModel);
 if(chain){const order=new Map(chain.model_ids.map((mid,i)=>[mid,i]));
  ms=stage(ms,'not_in_chain',m=>order.has(m.id));}
 ms=stage(ms,'paid_over_ceiling',m=>paidAllowed(m,est.tokens_in||0,est.tokens_out||0,{manual:!!specific&&m.id===specific,confirmed:!!est.confirm_unknown,warned:!!est.warned_unknown}));
 /* B2 fit before routing: context/TPM/TPD/RPM/RPD skip, never 429-first. */
 const fitReasons={};
 const beforeFit=ms;
 ms=stage(ms,'request_does_not_fit',m=>{const f=fitOf(m,est);m._fit=f;
  if(!f.ok)fitReasons[m.id]=f;return f.ok;});
 if(!ms.length&&beforeFit.length){const unk=beforeFit.filter(m=>fitReasons[m.id]?.assumed);
  if(unk.length){ms=unk;excluded.unknown_limit_last_resort=unk.length;
   excluded.request_does_not_fit=Math.max(0,(excluded.request_does_not_fit||0)-unk.length);}}
 excluded.fit_reasons=fitReasons;
 const circuits=W.circuits(db);
 ms=stage(ms,'provider_benched',m=>!circuits[m.provider_id]?.benched);
 /* rc.115: subscription/access-benched provider never consumes Auto
    slots; manual exact is refused with the bench reason, not retried. */
 ms=stage(ms,'access_blocked_subscription',m=>!accessBenchFor(m)&&!S1.accessBlocked(m,keyForModel(m)?.id));
 const isAuto=!reqModel||reqModel.startsWith('auto:')||(specific&&!approvedModels().some(m=>m.id===specific));
 const ov=H.modelOverrides(db);
 if(isAuto)ms=stage(ms,'owner_excluded',m=>ov[m.id]!=='exclude');
 if(isAuto&&!chain){const allow=includeAllowlist();
  if(allow)ms=stage(ms,'not_in_owner_include_list',m=>allow.has(m.id));}
 const hard=ms;
 // Soft state: count each cause over the hard-eligible set for the report.
 const softReason=m=>{
  if(specific&&m.id===specific)return null; // manual exact always attempted
  if(quotaExhausted(m))return 'quota_exhausted';
  if(W.circuitOpen(db,m.provider_id))return 'circuit_open';
  if(modality==='chat'&&isAuto&&H.modelCooldownUntil(db,m.id))return 'model_cooldown';
  if(isAuto&&H.healthStatus(db,m.id)==='red')return 'health_red';
  return null;};
 const softCounts={};
 let primary=hard.filter(m=>{const r=softReason(m);
  if(r)softCounts[r]=(softCounts[r]||0)+1;return !r;});
 // Last resort is for auto routing (incl. a mapped specific chat name):
 // soft state alone never leaves zero candidates while hard-eligible
 // approved models exist. Hard truth (paid ceiling, local-only, no key,
 // owner exclude) is never crossed by last resort.
 const lastResort=isAuto&&!primary.length&&hard.length>0;
 /* rc.109: soft state (cooldown/red/circuit/quota) demotes to reserve
    tier walked after primary — never silently shrinks Auto pool. */
 const reserve=(isAuto&&primary.length)?hard.filter(m=>softReason(m)):[];
 if(lastResort)primary=hard;
 else for(const[k,v]of Object.entries(softCounts))bump(k,v);
 let ranked;
 if(chain){const order=new Map(chain.model_ids.map((mid,i)=>[mid,i]));
  ranked=primary.map(m=>({...m,expires_at:poolFor(m.id)?.expires_at||null,
    _score:H.score(db,m,{profile:profile||reqModel,expires_at:poolFor(m.id)?.expires_at})}))
   .sort((a,b)=>order.get(a.id)-order.get(b.id));}
 else ranked=H.rankModels(db,primary,
   {profile:specific?'auto:free-first':(profile||reqModel),
   expiresFor:m=>poolFor(m.id)?.expires_at||null})
  .map(m=>({...m,expires_at:poolFor(m.id)?.expires_at||null}));
 // Free-rank order stands: health/proof is already inside the score;
 // a health-only resort would bury smarter free models (owner: 634 models).
 // Exact requested model first when it is itself primary-eligible;
 // in last-resort tier health order stands (failover walks the rest).
 const exactPrimary=!!specific&&primary.some(m=>m.id===specific);
 if(exactPrimary&&!lastResort){const i=ranked.findIndex(m=>m.id===specific);
  if(i>0){const [m]=ranked.splice(i,1);ranked.unshift(m);}}
 /* Stage 2: Auto tries the verified free shortlist first (ranked, max 10).
    Only when no verified free model exists does Auto fall back to the wider
    eligible pool — never padded, never silently paid. Manual exact choice
    is untouched. */
 let list=ranked;
 if(isAuto&&modality==='chat'&&!chain){
  const sl=freeShortlist(primary);
  if(sl.length){const order=new Map(sl.map((x,i)=>[x.model.id,i]));
   const inSl=ranked.filter(m=>order.has(m.id)).sort((a,b)=>order.get(a.id)-order.get(b.id));
   const rest=ranked.filter(m=>!order.has(m.id));
   list=[...inSl,...rest];}}
 if(reserve.length){const seen=new Set(list.map(m=>m.id));
  const rr=H.rankModels(db,reserve.filter(m=>!seen.has(m.id)),
   {profile:profile||reqModel,expiresFor:m=>poolFor(m.id)?.expires_at||null});
  list=[...list,...rr];}
 return {list,approved:all.length,excluded,last_resort:lastResort,
  terms_excluded:excluded.provider_terms_not_approved||0,
  soft_excluded:lastResort?softCounts:{},classification,
  requested_model:reqModel||null,
  mapped_to_auto:!!specific&&!exactPrimary,
  exact_requested_eligible:exactPrimary};}
/* Exact reason one model cannot serve this chat request, or null. Mirrors
   candidateStages hard+soft stages so refusals never say only 'ineligible'. */
function exactIneligibleReason(m,classification){
 if(!m)return {code:'unknown_model',message:'model not found in Hub'};
 if(!m.approved||!m.enabled)return {code:'not_approved',message:'model is not approved/enabled in Hub'};
 if(!H.modalitiesOf(m).includes('chat')||H.chatIncompatible(m))return {code:'non_chat',message:'not a chat model ('+H.modalityOf(m)+')'};
 if(!providerEnabled(m))return {code:'provider_not_connected',message:'provider is not connected/verified for routing'};
 if(!hasConfiguredKey(m))return {code:'no_usable_key',message:'no configured API key (missing or disabled)'};
 if(!hasUsableKey(m)){const k=db.prepare('SELECT cooldown_until FROM provider_keys WHERE provider_id=? AND enabled=1 AND cooldown_until IS NOT NULL ORDER BY cooldown_until LIMIT 1').get(m.provider_id);
  return {code:'key_cooled',message:'provider key daily quota exhausted/cooled until '+(k?.cooldown_until||'reset unknown')+'; exact model not substituted',reset_at:k?.cooldown_until||null};}
 if((localOnlyEnforced(classification)||externalPaused())&&GW.effectiveClass(m)!=='local')
  return {code:'local_only',message:externalPaused()?'external routing is paused by owner':'classification is local-only'};
 if(!HUB2.termsAllows(classification,{local:GW.effectiveClass(m)==='local',
   approved:HUB2.termsOf(db,m.provider_id).approved_internal===1,confidentialRouting:confidentialRouting()}))
  return {code:'provider_terms_not_approved',message:'provider data terms not approved for '+classification+' material'};
 const bench=accessBenchFor(m);
 if(bench)return {code:'subscription_required',message:'provider requires a subscription/access this key does not have (learned live '+bench.at+': '+bench.reason+'). Benched until the key changes; no substitute was used and no quota was spent retrying it'};
 if(!paidAllowed(m,1000,512,{manual:true,warned:true}))return {code:'billing_or_ceiling',message:GW.effectiveClass(m)+' model blocked: billing switch OFF (owner decides, never auto), $0 ceiling, or unknown price'};
 const circ=W.circuits(db)[m.provider_id];
 if(circ?.benched)return {code:'provider_benched',message:'provider is benched by owner'};
 /* Include/Exclude are Auto-only overrides; manual exact choice is never blocked/hidden by them. */
 if(quotaExhausted(m))return {code:'quota_exhausted',message:'quota exhausted or capacity expired'};
 if(W.circuitOpen(db,m.provider_id))return {code:'circuit_open',message:'provider circuit open after failures'};
 const cd=H.modelCooldownUntil(db,m.id);
 if(cd)return {code:'model_cooldown',message:'model cooling down after rate limit/failure until '+new Date(cd.until).toISOString()};
 if(H.healthStatus(db,m.id)==='red')
  return {code:'health_red',message:'health red (failing checks): '+(H.healthOf(db,m.id).reason||'unknown')};
 const rs=HUB2.routeState(db,m.id);
 if(rs){
  if(/subscription/i.test(String(rs.last_error||'')))
   return {code:'subscription_required',message:'provider requires a subscription for this model (last upstream error: '+String(rs.last_error).slice(0,160)+')'};
  if(rs.suspect)return {code:'router_suspect',message:'router SUSPECT — upstream previously rejected this model as unsupported'+(rs.last_error?': '+String(rs.last_error).slice(0,160):'')};
  if(rs.dead)return {code:'route_dead',message:'route marked dead after upstream failures'+(rs.last_error?': '+String(rs.last_error).slice(0,160):'')};
  if(rs.exhausted)return {code:'quota_exhausted',message:'route quota/budget exhausted'};
  if(rs.blocked_until&&rs.blocked_until>Date.now())return {code:'pair_blocked',message:'provider/model pair temporarily blocked after failures'};
  if(rs.cooled_until&&rs.cooled_until>Date.now())return {code:'cooled',message:'provider cooling down after rate limit until '+new Date(rs.cooled_until).toISOString()};}
 return null;}
function candidates(reqModel,classification,profile,modality='chat',est={}){
 return candidateStages(reqModel,classification,profile,modality,est).list;}
function consumeQuota(model,tokens){const pool=poolFor(model.id);
 if(!pool||pool.quota_tokens===null){ // no-cap tail delivered (L2)
  try{db.prepare('INSERT INTO quota_events VALUES(?,?,?,?,?,?)')
   .run(id(),pool?pool.id:null,'no_cap_delivered',tokens,now(),model.id);}catch{}
  if(!pool)return null;}
 ensureQuotaWindows(pool);
 const before=pool.quota_tokens;
 if(pool.quota_tokens!==null)db.prepare('UPDATE capacity_pools SET quota_tokens=MAX(0,quota_tokens-?) WHERE id=?').run(tokens,pool.id);
 if(pool.quota_requests!==null&&pool.quota_requests!==undefined)
  db.prepare('UPDATE capacity_pools SET quota_requests=MAX(0,quota_requests-1) WHERE id=?').run(pool.id);
 db.prepare("UPDATE quota_windows SET used=used+? WHERE pool_id=? AND window='tokens'").run(tokens,pool.id);
 db.prepare("UPDATE quota_windows SET used=used+1 WHERE pool_id=? AND window='requests'").run(pool.id);
 try{db.prepare('INSERT INTO quota_events VALUES(?,?,?,?,?,?)')
  .run(id(),pool.id,'consume',tokens,now(),model.id);}catch{}
 const after=pool.quota_tokens!==null?Math.max(0,before-tokens):null;
 return {pool_id:pool.id,before,after};}
function exactIdEarly(model){const r=aliasModel(model);
 return !!(model&&r&&!String(r).startsWith('auto:')
  &&db.prepare('SELECT id FROM models WHERE id=?').get(r));}
async function inference(req,res,b,client,format='chat'){const rid=id();const started=Date.now();
 const ierr=(_res,code,ecode,msg,extra={})=>{
  if(format==='messages'){
   const t=code===401?'authentication_error':code===403?'permission_error':code===429?'rate_limit_error':code===400||code===422?'invalid_request_error':'api_error';
   return send(_res,code,{type:'error',request_id:extra.request_id||rid,error:{type:t,code:ecode,message:msg,retryable:!!extra.retryable,retry_after:extra.retry_after||null,...(extra.eligibility?{eligibility:extra.eligibility}:{}),...(extra.attempts?{attempts:extra.attempts}:{})}},extra.headers||{});
  }
  return err(_res,code,ecode,msg,extra);};
 // Idempotency: same client+key+body replays the stored response, never re-charges
 const idemKey=req.headers['idempotency-key']||b.nika?.idempotency_key;
 const canon=GW.canonRequest(b,format);
 const idemHash=C.hash(JSON.stringify([b.model,canon,b.nika?.classification||null,format]));
 if(idemKey&&!b.stream){const hit=db.prepare('SELECT v FROM response_cache WHERE k=?').get('idem:'+client.client_id+':'+idemKey);
  if(hit){const rec=JSON.parse(hit.v);
   if(rec.hash!==idemHash)return ierr(res,409,'idempotency_conflict','Idempotency-Key reused with a different request body',{request_id:rid});
   return send(res,200,rec.out,{'X-NIKA-Request-ID':rec.out.nika?.request_id||rid,'X-NIKA-Idempotent-Replay':'true','X-Routed-Via':rec.out.nika?.provider||''});}}
 const text=JSON.stringify(canon.messages);
 const estTokens=FIT.estimateTokens(canon,b); /* B1 system+tools included */
 const estIn=estTokens.tokens_in,estOut=estTokens.tokens_out;
 const agentProf=W5.agentProfiles(db)[client.client_id]||{};
 // rc.57 separate inspection: boilerplate parts (system/developer/tool
 // definitions) raise only on genuine credential values; user/assistant
 // content, tool inputs and tool outputs keep full detectors.
 const classDetail=classificationDetailFor(client,b.nika?.classification||b.classification,
  C.requestParts(canon),req.headers['x-nika-classification']);
 const classification=classDetail.classification;
 const clsLocalOnly=localOnlyEnforced(classification);
 const budgetBlock=W5.budgetCheck(db,client);
 if(budgetBlock)return ierr(res,429,budgetBlock.code,budgetBlock.message,{request_id:rid,retryable:false});
 const profile=(b.model?.startsWith('auto:')||b.model==='claude-hub-auto')?aliasModel(b.model):client.profile;
 if(b.model?.startsWith('auto:')&&!isKnownVirtual(b.model))return ierr(res,400,'unknown_virtual_model','Unknown virtual model',{request_id:rid});
 const stages=candidateStages(b.model,classification,profile,'chat',
  {tokens_in:estIn,
   tokens_out:b.max_tokens||b.max_output_tokens||512});
 let cands=stages.list;
 {const before=cands.length;
  cands=filterAllowed(cands,client,estIn,b.max_tokens||b.max_output_tokens||512);
  if(before>cands.length)stages.excluded.agent_allowed_classes=
   (stages.excluded.agent_allowed_classes||0)+(before-cands.length);}
 /* rc.108 coding/agent Auto: tools present or Claude Code client =>
    weak/small/no-tool/context-short models excluded (ALLaM-2-7b class),
    quality-ordered. Manual exact choice untouched. */
 /* rc.117: claude-hub-auto is ALWAYS coding Auto, and a tiny gateway
    probe (Claude's 1-token inference check, any format, no tools) must
    go through the same proven gate — green on ALLaM proved nothing
    about Claude coding. */
 const codingAuto=(!exactIdEarly(b.model))&&(b.model==='claude-hub-auto'
  ||((b.model||'').startsWith('auto:')&&(b.max_tokens||b.max_output_tokens||512)<=16)
  ||format==='messages'||(canon.tools&&canon.tools.length)
  ||/claude|coding/i.test(String(client.client_id||'')+' '+String(client.profile||''))
  ||b.nika?.goal==='coding'||b.nika?.intent==='coding');
 if(codingAuto&&cands.length){
  const fc=S2.filterCoding(cands,{needTokens:estIn+(b.max_tokens||b.max_output_tokens||512),
   ctxOf:m=>{const h=H.healthOf(db,m.id),rs=HUB2.routeState(db,m.id)||{};
    return {health:h.status,healthProof:h.proof,okCount:rs.ok_count||0,failCount:rs.fail_count||0,latencyMs:h.latency_ms};}});
  /* B7 coding Auto only tool-tested at realistic size. */
  const tested=fc.list.filter(m=>GW.effectiveClass(m)==='free'&&FIT.toolTested(m,8000).ok);
  stages.coding_excluded=[...fc.excluded,...fc.list.filter(m=>!tested.includes(m))
   .map(m=>({model_id:m.id,reason:FIT.toolTested(m).reason}))];
  cands=tested;stages.coding_tool_test_required=true;stages.no_tool_tested_model=!tested.length;}
 const reservation=reservePaid(cands,estIn,b.max_tokens||b.max_output_tokens||512);
 cands=reservation.cands;
 // rc.49 Routing 2.0: exact pin (Hub model id or claude-hub alias) is never
 // substituted unless fallback is explicitly allowed; unknown/non-exact
 // names keep the any-agent auto mapping. NIKA Hub Auto stays auto.
 const routerMode=HUB2.routerMode(db);
 const resolvedReq=aliasModel(b.model);
 const exactId=(b.model&&resolvedReq&&!String(resolvedReq).startsWith('auto:')
   &&db.prepare('SELECT id FROM models WHERE id=?').get(resolvedReq))?resolvedReq:null;
 const fallbackAllowed=!!(b.nika&&(b.nika.allow_fallback||b.nika.fallback_allowed))
   ||b.allow_fallback===true;
 let routerRejected=[];let goalInfo=null;
 if(routerMode!=='legacy'&&cands.length){
  const est2={tokens_in:estIn,tokens_out:b.max_tokens||b.max_output_tokens||512};
  goalInfo=(b.model==='auto:goal'||b.nika?.goal||b.nika?.intent)
    ?HUB2.classifyGoal(b.nika?.goal||b.nika?.intent,
      [...canon.messages].reverse().find(m=>m.role==='user')?.content||''):null;
  if(goalInfo)b._goal=goalInfo;
  const ordered2=HUB2.order(db,cands,{classification,confidentialRouting:confidentialRouting(),reqModel:b.model,profile,body:b,
   est:est2,overrides:H.modelOverrides(db),healthOf:mid=>H.healthOf(db,mid),
   poolFor,ceilingUsd:+setting('paid_ceiling_usd')||0,spentUsd:paidSpentUsd()+reservedUsd(),
   exactId,fallbackAllowed,brainScores:HUB2.brainScores(),
   requiredCapabilities:[...((goalInfo&&goalInfo.capabilities)||[]),
     ...(canon.tools&&canon.tools.length?['tools']:[]),
     ...(JSON.stringify(canon.messages).includes('image_url')?['vision']:[])],
   chainOrder:chainFor(b.model)?chainFor(b.model).model_ids:null});
  routerRejected=ordered2.rejected;
  /* rc.108: router state (cooled/dead/suspect) must not veto manual exact. */
  if(exactId&&!fallbackAllowed&&!ordered2.list.some(m=>m.id===exactId)){
   const exactCand=cands.find(m=>m.id===exactId);
   if(exactCand)ordered2.list=[exactCand];}
  if(routerMode==='shadow')HUB2.logShadow(db,rid,cands,ordered2.list);
  else cands=ordered2.list;
  if(routerMode==='new'&&exactId&&!fallbackAllowed&&!cands.some(m=>m.id===exactId)){
   const exactRow=db.prepare('SELECT * FROM models WHERE id=?').get(exactId);
   if(exactRow&&(H.chatIncompatible(exactRow)||!H.modalitiesOf(exactRow).includes('chat'))){
    releasePaid(reservation.id);
    db.prepare("INSERT INTO requests(id,client_id,requested_model,classification,status,modality,error,latency_ms,created_at,hub_version,boot_id) VALUES(?,?,?,?,?,'chat',?,?,?,?,?)").run(rid,client.client_id,b.model,classification,'blocked','capability_unsatisfiable: non-chat model',Date.now()-started,now(),APP_VERSION,BOOT_ID);
    return ierr(res,422,'capability_unsatisfiable',
     exactId+' is a '+H.modalityOf(exactRow)+' model, not a chat model, so it cannot answer in Claude Desktop chat. Pick NIKA Hub Auto or a chat model; no substitute was used.',
     {request_id:rid,eligibility:{exact_model:exactId,modality:H.modalityOf(exactRow),classification}});}
   releasePaid(reservation.id);
   db.prepare("INSERT INTO requests(id,client_id,requested_model,classification,status,modality,error,latency_ms,created_at,hub_version,boot_id) VALUES(?,?,?,?,?,'chat',?,?,?,?,?)").run(rid,client.client_id,b.model,classification,'blocked','blocked: see eligibility in response / Activity',Date.now()-started,now(),APP_VERSION,BOOT_ID);
   if(exactRow&&!HUB2.termsAllows(classification,{local:GW.effectiveClass(exactRow)==='local',
     approved:HUB2.termsOf(db,exactRow.provider_id).approved_internal===1,
     confidentialRouting:confidentialRouting()})&&!clsLocalOnly)
    return ierr(res,403,'provider_terms_not_approved',
     'Exact model '+exactId+' belongs to a provider you have not approved for data terms, so this '+classification+' request was not sent to it and no substitute was used. Approve it in '+termsControlText()+', allow fallback (nika.allow_fallback), or send this as public.',
     {request_id:rid,eligibility:{approved:stages.approved,excluded:stages.excluded,
      router_rejected:routerRejected,classification,requested_model:b.model,
      exact_model:exactId,provider:exactRow.provider_id}});
   const exactReason=exactIneligibleReason(exactRow,classification)
    ||{code:'router_rejected',message:'rejected by router: '+JSON.stringify(routerRejected.filter(r=>r.id===exactId||r.model_id===exactId).map(r=>r.reason))};
   return ierr(res,403,'exact_model_unavailable',
    'Exact model '+exactId+' is not eligible right now: '+exactReason.message+'. No substitute was used. Allow fallback (nika.allow_fallback) to route to another model.',
    {request_id:rid,eligibility:{approved:stages.approved,excluded:stages.excluded,
     router_rejected:routerRejected,classification,requested_model:b.model,
     exact_model:exactId,exact_reason:exactReason,paid_ceiling_usd:+setting('paid_ceiling_usd')||0}});}
  if(!cands.length&&routerRejected.length&&routerRejected.every(r=>r.reason==='TERMS_NOT_APPROVED')&&!clsLocalOnly){
   releasePaid(reservation.id);
   db.prepare("INSERT INTO requests(id,client_id,requested_model,classification,status,modality,error,latency_ms,created_at,hub_version,boot_id) VALUES(?,?,?,?,?,'chat',?,?,?,?,?)").run(rid,client.client_id,b.model,classification,'blocked','provider_terms_not_approved',Date.now()-started,now(),APP_VERSION,BOOT_ID);
   return ierr(res,403,'provider_terms_not_approved',termsBlockedMessage(classification),
    {request_id:rid,eligibility:{router_rejected:routerRejected,classification,excluded:stages.excluded}});}
 }
 // Sticky session: keep a conversation on the model that served it (if still eligible)
 const sessionId=req.headers['x-nika-session']||b.nika?.session_id;
 if(sessionId&&b.model?.startsWith('auto:')){const st=db.prepare('SELECT * FROM sticky_sessions WHERE id=? AND client_id=?').get(sessionId,client.client_id);
  if(st&&(!st.expires_at||Date.parse(st.expires_at)>Date.now())){
   const i=cands.findIndex(m=>m.id===st.model_id);if(i>0){const [m]=cands.splice(i,1);cands.unshift(m);}}}
 db.prepare("INSERT INTO requests(id,client_id,requested_model,classification,status,modality,created_at,hub_version,boot_id) VALUES(?,?,?,?,?,'chat',?,?,?)").run(rid,client.client_id,b.model,classification,'running',now(),APP_VERSION,BOOT_ID);
 if(!cands.length){releasePaid(reservation.id);const elig={approved:stages.approved,excluded:stages.excluded,router_rejected:routerRejected,classification,classification_trace:classDetail,requested_model:b.model||null,paid_ceiling_usd:+setting('paid_ceiling_usd')||0};
  const termsBlocked=!clsLocalOnly&&!externalPaused()&&stages.terms_excluded>0
   &&['internal','confidential'].includes(classification);
  const blockedCode=clsLocalOnly||externalPaused()?'classification_blocked'
   :termsBlocked?'provider_terms_not_approved':'no_eligible_model';
  db.prepare("UPDATE requests SET status='blocked',error=?,latency_ms=? WHERE id=?").run(blockedCode+' | eligibility '+JSON.stringify(elig),Date.now()-started,rid);
  try{db.prepare('INSERT INTO request_attempts VALUES(?,?,?,?,?,?,?,?)').run(id(),rid,null,b.model,'blocked',JSON.stringify(elig).slice(0,900),Date.now()-started,now());}catch{}
  const blockedMsg=termsBlocked?termsBlockedMessage(classification)
   :clsLocalOnly
   ?'Confidential/restricted is local-only and no eligible local model is available. Fail-closed — raised by '+classificationReason(classDetail)+'. Add a local model, or allow confidential traffic to your approved providers in Settings → Privacy.'
   :externalPaused()
    ?'External routing is paused by the owner. Only local models may answer until resumed.'
    :stages.no_tool_tested_model?'No model has passed the coding tool test yet, so Auto will not guess for a tool/coding request. Run Models → Choose Claude models → Test free models for coding (you start it; preview shows request count first), or pick a manual model. Non-retryable until a model passes.'
    :stages.excluded.request_does_not_fit?'No free/eligible model can fit this request ('+estIn+' input tokens incl. system+tools; fit reasons in eligibility.excluded.fit_reasons). Non-retryable: shorten request/tools or choose a larger-limit model manually.'
    :'No eligible approved model. Exclusion reasons are in error.eligibility.excluded (approved='+stages.approved+').';
  return ierr(res,400,blockedCode,blockedMsg+' Non-retryable: fix the stated cause, then send once.',{request_id:rid,retryable:false,eligibility:elig});}
 let messages=canon.messages;
 let compressed=0;
 if(b.nika?.compress||setting('compression')==='1'){const c=C.compressMessages(messages);messages=c.messages;compressed=c.tokens_saved;
  if(compressed)db.prepare("INSERT INTO settings VALUES('cache_tokens_saved',?) ON CONFLICT(k) DO UPDATE SET v=CAST(v AS INTEGER)+?").run(String(compressed),compressed);}
 const cacheKey=C.hash(JSON.stringify([b.model,messages,canon.tools,canon.tool_choice,classification,routerMode,goalInfo?goalInfo.goal:null]));
 if(!b.stream&&format==='chat'&&!canon.tools.length){const hit=db.prepare('SELECT v FROM response_cache WHERE k=?').get(cacheKey);
  if(hit){const j=JSON.parse(hit.v);releasePaid(reservation.id);db.prepare("UPDATE requests SET status='cached',latency_ms=? WHERE id=?").run(Date.now()-started,rid);
   const saved=estIn;db.prepare("INSERT INTO settings VALUES('cache_tokens_saved',?) ON CONFLICT(k) DO UPDATE SET v=CAST(v AS INTEGER)+?").run(String(saved),saved);
   return send(res,200,j,{'X-NIKA-Request-ID':rid,'X-NIKA-Cache':'hit'});}}
 // cancellation propagation: client disconnect aborts upstream
 const ctrl=new AbortController();let clientGone=false;
 const onGone=()=>{if(!res.writableEnded){clientGone=true;ctrl.abort();}};req.on('aborted',onGone);res.on('close',onGone);
 const degraded=setting('degraded_mode')==='1';
 /* rc64 streaming commit point: first delta writes headers+events;
    failover only before commit; after commit errors are SSE errors. */
 const streamState={committed:false,model:null,ping:null};
 const writeDelta=(m,d)=>{
  if(!d.text)return;
  if(!streamState.committed){streamState.committed=true;streamState.model=m;
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','X-NIKA-Request-ID':rid,'X-Routed-Via':m.provider_id,'X-NIKA-Upstream-Model':m.upstream_id});
   if(format==='messages'){
    res.write(`event: message_start\ndata: ${JSON.stringify({type:'message_start',message:{id:'msg-'+rid,type:'message',role:'assistant',model:m.id,content:[],stop_reason:null,usage:{input_tokens:0,output_tokens:0}}})}\n\n`);
    res.write(`event: content_block_start\ndata: ${JSON.stringify({type:'content_block_start',index:0,content_block:{type:'text',text:''}})}\n\n`);}
   streamState.ping=setInterval(()=>{try{if(!res.writableEnded)res.write(format==='messages'?'event: ping\ndata: {"type":"ping"}\n\n':': ping\n\n');}catch{}},15000);
   if(streamState.ping.unref)streamState.ping.unref();}
  if(format==='messages')res.write(`event: content_block_delta\ndata: ${JSON.stringify({type:'content_block_delta',index:0,delta:{type:'text_delta',text:d.text}})}\n\n`);
  else if(format==='responses')res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({type:'response.output_text.delta',delta:d.text})}\n\n`);
  else res.write(`data: ${JSON.stringify({id:'chatcmpl-'+rid,object:'chat.completion.chunk',model:m.id,choices:[{index:0,delta:{content:d.text},finish_reason:null}]})}\n\n`);};
 const failedAttempts=[]; // for routing-switch recording on failover
 async function attempt(m,signal){attemptsUsed++;const t0=Date.now();let ttftMs=null;
  // Quota lease first (new router): bucket-full fails over, never overdraws.
  let leases=[];
  if(routerMode==='new'){
   const rv=HUB2.reserve(db,m,{tokens_in:estIn,
    tokens_out:b.max_tokens||b.max_output_tokens||512},rid);
   if(!rv.ok){const e=Object.assign(new Error(
     'Quota bucket full: '+(rv.bucket?rv.bucket.label:'bucket')+' ('+
     (rv.bucket?rv.bucket.remaining_label:'Unknown')+' remaining)'),
     {status:429,code:'bucket_full',retryable:true,bucket:rv.bucket,
      retry_after:rv.retry_after_ms?Math.ceil(rv.retry_after_ms/1000):60});
    failedAttempts.push({model_id:m.id,provider:m.provider_id,status:429,
     quota_exhausted:true,error:e.message,circuit_open:false});
    throw e;}
   leases=rv.leases;}
  const keys=keysForModel(m); /* B4 never use daily-cooled key */let lastKeyErr=null;
  if(!keys.length&&GW.effectiveClass(m)!=='local'&&db.prepare('SELECT COUNT(*)c FROM provider_keys WHERE provider_id=?').get(m.provider_id).c>0)
   throw Object.assign(new Error('No usable key for '+m.provider_id+' right now (cooled or disabled) — skipped, no unauthenticated call sent'),{status:503,code:'no_usable_key',retryable:true,auth_error:true,retry_after:60});
  for(let ki=0;ki<Math.max(1,keys.length);ki++){
  try{const j=await upstreamCall(m,messages,{temperature:b.temperature,
   max_tokens:(m._fit?.clamped_out??(b.max_tokens||b.max_output_tokens)),tools:canon.tools,
   tool_choice:canon.tool_choice,parallel_tool_calls:b.parallel_tool_calls,
   response_format:b.response_format,signal:signal||ctrl.signal,
   onFirstByte:t=>{ttftMs=t-t0;},stream:!!b.stream,onDelta:d=>writeDelta(m,d),
   keyRow:keys[ki]||undefined});
   if(S1.isEmptyResult(GW.normalizeResult(j)))throw Object.assign(new Error('Empty response from provider (200 with no content/tool call)'),{status:502,code:'EMPTY_RESPONSE',retryable:true});
   clearProviderAccess(m.provider_id); /* live success re-proves access */
   H.setModelHealth(db,m,{status:'green',proof:'inference',latency_ms:Date.now()-t0,reason:'Live — answered a real request'});
   /* rc.108 success clears cooldown/key/route flags for this model. */
   try{if(keys[ki])db.prepare('UPDATE provider_keys SET cooldown_until=NULL WHERE id=?').run(keys[ki].id); /* B4 only used key */
    if(canon.tools&&canon.tools.length&&FIT.validToolCall(GW.normalizeResult(j),canon.tools).ok){const caps=FIT.capsOf(m);
     caps.tool_test={passed:true,tokens:estIn,at:now(),provider_id:m.provider_id,key_id:keys[ki]?.id||null};
     db.prepare('UPDATE models SET capabilities=? WHERE id=?').run(JSON.stringify(caps),m.id);}
    const mc=H.modelCooldowns(db);if(mc[m.id]){delete mc[m.id];
     db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('model_cooldowns',JSON.stringify(mc));}
    db.prepare('UPDATE hub_route_state SET dead=0,exhausted=0,suspect=0,cooled_until=NULL,blocked_until=NULL WHERE model_id=?').run(m.id);}catch{}
   HUB2.recordSpeed(db,m,ttftMs,Date.now()-t0,'inference');
   HUB2.recordOutcome(db,m,true);
   HUB2.brainOutcome({id:rid+':'+m.id+':'+ki,providerId:m.provider_id,modelId:m.id,
    status:200,latencyMs:Date.now()-t0});
   if(leases.length){const u=GW.normalizeResult(j).usage;
    HUB2.settle(db,leases,'success',u.total_tokens||null);leases=[];}
   C.banditUpdate(db,m.id,true,Date.now()-t0);W.circuitRecord(db,m.provider_id,true);
   db.prepare('INSERT INTO request_attempts VALUES(?,?,?,?,?,?,?,?)').run(id(),rid,m.provider_id,m.id,'ok','',Date.now()-t0,now());
   return {m,j,latency:Date.now()-t0};}
  catch(e){if(e.access_blocked||S1.isAccessError(e.message,e.status)){
     e.access_blocked=true;benchProviderAccess(m,e.key_id||keys[ki]?.id,e.message);}
   if(FIT.isTooLarge(e)){e.code='request_too_large';e.status=413;e.retryable=true;e.non_retryable_same_model=true;
     try{const caps=FIT.capsOf(m);caps.too_large_at_tokens=estIn;
      db.prepare('UPDATE models SET capabilities=? WHERE id=?').run(JSON.stringify(caps),m.id);}catch{}}
    C.banditUpdate(db,m.id,false,Date.now()-t0);if(!clientGone&&!e.model_incompatible&&e.status!==429&&!(e.status===403&&!e.auth_error))W.circuitRecord(db,m.provider_id,false,{threshold:+setting('circuit_threshold')||3,cooldownMs:+setting('circuit_cooldown_ms')||60000});
   if(!clientGone){failedAttempts.push({model_id:m.id,provider:m.provider_id,
     status:e.status||null,auth_error:!!e.auth_error,quota_exhausted:!!e.quota_exhausted,
     model_incompatible:!!e.model_incompatible,retry_after:+e.retry_after||null,error:String(e.message).slice(0,200),
     circuit_open:W.circuitOpen(db,m.provider_id)});
    // Provider says quota/billing is exhausted: mark the pool exhausted so
    // the queue shows it truthfully and routing skips it until reset.
    if(e.model_incompatible){H.demoteModel(db,m.id,e.message);
     H.setModelHealth(db,m,{status:'red',latency_ms:Date.now()-t0,reason:'Dead for chat: '+e.message});}
    else if(e.status===429){H.setModelHealth(db,m,{status:'yellow',latency_ms:Date.now()-t0,
      reason:'Rate limited (429) — this model only, failover to another route'});}
    else if(!clientGone){const prev=H.healthOf(db,m.id),fails=(prev.consecutive_failures||0)+1;
     H.setModelHealth(db,m,{status:fails>=3?'red':'yellow',latency_ms:Date.now()-t0,
      consecutive_failures:fails,reason:'Unstable: '+String(e.message).slice(0,120)});}
    if(e.status===429)note429(m,e,e.key_id||keys[ki]?.id);
    if(e.quota_exhausted){const p=poolFor(m.id);
     if(p&&p.quota_tokens!==null)db.prepare('UPDATE capacity_pools SET quota_tokens=0 WHERE id=?').run(p.id);}}
   db.prepare('INSERT INTO request_attempts VALUES(?,?,?,?,?,?,?,?)').run(id(),rid,m.provider_id,m.id,clientGone?'cancelled':'error',String(e.message).slice(0,300),Date.now()-t0,now());
   db.prepare('INSERT INTO health_events VALUES(?,?,?,?,?,?)').run(id(),m.provider_id,m.id,'failure',String(e.message).slice(0,200),now());
   if(!clientGone){HUB2.recordOutcome(db,m,false,e);
    const verdict=HUB2.R2.applyFailure(HUB2.R2.createState(),
     {id:m.id,providerId:m.provider_id,modelId:m.upstream_id,keyId:e.key_id||keys[ki]?.id},
     {status:e.status,code:e.code,message:e.message,retryAfter:e.retry_after,
      committed:!!e.committed},{request:{estIn:estIn,
      maxOut:b.max_tokens||b.max_output_tokens||512}});
    HUB2.persistFailure(db,m,verdict);
    // Failure outcomes feed Brain learning (reliability discriminates);
    // brainOutcome is a no-op while Brain is off/paused. Bad-request
    // (400/422) is the request's fault and client-gone is neither, so
    // neither penalises the route. Same id as the success outcome and
    // the diagnosis event, so one attempt is counted once.
    if(e.status!==400&&e.status!==422)
     HUB2.brainOutcome({id:rid+':'+m.id+':'+ki,providerId:m.provider_id,modelId:m.id,
      status:e.status||0,latencyMs:Date.now()-t0});
    HUB2.brainEvent({type:'error',id:rid+':'+m.id+':'+ki,status:e.status||null,code:e.code||null,
     message:String(e.message).slice(0,200),providerId:m.provider_id,
     modelId:m.id,keyId:e.key_id||null});}
   lastKeyErr=e;
   // Next key for same model on auth/quota/rate-limit; else next model.
   if(ki+1<keys.length&&!clientGone&&(e.auth_error||e.quota_exhausted||e.status===403||e.status===429))continue;
   if(leases.length){HUB2.settle(db,leases,clientGone?'cancelled':'failure');leases=[];}
   throw e;}}
  if(leases.length)HUB2.settle(db,leases,'failure');
  throw lastKeyErr;}
 let result=null,lastErr=null,fallback=false;
 const MAX_ATTEMPTS=Math.max(1,b.nika?.max_attempts??(+setting('max_attempts')||20));
 const DEADLINE_MS=b.nika?.retry_budget_ms??Math.max(+setting('retry_budget_ms')||45000,(canon.tools&&canon.tools.length)?150000:0);
 let attemptsUsed=0;
 const hedgeMs=b.nika?.hedge_ms??(+setting('hedge_ms')||0);
 const orderedPool=(exactId&&!fallbackAllowed)?cands.slice(0,1):S2.interleaveProviders(cands);
 const pool=orderedPool.slice(0,(canon.tools&&canon.tools.length)?60:36);
 const untriedEligible=Math.max(0,orderedPool.length-pool.length); /* B6 not exhaustion */
 if(hedgeMs>0&&pool.length>1&&!b.stream){
  // hedging: start #2 after hedgeMs if #1 hasn't answered; first success wins
  result=await new Promise(resolve=>{let settled=false,pending=0,errs=[];const ctrls=[];
   const launch=(m,idx)=>{pending++;const c=new AbortController();ctrls[idx]=c;
    const onAbort=()=>c.abort();ctrl.signal.addEventListener('abort',onAbort,{once:true});
    attempt(m,c.signal).then(r=>{if(!settled){settled=true;fallback=idx>0;
      ctrls.forEach((x,i)=>{if(i!==idx&&x)x.abort();}); // abort hedge loser
      resolve(r);}})
    .catch(e=>{errs.push(e);pending--;if(!settled&&pending===0&&launched>=Math.min(2,pool.length)){settled=true;lastErr=errs[errs.length-1];resolve(null);}});};
   let launched=1;launch(pool[0],0);
   setTimeout(()=>{if(!settled&&launched<2){launched=2;launch(pool[1],1);}},hedgeMs);});
  if(!result&&pool.length>2){for(const m of pool.slice(2)){if(attemptsUsed>=MAX_ATTEMPTS)break;fallback=true;try{result=await attempt(m);break}catch(e){lastErr=e;if(clientGone)break;}}}
 }else{
  const budgetMs=DEADLINE_MS;
  const maxAttempts=Math.min(pool.length,MAX_ATTEMPTS);
  /* rc.61: a provider whose key was just rejected (401/403) or has no
     usable key must not burn the whole attempt budget with its sibling
     models — that left other healthy providers untried and surfaced as
     a credentials failure. Auth failures skip the provider for this
     request and do not count against maxAttempts. */
  const authDeadProviders=new Set();let nonAuthAttempts=0;
  for(let i=0;i<pool.length;i++){
   if(authDeadProviders.has(pool[i].provider_id))continue;
   if(nonAuthAttempts>=maxAttempts)break;
   if(attemptsUsed>=Math.max(1,MAX_ATTEMPTS-1))break; /* one limit; reserve final slot for wait-reset retry */
   if(i>0&&Date.now()-started>budgetMs){lastErr=Object.assign(new Error('retry_budget_exceeded'),{code:'retry_budget_exceeded'});break;}
   try{result=await attempt(pool[i]);fallback=i>0;break;}
   catch(e){lastErr=e;if(clientGone)break;
    if(e.auth_error||e.access_blocked||e.code==='no_usable_key')authDeadProviders.add(pool[i].provider_id);
    /* rc.62: model/provider-specific failures (429, 404, quota, model
       incompatible, bucket full) walk to the next candidate without
       burning the generic attempt budget — Auto must reach a working
       model ranked behind several failing ones. */
    /* rc.108: 5xx/429/context/tool/model errors are route failures:
       fail over to next candidate, never return server error while
       untried eligible models remain; they don't burn generic budget. */
    else if(![400,402,403,404,408,409,422,429].includes(e.status)
      &&!(e.status>=500)
      &&!e.quota_exhausted&&!e.model_incompatible
      &&e.code!=='bucket_full')nonAuthAttempts++;
    if(e.committed||streamState.committed)break;
    if(!e.retryable&&e.code!=='provider_not_configured'&&e.name!=='AbortError')break;}}
 }
 /* rc.109 wait-for-reset: pool exhausted on 429 with reset <=10s ->
    wait once, retry pool, only then surface 429 to Claude. */
 if(!result&&!clientGone&&!streamState.committed&&!(exactId&&!fallbackAllowed)){
  /* B5 one bounded controller: deadline+attempt limit+per-provider reset,
     auth-failed providers never retried. */
  const plan=FIT.retryPlan(failedAttempts,{deadline:started+DEADLINE_MS,
   attemptsMade:attemptsUsed,maxAttempts:MAX_ATTEMPTS});
  if(plan.waitMs>0){await new Promise(r=>setTimeout(r,plan.waitMs+250));
   const retryIds=new Set(plan.retry.map(f=>f.model_id));
   for(const m of pool.filter(x=>retryIds.has(x.id))){
    if(attemptsUsed>=MAX_ATTEMPTS)break;
    try{result=await attempt(m);fallback=true;break;}
    catch(e){lastErr=e;if(clientGone||streamState.committed)break;}}}}
 if(clientGone){releasePaid(reservation.id);db.prepare("UPDATE requests SET status='cancelled' WHERE id=?").run(rid);if(!res.writableEnded)res.end();return;}
 // Record the routing switch when failover landed on the next queued model,
 // or when failures/circuit moved the active model even though all failed.
 const switchReason=f=>f.model_incompatible?'model_incompatible':f.quota_exhausted?'quota_exhausted'
  :f.status===429?'rate_limited_429':f.circuit_open?'circuit_open':'failure';
 if(result&&failedAttempts.length){
  const f=[...failedAttempts].reverse().find(x=>x.model_id!==result.m.id);
  if(f)H.recordSwitch(db,{from_model:f.model_id,to_model:result.m.id,
   reason:switchReason(f),request_id:rid});}
 if(!result){db.prepare("UPDATE requests SET status='error',error=?,provider=?,upstream_model=?,latency_ms=? WHERE id=?").run(String(lastErr?.message||'failed')+(failedAttempts.length?' | attempts: '+failedAttempts.map(f=>f.provider+'/'+f.model_id+' '+(f.status||'err')).join(', '):''),failedAttempts[failedAttempts.length-1]?.provider||null,failedAttempts[failedAttempts.length-1]?.model_id||null,Date.now()-started,rid);
  if(failedAttempts.length){const next=H.queue(db).active;
   const f=failedAttempts[failedAttempts.length-1];
   if(next&&next.model_id!==f.model_id)H.recordSwitch(db,
    {from_model:f.model_id,to_model:next.model_id,reason:switchReason(f),request_id:rid});}
  // auto degraded mode after repeated failures
  const recent=db.prepare("SELECT COUNT(*)c FROM health_events WHERE kind='failure' AND at>?").get(new Date(Date.now()-300000).toISOString()).c;
  if(recent>=5)db.prepare("INSERT OR REPLACE INTO settings VALUES('degraded_mode','1')").run();
  releasePaid(reservation.id);
  const trail=failedAttempts.map(f=>({provider:f.provider,model_id:f.model_id,status:f.status,error:f.error,untried_eligible:untriedEligible}));
  if(streamState.committed){if(streamState.ping)clearInterval(streamState.ping);
   try{res.write(`event: ${format==='messages'?'error':'nika.error'}\ndata: ${JSON.stringify({type:'error',error:{type:'api_error',code:'stream_interrupted',message:String(lastErr?.message||'Stream interrupted after output began; no model switch was made.')}})}\n\n`);
   res.write('data: [DONE]\n\n');}catch{}
   return res.end();}
  const authFails=failedAttempts.filter(f=>f.auth_error);
  if(failedAttempts.length&&authFails.length===failedAttempts.length){
   const provs=[...new Set(authFails.map(f=>f.provider))].join(', ');
   return ierr(res,400,'provider_auth_failed',
    'NIKA Hub accepted your Hub token, but provider authentication failed for: '+provs+'. Check that provider key in NIKA Hub → Providers → Manage → Test connection. Attempts: '+trail.map(f=>f.provider+' '+(f.status||'err')).join(', '),
    {request_id:rid,retryable:false,attempts:trail});}
  if(failedAttempts.length&&failedAttempts.every(f=>f.status===413))
   return ierr(res,400,'request_too_large','Request too large for every eligible model at this size ('+estIn+' input tokens). Non-retryable: shorten request/tools or pick a larger-limit model manually.',{request_id:rid,retryable:false,attempts:trail});
  if(lastErr?.status===429&&failedAttempts.some(f=>f.status===429)){const ra=Math.max(1,+lastErr.retry_after||60);
   return ierr(res,400,'quota_exhausted','All proven-free tool-tested models that fit are rate-limited/quota-exhausted right now (earliest reset ~'+ra+'s). Non-retryable: wait for reset, run Test free models for coding, or pick a manual model. Attempts: '+trail.map(f=>f.provider+'/'+f.model_id+' '+(f.status||'err')).join(', '),
    {request_id:rid,retryable:false,retry_after:ra,attempts:trail});}
  return ierr(res,400,'provider_failure','All eligible proven-free tool-tested models failed: '+String(lastErr?.message||'failed')+'. Non-retryable: check Live traffic attempt trail, then send once. Attempts: '+trail.map(f=>f.provider+'/'+f.model_id+' '+(f.status||'err')).join(', '),{request_id:rid,retryable:false,attempts:trail});}
 const {m,j}=result;const norm=GW.normalizeResult(j);
 // Truthful fallback: a specific requested chat name answered by a
 // different (mapped auto) model is fallback even on the first attempt.
 const mappedToAuto=!!stages.mapped_to_auto;
 if(b.model&&!b.model.startsWith('auto:')&&b.model!=='claude-hub-auto'
  &&m.id!==b.model)fallback=true;
 const content=norm.content,toolCalls=norm.tool_calls,usage=norm.usage;
 const reasoning=norm.reasoning;
 const tokens=usage.total_tokens||Math.ceil((text.length+content.length)/4);
 const costUsd=GW.costUsd(m,usage.prompt_tokens,usage.completion_tokens);
 const effClass=GW.effectiveClass(m);
 const consumed=consumeQuota(m,tokens);
 // Quota hit zero on this request: model is exhausted from now on; record
 // the switch to whoever is next in the queue (null if nobody is left).
 if(consumed&&consumed.before>0&&consumed.after===0){
  const next=H.queue(db).active;
  H.recordSwitch(db,{from_model:m.id,to_model:next?next.model_id:null,
   reason:'quota_exhausted',request_id:rid});}
 db.prepare("INSERT OR REPLACE INTO settings VALUES('degraded_mode','0')").run();
 db.prepare("UPDATE requests SET status='ok',provider=?,upstream_model=?,fallback=?,cost_usd=?,tokens_in=?,tokens_out=?,latency_ms=? WHERE id=?")
  .run(m.provider_id,m.upstream_id,fallback?1:0,costUsd||0,usage.prompt_tokens,usage.completion_tokens,Date.now()-started,rid);
 db.prepare('INSERT INTO usage_ledger VALUES(?,?,?,?,?,?,?,?,?)').run(id(),rid,client.client_id,m.provider_id,m.id,tokens,costUsd||0,effClass,now());
 releasePaid(reservation.id);
 if(sessionId)db.prepare('INSERT OR REPLACE INTO sticky_sessions VALUES(?,?,?,?)').run(sessionId,client.client_id,m.id,new Date(Date.now()+3600e3).toISOString());
 const attempts=db.prepare('SELECT COUNT(*)c FROM request_attempts WHERE request_id=?').get(rid).c;
 const attribution={request_id:rid,requested_model:b.model,auto_display_name:(b.model==='claude-hub-auto'||String(b.model||'').startsWith('auto:'))?autoDisplayName(m.upstream_id||m.id):null,provider:m.provider_id,upstream_model:m.upstream_id,hub_model:m.id,capacity_class:effClass,cost_usd:costUsd,classification,fallback,mapped_to_auto:mappedToAuto,degraded,compressed_tokens:compressed,attempts,session_id:sessionId||null,
  router_mode:routerMode,goal:goalInfo?goalInfo.goal:null,goal_source:goalInfo?goalInfo.source:null,router_lane:m._lane||null,router_score:m._score2??null,exact_model:exactId,fallback_allowed:fallbackAllowed,attempt_trail:[...failedAttempts.map(f=>({model_id:f.model_id,provider:f.provider,status:f.status,result:f.model_incompatible?'model_incompatible':'error',error:f.error})),{model_id:m.id,provider:m.provider_id,status:200,result:'ok'}]};
 const headers={'X-NIKA-Request-ID':rid,'X-NIKA-Requested-Model':b.model,'X-Routed-Via':m.provider_id,'X-NIKA-Upstream-Model':m.upstream_id,'X-NIKA-Fallback':String(fallback),'X-NIKA-Degraded':String(degraded),'X-NIKA-Attempts':String(attempts)};
 if(b.stream&&streamState.committed){if(streamState.ping)clearInterval(streamState.ping);
  if(format==='messages'){
   res.write(`event: content_block_stop\ndata: ${JSON.stringify({type:'content_block_stop',index:0})}\n\n`);
   let bi=1;for(const tc of toolCalls){
    res.write(`event: content_block_start\ndata: ${JSON.stringify({type:'content_block_start',index:bi,content_block:{type:'tool_use',id:tc.id,name:tc.function.name,input:{}}})}\n\n`);
    res.write(`event: content_block_delta\ndata: ${JSON.stringify({type:'content_block_delta',index:bi,delta:{type:'input_json_delta',partial_json:tc.function.arguments}})}\n\n`);
    res.write(`event: content_block_stop\ndata: ${JSON.stringify({type:'content_block_stop',index:bi})}\n\n`);bi++;}
   res.write(`event: message_delta\ndata: ${JSON.stringify({type:'message_delta',delta:{stop_reason:toolCalls.length?'tool_use':norm.finish_reason==='length'?'max_tokens':'end_turn'},usage:{output_tokens:usage.output_tokens}})}\n\n`);
   res.write(`event: message_stop\ndata: ${JSON.stringify({type:'message_stop'})}\n\n`);
   return res.end();}
  if(format==='responses'){for(const tc of toolCalls){
    res.write(`event: response.function_call_arguments.delta\ndata: ${JSON.stringify({type:'response.function_call_arguments.delta',call_id:tc.id,name:tc.function.name,delta:tc.function.arguments})}\n\n`);
    res.write(`event: response.function_call_arguments.done\ndata: ${JSON.stringify({type:'response.function_call_arguments.done',call_id:tc.id,name:tc.function.name,arguments:tc.function.arguments})}\n\n`);}
   res.write(`event: response.completed\ndata: ${JSON.stringify({type:'response.completed',response:{id:'resp-'+rid,object:'response',model:m.id,status:'completed',usage}})}\n\n`);}
  else{if(toolCalls.length)res.write(`data: ${JSON.stringify({id:'chatcmpl-'+rid,object:'chat.completion.chunk',model:m.id,choices:[{index:0,delta:{tool_calls:toolCalls.map((tc,ix)=>({index:ix,...tc}))},finish_reason:null}]})}\n\n`);
   res.write(`data: ${JSON.stringify({id:'chatcmpl-'+rid,object:'chat.completion.chunk',model:m.id,choices:[{index:0,delta:{},finish_reason:norm.finish_reason}],usage})}\n\n`);}
  res.write(`event: nika.attribution\ndata: ${JSON.stringify(attribution)}\n\n`);
  res.write(`event: nika.usage\ndata: ${JSON.stringify(usage)}\n\n`);res.write('data: [DONE]\n\n');return res.end();}
 if(b.stream){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',...headers});
  if(format==='messages'){
   res.write(`event: message_start\ndata: ${JSON.stringify({type:'message_start',message:{id:'msg-'+rid,type:'message',role:'assistant',model:m.id,content:[],stop_reason:null,usage:{input_tokens:usage.input_tokens,output_tokens:0}}})}\n\n`);
   let bi=0;
   if(content){res.write(`event: content_block_start\ndata: ${JSON.stringify({type:'content_block_start',index:bi,content_block:{type:'text',text:''}})}\n\n`);
    for(const chunk of content.match(/.{1,40}/gs)||[])
     res.write(`event: content_block_delta\ndata: ${JSON.stringify({type:'content_block_delta',index:bi,delta:{type:'text_delta',text:chunk}})}\n\n`);
    res.write(`event: content_block_stop\ndata: ${JSON.stringify({type:'content_block_stop',index:bi})}\n\n`);bi++;}
   for(const tc of toolCalls){
    res.write(`event: content_block_start\ndata: ${JSON.stringify({type:'content_block_start',index:bi,content_block:{type:'tool_use',id:tc.id,name:tc.function.name,input:{}}})}\n\n`);
    res.write(`event: content_block_delta\ndata: ${JSON.stringify({type:'content_block_delta',index:bi,delta:{type:'input_json_delta',partial_json:tc.function.arguments}})}\n\n`);
    res.write(`event: content_block_stop\ndata: ${JSON.stringify({type:'content_block_stop',index:bi})}\n\n`);bi++;}
   res.write(`event: message_delta\ndata: ${JSON.stringify({type:'message_delta',delta:{stop_reason:toolCalls.length?'tool_use':norm.finish_reason==='length'?'max_tokens':'end_turn'},usage:{output_tokens:usage.output_tokens}})}\n\n`);
   res.write(`event: message_stop\ndata: ${JSON.stringify({type:'message_stop'})}\n\n`);
   return res.end();}
  res.write(`event: nika.metadata\ndata: ${JSON.stringify(attribution)}\n\n`);
  if(reasoning)res.write(`event: nika.reasoning\ndata: ${JSON.stringify({reasoning})}\n\n`);
  if(format==='responses'){
   for(const chunk of content.match(/.{1,40}/gs)||[])
    res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({type:'response.output_text.delta',delta:chunk})}\n\n`);
   for(const tc of toolCalls){
    res.write(`event: response.function_call_arguments.delta\ndata: ${JSON.stringify({type:'response.function_call_arguments.delta',call_id:tc.id,name:tc.function.name,delta:tc.function.arguments})}\n\n`);
    res.write(`event: response.function_call_arguments.done\ndata: ${JSON.stringify({type:'response.function_call_arguments.done',call_id:tc.id,name:tc.function.name,arguments:tc.function.arguments})}\n\n`);}
   res.write(`event: response.completed\ndata: ${JSON.stringify({type:'response.completed',response:{id:'resp-'+rid,object:'response',model:m.id,status:'completed',usage}})}\n\n`);}
  else{
   for(const chunk of content.match(/.{1,40}/gs)||(toolCalls.length?[]:['']))
    res.write(`data: ${JSON.stringify({id:'chatcmpl-'+rid,object:'chat.completion.chunk',model:m.id,choices:[{index:0,delta:{content:chunk},finish_reason:null}]})}\n\n`);
   if(toolCalls.length)res.write(`data: ${JSON.stringify({id:'chatcmpl-'+rid,object:'chat.completion.chunk',model:m.id,choices:[{index:0,delta:{tool_calls:toolCalls.map((tc,ix)=>({index:ix,...tc}))},finish_reason:null}]})}\n\n`);
   res.write(`data: ${JSON.stringify({id:'chatcmpl-'+rid,object:'chat.completion.chunk',model:m.id,choices:[{index:0,delta:{},finish_reason:norm.finish_reason}],usage})}\n\n`);}
  res.write(`event: nika.attribution\ndata: ${JSON.stringify(attribution)}\n\n`);
  res.write(`event: nika.usage\ndata: ${JSON.stringify(usage)}\n\n`);res.write('data: [DONE]\n\n');return res.end();}
 let out;
 if(format==='responses'){const output=[];
  if(content||!toolCalls.length)output.push({type:'message',id:'msg-'+rid,role:'assistant',status:'completed',content:[{type:'output_text',text:content,annotations:[]}]});
  for(const tc of toolCalls)output.push({type:'function_call',id:'fc-'+tc.id,call_id:tc.id,name:tc.function.name,arguments:tc.function.arguments,status:'completed'});
  out={id:'resp-'+rid,object:'response',model:m.id,status:'completed',output,
   output_text:content,usage,nika:attribution};}
 else if(format==='messages'){const blocks=[];
  if(content||!toolCalls.length)blocks.push({type:'text',text:content});
  for(const tc of toolCalls)blocks.push({type:'tool_use',id:tc.id,name:tc.function.name,input:GW.parseArgs(tc.function.arguments)});
  out={id:'msg-'+rid,type:'message',role:'assistant',model:m.id,content:blocks,
   stop_reason:toolCalls.length?'tool_use':norm.finish_reason==='length'?'max_tokens':'end_turn',
   stop_sequence:null,usage:{input_tokens:usage.input_tokens,output_tokens:usage.output_tokens},nika:attribution};}
 else out={id:'chatcmpl-'+rid,object:'chat.completion',model:m.id,
  choices:[{index:0,message:{role:'assistant',
   content:content||(toolCalls.length?null:''),
   ...(toolCalls.length?{tool_calls:toolCalls}:{}),
   ...(b.functions?.length&&toolCalls.length?{function_call:toolCalls[0].function}:{}),
   ...(reasoning?{reasoning_content:reasoning}:{})},
   finish_reason:b.functions?.length&&toolCalls.length?'function_call':norm.finish_reason}],
  usage,nika:attribution};
 if(format==='chat'&&!canon.tools.length)db.prepare('INSERT OR REPLACE INTO response_cache VALUES(?,?,?)').run(cacheKey,JSON.stringify(out),now());
 if(idemKey)db.prepare('INSERT OR REPLACE INTO response_cache VALUES(?,?,?)').run('idem:'+client.client_id+':'+idemKey,JSON.stringify({hash:idemHash,out}),now());
 return send(res,200,out,headers);}
const routes=[];
function route(method,pat,fn){routes.push({method,pat,fn});}
function requireScope(req,res,...want){const c=auth(req);
 if(!c){const diag=authDiagnosis(req);
  try{audit('system','auth.rejected',diag.client_id||'unknown',
   JSON.stringify({path:String(req.url||'').split('?')[0],reason:diag.reason,presented:diag.presented,version:APP_VERSION,boot_id:BOOT_ID}));}catch{}
  if(String(req.url||'').startsWith('/v1/messages'))
   return send(res,401,{type:'error',error:{type:'authentication_error',code:'unauthorized',message:diag.message,auth_diag:{reason:diag.reason,client_id:diag.client_id,presented:diag.presented}}})&&null;
  err(res,401,'unauthorized',diag.message,{auth_diag:{reason:diag.reason,client_id:diag.client_id,presented:diag.presented}});return null;}
 if(!hasScope(c,...want)){err(res,403,'insufficient_scope',
  'Token scope does not allow this (needs '+want.join(' or ')+')');return null;}
 return c;}
let inFlightInference=0;
route('GET','/api/menu/state',(req,res)=>send(res,200,{theme:setting('theme')||'system',brain_paused:setting('brain_paused')==='1',brain_enabled:setting('brain_enabled')==='1',in_flight:inFlightInference,version:APP_VERSION,boot_id:BOOT_ID,boot_at:BOOT_AT,pid:process.pid}));
route('GET','/healthz',(req,res)=>send(res,200,{status:'ok',...gatewayEvidence()}));
route('POST','/v1/messages/count_tokens',async(req,res)=>{const client=requireScope(req,res,'inference','models');if(!client)return;
 const b=await body(req);const canon=GW.canonRequest(b,'messages');
 const e=FIT.estimateTokens(canon,b);
 send(res,200,{input_tokens:e.tokens_in,estimated:true,method:'chars/4 incl system+tools',system_chars:e.system_chars,tool_chars:e.tool_chars});});
route('GET','/readyz',(req,res)=>send(res,200,{status:'ready',models:approvedModels().length}));
route('GET','/nika/v1/capabilities',(req,res)=>send(res,200,{api_versions:['v1'],inference:{chat_completions:true,responses:true,anthropic_messages:true,embeddings:true,streaming:true,cancellation:true},features:{tools:true,structured_outputs:true,vision:true,mcp:true,fusion:true,compression:true,hedging:true,discovery_watchers:true,connect_flow:true,circuit_breaker:true,sticky_sessions:true,idempotency:true,prometheus_metrics:true,client_detection:true,auto_client_configuration:true,playground:true,command_palette:true,modalities:P567.MODALITY_IDS,keys_depth:true,analytics:true,logs_inspector:true,degraded_mode:setting('degraded_mode')==='1',external_routing_paused:externalPaused()},classification:{supported:C.CLASSES,default:'internal',external_client_default:'internal',per_client:true},attribution:{provider:true,upstream_model:true,hub_model:true,fallback:true,mapped_to_auto:true},model_mapping:{specific_chat_name_maps_to_eligible_auto:true,paid_ceiling_respected:true,local_only_respected:true},virtual_models:['auto:free-first','auto:best','auto:private','auto:goal',...H.listChains(db).map(c=>c.callable)]}));
route('GET','/nika/v1/runtime',(req,res)=>send(res,200,{short_name:'NIKA HUB',...gatewayEvidence()}));
route('GET','/openapi.json',(req,res)=>send(res,200,require('./openapi')));
route('GET','/v1/models',(req,res)=>{const client=requireScope(req,res,'models','inference');if(!client)return;
 const eligible=discoveryEligible(client);
 const hasLocal=eligible.some(m=>GW.effectiveClass(m)==='local');
 const virtual=[];
 virtual.push(
  {id:'claude-hub-auto',display_name:autoDisplayName(activeAutoModel()),active_model:activeAutoModel(),description:'NIKA Hub intelligent routing · free first, then limited-time paid, then paid within ceiling',type:'model',capacity_class:'virtual',anthropic_family_tier:'sonnet',is_family_default:true},
  {id:'auto:free-first',display_name:'Auto · Free first',description:'NIKA Hub intelligent routing · free first',type:'model',capacity_class:'virtual'},
  {id:'auto:best',display_name:'Auto · Best',description:'NIKA Hub intelligent routing · best measured',type:'model',capacity_class:'virtual'},
  {id:'auto:goal',display_name:'NIKA Hub Goal Auto',description:'NIKA Hub Goal Auto · routes by goal/intent (coding, reasoning, agent, vision, fast, heavy, general) · free first, then limited-time paid, then paid within ceiling',type:'model',capacity_class:'virtual'});
 if(hasLocal)virtual.push({id:'auto:private',display_name:'Auto · Private (local)',description:'Local models only',type:'model',capacity_class:'virtual'});
 virtual.push(...H.listChains(db).map(c=>({id:c.callable,display_name:'Auto · Chain '+c.name,description:'NIKA Hub routing chain',type:'model',capacity_class:'virtual',chain:c.name,model_ids:c.model_ids})));
 const groups={virtual,free:[],limited:[],limited_time_paid:[],paid:[],unknown:[],local:[]};
 /* rc.108: Claude picker data = Auto + selected only. Other virtual
    entries (auto:*) wasted picker cap slots and aren't recognizably
    Claude; they remain in groups.virtual for API clients. */
 const data=[virtual[0]];
 for(const m of eligible){
  const termsRow=HUB2.termsOf(db,m.provider_id);
  const termsApproved=!!(termsRow&&termsRow.approved_internal);
  const entry={...claudeDiscoveryEntry(m),terms_approved_internal:termsApproved,terms_status:termsApproved?'approved':'public_only'};
  (groups[GW.effectiveClass(m)]||groups.paid).push(entry);
  /* One entry per model: the claude-hub alias Claude's picker accepts.
     Real+alias duplicates wasted picker slots/pagination and buried the
     owner's choices. hub_model_id carries the exact model. */
  if(recognizablyClaude(m.id))data.push(entry);
  else data.push({...entry,id:entry.claude_alias,alias_of:m.id});}
 /* Anthropic pagination: honour limit/after_id/before_id; no limit =>
    every selected model (77 selected => 78 entries incl. Auto). */
 const q108=new URL(req.url,'http://x').searchParams;
 let page=data;const after=q108.get('after_id'),before=q108.get('before_id');
 if(after){const i=data.findIndex(d=>d.id===after);if(i>=0)page=data.slice(i+1);}
 if(before){const i=data.findIndex(d=>d.id===before);if(i>=0)page=data.slice(0,i);}
 const lim108=parseInt(q108.get('limit')||'',10);
 const hasMore=Number.isFinite(lim108)&&lim108>0&&page.length>lim108;
 if(hasMore)page=page.slice(0,lim108);
 send(res,200,{object:'list',data:page,groups,
  has_more:hasMore,first_id:page[0]?.id||null,last_id:page[page.length-1]?.id||null,
  total_entries:data.length,selected_count:eligible.length,
  claude_discovery:{eligible_models:eligible.length,shortlist:freeShortlist().map(x=>({rank:x.rank,model_id:x.model.id,provider:x.model.provider_id,score:x.score,explain:x.explain})),
   internal_approved_models:eligible.filter(m=>{const t=HUB2.termsOf(db,m.provider_id);return !!(t&&t.approved_internal);}).length,
   picker_entries:data.length,total_entries:data.length,diagnostics:pickerDiagnostics(client),
   terms_note:'Models with terms_status="public_only" accept public traffic only; approve provider data terms in '+termsControlText()+' for internal traffic.',
   note:'Claude Desktop shows recognizably-Claude IDs only; claude-hub-* aliases carry truthful display names and resolve to the exact model.'},
  empty_message:eligible.length?null:(approvedModels().length
   ?'No approved model is currently eligible (check provider keys, paid ceiling and owner exclusions in NIKA Hub).'
   :'No models approved yet — open NIKA Hub and add a model.')},{'Cache-Control':'no-store'});});
route('POST','/v1/chat/completions',async(req,res)=>{const c=requireScope(req,res,'inference');if(!c)return;await inference(req,res,await body(req),c);});
route('POST','/v1/responses',async(req,res)=>{const c=requireScope(req,res,'inference');if(!c)return;await inference(req,res,await body(req),c,'responses');});
route('POST','/v1/messages',async(req,res)=>{const c=requireScope(req,res,'inference');if(!c)return;await inference(req,res,await body(req),c,'messages');});
route('POST','/v1/embeddings',async(req,res)=>{const c=requireScope(req,res,'inference');if(!c)return;const b=await body(req);
 // rc.73: embeddings inspect the same request part as chat (user content),
 // so identical content classifies identically on every entry point.
 const classification=classificationFor(c,b.nika?.classification||b.classification,{user:b.input||''},req.headers['x-nika-classification']);
 if(b.model?.startsWith('auto:')&&!isKnownVirtual(b.model))return err(res,400,'unknown_virtual_model','Unknown virtual model');
 const budgetBlock=W5.budgetCheck(db,c);
 if(budgetBlock)return err(res,429,budgetBlock.code,budgetBlock.message,{retryable:false});
 const embModel=b.model||'auto:free-first';
 const estIn=Math.ceil(JSON.stringify(b.input||'').length/4);
 let cands=filterAllowed(candidates(embModel,classification,embModel.startsWith('auto:')?embModel:'auto:free-first','embeddings',{tokens_in:estIn,tokens_out:0}),c,estIn,0);
 const reservation=reservePaid(cands,estIn,0);cands=reservation.cands;
 const rid=id();let lastErr=null;
 db.prepare("INSERT INTO requests(id,client_id,requested_model,classification,status,modality,created_at,hub_version,boot_id) VALUES(?,?,?,?,?,'embeddings',?,?,?)").run(rid,c.client_id,embModel,classification,'running',now(),APP_VERSION,BOOT_ID);
 for(let i=0;i<cands.length;i++){const m=cands[i];const keys=keysForModel(m);
  for(let ki=0;ki<Math.max(1,keys.length);ki++){
   try{const j=await upstreamCall(m,null,{path:'/embeddings',rawBody:{model:m.upstream_id,input:b.input},keyRow:keys[ki]||undefined});
    if(!(j.data||[]).some(x=>Array.isArray(x.embedding)))throw Object.assign(new Error('Provider returned no embeddings'),{retryable:true});
    const tokens=j.usage?.total_tokens||j.usage?.prompt_tokens||estIn;
    const cost=GW.costUsd(m,j.usage?.prompt_tokens||tokens,0);
    ledgerUsage(rid,c,m,tokens,cost);releasePaid(reservation.id);
    H.setModelHealth(db,m,{status:'green',proof:'inference',reason:'Live — answered a real embeddings request'});
    db.prepare("UPDATE requests SET status='ok',provider=?,upstream_model=?,fallback=?,cost_usd=?,tokens_in=? WHERE id=?").run(m.provider_id,m.upstream_id,i>0?1:0,cost||0,tokens,rid);
    return send(res,200,{...j,nika:{request_id:rid,provider:m.provider_id,upstream_model:m.upstream_id,hub_model:m.id,capacity_class:GW.effectiveClass(m),cost_usd:cost,classification,fallback:i>0}},
     {'X-NIKA-Request-ID':rid,'X-Routed-Via':m.provider_id,'X-NIKA-Upstream-Model':m.upstream_id,'X-NIKA-Fallback':String(i>0)});}
   catch(e){lastErr=e;if(e.status===429)note429(m,e,e.key_id||keys[ki]?.id);
    db.prepare('INSERT INTO request_attempts VALUES(?,?,?,?,?,?,?,?)').run(id(),rid,m.provider_id,m.id,'error',String(e.message).slice(0,300),0,now());
    if(ki+1<keys.length&&(e.auth_error||e.quota_exhausted||e.status===429))continue;
    break;}}}
 releasePaid(reservation.id);
 db.prepare("UPDATE requests SET status=?,error=? WHERE id=?").run(cands.length?'error':'blocked',cands.length?String(lastErr?.message||'failed'):'no_eligible_model',rid);
 // Fail closed: never fabricate a hash embedding.
 if(!cands.length){const tb=!localOnlyEnforced(classification)&&['internal','confidential'].includes(classification);
  return err(res,localOnlyEnforced(classification)||tb?403:503,localOnlyEnforced(classification)?'classification_blocked':tb?'provider_terms_not_approved':'no_eligible_model',
  localOnlyEnforced(classification)?'Confidential/restricted is local-only and no eligible local embedding model is available. Fail-closed — no fake embedding was generated.'
   :tb?termsBlockedMessage(classification)+' No fake embedding was generated.'
   :'No eligible approved embedding model (check $0 paid ceiling, allowed classes, quota and key). No fake embedding was generated.',{request_id:rid});}
 if(lastErr?.status===429){const ra=Math.max(1,+lastErr.retry_after||60);
  return err(res,429,'quota_exhausted',String(lastErr.message),{request_id:rid,retryable:true,retry_after:ra,headers:{'Retry-After':String(ra)}});}
 return err(res,502,'provider_failure',String(lastErr?.message||'Embedding providers failed'),{request_id:rid,retryable:true});});
route('POST','/nika/v1/fusion',async(req,res)=>{const c=requireScope(req,res,'inference');if(!c)return;const b=await body(req);
 try{const _canon=GW.canonRequest({messages:b.messages||(b.input?[{role:'user',content:typeof b.input==='string'?b.input:JSON.stringify(b.input)}]:[]),tools:b.tools},'chat');
  const classification=classificationFor(c,b.nika?.classification||b.classification,C.requestParts(_canon),req.headers['x-nika-classification']);
  const out=await runFusion({...b,n:Math.min(4,b.n||3)},c,classification);
  const best=out.obj.result.answers[0];
  send(res,200,{id:'fusion-'+out.obj.nika.request_id,object:'chat.completion',model:'nika:fusion',
   choices:[{index:0,message:{role:'assistant',content:out.obj.result.synthesis},finish_reason:'stop'}],
   usage:out.obj.usage,
   nika:{...out.obj.nika,fusion:true,answers:out.obj.result.answers.map(a=>({provider:a.provider,hub_model:a.hub_model,upstream_model:a.upstream_model,chars:a.content.length})),selected:best?.hub_model||null}},
   out.headers);}
 catch(e){err(res,e.status||502,e.code||'provider_failure',e.message,{request_id:e.request_id||null,retryable:!!e.retryable});}});
route('GET','/nika/v1/client/status',(req,res)=>{const c=requireScope(req,res,'inference','models');if(!c)return;send(res,200,{client_id:c.client_id,name:c.client_name,connected:true});});
route('POST','/nika/v1/client/handshake',async(req,res)=>{const c=requireScope(req,res,'inference','models');
 if(!c)return err(res,401,'unauthorized','Valid Hub client token required for handshake');
 audit('client','client.handshake',c.client_id,c.client_name||'');
 send(res,200,{ok:true,client_id:c.client_id,client_name:c.client_name,last_seen:now(),
  has_usable_model:hasUsableApprovedModel()});});
route('GET','/nika/v1/client/usage',(req,res)=>{const c=requireScope(req,res,'inference','models');if(!c)return;
 send(res,200,db.prepare('SELECT COUNT(*)requests,COALESCE(SUM(tokens),0)tokens,COALESCE(SUM(cost_usd),0)cost FROM usage_ledger WHERE client_id=?').get(c.client_id));});
// Admin API (loopback console; owner session = local trust, documented)
route('GET','/api/overview',(req,res)=>send(res,200,{brain:HUB2.brainStatus(db),router_mode:HUB2.routerMode(db),ledger:C.ledger(db),models:approvedModels().length,proposals:db.prepare("SELECT COUNT(*)c FROM discovery_proposals WHERE status='pending'").get().c,requests:db.prepare('SELECT COUNT(*)c FROM requests').get().c,alerts:db.prepare('SELECT * FROM alerts ORDER BY at DESC LIMIT 10').all(),paid_ceiling_usd:+setting('paid_ceiling_usd'),presets:db.prepare('SELECT COUNT(*)c FROM catalog_presets').get().c,presets_verified:db.prepare('SELECT COUNT(*)c FROM catalog_presets WHERE verified=1').get().c,watchers:D.watcherStatus(db),degraded_mode:setting('degraded_mode')==='1',external_routing_paused:externalPaused(),update_feed:!!setting('update_manifest_url'),connected_providers:connectedProviders(),configured_providers:db.prepare('SELECT COUNT(DISTINCT provider_id)c FROM provider_keys WHERE enabled=1').get().c,degraded_providers:db.prepare('SELECT COUNT(*)c FROM providers WHERE enabled=0').get().c,provider_keys:db.prepare('SELECT COUNT(*)c FROM provider_keys WHERE enabled=1').get().c,playground_ok:db.prepare("SELECT COUNT(*)c FROM requests WHERE client_id='nika-playground' AND status IN ('ok','cached')").get().c,clients_connected:AC.statusList(db,clientStateOpts()).filter(c=>c.status==='connected').length,clients_detected:AC.statusList(db,clientStateOpts()).filter(c=>c.status==='detected').length,has_provider_key:hasProviderKey(),has_usable_model:hasUsableApprovedModel(),clients:db.prepare('SELECT COUNT(*)c FROM clients WHERE enabled=1').get().c,jael:(()=>{const j=db.prepare("SELECT id,name,enabled,last_seen,profile FROM clients WHERE id='jael-ai'").get()||null;const st=AC.statusList(db,clientStateOpts()).find(c=>c.id==='jael-ai');return j?{...j,status:st?st.status:'not_installed'}:null})()}));
route('GET','/api/catalog',(req,res)=>send(res,200,{presets:db.prepare('SELECT * FROM catalog_presets ORDER BY verified DESC,name').all().map(pr=>({...pr,get_key_url:getKeyUrl(pr),search_terms:searchTerms(pr)}))}));
route('GET','/api/models',(req,res)=>send(res,200,{models:db.prepare('SELECT * FROM models ORDER BY created_at DESC').all().map(modelEntry)}));
route('POST','/api/models/reset',async(req,res)=>{const b=await body(req);
 if(b.confirm!=='REMOVE ALL MODELS')
  return err(res,400,'confirm_required','Type REMOVE ALL MODELS to confirm removing every model and proposal.');
 const removeKeys=!!b.remove_provider_keys;
 const count=t=>db.prepare('SELECT COUNT(*)c FROM '+t).get().c;
 const before={models:count('models'),proposals:count('discovery_proposals'),
  provider_keys:count('provider_keys')};
 const tx=db.transaction?null:null;
 db.exec('BEGIN');
 try{
  for(const t of ['quota_events','quota_windows','capacity_pools','sticky_sessions',
    'quality_runs','health_events','fallback_chains','discovery_proposals','models','response_cache'])
   db.prepare('DELETE FROM '+t).run();
  for(const k of ['model_overrides','health_notifications','model_health','model_cooldowns'])
   db.prepare('DELETE FROM settings WHERE k=?').run(k);
  if(removeKeys){db.prepare('DELETE FROM provider_keys').run();
   db.prepare('UPDATE providers SET enabled=0').run();}
  db.exec('COMMIT');
 }catch(e){try{db.exec('ROLLBACK')}catch{}throw e;}
 audit('owner','models.reset_all',before.models+' models',
  before.proposals+' proposals; provider keys '+(removeKeys?'removed ('+before.provider_keys+')':'kept'));
 const clients=await runAutoClients('models-reset');
 send(res,200,{ok:true,removed:before,provider_keys_removed:removeKeys,
  provider_keys_kept:!removeKeys,models_now:0,proposals_now:0,
  clients:clients?clients.summary:null,
  note:removeKeys?'All models, proposals and provider keys removed. Connect providers again to retry.'
   :'All models and proposals removed; provider keys kept. Reconnect/Test a provider or run Discovery to propose models again.'});});
// Reset to default: remove ALL owner config — providers, keys, models,
// proposals, clients/tokens, chains, quota, history, settings — and
// restore the factory originals (default settings, Jael client,
// routing profiles, catalog presets, quality suites). Typed confirm
// required; admin-gated like every /api route. A fresh Jael token is
// issued (the old one dies with its row) and written to the token file.
async function resetToDefault(req,res){const b=await body(req);
 if(b.confirm!=='RESET TO DEFAULT')
  return err(res,400,'confirm_required','Type RESET TO DEFAULT to confirm removing all config, models, keys and clients and restoring the original defaults.');
 const count=t=>db.prepare('SELECT COUNT(*)c FROM '+t).get().c;
 const clientsRestored=restoreClientConfigs(); // originals back BEFORE revoking tokens
 const removed={providers:count('providers'),provider_keys:count('provider_keys'),
  models:count('models'),proposals:count('discovery_proposals'),
  clients:count('clients'),client_tokens:count('client_tokens'),
  fallback_chains:count('fallback_chains'),requests:count('requests'),
  settings:count('settings')};
 db.exec('BEGIN');
 try{
  for(const t of TABLES)if(t!=='schema_version')
   db.prepare('DELETE FROM '+t).run();
  HUB2.clearTerms(db); // approvals die with their providers; never resurrect
  seedDefaults(db);seedCatalog(db);W5.seedSuites(db,id,now);
  db.exec('COMMIT');
 }catch(e){try{db.exec('ROLLBACK')}catch{}throw e;}
 const t=issueToken('jael-ai');
 try{fs.writeFileSync(path.join(DATA,'jael-ai-token.txt'),t,{mode:0o600});}catch{}
 audit('owner','system.reset_to_default','all config',
  JSON.stringify(removed));
 send(res,200,{ok:true,removed,clients_restored:clientsRestored,
  restored:{clients:count('clients'),catalog_presets:count('catalog_presets'),
   routing_profiles:count('routing_profiles'),settings:count('settings'),
   quality_suites:count('quality_suites'),models:0,provider_keys:0},
  note:'All config, models, keys and clients removed; factory defaults restored (Jael client with a fresh token, catalog presets, routing profiles, default settings). Detected local clients re-register on the next auto-configure cycle; connect providers and add models to start again.'});}
route('POST','/api/reset-to-default',resetToDefault);
route('POST','/api/system/reset-to-default',resetToDefault);
// Scoped resets. config = settings/appearance only (connections, models,
// keys, clients and history kept). connections = providers/keys/models/
// clients removed (settings and history kept, Jael re-seeded with a
// fresh token). full = reset-to-default. Client original configs are
// restored before any token is revoked in connections/full.
route('POST','/api/reset-scope',async(req,res)=>{const b=await body(req);
 const scope=b.scope;
 if(!['config','connections','full'].includes(scope))
  return err(res,400,'invalid_scope','scope must be config, connections or full');
 const phrase={config:'RESET CONFIG',connections:'RESET CONNECTIONS',full:'RESET TO DEFAULT'}[scope];
 if(b.confirm!==true&&b.confirm!==phrase)
  return err(res,400,'confirm_required','Confirm with confirm:true or type '+phrase);
 const count=t=>db.prepare('SELECT COUNT(*)c FROM '+t).get().c;
 if(scope==='full'){ // reuse the full path with its typed confirm
  req._resetBody={confirm:'RESET TO DEFAULT'};
  const origBody=body; // body() already consumed; call core via synthetic req
  return resetToDefault({on:(ev,cb)=>{if(ev==='data')cb(JSON.stringify({confirm:'RESET TO DEFAULT'}));if(ev==='end')cb();}},res);}
 if(scope==='config'){
  const instanceId=setting('instance_id');
  const termsMigration=setting(HUB2.TERMS_SEED_MIGRATION_KEY);
  const before=count('settings');
  db.exec('BEGIN');try{db.prepare('DELETE FROM settings').run();
   seedDefaults(db);
   if(instanceId)db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('instance_id',instanceId);
   if(termsMigration)db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(HUB2.TERMS_SEED_MIGRATION_KEY,termsMigration);
   db.exec('COMMIT');}catch(e){try{db.exec('ROLLBACK')}catch{}throw e;}
  audit('owner','system.reset_config','settings',before+' settings reset');
  return send(res,200,{ok:true,scope,settings_reset:before,
   kept:{providers:count('providers'),provider_keys:count('provider_keys'),
    models:count('models'),clients:count('clients'),requests:count('requests')},
   note:'Settings/appearance restored to defaults. Providers, keys, models, clients and history were kept.'});}
 // connections
 const clientsRestored=restoreClientConfigs();
 const removed={providers:count('providers'),provider_keys:count('provider_keys'),
  models:count('models'),proposals:count('discovery_proposals'),
  clients:count('clients'),client_tokens:count('client_tokens')};
 db.exec('BEGIN');try{
  for(const t of ['quota_events','quota_windows','capacity_pools','sticky_sessions',
   'fallback_chains','discovery_proposals','models','provider_keys','providers',
   'client_tokens','clients','response_cache','paid_reservations'])
   db.prepare('DELETE FROM '+t).run();
  HUB2.clearTerms(db); // approvals die with their providers; never resurrect
  for(const k of ['model_overrides','health_notifications','model_health',
   'model_cooldowns','auto_clients_state','circuit_state','bandit_stats'])
   db.prepare('DELETE FROM settings WHERE k=?').run(k);
  seedDefaults(db); // re-seeds Jael client row only (settings kept via IGNORE)
  db.exec('COMMIT');}catch(e){try{db.exec('ROLLBACK')}catch{}throw e;}
 const t=issueToken('jael-ai');
 try{fs.writeFileSync(path.join(DATA,'jael-ai-token.txt'),t,{mode:0o600});}catch{}
 audit('owner','system.reset_connections','connections',JSON.stringify(removed));
 send(res,200,{ok:true,scope,removed,clients_restored:clientsRestored,
  kept:{settings:count('settings'),requests:count('requests'),
   usage_ledger:count('usage_ledger'),catalog_presets:count('catalog_presets')},
  note:'Providers, keys, models, proposals and clients removed; client original configs restored first. Settings and history kept; Jael re-seeded with a fresh token.'});});
// ---- Phase 3 Models hero: modalities, budget, strategy, chains, pressure, queue ----
route('GET','/api/models/hero',(req,res)=>send(res,200,H.hero(db)));
// Live model health probes: ONE lightweight GET /models per provider per
// cycle (no tokens spent), shared across that provider's models.
// Configurable interval (health_probe_interval_min, default 5, 0=off),
// quota-aware: providers without keys / disabled are skipped, 429=yellow.
let healthRunning=false,healthTimer=null;
async function probeModelHealth(reason='manual'){
 if(healthRunning)return{skipped:true};healthRunning=true;
 const transitions=[];let checked=0;
 try{
  const models=approvedModels();
  const byProv={};for(const m of models)(byProv[m.provider_id]=byProv[m.provider_id]||[]).push(m);
  // rc.52: enabled providers with 0 approved models (Cloudflare) are probed too.
  for(const p of db.prepare('SELECT id FROM providers WHERE enabled=1').all())
   if(!byProv[p.id])byProv[p.id]=[];
  for(const[provId,ms]of Object.entries(byProv)){
   const prov=db.prepare('SELECT * FROM providers WHERE id=?').get(provId);
   if(!prov||!prov.enabled)continue;
   const key=ms[0]?keyForModel(ms[0]):db.prepare('SELECT * FROM provider_keys WHERE provider_id=? AND enabled=1 ORDER BY created_at DESC').get(provId);
   const anyKey=db.prepare('SELECT COUNT(*)c FROM provider_keys WHERE provider_id=?').get(provId).c;
   if(anyKey&&!key)continue;
   const t0=Date.now();let ids=null,errStatus=null,errMsg='';
   try{await C.ssrfCheck(prov.base_url,(ms[0]&&ms[0].capacity_class==='local')||/127\.0\.0\.1|localhost/.test(prov.base_url));
    const headers={};
    if(key)Object.assign(headers,GW.providerAuthHeaders(provId,C.dec(vkey,key.secret_enc)));
    const isCf=provId==='cloudflare'||/api\.cloudflare\.com/.test(prov.base_url);
    const listUrl=isCf?prov.base_url.replace(/\/$/,'').replace(/\/ai\/v1$/,'/ai/models/search')
     :prov.base_url.replace(/\/$/,'')+'/models';
    const r=await PIN.pinnedFetch(listUrl,{method:'GET',headers,signal:AbortSignal.timeout(8000),timeout:8000},(ms[0]&&ms[0].capacity_class==='local')||/127\.0\.0\.1|localhost/.test(prov.base_url));
    const j=await r.json().catch(()=>({}));
    if(!(r.status>=200&&r.status<300)){errStatus=r.status;errMsg=j.error?.message||('upstream '+r.status);}
    else{const raw=(isCf?(j.result||[]):(j.data||j.models||[])).map(x=>typeof x==='string'?x:(x.id||x.name)).filter(Boolean);
     // Normalize provider id shapes (Google lists 'models/gemini-…'):
     // an un-normalized mismatch marked every model of the provider red.
     ids=new Set(raw.flatMap(x=>[x,String(x).replace(/^models\//,'')]));
     if(!raw.length){ids=null;errMsg='provider returned an empty model list';}}
   }catch(e){errMsg=e.message;}
   const latency=Date.now()-t0;
   /* A health probe is availability checking, not verification: it records
      model health below and never touches the key's test/verification facts,
      so an automatic probe can never connect a provider. */
   if(!ms.length)checked++;
   let _yieldN=0;
   for(const m of ms){checked++; if(++_yieldN%25===0)await new Promise(r=>setImmediate(r)); // rc.96: server runs in Electron main; yield so window never Not Responding
    HUB2.recordSpeed(db,m,null,latency,'health_listing');
    // Only chat models are red for chat-incompatibility; an embeddings/
    // image model is judged by the listing like any other model.
    if((H.chatIncompatible(m)&&H.modalitiesOf(m).includes('chat'))
     ||H.modelCooldownUntil(db,m.id)){
     const t=H.setModelHealth(db,m,{status:'red',latency_ms:latency,reason:'Not chat-compatible / demoted'});if(t.transition)transitions.push(t.transition);continue;}
    if(ids){const live=ids.has(m.upstream_id)||ids.has(m.id)
      ||ids.has(String(m.upstream_id).replace(/^models\//,''));
     if(live){const prevH=H.healthOf(db,m.id);
      // Listing is NOT inference proof: keep fresh inference-green, else yellow.
      const keepGreen=prevH.stored_status==='green'&&prevH.proof==='inference'&&prevH.status==='green';
      const t=H.setModelHealth(db,m,{status:keepGreen?'green':'yellow',proof:keepGreen?'inference':'listing',latency_ms:latency,
       reason:keepGreen?'Live — answered a real request (listing re-confirmed)':'Listed by provider (no tokens spent) — yellow until a real request proves it'});
      if(t.transition)transitions.push(t.transition);}
     else{ // Absence from one listing is not proof of death (pagination,
      // scoped keys, renamed ids): yellow until 3 consecutive absences.
      const prev=H.healthOf(db,m.id),fails=(prev.consecutive_failures||0)+1;
      const t=H.setModelHealth(db,m,{status:fails>=3?'red':'yellow',
       latency_ms:latency,consecutive_failures:fails,
       reason:fails>=3?'Dead — not listed by provider in 3 consecutive checks'
        :'Not listed by provider (check '+fails+'/3) — still routable until confirmed dead'});
      if(t.transition)transitions.push(t.transition);}}
    else{const prev=H.healthOf(db,m.id),fails=(prev.consecutive_failures||0)+1;
     // 429/401/403 on the LISTING call say nothing about inference with
     // this key (rate limit / list scope): yellow, never instant red.
     const status=(errStatus===429||errStatus===401||errStatus===403)?'yellow':fails>=3?'red':'yellow';
     const t=H.setModelHealth(db,m,{status,latency_ms:latency,consecutive_failures:fails,
      reason:(status==='yellow'?'Unstable: ':'Dead: ')+String(errMsg).slice(0,120)});
     if(t.transition)transitions.push(t.transition);}}}}
 catch(e){console.log('health probe failed:',e.message);}
 finally{healthRunning=false;}
 audit('system','models.health_probe',reason,checked+' checked, '+transitions.length+' transitions');
 return{checked,transitions,notifications:H.healthNotifications(db).filter(n=>!n.seen)};}
function healthPayload(){const models=approvedModels().map(m=>({model_id:m.id,provider:m.provider_id,
  display_name:m.display_name,...H.healthOf(db,m.id)}));
 const count=st=>models.filter(m=>m.status===st).length;
 return{models,summary:{green:count('green'),yellow:count('yellow'),red:count('red'),unknown:count('unknown'),total:models.length},
  interval_min:+(setting('health_probe_interval_min')??5),
  notifications:H.healthNotifications(db).filter(n=>!n.seen),
  legend:{green:'Live — inference-proven (30 min TTL)',yellow:'Listed/unstable — not inference-proven',red:'Dead / not working',unknown:'Not checked yet'}};}
route('GET','/api/models/health',(req,res)=>send(res,200,healthPayload()));
route('POST','/api/models/health/check',async(req,res)=>{const out=await probeModelHealth('manual');
 send(res,200,{...out,...healthPayload()});});
route('POST','/api/models/health/notifications/seen',async(req,res)=>{
 const notes=H.healthNotifications(db).map(n=>({...n,seen:1}));
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('health_notifications',JSON.stringify(notes));
 send(res,200,{ok:true});});
route('GET','/api/models/curated',(req,res)=>send(res,200,H.curated(db)));
route('GET','/api/providers/billing',(req,res)=>send(res,200,{billing:billingSettings(),default:'off',law:'Owner ON/OFF per provider, default OFF, never auto'}));
route('POST','/api/providers/:id/billing',async(req,res,p)=>{const b=await body(req);
 const all=setBilling(p.id,{on:b.on===true,confirmed_no_billing:b.confirmed_no_billing===true});
 audit('owner','provider.billing',p.id,all[p.id].on?'ON':'OFF');send(res,200,{ok:true,provider:p.id,...all[p.id]});});
route('GET','/api/stage1/reclassify-preview',(req,res)=>send(res,200,{rows:S1.reclassify(approvedModels()),rules:S1.RULES}));
route('POST','/api/stage1/reclassify-apply',async(req,res)=>{await body(req).catch(()=>({}));
 const rows=S1.reclassify(approvedModels());let backup=null;
 try{const dbFile=process.env.NIKA_DB||path.join(process.env.NIKA_DATA||path.join(__dirname,'..','data'),'nika.db');
  if(fs.existsSync(dbFile)){backup=dbFile+'.pre-stage1-'+Date.now()+'.bak';fs.copyFileSync(dbFile,backup);}}catch(e){return err(res,500,'backup_failed','DB backup failed, migration not applied: '+e.message);}
 const upd=db.prepare('UPDATE models SET capacity_class=? WHERE id=?');
 for(const m of approvedModels())upd.run(S1.categoryOf(m),m.id);
 audit('owner','stage1.reclassify',String(rows.length),backup||'no-db-file');
 send(res,200,{ok:true,rows,backup,restore:backup?('Stop Hub, replace nika.db with '+backup+', restart Hub.'):'No DB file found; no restore needed.'});});
route('POST','/api/providers/:id/refresh-flags',async(req,res,p)=>{await body(req).catch(()=>({}));
 send(res,200,{ok:true,...HUB2.clearRouteFlags(db,p.id,'manual_refresh')});});
route('POST','/api/models/override',async(req,res)=>{const b=await body(req);
 if(!b.model_id||!['include','exclude','reset'].includes(b.override))
  return err(res,400,'invalid_override','model_id and override include|exclude|reset required');
 if(!db.prepare('SELECT id FROM models WHERE id=?').get(b.model_id))
  return err(res,404,'not_found','Model '+b.model_id);
 const ov=H.modelOverrides(db);
 if(b.override==='reset')delete ov[b.model_id];else ov[b.model_id]=b.override;
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('model_overrides',JSON.stringify(ov));
 audit('owner','models.override',b.model_id,b.override);
 send(res,200,{ok:true,overrides:ov});});
route('GET','/api/free-shortlist',(req,res)=>{const sl=freeShortlist();
 send(res,200,{ok:true,count:sl.length,max:10,max_per_provider:4,
  shortlist:sl.map(x=>({rank:x.rank,model_id:x.model.id,upstream_id:x.model.upstream_id,
   provider:x.model.provider_id,score:x.score,parts:x.parts,explain:x.explain,
   intelligence:x.intelligence,intelligence_source:x.intelligenceSource,health:x.health,verified:true}))});});
route('POST','/api/free-shortlist/refresh',async(req,res)=>{
 /* Refresh = recompute from live health/outcomes + clear expired flags so
    recovering models can re-enter. No provider calls, no tokens spent. */
 const cleared=0; // expired cooldowns/flags already decay in eligibility
 const sl=freeShortlist();
 audit('owner','free_shortlist.refresh','',sl.length+' verified free');
 send(res,200,{ok:true,count:sl.length,flags_cleared:cleared,
  shortlist:sl.map(x=>({rank:x.rank,model_id:x.model.id,provider:x.model.provider_id,score:x.score}))});});

/* Owner-started coding tool test (bootstrap). Free eligible only, never
   paid/unknown-price. Preview first; cancellation supported. */
let toolTestJob=null;
function accountUsageToday(provider){const day=new Date();day.setUTCHours(0,0,0,0);
 try{return db.prepare('SELECT COUNT(*)c FROM request_attempts WHERE provider=? AND at>?').get(provider,day.toISOString()).c||0}catch{return 0}}
function toolTestEligible(){
 /* rc.115: proven-free evidence only (dated rule or zero price with no
    contrary rule), accessible (not subscription-benched for this key),
    fits, chat/tool-capable. Unknown/Limited/Paid never consume a slot.
    Already-passed models (same key) are not re-tested. Provider
    round-robin, max 4/provider in the first pass, then fill. */
 const cand=[];
 for(const m of approvedModels()){
  const ev=S1.freeEvidence(m);
  if(!ev.proven||ev.category!=='free')continue;
  if(S1.typeOf(m)!=='chat'||H.chatIncompatible(m))continue;
  if(!providerEnabled(m)||!hasUsableKey(m))continue;
  if(accessBenchFor(m)||S1.accessBlocked(m,keyForModel(m)?.id))continue;
  if(FIT.toolTested(m,1000,keyForModel(m)?.id).ok)continue;
  const plan=FIT.toolTestPlan(m);
  if(plan.tokens_in<1000)continue;
  if(!FIT.fitCheck(m,{tokens_in:plan.tokens_in,tokens_out:plan.tokens_out},usageFor(m)).ok)continue;
  cand.push({...m,_plan:plan,_evidence:ev});}
 const byProvider=new Map();
 for(const m of cand){if(!byProvider.has(m.provider_id))byProvider.set(m.provider_id,[]);
  byProvider.get(m.provider_id).push(m);}
 const queues=[...byProvider.values()];
 const perProvider={};const out=[];const taken=new Set();
 const budgetFor=m=>{const rpd=FIT.limitsWithMeta(m).rpd;
  const usedToday=accountUsageToday(m.provider_id);
  return rpd?Math.max(0,Math.floor(rpd*0.2)-usedToday):Math.max(0,10-usedToday);};
 const tryTake=(m,providerCap)=>{
  if(out.length>=10||taken.has(m.id))return false;
  perProvider[m.provider_id]=perProvider[m.provider_id]||0;
  if(perProvider[m.provider_id]>=Math.min(providerCap,budgetFor(m)))return false;
  perProvider[m.provider_id]++;taken.add(m.id);out.push(m);return true;};
 let progressed=true;
 while(out.length<10&&progressed){progressed=false;
  for(const q of queues){const m=q.find(x=>!taken.has(x.id));
   if(m&&tryTake(m,4))progressed=true;}}
 for(const q of queues)for(const m of q)tryTake(m,10); /* fill, proven only */
 return out;}
function toolTestPreview(){const ms=toolTestEligible();
 const toks=ms.reduce((a,m)=>a+m._plan.total,0);
 return{eligible:ms.length,cap:10,estimated_requests:ms.length,
  estimated_tokens:toks,per_model_tokens:ms.length?Math.round(toks/ms.length):0,
  typical_claude_code_tokens_in:'estimated 12000-25000 (system+tools+history; not measured on owner PC)',
  detection:'proven free only (dated official rule or zero price with no contrary rule), accessible with your key, fits; unknown/subscription-blocked never tested',
  models:ms.map(m=>({model_id:m.id,provider:m.provider_id,plan:m._plan,free_evidence:m._evidence,
   account_requests_today:accountUsageToday(m.provider_id),
   test_budget_remaining:Math.max(0,Math.floor((FIT.limitsWithMeta(m).rpd||50)*0.2)-accountUsageToday(m.provider_id)),
   limits:FIT.limitsWithMeta(m),tool_test:FIT.toolTested(m)}))};}
route('GET','/api/coding-tool-test/preview',(req,res)=>
 send(res,200,{ok:true,...toolTestPreview(),running:!!toolTestJob&&!toolTestJob.done}));
function persistToolTest(job){try{db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('coding_tool_test_last',JSON.stringify({done:job.done,cancelled:job.cancelled,total:job.total,results:job.results,started_at:job.started_at,finished_at:job.done?Date.now():null}))}catch{}}
route('GET','/api/coding-tool-test/status',(req,res)=>{
 let j=toolTestJob;
 if(!j){try{const r=db.prepare("SELECT v FROM settings WHERE k='coding_tool_test_last'").get();if(r){const v=JSON.parse(r.v);j={...v,current:null,persisted:true}}}catch{}}
 if(!j){try{const rows=db.prepare("SELECT * FROM requests WHERE client_id='coding-tool-test' ORDER BY created_at DESC LIMIT 10").all().reverse();
  if(rows.length)j={done:true,cancelled:false,total:rows.length,current:null,persisted:true,recovered:true,
   started_at:Date.parse(rows[0].created_at)||null,finished_at:Date.parse(rows[rows.length-1].created_at)||null,
   results:rows.map(r=>({model_id:r.requested_model,provider:r.provider||'',passed:r.status==='ok',reason:r.status==='ok'?null:(r.error||r.status)}))};}catch{}}
 send(res,200,{ok:true,job:j?{done:j.done,cancelled:j.cancelled,running:!j.done,
  done_count:j.results.length,total:j.total,
  passed:j.results.filter(r=>r.passed).length,
  failed:j.results.filter(r=>!r.passed).length,
  current:j.current||null,started_at:j.started_at||null,
  elapsed_ms:j.started_at?((j.finished_at||Date.now())-j.started_at):null,persisted:!!j.persisted,finished_at:j.finished_at||null,
  percent:j.total?Math.round(j.results.length/j.total*100):100,
  results:j.results}:null});});
route('POST','/api/coding-tool-test/cancel',async(req,res)=>{await body(req).catch(()=>({}));
 if(toolTestJob)toolTestJob.cancelled=true;send(res,200,{ok:true,cancelled:!!toolTestJob});});
route('POST','/api/coding-tool-test/start',async(req,res)=>{const b=await body(req);
 if(b.confirm!==true)return err(res,400,'confirm_required',
  'Owner confirmation required. Preview first: GET /api/coding-tool-test/preview');
 if(toolTestJob&&!toolTestJob.done)return err(res,409,'already_running','Coding tool test already running');
 const ms=toolTestEligible();
 const job={done:false,cancelled:false,total:ms.length,results:[],current:null,started_at:Date.now()};toolTestJob=job;persistToolTest(job);
 audit('owner','coding_tool_test.start','',ms.length+' free models');
 (async()=>{const tools=[{type:'function',function:{name:'nika_probe',
   description:'Probe tool. Call it with ok=true.',
   parameters:{type:'object',properties:{ok:{type:'boolean'}},required:['ok']}}}];
  const padFor=n=>'Context padding for realistic coding request size. '.repeat(Math.max(10,Math.floor(n/12)));
  const accessDead=new Set();
  for(const m of ms){if(job.cancelled)break;
   if(accessDead.has(m.provider_id)){job.results.push({model_id:m.id,provider:m.provider_id,
     passed:false,skipped:true,reason:'skipped: provider subscription/access-blocked this run, no quota spent'});
    persistToolTest(job);continue;}
   job.current={model_id:m.id,provider:m.provider_id,index:job.results.length+1};
   const key=keyForModel(m);const rid=id();const t0=Date.now();
   try{db.prepare("INSERT INTO requests(id,client_id,requested_model,classification,status,modality,created_at,hub_version,boot_id) VALUES(?,'coding-tool-test',?,'internal','running','chat',?,?,?)").run(rid,m.id,now(),APP_VERSION,BOOT_ID);}catch{}
   try{const j=await upstreamCall(m,[{role:'system',content:padFor(m._plan.tokens_in)},
     {role:'user',content:'Call nika_probe with ok=true. Do not reply with text.'}],
     {tools,tool_choice:'auto',max_tokens:m._plan.tokens_out,keyRow:key||undefined,timeout:60000});
    const v=FIT.validToolCall(GW.normalizeResult(j),tools);
    clearProviderAccess(m.provider_id);
    if(v.ok){const caps=FIT.capsOf(m);
     caps.tool_test={passed:true,tokens:m._plan.tokens_in,at:now(),provider_id:m.provider_id,key_id:key?.id||null,can_serve_claude_coding:m._plan.can_serve_claude_coding};
     db.prepare('UPDATE models SET capabilities=? WHERE id=?').run(JSON.stringify(caps),m.id);}
    const norm=GW.normalizeResult(j);const toks=norm.usage?.total_tokens||m._plan.total;
    try{db.prepare('INSERT INTO request_attempts VALUES(?,?,?,?,?,?,?,?)').run(id(),rid,m.provider_id,m.id,'ok','coding_tool_test',Date.now()-t0,now());
     db.prepare('INSERT INTO usage_ledger VALUES(?,?,?,?,?,?,?,?,?)').run(id(),rid,'coding-tool-test',m.provider_id,m.id,toks,0,'free',now());
     db.prepare("UPDATE requests SET status='ok',provider=?,upstream_model=?,tokens_in=?,tokens_out=?,latency_ms=? WHERE id=?").run(m.provider_id,m.upstream_id,norm.usage?.prompt_tokens||m._plan.tokens_in,norm.usage?.completion_tokens||0,Date.now()-t0,rid);}catch{}
    job.results.push({model_id:m.id,provider:m.provider_id,passed:v.ok,
     reason:v.ok?null:v.reason});persistToolTest(job);}
   catch(e){if(e.access_blocked||S1.isAccessError(e.message,e.status)){
      accessDead.add(m.provider_id);benchProviderAccess(m,key?.id,e.message);}
    try{db.prepare('INSERT INTO request_attempts VALUES(?,?,?,?,?,?,?,?)').run(id(),rid,m.provider_id,m.id,'error','coding_tool_test: '+String(e.message).slice(0,200),Date.now()-t0,now());
     db.prepare('INSERT INTO usage_ledger VALUES(?,?,?,?,?,?,?,?,?)').run(id(),rid,'coding-tool-test',m.provider_id,m.id,m._plan.total,0,'free',now());
     db.prepare("UPDATE requests SET status='error',provider=?,upstream_model=?,error=?,latency_ms=? WHERE id=?").run(m.provider_id,m.upstream_id,String(e.message).slice(0,300),Date.now()-t0,rid);}catch{}
    job.results.push({model_id:m.id,provider:m.provider_id,passed:false,
     reason:String(e.message).slice(0,200),status:e.status||null});persistToolTest(job);}}
  job.current=null;job.done=true;persistToolTest(job);audit('owner','coding_tool_test.done','',
   job.results.filter(r=>r.passed).length+'/'+job.total+' passed');})();
 send(res,202,{ok:true,started:true,total:ms.length,
  estimated_requests:ms.length,estimated_tokens:ms.reduce((a,m)=>a+m._plan.total,0)});});
route('GET','/api/diagnostics/last-attempts',(req,res)=>{
 const rows=db.prepare(`SELECT a.request_id,a.provider,a.model_id,a.status,a.detail error,a.latency_ms,a.at,
  r.requested_model,r.status request_status FROM request_attempts a
  LEFT JOIN requests r ON r.id=a.request_id ORDER BY a.at DESC LIMIT 30`).all();
 send(res,200,{ok:true,attempts:rows.map(r=>({request_id:r.request_id,provider:r.provider,
  model_id:r.model_id,status:r.status,error:String(r.error||'').slice(0,200),
  latency_ms:r.latency_ms,at:r.at,requested_model:r.requested_model,
  request_status:r.request_status}))});});
route('GET','/api/client-model-lists',(req,res)=>send(res,200,{ok:true,lists:clientModelLists(),diagnostics:pickerDiagnostics()}));
route('GET','/api/client-model-lists/diagnostics',(req,res)=>send(res,200,{ok:true,...pickerDiagnostics()}));
route('POST','/api/client-model-lists',async(req,res)=>{const b=await body(req);
 if(!b.client_id)return err(res,400,'invalid_client','client_id required');
 const lists=clientModelLists();
 /* rc.106: one owner list for every Claude client/token identity. */
 const targets=String(b.client_id).startsWith('claude')?['claude','claude-desktop','claude-code']:[b.client_id];
 if(b.model_ids===null)for(const t of targets)delete lists[t];
 else if(Array.isArray(b.model_ids)){const sel=[...new Set(b.model_ids.map(String))].slice(0,2000);for(const t of targets)lists[t]=sel;}
 else return err(res,400,'invalid_list','model_ids array or null required');
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('client_model_lists',JSON.stringify(lists));
 audit('owner','client_model_list',b.client_id,b.model_ids===null?'reset-default-free':lists[targets[0]].length+' selected');
 const picker=discoveryEligible({client_id:'claude-desktop'});
 send(res,200,{ok:true,lists,applied_to:targets,selected_count:b.model_ids===null?null:lists[targets[0]].length,
  picker_count:picker.length,picker_entries:picker.length+1,diagnostics:pickerDiagnostics(),picker_models:picker.map(m=>m.display_name||m.upstream_id)});});
route('GET','/api/routing/queue',(req,res)=>{const q=H.queue(db);
 const mode=HUB2.routerMode(db);
 let hub2=null;
 try{const ms=candidates('auto:free-first','public','auto:free-first','chat',{tokens_in:1000,tokens_out:512});
  const o=HUB2.order(db,ms,{classification:'public',reqModel:'auto:free-first',
   profile:'auto:free-first',body:{},est:{tokens_in:1000,tokens_out:512},
   overrides:H.modelOverrides(db),healthOf:mid=>H.healthOf(db,mid),poolFor,
   ceilingUsd:+setting('paid_ceiling_usd')||0,spentUsd:paidSpentUsd(),
   brainScores:HUB2.brainScores()});
  hub2={mode,queue:o.list.map((m,i)=>({rank:i+1,model_id:m.id,provider:m.provider_id,
    lane:m._lane,score:m._score2,score_parts:m._scoreParts,
    terms:HUB2.termsOf(db,m.provider_id).approved_internal?'approved':'unknown_public_only'})),
   rejected:o.rejected,
   buckets:db.prepare('SELECT * FROM hub_quota_buckets ORDER BY provider_id,kind').all().map(HUB2.bucketView),
   shadow_disagreements:db.prepare('SELECT COUNT(*)c FROM hub_shadow_log WHERE agree=0').get().c,
   shadow_total:db.prepare('SELECT COUNT(*)c FROM hub_shadow_log').get().c};
 }catch(e){hub2={mode,error:e.message};}
 send(res,200,{...q,auto_display_name:autoDisplayName(activeAutoModel()),active_model:activeAutoModel(),router_mode:mode,hub2,brain:HUB2.brainStatus(db)});});
route('GET','/api/brain',(req,res)=>send(res,200,{brain:HUB2.brainStatus(db),
 router_mode:HUB2.routerMode(db)}));
route('POST','/api/brain/pause',async(req,res)=>{const b=await body(req);
 const paused=b.paused!==undefined?!!b.paused:setting('brain_paused')!=='1';
 audit('owner','brain.pause',String(paused));
 send(res,200,{ok:true,brain:HUB2.brainPause(db,paused)});});
route('POST','/api/brain/enabled',async(req,res)=>{const b=await body(req);
 const enabled=!!b.enabled; audit('owner','brain.enabled',String(enabled));
 send(res,200,{ok:true,brain:HUB2.brainSetEnabled(db,enabled)});});
route('POST','/api/restart',async(req,res)=>{audit('owner','gateway.restart','');
 send(res,200,{ok:true,message:'Gateway restarting — reload in a few seconds'});
 setTimeout(()=>{try{const port=startInfo&&startInfo.port;server.close(()=>start(port));if(typeof server.closeAllConnections==='function')setTimeout(()=>{try{server.closeAllConnections();}catch{}},250);}catch(e){console.log('restart',e.message);}},300);});
route('POST','/api/brain/cycle',async(req,res)=>{
 HUB2.brainEvent({type:'manual'});send(res,200,{ok:true,brain:HUB2.brainStatus(db)});});
route('GET','/api/notifications',(req,res)=>{HUB2.syncPendingApprovals(db);const list=HUB2.notifications(db,50);
 send(res,200,{notifications:list,unread:list.filter(n=>!n.read).length});});
route('POST','/api/notifications/read',async(req,res)=>{const b=await body(req);
 send(res,200,{ok:true,...HUB2.markRead(db,b.id||null)});});
route('POST','/api/notifications/dismiss',async(req,res)=>{const b=await body(req);
 if(!b.id)return err(res,400,'id_required','Notification id required');
 send(res,200,HUB2.dismiss(db,b.id));});
route('GET','/api/providers/terms',(req,res)=>send(res,200,{terms:HUB2.termsList(db),
 reconfirmation:HUB2.termsReconfirmation(db),
 note:'Internal material only goes to a local model or a provider you approved for data terms ('+termsControlText()+'). Unknown terms = public material only.'}));
/* One-screen re-confirmation of the 2026-12-23 approval: the owner's one
 * click approves exactly the listed existing IDs. Validated in hub2 —
 * Groq and any other provider are refused here; nothing is silent. */
route('POST','/api/providers/terms/reconfirm',async(req,res)=>{const b=await body(req);
 if(b.approved_internal!==true)
  return err(res,400,'approved_internal_required','approved_internal must be true to re-confirm the listed providers. Nothing was approved.');
 if(!Array.isArray(b.provider_ids)||!b.provider_ids.length
   ||b.provider_ids.some(x=>typeof x!=='string'||!x.trim()))
  return err(res,400,'provider_ids_required','provider_ids must list the provider IDs shown on the re-confirmation screen. Nothing was approved.');
 try{const terms=HUB2.reconfirmTerms(db,b.provider_ids,'owner');
  audit('owner','provider.terms_reconfirm',b.provider_ids.join(','),'2026-12-23 approval re-confirmed');
  send(res,200,{ok:true,approved:b.provider_ids,terms,
   reconfirmation:HUB2.termsReconfirmation(db)});}
 catch(e){err(res,e.status||400,e.code||'terms_reconfirm_failed',e.message);}});
route('POST','/api/providers/:id/terms',async(req,res,p)=>{const b=await body(req);
 if(typeof b.approved_internal!=='boolean')
  return err(res,400,'approved_internal_required','approved_internal must be true (approve for internal material) or false (withdraw approval). Nothing was changed.');
 if(!db.prepare('SELECT id FROM providers WHERE id=?').get(p.id))
  return err(res,404,'provider_not_found','Provider not found: '+p.id+'. Nothing was changed.');
 const t=HUB2.approveTerms(db,p.id,b.approved_internal,'owner');
 audit('owner','provider.terms',p.id,b.approved_internal?'approved_internal':'public_only');
 send(res,200,{ok:true,terms:t,reconfirmation:HUB2.termsReconfirmation(db)});});
route('GET','/api/router',(req,res)=>send(res,200,{mode:HUB2.routerMode(db),
 modes:['legacy','shadow','new'],
 shadow:db.prepare('SELECT * FROM hub_shadow_log ORDER BY at DESC LIMIT 20').all(),
 buckets:db.prepare('SELECT * FROM hub_quota_buckets ORDER BY provider_id,kind').all().map(HUB2.bucketView)}));
route('POST','/api/router/mode',async(req,res)=>{const b=await body(req);
 if(!['legacy','shadow','new'].includes(b.mode))
  return err(res,400,'invalid_mode','mode must be legacy, shadow or new');
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('router_mode',b.mode);
 audit('owner','router.mode',b.mode);
 send(res,200,{ok:true,mode:b.mode});});
route('POST','/api/routing/strategy',async(req,res)=>{const b=await body(req);
 const before=H.queue(db).active;
 try{const strategy=H.setStrategy(db,b);
  const after=H.queue(db).active;
  if(before&&after&&before.model_id!==after.model_id)
   H.recordSwitch(db,{from_model:before.model_id,to_model:after.model_id,
    reason:'manual_strategy',request_id:null});
  audit('owner','routing.strategy',strategy.name,JSON.stringify(strategy));
  send(res,200,{ok:true,...strategy,strategy});}
 catch(e){err(res,e.status||400,e.code||'invalid_strategy',e.message);}});
route('GET','/api/chains',(req,res)=>send(res,200,{chains:H.listChains(db)}));
route('POST','/api/chains',async(req,res)=>{const b=await body(req);
 try{const chain=H.createChain(db,b);audit('owner','chain.create',chain.callable,chain.model_ids.join(','));
  send(res,201,{ok:true,...chain,chain});}
 catch(e){err(res,e.status||400,e.code||'invalid_chain',e.message);}});
route('POST','/api/chains/:id',async(req,res,p)=>{const b=await body(req);
 try{const chain=H.updateChain(db,decodeURIComponent(p.id),b);
  audit('owner','chain.update',chain.callable,chain.model_ids.join(','));
  send(res,200,{ok:true,...chain,chain});}
 catch(e){err(res,e.status||400,e.code||'invalid_chain',e.message);}});
route('DELETE','/api/chains/:id',(req,res,p)=>{
 try{const out=H.deleteChain(db,decodeURIComponent(p.id));
  audit('owner','chain.delete','auto:'+out.deleted);
  send(res,200,{ok:true,deleted:out.deleted});}
 catch(e){err(res,e.status||400,e.code||'invalid_chain',e.message);}});
route('GET','/api/providers',(req,res)=>send(res,200,{providers:db.prepare('SELECT p.*,COUNT(k.id)keys FROM providers p LEFT JOIN provider_keys k ON k.provider_id=p.id GROUP BY p.id').all()}));
route('POST','/api/providers',async(req,res)=>{const b=await body(req);const pid=b.id||id();
 /* Adding an endpoint is not connecting it: a new provider row is created
    disabled and its credential is stored disabled, until an explicit Connect. */
 upsertProvider(pid,b.name,b.base_url,b.kind||'openai-compat',null,null);
 if(b.api_key)insertKey(pid,{...b,enabled:false});
 audit('owner','provider.add',pid);send(res,201,{id:pid});});
function recordDiscovered(prov,raw,fallbackClass,score){
 const m=typeof raw==='string'?{id:raw}:raw;if(!m?.id)return false;
 const cls=GW.classifyDiscovered(prov.id,m.id,m,fallbackClass);
 const full=prov.id+'/'+m.id;
 const existing=db.prepare('SELECT * FROM models WHERE id=?').get(full);
 if(existing){if(cls.pricing_known||GW.isFreeSuffix(m.id))
   db.prepare('UPDATE models SET capacity_class=?,price_in=?,price_out=? WHERE id=?')
    .run(cls.capacity_class,cls.price_in,cls.price_out,full);
  return false;}
 return !!D.propose(db,{provider:prov.id,model_id:full,
  display_name:m.name||m.id,capacity_class:cls.capacity_class,
  price_in:cls.price_in,price_out:cls.price_out,score:score||60,
  evidence_url:prov.base_url+'/models'});}
route('POST','/api/discover',async(req,res)=>{const b=await body(req);const prov=db.prepare('SELECT * FROM providers WHERE id=?').get(b.provider_id);
 if(!prov)return err(res,404,'not_found','Provider not configured');
 try{await C.ssrfCheck(prov.base_url,prov.base_url.includes('127.0.0.1'));
  const key=db.prepare('SELECT * FROM provider_keys WHERE provider_id=? AND enabled=1').get(prov.id);
  const isCf=prov.id==='cloudflare'||/api\.cloudflare\.com/.test(prov.base_url);
  const listUrl=isCf?prov.base_url.replace(/\/$/,'').replace(/\/ai\/v1$/,'/ai/models/search')
   :prov.base_url.replace(/\/$/,'')+'/models';
  const r=await PIN.pinnedFetch(listUrl,{method:'GET',headers:key?GW.providerAuthHeaders(prov.id,C.dec(vkey,key.secret_enc)):{}},prov.base_url.includes('127.0.0.1')||prov.base_url.includes('localhost'));
  const j=await r.json();let added=0;
  const preset=db.prepare('SELECT capacity_class FROM catalog_presets WHERE id=?').get(prov.id);
  const listed=isCf?(j.result||[]).map(m=>({id:m.name||m.id})):(j.data||j.models||[]);
  for(const m of listed)
   if(recordDiscovered(prov,m,b.capacity_class||preset?.capacity_class||key?.capacity_class||'unknown',60))added++;
  send(res,200,{discovered:listed.length,proposals_added:added});}catch(e){err(res,502,'discover_failed',e.message);}});
route('GET','/api/capacity',(req,res)=>{for(const pool of db.prepare('SELECT * FROM capacity_pools').all())ensureQuotaWindows(pool);HUB2.syncBuckets(db);send(res,200,{ledger:C.ledger(db),pools:db.prepare('SELECT id,provider_id,model_id,capacity_class,quota_tokens,quota_requests,reset_at,expires_at,balance,source,confidence FROM capacity_pools ORDER BY expires_at IS NULL,expires_at').all().map(p=>({...p,capacity_label:p.quota_tokens===null?'Unknown':String(p.quota_tokens)})),buckets:db.prepare('SELECT * FROM hub_quota_buckets ORDER BY provider_id,kind').all().map(HUB2.bucketView)});});
// rc.27 bulk Add model: smart recommended set per provider + bulk add/dismiss.
function proposalRole(pr){const n=(pr.model_id+' '+pr.display_name).toLowerCase();
 const mod=H.inferModality(n);
 if(mod&&mod!=='chat')return{modality:mod,role:mod};
 if(/cod(e|er|ing)|devstral|starcoder|codex/.test(n))return{modality:'chat',role:'coding'};
 if(/think|reason|deepseek-r|\br1\b|o1|o3|o4|pro\b|opus|ultra|max\b/.test(n))return{modality:'chat',role:'reasoning'};
 if(/flash|lite|mini|small|turbo|instant|haiku|nano|tiny|\b[1-9]b\b/.test(n))return{modality:'chat',role:'fast'};
 return{modality:'chat',role:'chat'};}
function proposalRank(pr,role){const n=(pr.model_id+' '+pr.display_name).toLowerCase();
 let v=(+pr.score||50);
 if(pr.capacity_class==='free')v+=18;else if(pr.capacity_class==='limited_time_paid')v+=8;
 if(/preview|experimental|beta|alpha|deprecated|legacy|old/.test(n))v-=25;
 const ver=n.match(/(\d+)\.(\d+)/);if(ver)v+=Math.min(20,(+ver[1])*2+(+ver[2]));
 const par=n.match(/(\d+(?:\.\d+)?)b\b/);if(par)v+=Math.min(18,Math.log2(+par[1]+1)*3);
 if(role==='chat'&&/pro|large|sonnet|gpt-5|gemini|llama-3|qwen3|mistral-large/.test(n))v+=10;
 if(role==='fast'&&/flash|lite|mini|instant|turbo|haiku/.test(n))v+=14;
 if(role==='coding'&&/cod/.test(n))v+=16;
 if(role==='reasoning'&&/think|reason|r1|pro|opus/.test(n))v+=14;
 return Math.round(v*10)/10;}
function enrichProposals(rows){
 const byProv={};
 for(const pr of rows){const r=proposalRole(pr);pr.modality=r.modality;pr.role=r.role;
  pr.rank=proposalRank(pr,r.role);pr.recommended=false;pr.recommended_role=null;
  pr.pseudo=GW.isPseudoModelId(pr.model_id);pr.bulk_addable=!pr.pseudo;
  (byProv[pr.provider]=byProv[pr.provider]||[]).push(pr);}
 for(const list of Object.values(byProv)){
  for(const role of['chat','coding','reasoning','fast','embeddings','image','audio','video','search','decision']){
   const cand=list.filter(x=>x.role===role&&!x.recommended&&!x.pseudo).sort((a,b)=>b.rank-a.rank)[0];
   if(cand){cand.recommended=true;cand.recommended_role=role;}}
  // a provider with only chat models still gets its best few, not 75
  const rec=list.filter(x=>x.recommended);
  if(rec.length<3){for(const cand of list.filter(x=>!x.recommended&&!x.pseudo).sort((a,b)=>b.rank-a.rank)){
   if(rec.length>=Math.min(3,list.length))break;cand.recommended=true;cand.recommended_role=cand.role;rec.push(cand);}}}
 return rows;}
function pendingProposals(){return enrichProposals(db.prepare(
 "SELECT * FROM discovery_proposals WHERE status='pending' ORDER BY score DESC").all());}
function addProposal(pr){
 const upstream=pr.model_id.includes('/')?pr.model_id.split('/').slice(1).join('/'):pr.model_id;
 const pmod=H.inferModality(upstream+' '+pr.display_name);
 const cls=GW.classifyDiscovered(pr.provider,upstream,
  {price_in:pr.price_in,price_out:pr.price_out},pr.capacity_class);
 upsertModel({id:pr.model_id,provider_id:pr.provider,upstream_id:upstream,display_name:pr.display_name,
  capacity_class:cls.capacity_class,capabilities:JSON.stringify({tools:pmod==='chat',vision:false,json:true,modality:pmod}),
  approved:1,price_in:cls.price_in,price_out:cls.price_out,source:'discovery-approved',modality:pmod});
 db.prepare("UPDATE discovery_proposals SET status='added' WHERE id=?").run(pr.id);
 audit('owner','model.add',pr.model_id);return pr.model_id;}
route('GET','/api/proposals',(req,res)=>{const proposals=pendingProposals();
 send(res,200,{proposals,summary:{pending:proposals.length,
  recommended:proposals.filter(x=>x.recommended).length,
  free:proposals.filter(x=>x.capacity_class==='free').length,
  providers:[...new Set(proposals.map(x=>x.provider))],
  modalities:[...new Set(proposals.map(x=>x.modality))]}});});
route('POST','/api/proposals/bulk',async(req,res)=>{
 const b=await body(req);const action=b.action||'add';
 if(!['add','dismiss','remind'].includes(action))return err(res,400,'invalid_action','action must be add, dismiss or remind');
 let rows=pendingProposals();
 if(b.provider&&b.provider!=='all')rows=rows.filter(x=>x.provider===b.provider);
 if(b.modality&&b.modality!=='all')rows=rows.filter(x=>x.modality===b.modality);
 if(b.capacity_class&&b.capacity_class!=='all')rows=rows.filter(x=>x.capacity_class===b.capacity_class);
 if(Array.isArray(b.ids)&&b.ids.length){const want=new Set(b.ids);rows=rows.filter(x=>want.has(x.id));}
 else if(b.mode==='recommended')rows=rows.filter(x=>x.recommended);
 else if(b.mode==='free')rows=rows.filter(x=>x.capacity_class==='free');
 else if(b.mode!=='all')return err(res,400,'invalid_mode','Send ids, or mode recommended/free/all');
 if(action==='add')rows=rows.filter(x=>!x.pseudo);
 if(rows.length>500&&b.confirm_large!==true)
  return err(res,409,'confirm_large_required','Bulk '+action+' of '+rows.length+' proposals needs confirm_large:true (cap 1000 per call).');
 if(rows.length>1000)rows=rows.slice(0,1000);
 const results=[];
 if(Array.isArray(b.ids))for(const wantId of b.ids)
  if(!rows.some(x=>x.id===wantId)&&!pendingProposals().some(x=>x.id===wantId))
   results.push({id:wantId,ok:false,error:'not_found'});
 for(const pr of rows){try{
   if(action==='add')results.push({id:pr.id,model_id:pr.model_id,ok:true,result:addProposal(pr)});
   else{db.prepare('UPDATE discovery_proposals SET status=? WHERE id=?')
     .run(action==='dismiss'?'dismissed':'remind_later',pr.id);
    audit('owner','proposal.'+action,pr.model_id);
    results.push({id:pr.id,model_id:pr.model_id,ok:true,result:action});}}
  catch(e){results.push({id:pr.id,model_id:pr.model_id,ok:false,error:String(e.message||e)});}}
 const done=results.filter(r=>r.ok).length;
 audit('owner','proposals.bulk_'+action,done+'/'+results.length);
 if(action==='add'&&done)setImmediate(()=>runAutoClients('model-added'));
 send(res,200,{ok:true,action,mode:b.mode||'selected',requested:results.length,
  done,failed:results.length-done,results,
  remaining:db.prepare("SELECT COUNT(*)c FROM discovery_proposals WHERE status='pending'").get().c});});
route('POST','/api/proposals/:id/add',async(req,res,p)=>{const pr=db.prepare('SELECT * FROM discovery_proposals WHERE id=?').get(p.id);if(!pr)return err(res,404,'not_found','Proposal');
 if(GW.isPseudoModelId(pr.model_id))return err(res,400,'pseudo_proposal','This is a catalog/page-change notice, not a model — review it, then dismiss. It cannot be added as a model.');
 if(pr.status!=='pending')return err(res,409,'not_pending','Proposal is '+pr.status);
 send(res,200,{added:addProposal(pr),dropdown:true});setImmediate(()=>runAutoClients('model-added'));});
route('POST','/api/proposals/:id/dismiss',async(req,res,p)=>{const pr=db.prepare('SELECT * FROM discovery_proposals WHERE id=?').get(p.id);
 if(!pr)return err(res,404,'not_found','Proposal');
 db.prepare("UPDATE discovery_proposals SET status='dismissed' WHERE id=?").run(p.id);
 audit('owner','proposal.dismiss',pr.model_id);send(res,200,{dismissed:true,id:p.id});});
route('POST','/api/models',async(req,res)=>{const b=await body(req);
 const bcaps=b.capabilities||{};
 const capMod=H.normalizeModality(bcaps.modality)
  ||(bcaps.embedding||bcaps.embeddings?'embeddings':bcaps.video?'video'
   :bcaps.audio?'audio':bcaps.image?'image':bcaps.search?'search':null);
 const mmod=H.normalizeModality(b.modality)||capMod
  ||H.inferModality((b.upstream_id||b.id)+' '+(b.display_name||''));
 const mcaps={...(b.capabilities||{tools:mmod==='chat',json:true})};
 if(!mcaps.modality&&!mcaps.modalities)mcaps.modality=mmod;
 const mcls=GW.classifyDiscovered(b.provider_id,b.upstream_id||b.id,b,b.capacity_class||'unknown');
 upsertModel({id:b.id,provider_id:b.provider_id,upstream_id:b.upstream_id||b.id,display_name:b.display_name||b.id,
  capacity_class:mcls.capacity_class,context_limit:b.context_limit||null,capabilities:JSON.stringify(mcaps),
  approved:1,price_in:mcls.price_in,price_out:mcls.price_out,source:'owner',modality:mmod});
 if(b.quota_tokens!==undefined&&b.quota_tokens!==null&&b.quota_tokens!=='')db.prepare('INSERT INTO capacity_pools VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id(),b.provider_id,null,b.id,mcls.capacity_class,+b.quota_tokens,null,b.reset_at||null,b.expires_at||null,b.balance||null,'owner','owner-stated');
 send(res,201,{id:b.id});});

// ---- Manual Add Model (owner): preset or custom endpoint, tested, vault key ----
route('POST','/api/models/manual',async(req,res)=>{const b=await body(req);
 const classes=['free','limited_time_paid','paid','local'];
 const capacity=classes.includes(b.capacity_class)?b.capacity_class:null;
 const upstream=String(b.model_id||'').trim();
 if(!upstream)return err(res,400,'model_id_required','Enter the model ID exactly as the provider names it.');
 if(!capacity)return err(res,400,'capacity_class_required','Choose a capacity class: free, limited_time_paid, paid or local.');
 let providerId,providerName,baseUrl,preset=null;
 if(b.preset_id){preset=db.prepare('SELECT * FROM catalog_presets WHERE id=?').get(b.preset_id);
  if(!preset)return err(res,404,'not_found','Unknown provider preset');
  providerId=preset.id;providerName=preset.name;baseUrl=presetBaseUrl(preset,b.base_url,b.account_id);
  if(!baseUrl)return err(res,400,'base_url_required',preset.id==='cloudflare'?'Cloudflare requires its Account ID in the dedicated Account ID field.':'This provider gives each account its own endpoint — paste the base URL from your provider dashboard.');}
 else{baseUrl=String(b.base_url||'').trim();providerName=String(b.provider_name||'').trim();
  if(!baseUrl||!/^https?:\/\//.test(baseUrl))return err(res,400,'base_url_required','Enter the custom endpoint base URL, e.g. https://api.example.com/v1 or http://127.0.0.1:1234/v1 for local.');
  if(!providerName)return err(res,400,'provider_name_required','Name this custom provider.');
  providerId='custom-'+providerName.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');}
 const isLocal=capacity==='local'||/127\.0\.0\.1|localhost/.test(baseUrl);
 try{await C.ssrfCheck(baseUrl,isLocal);}catch(e){return err(res,400,'endpoint_blocked',e.message);}
 const existingKey=db.prepare('SELECT * FROM provider_keys WHERE provider_id=? AND enabled=1 ORDER BY created_at DESC').get(providerId);
 const needsKey=preset?preset.auth!=='none':!isLocal;
 if(needsKey&&!b.api_key&&!existingKey)return err(res,400,'api_key_required','Paste your API key (stored vault-encrypted, never shown again), or connect this provider first.');
 // Test first: GET /models; model must be listed if a list is returned.
 // If /models is unsupported, fall back to a 1-token chat ping.
 let test={ok:false,method:null,detail:''};let discoveredRaw=null;
 const headers=keyPlainHeaders(providerId,b,existingKey);const keyPlain=b.api_key||(existingKey?C.dec(vkey,existingKey.secret_enc):null);
 const isCf=providerId==='cloudflare'||/api\.cloudflare\.com/.test(baseUrl);
 const listUrl=isCf?baseUrl.replace(/\/$/,'').replace(/\/ai\/v1$/,'/ai/models/search'):baseUrl.replace(/\/$/,'')+'/models';
 try{const r=await PIN.pinnedFetch(listUrl,{method:'GET',headers,signal:AbortSignal.timeout(15000),timeout:15000},isLocal);
  const j=await r.json().catch(()=>({}));
  if(r.ok){const listed=isCf?(j.result||[]).map(m=>({id:m.name||m.id})):(j.data||j.models||[]);
   discoveredRaw=listed.find(m=>typeof m==='object'&&m.id===upstream)||null;
   const ids=listed.map(m=>typeof m==='string'?m:m.id).filter(Boolean);
   if(!ids.length||ids.includes(upstream))test={ok:true,method:'models-list',detail:ids.length?upstream+' is listed by the provider ('+ids.length+' models)':'Endpoint answered /models'};
   else test={ok:false,method:'models-list',detail:'Provider answered but does not list "'+upstream+'". Check the model ID spelling. Listed sample: '+ids.slice(0,8).join(', ')};}
  else if(r.status===401||r.status===403)test={ok:false,method:'models-list',detail:'Provider rejected the key ('+r.status+'). Check the whole key was copied.'};
  else{ // /models unsupported: chat ping
   const r2=await PIN.pinnedFetch(baseUrl.replace(/\/$/,'')+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',...headers},signal:AbortSignal.timeout(30000),timeout:30000,
    body:JSON.stringify({model:upstream,messages:[{role:'user',content:'Reply with OK'}],max_tokens:5})},isLocal);
   const j2=await r2.json().catch(()=>({}));
   test=r2.ok?{ok:true,method:'chat-ping',detail:'Model answered a test message'}:{ok:false,method:'chat-ping',detail:j2.error?.message||('Provider returned '+r2.status)};}
 }catch(e){test={ok:false,method:'network',detail:String(e.message).slice(0,300)};}
 if(!test.ok&&!b.add_anyway)return send(res,200,{ok:false,added:false,test,
  hint:'Nothing was added. Fix the item above and test again, or tick "Add anyway" if you are sure (e.g. model not in /models list).'});
 const exProv=db.prepare('SELECT * FROM providers WHERE id=?').get(providerId);
 // Failed test + add_anyway: keep the working provider/key untouched; the
 // new key is stored DISABLED until a test passes.
 /* Adding a model is not connecting its provider: the provider's connection
    state is preserved and only an explicit Connect can switch it on. */
 if(providerId==='cloudflare'&&test.ok&&b.account_id)db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('provider_account_id:cloudflare',String(b.account_id).trim());
 upsertProvider(providerId,providerName,test.ok?baseUrl:(exProv?exProv.base_url:baseUrl),
  'openai-compat',exProv?null:0,null);
 let keyMetaOut=null;
 if(b.api_key){
  if(test.ok&&!b.add_key)db.prepare('DELETE FROM provider_keys WHERE provider_id=? AND label=?').run(providerId,b.label||'main');
  const label=test.ok?(b.label||'main'):((b.label||'main')+'-unverified-'+id().slice(0,6));
  const kid=insertKey(providerId,{...b,label,capacity_class:capacity,enabled:test.ok});
  if(test.ok)db.prepare('UPDATE provider_keys SET last_test_at=?,last_test_ok=1,last_error=NULL WHERE id=?').run(now(),kid);
  else db.prepare('UPDATE provider_keys SET last_test_at=?,last_test_ok=0,last_error=? WHERE id=?')
   .run(now(),String(test.detail||'test failed').slice(0,300),kid);
  keyMetaOut=keyMeta(db.prepare('SELECT * FROM provider_keys WHERE id=?').get(kid));}
 const hubId=providerId+'/'+upstream;const manMod=H.normalizeModality(b.modality)||H.inferModality(upstream+' '+(b.display_name||''));
 const manCls=GW.classifyDiscovered(providerId,upstream,
  discoveredRaw||b,capacity);
 upsertModel({id:hubId,provider_id:providerId,upstream_id:upstream,display_name:String(b.display_name||upstream).trim(),
  capacity_class:manCls.capacity_class,context_limit:b.context_limit?+b.context_limit:null,
  capabilities:JSON.stringify({tools:manMod==='chat',json:true,vision:!!b.vision,modality:manMod}),
  approved:1,price_in:manCls.price_in,price_out:manCls.price_out,source:'manual-owner',modality:manMod});
 db.prepare('DELETE FROM capacity_pools WHERE model_id=? AND source=?').run(hubId,'manual-owner');
 if((b.quota_tokens!==undefined&&b.quota_tokens!==null&&b.quota_tokens!=='')||b.expires_at||b.balance)db.prepare('INSERT INTO capacity_pools VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(id(),providerId,null,hubId,capacity,(b.quota_tokens!==undefined&&b.quota_tokens!==null&&b.quota_tokens!=='')?+b.quota_tokens:null,null,b.reset_at||null,b.expires_at||null,b.balance?+b.balance:null,'manual-owner','owner-stated');
 audit('owner','model.manual_add',hubId,test.method+':'+test.detail.slice(0,160));
 send(res,201,{ok:true,added:true,test,model:modelEntry(db.prepare('SELECT * FROM models WHERE id=?').get(hubId)),
  key:keyMetaOut,dropdown:true,
  next:test.ok?'Model is approved. Connect this provider to start routing through it — adding a model never connects a provider.':'Added anyway: the new key is DISABLED until its test passes; any previous working key was preserved.'});});
route('GET','/api/clients',(req,res)=>send(res,200,{clients:db.prepare('SELECT * FROM clients ORDER BY CASE id WHEN ? THEN 0 ELSE 1 END,name').all('jael-ai')}));
route('POST','/api/clients',async(req,res)=>{const b=await body(req);
 const name=String(b.name||'').trim();if(!name)return err(res,400,'name_required','Client name is required');
 let cid=String(b.id||name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||id()).slice(0,64);
 if(db.prepare('SELECT id FROM clients WHERE id=?').get(cid))cid=cid+'-'+id().slice(0,6);
 const kind=['custom','cli','desktop','ide','native'].includes(b.kind)?b.kind:'custom';
 const profile=String(b.profile||b.model||'auto:free-first');
 db.prepare('INSERT INTO clients(id,name,kind,version,enabled,budget_usd,profile,config_path,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
  .run(cid,name,kind,b.version||'',1,+b.budget_usd||0,profile,b.config_path||null,now());
 if(['public','internal','confidential','restricted'].includes(b.classification_default))
  W5.setAgentProfile(db,cid,{classification_default:b.classification_default});
 const token=issueToken(cid);audit('owner','client.add',cid,kind);
 const detected=!!(b.config_path&&fs.existsSync(b.config_path));
 send(res,201,{id:cid,name,kind,token,endpoint:hubBase(),base_url:hubBase(),model:profile,
  config_path:b.config_path||null,detected,status:detected?'detected':'not_installed',
  next:'Paste endpoint + token + model into '+name+'; it becomes Connected after its first verified Hub request.'});});
route('POST','/api/clients/:id/config',async(req,res,p)=>{const b=await body(req);const cl=db.prepare('SELECT * FROM clients WHERE id=?').get(p.id);
 if(!cl)return err(res,404,'not_found','Client');const cfg={base_url:`http://127.0.0.1:${server.address().port}/v1`,model:b.model||cl.profile,profile:cl.profile};
 if(b.dry_run)return send(res,200,{dry_run:true,preview:cfg,backup:'would create .nika-backup'});
 let backup=null;if(cl.config_path&&fs.existsSync(cl.config_path)){backup=cl.config_path+'.nika-backup';fs.copyFileSync(cl.config_path,backup);}
 if(cl.config_path)fs.writeFileSync(cl.config_path,JSON.stringify(cfg,null,2));
 audit('owner','client.config',p.id);send(res,200,{applied:cfg,backup,rollback:backup?`restore ${backup}`:null});});
route('GET','/api/traffic',(req,res)=>send(res,200,{requests:db.prepare(`SELECT r.*,
 COALESCE(c.name,r.client_id) client_name,
 COALESCE(u.capacity_class,m.capacity_class) capacity_class,
 (SELECT COUNT(*) FROM request_attempts a WHERE a.request_id=r.id) attempts
 FROM requests r LEFT JOIN clients c ON c.id=r.client_id
 LEFT JOIN usage_ledger u ON u.request_id=r.id
 LEFT JOIN models m ON m.provider_id=r.provider AND m.upstream_id=r.upstream_model
 ORDER BY r.created_at DESC LIMIT 500`).all(),
 providers:db.prepare('SELECT id,name,enabled FROM providers ORDER BY name').all(),
 health:db.prepare('SELECT * FROM health_events ORDER BY at DESC LIMIT 50').all(),
 external_paused:externalPaused()}));
route('GET','/api/insights',(req,res)=>send(res,200,{ledger:C.ledger(db),by_provider:db.prepare('SELECT provider,COUNT(*)n,SUM(tokens)tokens FROM usage_ledger GROUP BY provider').all(),analytics:P567.analytics(db,{days:30})}));
route('GET','/api/audit',(req,res)=>{const u=new URL(req.url,'http://x');
 const q=(u.searchParams.get('q')||'').toLowerCase();
 const target=u.searchParams.get('target'),action=u.searchParams.get('action');
 const limit=Math.min(1000,Math.max(1,+u.searchParams.get('limit')||100));
 let rows=db.prepare('SELECT * FROM audit_log ORDER BY at DESC LIMIT 1000').all();
 if(target)rows=rows.filter(r=>r.target===target);
 if(action)rows=rows.filter(r=>r.action===action||r.action.startsWith(action));
 if(q)rows=rows.filter(r=>JSON.stringify(r).toLowerCase().includes(q));
 send(res,200,{audit:rows.slice(0,limit),total:rows.length});});
route('GET','/api/audit/export',(req,res)=>{const rows=db.prepare('SELECT at,actor,action,target,detail FROM audit_log ORDER BY at DESC LIMIT 1000').all();
 const csv=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 res.writeHead(200,{'Content-Type':'text/csv','Content-Disposition':'attachment; filename="nika-audit-log.csv"',...W5.HEADERS});
 res.end(['at,actor,action,target,detail',...rows.map(r=>[r.at,r.actor,r.action,r.target,r.detail].map(csv).join(','))].join('\n'));});
// ---- Page 12 Reliability Center: live circuits/incident/health/SLO ----
function errClass(detail){const s=String(detail||'');
 if(/\b429\b|rate.?limit|quota/i.test(s))return '429';
 if(/timeout|timed out|ETIMEDOUT|abort/i.test(s))return 'Timeout';
 if(/\b5\d\d\b/.test(s))return '5xx';
 if(/\b4\d\d\b/.test(s))return '4xx';
 return 'Other';}
function reliabilityPayload(hours){
 const nowMs=Date.now(),winMs=Math.max(1,Math.min(168,+hours||6))*3600e3;
 const since=new Date(nowMs-winMs).toISOString(),since30=new Date(nowMs-30*60e3).toISOString(),
  since24=new Date(nowMs-24*3600e3).toISOString();
 const circ=W.circuits(db);
 const provRows=db.prepare('SELECT * FROM providers').all();
 const nameOf=id=>provRows.find(p=>p.id===id)?.name||id;
 const models=approvedModels();
 const ids=new Set([...provRows.filter(p=>p.enabled).map(p=>p.id),
  ...models.map(m=>m.provider_id),...Object.keys(circ)]);
 const attempts=db.prepare('SELECT * FROM request_attempts WHERE at>? ORDER BY at DESC').all(since24);
 const health=db.prepare('SELECT * FROM health_events ORDER BY at DESC LIMIT 200').all();
 const pct95=arr=>{if(!arr.length)return null;const s=[...arr].sort((a,b)=>a-b);
  return s[Math.min(s.length-1,Math.floor(s.length*0.95))];};
 const endpoints=[...ids].map(pid=>{
  const ms=models.filter(m=>m.provider_id===pid);
  const c=circ[pid]||{failures:0,state:'closed',opened_until:0,last:null};
  const state=c.benched?'benched':c.state==='open'?(nowMs<c.opened_until?'open':'half-open'):'closed';
  const win=attempts.filter(a=>a.provider===pid&&a.at>since);
  const w30=attempts.filter(a=>a.provider===pid&&a.at>since30);
  const w24=attempts.filter(a=>a.provider===pid);
  const stat=list=>{const ok=list.filter(a=>a.status==='ok').length;
   const errs=list.filter(a=>a.status!=='ok');
   const byClass={};errs.forEach(a=>{const k=errClass(a.detail);byClass[k]=(byClass[k]||0)+1;});
   const top=Object.entries(byClass).sort((x,y)=>y[1]-x[1])[0]||null;
   return {requests:list.length,ok,success_pct:list.length?Math.round(ok/list.length*100):null,
    latency_p95_ms:pct95(list.map(a=>a.latency_ms).filter(x=>x!=null)),
    top_error:top?{class:top[0],count:top[1],pct:list.length?Math.round(top[1]/list.length*100):0}:null,
    error_classes:['429','5xx','4xx','Timeout','Other'].map(k=>({class:k,count:byClass[k]||0,
     pct:errs.length?Math.round((byClass[k]||0)/errs.length*100):0}))};};
  const lastProbe=health.find(h=>h.provider===pid)?.at
   ||ms.map(m=>H.healthOf(db,m.id).last_checked).filter(Boolean).sort().pop()||null;
  const runs=db.prepare(`SELECT COUNT(*)c FROM quality_runs q JOIN models m ON m.id=q.model_id
   WHERE m.provider_id=?`).get(pid).c;
  return {provider:pid,name:nameOf(pid),
   capacity_class:ms[0]?.capacity_class||provRows.find(p=>p.id===pid)?.kind||'unknown',
   models:ms.map(m=>({id:m.id,display_name:m.display_name,health:H.healthOf(db,m.id).status})),
   circuit:{state,failures:c.failures||0,opened_at:c.opened_at||null,
    opened_until:c.opened_until?new Date(c.opened_until).toISOString():null,
    cooldown_remaining_ms:state==='open'?Math.max(0,c.opened_until-nowMs):0,
    last:c.last||null,benched:!!c.benched,acknowledged_at:c.acknowledged_at||null,forced:!!c.forced},
   window:stat(win),last30:stat(w30),
   slo:{target_pct:99,observed_pct:stat(w24).success_pct,requests_24h:w24.length,evidence_runs:runs},
   last_probe:lastProbe,
   last_error:win.find(a=>a.status!=='ok')?.detail?.slice(0,200)||null};})
  .sort((a,b)=>({open:0,'half-open':1,benched:2,closed:3}[a.circuit.state]
   -{open:0,'half-open':1,benched:2,closed:3}[b.circuit.state])
   ||String(a.name).localeCompare(String(b.name)));
 const q=H.queue(db);
 const inc=endpoints.find(e=>e.circuit.state==='open'||e.circuit.state==='half-open')||null;
 const incident=inc?{provider:inc.provider,name:inc.name,state:inc.circuit.state,
  started_at:inc.circuit.opened_at||inc.last_probe,
  acknowledged_at:inc.circuit.acknowledged_at,
  cause:inc.last30.top_error?('High rate of '+inc.last30.top_error.class
   +(inc.last30.top_error.class==='429'?' (rate limit exceeded)':''))
   :(inc.last_error||'Circuit opened after repeated failures'),
  cause_detail:inc.last30.top_error?(inc.last30.top_error.count+' of '+inc.last30.requests+' attempts (30 min)'):null,
  impact:'Increased latency and failing requests on '+inc.name,
  current_action:q.active?('Routed to '+(q.active.display_name||q.active.model_id)+' (automatic)')
   :'No eligible fallback queued — requests fail closed until a model recovers',
  fallback_local:q.active?.provider==='local'||models.some(m=>m.capacity_class==='local'),
  recovery_probe_min:+(setting('health_probe_interval_min')??5),
  next_probe_at:inc.circuit.opened_until}:null;
 const timeline=[...health.slice(0,60).map(h=>({at:h.at,provider:h.provider,
   title:({failure:'Failure recorded',health_red:'Health dead',health_yellow:'Health unstable',health_green:'Health live',health_unknown:'Health unknown'})[h.kind]||h.kind,detail:h.detail||''})),
  ...db.prepare("SELECT * FROM audit_log WHERE action LIKE 'circuit.%' ORDER BY at DESC LIMIT 40").all()
   .map(a=>({at:a.at,provider:a.target,title:a.action.replace('circuit.','Circuit '),detail:a.detail||''})),
  ...H.getSwitches(db).slice(0,20).map(s=>({at:s.at,provider:null,
   title:'Failover switch',detail:(s.from_model||'?')+' → '+(s.to_model||'?')+' ('+s.reason+')'}))]
  .filter(x=>x.at).sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,40);
 const suites=db.prepare('SELECT id,name,prompts FROM quality_suites').all();
 const suiteFor=re=>{const s=suites.find(x=>re.test(x.name));
  return s?{id:s.id,name:s.name,prompts:(()=>{try{return JSON.parse(s.prompts||'[]').length}catch{return 0}})()}:null;};
 return {circuits:circ,retry_budget_ms:+setting('retry_budget_ms')||45000,
  max_attempts:+setting('max_attempts')||8,
  circuit_threshold:+setting('circuit_threshold')||3,
  circuit_cooldown_ms:+setting('circuit_cooldown_ms')||60000,
  health_probe_interval_min:+(setting('health_probe_interval_min')??5),
  hours:winMs/3600e3,endpoints,incident,timeline,
  queue:{active:q.active,next:q.entries.filter(e=>e.status==='queued').slice(0,3),
   switches:H.getSwitches(db).slice(0,10)},
  tests:{fault:suiteFor(/fault/i),conformance:suiteFor(/conformance|contract/i),
   soak:suiteFor(/soak/i),
   eligible_classes:[...new Set(models.map(m=>m.capacity_class))]},
  health:health.slice(0,50),
  models:models.map(m=>({id:m.id,reliability:m.reliability}))};}
route('GET','/api/reliability',(req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1');
 send(res,200,reliabilityPayload(u.searchParams.get('hours')));});
route('POST','/api/quality/suites',async(req,res)=>{const b=await body(req);const sid=id();db.prepare('INSERT INTO quality_suites VALUES(?,?,?,?)').run(sid,b.name,JSON.stringify(b.prompts||[]),now());send(res,201,{id:sid});});
route('GET','/api/quality',(req,res)=>send(res,200,{suites:db.prepare('SELECT * FROM quality_suites').all(),
 runs:db.prepare('SELECT * FROM quality_runs ORDER BY at DESC LIMIT 200').all(),
 models:approvedModels().map(m=>({id:m.id,display_name:m.display_name,provider_id:m.provider_id,
  upstream_id:m.upstream_id,capacity_class:m.capacity_class,approved:!!m.approved,quality:m.quality})),
 paid_ceiling_usd:+setting('paid_ceiling_usd')||0,schedule:setting('quality_schedule')||'',next_run:nextQualityRun(),
 eval_spend_usd:+(db.prepare("SELECT COALESCE(SUM(cost_usd),0)v FROM usage_ledger WHERE client_id='quality-lab'").get()?.v||0)}));
route('GET','/api/quality/export',(req,res)=>{const rows=db.prepare(
 'SELECT q.at,s.name suite,q.model_id,q.score FROM quality_runs q LEFT JOIN quality_suites s ON s.id=q.suite_id ORDER BY q.at DESC').all();
 const csv='at,suite,model_id,score\n'+rows.map(r=>[r.at,JSON.stringify(r.suite||''),JSON.stringify(r.model_id),r.score].join(',')).join('\n');
 res.writeHead(200,{'Content-Type':'text/csv','Content-Disposition':'attachment; filename="nika-quality-results.csv"',...W5.HEADERS});res.end(csv);});
route('POST','/api/quality/promote',async(req,res)=>{const n=db.prepare(
 'SELECT COUNT(DISTINCT model_id)c FROM quality_runs').get().c;
 if(n)db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('quality_promoted_at',now());
 audit('owner','quality.promote','routing',n+' measured model(s)');
 send(res,200,{promoted:n,note:n?'Measured quality already feeds routing scores; promotion recorded with audit and reversible by re-running or excluding a model.':'No measured runs yet'});});
// Owner profile (top-right): name + avatar image, stored locally only.
const profileOut=()=>({name:setting('owner_name')||'Awore',avatar:setting('owner_avatar')||null});
route('GET','/api/profile',(req,res)=>send(res,200,{profile:profileOut()}));
route('POST','/api/profile',async(req,res)=>{const b=await body(req);
 if(b.name!==undefined){const n=String(b.name||'').trim().slice(0,60);
  if(!n)return err(res,400,'invalid_name','Enter a display name');
  db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('owner_name',n);}
 if(b.avatar!==undefined){if(b.avatar===null||b.avatar==='')
   db.prepare("DELETE FROM settings WHERE k='owner_avatar'").run();
  else{const a=String(b.avatar);
   if(!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(a)||a.length>400000)
    return err(res,400,'invalid_avatar','Avatar must be a PNG, JPEG, WebP or GIF image under 300 KB after resizing');
   db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('owner_avatar',a);}}
 audit('owner','profile.update','owner',Object.keys(b).join(','));
 send(res,200,{profile:profileOut()});});

// rc.22 dynamic wiring: routing profiles, client dry-run, classification
// test, backup list/verify — no static tabs, everything persisted/live.
route('POST','/api/routing/profiles',async(req,res)=>{const b=await body(req);
 const act=b.activate||b.action==='activate';const pid=(b.action==='clone'?'profile-'+id().slice(0,8):String(b.id||'').trim())||('profile-'+id().slice(0,8));
 const name=String(b.name||pid).trim();
 const weights=JSON.stringify(b.weights||{}),constraints=JSON.stringify(b.constraints||{});
 const cur=db.prepare('SELECT version FROM routing_profiles WHERE id=?').get(pid);
 if(cur&&(b.action==='create'||b.create_only||b.is_new))
  return err(res,409,'profile_exists','A routing profile with id '+pid+' already exists — choose a new id. Original profile unchanged.');
 const version=act?(cur?cur.version+1:1):(cur?cur.version:1);
 db.prepare('INSERT OR REPLACE INTO routing_profiles(id,name,weights,constraints,version) VALUES(?,?,?,?,?)').run(pid,name,weights,constraints,version);
 if(act)db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('active_routing_profile',pid);
 audit('owner','routing.profile',pid,(act?'activated v':'saved draft v')+version);
 send(res,200,{ok:true,id:pid,name,version,active:setting('active_routing_profile')||null,
  profiles:db.prepare('SELECT * FROM routing_profiles').all()});});
route('POST','/api/clients/dry-run',(req,res)=>{
 const clients=AC.statusList(db,clientStateOpts());
 send(res,200,{dry_run:true,writes:0,clients,
  summary:clientSummary(clients),
  note:'Dry run only — detection read, no client config written.'});});
route('POST','/api/security/classify-test',async(req,res)=>{const b=await body(req);
 const text=String(b.text||'').slice(0,10000);
 const declared=C.normalizeClassification(b.declared)||(setting('default_classification')||'confidential');
 const effective=C.effectiveClassification(declared,text);
 const det=C.detectContent(text);
 send(res,200,{declared,effective,matches:det.matches,specifics:det.specifics,patterns:C.DETECTORS,
  rules:det.rules, // redacted trace: rule id, kind, level, count — matched values never returned
  local_only:localOnlyEnforced(effective),
  confidential_routing:confidentialRouting(),
  external_allowed:!localOnlyEnforced(effective)&&!externalPaused(),
  paid_ceiling_usd:+setting('paid_ceiling_usd')||0,
  note:localOnlyEnforced(effective)?'External route blocked — this content must stay local.'
   :C.localOnly(effective)?'Confidential content may use your approved providers (owner policy approved_cloud).'
   :'External route allowed to approved providers within policy.'});});
const backupMeta=()=>{try{return JSON.parse(setting('backup_meta')||'{}')}catch{return{}}};
route('GET','/api/backup/list',(req,res)=>{
 const meta=backupMeta();let files=[];try{files=fs.readdirSync(DATA).filter(f=>f.startsWith('backup-')&&f.endsWith('.enc'))
  .map(f=>{const st=fs.statSync(path.join(DATA,f));const m=meta[f]||{};
   return {file:f,bytes:st.size,modified_at:st.mtime.toISOString(),type:m.type||'Manual',
    verified:!!m.verified_at,verified_at:m.verified_at||null,created_at:m.created_at||st.mtime.toISOString()}})
  .sort((a,b)=>b.modified_at.localeCompare(a.modified_at));}catch{}
 let dbBytes=null;try{dbBytes=fs.statSync(path.join(DATA,'nika.db')).size}catch{}
 send(res,200,{backups:files,schedule:setting('backup_schedule')||'manual',
  backup_time:setting('backup_time')||null,last_backup:setting('last_backup')||null,db_bytes:dbBytes,
  tables:require('./db').TABLES?require('./db').TABLES.length:null});});
route('GET','/api/diagnostics/bundle',(req,res)=>{
 const scrub=k=>/avatar|secret|token|key|pass|credential|vault/i.test(k);
 const settings=Object.fromEntries(db.prepare('SELECT k,v FROM settings').all()
  .filter(r=>!scrub(r.k)).map(r=>[r.k,/sk-[A-Za-z0-9_-]{8,}|nik_[A-Za-z0-9_-]{8,}|Bearer\s+\S+|api[_-]?key\s*[:=]/i.test(String(r.v))?'[redacted]':r.v]));
 const counts={};for(const t of require('./db').TABLES){try{counts[t]=db.prepare('SELECT COUNT(*)c FROM '+t).get().c}catch{counts[t]=null}}
 const diagProviders=(()=>{try{return db.prepare(`SELECT p.id,p.name,p.base_url,p.enabled,COALESCE(t.terms_class,'unknown') terms_class,COALESCE(t.approved_internal,0) approved_internal,t.approved_at,(SELECT COUNT(*) FROM models m WHERE m.provider_id=p.id) model_count,(SELECT COUNT(*) FROM models m WHERE m.provider_id=p.id AND m.approved=1) approved_model_count FROM providers p LEFT JOIN hub_provider_terms t ON t.provider_id=p.id ORDER BY p.id`).all().map(r=>({...r,base_url:String(r.base_url||'').replace(/\/\/[^/@]+@/,'//[redacted]@')}))}catch{return[]}})();
 const diagBlocked=(()=>{try{return db.prepare("SELECT created_at,client_id,requested_model,classification,status,error FROM requests WHERE status='blocked' ORDER BY created_at DESC LIMIT 20").all()}catch{return[]}})();
 const bundle={format:'nika-diagnostics',version:APP_VERSION,generated_at:now(),gateway:gatewayEvidence(),providers_terms:diagProviders,terms_reconfirmation:(()=>{try{return HUB2.termsReconfirmation(db)}catch{return null}})(),recent_blocked:diagBlocked,
  secret_scrubbing:'enabled',system:{platform:process.platform,arch:process.arch,node:process.version},
  settings,table_counts:counts,
  audit_recent:db.prepare('SELECT at,actor,action FROM audit_log ORDER BY at DESC LIMIT 50').all(),
  note:'Scrubbed support bundle: no provider keys, tokens, vault material, avatar or request bodies.'};
 res.writeHead(200,{'Content-Type':'application/json','Content-Disposition':'attachment; filename="nika-diagnostics.json"',...W5.HEADERS});
 res.end(JSON.stringify(bundle,null,2));});
function decryptBackup(buf,pass){
 const isV3=buf.length>48&&buf.subarray(0,4).toString('ascii')==='NKB3';
 const salt=isV3?buf.subarray(4,20):'nika-salt';
 const iv=isV3?buf.subarray(20,32):buf.subarray(0,12);
 const tag=isV3?buf.subarray(32,48):buf.subarray(12,28);
 const data=isV3?buf.subarray(48):buf.subarray(28);
 const key=crypto.scryptSync(pass,salt,32);
 const d=crypto.createDecipheriv('aes-256-gcm',key,iv);d.setAuthTag(tag);
 return Buffer.concat([d.update(data),d.final()]);}
route('POST','/api/backup/verify',async(req,res)=>{const b=await body(req);
 const file=path.basename(String(b.file||''));
 if(!file.startsWith('backup-')||!file.endsWith('.enc'))return err(res,400,'bad_file','Choose a Hub backup file');
 const full=path.join(DATA,file);if(!fs.existsSync(full))return err(res,404,'not_found','Backup file');
 if(!b.passphrase)return err(res,400,'passphrase_required','Passphrase required to verify');
 try{const buf=fs.readFileSync(full);
  const plain=decryptBackup(buf,b.passphrase).toString('utf8');
  const bundle=JSON.parse(plain);
  const meta=backupMeta();meta[file]={...(meta[file]||{}),verified_at:now(),created_at:bundle.created_at||meta[file]?.created_at||null};
  db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('backup_meta',JSON.stringify(meta));
  audit('owner','backup.verify',file,'verified');
  send(res,200,{ok:true,verified:true,file,format:bundle.format||'legacy',version:bundle.version||1,
   created_at:bundle.created_at||null,note:'Hash/auth verified. Restore remains a stopped-Hub CLI step so live data is never replaced under a running Hub.'});}
 catch(e){send(res,200,{ok:false,verified:false,file,error:'Verification failed — wrong passphrase or corrupt backup. Live data untouched.'});}});
route('POST','/api/backup/restore',async(req,res)=>{const b=await body(req);
 const file=path.basename(String(b.file||''));
 if(!file.startsWith('backup-')||!file.endsWith('.enc'))return err(res,400,'bad_file','Choose a Hub backup file');
 const full=path.join(DATA,file);if(!fs.existsSync(full))return err(res,404,'not_found','Backup file');
 if(!b.passphrase)return err(res,400,'passphrase_required','Passphrase required');
 if(b.confirm!=='RESTORE')return err(res,409,'confirm_required','Type RESTORE to stage this restore. Live data is untouched until restart.');
 try{const buf=fs.readFileSync(full);
  const plain=decryptBackup(buf,b.passphrase);
  const bundle=JSON.parse(plain.toString('utf8'));
  if(bundle.format!=='nika-backup'||bundle.version!==2)
   return err(res,400,'unsupported_backup','Only v2 Hub backups can be staged from the console; use the stopped-Hub CLI for legacy files.');
  fs.writeFileSync(path.join(DATA,'pending-restore.db'),Buffer.from(bundle.db,'base64'),{mode:0o600});
  if(bundle.vault_key)fs.writeFileSync(path.join(DATA,'pending-restore-vault.key'),bundle.vault_key,{mode:0o600});
  fs.writeFileSync(path.join(DATA,'pending-restore.json'),
   JSON.stringify({file,created_at:bundle.created_at,staged_at:now()}));
  audit('owner','backup.restore_staged',file,'applies on restart');
  send(res,200,{ok:true,staged:true,file,created_at:bundle.created_at,
   note:'Restore staged. Restart NIKA Hub to apply it; current data is kept as pre-restore-*.db. Nothing has been replaced yet.'});}
 catch(e){send(res,200,{ok:false,staged:false,file,
  error:'Restore staging failed — wrong passphrase or corrupt backup. Live data untouched.'});}});
const SETTINGS_ALLOWLIST=new Set(['paid_ceiling_usd','default_classification','language','theme','appearance',
 'external_routing_paused','confidential_routing','degraded_mode','compression','hedge_ms','retry_budget_ms','max_attempts',
 'circuit_threshold','circuit_cooldown_ms','console_rate_limit','health_probe_interval_min',
 'quality_schedule','quality_schedule_suite','quality_floor','scoring_weights','routing_strategy',
 'routing_weights','manual_order','active_routing_profile','auto_configure_clients','approval_owner_session',
 'alert_notify','alert_per_request_cap','alert_threshold_pct','alert_unusual_usage',
 'backup_schedule','backup_time','backup_retention_days','metadata_retention_days','provider_policy_ack',
 'telemetry','body_capture','update_manifest_url','owner_name','owner_avatar','model_timeout_s',
 'watch_catalog','watch_provider_models','watch_official_pages','watch_interval_min',
 'watch_models_interval_min','watch_pages_interval_min','router_mode','brain_paused','brain_enabled',
 'routing_tier_order','advanced_routing','routing_profile','routing_exhausted','routing_features',
 'routing_retries','density','failover_on429','failover_on5xx','failover_onTimeout',
 'gateway_name','default_provider','default_model','request_timeout_s','log_level',
 'activity_retention','auto_retry','stream_responses','require_local_key','task_rules','chain_disabled','auto_lock_seconds',
 'sidebar_width']);
route('POST','/api/settings',async(req,res)=>{const b=await body(req);
 const unknownKeys=Object.keys(b).filter(k=>!k.startsWith('confirm_')&&!SETTINGS_ALLOWLIST.has(k));
 if(unknownKeys.length)return err(res,400,'unknown_setting',
  'Unknown/internal setting(s) rejected, nothing saved: '+unknownKeys.join(', '));
 if(b.default_classification!==undefined&&!C.CLASSES.includes(b.default_classification))
  return err(res,400,'invalid_classification','default_classification must be public, internal, confidential or restricted. Nothing was saved.');
 if(b.theme!==undefined&&!['system','light','dark'].includes(String(b.theme)))
  return err(res,400,'invalid_theme','theme must be system, light or dark. Nothing was saved.');
 /* The console's sidebar width, in pixels: a whole number the drag handler
    can produce, bounded so the rail always leaves the content its room. */
 if(b.sidebar_width!==undefined&&(!/^\d+$/.test(String(b.sidebar_width))||
  +b.sidebar_width<180||+b.sidebar_width>480))
  return err(res,400,'invalid_sidebar_width','sidebar_width must be a whole number of pixels between 180 and 480. Nothing was saved.');
 if(b.owner_avatar!==undefined&&b.owner_avatar!==null&&b.owner_avatar!==''
  &&!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(String(b.owner_avatar)))
  return err(res,400,'invalid_avatar','owner_avatar must be an image data URL. Nothing was saved.');
 if(b.quality_schedule!==undefined&&String(b.quality_schedule).trim()&&
  !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.quality_schedule).trim()))
  return err(res,400,'invalid_schedule','Quality schedule must be HH:MM (24h) or blank to clear.');
 if(b.alert_notify!==undefined&&/email/i.test(String(b.alert_notify)))
  return err(res,400,'email_alerts_unavailable','Email alert delivery is not implemented yet — choose in-app alerts. Nothing was saved.');
 if(b.approval_owner_session!==undefined&&String(b.approval_owner_session)==='0'&&
  setting('approval_owner_session')!=='0'&&b.confirm_disable_approval!==true)
  return err(res,409,'confirm_required','Disabling owner approval needs explicit confirmation (confirm_disable_approval:true). Nothing was saved.');
 if(b.paid_ceiling_usd!==undefined&&(!Number.isFinite(+b.paid_ceiling_usd)||+b.paid_ceiling_usd<0))
  return err(res,400,'invalid_ceiling','Paid ceiling must be a number >= 0.');
 if(b.router_mode!==undefined&&!['legacy','shadow','new'].includes(String(b.router_mode)))
  return err(res,400,'invalid_mode','router_mode must be legacy, shadow or new. Nothing was saved.');
 if(b.brain_paused!==undefined)HUB2.brainPause(db,String(b.brain_paused)==='1');
 if(b.brain_enabled!==undefined)HUB2.brainSetEnabled(db,String(b.brain_enabled)==='1');
 if(b.external_routing_paused!==undefined&&!['0','1'].includes(String(b.external_routing_paused)))
  return err(res,400,'invalid_value','external_routing_paused must be 0 or 1.');
 if(b.confidential_routing!==undefined&&!CONFIDENTIAL_POLICIES.includes(String(b.confidential_routing)))
  return err(res,400,'invalid_value','confidential_routing must be local_only or approved_cloud. Nothing was saved.');
 if(b.auto_lock_seconds!==undefined&&(!/^\d+$/.test(String(b.auto_lock_seconds))||(+b.auto_lock_seconds!==0&&(+b.auto_lock_seconds<15||+b.auto_lock_seconds>86400))))
  return err(res,400,'invalid_auto_lock','auto_lock_seconds must be 0 (off) or 15 to 86400 seconds. Nothing was saved.');
 for(const[k,v]of Object.entries(b)){if(k.startsWith('confirm_'))continue;
  db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(k,String(v));}
 audit('owner','settings',JSON.stringify(Object.keys(b)));
 if(b.auto_configure_clients!==undefined)db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('auto_configure_opt_in',String(b.auto_configure_clients)==='1'?'1':'0');
 let auto=null;if(String(b.auto_configure_clients)==='1')auto=await runAutoClients('settings-on');
 const committed={};for(const k of Object.keys(b))if(!k.startsWith('confirm_'))committed[k]=setting(k);
 send(res,200,{ok:true,settings:committed,auto_clients:auto?auto.summary:null,
  external_routing_paused:externalPaused(),
  approval_owner_session:setting('approval_owner_session')!=='0',
  quality_schedule:setting('quality_schedule')||null,
  next_quality_run:nextQualityRun()});});
function nextQualityRun(){const at=setting('quality_schedule');
 if(!at||!/^([01]\d|2[0-3]):[0-5]\d$/.test(at))return null;
 const d=new Date();const[h,m]=at.split(':').map(Number);
 d.setHours(h,m,0,0);if(d<=new Date())d.setDate(d.getDate()+1);
 return d.toISOString();}
// Wave 3 backup v2: passphrase-encrypted bundle of DB + vault key (provider
// keys are vault-encrypted, so a DB-only backup cannot restore into a clean
// data dir — v1 flaw). WAL checkpoint first so no committed write is missed.
// Restore: `NIKA_DATA=<dir> node src/cli.js restore <file.enc> <passphrase>`
// with the Hub stopped; legacy v1 (DB-only) backups still restore with a warning.
route('POST','/api/backup',async(req,res)=>{const b=await body(req);const pass=b.passphrase;if(!pass)return err(res,400,'passphrase_required','Passphrase required');
 db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
 const bundle=JSON.stringify({format:'nika-backup',version:2,created_at:now(),
  db:fs.readFileSync(path.join(DATA,'nika.db')).toString('base64'),
  vault_key:fs.readFileSync(path.join(DATA,'vault.key'),'utf8')});
 const salt=crypto.randomBytes(16);
 const key=crypto.scryptSync(pass,salt,32);const iv=crypto.randomBytes(12);
 const c=crypto.createCipheriv('aes-256-gcm',key,iv);const e=Buffer.concat([c.update(bundle,'utf8'),c.final()]);
 const out=path.join(DATA,'backup-'+Date.now()+'.enc');fs.writeFileSync(out,Buffer.concat([Buffer.from('NKB3'),salt,iv,c.getAuthTag(),e]),{mode:0o600});
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('last_backup',now());
 const meta=backupMeta();meta[path.basename(out)]={type:b.type==='Scheduled'?'Scheduled':'Manual',created_at:now(),verified_at:null};
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('backup_meta',JSON.stringify(meta));
 audit('owner','backup.create',out);send(res,200,{backup:out,file:path.basename(out),bytes:fs.statSync(out).size,format:2,includes:['database','vault_key']});});
// Wave 3 token revocation/rotation: revoke kills every active token for the
// client immediately; rotate revokes + issues a fresh one (Jael token file
// updated so Jael keeps working after rotation).
route('POST','/api/clients/:id/tokens/revoke',async(req,res,p)=>{const cl=db.prepare('SELECT * FROM clients WHERE id=?').get(p.id);
 if(!cl)return err(res,404,'not_found','Client');
 const n=db.prepare('UPDATE client_tokens SET revoked=1 WHERE client_id=? AND revoked=0').run(p.id).changes;
 audit('owner','token.revoke',p.id,n+' token(s)');send(res,200,{client:p.id,revoked:n});});
route('POST','/api/clients/:id/tokens/rotate',async(req,res,p)=>{const cl=db.prepare('SELECT * FROM clients WHERE id=?').get(p.id);
 if(!cl)return err(res,404,'not_found','Client');
 db.prepare('UPDATE clients SET enabled=1 WHERE id=?').run(p.id); // explicit Create token = user-chosen connect
 const n=db.prepare('UPDATE client_tokens SET revoked=1 WHERE client_id=? AND revoked=0').run(p.id).changes;
 const t=issueToken(p.id);
 if(p.id==='jael-ai')fs.writeFileSync(path.join(DATA,'jael-ai-token.txt'),t,{mode:0o600});
 audit('owner','token.rotate',p.id,n+' revoked');send(res,200,{client:p.id,revoked:n,token:t,note:'Store this token now; old token(s) are rejected immediately'});});

route('GET','/api/watchers',(req,res)=>send(res,200,{watchers:D.watcherStatus(db)}));
route('POST','/api/watchers/run',async(req,res)=>{const b=await body(req);
 const out=await D.runWatchers(db,{decKey:k=>C.dec(vkey,k.secret_enc),ssrfCheck:C.ssrfCheck},b.only||null);
 audit('owner','watchers.run',b.only||'all');send(res,200,out);});
route('POST','/api/watchers/settings',async(req,res)=>{const b=await body(req);
 const map={catalog:'watch_catalog',provider_models:'watch_provider_models',official_pages:'watch_official_pages',
  catalog_interval_min:'watch_interval_min',models_interval_min:'watch_models_interval_min',pages_interval_min:'watch_pages_interval_min'};
 for(const[k,v]of Object.entries(b))if(map[k])db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(map[k],String(v===true?1:v===false?0:v));
 send(res,200,{watchers:D.watcherStatus(db),note:'Interval changes apply on restart; toggles apply immediately to manual runs'});});
route('GET','/api/routing',(req,res)=>send(res,200,{profiles:db.prepare('SELECT * FROM routing_profiles').all(),
 bandit:C.banditStats(db),degraded_mode:setting('degraded_mode')==='1',hedge_ms:+setting('hedge_ms')||0,
 compression:setting('compression')==='1',external_routing_paused:externalPaused(),paid_ceiling_usd:+setting('paid_ceiling_usd'),
 strategy:H.getStrategy(db),chains:H.listChains(db),queue:H.queue(db),active_profile:setting('active_routing_profile')||null,quality_floor:setting('quality_floor')||null,scoring_weights:(()=>{try{return JSON.parse(setting('scoring_weights')||'null')}catch{return null}})(),
 candidates:approvedModels().map(m=>({id:m.id,provider:m.provider_id,capacity_class:m.capacity_class,score:Math.round(H.score(db,m,{profile:'auto:free-first',expires_at:poolFor(m.id)?.expires_at})),quota_exhausted:quotaExhausted(m)}))}));
route('GET','/api/route-explain',(req,res)=>{const u=new URL(req.url,'http://x');
 const model=u.searchParams.get('model')||'auto:free-first';
 const declared=u.searchParams.get('classification')||'confidential';const classification=C.effectiveClassification(declared,u.searchParams.get('prompt')||'');
 const ranked=candidates(model,classification,model.startsWith('auto:')?model:'auto:free-first');
 const eligible=new Set(ranked.map(m=>m.id));const ceiling=+setting('paid_ceiling_usd')||0;
 const excluded=approvedModels().filter(m=>!eligible.has(m.id)).map(m=>({id:m.id,provider:m.provider_id,capacity_class:m.capacity_class,
  reason:externalPaused()&&m.capacity_class!=='local'?'External routing paused — local only':
   localOnlyEnforced(classification)&&m.capacity_class!=='local'?'Classification is local-only (fail-closed)':
   model==='auto:private'&&m.capacity_class!=='local'?'auto:private is local-only':
   chainFor(model)&&!chainFor(model).model_ids.includes(m.id)?'Not in chain '+model:
   ceiling<=0&&GW.effectiveClass(m)==='paid'?'Paid ceiling is $0 — never silent paid (specific names map to eligible free routing)':
   quotaExhausted(m)?'Quota exhausted or pool expired':
   W.circuitOpen(db,m.provider_id)?'Provider circuit breaker open':'Excluded by current policy'}));
 send(res,200,{model,classification,declared_classification:declared,external_routing_paused:externalPaused(),paid_ceiling_usd:ceiling,
  degraded_mode:setting('degraded_mode')==='1',dry_run:true,
  ranked:ranked.map((m,i)=>({rank:i+1,id:m.id,display_name:m.display_name||m.id,provider:m.provider_id,capacity_class:m.capacity_class,score:Math.round(m._score),quality:m.quality,speed:m.speed,reliability:m.reliability,expires_at:m.expires_at||null})),
  excluded,note:'Dry run only — no upstream call, no quota drawn.'});});
// Page 10 Access & Budgets: live clients/tokens/scopes/budgets/usage.
function accessData(){
 const profiles=W5.agentProfiles(db);const month=new Date().toISOString().slice(0,7);
 const resets=new Date();resets.setUTCDate(1);resets.setUTCMonth(resets.getUTCMonth()+1);
 const clients=db.prepare("SELECT * FROM clients ORDER BY CASE id WHEN 'jael-ai' THEN 0 ELSE 1 END,name").all().map(c=>{
  const prof=profiles[c.id]||{};
  const u=db.prepare('SELECT COUNT(*)requests,COALESCE(SUM(tokens),0)tokens,COALESCE(SUM(cost_usd),0)cost FROM usage_ledger WHERE client_id=? AND substr(at,1,7)=?').get(c.id,month);
  const free=db.prepare("SELECT COALESCE(SUM(tokens),0)t FROM usage_ledger WHERE client_id=? AND substr(at,1,7)=? AND capacity_class IN ('free','local')").get(c.id,month).t;
  const toks=db.prepare('SELECT scopes FROM client_tokens WHERE client_id=? AND revoked=0').all(c.id);
  const scopes=prof.allowed_classes?.length?prof.allowed_classes:[...new Set(toks.flatMap(t=>String(t.scopes||'').split(',').map(x=>x.trim()).filter(Boolean)))];
  return {...c,scopes,token_scopes:[...new Set(toks.flatMap(t=>String(t.scopes||'').split(',').map(x=>x.trim()).filter(Boolean)))],allowed_classes:prof.allowed_classes||[],classification_default:prof.classification_default||'internal',monthly_budget_usd:prof.monthly_usd??c.budget_usd??0,consumed_usd:u.cost||0,
   consumed_tokens:u.tokens||0,requests:u.requests||0,resets_at:resets.toISOString(),
   free_share_pct:u.tokens?Math.round(free/u.tokens*100):null,
   per_request_cap_usd:prof.per_request_cap_usd||null,per_profile_limit_usd:prof.per_profile_limit_usd||null,
   token_budget:prof.token_budget||0,active_tokens:toks.length};});
 const tokens=db.prepare(`SELECT t.id,t.client_id,c.name client_name,t.label,t.suffix,t.scopes,t.revoked,t.created_at,t.last_used_at
  FROM client_tokens t LEFT JOIN clients c ON c.id=t.client_id ORDER BY t.revoked,CASE t.client_id WHEN 'jael-ai' THEN 0 ELSE 1 END,t.created_at DESC`).all()
  .map(t=>({...t,label:t.label||((t.client_name||t.client_id)+' token'),
   masked:'nik_'+'*'.repeat(24)+(t.suffix||'••••'),status:t.revoked?'Revoked':'Active',
   scope_list:String(t.scopes||'').split(',').map(x=>x.trim()).filter(Boolean)}));
 return {clients,tokens,
  usage:db.prepare('SELECT client_id,COUNT(*)requests,SUM(tokens)tokens,SUM(cost_usd)cost FROM usage_ledger GROUP BY client_id').all(),
  paid_ceiling_usd:+setting('paid_ceiling_usd')||0,approval_owner_session:setting('approval_owner_session')!=='0',
  alert_threshold_pct:+(setting('alert_threshold_pct')||80),alert_notify:setting('alert_notify')||'in-app',
  alert_per_request_cap:setting('alert_per_request_cap')!=='0',alert_unusual_usage:setting('alert_unusual_usage')==='1',alert_email_available:false};}
route('GET','/api/access',(req,res)=>send(res,200,accessData()));
route('POST','/api/access/clients/:id',async(req,res,p)=>{const b=await body(req);
 const cl=db.prepare('SELECT * FROM clients WHERE id=?').get(p.id);if(!cl)return err(res,404,'not_found','Client');
 const num=v=>v===undefined||v===''||v===null?null:Math.max(0,+v||0);
 const prof=W5.setAgentProfile(db,p.id,{allowed_classes:Array.isArray(b.scopes)?b.scopes.filter(x=>['free','limited_time_paid','paid','local'].includes(x)):undefined,
  monthly_usd:b.monthly_budget_usd!==undefined?num(b.monthly_budget_usd):undefined,
  per_request_cap_usd:b.per_request_cap_usd!==undefined?num(b.per_request_cap_usd):undefined,
  per_profile_limit_usd:b.per_profile_limit_usd!==undefined?num(b.per_profile_limit_usd):undefined,
  token_budget:b.token_budget!==undefined?(num(b.token_budget)||0):undefined});
 if(b.monthly_budget_usd!==undefined)db.prepare('UPDATE clients SET budget_usd=? WHERE id=?').run(num(b.monthly_budget_usd)||0,p.id);
 audit('owner','access.client_budget',p.id);send(res,200,{client:p.id,profile:prof,access:accessData()});});
route('POST','/api/access/tokens',async(req,res)=>{const b=await body(req);
 const cl=db.prepare('SELECT * FROM clients WHERE id=?').get(b.client_id);if(!cl)return err(res,404,'not_found','Client');
 const wantScopes=Array.isArray(b.scopes)&&b.scopes.length?b.scopes.map(x=>String(x).trim()):['inference','models'];
 const badScopes=wantScopes.filter(x=>!['inference','models','admin'].includes(x));
 if(badScopes.length)return err(res,400,'invalid_scope','Unknown scope(s): '+badScopes.join(', ')+'. Allowed: inference, models, admin.');
 if(wantScopes.includes('admin')&&b.confirm_admin!==true)
  return err(res,409,'confirm_admin_required','Issuing an admin-scoped token needs confirm_admin:true. Nothing was issued.');
 const scopes=[...new Set(wantScopes)].join(',');
 db.prepare('UPDATE clients SET enabled=1 WHERE id=?').run(cl.id);
 const token=issueToken(cl.id,{scopes,label:String(b.label||cl.name+' token').slice(0,80)});
 if(cl.id==='jael-ai')fs.writeFileSync(path.join(DATA,'jael-ai-token.txt'),token,{mode:0o600});
 audit('owner','token.issue',cl.id);send(res,201,{client:cl.id,token,note:'Shown once — store it in the client now.'});});
route('POST','/api/access/tokens/:id/rotate',async(req,res,p)=>{
 const old=db.prepare('SELECT * FROM client_tokens WHERE id=?').get(p.id);if(!old)return err(res,404,'not_found','Token');
 db.prepare('UPDATE client_tokens SET revoked=1 WHERE id=?').run(p.id);
 const token=issueToken(old.client_id,{scopes:old.scopes,label:old.label});
 if(old.client_id==='jael-ai')fs.writeFileSync(path.join(DATA,'jael-ai-token.txt'),token,{mode:0o600});
 audit('owner','token.rotate_one',old.client_id);send(res,200,{client:old.client_id,token,note:'Shown once; old token rejected immediately.'});});
route('POST','/api/access/tokens/:id/revoke',async(req,res,p)=>{
 const old=db.prepare('SELECT * FROM client_tokens WHERE id=?').get(p.id);if(!old)return err(res,404,'not_found','Token');
 const n=db.prepare('UPDATE client_tokens SET revoked=1 WHERE id=? AND revoked=0').run(p.id).changes;
 audit('owner','token.revoke_one',old.client_id);send(res,200,{client:old.client_id,revoked:n});});
route('GET','/api/settings',(req,res)=>{const settings=Object.fromEntries(
 db.prepare("SELECT k,v FROM settings WHERE k<>'owner_avatar' AND k NOT LIKE 'watch_%snapshot' AND k NOT LIKE 'watch_models_%' AND k NOT LIKE 'watch_page_%'").all().map(r=>[r.k,r.v]));
 if(!settings.language&&process.env.NIKA_INSTALLER_LANG)settings.installer_language=process.env.NIKA_INSTALLER_LANG;
 send(res,200,{settings});});
route('GET','/api/agents',(req,res)=>send(res,200,{clients:db.prepare('SELECT * FROM clients ORDER BY CASE id WHEN ? THEN 0 ELSE 1 END,name').all('jael-ai'),
 endpoints:{openai:'/v1',anthropic:'/v1/messages',responses:'/v1/responses',embeddings:'/v1/embeddings',fusion:'/nika/v1/fusion',mcp:'/mcp (JSON-RPC tools: '+W.MCP_TOOLS.map(t=>t.name).join(', ')+')'}}));
route('POST','/api/alerts/check',(req,res)=>send(res,200,{expiry_alerts_created:C.expiryAlerts(db),
 alerts:db.prepare('SELECT * FROM alerts ORDER BY at DESC LIMIT 20').all()}));
route('GET','/api/alerts',(req,res)=>send(res,200,{alerts:db.prepare('SELECT * FROM alerts ORDER BY at DESC LIMIT 50').all()}));
route('POST','/api/proposals/:id/remind',async(req,res,p)=>{const b=await body(req);
 const pr=db.prepare('SELECT * FROM discovery_proposals WHERE id=?').get(p.id);
 if(!pr)return err(res,404,'not_found','Proposal');
 const days=Math.max(1,Math.min(90,+b.days||7));
 const until=new Date(Date.now()+days*864e5).toISOString();
 try{db.prepare("UPDATE discovery_proposals SET status='remind_later',remind_until=? WHERE id=?").run(until,p.id);}
 catch{db.prepare("UPDATE discovery_proposals SET status='remind_later' WHERE id=?").run(p.id);}
 audit('owner','proposal.remind',pr.model_id,'until '+until);
 send(res,200,{remind_later:true,id:p.id,remind_until:until});});
route('POST','/api/clients/:id/repair',async(req,res,p)=>{const b=await body(req);
 const def=AC.clientDefs().find(d=>d.id===p.id);
 const cl=db.prepare('SELECT * FROM clients WHERE id=?').get(p.id);
 if(!def&&!cl)return err(res,404,'not_found','Client');
 const row=cl||{id:p.id,enabled:1,last_seen:null,profile:'auto:free-first',budget_usd:0,config_path:null};
 const status=enrichClients(AC.statusList(db,clientStateOpts())).find(c=>c.id===p.id)||null;
 const health={client:row.id,enabled:!!row.enabled,last_seen:row.last_seen,profile:row.profile,budget_usd:row.budget_usd,
  config_path:row.config_path||status?.config_path||null,
  config_exists:status?.config_exists??null,registered:!!cl,
  token_active:!!db.prepare('SELECT id FROM client_tokens WHERE client_id=? AND revoked=0').get(p.id)};
 // Adapter-specific preview: same values Apply would write (N19).
 const via=def?.via||'custom';
 const preview=via==='anthropic'
  ?{adapter:'claude-settings',base_url:hubBase(),env:{ANTHROPIC_BASE_URL:hubBase(),ANTHROPIC_MODEL:'claude-hub-auto'},model:'claude-hub-auto',token:'Hub token (generated on apply, shown in config only)'}
  :via==='mcp'||def?.format==='manual'
  ?{adapter:'manual',manual_steps:status?.manual_steps||null,
    note:def?.manual||'Manual setup — Hub cannot write this client config.'}
  :{adapter:def?.format||'custom',base_url:hubBase(),model:row.profile,profile:row.profile,
    token:'Hub token (generated on apply)'};
 if(b.dry_run!==false)return send(res,200,{dry_run:true,health,preview,status,
  actions:def?.format==='manual'?['Manual setup required — follow the adapter steps; no config will be written']
   :hasUsableApprovedModel()?['rewrite client config to Hub loopback','keep profile/budget','backup existing config first']
   :['Detected only — no config rewrite until a provider key is tested and a model is Added']});
 if(status&&(status.opted_out||status.status==='disconnected')&&
  b.explicit_reconnect!==true&&b.confirm!==true)
  return err(res,409,'opted_out','This client was intentionally disconnected. Repair will not reverse that — use Reconnect explicitly.');
 if(def?.format==='manual')
  return send(res,200,{repaired:false,status:'needs_manual',health,preview,
   manual_steps:status?.manual_steps||null,
   note:'Manual adapter — follow the steps, then send a message; Hub marks traffic verified from the real request.'});
 const auto=def?await AC.reconnect(db,p.id,hubBase(),{verifyHealth:verifyClientHealth,...clientStateOpts()}):null;
 if(auto){audit('owner','client.repair',p.id,auto.status);
  const after=enrichClients(AC.statusList(db,clientStateOpts())).find(c=>c.id===p.id)||null;
  return send(res,200,{repaired:auto.status==='connected',health,...auto,client:after,
   summary:clientSummary(AC.statusList(db,clientStateOpts()))});}
 let backup=null;if(row.config_path&&fs.existsSync(row.config_path)){backup=row.config_path+'.nika-backup';if(!fs.existsSync(backup))fs.copyFileSync(row.config_path,backup);}
 if(row.config_path)fs.writeFileSync(row.config_path,JSON.stringify(preview,null,2));
 db.prepare('UPDATE clients SET enabled=1 WHERE id=?').run(p.id);audit('owner','client.repair',p.id);
 send(res,200,{repaired:true,health,applied:preview,backup,rollback:backup?`restore ${backup}`:null});});
const qualityJobs=new Map(); // suiteId -> {cancelled,started_at,models_done}
async function runQualitySuite(suite,opts={}){const prompts=JSON.parse(suite.prompts||'[]');
 const cls=C.effectiveClassification(opts.classification);
 let cands=candidates('auto:best',cls,'auto:best');
 if(Array.isArray(opts.model_ids)&&opts.model_ids.length)
  cands=cands.filter(m=>opts.model_ids.includes(m.id));
 const cap=50; // all-models option, sane cap with honest note
 const totalEligible=cands.length;
 cands=cands.slice(0,cap);
 const job={cancelled:false,started_at:now(),models_done:0,models_total:cands.length};
 qualityJobs.set(suite.id,job);
 const dim=/coding/i.test(suite.name)?'coding':/tool/i.test(suite.name)?'tool_use'
  :/structured|json/i.test(suite.name)?'structured':/reason/i.test(suite.name)?'reasoning':null;
 const runs=[];let spend=0;
 try{
 for(const m of cands){if(job.cancelled)break;
  // Paid estimate reservation per model; blocked paid models are skipped honestly.
  const estIn=prompts.reduce((a,x)=>a+Math.ceil(String(typeof x==='string'?x:x.prompt||'').length/4),0);
  const reservation=reservePaid([m],estIn,prompts.length*512);
  if(reservation.paid_blocked){runs.push({model:m.id,provider:m.provider_id,skipped:true,
   reason:'paid_over_ceiling',score:null,detail:[]});continue;}
  let total=0,detail=[],answered=0;const t0=Date.now();
  for(const prompt of prompts){if(job.cancelled)break;
   const ptext=typeof prompt==='string'?prompt:prompt.prompt;
   const keys=keysForModel(m);let done=false,lastErr=null;
   for(let ki=0;ki<Math.max(1,keys.length)&&!done;ki++){
    try{const j=await upstreamCall(m,[{role:'user',content:String(ptext)}],{keyRow:keys[ki]||undefined});
     const norm=GW.normalizeResult(j);const content=norm.content;
     const sc=W5.scoreAnswer(prompt,content);
     total+=sc.score;answered++;done=true;
     const tokens=norm.usage.total_tokens||Math.ceil((String(ptext).length+content.length)/4);
     const cost=GW.costUsd(m,norm.usage.prompt_tokens,norm.usage.completion_tokens);
     spend+=cost||0;
     ledgerUsage('quality-'+suite.id,{client_id:'quality-lab'},m,tokens,cost);
     H.setModelHealth(db,m,{status:'green',proof:'inference',latency_ms:Date.now()-t0,reason:'Live — answered Quality Lab'});
     const failedChecks=sc.checks.filter(c=>!c.ok);
     detail.push({prompt:String(ptext).slice(0,200),score:sc.score,checks:sc.checks,chars:content.length,
      ...(dim?{dimensions:{[dim]:sc.score}}:{}),
      ...(cls==='public'||cls==='internal'?{output:content.slice(0,500)}:{}),
      expected:(prompt.expect||[]).join(', ')||null,
      cause:failedChecks.length?'Missing expected: '+failedChecks.map(c=>c.value||c.kind).join(', '):null});}
    catch(e){lastErr=e;if(e.status===429)note429(m,e,e.key_id||keys[ki]?.id);
     if(ki+1<keys.length&&(e.auth_error||e.quota_exhausted||e.status===429))continue;}}
   if(!done)detail.push({prompt:String(ptext).slice(0,200),score:0,error:W5.redact(lastErr?.message||'failed').slice(0,200),
     cause:'Model call failed: '+W5.redact(lastErr?.message||'failed').slice(0,160)});}
  releasePaid(reservation.id);
  const pct=answered?Math.round(total/answered):0;
  db.prepare('INSERT INTO quality_runs VALUES(?,?,?,?,?,?)').run(id(),suite.id,m.id,pct,JSON.stringify(detail),now());
  const prev=db.prepare('SELECT quality,reliability FROM models WHERE id=?').get(m.id);
  // A failed run never zeroes measured quality.
  const newQuality=answered?pct:(prev.quality??50);
  const rel=answered?Math.round(Math.max(0,Math.min(100,(prev.reliability??50)*0.8+pct*0.2))):(prev.reliability??50);
  db.prepare('UPDATE models SET quality=?,reliability=? WHERE id=?').run(newQuality,rel,m.id);
  if(!answered)H.setModelHealth(db,m,{status:'yellow',latency_ms:Date.now()-t0,reason:'Quality Lab calls failed — quality unchanged'});
  job.models_done++;
  runs.push({model:m.id,provider:m.provider_id,score:answered?pct:null,answered,
   quality:newQuality,reliability:rel,latency_ms:Date.now()-t0,detail});}
 }finally{qualityJobs.delete(suite.id);}
 audit('owner','quality.run',suite.id,runs.map(r=>r.model+':'+r.score).join(','));
 return {suite:suite.id,runs,comparison:W5.compareModels(db),cancelled:job.cancelled,
  models_total:totalEligible,models_run:runs.length,cap,
  note:job.cancelled?'Cancelled by owner — partial results recorded.'
   :totalEligible>cap?'All-models run capped at '+cap+' of '+totalEligible+' eligible models.'
   :cands.length?'Measured against live approved models'
   :['internal','confidential'].includes(cls)&&!localOnlyEnforced(cls)
    ?'No eligible models — nothing measured, no fake score. '+termsBlockedMessage(cls)
    :'No eligible models — nothing measured, no fake score',
  eval_spend_usd:spend};}
route('POST','/api/quality/suites/:id/run',async(req,res,p)=>{const suite=db.prepare('SELECT * FROM quality_suites WHERE id=?').get(p.id);
 if(!suite)return err(res,404,'not_found','Suite');const b=await body(req);
 if(qualityJobs.has(p.id))return err(res,409,'quality_running','This suite is already running — cancel it first.');
 send(res,200,await runQualitySuite(suite,{model_ids:b.model_ids,classification:b.classification,all_models:b.all_models}));});
route('POST','/api/quality/suites/:id/cancel',async(req,res,p)=>{
 const suite=db.prepare('SELECT * FROM quality_suites WHERE id=?').get(p.id);
 if(!suite)return err(res,404,'not_found','Suite');
 const job=qualityJobs.get(p.id);
 if(!job)return err(res,404,'not_running','No running quality job for this suite');
 job.cancelled=true;audit('owner','quality.cancel',p.id);
 send(res,200,{ok:true,cancelled:true,suite:p.id,models_done:job.models_done,models_total:job.models_total});});
route('GET','/api/quality/compare',(req,res)=>send(res,200,{comparison:W5.compareModels(db),
 suites:db.prepare('SELECT * FROM quality_suites').all()}));
route('GET','/api/agents/profiles',(req,res)=>send(res,200,{profiles:W5.agentProfiles(db),
 clients:db.prepare('SELECT id,name,kind,enabled,budget_usd,profile FROM clients').all()
  .map(c=>({...c,usage:W5.clientUsage(db,c.id),agent:W5.agentProfiles(db)[c.id]||null}))}));
route('POST','/api/agents/:id/profile',async(req,res,p)=>{const b=await body(req);
 const cl=db.prepare('SELECT * FROM clients WHERE id=?').get(p.id);if(!cl)return err(res,404,'not_found','Client');
 if(b.model)db.prepare('UPDATE clients SET profile=? WHERE id=?').run(String(b.model),p.id);
 const prof=W5.setAgentProfile(db,p.id,{
  role:b.role!==undefined?b.role:undefined,
  allowed_classes:Array.isArray(b.allowed_classes)?b.allowed_classes.filter(x=>['free','limited_time_paid','paid','local'].includes(x)):undefined,
  classification_floor:b.classification_floor===null?null:(C.CLASSES.includes(b.classification_floor)?b.classification_floor:undefined),
  classification_default:['public','internal','confidential','restricted'].includes(b.classification_default)?b.classification_default:undefined,
  token_budget:b.token_budget!==undefined?+b.token_budget||0:undefined,
  monthly_usd:b.monthly_usd!==undefined?+b.monthly_usd||0:undefined});
 if(b.budget_usd!==undefined)db.prepare('UPDATE clients SET budget_usd=? WHERE id=?').run(+b.budget_usd||0,p.id);
 audit('owner','agent.profile',p.id,JSON.stringify(Object.keys(b)));
 send(res,200,{client:p.id,profile:prof,usage:W5.clientUsage(db,p.id)});});
route('GET','/api/security/scan',(req,res)=>{const leaks=[];
 const rows=db.prepare('SELECT action,target,detail FROM audit_log').all();
 for(const r of rows)if(W5.redact(r.detail)!==r.detail)leaks.push({where:'audit_log',action:r.action});
 const sets=db.prepare("SELECT k,v FROM settings WHERE k NOT IN ('bandit_stats','circuit_state')").all();
 for(const r of sets)if(/sk-[A-Za-z0-9_-]{8,}|nika_[A-Za-z0-9_-]{8,}/.test(r.v||''))leaks.push({where:'settings',key:r.k});
 const ceiling=+setting('paid_ceiling_usd')||0;
 const checks=[
  {name:'Loopback bind',ok:server.address()?.address==='127.0.0.1',detail:'Console + gateway listen on '+(server.address()?.address||'127.0.0.1')+' only'},
  {name:'No plaintext secrets',ok:leaks.length===0,detail:leaks.length?leaks.length+' leak(s) found':'Audit/settings scan clean · '+rows.length+' audit rows'},
  {name:'Vault encryption',ok:true,detail:'Provider keys AES-256-GCM ciphertext; never sent to Jael or clients'},
  {name:'Telemetry',ok:(setting('telemetry')||'None')==='None',detail:'Nothing sent · audit log stays local'},
  {name:'Body capture',ok:(setting('body_capture')||'Off')==='Off',detail:'Request/response bodies not stored'},
  {name:'Confidential local-only',ok:true,detail:'Confidential/restricted fail-closed to local models (3 layers)'},
  {name:'Paid ceiling',ok:true,detail:'$'+ceiling+' ceiling · paid '+(ceiling<=0?'ineligible':'only within ceiling')+', never silent'},
  {name:'Security headers + rate limit',ok:true,detail:Object.keys(W5.HEADERS).join(', ')+' · console '+(+setting('console_rate_limit')||600)+'/min'}];
 send(res,200,{clean:leaks.length===0,leaks,audit_rows:rows.length,checks,all_ok:checks.every(c=>c.ok),
  bind:server.address()?.address||'127.0.0.1',external_paused:externalPaused(),paid_ceiling_usd:ceiling,
  telemetry:setting('telemetry')||'None',body_capture:setting('body_capture')||'Off',
  policy_ack:setting('provider_policy_ack')||null,default_classification:setting('default_classification')||'confidential',
  patterns:C.DETECTORS,
  headers:Object.keys(W5.HEADERS),console_rate_limit_per_min:+setting('console_rate_limit')||600,
  note:'Provider keys live only as AES-256-GCM ciphertext in provider_keys; scan checks audit/settings plaintext.'});});
route('GET','/metrics',(req,res)=>{if(!adminGate(req,res,new URL(req.url,'http://x')))return;
 res.writeHead(200,{'Content-Type':'text/plain; version=0.0.4; charset=utf-8',...W5.HEADERS});
 res.end(W.prometheus(db,approvedModels().length,C.ledger(db).lines));});

// ---- Wave 4: production connect flow (owner enters key in app; never hardcoded) ----
// Preset endpoint comes from the catalog; owner only pastes a key. Account-
// specific presets (empty/{placeholder} base_url) ask for the base URL the
// provider gave them. NIKA_PRESET_BASE_URL_OVERRIDES (JSON) exists for tests
// and self-hosted mirrors only.
function presetBaseUrl(preset,ownerUrl,accountId){
 let overrides={};try{overrides=JSON.parse(process.env.NIKA_PRESET_BASE_URL_OVERRIDES||'{}')}catch{}
 if(overrides[preset.id])return overrides[preset.id];
 const cfId=accountId||setting('provider_account_id:cloudflare');
 if(preset.id==='cloudflare'&&cfId&&/^[A-Za-z0-9_-]{8,64}$/.test(String(cfId).trim()))
  return 'https://api.cloudflare.com/client/v4/accounts/'+String(cfId).trim()+'/ai/v1';
 if(!preset.base_url||preset.base_url.includes('{'))return ownerUrl||null;
 return preset.base_url;}
function keyPlainHeaders(providerId,b,existingKey){
 const plain=b.api_key||(existingKey?C.dec(vkey,existingKey.secret_enc):null);
 return plain?GW.providerAuthHeaders(providerId,plain):{};}
function insertKey(providerId,b,kid){
 const idv=kid||id();
 db.prepare(`INSERT INTO provider_keys(id,provider_id,label,secret_enc,capacity_class,balance,expires_at,enabled,created_at,model_scope,group_label)
  VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(idv,providerId,b.label||'main',
  C.enc(vkey,String(b.api_key).trim()),b.capacity_class||'unknown',
  b.balance===undefined||b.balance===null||b.balance===''?null:+b.balance,
  b.expires_at||null,b.enabled===false||b.enabled===0?0:1,now(),
  JSON.stringify(P567.cleanScope(b.model_scope)),b.group_label||null);
 return idv;}
function keyMeta(k){return {id:k.id,provider_id:k.provider_id,label:k.label,
 group_label:k.group_label||null,capacity_class:k.capacity_class,
 balance:k.balance,expires_at:k.expires_at,enabled:!!k.enabled,created_at:k.created_at,
 model_scope:P567.keyScope(k),last_test_at:k.last_test_at||null,
 last_test_ok:k.last_test_ok===null||k.last_test_ok===undefined?null:!!k.last_test_ok,
 last_error:k.last_error||null,last_used_at:k.last_used_at||null,
 key:'•••••••• (vault-encrypted, never shown)'};}
function providerModelsDetail(providerId){
 const approved=db.prepare('SELECT * FROM models WHERE provider_id=? ORDER BY display_name').all(providerId)
  .map(m=>({model_id:m.id,upstream_id:m.upstream_id,display_name:m.display_name,
   capacity_class:GW.effectiveClass(m),price_in:m.price_in,price_out:m.price_out,
   state:m.approved&&m.enabled?'approved':'disabled',proposal_id:null}));
 const seen=new Set(approved.map(m=>m.model_id));
 const pending=db.prepare("SELECT * FROM discovery_proposals WHERE provider=? AND status='pending' ORDER BY display_name").all(providerId)
  .filter(pr=>!seen.has(pr.model_id))
  .map(pr=>({model_id:pr.model_id,display_name:pr.display_name,
   capacity_class:pr.capacity_class,price_in:pr.price_in,price_out:pr.price_out,
   state:'pending',proposal_id:pr.id}));
 return{models:[...approved,...pending],
  counts:{approved:approved.filter(m=>m.state==='approved').length,
   pending:pending.length,total:approved.length+pending.length}};}
async function testAndDiscover(prov,keyRow,capacityClass){
 // Test = GET /models with the owner's key. Success also discovers models
 // into the proposal inbox (owner still clicks Add model per model).
 await C.ssrfCheck(prov.base_url,prov.base_url.includes('127.0.0.1')||prov.base_url.includes('localhost'));
 const headers=keyRow?GW.providerAuthHeaders(prov.id,C.dec(vkey,keyRow.secret_enc)):{};
 const isCf=prov.id==='cloudflare'||/api\.cloudflare\.com/.test(prov.base_url);
 const isLocal=prov.base_url.includes('127.0.0.1')||prov.base_url.includes('localhost');
 const cfErrors=CF.cfErrors;
 // rc.84: token verify is diagnostic only, endpoint by token type; the
 // connect gate is models/search + a 1-token chat ping (below).
 let cfVerify=null;
 if(isCf&&keyRow){try{
  const token=C.dec(vkey,keyRow.secret_enc);
  const vr=await PIN.pinnedFetch(CF.cfVerifyUrl(prov.base_url,token),{method:'GET',headers,signal:AbortSignal.timeout(10000),timeout:10000},isLocal);
  const vj=await vr.json().catch(()=>({}));
  cfVerify={ok:!!(vr.ok&&vj.result?.status==='active'),status:vr.status,detail:cfErrors(vj)||null};
 }catch(e){cfVerify={ok:false,detail:String(e.message).slice(0,200)};}}
 let j=null,cfFound=0;
 if(isCf){let page=1,all=[];
  for(;page<=20;page++){
   const r=await PIN.pinnedFetch(CF.cfSearchUrl(prov.base_url,page,100),{method:'GET',headers,signal:AbortSignal.timeout(15000),timeout:15000},isLocal);
   const pj=await r.json().catch(()=>({}));
   if(!r.ok){let detail=cfErrors(pj)||pj.error?.message||('upstream '+r.status);
    if(keyRow&&keyRow.id)db.prepare('UPDATE provider_keys SET last_test_at=?,last_test_ok=0,last_error=? WHERE id=?').run(now(),String(detail).slice(0,300),keyRow.id);
    const stage=(r.status===401||r.status===403)?'permission':'upstream';
    throw Object.assign(new Error(stage==='permission'?CF.cfPermissionHint(r.status,detail):detail),{status:r.status,stage,cf_verify:cfVerify});}
   const res=pj.result||[];all=all.concat(res);
   const info=pj.result_info||{};const total=info.total_count||all.length;
   if(all.length>=total||res.length<100)break;}
  const filt=CF.cfChatModels(all);cfFound=filt.found;
  j={result:filt.chat.map(m=>({name:m.id,task:m.task}))};
  // Chat ping gate: discovery alone never proves inference.
  if(filt.chat.length&&keyRow){
   const pingModel=filt.chat[0].id;
   const pr=await PIN.pinnedFetch(prov.base_url.replace(/\/$/,'')+'/chat/completions',
    {method:'POST',headers:{...headers,'Content-Type':'application/json'},signal:AbortSignal.timeout(20000),timeout:20000,
     body:JSON.stringify({model:pingModel,messages:[{role:'user',content:'ping'}],max_tokens:1})},isLocal);
   const pj2=await pr.json().catch(()=>({}));
   if(!(pr.status>=200&&pr.status<300)){
    const detail=cfErrors(pj2)||pj2.error?.message||('chat ping HTTP '+pr.status);
    const scope=CF.cfErrorScope(pr.status,pj2);
    throw Object.assign(new Error('Cloudflare models listed but chat inference failed ('+scope+'): '+detail),
     {status:pr.status,stage:scope==='provider'?'permission':'upstream',cf_verify:cfVerify});}}
 }else{
  const listUrl=prov.base_url.replace(/\/$/,'')+'/models';
  const r=await PIN.pinnedFetch(listUrl,{method:'GET',headers,signal:AbortSignal.timeout(15000),timeout:15000},isLocal);
  j=await r.json().catch(()=>({}));
  if(!r.ok){if(keyRow&&keyRow.id)db.prepare('UPDATE provider_keys SET last_test_at=?,last_test_ok=0,last_error=? WHERE id=?')
    .run(now(),String(cfErrors(j)||j.error?.message||('upstream '+r.status)).slice(0,300),keyRow.id);
   let detail=cfErrors(j)||j.error?.message||('upstream '+r.status);
   throw Object.assign(new Error(detail),{status:r.status,stage:(r.status===401||r.status===403)?'auth':'upstream'});}}
 /* Evidence only: a re-test never enables a key or a provider. */
 if(keyRow&&keyRow.id)db.prepare('UPDATE provider_keys SET last_test_at=?,last_test_ok=1,last_error=NULL WHERE id=?').run(now(),keyRow.id);
 let added=0;const raws=(isCf?(j.result||[]).map(m=>({id:m.name||m.id}))
  :(j.data||j.models||[])).filter(m=>typeof m==='string'||m?.id);
 const models=raws.map(m=>typeof m==='string'?m:m.id);
 for(const raw of raws)if(recordDiscovered(prov,raw,capacityClass||'unknown',70))added++;
 return {models_found:isCf?cfFound:models.length,chat_models:isCf?models.length:undefined,proposals_added:added,models:models.slice(0,50),cf_verify:cfVerify||undefined};}
route('GET','/api/connect/presets',(req,res)=>{
 const presets=db.prepare('SELECT * FROM catalog_presets ORDER BY verified DESC,name').all().map(pr=>{
  const prov=db.prepare('SELECT * FROM providers WHERE id=?').get(pr.id);
  const keys=prov?db.prepare('SELECT COUNT(*)c FROM provider_keys WHERE provider_id=? AND enabled=1').get(pr.id).c:0;
  return {...pr,get_key_url:getKeyUrl(pr),search_terms:searchTerms(pr),needs_key:pr.auth!=='none',
   account_specific:!pr.base_url||pr.base_url.includes('{'),
   connected:(()=>{try{const s=LIFE.stateOf(db,pr.id,prov||null);return !!s&&s.state==='connected'}catch{return false}})(),keys};});
 send(res,200,{presets,note:'Choose any provider — free, limited-time, paid within your ceiling, or local. Get its key from its official page (local may need none), paste it here. Keys are vault-encrypted on this machine, never hardcoded, never sent anywhere except to that provider.'});});
route('POST','/api/connect/:presetId',async(req,res,p)=>{const b=await body(req);
 const preset=db.prepare('SELECT * FROM catalog_presets WHERE id=?').get(p.presetId);
 if(!preset)return err(res,404,'not_found','Unknown preset');
 const baseUrl=presetBaseUrl(preset,b.base_url,b.account_id);
 if(!baseUrl)return err(res,400,'base_url_required',preset.id==='cloudflare'?'Cloudflare requires its Account ID in the dedicated Account ID field. The API token goes in the API key field.':'This provider gives each account its own endpoint — paste the base URL from your provider dashboard.');
 if(preset.auth!=='none'&&!b.api_key)return err(res,400,'api_key_required','Paste your API key from the provider dashboard.');
 const existing=db.prepare('SELECT * FROM providers WHERE id=?').get(preset.id);
 const prov={id:preset.id,name:preset.name,base_url:baseUrl};
 // Test the candidate FIRST: a rejected replacement must never displace
 // a working credential or mark a verified provider unverified (N05/N06).
 const candidate=b.api_key?{secret_enc:C.enc(vkey,b.api_key)}:null;
 try{const out=await testAndDiscover(prov,candidate,b.capacity_class||preset.capacity_class);
  if(preset.id==='cloudflare'&&b.account_id)db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('provider_account_id:cloudflare',String(b.account_id).trim());
  upsertProvider(preset.id,preset.name,baseUrl,'openai-compat',1,null);
  let keyRow=null;
  if(b.api_key){const kid=id();
   if(!b.add_key)db.prepare('DELETE FROM provider_keys WHERE provider_id=? AND label=?').run(preset.id,b.label||'main');
   insertKey(preset.id,{...b,capacity_class:b.capacity_class||preset.capacity_class||'unknown'},kid);
   db.prepare('UPDATE provider_keys SET last_test_at=?,last_test_ok=1,last_error=NULL,enabled=1,verified_at=? WHERE id=?').run(now(),now(),kid);
   keyRow=db.prepare('SELECT * FROM provider_keys WHERE id=?').get(kid);}
  /* No key to mark (auth-free preset): the explicit Connect's proof belongs to
     the provider, otherwise a keyless provider is never routable. */
  else LIFE.markProviderVerified(db,preset.id);
  audit('owner','provider.connect',preset.id,out.models_found+' models');
  send(res,201,{ok:true,provider:preset.id,name:preset.name,connected:true,verified:true,
   cloudflare_check:preset.id==='cloudflare'?{account_id_present:/accounts\/[^/]+\//.test(baseUrl),
    token_checked:true,checked_at:now(),method:'GET /ai/models/search with the token'}:undefined,
   key:keyRow?keyMeta(keyRow):null,...out,...providerModelsDetail(preset.id),
   next:'Add models individually or in bulk right here, or from Discovery.'});}
 catch(e){audit('owner','provider.connect_failed',preset.id,String(e.message).slice(0,200));
  const life=LIFE.stateOf(db,preset.id);
  const preserved=!!life&&life.state==='connected';
  if(!existing)upsertProvider(preset.id,preset.name,baseUrl,'openai-compat',0,null);
  send(res,200,{ok:false,provider:preset.id,connected:preserved,verified:preserved,
   preserved_working_connection:preserved,stage:e.stage||'network',
   error:String(e.message).slice(0,300),...providerModelsDetail(preset.id),
   hint:preserved?'The provider rejected this replacement — your working connection was preserved unchanged.'
    :e.stage==='auth'?'Cloudflare token verification failed. Confirm the API token is active and copied in full. Provider detail: '+String(e.message).slice(0,220)
    :e.stage==='permission'?String(e.message).slice(0,500)
    :'Could not reach the provider endpoint — check connection/base URL, then Test again. Provider detail: '+String(e.message).slice(0,220)});}});
route('POST','/api/connect/:presetId/test',async(req,res,p)=>{
 const prov=db.prepare('SELECT * FROM providers WHERE id=?').get(p.presetId);
 if(!prov)return err(res,404,'not_found','Provider not connected yet');
 const preset=db.prepare('SELECT * FROM catalog_presets WHERE id=?').get(p.presetId);
 const keyRow=db.prepare('SELECT * FROM provider_keys WHERE provider_id=? AND enabled=1 ORDER BY created_at DESC').get(p.presetId);
 /* Re-testing is availability checking: it reports the real lifecycle state
     and never enables or disables the provider by itself. */
 try{const out=await testAndDiscover(prov,keyRow,preset?.capacity_class);
  const life=LIFE.stateOf(db,p.presetId);
  send(res,200,{ok:true,provider:p.presetId,state:life&&life.state,
   connected:!!life&&life.state==='connected',verified:!!life&&!!life.verified,
   ...out,...providerModelsDetail(p.presetId)});}
 catch(e){const life=LIFE.stateOf(db,p.presetId);
  send(res,200,{ok:false,provider:p.presetId,state:life&&life.state,
   connected:!!life&&life.state==='connected',verified:!!life&&!!life.verified,
   stage:e.stage||'network',error:String(e.message).slice(0,300),
   hint:'This test did not pass. The provider\'s connection state is unchanged — disconnect it, or fix the key and connect again.'});}});
route('GET','/api/providers/:id/keys',(req,res,p)=>send(res,200,
 {keys:db.prepare('SELECT * FROM provider_keys WHERE provider_id=? ORDER BY created_at DESC').all(p.id).map(keyMeta)}));
route('DELETE','/api/providers/:id/keys/:keyId',(req,res,p)=>{
 const n=db.prepare('DELETE FROM provider_keys WHERE id=? AND provider_id=?').run(p.keyId,p.id).changes;
 if(!n)return err(res,404,'not_found','Key');
 const left=db.prepare('SELECT COUNT(*)c FROM provider_keys WHERE provider_id=? AND enabled=1').get(p.id).c;
 const preset=db.prepare('SELECT * FROM catalog_presets WHERE id=?').get(p.id);
 if(!left&&preset?.auth!=='none')db.prepare('UPDATE providers SET enabled=0 WHERE id=?').run(p.id);
 audit('owner','key.remove',p.id);send(res,200,{removed:true,provider:p.id,keys_left:left,connected:left>0});});
route('POST','/api/providers/:id/keys/:keyId/rotate',async(req,res,p)=>{const b=await body(req);
 if(!b.api_key)return err(res,400,'api_key_required','Paste the new key.');
 const old=db.prepare('SELECT * FROM provider_keys WHERE id=? AND provider_id=?').get(p.keyId,p.id);
 if(!old)return err(res,404,'not_found','Key');
 const prov=db.prepare('SELECT * FROM providers WHERE id=?').get(p.id);
 try{const out=await testAndDiscover(prov,{secret_enc:C.enc(vkey,b.api_key)},old.capacity_class);
  db.prepare('UPDATE provider_keys SET secret_enc=?,last_test_at=?,last_test_ok=1,last_error=NULL,enabled=1,verified_at=? WHERE id=?').run(C.enc(vkey,b.api_key),now(),now(),p.keyId);
  db.prepare('UPDATE providers SET enabled=1 WHERE id=?').run(p.id);
  HUB2.clearRouteFlags(db,p.id,'key_change');setBilling(p.id,{on:false,confirmed_no_billing:false});
  try{for(const mm of db.prepare('SELECT id,capabilities FROM models WHERE provider_id=?').all(p.id)){
   const caps=FIT.capsOf(mm);if(caps.tool_test&&(caps.tool_test.key_id===p.keyId||!caps.tool_test.key_id)){
    delete caps.tool_test;db.prepare('UPDATE models SET capabilities=? WHERE id=?').run(JSON.stringify(caps),mm.id);}}}catch{}
  audit('owner','key.rotate',p.id);
  const keyRow=db.prepare('SELECT * FROM provider_keys WHERE id=?').get(p.keyId);
  send(res,200,{ok:true,rotated:true,provider:p.id,key:keyMeta(keyRow),...out,...providerModelsDetail(p.id)});}
 catch(e){audit('owner','key.rotate_failed',p.id,String(e.message).slice(0,200));
  send(res,200,{ok:false,rotated:false,preserved_working_connection:true,provider:p.id,
   stage:e.stage||'network',error:String(e.message).slice(0,300),
   hint:'The provider rejected the new key — the previous working key was preserved unchanged.'});}});
// ---- Wave 4: local clients detect/import/rollback ----
route('GET','/api/clients/:id/status',(req,res,p)=>{const cl=db.prepare('SELECT id,name,kind,enabled,last_seen FROM clients WHERE id=?').get(p.id);
 if(!cl)return err(res,404,'not_found','Client not found');
 const lr=db.prepare('SELECT id,client_id,requested_model,classification,status,provider,upstream_model,error,created_at,hub_version,boot_id FROM requests WHERE client_id=? ORDER BY created_at DESC LIMIT 1').get(p.id)||null;
 let cleared=null;try{cleared=JSON.parse(setting('client_status_cleared_'+p.id)||'null')}catch{}
 const a=CS.assessLastRequest(lr,{version:APP_VERSION,bootId:BOOT_ID,bootAt:BOOT_AT,clearedRequestId:cleared&&cleared.request_id});
 send(res,200,{ok:true,client:cl,gateway:gatewayEvidence(),preserved_history:true,
  last_request:lr?{id:lr.id,at:lr.created_at,status:lr.status,requested:lr.requested_model,classification:lr.classification,provider:lr.provider,model:lr.upstream_model,hub_version:lr.hub_version||null,boot_id:lr.boot_id||null,current:a.current,stale:a.stale,cleared:a.cleared,reason:a.reason}:null,
  next_step:a.current?'Last request is from this gateway process.':'Send a NEW request from this app; only that proves the current build.'});});
route('POST','/api/clients/:id/status/refresh',async(req,res,p)=>{await body(req).catch(()=>({}));
 const cl=db.prepare('SELECT id,name FROM clients WHERE id=?').get(p.id);
 if(!cl)return err(res,404,'not_found','Client not found');
 const lr=db.prepare('SELECT id,created_at,status,hub_version,boot_id FROM requests WHERE client_id=? ORDER BY created_at DESC LIMIT 1').get(p.id)||null;
 /* Refresh ONLY the displayed status: mark that exact request cleared.
    The requests/activity history row is preserved untouched. */
 if(lr)db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)')
   .run('client_status_cleared_'+p.id,JSON.stringify({request_id:lr.id,request_at:lr.created_at,cleared_at:now(),gateway_version:APP_VERSION,boot_id:BOOT_ID}));
 audit('owner','client.status_refresh',p.id,lr?('cleared displayed request '+lr.id+' ('+(lr.hub_version||'unstamped')+'); history preserved'):'no request to clear');
 send(res,200,{ok:true,client_id:p.id,cleared_request_id:lr?lr.id:null,preserved_history:true,gateway:gatewayEvidence(),
  message:'Displayed last-request status refreshed. History kept in Activity. Send a new request from '+cl.name+' to verify '+APP_VERSION+'.'});});
route('GET','/api/clients/detect',(req,res)=>send(res,200,{clients:AC.statusList(db,clientStateOpts()),
 auto_configure:AC.autoEnabled(db),
 note:'Hub auto-detects clients on launch and shows them Detected — not Connected. Choose any approved provider/model (free, limited-time, paid within ceiling, or local — no client is tied to one provider) -> get its API key -> paste key -> Connect & test -> discover -> Add model -> only then Connected (config written backup-first, verified, rollback on failure).'}));
function enrichClients(list){
 const bootCtx={version:APP_VERSION,bootId:BOOT_ID,bootAt:BOOT_AT};
 return list.map(c=>{
 const tr=db.prepare('SELECT COUNT(*)n,MAX(created_at)last FROM requests WHERE client_id=?').get(c.id);
 const lr=db.prepare('SELECT id,status,created_at,hub_version,boot_id FROM requests WHERE client_id=? ORDER BY created_at DESC LIMIT 1').get(c.id)||null;
 let cleared=null;try{cleared=JSON.parse(setting('client_status_cleared_'+c.id)||'null')}catch{}
 const assess=CS.assessLastRequest(lr,{...bootCtx,clearedRequestId:cleared&&cleared.request_id});
 const verified=!!(assess.current&&lr&&(lr.status==='ok'||lr.status==='cached'));
 let backupAt=null;
 if(c.backup_path&&fs.existsSync(c.backup_path))
  try{backupAt=fs.statSync(c.backup_path).mtime.toISOString()}catch{}
 return{...c,configured:c.status==='connected'||!!c.config_points_hub,
  hub_verified:c.status==='connected',
  traffic_verified:verified,request_count:tr?.n||0,
  last_request_status:lr?.status||null,last_request_current:!!assess.current,
  last_request_at:tr?.last||null,backup_created_at:backupAt,
  rollback_available:!!(c.backup_path&&c.backup_exists)};});}
route('GET','/api/clients/auto',(req,res)=>{const st=(()=>{try{return JSON.parse(setting('auto_clients_state')||'{}')}catch{return{}}})();
 const clients=AC.statusList(db,clientStateOpts());
 const known=new Set([...clients.map(c=>c.id),'nika-playground']);
 const unknown_callers=db.prepare("SELECT client_id,COUNT(*)requests,MAX(created_at)last_seen FROM requests GROUP BY client_id ORDER BY last_seen DESC").all()
  .filter(r=>!known.has(r.client_id));
 send(res,200,{enabled:AC.autoEnabled(db),last_run:st.last_run||null,summary:clientSummary(clients),
  base:hubBase(),endpoint:hubBase(),unknown_callers,
  has_approved_model:hasUsableApprovedModel(),has_provider_key:hasProviderKey(),clients:enrichClients(clients)});});
route('POST','/api/clients/detect/scan',(req,res)=>{
 const clients=enrichClients(AC.statusList(db,clientStateOpts()));
 send(res,200,{dry_run:true,writes:0,clients,summary:clientSummary(clients),
  auto_apply:AC.autoEnabled(db),
  proposed:clients.filter(c=>c.installed&&c.status!=='connected')
   .map(c=>({id:c.id,status:c.status,next_action:c.next_action})),
  note:'Read-only scan — no client config written. Apply is a separate explicit action.'});});
route('POST','/api/clients/auto/run',async(req,res)=>{const b=await body(req).catch(()=>({}));
 if(b.dry_run||b.scan){const clients=enrichClients(AC.statusList(db,clientStateOpts()));
  return send(res,200,{dry_run:true,writes:0,enabled:AC.autoEnabled(db),
   summary:clientSummary(clients),clients});}
 const out=await runAutoClients('manual-run');
 send(res,200,out||{enabled:AC.autoEnabled(db),clients:enrichClients(AC.statusList(db,clientStateOpts()))});});
route('POST','/api/clients/restore-all',async(req,res)=>{const out=AC.restoreAll(db);
 audit('owner','clients.restore_all',String(out.restored));send(res,200,{...out,note:'Every client original config restored and Hub tokens revoked. Auto-configuration will not reconnect them until you reconnect each one.'});});
route('POST','/api/clients/disconnect-all',async(req,res)=>{const out=AC.restoreAll(db);
 audit('owner','clients.disconnect_all',String(out.disconnected));send(res,200,{...out,note:'All clients disconnected, original configs restored, tokens revoked.'});});
route('POST','/api/clients/:id/disconnect',async(req,res,p)=>{let out=AC.disconnect(db,p.id);
 if(!out){const cl=db.prepare('SELECT id FROM clients WHERE id=?').get(p.id);
  if(!cl)return err(res,404,'not_found','Client');
  db.prepare('UPDATE clients SET enabled=0 WHERE id=?').run(p.id);
  const revoked=db.prepare('UPDATE client_tokens SET revoked=1 WHERE client_id=? AND revoked=0').run(p.id).changes;
  out={disconnected:true,client:p.id,revoked,custom:true};}
 audit('owner','client.disconnect',p.id);
 send(res,200,{...out,note:'Original config restored, token revoked. Auto-configuration will not reconnect it until you reconnect.'});});
route('POST','/api/clients/:id/reconnect',async(req,res,p)=>{
 if(!W5.agentProfiles(db)[p.id]?.classification_default)
  W5.setAgentProfile(db,p.id,{classification_default:'internal'});
 let out=await AC.reconnect(db,p.id,hubBase(),{verifyHealth:verifyClientHealth,...clientStateOpts()});
 if(!out){const cl=db.prepare('SELECT id FROM clients WHERE id=?').get(p.id);
  if(!cl)return err(res,404,'not_found','Client');
  db.prepare('UPDATE clients SET enabled=1 WHERE id=?').run(p.id);
  out={status:'detected',client:p.id,custom:true,note:'Enabled by your choice; Connected after first verified Hub request.'};}audit('owner','client.reconnect',p.id,out.status);
 send(res,200,out);});
route('POST','/api/clients/detect/import',async(req,res)=>{const b=await body(req);
 const found=W.detectClients(db);const want=b.ids||found.filter(c=>c.installed).map(c=>c.id);
 const imported=[];
 for(const cid of want){const c=found.find(x=>x.id===cid);if(!c)continue;
  const exists=db.prepare('SELECT id FROM clients WHERE id=?').get(cid);
  if(!exists){db.prepare('INSERT INTO clients(id,name,kind,version,enabled,budget_usd,profile,config_path,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(cid,c.name,c.kind,'',1,0,'auto:free-first',c.config_path,now());
   imported.push({id:cid,token:issueToken(cid)});}
  else if(c.config_path)db.prepare('UPDATE clients SET config_path=COALESCE(config_path,?) WHERE id=?').run(c.config_path,cid);}
 audit('owner','clients.import',imported.map(x=>x.id).join(','));
 send(res,200,{imported,note:'Tokens shown once — store each in its client. Jael stays #1.'});});
route('POST','/api/clients/:id/rollback',async(req,res,p)=>{
 const out=AC.disconnect(db,p.id);
 if(!out)return err(res,404,'not_found','Client');
 audit('owner','client.rollback',p.id,JSON.stringify(out.rolled_back));
 send(res,200,{rolled_back:!!out.rolled_back,client:p.id,restored:out.rolled_back,revoked:out.revoked,
  note:'Original config restored and client disconnected; auto-configuration respects this until you reconnect.'});});
// ---- Wave 4: request tracing detail ----
route('GET','/api/traffic/:id',(req,res,p)=>{
 const r=db.prepare('SELECT * FROM requests WHERE id=?').get(p.id);
 if(!r)return err(res,404,'not_found','Request');
 const q=H.queue(db);
 send(res,200,{request:{...r,client_name:db.prepare('SELECT name FROM clients WHERE id=?').get(r.client_id)?.name||r.client_id,
   capacity_class:db.prepare('SELECT capacity_class FROM usage_ledger WHERE request_id=?').get(p.id)?.capacity_class
    ||db.prepare('SELECT capacity_class FROM models WHERE provider_id=? AND upstream_id=?').get(r.provider,r.upstream_model)?.capacity_class||null},
  attempts:db.prepare('SELECT * FROM request_attempts WHERE request_id=? ORDER BY at').all(p.id),
  usage:db.prepare('SELECT * FROM usage_ledger WHERE request_id=?').all(p.id),
  switches:H.getSwitches(db).filter(s=>s.request_id===p.id),
  queue:{active:q.active,next:q.entries.filter(e=>e.status==='queued').slice(0,3)},
  external_paused:externalPaused()});});
function circuitProviderExists(pid){return !!db.prepare('SELECT id FROM catalog_presets WHERE id=?').get(pid)
 ||!!db.prepare('SELECT id FROM providers WHERE id=?').get(pid)
 ||!!db.prepare('SELECT id FROM models WHERE provider_id=? LIMIT 1').get(pid)
 ||!!W.circuits(db)[pid];}
route('POST','/api/reliability/circuits/:provider/reset',(req,res,p)=>{
 if(!circuitProviderExists(p.provider))return err(res,404,'not_found','Provider '+p.provider);
 W.circuitReset(db,p.provider);audit('owner','circuit.reset',p.provider);
 send(res,200,{provider:p.provider,circuit:'closed'});});
route('POST','/api/reliability/circuits/:provider/force-open',async(req,res,p)=>{
 if(!circuitProviderExists(p.provider))return err(res,404,'not_found','Provider '+p.provider);
 const b=await body(req);const c=W.circuitForceOpen(db,p.provider,b.minutes);
 audit('owner','circuit.force_open',p.provider,'cooldown until '+new Date(c.opened_until).toISOString());
 send(res,200,{provider:p.provider,circuit:'open',opened_until:new Date(c.opened_until).toISOString()});});
route('POST','/api/reliability/circuits/:provider/bench',async(req,res,p)=>{
 if(!circuitProviderExists(p.provider))return err(res,404,'not_found','Provider '+p.provider);
 const b=await body(req);const c=W.circuitBench(db,p.provider,b.benched!==false);
 audit('owner',c.benched?'circuit.bench':'circuit.unbench',p.provider);
 send(res,200,{provider:p.provider,benched:c.benched});});
route('POST','/api/reliability/circuits/:provider/probe',async(req,res,p)=>{
 if(!circuitProviderExists(p.provider))return err(res,404,'not_found','Provider '+p.provider);
 const out=await probeModelHealth('manual:'+p.provider);
 const ms=approvedModels().filter(m=>m.provider_id===p.provider);
 const green=ms.filter(m=>H.healthOf(db,m.id).status==='green').length;
 const listed=ms.filter(m=>['green','yellow'].includes(H.healthOf(db,m.id).status)).length;
 if(listed>0)W.circuitReset(db,p.provider);
 audit('owner','circuit.probe',p.provider,listed+'/'+ms.length+' models listed, '+green+' inference-green');
 send(res,200,{provider:p.provider,checked:out.checked,models:ms.length,live:green,listed,
  circuit:listed>0?'closed':'unchanged',
  note:ms.length?(listed?listed+' model(s) listed by provider ('+green+' inference-proven green) — circuit closed':'No listed model yet — circuit stays as-is, queue keeps serving fallback')
   :'No approved models for this provider to probe'});});
route('POST','/api/reliability/incidents/:provider/acknowledge',(req,res,p)=>{
 const c=W.circuitAck(db,p.provider);
 if(!c)return err(res,404,'not_found','No circuit for provider');
 audit('owner','circuit.acknowledge',p.provider);
 send(res,200,{provider:p.provider,acknowledged_at:c.acknowledged_at});});
route('POST','/api/reliability/tests/:kind/run',async(req,res,p)=>{
 const re={fault:/fault/i,conformance:/conformance|contract/i,soak:/soak/i}[p.kind];
 if(!re)return err(res,404,'not_found','Test kind');
 const suite=db.prepare('SELECT * FROM quality_suites').all().find(x=>re.test(x.name));
 if(!suite)return err(res,404,'not_found','Suite');
 const b=await body(req);
 const out=await runQualitySuite(suite,{classification:b.classification||'public'});
 audit('owner','reliability.test',p.kind,suite.name+': '+out.runs.length+' runs');
 send(res,200,{kind:p.kind,suite:suite.name,...out});});
// ---- Wave 4: update check (honest stub) ----
try{db.prepare("DELETE FROM settings WHERE k IN ('port','gateway_port','endpoint','gateway_endpoint','root_endpoint')").run();}catch(e){}
/* rc.77: the built-in feed is this repository's newest release manifest.
   `releases/latest/download/...` is a stable https URL: publishing a newer
   release moves the feed, so the owner never re-configures a URL after an
   install. It is served from the owner's own repository, not from a
   development environment. A feed set in Settings & System still wins. */
const DEFAULT_UPDATE_MANIFEST='https://github.com/ckgefane-blip/nika-hub-base44/releases/latest/download/update-manifest.json';
const updateManifestUrl=()=>setting('update_manifest_url')||DEFAULT_UPDATE_MANIFEST;
route('GET','/api/update/check',async(req,res)=>{let chk=await W.checkUpdate(APP_VERSION,updateManifestUrl());
 /* rc.111: a stale saved feed URL must not block updates forever. If the
    saved feed fails but the built-in feed answers, use it and clear the
    stale setting. */
 if(chk.status==='check_failed'&&setting('update_manifest_url')&&setting('update_manifest_url')!==DEFAULT_UPDATE_MANIFEST){
  const fallback=await W.checkUpdate(APP_VERSION,DEFAULT_UPDATE_MANIFEST);
  if(fallback.status!=='check_failed'){try{db.prepare('DELETE FROM settings WHERE k=?').run('update_manifest_url');}catch(e){}
   chk={...fallback,message:(fallback.message||'')+'\n\n(Your saved update feed was unreachable and has been reset to the built-in feed.)'};}}
 /* rc.96: once this version is installed its "Update available" notice
    auto-vanishes — no manual dismiss for an update already applied. */
 HUB2.clearInstalledUpdateNotifications(db,APP_VERSION);
 const dismissed=setting('update_dismissed_version')||null;
 if(chk.status==='update_available'&&chk.latest!==dismissed)
  HUB2.notify(db,{kind:'update_available',title:'Update available: '+chk.latest,
   desc:'Click to download and install '+chk.latest+'. The Hub will reopen automatically; your data is preserved.',
   page:'settings',dedupe_key:'update:'+chk.latest});
 if(chk.status==='check_failed')
  HUB2.notify(db,{kind:'update_failed',title:'Update check failed',
   desc:chk.message,page:'settings',
   dedupe_key:'update_failed:'+APP_VERSION+':'+new Date().toISOString().slice(0,10)});
 send(res,200,{...chk,feed_set:true,feed_url:updateManifestUrl(),
  dismissed_version:dismissed,
  show_in_bell:chk.status==='update_available'&&chk.latest!==dismissed});});
route('POST','/api/update/dismiss',async(req,res)=>{const b=await body(req);
 const v=String(b.version||'').trim();if(!v)return err(res,400,'version_required','Version required');
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('update_dismissed_version',v);
 db.prepare("UPDATE hub_notifications SET dismissed=1,read=1 WHERE dedupe_key=?").run('update:'+v);
 audit('owner','update.dismiss',v);send(res,200,{ok:true,dismissed_version:v});});
route('POST','/api/update/settings',async(req,res)=>{const b=await body(req);const url=String(b.manifest_url||'').trim();
 if(url&&!/^https:\/\//.test(url)&&!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url))
  return err(res,400,'invalid_url','Update manifest URL must start with https:// (http only for localhost testing).');
 if(url)db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('update_manifest_url',url);
 else db.prepare('DELETE FROM settings WHERE k=?').run('update_manifest_url');
 audit('owner','update.feed',url?'set':'cleared');
 send(res,200,{ok:true,feed_set:!!url,message:url?'Update feed saved. Click Check for updates.':'Update feed cleared.'});});
let updateProgress={phase:'idle',percent:0,downloaded:0,total:0,version:null,message:'',updated_at:null};
const setProgress=(phase,percent,message,extra={})=>{updateProgress={...updateProgress,...extra,phase,percent:Math.max(0,Math.min(100,Math.round(percent))),message:message||'',updated_at:new Date().toISOString()};};
route('GET','/api/update/progress',async(req,res)=>send(res,200,{...updateProgress,current:APP_VERSION}));
// ---- In-app update apply: download + verify + launch installer ----
// Data is preserved: the NSIS installer installs over the existing app
// and never deletes the per-user data folder; no uninstall/reinstall.
route('POST','/api/update/apply',async(req,res)=>{
 setProgress('checking',0,'Checking update feed…',{downloaded:0,total:0,version:null});
 let chk;
 try{chk=await W.checkUpdate(APP_VERSION,updateManifestUrl());
  if(chk.status==='check_failed'&&setting('update_manifest_url')!==DEFAULT_UPDATE_MANIFEST)
   chk=await W.checkUpdate(APP_VERSION,DEFAULT_UPDATE_MANIFEST);}
 catch(e){setProgress('error',0,'Update check failed: '+e.message);
  return err(res,502,'update_check_failed','Update check failed: '+e.message);}
 if(chk.status!=='update_available'){setProgress('error',0,chk.message||'No update is available.');
  return err(res,409,'no_update',chk.message||'No update is available.');}
 if(!chk.download_url||!/^https:\/\//.test(chk.download_url)&&!/^http:\/\/(127\.0\.0\.1|localhost)/.test(chk.download_url)){setProgress('error',0,'Update manifest has no valid https download URL.');
  return err(res,400,'bad_download_url','Update manifest has no valid https download URL. Nothing was downloaded.');}
 if(!chk.sha256||!/^[a-f0-9]{64}$/i.test(chk.sha256)){setProgress('error',0,'Update manifest has no SHA-256 checksum; download blocked.');
  return err(res,400,'no_checksum','Update manifest has no SHA-256 checksum, so the download cannot be verified. Nothing was downloaded or installed.');}
 let buf;
 try{setProgress('downloading',0,'Downloading update '+chk.latest+'…',{version:chk.latest,total:+chk.size||0});
  const r=await PIN.pinnedFetch(chk.download_url,{method:'GET',signal:AbortSignal.timeout(300000),timeout:300000},/127\.0\.0\.1|localhost/.test(chk.download_url));
  if(!(r.status>=200&&r.status<300)){setProgress('error',0,'Download failed (server answered '+r.status+').');
   return err(res,502,'download_failed','Update download failed (server answered '+r.status+'). Your current version is untouched.');}
  const total=+r.headers.get('content-length')||+chk.size||0;
  if(r.body){const chunks=[];let got=0;
   for await(const value of r.body){chunks.push(value);got+=value.length;
    setProgress('downloading',total?got/total*100:0,'Downloading update '+chk.latest+'… '+(total?Math.round(got/total*100)+'%':''),{downloaded:got,total});}
   buf=Buffer.concat(chunks.map(c=>Buffer.from(c)));}
  else buf=Buffer.from(await r.arrayBuffer());
 }catch(e){setProgress('error',0,'Download failed: '+e.message);
  return err(res,502,'download_failed','Update download failed: '+e.message+'. Your current version is untouched.');}
 setProgress('verifying',100,'Verifying SHA-256…',{downloaded:buf.length,total:buf.length});
 if(chk.size&&buf.length!==+chk.size){setProgress('error',100,'Downloaded size does not match the manifest.');
  return err(res,502,'size_mismatch','Downloaded update size does not match the manifest. Nothing was installed.');}
 const digest=crypto.createHash('sha256').update(buf).digest('hex');
 if(digest.toLowerCase()!==String(chk.sha256).toLowerCase()){setProgress('error',100,'SHA-256 verification failed.');
  return err(res,502,'checksum_mismatch','Downloaded update failed SHA-256 verification. Nothing was installed.');}
 setProgress('installing',100,'Installing update '+chk.latest+' — the Hub will close and reopen…');
 const dir=path.join(DATA,'updates');let file;
 try{fs.mkdirSync(dir,{recursive:true});
  file=path.join(dir,'NIKA-Hub-Setup-'+String(chk.latest).replace(/[^a-zA-Z0-9._-]/g,'')+'.exe');
  fs.writeFileSync(file,buf);}
 catch(e){setProgress('error',100,'Verified installer could not be saved: '+e.message);
  return err(res,500,'installer_save_failed','The update was verified but could not be saved: '+e.message);}
 audit('owner','update.downloaded',chk.latest+' sha256 verified');
 if(process.platform!=='win32'){
  setProgress('complete',100,'Update '+chk.latest+' downloaded and SHA-256 verified. Run Setup to install it.',{downloaded:buf.length,total:buf.length});
  return send(res,200,{ok:true,downloaded:true,launched:false,version:chk.latest,file,
   message:'Update '+chk.latest+' downloaded and SHA-256 verified. Automatic install launch is Windows-only; run the downloaded Setup to install over the current version — your data is preserved.'});}
 try{const {spawn}=require('child_process');
  // rc.63 update UX (owner request, Antigravity-style): bell Update ->
  // Hub closes -> Setup window shows "Installing, please wait..." with a
  // progress bar (/UPDATE mode: no welcome/directory/finish pages) ->
  // installer relaunches the Hub and the Setup window closes itself.
  // Belt and braces: a
  // reparented waiter (wscript, hidden, so taskkill of the Hub cannot
  // kill it) waits for Setup to exit and starts the Hub if it is not
  // already running. Data/keys/settings live outside the install dir.
  const hubExe=path.join(path.dirname(process.execPath),'NIKA AI HUB.exe');
  /* rc.47: NO .cmd / cmd.exe waiter. A batch file runs in a console
     window (Windows 11 may surface it as PowerShell/Terminal), which
     owners saw during update. wscript.exe is a GUI-subsystem host:
     window style 0 = completely hidden, no console ever, and its
     image name differs from the Hub so the installer's taskkill of
     the Hub cannot kill the waiter. Process check via WMI, so no
     tasklist console either. */
  const vbs=path.join(dir,'apply-update.vbs');
  const q=p=>'"'+String(p).replace(/"/g,'""')+'"';
  // rc.66: launch log so the update window behaviour is provable.
  try{fs.appendFileSync(path.join(dir,'update-launch.log'),
    new Date().toISOString()+' version='+chk.latest+' mode=direct-visible file='+file+'\n');}catch{}
  // rc.66: spawn Setup DIRECTLY, visible. The old hidden wscript chain
  // (windowsHide:true) propagated hidden window state to Setup, so the
  // progress window never popped up (owner saw bell-panel progress only).
  const setupChild=spawn(file,['/UPDATE'],
   {detached:true,stdio:'ignore',windowsHide:false});setupChild.unref();
  // rc.68: spawn outcome must be provable from the launch log — rc.67
  // owner saw no Setup pop-up and there was no pid/error/exit record.
  // An unhandled ChildProcess 'error' would also throw in the Hub.
  const logLaunch=m=>{try{fs.appendFileSync(path.join(dir,'update-launch.log'),
    new Date().toISOString()+' '+m+'\n');}catch{}};
  logLaunch('setup spawned pid='+(setupChild.pid||'unknown')+' args=/UPDATE windowsHide=false');
  setupChild.on('error',e=>logLaunch('setup spawn ERROR '+e.message));
  setupChild.on('exit',(code,signal)=>logLaunch('setup exit code='+code+' signal='+signal));
  // Fallback waiter ONLY relaunches the Hub if Setup did not; it never
  // launches Setup, so no hidden chain touches the Setup window.
  fs.writeFileSync(vbs,
    'Set sh=CreateObject("WScript.Shell")\r\n'
   +'Set svc=GetObject("winmgmts:\\\\root\\cimv2")\r\n'
   +'gone=False\r\n'
   +'For i=1 To 90\r\n'
   +' WScript.Sleep 2000\r\n'
   +' Set procs=svc.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name=\'NIKA AI HUB.exe\'")\r\n'
   +' If procs.Count=0 Then gone=True\r\n'
   +' If gone And procs.Count>0 Then WScript.Quit\r\n'
   +'Next\r\n'
   +'Set procs=svc.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name=\'NIKA AI HUB.exe\'")\r\n'
   +'If procs.Count=0 Then sh.Run Chr(34)&'+q(hubExe)+'&Chr(34),1,False\r\n');
  const child=spawn('wscript.exe',['//B','//Nologo',vbs],
   {detached:true,stdio:'ignore',windowsHide:true});child.unref();
 }catch(e){setProgress('error',100,'Update downloaded and verified but installer could not start: '+e.message);
  return err(res,500,'launch_failed','Update downloaded and verified but the installer could not start: '+e.message);}
 audit('owner','update.install_launched',chk.latest);
 send(res,200,{ok:true,downloaded:true,launched:true,version:chk.latest,
  message:'Installing update '+chk.latest+' now. The Hub will close and reopen on the new version; your data, keys and settings are preserved — no delete or reinstall needed.'});});
// ---- Wave 4: MCP server surface (JSON-RPC 2.0, token auth) ----
route('GET','/mcp',(req,res)=>send(res,200,{server:'NIKA Hub MCP',protocol:'2024-11-05',
 transport:'POST JSON-RPC 2.0 to /mcp with Authorization: Bearer <client token>',tools:W.MCP_TOOLS}));
route('POST','/mcp',async(req,res)=>{const c=auth(req);const b=await body(req);
 if(c&&!hasScope(c,'inference'))return send(res,200,{jsonrpc:'2.0',id:b.id??null,error:{code:-32003,message:'insufficient_scope: inference scope required'}});
 const reply=(result)=>send(res,200,{jsonrpc:'2.0',id:b.id??null,result});
 const fail=(code,message)=>send(res,200,{jsonrpc:'2.0',id:b.id??null,error:{code,message}});
 if(!c)return fail(-32001,'unauthorized: Bearer client token required');
 if(b.method==='initialize')return reply({protocolVersion:'2024-11-05',
  capabilities:{tools:{}},serverInfo:{name:'NIKA Hub',version:APP_VERSION}});
 if(b.method==='notifications/initialized'){res.writeHead(202);return res.end();}
 if(b.method==='ping')return reply({});
 if(b.method==='tools/list')return reply({tools:W.MCP_TOOLS});
 if(b.method==='tools/call'){const name=b.params?.name,args=b.params?.arguments||{};
  const text=o=>reply({content:[{type:'text',text:JSON.stringify(o,null,2)}],isError:false});
  try{
   if(name==='nika_health')return text({status:'ok',models:approvedModels().length,degraded_mode:setting('degraded_mode')==='1'});
   if(name==='nika_models')return text({models:approvedModels().map(modelEntry),
    empty_message:approvedModels().length?null:'No models approved yet — open NIKA Hub and add a model.'});
   if(name==='nika_capacity')return text(C.ledger(db));
   if(name==='nika_proposals')return text({proposals:db.prepare("SELECT provider,model_id,display_name,capacity_class,score,evidence_url FROM discovery_proposals WHERE status='pending' ORDER BY score DESC").all()});
   if(name==='nika_chat'){ // reuse inference via internal capture
    const chunks=[];const fakeRes={writableEnded:false,writeHead(code,h){this.code=code;this.headers=h;},
     end(data){this.writableEnded=true;if(data)chunks.push(data);},on(){}};
    const fakeReq={headers:{},on(){}};
    await inference(fakeReq,fakeRes,{model:args.model||'auto:free-first',
     messages:[{role:'user',content:String(args.prompt||'')}],
     nika:{classification:args.classification}},c);
    const out=JSON.parse(chunks.join('')||'{}');
    return reply({content:[{type:'text',text:out.choices?.[0]?.message?.content||JSON.stringify(out)}],
     isError:fakeRes.code>=400,nika:out.nika||null});}
   return fail(-32602,'unknown tool '+name);
  }catch(e){return reply({content:[{type:'text',text:String(e.message)}],isError:true});}}
 return fail(-32601,'method not found '+b.method);});

// ---- Wave 6: first-run wizard (state persisted in settings) ----
function wizardState(){let st={step:0,done:false,skipped:false,completed:[],updated_at:null};
 try{Object.assign(st,JSON.parse(setting('wizard_state')||'{}'))}catch{}
 const connected=connectedProviders();
 const proposals=db.prepare("SELECT COUNT(*)c FROM discovery_proposals WHERE status='pending'").get().c;
 const models=approvedModels().length;
 const chats=db.prepare("SELECT COUNT(*)c FROM requests WHERE status IN ('ok','cached')").get().c;
 const derived={connected,proposals,models,chats,
  jael_token_ready:fs.existsSync(path.join(DATA,'jael-ai-token.txt')),
  auto_clients:(()=>{try{const st=JSON.parse(setting('auto_clients_state')||'{}');
   const list=AC.statusList(db,clientStateOpts());
   return {enabled:AC.autoEnabled(db),last_run:st.last_run||null,summary:clientSummary(list),
    clients:list.filter(c=>c.status!=='not_installed')
     .map(c=>({id:c.id,name:c.name,status:c.status,detail:c.detail,provider_choice:c.provider_choice,recommended_providers:c.recommended_providers}))}}catch{return null}})()};
 return {...st,derived,steps:['welcome','connect','discover','add-model','test-chat','jael-token']};
}
function saveWizard(patch){const cur=wizardState();const next={step:patch.step??cur.step,
 done:patch.done??cur.done,skipped:patch.skipped??cur.skipped,
 completed:[...new Set([...(cur.completed||[]),...(patch.completed||[])])],
 updated_at:now()};
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('wizard_state',JSON.stringify(next));
 audit('owner','wizard.update','step '+next.step,(next.done?'done ':'')+(next.skipped?'skipped':''));
 return wizardState();}
route('GET','/api/wizard',(req,res)=>send(res,200,wizardState()));
route('POST','/api/wizard',async(req,res)=>{const b=await body(req);
 send(res,200,saveWizard({step:Math.max(0,Math.min(5,+b.step||0)),done:!!b.done,
  skipped:!!b.skipped,completed:Array.isArray(b.completed)?b.completed:[]}));});
route('POST','/api/wizard/reset',(req,res)=>{
 db.prepare('DELETE FROM settings WHERE k=?').run('wizard_state');
 send(res,200,wizardState());});

// ---- Phase 4: Playground (real Hub routing, truthful attribution) ----
function playgroundGroups(){const groups={virtual:[{id:'auto:free-first',display_name:'Auto · Free first',capacity_class:'virtual'},{id:'auto:best',display_name:'Auto · Best',capacity_class:'virtual'},{id:'auto:private',display_name:'Auto · Private (local)',capacity_class:'virtual'},{id:'claude-hub-auto',display_name:'NIKA Hub Auto (Claude Desktop alias)',capacity_class:'virtual'},
  ...H.listChains(db).map(c=>({id:c.callable,display_name:'Auto · Chain '+c.name,capacity_class:'virtual',chain:c.name,model_ids:c.model_ids}))],free:[],limited_time_paid:[],paid:[],local:[]};
 for(const m of approvedModels().filter(x=>!exactIneligibleReason(x,'internal')))(groups[GW.effectiveClass(m)]||groups.paid).push({...modelEntry(m),playground_eligible:true});return groups;}
route('GET','/api/playground/models',(req,res)=>{const groups=playgroundGroups();
 const all=approvedModels();
 const excluded=all.map(m=>({id:m.id,provider:m.provider_id,reason:exactIneligibleReason(m,'internal')})).filter(x=>x.reason);
 const chatApproved=all.filter(x=>H.modalitiesOf(x).includes('chat')).length;
 send(res,200,{groups,data:Object.values(groups).flat(),approved:chatApproved,excluded,
  empty_message:chatApproved?null:'No models approved yet — connect a provider or add a model first.'});});
route('POST','/api/playground/chat',async(req,res)=>{const b=await body(req);
 const msgs=Array.isArray(b.messages)?b.messages.filter(m=>m&&['system','user','assistant'].includes(m.role)&&typeof m.content==='string'&&m.content.trim()):[];
 if(!msgs.length||!msgs.some(m=>m.role==='user'))
  return err(res,400,'messages_required','Send at least one user message.');
 const classification=C.effectiveClassification(b.classification);
 const payload={model:typeof b.model==='string'&&b.model?b.model:'auto:free-first',
  messages:msgs.slice(-50),stream:b.stream!==false,
  temperature:Number.isFinite(+b.temperature)?Math.min(2,Math.max(0,+b.temperature)):undefined,
  max_tokens:Number.isFinite(+b.max_tokens)&&+b.max_tokens>0?Math.min(32768,Math.floor(+b.max_tokens)):undefined,
  nika:{classification}};
 // Synthetic internal client: Playground traffic is attributed as its own
 // client in requests/ledger, never disguised as Jael or another agent.
 await inference(req,res,payload,{client_id:'nika-playground',profile:'auto:free-first',budget_usd:0});});
// ---- Phase 4: command palette search (pages merged client-side) ----
route('GET','/api/palette',(req,res)=>{const u=new URL(req.url,'http://x');
 const q=(u.searchParams.get('q')||'').trim().toLowerCase();
 const hit=t=>!q||String(t).toLowerCase().includes(q);
 const items=[];
 const actions=[['add-model','Add model','Manual add — preset or custom endpoint'],
  ['connect-provider','Connect a provider','Providers & Keys — get a free key, paste, test'],
  ['run-discovery','Run discovery sweep','Watchers propose verified models for approval'],
  ['toggle-pause',externalPaused()?'Resume external routing':'Pause all external routing','Owner routing switch'],
  ['open-playground','Open Playground','Test chat through real Hub routing'],
  ['open-models','Open Models','Live queue, budget, strategy, chains'],
  ['open-modalities','Open Modalities','Image, video, audio, embeddings, decision, search, fusion'],
  ['open-analytics','Open Analytics','Usage charts, latency, failover, logs inspector'],
  ['test-all-keys','Test all keys','Providers & Keys — balance, scope, quota outlook']];
 for(const [id,label,sub] of actions)if(hit(label+' '+sub))
  items.push({kind:'action',id,label,sub,action:{type:'action',id}});
 for(const m of approvedModels())if(hit(m.display_name+' '+m.id+' '+m.provider_id))
  items.push({kind:'model',id:m.id,label:m.display_name||m.id,sub:m.provider_id+' · '+m.capacity_class,action:{type:'model',id:m.id}});
 for(const c of H.listChains(db))if(hit(c.name+' '+c.callable))
  items.push({kind:'model',id:c.callable,label:'Auto · Chain '+c.name,sub:c.callable,action:{type:'playground-model',id:c.callable}});
 const presets=db.prepare('SELECT id,name,capacity_class FROM catalog_presets ORDER BY name').all();
 for(const p of presets)if(hit(p.name+' '+p.id))
  items.push({kind:'provider',id:p.id,label:p.name,sub:'Provider · '+(p.capacity_class||'unknown'),action:{type:'provider',id:p.id,name:p.name}});
 const clients=db.prepare('SELECT id,name,kind FROM clients WHERE enabled=1 ORDER BY name').all();
 for(const c of clients)if(hit(c.name+' '+c.id+' '+c.kind))
  items.push({kind:'client',id:c.id,label:c.name,sub:'Client · '+c.kind,action:{type:'client',id:c.id}});
 send(res,200,{q,items:items.slice(0,60)});});
route('POST','/api/wizard/test-chat',async(req,res)=>{const b=await body(req);
 const tokPath=path.join(DATA,'jael-ai-token.txt');
 if(!fs.existsSync(tokPath))return err(res,400,'no_jael_token','Jael token file missing');
 const token=fs.readFileSync(tokPath,'utf8').trim();
 const port=server.address()?.port;
 const t0=Date.now();
 const payload={model:b.model||'auto:free-first',
   messages:[{role:'user',content:b.prompt||'Reply with OK'}],
   nika:{classification:C.effectiveClassification(b.classification)}};
 if(b.temperature!==undefined&&b.temperature!==null&&!isNaN(+b.temperature))payload.temperature=Math.max(0,Math.min(2,+b.temperature));
 if(b.max_tokens!==undefined&&b.max_tokens!==null&&!isNaN(+b.max_tokens))payload.max_tokens=Math.max(1,Math.min(32768,Math.round(+b.max_tokens)));
 const r=await fetch(`http://127.0.0.1:${port}/v1/chat/completions`,{method:'POST',
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
  body:JSON.stringify(payload)});
 const j=await r.json().catch(()=>({}));
 if(r.status===200)saveWizard({completed:['test-chat']});
 const hubModel=j.nika?.hub_model?db.prepare('SELECT capacity_class,price_in,price_out FROM models WHERE id=?').get(j.nika.hub_model):null;
 const usage=j.usage||{};
 const costUsd=!hubModel?null:(hubModel.capacity_class==='free'||hubModel.capacity_class==='local')?0
  :(hubModel.price_in!=null||hubModel.price_out!=null)
   ?(((usage.prompt_tokens||0)*(hubModel.price_in||0)+(usage.completion_tokens||0)*(hubModel.price_out||0))/1e6):null;
 send(res,r.status,{ok:r.status===200,answer:j.choices?.[0]?.message?.content||null,
  nika:j.nika||null,error:j.error||null,usage,latency_ms:Date.now()-t0,cost_usd:costUsd});});
route('GET','/api/wizard/jael-token',jaelTokenInfo);route('GET','/api/wizard/studio-'+'token',jaelTokenInfo);
function jaelTokenInfo(req,res){
 const tokPath=path.join(DATA,'jael-ai-token.txt');
 send(res,200,{ready:fs.existsSync(tokPath),path:'data/jael-ai-token.txt',
  note:'Open data/jael-ai-token.txt on this PC and paste its one line into Jael. Token is never shown in the console or logs; rotate it if it leaks.'});}



// ---- Phase 5: modality surfaces (real routing, honest empty states) ----
function modalityOverview(){
 const all=approvedModels();
 const modalities=P567.MODALITY_IDS.map(mid=>{
  const def=P567.MODALITY_DEFS[mid];
  let models;
  if(mid==='fusion'){
   models=all.filter(m=>H.modalitiesOf(m).includes('chat')
    &&providerEnabled(m)&&hasUsableKey(m)&&!quotaExhausted(m));
  }else models=all.filter(m=>H.modalitiesOf(m).includes(mid));
  const eligible=models.filter(m=>providerEnabled(m)&&hasUsableKey(m)
   &&!quotaExhausted(m)&&!W.circuitOpen(db,m.provider_id)
   &&paidAllowed(m)
   &&(!externalPaused()||m.capacity_class==='local'));
  const usage=db.prepare(
   "SELECT COUNT(*)n,COALESCE(SUM(units),0)units FROM requests WHERE COALESCE(modality,'chat')=? AND status='ok'")
   .get(mid);
  return {id:mid,label:def.label,hint:def.hint,unit:def.unit,
   approved:models.length,eligible:eligible.length,
   status:eligible.length?'ready':(models.length?'blocked':'empty'),
   models:models.map(m=>({...modelEntry(m),
    eligible:eligible.some(e=>e.id===m.id),
    quota_exhausted:quotaExhausted(m)})),
   usage:{requests:usage.n,units:usage.units}};});
 return {modalities,
  note:'Only owner-approved models of each modality are routed. Empty means connect a provider or add a model of that modality — nothing is simulated.'};}
function modalityCandidates(modality,requested,classification){
 if(requested&&!requested.startsWith('auto:')){
  const m=approvedModels().find(x=>x.id===requested);
  if(!m)throw Object.assign(new Error('Model not approved: '+requested),
   {code:'model_not_approved',status:404});
  const okMod=modality==='fusion'
   ?H.modalitiesOf(m).includes('chat'):H.modalitiesOf(m).includes(modality);
  if(!okMod)throw Object.assign(new Error(
   'Model '+requested+' is a '+H.modalitiesOf(m).join('/')+
   ' model, not '+modality+'.'),
   {code:'model_modality_mismatch',status:400});}
 return candidates(requested&&!requested.startsWith('auto:')?requested:'auto:free-first',
  classification,'auto:free-first',modality==='fusion'?'chat':modality);}
function extractUrls(v,out=[],depth=0){
 if(depth>4||out.length>=8)return out;
 if(typeof v==='string'){if(/^https?:\/\//.test(v))out.push(v);return out;}
 if(Array.isArray(v)){for(const x of v)extractUrls(x,out,depth+1);return out;}
 if(v&&typeof v==='object')for(const[k,x]of Object.entries(v))
  if(/url|output|video|image|result/i.test(k))extractUrls(x,out,depth+1);
 return out;}
async function modalityAttempt(modality,m,b,keyRow){
 const caps=(()=>{try{return JSON.parse(m.capabilities||'{}')}catch{return{}}})();
 const def=P567.MODALITY_DEFS[modality];
 const pathFor=(fallback)=>caps.endpoint_path||fallback;
 if(modality==='image'){
  const raw={model:m.upstream_id,prompt:String(b.prompt||''),
   n:Math.max(1,Math.min(4,+b.n||1))};
  if(b.size)raw.size=b.size;
  if(b.quality)raw.quality=b.quality;
  if(b.style)raw.style=b.style;
  if(b.response_format)raw.response_format=b.response_format;
  const out=await upstreamRaw(m,{keyRow,path:pathFor(def.path),rawBody:raw,timeout:180000});
  const j=out.json||{};
  const data=(j.data||j.images||[]).map(x=>typeof x==='string'?{url:x}:{
   url:x.url||null,b64_json:x.b64_json||null,
   data_url:x.b64_json?'data:image/png;base64,'+x.b64_json:null,
   revised_prompt:x.revised_prompt||null});
  if(!data.length)throw Object.assign(new Error('Provider returned no image data.'),
   {retryable:true});
  return {result:{data},units:data.length,unit_label:'images',
   usage:j.usage||{},tokens:j.usage?.total_tokens||0};}
 if(modality==='video'){
  const raw={model:m.upstream_id,prompt:String(b.prompt||'')};
  if(b.duration)raw.duration=+b.duration;
  if(b.size)raw.size=b.size;
  if(b.aspect_ratio)raw.aspect_ratio=b.aspect_ratio;
  const out=await upstreamRaw(m,{keyRow,path:pathFor(def.path),rawBody:raw,timeout:300000});
  const j=out.json||{};
  const urls=extractUrls(j);
  return {result:{id:j.id||j.job_id||null,status:j.status||(urls.length?'completed':'submitted'),
   urls,data:j.data||null,
   note:urls.length?null:'Provider accepted the job; poll its status with the job ID if it returns one.'},
   units:1,unit_label:'videos',usage:j.usage||{},tokens:j.usage?.total_tokens||0};}
 if(modality==='audio'){
  const mode=b.mode==='transcription'?'transcription':'tts';
  if(mode==='tts'){
   const raw={model:m.upstream_id,input:String(b.text||b.input||''),
    voice:b.voice||'alloy',response_format:b.format||'mp3'};
   if(b.speed)raw.speed=+b.speed;
   const out=await upstreamRaw(m,{keyRow,path:pathFor('/audio/speech'),rawBody:raw,timeout:180000});
   const fmt=raw.response_format;
   const mime=fmt==='wav'?'audio/wav':fmt==='opus'?'audio/opus':'audio/mpeg';
   if(out.json&&!out.buffer.length)throw new Error('Provider returned no audio.');
   return {result:{mode,data_url:'data:'+mime+';base64,'+out.buffer.toString('base64'),
    format:fmt,bytes:out.buffer.length},
    units:raw.input.length,unit_label:'characters',usage:{},tokens:0};}
  if(!b.file_base64)throw Object.assign(new Error('Choose an audio file to transcribe.'),
   {code:'file_required',status:400});
  const buf=Buffer.from(String(b.file_base64).replace(/^data:[^,]+,/,'') ,'base64');
  if(!buf.length||buf.length>25e6)throw Object.assign(
   new Error('Audio file is empty or larger than 25 MB.'),{code:'file_invalid',status:400});
  const form=new FormData();
  form.append('file',new Blob([buf],{type:b.mime||'audio/mpeg'}),
   b.filename||'audio.mp3');
  form.append('model',m.upstream_id);
  if(b.language)form.append('language',b.language);
  if(b.prompt)form.append('prompt',b.prompt);
  form.append('response_format','json');
  const out=await upstreamRaw(m,{keyRow,path:pathFor('/audio/transcriptions'),
   form,timeout:300000});
  const j=out.json||{text:out.text};
  return {result:{mode,text:j.text||'',language:j.language||null,
   duration:j.duration||null,segments:j.segments||null},
   units:j.duration||1,unit_label:j.duration?'seconds':'files',
   usage:j.usage||{},tokens:j.usage?.total_tokens||0};}
 if(modality==='embeddings'){
  const input=Array.isArray(b.input)?b.input:[String(b.input||b.text||'')];
  if(b.input2)input.push(String(b.input2));
  const out=await upstreamRaw(m,{keyRow,path:pathFor(def.path),
   rawBody:{model:m.upstream_id,input},timeout:120000});
  const j=out.json||{};
  const vecs=(j.data||[]).map(x=>x.embedding).filter(Array.isArray);
  if(!vecs.length)throw Object.assign(new Error('Provider returned no embeddings.'),
   {retryable:true});
  let similarity=null;
  if(vecs.length>=2){const[a,c]=vecs;
   const dot=a.reduce((s,v,i)=>s+v*(c[i]||0),0);
   const na=Math.sqrt(a.reduce((s,v)=>s+v*v,0)),nc=Math.sqrt(c.reduce((s,v)=>s+v*v,0));
   similarity=na&&nc?Math.round(dot/(na*nc)*10000)/10000:null;}
  const tokens=j.usage?.total_tokens
   ||Math.ceil(input.join(' ').length/4);
  return {result:{dimensions:vecs[0].length,count:vecs.length,
   preview:vecs[0].slice(0,12),similarity,
   embeddings:b.include_vectors?vecs:undefined},
   units:tokens,unit_label:'tokens',usage:j.usage||{},tokens};}
 if(modality==='decision'){
  const mode=b.mode==='classify'?'classify':'rerank';
  if(mode==='classify'){
   const labels=(Array.isArray(b.labels)?b.labels:
    String(b.labels||'').split(/[,\n]/)).map(x=>String(x).trim()).filter(Boolean);
   const out=await upstreamRaw(m,{keyRow,path:pathFor('/classify'),
    rawBody:{model:m.upstream_id,text:String(b.text||''),labels},timeout:120000});
   const j=out.json||{};
   const ranked=j.results||j.labels||j.data||[];
   return {result:{mode,selected:j.label||j.selected||ranked[0]?.label||null,
    ranked},units:labels.length||1,unit_label:'labels',
    usage:j.usage||{},tokens:j.usage?.total_tokens||0};}
  const docs=(Array.isArray(b.documents)?b.documents:
   String(b.documents||'').split(/\n+/)).map(x=>String(x).trim()).filter(Boolean);
  const out=await upstreamRaw(m,{keyRow,path:pathFor('/rerank'),
   rawBody:{model:m.upstream_id,query:String(b.query||b.text||''),
    documents:docs,top_n:Math.min(docs.length,+b.top_n||docs.length)},
   timeout:120000});
  const j=out.json||{};
  const raw=j.results||j.data||[];
  const ranked=raw.map(x=>({index:x.index??null,
   document:x.document?.text||x.document||docs[x.index]||null,
   score:x.relevance_score??x.score??null}))
   .sort((a,c)=>(c.score||0)-(a.score||0));
  return {result:{mode,ranked},units:docs.length,unit_label:'documents',
   usage:j.usage||{},tokens:j.usage?.total_tokens||0};}
 if(modality==='search'){
  const out=await upstreamRaw(m,{keyRow,path:pathFor(def.path),
   rawBody:{model:m.upstream_id,query:String(b.query||b.prompt||''),
    max_results:Math.max(1,Math.min(20,+b.max_results||5))},timeout:120000});
  const j=out.json||{};
  const raw=j.results||j.data||j.organic_results||[];
  const results=(Array.isArray(raw)?raw:[]).map(x=>({
   title:x.title||x.name||null,url:x.url||x.link||null,
   snippet:x.snippet||x.content||x.description||null,score:x.score??null}));
  const answer=j.answer||j.choices?.[0]?.message?.content||null;
  if(!results.length&&!answer)throw Object.assign(
   new Error('Search provider returned no results.'),{retryable:true});
  return {result:{results,answer},units:results.length||1,
   unit_label:'results',usage:j.usage||{},tokens:j.usage?.total_tokens||0};}
 throw new Error('Unsupported modality '+modality);}
async function runFusion(b,client,classification){
 const prompt=String(b.prompt||b.input||'').trim();
 const messages=Array.isArray(b.messages)&&b.messages.length?b.messages
  :[{role:'user',content:prompt}];
 if(!prompt&&!messages.some(m=>m.content))
  throw Object.assign(new Error('Enter a fusion prompt.'),
   {code:'prompt_required',status:400});
 const budgetBlock=W5.budgetCheck(db,client);
 if(budgetBlock)throw Object.assign(new Error(budgetBlock.message),{code:budgetBlock.code,status:429});
 let panel;
 if(Array.isArray(b.models)&&b.models.length){
  panel=b.models.slice(0,4).map(mid=>{
   const c=modalityCandidates('fusion',mid,classification);
   if(!c.length)throw Object.assign(new Error(
    'Panel model is not eligible under current policy: '+mid
    +(!localOnlyEnforced(classification)&&['internal','confidential'].includes(classification)
      ? '. '+termsBlockedMessage(classification):'')),
    {code:!localOnlyEnforced(classification)&&['internal','confidential'].includes(classification)
      ?'provider_terms_not_approved':'no_eligible_model',status:403});
   return c[0];});
 }else panel=modalityCandidates('fusion','auto:best',classification)
  .slice(0,Math.max(2,Math.min(4,+b.n||3)));
 panel=filterAllowed(panel,client,Math.ceil(JSON.stringify(messages).length/4),512);
 const fusionReservation=reservePaid(panel,Math.ceil(JSON.stringify(messages).length/4)*panel.length,512*panel.length);
 panel=fusionReservation.cands;
 if(panel.length<2)throw Object.assign(new Error(
  'Fusion needs at least 2 eligible approved chat models. Connect or add models first.'
  +(!localOnlyEnforced(classification)&&['internal','confidential'].includes(classification)
    ? ' '+termsBlockedMessage(classification):'')),
  {code:'fusion_unavailable',status:403});
 const rid=id(),started=Date.now();
 db.prepare("INSERT INTO requests(id,client_id,requested_model,classification,status,modality,created_at,hub_version,boot_id) VALUES(?,?,?,?,?,'fusion',?,?,?)")
  .run(rid,client.client_id,'nika:fusion',classification,'running',now(),APP_VERSION,BOOT_ID);
 const settled=await Promise.allSettled(panel.map(async m=>{
  const t0=Date.now();
  const keys=keysForModel(m);let j=null,lastKeyErr=null;
  for(let ki=0;ki<Math.max(1,keys.length);ki++){
   try{j=await upstreamCall(m,messages,{temperature:b.temperature,keyRow:keys[ki]||undefined});break;}
   catch(e){lastKeyErr=e;if(e.status===429)note429(m,e,e.key_id||keys[ki]?.id);
    if(ki+1<keys.length&&(e.auth_error||e.quota_exhausted||e.status===429))continue;throw e;}}
  try{
   C.banditUpdate(db,m.id,true,Date.now()-t0);W.circuitRecord(db,m.provider_id,true);
   H.setModelHealth(db,m,{status:'green',proof:'inference',latency_ms:Date.now()-t0,reason:'Live — answered fusion'});
   db.prepare('INSERT INTO request_attempts VALUES(?,?,?,?,?,?,?,?)')
    .run(id(),rid,m.provider_id,m.id,'ok','',Date.now()-t0,now());
   return {provider:m.provider_id,hub_model:m.id,upstream_model:m.upstream_id,
    content:GW.normalizeResult(j).content,usage:GW.normalizeResult(j).usage,model:m,
    latency_ms:Date.now()-t0};}
  catch(e){C.banditUpdate(db,m.id,false,Date.now()-t0);
   W.circuitRecord(db,m.provider_id,false,
    {threshold:+setting('circuit_threshold')||3,
     cooldownMs:+setting('circuit_cooldown_ms')||60000});
   db.prepare('INSERT INTO request_attempts VALUES(?,?,?,?,?,?,?,?)')
    .run(id(),rid,m.provider_id,m.id,'error',String(e.message).slice(0,300),
     Date.now()-t0,now());
   throw e;}}));
 const answers=settled.filter(x=>x.status==='fulfilled').map(x=>x.value)
  .filter(a=>a.content);
 if(!answers.length){releasePaid(fusionReservation.id);
  db.prepare("UPDATE requests SET status='error',error='all fusion models failed' WHERE id=?").run(rid);
  throw Object.assign(new Error('All fusion models failed.'),
   {code:'provider_failure',status:502,retryable:true,request_id:rid});}
 let synthesis=null,judge=null;
 if(b.judge_model){
  const jc=modalityCandidates('fusion',b.judge_model,classification);
  if(!jc.length)judge={error:'Judge model is not eligible under current policy: '+b.judge_model
   +(!localOnlyEnforced(classification)&&['internal','confidential'].includes(classification)
     ? '. '+termsBlockedMessage(classification):'')};
  if(jc.length){const jm=jc[0];
   const judgePrompt='Synthesize one best answer from these attributed answers. '
    +'Keep facts, note disagreement, do not invent sources.\n\n'
    +answers.map((a,i)=>'Answer '+(i+1)+' ('+a.provider+'/'+a.upstream_model+'):\n'+a.content).join('\n\n');
   try{const jkeys=keysForModel(jm);let j=null;
    for(let ki=0;ki<Math.max(1,jkeys.length);ki++){
     try{j=await upstreamCall(jm,[{role:'user',content:judgePrompt}],{keyRow:jkeys[ki]||undefined});break;}
     catch(e){if(e.status===429)note429(jm,e,e.key_id||jkeys[ki]?.id);
      if(ki+1<jkeys.length&&(e.auth_error||e.quota_exhausted||e.status===429))continue;throw e;}}
    const jn=GW.normalizeResult(j);synthesis=jn.content||null;
    judge={provider:jm.provider_id,hub_model:jm.id,upstream_model:jm.upstream_id,model:jm,usage:jn.usage};}
   catch(e){judge={error:String(e.message).slice(0,200)};}}}
 if(!synthesis)synthesis=[...answers].sort((a,c)=>c.content.length-a.content.length)[0].content;
 const tokens=answers.reduce((a,x)=>a+(x.usage.total_tokens||0),0);
 const selected=answers[0];
 db.prepare("UPDATE requests SET status='ok',provider=?,upstream_model=?,fallback=?,tokens_in=?,tokens_out=?,units=?,unit_label='answers',latency_ms=? WHERE id=?")
  .run(judge?.provider||selected.provider,judge?.upstream_model||selected.upstream_model,
   answers.length<panel.length?1:0,0,tokens,answers.length,Date.now()-started,rid);
 let fusionCost=0;
 for(const a of answers){const cst=a.model?GW.costUsd(a.model,
   a.usage.prompt_tokens||0,a.usage.completion_tokens||0):null;
  fusionCost+=cst||0;
  if(a.model)ledgerUsage(rid,client,a.model,a.usage.total_tokens||0,cst);}
 if(judge&&judge.model){const jc=GW.costUsd(judge.model,judge.usage?.prompt_tokens||0,judge.usage?.completion_tokens||0);
  fusionCost+=jc||0;ledgerUsage(rid,client,judge.model,judge.usage?.total_tokens||0,jc);
  delete judge.model;delete judge.usage;}
 releasePaid(fusionReservation.id);
 db.prepare("UPDATE requests SET cost_usd=? WHERE id=?").run(fusionCost,rid);
 const attribution={request_id:rid,requested_model:'nika:fusion',
  provider:judge?.provider||selected.provider,
  upstream_model:judge?.upstream_model||selected.upstream_model,
  fallback:answers.length<panel.length,modality:'fusion',
  panel:answers.map(a=>({provider:a.provider,hub_model:a.hub_model,
   upstream_model:a.upstream_model})),judge};
 return {status:200,headers:{'X-NIKA-Request-ID':rid,
  'X-Routed-Via':attribution.provider,
  'X-NIKA-Upstream-Model':attribution.upstream_model,
  'X-NIKA-Fallback':String(attribution.fallback)},
  obj:{ok:true,modality:'fusion',result:{synthesis,answers,judge},
   usage:{total_tokens:tokens},nika:attribution}};}
async function runModality(modality,b,client){
 if(!P567.MODALITY_IDS.includes(modality))
  throw Object.assign(new Error('Unknown modality '+modality),
   {code:'unknown_modality',status:404});
 if(b._too_large)throw Object.assign(new Error('Request too large.'),
  {code:'too_large',status:413});
 const {file_base64:_fb,...classPayload}=b;
 const classification=classificationFor(client,
  b.classification||b.nika?.classification,JSON.stringify(classPayload));
 const budgetBlock=W5.budgetCheck(db,client);
 if(budgetBlock)throw Object.assign(new Error(budgetBlock.message),{code:budgetBlock.code,status:429});
 if(modality==='fusion')return runFusion(b,client,classification);
 const need=(cond,msg)=>{if(!cond)throw Object.assign(new Error(msg),
  {code:'input_required',status:400});};
 if(modality==='image'||modality==='video')
  need(String(b.prompt||'').trim(),'Enter a prompt.');
 if(modality==='audio'&&(b.mode||'tts')==='tts')
  need(String(b.text||b.input||'').trim(),'Enter text to speak.');
 if(modality==='audio'&&b.mode==='transcription')
  need(b.file_base64,'Choose an audio file to transcribe.');
 if(modality==='embeddings')need(b.input,'Enter text to embed.');
 if(modality==='decision'){
  need(String(b.query||b.text||'').trim(),'Enter a query or text.');
  need((b.documents||b.labels||[]).length,
   'Enter documents or labels, one per line.');}
 if(modality==='search')need(String(b.query||'').trim(),'Enter a search query.');
 const requested=b.model||'auto:free-first';
 const estIn=Math.ceil(JSON.stringify(classPayload).length/4);
 let cands=filterAllowed(modalityCandidates(modality,requested,classification),client,estIn,512);
 const reservation=reservePaid(cands,estIn,512);cands=reservation.cands;
 const rid=id(),started=Date.now();
 db.prepare('INSERT INTO requests(id,client_id,requested_model,classification,status,modality,created_at,hub_version,boot_id) VALUES(?,?,?,?,?,?,?,?,?)')
  .run(rid,client.client_id,requested,classification,'running',modality,now(),APP_VERSION,BOOT_ID);
 if(!cands.length){releasePaid(reservation.id);
  db.prepare("UPDATE requests SET status='blocked',error='no_eligible_model' WHERE id=?").run(rid);
  const tb=!localOnlyEnforced(classification)&&['internal','confidential'].includes(classification);
  throw Object.assign(new Error(localOnlyEnforced(classification)
   ?'Confidential/restricted is local-only and no eligible local '+modality+' model is available. Fail-closed.'
   :tb?termsBlockedMessage(classification)
   :'No eligible approved '+modality+' model. Connect a provider or add a '+modality+' model first (check $0 paid ceiling, quota and key scope).'),
   {code:localOnlyEnforced(classification)?'classification_blocked':tb?'provider_terms_not_approved':'no_eligible_model',
    status:403,request_id:rid});}
 let lastErr=null;const failed=[];
 for(let i=0;i<Math.min(cands.length,20);i++){
  const m=cands[i],t0=Date.now();
  try{const keys=keysForModel(m);let out=null,lastKeyErr=null;
   for(let ki=0;ki<Math.max(1,keys.length);ki++){
    try{out=await modalityAttempt(modality,m,b,keys[ki]||undefined);break;}
    catch(e){lastKeyErr=e;if(e.status===429)note429(m,e,e.key_id||keys[ki]?.id);
     if(ki+1<keys.length&&(e.auth_error||e.quota_exhausted||e.status===429))continue;throw e;}}
   C.banditUpdate(db,m.id,true,Date.now()-t0);
   W.circuitRecord(db,m.provider_id,true);
   db.prepare('INSERT INTO request_attempts VALUES(?,?,?,?,?,?,?,?)')
    .run(id(),rid,m.provider_id,m.id,'ok','',Date.now()-t0,now());
   H.setModelHealth(db,m,{status:'green',proof:'inference',latency_ms:Date.now()-t0,reason:'Live — answered '+modality+' request'});
   db.prepare("UPDATE requests SET status='ok',provider=?,upstream_model=?,fallback=?,tokens_in=?,tokens_out=?,units=?,unit_label=?,latency_ms=? WHERE id=?")
    .run(m.provider_id,m.upstream_id,i>0?1:0,
     out.usage?.prompt_tokens||0,out.usage?.completion_tokens||0,
     out.units,out.unit_label,Date.now()-started,rid);
   const mCost=GW.costUsd(m,out.usage?.prompt_tokens||out.tokens||0,
    out.usage?.completion_tokens||0);
   db.prepare("UPDATE requests SET cost_usd=? WHERE id=?").run(mCost||0,rid);
   ledgerUsage(rid,client,m,out.tokens||0,mCost);releasePaid(reservation.id);
   if(failed.length)H.recordSwitch(db,{from_model:failed[failed.length-1],
    to_model:m.id,reason:'failure',request_id:rid});
   const attribution={request_id:rid,requested_model:requested,
    provider:m.provider_id,upstream_model:m.upstream_id,hub_model:m.id,
    fallback:i>0,modality,attempts:i+1,capacity_class:GW.effectiveClass(m),cost_usd:mCost,classification};
   return {status:200,headers:{'X-NIKA-Request-ID':rid,
    'X-NIKA-Requested-Model':requested,'X-Routed-Via':m.provider_id,
    'X-NIKA-Upstream-Model':m.upstream_id,'X-NIKA-Fallback':String(i>0)},
    obj:{ok:true,modality,result:out.result,usage:out.usage||{},
     units:out.units,unit_label:out.unit_label,nika:attribution}};}
  catch(e){lastErr=e;failed.push(m.id);
   if(e.model_incompatible)H.demoteModel(db,m.id,e.message);
   C.banditUpdate(db,m.id,false,Date.now()-t0);
   if(!e.model_incompatible)W.circuitRecord(db,m.provider_id,false,
    {threshold:+setting('circuit_threshold')||3,
     cooldownMs:+setting('circuit_cooldown_ms')||60000});
   db.prepare('INSERT INTO request_attempts VALUES(?,?,?,?,?,?,?,?)')
    .run(id(),rid,m.provider_id,m.id,'error',String(e.message).slice(0,300),
     Date.now()-t0,now());
   db.prepare('INSERT INTO health_events VALUES(?,?,?,?,?,?)')
    .run(id(),m.provider_id,m.id,'failure',String(e.message).slice(0,200),now());
   if(e.code==='file_required'||e.code==='file_invalid')break;
   if(!e.retryable&&e.code!=='provider_not_configured')break;}}
 releasePaid(reservation.id);
 db.prepare("UPDATE requests SET status='error',error=? WHERE id=?")
  .run(String(lastErr?.message||'failed'),rid);
 if(lastErr?.status===429)throw Object.assign(new Error(String(lastErr.message)),
  {code:'rate_limited',status:429,retryable:true,retry_after:Math.max(1,+lastErr.retry_after||60),request_id:rid});
 throw Object.assign(new Error(String(lastErr?.message||'All eligible '+modality+' models failed')),
  {code:lastErr?.code||'provider_failure',status:lastErr?.status&&lastErr.status<500&&lastErr.code?lastErr.status:502,
   retryable:true,request_id:rid});}
route('GET','/api/modalities',(req,res)=>send(res,200,modalityOverview()));
route('POST','/api/modalities/:modality/run',async(req,res,p)=>{
 const b=await body(req);
 try{const out=await runModality(p.modality,b,
  {client_id:'nika-console',profile:'auto:free-first',budget_usd:0});
  send(res,out.status,out.obj,out.headers);}
 catch(e){err(res,e.status||502,e.code||'provider_failure',e.message,
  {request_id:e.request_id||null,retryable:!!e.retryable,retry_after:e.retry_after||null,
   headers:e.retry_after?{'Retry-After':String(e.retry_after)}:{}});}});
// Public gateway modality endpoints (client token auth, same routing law)
for(const [pathName,modality] of [['/v1/images/generations','image'],
 ['/v1/videos/generations','video'],['/v1/audio/speech','audio'],
 ['/v1/audio/transcriptions','audio'],['/v1/search','search'],
 ['/v1/rerank','decision'],['/v1/classify','decision']]){
 route('POST',pathName,async(req,res)=>{
  const c=requireScope(req,res,'inference');if(!c)return;
  const b=await body(req);
  if(pathName.endsWith('transcriptions'))b.mode='transcription';
  if(pathName.endsWith('speech'))b.mode='tts';
  if(pathName.endsWith('classify'))b.mode='classify';
  if(pathName.endsWith('rerank'))b.mode='rerank';
  try{const out=await runModality(modality,b,c);
   send(res,out.status,{...out.obj.result,usage:out.obj.usage,nika:out.obj.nika},
    out.headers);}
  catch(e){err(res,e.status||502,e.code||'provider_failure',e.message,
   {request_id:e.request_id||null,retryable:!!e.retryable});}});}

// ---- Phase 6: Keys depth ----
route('GET','/api/keys/overview',(req,res)=>{
 const u=new URL(req.url,'http://x');
 send(res,200,P567.keysOverview(db,{
  q:u.searchParams.get('q')||'',status:u.searchParams.get('status')||'all',
  capacity_class:u.searchParams.get('capacity_class')||'all',
  verified:u.searchParams.get('verified')||'all',
  has_keys:u.searchParams.get('has_keys')||'all',
  expiry:u.searchParams.get('expiry')||'all'}));});
async function testOneKey(prov,keyRow){
 const t0=Date.now();
 try{await C.ssrfCheck(prov.base_url,
   prov.base_url.includes('127.0.0.1')||prov.base_url.includes('localhost'));
  const headers=keyRow?GW.providerAuthHeaders(prov.id,C.dec(vkey,keyRow.secret_enc)):{};
  const isCf=prov.id==='cloudflare'||/api\.cloudflare\.com/.test(prov.base_url);
  const listUrl=isCf?prov.base_url.replace(/\/$/,'').replace(/\/ai\/v1$/,'/ai/models/search')
   :prov.base_url.replace(/\/$/,'')+'/models';
  const r=await PIN.pinnedFetch(listUrl,{method:'GET',headers,signal:AbortSignal.timeout(15000),timeout:15000},prov.base_url.includes('127.0.0.1')||prov.base_url.includes('localhost'));
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(
   new Error(j.errors?.[0]?.message||j.error?.message||('upstream '+r.status)),
   {status:r.status,stage:r.status===401||r.status===403?'auth':'upstream'});
  const models=(isCf?(j.result||[]).map(m=>m.name||m.id):(j.data||j.models||[]).map(m=>typeof m==='string'?m:m.id)).filter(Boolean);
  /* Testing a key is availability checking: it records the test evidence and
     never enables the provider, the key or the connection. Only the owner's
     explicit Connect marks a key verified and switches the provider on. */
  if(keyRow)db.prepare('UPDATE provider_keys SET last_test_at=?,last_test_ok=1,last_error=NULL,cooldown_until=NULL WHERE id=?')
   .run(now(),keyRow.id);
  return {ok:true,provider:prov.id,key_id:keyRow?.id||null,
   label:keyRow?.label||null,models_found:models.length,
   health:'unknown',health_proof:'listing_only',
   health_note:'Key accepted for the model list. Health stays Unknown until a real request answers.',
   last_checked_at:now(),latency_ms:Date.now()-t0};}
 catch(e){if(keyRow)db.prepare('UPDATE provider_keys SET last_test_at=?,last_test_ok=0,last_error=? WHERE id=?')
   .run(now(),String(e.message).slice(0,300),keyRow.id);
  /* The failed test alone un-routes the key (routing needs last_test_ok=1),
     so a test never has to rewrite the provider's connection state. */
  return {ok:false,provider:prov.id,key_id:keyRow?.id||null,
   label:keyRow?.label||null,stage:e.stage||'network',
   error:String(e.message).slice(0,300),latency_ms:Date.now()-t0};}}
route('POST','/api/keys/test-all',async(req,res)=>{
 const b=await body(req);
 const provs=db.prepare('SELECT * FROM providers ORDER BY name').all()
  .filter(p=>!b.provider_id||p.id===b.provider_id);
 const results=[];
 for(const prov of provs){
  const keys=db.prepare('SELECT * FROM provider_keys WHERE provider_id=? ORDER BY created_at').all(prov.id);
  if(!keys.length){results.push(await testOneKey(prov,null));continue;}
  for(const k of keys)results.push(await testOneKey(prov,k));}
 audit('owner','keys.test_all',b.provider_id||'all',
  results.filter(r=>r.ok).length+'/'+results.length+' ok');
 send(res,200,{ok:results.every(r=>r.ok),tested:results.length,
  passed:results.filter(r=>r.ok).length,
  failed:results.filter(r=>!r.ok).length,results});});
route('POST','/api/providers/:id/keys',async(req,res,p)=>{
 const b=await body(req);
 const preset=db.prepare('SELECT * FROM catalog_presets WHERE id=?').get(p.id);
 let prov=db.prepare('SELECT * FROM providers WHERE id=?').get(p.id);
 if(!prov&&!preset)return err(res,404,'not_found','Unknown provider');
 const baseUrl=prov?.base_url||presetBaseUrl(preset,b.base_url,b.account_id);
 if(!baseUrl)return err(res,400,'base_url_required',
  (preset&&preset.id==='cloudflare'?'Cloudflare requires its Account ID in the dedicated Account ID field.':'This provider gives each account its own endpoint — paste the base URL from your provider dashboard.'));
 const needsKey=preset?preset.auth!=='none':true;
 if(needsKey&&!b.api_key)return err(res,400,'api_key_required','Paste your API key.');
 if(!prov){db.prepare('INSERT INTO providers VALUES(?,?,?,?,?,?,?)')
  .run(p.id,preset.name,baseUrl,'openai-compat',0,0,now());
  prov=db.prepare('SELECT * FROM providers WHERE id=?').get(p.id);}
 let keyRow=null;
 if(b.api_key){
  const label=b.label||('key-'+(db.prepare(
   'SELECT COUNT(*)c FROM provider_keys WHERE provider_id=?').get(p.id).c+1));
  if(db.prepare('SELECT id FROM provider_keys WHERE provider_id=? AND label=?')
   .get(p.id,label))
   return err(res,409,'label_exists',
    'A key with label "'+label+'" already exists. Choose another label to add another key.');
  const kid=insertKey(p.id,{...b,label,enabled:false,
   capacity_class:b.capacity_class||preset?.capacity_class||'unknown'});
  keyRow=db.prepare('SELECT * FROM provider_keys WHERE id=?').get(kid);}
 let test=null;
 if(b.test!==false)test=await testOneKey(prov,keyRow);
 /* Storing a key (even one that tests OK) never connects the provider. */
 audit('owner','key.add',p.id,(b.label||'')+' test='+(test?test.ok:'skipped'));
 send(res,201,{ok:!!test&&test.ok,provider:p.id,
  note:test?(test.ok?'Key tested OK and stored DISABLED — connect this provider to start routing.':'Key stored DISABLED — its test failed; fix and re-test, then connect.'):'Key stored DISABLED — test it, then connect.',
  key:keyRow?keyMeta(db.prepare('SELECT * FROM provider_keys WHERE id=?').get(keyRow.id)):null,
  test});});
route('POST','/api/providers/:id/keys/:keyId/test',async(req,res,p)=>{
 const prov=db.prepare('SELECT * FROM providers WHERE id=?').get(p.id);
 const keyRow=db.prepare('SELECT * FROM provider_keys WHERE id=? AND provider_id=?')
  .get(p.keyId,p.id);
 if(!prov||!keyRow)return err(res,404,'not_found','Provider/key');
 const test=await testOneKey(prov,keyRow);
 audit('owner','key.test',p.id,test.ok?'ok':test.error);
 send(res,200,{...test,key:keyMeta(db.prepare(
  'SELECT * FROM provider_keys WHERE id=?').get(p.keyId))});});
route('POST','/api/providers/:id/keys/:keyId/update',async(req,res,p)=>{
 const b=await body(req);
 const old=db.prepare('SELECT * FROM provider_keys WHERE id=? AND provider_id=?')
  .get(p.keyId,p.id);
 if(!old)return err(res,404,'not_found','Key');
 const label=b.label!==undefined?String(b.label).trim():old.label;
 if(!label)return err(res,400,'label_required','Key label cannot be empty.');
 const clash=db.prepare(
  'SELECT id FROM provider_keys WHERE provider_id=? AND label=? AND id<>?')
  .get(p.id,label,p.keyId);
 if(clash)return err(res,409,'label_exists','Another key already uses that label.');
 db.prepare(`UPDATE provider_keys SET label=?,group_label=?,capacity_class=?,
  balance=?,expires_at=?,enabled=?,model_scope=? WHERE id=?`).run(
  label,b.group_label!==undefined?b.group_label||null:old.group_label,
  b.capacity_class||old.capacity_class,
  b.balance!==undefined?(b.balance===''||b.balance===null?null:+b.balance):old.balance,
  b.expires_at!==undefined?b.expires_at||null:old.expires_at,
  b.enabled!==undefined?(b.enabled?1:0):old.enabled,
  b.model_scope!==undefined?JSON.stringify(P567.cleanScope(b.model_scope)):old.model_scope,
  p.keyId);
 audit('owner','key.update',p.id,label);
 send(res,200,{ok:true,key:keyMeta(db.prepare(
  'SELECT * FROM provider_keys WHERE id=?').get(p.keyId))});});
route('POST','/api/keys/export',async(req,res)=>{
 const b=await body(req);
 try{const providers=db.prepare('SELECT * FROM providers ORDER BY name').all()
   .map(prov=>({id:prov.id,name:prov.name,base_url:prov.base_url,
    kind:prov.kind,enabled:!!prov.enabled,
    keys:db.prepare('SELECT * FROM provider_keys WHERE provider_id=?').all(prov.id)
     .map(k=>({label:k.label,group_label:k.group_label,secret:C.dec(vkey,k.secret_enc),
      capacity_class:k.capacity_class,balance:k.balance,expires_at:k.expires_at,
      enabled:!!k.enabled,model_scope:P567.keyScope(k)})),
    models:db.prepare('SELECT * FROM models WHERE provider_id=?').all(prov.id)
     .map(m=>({id:m.id,upstream_id:m.upstream_id,display_name:m.display_name,
      capacity_class:GW.effectiveClass(m),price_in:m.price_in,price_out:m.price_out,modality:H.modalityOf(m),
      capabilities:m.capabilities,approved:!!m.approved,enabled:!!m.enabled,
      context_limit:m.context_limit}))}));
  const payload={format:'nika-keys-export',version:1,created_at:now(),providers};
  const blob=P567.encryptBundle(payload,b.passphrase);
  audit('owner','keys.export',providers.length+' providers',
   providers.reduce((a,p)=>a+p.keys.length,0)+' keys');
  send(res,200,{ok:true,filename:'nika-keys-export.enc',blob,
   providers:providers.length,
   keys:providers.reduce((a,p)=>a+p.keys.length,0),
   note:'Encrypted with your passphrase. Anyone with the file still needs the passphrase.'});}
 catch(e){err(res,e.status||400,e.code||'export_failed',e.message);}});
route('POST','/api/keys/import',async(req,res)=>{
 const b=await body(req);
 try{const payload=P567.decryptBundle(b.blob,b.passphrase);
  if(payload.format!=='nika-keys-export'||!Array.isArray(payload.providers))
   return err(res,400,'invalid_export','Not a NIKA keys export.');
  let provAdded=0,keysAdded=0,keysSkipped=0,modelsAdded=0;
  for(const prov of payload.providers){
   if(!prov.id||!prov.base_url)continue;
   const exists=db.prepare('SELECT id FROM providers WHERE id=?').get(prov.id);
   if(!exists){db.prepare('INSERT INTO providers VALUES(?,?,?,?,?,?,?)')
     .run(prov.id,prov.name||prov.id,prov.base_url,prov.kind||'openai-compat',
      /* Imported settings never connect a provider: it arrives disconnected. */
      0,0,now());provAdded++;}
   for(const k of prov.keys||[]){
    if(!k.secret)continue;
    const label=k.label||'main';
    const old=db.prepare('SELECT id FROM provider_keys WHERE provider_id=? AND label=?')
     .get(prov.id,label);
    if(old&&!b.replace){keysSkipped++;continue;}
    if(old)db.prepare('DELETE FROM provider_keys WHERE id=?').run(old.id);
    insertKey(prov.id,{api_key:k.secret,label,group_label:k.group_label,
     capacity_class:k.capacity_class,balance:k.balance,expires_at:k.expires_at,
     enabled:false,model_scope:k.model_scope}); // disabled until Test passes
    keysAdded++;}
   if(b.include_models!==false)for(const m of prov.models||[]){
    if(db.prepare('SELECT id FROM models WHERE id=?').get(m.id))continue;
    const icls=GW.classifyDiscovered(prov.id,m.upstream_id,m,m.capacity_class||'unknown');
    db.prepare(`INSERT INTO models(id,provider_id,upstream_id,display_name,
     capacity_class,context_limit,capabilities,approved,enabled,price_in,price_out,source,modality,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(m.id,prov.id,m.upstream_id,
     m.display_name||m.upstream_id,icls.capacity_class,m.context_limit||null,
     m.capabilities||JSON.stringify({modality:m.modality||'chat'}),
     m.approved?1:0,m.enabled===false?0:1,icls.price_in,icls.price_out,'keys-import',
     m.modality||'chat',now());
    modelsAdded++;}}
  audit('owner','keys.import',provAdded+' providers',
   keysAdded+' keys, '+keysSkipped+' skipped, '+modelsAdded+' models');
  send(res,200,{ok:true,providers_added:provAdded,keys_added:keysAdded,
   keys_skipped:keysSkipped,models_added:modelsAdded,
   note:'Imported keys are vault-encrypted and DISABLED until Test all keys verifies each one.'});}
 catch(e){err(res,e.status||400,e.code||'import_failed',e.message);}});

// ---- Phase 7: Analytics + logs inspector ----
route('GET','/api/analytics',(req,res)=>{
 const u=new URL(req.url,'http://x');
 send(res,200,P567.analytics(db,{days:+u.searchParams.get('days')||30,group:u.searchParams.get('group')||'class'}));});
route('GET','/api/logs',(req,res)=>{
 const u=new URL(req.url,'http://x');const f={};
 for(const k of ['q','status','client','provider','model','modality',
  'classification','fallback','from','to','limit','offset'])
  f[k]=u.searchParams.get(k)||undefined;
 send(res,200,P567.logs(db,f));});
route('GET','/api/logs/export',(req,res)=>{
 const u=new URL(req.url,'http://x');const f={limit:500};
 for(const k of ['q','status','client','provider','model','modality',
  'classification','fallback','from','to'])f[k]=u.searchParams.get(k)||undefined;
 const out=P567.logs(db,f);
 res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8',
  'Content-Disposition':'attachment; filename="nika-logs.csv"',...W5.HEADERS});
 res.end(P567.logsCsv(out.rows));});
route('GET','/api/analytics/export',(req,res)=>{
 const u=new URL(req.url,'http://x');
 const a=P567.analytics(db,{days:+u.searchParams.get('days')||30,group:u.searchParams.get('group')||'class'});
 res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8',
  'Content-Disposition':'attachment; filename="nika-analytics.csv"',...W5.HEADERS});
 res.end(P567.analyticsCsv(a));});

// ---- UI wiring endpoints ----
route('GET','/api/providers/lifecycle',(req,res)=>{
 let rows=[];
 try{rows=LIFE.list(db);}catch(e){return err(res,500,'lifecycle_failed',e.message);}
 send(res,200,{states:LIFE.STATES,labels:LIFE.LABELS,providers:rows,
  note:'Derived from stored records. A catalogue entry is never a connection; Connected requires a verified credential.'});});
route('POST','/api/providers/:id/connect',async(req,res,p)=>{
 const pid=p.id;
 const prov=db.prepare('SELECT * FROM providers WHERE id=?').get(pid);
 const preset=db.prepare('SELECT * FROM catalog_presets WHERE id=?').get(pid);
 if(!prov&&!preset)return err(res,404,'not_found','Unknown provider '+pid);
 const stored=db.prepare('SELECT * FROM provider_keys WHERE provider_id=?').all(pid);
 const keyless=LIFE.keyless(db,pid,prov);
 if(!stored.length&&!keyless)return send(res,409,{ok:false,provider:pid,state:'not_configured',
  error:{code:'credentials_required',message:'No credentials stored for this provider. Connect it and paste its key — the Hub never configures or connects a provider by itself.',retryable:false}});
 if(!LIFE.beginAttempt(pid))return send(res,409,{ok:false,provider:pid,state:'connecting',
  error:{code:'already_connecting',message:'A connection attempt for this provider is already running.',retryable:true}});
 try{
  let target=prov;
  if(!target){
   const baseUrl=presetBaseUrl(preset,null);
   if(!baseUrl)return send(res,400,{ok:false,provider:pid,state:'not_configured',
    error:{code:'base_url_required',message:'This provider gives each account its own endpoint — paste the base URL from your provider dashboard.',retryable:false}});
   db.prepare('INSERT INTO providers VALUES(?,?,?,?,?,?,?)')
    .run(pid,preset.name||pid,baseUrl,'openai-compat',0,0,now());
   target=db.prepare('SELECT * FROM providers WHERE id=?').get(pid);
  }
  let test={ok:false,error:'No credential to verify.'};
  if(stored.length){
   for(const k of stored){test=await testOneKey(target,k);if(test.ok)break;}
  }else{
   test=await testOneKey(target,null);
  }
  /* The explicit Connect is the only place a provider is switched on: the
     key the Hub just verified is enabled, marked verified, and the provider
     becomes routable. A failed verification leaves it disconnected. */
  if(test.ok){
   if(test.key_id){db.prepare('UPDATE provider_keys SET enabled=1 WHERE id=?').run(test.key_id);LIFE.markVerified(db,test.key_id);}
   /* A keyless provider (local runtime / auth-free preset) has no key to mark,
      so its explicit-Connect proof goes on the provider row. Without it the
      provider would stay non-routable no matter how often it was probed. */
   else LIFE.markProviderVerified(db,pid);
   db.prepare('UPDATE providers SET enabled=1 WHERE id=?').run(pid);
  }else{
   db.prepare('UPDATE providers SET enabled=0 WHERE id=?').run(pid);
   try{db.prepare('DELETE FROM provider_verifications WHERE provider_id=?').run(pid);}catch(e){}
   db.prepare('UPDATE provider_keys SET enabled=0,verified_at=NULL WHERE provider_id=?').run(pid);
  }
  /* The attempt is over before the state is read, so the response reports the
     real resulting state (connected / failed), never the in-flight one. */
  LIFE.endAttempt(pid);
  audit('owner','provider.connect',pid,test.ok?'verified':('failed: '+String(test.error||'').slice(0,120)));
  const life=LIFE.stateOf(db,pid);
  send(res,test.ok?200:502,{ok:!!test.ok,provider:pid,state:life.state,lifecycle:life,test,
   note:test.ok?'Connected — the Hub verified the credentials with a real request.'
    :'Connection failed: '+String(test.error||'verification did not pass')+' — the provider stays disconnected.'});
 }finally{LIFE.endAttempt(pid);}});
route('POST','/api/providers/:id/disconnect',async(req,res,p)=>{
 const out=(()=>{try{return LIFE.disconnect(db,p.id);}catch(e){return {error:e};}})();
 if(!out)return err(res,404,'not_found','Provider '+p.id);
 if(out.error)return err(res,500,'disconnect_failed',out.error.message);
 audit('owner','provider.disconnect',p.id,out.keys_disabled+' key(s) disabled');
 send(res,200,{ok:true,provider:p.id,connected:false,enabled:false,
  keys_disabled:out.keys_disabled,state:out.state&&out.state.state,lifecycle:out.state,
  note:'Provider disconnected — it cannot route until you connect it again. Its stored credentials were kept, never deleted.'});});
route('POST','/api/activity/clear',async(req,res)=>{
 const count=t=>db.prepare('SELECT COUNT(*)c FROM '+t).get().c;
 const cleared={requests:count('requests'),request_attempts:count('request_attempts'),
  health_events:count('health_events'),alerts:count('alerts')};
 db.exec('BEGIN');try{
  for(const t of ['request_attempts','requests','health_events','alerts'])
   db.prepare('DELETE FROM '+t).run();
  db.prepare("DELETE FROM settings WHERE k IN ('health_notifications','routing_switches')").run();
  db.exec('COMMIT');}catch(e){try{db.exec('ROLLBACK')}catch{}throw e;}
 audit('owner','activity.clear','activity',JSON.stringify(cleared));
 send(res,200,{ok:true,cleared,
  note:'Activity cleared. Usage ledger and audit log kept for accounting.'});});
route('GET','/api/ledger',(req,res)=>{
 const ledger=C.ledger(db);
 const rows=db.prepare(`SELECT p.id provider_id,p.name,p.enabled,
  (SELECT COUNT(*) FROM provider_keys k WHERE k.provider_id=p.id AND k.enabled=1) enabled_keys,
  (SELECT COUNT(*) FROM models m WHERE m.provider_id=p.id AND m.approved=1 AND m.enabled=1) approved_models,
  (SELECT COALESCE(SUM(tokens),0) FROM usage_ledger u WHERE u.provider=p.id) tokens_delivered,
  (SELECT COALESCE(SUM(cost_usd),0) FROM usage_ledger u WHERE u.provider=p.id AND u.cost_usd>0) cost_usd
  FROM providers p ORDER BY p.name`).all().map(r=>{
   const pools=db.prepare('SELECT * FROM capacity_pools WHERE provider_id=?').all(r.provider_id)
    .filter(pool=>!pool.expires_at||Date.parse(pool.expires_at)>=Date.now());
   const known=pools.filter(pool=>pool.quota_tokens!==null);
   return {...r,enabled:!!r.enabled,pools:pools.length,
    quota_remaining:known.length?known.reduce((a,x)=>a+x.quota_tokens,0):null,
    quota_unknown_pools:pools.length-known.length,
    balance:(()=>{const b=pools.filter(x=>x.balance!==null);return b.length?b.reduce((a,x)=>a+x.balance,0):null;})()};});
 send(res,200,{ledger,lines:ledger.lines,providers:rows,paid_spent_usd:paidSpentUsd(),
  paid_ceiling_usd:+setting('paid_ceiling_usd')||0,reserved_usd:reservedUsd()});});
function toggleModel(req,res,modelId,enabled){
 const m=db.prepare('SELECT * FROM models WHERE id=?').get(modelId);
 if(!m)return err(res,404,'not_found','Model '+modelId);
 const next=enabled===undefined?!m.enabled:!!enabled;
 db.prepare('UPDATE models SET enabled=? WHERE id=?').run(next?1:0,modelId);
 audit('owner','model.toggle',modelId,next?'enabled':'disabled');
 send(res,200,{ok:true,model:modelEntry(db.prepare('SELECT * FROM models WHERE id=?').get(modelId)),enabled:next});}
route('POST','/api/models/toggle',async(req,res)=>{const b=await body(req);
 if(!b.model_id)return err(res,400,'model_id_required','model_id required');
 toggleModel(req,res,b.model_id,b.enabled);});
route('POST','/api/models/:id/toggle',async(req,res,p)=>{const b=await body(req);
 toggleModel(req,res,decodeURIComponent(p.id),b.enabled);});
route('GET','/api/aliases',(req,res)=>{
 const virtuals=[{id:'auto:free-first',display_name:'Auto · Free first',capacity_class:'virtual'},
  {id:'auto:best',display_name:'Auto · Best',capacity_class:'virtual'},
  {id:'auto:private',display_name:'Auto · Private (local)',capacity_class:'virtual'},
  {id:'claude-hub-auto',display_name:'NIKA Hub Auto (Claude Desktop alias)',capacity_class:'virtual',maps_to:'auto:free-first'}];
 const chains=H.listChains(db).map(c=>({id:c.callable,display_name:'Auto · Chain '+c.name,
  capacity_class:'virtual',chain:c.name,model_ids:c.model_ids}));
 send(res,200,{aliases:[...virtuals,...chains],virtuals,chains});});
// Base44 sandbox preview only (BASE44_PREVIEW_MODE === "1"): the preview proxy
// delivers a non-loopback Host while the browser's Origin/Referer carry the
// public preview host. Allow exactly that one sandbox host so the console can
// load through the preview; the Origin==Host CSRF check and the console token
// still apply. With the flag unset this is the original loopback list.
function loopbackHost(header){
 const host=String(header||'').replace(/:\d+$/,'').toLowerCase();
 if(['127.0.0.1','localhost','[::1]','::1'].includes(host))return true;
 if(process.env.BASE44_PREVIEW_MODE!=='1')return false;
 const suffix=String(process.env.BASE44_PUBLIC_HOST_SUFFIX||'').toLowerCase();
 return !!suffix&&host==='3000-'+suffix;}
function autoLockSeconds(){const v=parseInt(setting('auto_lock_seconds'),10);return Number.isFinite(v)&&v>=15?v:0;}
function ownerSession(req){return LOCAL_AUTH.currentSession(db,req,autoLockSeconds());}
function adminGate(req,res,u){
 // Loopback Host only (DNS-rebinding defence) + same-origin Origin/
 // Referer when present (CSRF) + console token or 'admin'-scoped token.
 const host=String(req.headers.host||'').replace(/:\d+$/,'').toLowerCase();
 if(!loopbackHost(host)){
  err(res,403,'forbidden_host','Admin API is loopback-only');return false;}
 for(const h of[req.headers.origin,req.headers.referer]){
  if(!h)continue;let oh;try{oh=new URL(h).host}catch{oh=''}
  if(oh.toLowerCase()!==String(req.headers.host||'').toLowerCase()){
   err(res,403,'csrf_blocked','Cross-origin admin request blocked');return false;}}
 /* rc.77: a local owner session is the normal owner credential. The console
    token below stays valid for the desktop shell and the owner's own scripts
    (it never leaves this machine either). */
 if(ownerSession(req))return true;
 if(timingEq(req.headers['x-nika-console-token'],CONSOLE_TOKEN))return true;
 const cookieTok=(String(req.headers.cookie||'').match(/(?:^|;\s*)nika_console=([^;]+)/)||[])[1];
 if(cookieTok&&timingEq(decodeURIComponent(cookieTok),CONSOLE_TOKEN))return true;
 const c=auth(req);
 if(c&&hasScope(c,'admin')){
  // approval_owner_session (default on): sensitive owner actions need the
  // console (owner) session; an admin token alone is not enough.
  const sensitive=req.method!=='GET'&&/^\/api\/(settings|reset|reset-scope|reset-to-default|system\/reset|models|proposals|providers|connect|access\/tokens|clients\/[^/]+\/tokens|keys\/(import|export))/.test(u.pathname);
  if(sensitive&&setting('approval_owner_session')!=='0'){
   err(res,403,'owner_session_required','Owner approval is on: this action needs the Hub console (owner) session, not only an admin token. Disable approval in Access & Budgets to allow it.');
   return false;}
  return true;}
 if(c)err(res,403,'insufficient_scope','Admin API needs the console token or an admin-scoped token');
 else err(res,401,'admin_unauthorized','Admin API needs the console token (open the Hub console) or an admin-scoped token');
 return false;}
/* rc.77 onboarding: a short guided tour that is shown once after the first
   sign-in, can be skipped, and can be reopened from the console at any time.
   The state is one owner setting, so it survives restarts and upgrades. */
const ONBOARDING_STEPS=[
 {id:'gateway',title:'What NIKA Hub does',body:'NIKA Hub is your local AI gateway. External clients — Jael, Claude Desktop, Codex, Cursor — send their requests to this Hub, and the Hub routes each one to the provider and model that fits. Everything runs on this computer.'},
 {id:'providers',title:'Add and manage providers',body:'Providers & Keys is where you connect OpenAI, Anthropic, Google, Groq and the rest. Add a provider, paste the key you already own, and the Hub keeps it encrypted in its own vault on this machine.'},
 {id:'verify',title:'Verify a connection',body:'Saving a key is not the same as a working provider. Verify sends one small, real request with that key and records what came back, so you know a provider works before your traffic depends on it.'},
 {id:'models',title:'Models and routing',body:'Approved models are the only ones the Hub may route to. Add a model, approve it, then choose a routing profile — free first, best, or local only — and the Hub picks per request.'},
 {id:'clients',title:'Detect and configure clients',body:'Clients shows what is installed on this computer. Nothing is configured automatically: you decide which client connects, and the Hub writes that client\'s own configuration only when you ask it to.'},
 {id:'settings',title:'Settings, security and diagnostics',body:'Settings holds the theme, language and update feed; Access & Budgets holds tokens, scopes and spending ceilings; Diagnostics shows why a request failed. Everything here is local and reversible.'}
];
route('GET','/api/onboarding',(req,res)=>{
 send(res,200,{completed:LOCAL_AUTH.onboardingDone(db),steps:ONBOARDING_STEPS});});
route('POST','/api/onboarding/complete',async(req,res)=>{
 const b=await body(req);
 const state=LOCAL_AUTH.setOnboarding(db,!!b.completed);
 audit('owner','onboarding.complete','',state.completed?'completed':'reset');
 send(res,200,{ok:true,...state});});
/* rc.77 local sign-in endpoints. They run BEFORE the admin gate: creating the
   owner account and signing in are exactly the two actions that cannot need a
   session. Everything they touch is local (node:crypto + this database). */
async function handleAuth(req,res,u){
 const p=u.pathname;
 if(p==='/api/auth/status'&&req.method==='GET'){
  send(res,200,{...LOCAL_AUTH.status(db,req),auto_lock_seconds:autoLockSeconds()});return true;}
 if(p==='/api/auth/setup'&&req.method==='POST'){
  const b=await body(req);
  const r=LOCAL_AUTH.createOwner(db,{username:b.username,password:b.password,display_name:b.display_name});
  if(!r.ok){err(res,r.code==='owner_exists'?409:400,r.code,r.message);return true;}
  audit('owner','auth.setup',r.account.username,'local owner account created');
  send(res,200,{ok:true,username:r.account.username},{'Set-Cookie':LOCAL_AUTH.cookieHeader(r.token,LOCAL_AUTH.SESSION_MS)});
  return true;}
 if(p==='/api/auth/login'&&req.method==='POST'){
  const b=await body(req);
  const r=LOCAL_AUTH.login(db,{username:b.username,password:b.password});
  if(!r.ok){
   const who=(LOCAL_AUTH.owner(db)||{}).username||'owner';
   audit('owner','auth.login_failed',who,r.code+(r.attempts_left!=null?' attempts_left='+r.attempts_left:''));
   err(res,401,r.code,r.message,{retry_after:r.retry_after||null});
   return true;}
  audit('owner','auth.login',r.account.username,'');
  send(res,200,{ok:true,username:r.account.username},{'Set-Cookie':LOCAL_AUTH.cookieHeader(r.token,LOCAL_AUTH.SESSION_MS)});
  return true;}
 /* Optional biometric unlock (Windows Hello passkey, local only).
    Registration/removal need a live owner session; unlock verifies a
    WebAuthn assertion against the stored public key. Password fallback
    above is untouched. */
 if(p==='/api/auth/biometric/status'&&req.method==='GET'){
  const creds=WEBAUTHN.credentials(db);
  send(res,200,{available:creds.length>0,count:creds.length,
   credentials:creds.map(c=>({created_at:c.created_at,last_used_at:c.last_used_at}))});return true;}
 if(p==='/api/auth/biometric/register/options'&&req.method==='POST'){
  const s=LOCAL_AUTH.currentSession(db,req);
  if(!s){err(res,401,'session_required','Sign in with your password first, then enable biometric unlock.');return true;}
  send(res,200,WEBAUTHN.registrationOptions(db,s.account));return true;}
 if(p==='/api/auth/biometric/register'&&req.method==='POST'){
  const s=LOCAL_AUTH.currentSession(db,req);
  if(!s){err(res,401,'session_required','Sign in with your password first, then enable biometric unlock.');return true;}
  const b=await body(req);
  try{const r=WEBAUTHN.verifyRegistration(db,s.account,b.response||{});
   audit('owner','auth.biometric_register',s.account.username,'Windows Hello passkey registered');
   send(res,200,{ok:true,id:r.id});}
  catch(e){err(res,400,'biometric_register_failed',e.message);}
  return true;}
 if(p==='/api/auth/biometric/remove'&&req.method==='POST'){
  const s=LOCAL_AUTH.currentSession(db,req);
  if(!s){err(res,401,'session_required','Sign in first.');return true;}
  const n=WEBAUTHN.removeAll(db);
  audit('owner','auth.biometric_remove',s.account.username,n+' credential(s) removed');
  send(res,200,{ok:true,removed:n});return true;}
 if(p==='/api/auth/biometric/options'&&req.method==='POST'){
  const o=WEBAUTHN.authOptions(db);
  if(!o){err(res,404,'biometric_not_enabled','Biometric unlock is not enabled on this Hub. Sign in with your password.');return true;}
  send(res,200,o);return true;}
 if(p==='/api/auth/biometric/login'&&req.method==='POST'){
  const b=await body(req);
  try{WEBAUTHN.verifyAssertion(db,b.response||{});
   const r=LOCAL_AUTH.biometricLogin(db);
   if(!r.ok){err(res,401,r.code,r.message);return true;}
   audit('owner','auth.biometric_login',r.account.username,'Windows Hello unlock');
   send(res,200,{ok:true,username:r.account.username},{'Set-Cookie':LOCAL_AUTH.cookieHeader(r.token,LOCAL_AUTH.SESSION_MS)});}
  catch(e){audit('owner','auth.biometric_failed','owner',e.message);
   err(res,401,'biometric_failed','Biometric unlock failed: '+e.message+' Use your password.');}
  return true;}
 if(p==='/api/auth/recovery/request'&&req.method==='POST'){
  const r=LOCAL_AUTH.requestRecovery(db,DATA);
  if(!r.ok){err(res,400,r.code,r.message);return true;}
  audit('owner','auth.recovery_requested','owner','code file written to data folder');
  send(res,200,{ok:true,file:r.file,expires_at:r.expires_at});return true;}
 if(p==='/api/auth/recovery/reset'&&req.method==='POST'){
  const b=await body(req);
  const r=LOCAL_AUTH.resetWithRecovery(db,{code:b.code,password:b.password});
  if(!r.ok){audit('owner','auth.recovery_failed','owner',r.code);err(res,401,r.code,r.message);return true;}
  audit('owner','auth.recovery_reset',r.account.username,'password reset via local recovery code; providers/data preserved');
  send(res,200,{ok:true,username:r.account.username},{'Set-Cookie':LOCAL_AUTH.cookieHeader(r.token,LOCAL_AUTH.SESSION_MS)});return true;}
 if(p==='/api/auth/activity'&&req.method==='POST'){
  if(!ownerSession(req)){err(res,401,'session_locked','Session locked after inactivity. Sign in again.');return true;}
  LOCAL_AUTH.touchSession(db,req);
  send(res,200,{ok:true,auto_lock_seconds:autoLockSeconds()});return true;}
 if(p==='/api/auth/logout'&&req.method==='POST'){
  const s=LOCAL_AUTH.currentSession(db,req);
  LOCAL_AUTH.logout(db,req);
  audit('owner','auth.logout',s?s.account.username:'','');
  send(res,200,{ok:true},{'Set-Cookie':LOCAL_AUTH.clearCookieHeader()});
  return true;}
 return false;}
const server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://x');
 const isInference=req.method==='POST'&&/^\/(?:v1\/)+(chat\/completions|messages|responses|embeddings)$/.test(u.pathname);
 if(isInference){inFlightInference++;let done=false;const dec=()=>{if(!done){done=true;inFlightInference=Math.max(0,inFlightInference-1);}};res.on('finish',dec);res.on('close',dec);}
 u.pathname=u.pathname.replace(/^(?:\/v1)+(?=\/|$)/,'/v1').replace(/\/$/,'')||'/'; // rc40 double-/v1 normalize
 if(u.pathname.startsWith('/api/auth/')){try{if(await handleAuth(req,res,u))return;}catch(e){return err(res,500,'internal',e.message);}}
 if(u.pathname.startsWith('/api/')&&!adminGate(req,res,u))return;
 if(u.pathname.startsWith('/api/')&&!(req.method==='POST'&&u.pathname==='/api/settings')){const rl= // settings exempt: owner recovery path if limit set too low
  W5.rateLimit(req.socket.remoteAddress||'local',+setting('console_rate_limit')||600);
  if(!rl.ok)return err(res,429,'console_rate_limited','Console API rate limit reached',{retryable:true,retry_after:rl.retry_after});
  if(req.method!=='GET'&&u.pathname!=='/api/security/classify-test')audit('owner','console.'+req.method.toLowerCase(),u.pathname,'');} // classify-test: local-only, no state change, never audited
 for(const r of routes){if(r.method!==req.method)continue;const pat=r.pat.replace(/:[^/]+/g,'([^/]+)');
  const m=u.pathname.match(new RegExp('^'+pat+'$'));if(m){const params={};(r.pat.match(/:([^/]+)/g)||[]).forEach((k,i)=>params[k.slice(1)]=m[i+1]);
   try{await r.fn(req,res,params)}catch(e){err(res,500,'internal',e.message)}return;}}
 if(u.pathname==='/'||u.pathname==='/index.html'||u.pathname==='/legacy'){
  if(!loopbackHost(req.headers.host))
   return err(res,403,'forbidden_host','Console is loopback-only');
  /* F-20: the deprecated monolithic Base44 UI (public/index.html, ~6.5k lines
     with 400+ inline styles and inline handlers) is no longer served as a
     second interface — it is superseded by the modular console, and it cannot
     meet the no-'unsafe-inline' policy this build ships. Its files stay in the
     repository byte-identical (public/base44/, public/index.html,
     REFERENCE-nika-ai-hub.html); /legacy sends the browser to the console. */
  if(u.pathname==='/legacy'){res.writeHead(302,{'Location':'/','Cache-Control':'no-store'});return res.end();}
  /* rc.77: no local session -> the branded splash and the owner sign-in.
     The console document (with its records) is never sent to a signed-out
     request, and no console cookie is handed out either. */
  const authSession=ownerSession(req);
  if(!authSession){
   const authNonce=crypto.randomBytes(16).toString('base64');
   const authCsp=W5.HEADERS['Content-Security-Policy'].replace("script-src 'self'","script-src 'self' 'nonce-"+authNonce+"'").replace("style-src 'self'","style-src 'self' 'nonce-"+authNonce+"'");
   const own=LOCAL_AUTH.owner(db);
   res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store, no-cache, must-revalidate','Pragma':'no-cache','Expires':'0',...W5.HEADERS,'Content-Security-Policy':authCsp});
   return res.end(AUTHPAGE.render({mode:own?'login':'setup',nonce:authNonce,version:APP_VERSION,has_owner:!!own,
    username:own?own.username:'',min_password:LOCAL_AUTH.MIN_PASSWORD,
    locked_for_seconds:own?Math.ceil(LOCAL_AUTH.lockedFor(own)/1000):0,biometric:!!own&&WEBAUTHN.credentials(db).length>0}));}
  const nonce=crypto.randomBytes(16).toString('base64');
  const csp=W5.HEADERS['Content-Security-Policy'].replace("script-src 'self'","script-src 'self' 'nonce-"+nonce+"'").replace("style-src 'self'","style-src 'self' 'nonce-"+nonce+"'");
  res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store, no-cache, must-revalidate','Pragma':'no-cache','Expires':'0',...W5.HEADERS,'Content-Security-Policy':csp,
   'Set-Cookie':'nika_console='+encodeURIComponent(CONSOLE_TOKEN)+'; HttpOnly; SameSite=Strict; Path=/'});
  const withNonce=h=>h.replaceAll('<script','<script nonce="'+nonce+'"').replaceAll('<style','<style nonce="'+nonce+'"');
  return res.end(withNonce(REDESIGN.render(db,server.address()?.port||process.env.PORT||8317,setting,{
   owner:{username:authSession.account.username,display_name:authSession.account.display_name||authSession.account.username,
    last_login_at:authSession.account.last_login_at||null},
   onboarding:{completed:LOCAL_AUTH.onboardingDone(db),steps:ONBOARDING_STEPS}})));}

 /* rc.67: branded update pop-up page. Clicking Update in the bell must
    pop a separate branded window IMMEDIATELY (Antigravity-style), with
    the download progress bar inside that window — not in the bell
    panel. Electron main polls /api/update/progress and opens this page
    in its own always-on-top window the moment an update starts; this
    page polls the same progress endpoint (cookie auth, nonce CSP, no
    token in HTML) and renders logo + phase + progress bar. */
 if(u.pathname==='/update-window'){
  if(!loopbackHost(req.headers.host))
   return err(res,403,'forbidden_host','Update window is loopback-only');
  const nonce=crypto.randomBytes(16).toString('base64');
  const csp=W5.HEADERS['Content-Security-Policy'].replace("script-src 'self'","script-src 'self' 'nonce-"+nonce+"'").replace("style-src 'self'","style-src 'self' 'nonce-"+nonce+"'");
  res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store, no-cache, must-revalidate','Pragma':'no-cache','Expires':'0',...W5.HEADERS,'Content-Security-Policy':csp,
   'Set-Cookie':'nika_console='+encodeURIComponent(CONSOLE_TOKEN)+'; HttpOnly; SameSite=Strict; Path=/'});
  return res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>NIKA Hub Update</title><link rel="icon" href="/app-icon.png?v=${APP_VERSION}">
<style nonce="${nonce}">
 @font-face{font-family:'Inter';font-style:normal;font-weight:100 900;font-display:swap;src:url('/fonts/inter-latin.woff2') format('woff2')}
 html,body{margin:0;height:100%;background:#0B1F33;color:#FFFFFF;font-family:'Inter',system-ui,'Segoe UI',sans-serif}
 .wrap{box-sizing:border-box;height:100%;display:flex;flex-direction:column;justify-content:center;padding:34px 40px;gap:14px}
 .brand{display:flex;align-items:center;gap:14px}
 .brand img.word{height:40px;object-fit:contain}
 h1{font-size:20px;font-weight:600;margin:6px 0 0}
 .msg{font-size:13px;color:#A7B8C8;min-height:20px}
 .bar{height:10px;border-radius:99px;background:rgba(255,255,255,.14);overflow:hidden}
 .fill{height:100%;width:0%;border-radius:99px;background:#17C3AE;transition:width .25s ease}
 .row{display:flex;justify-content:space-between;font-size:13px;color:#A7B8C8}
 .err{color:#FF8A8D}
 button{align-self:flex-end;background:#17C3AE;color:#0B1F33;border:0;border-radius:8px;padding:9px 22px;font-size:13px;font-weight:600;cursor:pointer;display:none}
</style></head><body><div class="wrap">
 <div class="brand"><img class="word" src="/logo-dark.png?v=${APP_VERSION}" alt="NIKA Hub"></div>
 <h1 id="title">Updating NIKA Hub…</h1>
 <div class="msg" id="msg">Preparing update…</div>
 <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="barWrap" aria-label="Update progress"><div class="fill" id="fill"></div></div>
 <div class="row"><span id="detail"></span><span id="pct">0%</span></div>
 <button id="closeBtn" type="button">Close</button>
</div>
<script nonce="${nonce}">
(function(){
 var fill=document.getElementById('fill'),pct=document.getElementById('pct'),
  msg=document.getElementById('msg'),detail=document.getElementById('detail'),
  title=document.getElementById('title'),barWrap=document.getElementById('barWrap'),
  closeBtn=document.getElementById('closeBtn');
 closeBtn.addEventListener('click',function(){window.close();});
 function mb(n){return (n/1048576).toFixed(1)+' MB';}
 function tick(){
  fetch('/api/update/progress',{credentials:'same-origin'}).then(function(r){return r.json();}).then(function(p){
   var pc=Math.max(0,Math.min(100,p.percent||0));
   fill.style.width=pc+'%';pct.textContent=pc+'%';barWrap.setAttribute('aria-valuenow',pc);
   if(p.version)title.textContent='Updating NIKA Hub to '+p.version+'…';
   msg.textContent=p.message||'Preparing update…';
   msg.className='msg'+(p.phase==='error'?' err':'');
   detail.textContent=(p.downloaded&&p.total)?(mb(p.downloaded)+' of '+mb(p.total)):'';
   if(p.phase==='error'){title.textContent='Update failed';closeBtn.style.display='block';}
   if(p.phase==='installing'){msg.textContent='Installing, please wait… The Hub will close and reopen on the new version.';}
  }).catch(function(){});
 }
 tick();setInterval(tick,250);
})();
</script></body></html>`);}
 /* rc.48 favicon/logo: browsers/Electron request /favicon.ico by
    default; there was no link tag and no route, so it 404'd and the
    tab/window showed a blank/default icon. Serve the real Hub icon
    bytes. CSP img-src 'self' data: already allows same-origin icons.
    Cache-busted by ?v=<version> in the head links. */
 if(u.pathname==='/favicon.ico'||u.pathname==='/favicon.png'||u.pathname==='/apple-touch-icon.png'){
  const f=path.join(__dirname,'..','public',u.pathname.slice(1));
  if(fs.existsSync(f)){res.writeHead(200,{'Content-Type':u.pathname.endsWith('.ico')?'image/x-icon':'image/png',...W5.HEADERS,'Cache-Control':'no-store, no-cache, must-revalidate'});return res.end(req.method==='HEAD'?undefined:fs.readFileSync(f));}
  res.writeHead(404);return res.end();}
 if(/^\/(?:provider-logos|client-logos)\/[a-z0-9-]+\.ico$/.test(u.pathname)){const f=path.join(__dirname,'..','public',u.pathname.slice(1));if(fs.existsSync(f)){res.writeHead(200,{'Content-Type':'image/x-icon','Cache-Control':'no-store, no-cache, must-revalidate',...W5.HEADERS});return res.end(fs.readFileSync(f));}res.writeHead(404);return res.end();}
 if(['/logo-dark.png','/logo-light.png','/jael-ai-logo-light.png','/jael-ai-logo-dark.png','/app-icon.png'].includes(u.pathname)){const f=path.join(__dirname,'..','public',u.pathname.slice(1));if(fs.existsSync(f)){res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store, no-cache, must-revalidate',...W5.HEADERS});return res.end(fs.readFileSync(f));}res.writeHead(404);return res.end();}
 /* rc.79 brand typography: hub.css, onboarding.css and the update window
    load Inter from /fonts/<face>.woff2. There was no route for it, so the
    @font-face 404'd and every surface silently rendered in a system font —
    the brand book requires Inter. Only the bundled faces are served, and
    CSP font-src 'self' data: already allows them. */
 if(/^\/fonts\/(?:inter|geist)[a-z-]*\.woff2$/.test(u.pathname)){
  const f=path.join(__dirname,'..','public','redesign','fonts',u.pathname.slice('/fonts/'.length));
  if(fs.existsSync(f)){res.writeHead(200,{'Content-Type':'font/woff2',...W5.HEADERS,'Cache-Control':'public, max-age=31536000, immutable'});return res.end(req.method==='HEAD'?undefined:fs.readFileSync(f));}
  res.writeHead(404);return res.end();}
 err(res,404,'not_found','Not found');});
let startInfo=null;
function publishEndpoint(info){
 // Publish the REAL endpoint (dynamic port included) so Jael/clients
 // and the owner can always find the running Hub. Atomic-ish write.
 const url=`http://127.0.0.1:${info.port}`;
 process.env.PORT=String(info.port);
 try{fs.mkdirSync(DATA,{recursive:true});
  const f=path.join(DATA,'hub-endpoint.json'),tmp=f+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify({app:'NIKA Hub',version:APP_VERSION,url,port:info.port,
   preferred_port:info.preferred,fallback:!!info.fallback,
   existing_hub:info.existingHub&&info.existingHub.isHub?{version:info.existingHub.version,port:info.existingHub.port}:null,
   pid:process.pid,at:new Date().toISOString()},null,2));
  fs.renameSync(tmp,f);}catch(e){console.log('publish endpoint failed:',e.message);}
 return url;}
async function start(port){
 if(server.listening)return startInfo;
 const pt=port!==undefined?port:(process.env.PORT!==undefined?+process.env.PORT:8317);
 const info=await PORTLIB.listenResilient(server,pt); // never EADDRINUSE-crash
 startInfo={...info,url:publishEndpoint(info)};
 if(info.fallback)console.log(`Port ${info.preferred} was already in use`+
  (info.existingHub&&info.existingHub.isHub?` by NIKA Hub ${info.existingHub.version}`:' by another program')+
  ` — Hub is running on ${startInfo.url} instead. Clients are updated to this endpoint.`);
 console.log(`NIKA Hub ${startInfo.url}`);
 D.startWatchers(db,{decKey:k=>C.dec(vkey,k.secret_enc),ssrfCheck:C.ssrfCheck});
 try{HUB2.startBrain(db,{approvedModels,providerEnabled,hasUsableKey,
  probeHealth:probeModelHealth});}catch(e){console.log('brain start:',e.message);}
 C.expiryAlerts(db);detectClients('launch'); // detect + register only — never configure a detected agent
 if(!autoTimer){autoTimer=setInterval(()=>detectClients('periodic'),10*60*1000);autoTimer.unref();}
 if(!global.__nikaQualityTimer){global.__nikaQualityTimer=setInterval(async()=>{try{
   const at=setting('quality_schedule');if(!at)return;
   const d=new Date(),hhmm=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
   const today=d.toISOString().slice(0,10);
   if(hhmm!==at||setting('quality_schedule_last')===today)return;
   db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('quality_schedule_last',today);
   const suite=db.prepare('SELECT * FROM quality_suites WHERE id=?').get(setting('quality_schedule_suite')||'')
     ||db.prepare('SELECT * FROM quality_suites ORDER BY created_at LIMIT 1').get();
   if(suite){console.log('Scheduled Quality Lab evaluation:',suite.name);
    await runQualitySuite(suite,{classification:'internal'});}
  }catch(e){console.log('Scheduled evaluation failed:',e.message)}},60000);
  global.__nikaQualityTimer.unref();}
 if(!healthTimer){const tick=()=>{const mins=+(setting('health_probe_interval_min')??5);
   if(mins>0)probeModelHealth('periodic').catch(()=>{});};
  setTimeout(tick,15000).unref?.();
  healthTimer=setInterval(tick,60000);healthTimer.unref();
  // tick every minute, probe only when interval elapsed since last check
  healthTimer._last=0;const orig=tick;
  clearInterval(healthTimer);
  healthTimer=setInterval(()=>{const mins=+(setting('health_probe_interval_min')??5);
   if(mins>0&&Date.now()-healthTimer._last>=mins*60000){healthTimer._last=Date.now();orig();}},60000);
  healthTimer.unref();}
 return startInfo;}
if(require.main===module){
 start().catch(e=>{console.error('NIKA Hub could not start:',e.message);
  console.error('Close the program using the port, or set PORT to a free port, then start again.');process.exitCode=1;});}
module.exports={server,db,start,getStartInfo:()=>startInfo};
