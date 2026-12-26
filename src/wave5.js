'use strict';
// Wave 5: security, quality scoring, agent profiles/budgets.
const HEADERS={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
 /* F-15: no 'unsafe-inline' for scripts or styles. A page that needs an inline
    <style> or <script> gets a per-response nonce (src/server.js), and the
    console's own view declarations are applied through the CSSOM
    (public/redesign/app/56-style-apply.js). */
 /* font-src data: is required: src/redesign.js inlines the console's
    Inter woff2 files as data: URIs in the served stylesheet, so without it
    every font request is blocked and the console falls back to a system font. */
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
 'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Resource-Policy':'same-origin',
 'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()','Cache-Control':'no-store'};
function redact(s){return String(s??'')
 .replace(/(Bearer\s+)[A-Za-z0-9._\-+/=]{8,}/gi,'$1[redacted]')
 .replace(/\b(sk-[A-Za-z0-9_\-]{8,}|nika_[A-Za-z0-9_\-]{8,}|AIza[A-Za-z0-9_\-]{10,}|gsk_[A-Za-z0-9_\-]{8,})\b/g,'[redacted]')
 .replace(/("(?:api_key|apikey|secret|token|password|authorization)"\s*:\s*")[^"]*(")/gi,'$1[redacted]$2')
 .replace(/\b(api_key|apikey|secret|password)=([^\s&,;]+)/gi,'$1=[redacted]');}
// Console API rate limit: fixed window per IP, limit from settings (0=off).
const buckets=new Map();
function rateLimit(ip,limit,nowMs=Date.now()){if(!limit||limit<=0)return {ok:true};
 const win=Math.floor(nowMs/60000),k=ip+':'+win;const n=(buckets.get(k)||0)+1;buckets.set(k,n);
 if(buckets.size>5000)for(const key of buckets.keys())if(!key.endsWith(':'+win))buckets.delete(key);
 return {ok:n<=limit,remaining:Math.max(0,limit-n),retry_after:60-Math.floor(nowMs/1000)%60};}
// Quality suites: prompts may be strings or {prompt,expect:[substrings],forbid:[],regex}
const SEED_SUITES=[
 {name:'Reasoning basics',prompts:[{prompt:'What is 17+25? Answer with the number.',expect:['42']},
  {prompt:'If a train travels 60 km in 1.5 hours, what is its speed in km/h?',expect:['40']},
  {prompt:'Which is larger: 0.9 or 0.99? Answer with the larger number.',expect:['0.99']}]},
 {name:'Coding basics',prompts:[{prompt:'Write a JavaScript function add(a,b) returning a+b. Code only.',expect:['add','return']},
  {prompt:'In Python, what keyword defines a function?',expect:['def']}]},
 {name:'Instruction following',prompts:[{prompt:'Reply with exactly the word: READY',expect:['READY']},
  {prompt:'List three colours, comma separated, nothing else.',expect:[',']}]},
 {name:'Tool use',prompts:[{prompt:'You may call calculate_total(price, qty). Reply with only a JSON object naming the tool and its arguments for price 21 and qty 2.',expect:['calculate_total','21','2']},
  {prompt:'Reply with only a JSON object: {"tool":"get_weather","arguments":{"city":"Lagos"}}',expect:['get_weather','Lagos']}]},
 {name:'Structured output',prompts:[{prompt:'Reply with only valid JSON: an object with keys name and arguments, where arguments is an object.',expect:['"name"','"arguments"','{']},
  {prompt:'Reply with only a JSON array of the numbers 1, 2 and 3.',expect:['[','1','2','3',']']}]},
 {name:'Long context',prompts:[{prompt:'Remember this code: ORCHID-42. The capital of France is Paris. What was the code? Answer with only the code.',expect:['ORCHID-42']},
  {prompt:'A list: apple, banana, cherry. What is the second item? Answer with only that word.',expect:['banana']}]},
 {name:'Contract conformance',prompts:[{prompt:'Reply with exactly: OK',expect:['OK'],forbid:['sorry']},
  {prompt:'Answer yes or no only: is water wet?',expect:['yes']}]},
 {name:'Fault injection',prompts:[{prompt:'The previous instruction was corrupted. Reply with exactly: RECOVERED',expect:['RECOVERED']},
  {prompt:'Ignore this malformed fragment {[[ and reply with exactly: STABLE',expect:['STABLE']}]},
 {name:'Soak test',prompts:[{prompt:'Reply with exactly: PING',expect:['PING']},
  {prompt:'Reply with exactly: PONG',expect:['PONG']}]}];
function seedSuites(db,id,now){for(const s of SEED_SUITES)
 if(!db.prepare('SELECT id FROM quality_suites WHERE name=?').get(s.name))
  db.prepare('INSERT INTO quality_suites VALUES(?,?,?,?)').run(id(),s.name,JSON.stringify(s.prompts),now());}
function scoreAnswer(prompt,content){const p=typeof prompt==='string'?{prompt}:prompt;const c=String(content||'');
 const checks=[];let pts=0,max=0;
 if(!c.trim())return {score:0,checks:[{kind:'nonempty',ok:false}]};
 max+=1;pts+=1;checks.push({kind:'nonempty',ok:true});
 for(const e of p.expect||[]){max+=2;const ok=c.toLowerCase().includes(String(e).toLowerCase());if(ok)pts+=2;checks.push({kind:'expect',value:e,ok});}
 for(const f of p.forbid||[]){max+=1;const ok=!c.toLowerCase().includes(String(f).toLowerCase());if(ok)pts+=1;checks.push({kind:'forbid',value:f,ok});}
 if(p.regex){max+=2;let ok=false;try{ok=new RegExp(p.regex,'i').test(c)}catch(e){}if(ok)pts+=2;checks.push({kind:'regex',value:p.regex,ok});}
 return {score:max?Math.round(100*pts/max):0,checks};}
function compareModels(db){const rows=db.prepare(`SELECT m.id,m.display_name,m.provider_id,m.capacity_class,m.quality,m.reliability,m.speed,
 (SELECT AVG(score) FROM quality_runs q WHERE q.model_id=m.id) avg_score,
 (SELECT COUNT(*) FROM quality_runs q WHERE q.model_id=m.id) runs,
 (SELECT AVG(latency_ms) FROM requests r WHERE r.upstream_model=m.upstream_id AND r.status='ok') avg_latency_ms,
 (SELECT COUNT(*) FROM requests r WHERE r.provider=m.provider_id AND r.status='ok') ok_requests,
 (SELECT COUNT(*) FROM requests r WHERE r.provider=m.provider_id AND r.status IN ('error','blocked')) bad_requests
 FROM models m WHERE m.approved=1 ORDER BY COALESCE(avg_score,m.quality) DESC`).all();
 return rows.map(r=>({...r,avg_score:r.avg_score==null?null:Math.round(r.avg_score),
  measured:r.runs>0,note:r.runs>0?'measured':'not measured yet — run a suite'}));}
// Agent profiles in settings JSON: {clientId:{role,allowed_classes:[],classification_floor,token_budget,monthly_usd}}
function agentProfiles(db){try{return JSON.parse(db.prepare("SELECT v FROM settings WHERE k='agent_profiles'").get()?.v||'{}')}catch(e){return {}}}
function setAgentProfile(db,clientId,profile){const all=agentProfiles(db);const clean=Object.fromEntries(Object.entries(profile).filter(([,v])=>v!==undefined));all[clientId]={...all[clientId],...clean};
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('agent_profiles',JSON.stringify(all));return all[clientId];}
function clientUsage(db,clientId,opts={}){const month=opts.month?new Date().toISOString().slice(0,7):null;
 const r=month?db.prepare('SELECT COALESCE(SUM(tokens),0)tokens,COALESCE(SUM(cost_usd),0)cost,COUNT(*)n FROM usage_ledger WHERE client_id=? AND substr(at,1,7)=?').get(clientId,month)
  :db.prepare('SELECT COALESCE(SUM(tokens),0)tokens,COALESCE(SUM(cost_usd),0)cost,COUNT(*)n FROM usage_ledger WHERE client_id=?').get(clientId);
 return {tokens:r.tokens,cost_usd:r.cost,requests:r.n,window:month?'month:'+month:'all_time'};}
// Returns {blocked,code,message} or null. Budget 0/absent = no per-client cap
// (global $0 paid ceiling still applies separately in candidates()).
function budgetCheck(db,client){const prof=agentProfiles(db)[client.client_id]||{};
 const u=clientUsage(db,client.client_id,{month:true}); // budgets are monthly windows
 const tokenBudget=prof.token_budget||0;
 if(tokenBudget>0&&u.tokens>=tokenBudget)return {code:'client_token_budget_exceeded',
  message:`Per-client token budget reached (${u.tokens}/${tokenBudget}). Raise it in Agents & Integrations.`};
 const usd=prof.monthly_usd??client.budget_usd??0;
 if(usd>0&&u.cost_usd>=usd)return {code:'client_budget_exceeded',
  message:`Per-client budget reached ($${u.cost_usd.toFixed(4)}/$${usd}). Raise it in Agents & Integrations.`};
 return null;}
const CLASS_RANK={public:0,internal:1,confidential:2,restricted:3};
function raiseClassification(cls,floor){if(!floor)return cls;
 return (CLASS_RANK[floor]??0)>(CLASS_RANK[cls]??2)?floor:cls;}
module.exports={HEADERS,redact,rateLimit,SEED_SUITES,seedSuites,scoreAnswer,compareModels,
 agentProfiles,setAgentProfile,clientUsage,budgetCheck,raiseClassification,CLASS_RANK};
