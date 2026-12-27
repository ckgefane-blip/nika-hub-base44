'use strict';
// Wave 4 helpers: circuit breaker (persisted), local-client detection,
// MCP tool definitions, Prometheus metrics, honest update check.
const fs=require('fs'),path=require('path'),os=require('os');
const AC=require('./autoclients');const PIN=require('./pinned');

// ---- Circuit breaker, persisted in settings (survives restart) ----
function circuits(db){try{return JSON.parse(db.prepare("SELECT v FROM settings WHERE k='circuit_state'").get()?.v||'{}')}catch{return{}}}
function saveCircuits(db,s){db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('circuit_state',JSON.stringify(s));}
function circuitOpen(db,provider,nowMs=Date.now()){const c=circuits(db)[provider];
 if(!c)return false;
 if(c.benched)return true; // owner-benched: routing skips until unbenched
 if(c.state!=='open')return false;
 if(nowMs>=c.opened_until)return false; // half-open: allow one probe through
 return true;}
function circuitRecord(db,provider,ok,opts={}){const s=circuits(db);const c=s[provider]||{failures:0,state:'closed',opened_until:0,last:null};
 const threshold=opts.threshold||3,cooldownMs=opts.cooldownMs||60000;
 if(ok){c.failures=0;c.state='closed';c.opened_until=0;c.opened_at=null;c.acknowledged_at=null;}
 else{c.failures++;if(c.failures>=threshold&&c.state!=='open'){c.state='open';c.opened_at=new Date().toISOString();c.opened_until=Date.now()+cooldownMs;c.acknowledged_at=null;}
  else if(c.state==='open'&&Date.now()>=c.opened_until){c.opened_until=Date.now()+cooldownMs;}}
 c.last=new Date().toISOString();s[provider]=c;saveCircuits(db,s);return c;}
function circuitReset(db,provider){const s=circuits(db);const c=s[provider];
 if(c&&c.benched){c.state='closed';c.failures=0;c.opened_until=0;c.opened_at=null;c.acknowledged_at=null;c.last=new Date().toISOString();s[provider]=c;saveCircuits(db,s);}
 else{delete s[provider];saveCircuits(db,s);}}
// Owner actions from Reliability Center (Page 12): force-open for a bounded
// cooldown, bench/unbench (routing skips a benched provider), acknowledge.
function circuitForceOpen(db,provider,minutes=15){const s=circuits(db);
 const c=s[provider]||{failures:0,state:'closed',opened_until:0,last:null};
 c.state='open';c.opened_at=new Date().toISOString();
 c.opened_until=Date.now()+Math.max(1,Math.min(1440,+minutes||15))*60000;
 c.acknowledged_at=null;c.forced=true;c.last=c.opened_at;s[provider]=c;saveCircuits(db,s);return c;}
function circuitBench(db,provider,benched){const s=circuits(db);
 const c=s[provider]||{failures:0,state:'closed',opened_until:0,last:null};
 c.benched=!!benched;c.benched_at=benched?new Date().toISOString():null;
 c.last=new Date().toISOString();s[provider]=c;saveCircuits(db,s);return c;}
function circuitAck(db,provider){const s=circuits(db);const c=s[provider];
 if(!c)return null;c.acknowledged_at=new Date().toISOString();s[provider]=c;saveCircuits(db,s);return c;}

// ---- Local Clients detection (config paths per OS; never writes) ----
// Paths are the documented config locations; detection = config file/dir
// exists or binary found on PATH. Version stays Unknown unless config states it.
function clientDefs(home,platform){return AC.clientDefs(home,platform).map(d=>({...d,paths:d.detect}));}
function detectClients(db){return AC.statusList(db).map(c=>({...c,note:c.detail}));}
// ---- MCP surface (basic tools; JSON-RPC 2.0 over HTTP POST /mcp) ----
const MCP_TOOLS=[
 {name:'nika_health',description:'Hub health, approved model count, degraded mode',inputSchema:{type:'object',properties:{}}},
 {name:'nika_models',description:'Owner-approved models grouped by capacity class (dropdown truth)',inputSchema:{type:'object',properties:{}}},
 {name:'nika_capacity',description:'Honest capacity ledger L1-L8',inputSchema:{type:'object',properties:{}}},
 {name:'nika_proposals',description:'Pending discovery proposals awaiting owner Add model',inputSchema:{type:'object',properties:{}}},
 {name:'nika_chat',description:'Chat via Hub routing (classification default confidential = local-only)',inputSchema:{type:'object',properties:{model:{type:'string'},prompt:{type:'string'},classification:{type:'string',enum:['public','internal','confidential','restricted']}},required:['prompt']}},
];

// ---- Prometheus metrics ----
function prometheus(db,approvedCount,ledgerLines){
 const esc=s=>String(s).replace(/["\\]/g,'');
 let out='# HELP nika_requests_total Requests by status\n# TYPE nika_requests_total counter\n';
 for(const r of db.prepare('SELECT status,COUNT(*)c FROM requests GROUP BY status').all())
  out+=`nika_requests_total{status="${esc(r.status)}"} ${r.c}\n`;
 out+='# HELP nika_tokens_delivered_total Tokens delivered by provider/class\n# TYPE nika_tokens_delivered_total counter\n';
 for(const r of db.prepare('SELECT provider,capacity_class,COALESCE(SUM(tokens),0)t FROM usage_ledger GROUP BY provider,capacity_class').all())
  out+=`nika_tokens_delivered_total{provider="${esc(r.provider)}",capacity_class="${esc(r.capacity_class)}"} ${r.t}\n`;
 out+='# HELP nika_attempts_total Upstream attempts by provider/status\n# TYPE nika_attempts_total counter\n';
 for(const r of db.prepare('SELECT provider,status,COUNT(*)c FROM request_attempts GROUP BY provider,status').all())
  out+=`nika_attempts_total{provider="${esc(r.provider)}",status="${esc(r.status)}"} ${r.c}\n`;
 const lat=db.prepare('SELECT latency_ms FROM requests WHERE latency_ms IS NOT NULL').all().map(r=>r.latency_ms);
 out+='# HELP nika_request_latency_ms Request latency histogram\n# TYPE nika_request_latency_ms histogram\n';
 for(const b of [50,100,250,500,1000,2500,5000,10000])
  out+=`nika_request_latency_ms_bucket{le="${b}"} ${lat.filter(x=>x<=b).length}\n`;
 out+=`nika_request_latency_ms_bucket{le="+Inf"} ${lat.length}\n`;
 out+=`nika_request_latency_ms_sum ${lat.reduce((a,b)=>a+b,0)}\nnika_request_latency_ms_count ${lat.length}\n`;
 out+='# HELP nika_models_approved Approved dropdown models\n# TYPE nika_models_approved gauge\n';
 out+=`nika_models_approved ${approvedCount}\n`;
 out+='# HELP nika_proposals_pending Discovery proposals awaiting owner\n# TYPE nika_proposals_pending gauge\n';
 out+=`nika_proposals_pending ${db.prepare("SELECT COUNT(*)c FROM discovery_proposals WHERE status='pending'").get().c}\n`;
 out+='# HELP nika_circuit_open 1 if provider circuit breaker open\n# TYPE nika_circuit_open gauge\n';
 const cs=circuits(db);
 for(const[p,c]of Object.entries(cs))out+=`nika_circuit_open{provider="${esc(p)}"} ${c.state==='open'&&Date.now()<c.opened_until?1:0}\n`;
 out+='# HELP nika_ledger_amount Capacity ledger line amount (typed in API; never summed here)\n# TYPE nika_ledger_amount gauge\n';
 for(const l of ledgerLines)if(l.amount!==null&&l.amount!==undefined)out+=`nika_ledger_amount{line="${l.line}",type="${l.type}"} ${l.amount}\n`;
 out+='# HELP nika_paid_ceiling_usd Owner paid ceiling (0 = never silent paid)\n# TYPE nika_paid_ceiling_usd gauge\n';
 out+=`nika_paid_ceiling_usd ${+(db.prepare("SELECT v FROM settings WHERE k='paid_ceiling_usd'").get()?.v||0)}\n`;
 return out;}

// ---- Auto-update check stub (honest: not configured unless owner sets URL) ----
function semverCmp(a,b){const pa=String(a).replace(/^v/,'').split('-')[0].split('.').map(Number);
 const pb=String(b).replace(/^v/,'').split('-')[0].split('.').map(Number);
 for(let i=0;i<3;i++){if((pa[i]||0)!==(pb[i]||0))return (pa[i]||0)-(pb[i]||0);}
 const ra=String(a).includes('-'),rb=String(b).includes('-');
 if(ra&&!rb)return -1;if(!ra&&rb)return 1;
 return String(a).localeCompare(String(b));}
async function checkUpdate(currentVersion,manifestUrl,fetchImpl=null){
 const url=manifestUrl||process.env.NIKA_UPDATE_URL;
 /* rc.111: pinned-IP fetch can fail behind proxy/VPN or IPv6-first DNS
    even though the feed is fine (owner: "Could not reach the update
    feed" while manifest served rc.110). Retry once, then fall back to
    a normal hostname fetch. Manifest trust is unchanged: https plus
    SHA-256 verification of the installer before anything installs. */
 const doFetch=fetchImpl||(async(u,opts)=>{
   try{return await PIN.pinnedFetch(u,{method:'GET',...opts},/127\.0\.0\.1|localhost/.test(String(u)));}
   catch(e){const r=await fetch(u,{method:'GET',redirect:'follow',signal:opts&&opts.signal,headers:{'user-agent':'NIKA-Hub-update-check'}});
     return r;}});
 if(!url)return {status:'not_set',current:currentVersion,
  message:'No update feed is set yet. To enable update checks: open Settings & System, paste your update manifest URL (a small JSON file with version, download link and notes), click Save update feed, then Check for updates. Nothing is ever downloaded automatically.'};
 let lastErr=null;
 for(let attempt=0;attempt<2;attempt++){try{
  const r=await doFetch(url,{signal:AbortSignal.timeout(20000)});
  if(!r.ok)return {status:'check_failed',current:currentVersion,
   message:'Could not read the update feed (the server answered '+r.status+'). Check the URL in Settings & System and your connection, then try again.'};
  const j=await r.json();
  if(!j.version)return {status:'check_failed',current:currentVersion,
   message:'The update feed answered but has no version field. It must be JSON like {"version":"1.0.1","download_url":"https://…/setup.exe","notes":"…"}.'};
  const newer=semverCmp(j.version,currentVersion)>0;
  return {status:newer?'update_available':'up_to_date',current:currentVersion,latest:j.version,
   download_url:j.download_url||j.url||j.downloadUrl||null,notes:j.notes||'',sha256:j.sha256||null,size:j.size||null,
   message:newer?('A newer version is available: '+j.version+' (you have '+currentVersion+').'+(j.notes?'\n\n'+j.notes:'')+'\n\nDownload and install it when ready — your data is preserved.')
    :('You are up to date. Version '+currentVersion+' is the latest in the feed.')};
 }catch(e){lastErr=e;}}
 return {status:'check_failed',current:currentVersion,
  message:'Could not reach the update feed ('+((lastErr&&(lastErr.code||lastErr.message))||'network error')+'). Check the URL in Settings & System and your connection, then try again.'};}

module.exports={circuits,circuitOpen,circuitRecord,circuitReset,circuitForceOpen,circuitBench,circuitAck,clientDefs,detectClients,MCP_TOOLS,prometheus,checkUpdate,semverCmp};
