'use strict';
const crypto=require('crypto'),fs=require('fs'),path=require('path'),dns=require('dns').promises;
const GW=require('./gateway');
function vaultKey(dir){const f=path.join(dir,'vault.key');if(fs.existsSync(f))return Buffer.from(fs.readFileSync(f,'utf8'),'hex');const k=crypto.randomBytes(32);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(f,k.toString('hex'),{mode:0o600});return k;}
function enc(key,plain){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);const e=Buffer.concat([c.update(plain,'utf8'),c.final()]);return [iv,c.getAuthTag(),e].map(b=>b.toString('base64')).join('.');}
function dec(key,s){const [iv,tag,e]=s.split('.').map(x=>Buffer.from(x,'base64'));const d=crypto.createDecipheriv('aes-256-gcm',key,iv);d.setAuthTag(tag);return Buffer.concat([d.update(e),d.final()]).toString('utf8');}
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const CLASSES=['public','internal','confidential','restricted'];
// Local detection rules (shared classifier): content is scanned on this
// machine only; a match can only RAISE the classification, never lower
// it. Every rule has a stable ID for the redacted trace; matched values
// are never returned, logged or reported -- only rule, part, canonical
// message/content-block indices and count.
const FILE_EXT_TLDS=new Set(['png','jpg','jpeg','gif','svg','webp','ico','bmp','tif','tiff','pdf','txt','md','json','js','ts','mjs','cjs','css','html','htm','zip','tar','gz','mp3','mp4','wav','mov','doc','docx','xls','xlsx','ppt','pptx','csv','log','db','sqlite','exe','dll','so','dylib','py','rb','go','rs','java','sh','yml','yaml','toml','xml']);
function countEmails(text){
 const re=/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
 let n=0,m;
 while((m=re.exec(text))){
  const addr=m[0],at=addr.lastIndexOf('@');
  const local=addr.slice(0,at),domain=addr.slice(at+1).toLowerCase();
  if(local.startsWith('.')||local.endsWith('.')||local.includes('..'))continue;
  const labels=domain.split('.');
  if(labels.some(l=>!l||l.startsWith('-')||l.endsWith('-')))continue;
  const tld=labels[labels.length-1];
  if(FILE_EXT_TLDS.has(tld))continue; // icon@2x.png and friends: file names
  // Package versions: pkg@1.0.0-rc.70, react@18.3.1-beta.next -- the part
  // after @ is a version number, not a mail domain.
  if(/^\d+(?:\.\d+)+(?:[-.][A-Za-z0-9.-]*)?$/.test(domain))continue;
  if(/^\d+$/.test(labels[0])&&/^\d/.test(labels[1]||''))continue;
  n++;}
 return n;}
const PLACEHOLDER_VALUES=new Set(['string','number','boolean','object','array','null','undefined','example','placeholder','redacted','required','optional','true','false','password','api_key','apikey','token','secret','your_api_key','your-api-key','your_password','changeme','none','n/a','missing','invalid','incorrect','expired','field','policy','manager','reset','protection','authentication','credentials','credential','value','values','key','keys','here','this','that','with','from','your','mine','the','and','for','not','set','get','use','using','used','enter','provide','provided','prompt','input','output','header','headers','variable','environment','config','configuration','settings','setting','await','return','function','async','new','typeof','void','delete','instanceof','prompt(']);
// rc.73: type annotations are not credentials. `password: str`,
// `access_token: bytes`, `api_key: SecretStr` and `secret: str = env[...]`
// are declarations a coding agent reads in ordinary source code; the value
// is a type name, so no literal credential is present. Genuine labelled
// literals (`password: q7`, `api_key: sk-...`) still count.
const TYPE_NAMES=new Set(['str','int','bool','float','bytes','bytearray','dict','list','set','tuple','frozenset','complex','decimal','any','unknown','never','void','char','long','short','double','bigint','symbol','json','uuid','guid','buffer','secretstr','secretbytes','datetime','timestamp','duration']);
function isPlaceholderValue(v){
 const low=v.toLowerCase();
 if(PLACEHOLDER_VALUES.has(low))return true;
 if(TYPE_NAMES.has(low))return true;
 if(/^(?:x{2,}|\*{2,}|\.{2,}|-{2,}|_{2,}|<[^>]*>|\{\{.*\}\}|\$\{.*\}|%[^%]+%|your[-_]|example[-_]?|placeholder|redacted|insert[-_]|replace[-_]|todo\b|tbd\b)/i.test(v))return true;
 if(/^(?:string|number|boolean|object|array)(?:\[\])?$/.test(low))return true;
 return false;}
function isCodeReference(v){
 // req.body.password, process.env.OPENAI_API_KEY, config.apiKey,
 // getSecret(), env['API_KEY'] -- references, not literal values.
 if(/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/.test(v))return true;
 if(/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\([^)]*\)$/.test(v))return true;
 if(/^[A-Za-z_$][\w$]*\[[^\]]+\]$/.test(v))return true;
 if(/^\$\{[^}]*\}$/.test(v))return true;
 return false;}
function labelledSecretCount(text){
 // Labelled secrets require a literal value: api_key/password (and the
 // token/secret labels) followed by : or = or "is" and an actual value,
 // unquoted or in single/double quotes, including JSON-like text.
 // Bare labels, type names, placeholders and code references do not
 // count; a plausible assignment value counts even when unsure.
 const re=/(?<![\w$.])\\?["']?(?:[A-Za-z][A-Za-z0-9]*_)?(api[_-]?key|password|passwd|access[_-]?token|auth[_-]?token|secret)\\?["']?\s*(:|=|\bis\b)\s*/gi;
 let n=0,m;
 while((m=re.exec(text))){
  const rest=text.slice(re.lastIndex);
  let value=null,quoted=false;
  const q=rest.match(/^\\?(["'])(.*?)(?:\\?\1|$)/s);
  if(q&&(rest.startsWith(q[1])||rest.startsWith('\\'+q[1]))){
   value=q[2];quoted=true;}
  else{
   const u=rest.match(/^[^\s"',}\];]+/);
   if(u)value=u[0].replace(/[.,;:)]+$/,'');}
  if(value===null||value==='')continue;
  if(!quoted&&(value.startsWith('{')||value.startsWith('[')))continue;
  if(isPlaceholderValue(value))continue;
  if(isCodeReference(value))continue;
  // No minimum length: a 1-2 character literal is a plausible credential
  // (quoted or unquoted) and counts. One narrow prose guard: the weak
  // "is" separator followed by an article/function word is a sentence
  // ("password is a requirement"), not an assignment.
  if(!quoted&&/^is$/i.test(m[2])&&
   /^(?:a|an|the|to|for|in|on|of|at|by|or|and|if|it|as)$/i.test(value))continue;
  n++;}
 return n;}
const countRe=(text,re)=>(String(text).match(re)||[]).length;
const RULES=[
 {id:'pii.email',kind:'pii',label:'PII (emails, phones, IDs)',level:'confidential',max:20,
  find:t=>countEmails(t)},
 {id:'pii.account_number',kind:'pii',label:'PII (emails, phones, IDs)',level:'confidential',max:20,
  find:t=>countRe(t,/account(?:\s*number)?\s*[:#]?\s*[0-9][0-9-]{4,}/gi)},
 {id:'pii.phone',kind:'pii',label:'PII (emails, phones, IDs)',level:'confidential',max:20,
  find:t=>countRe(t,/(?:\+\d[\s-]?){10,14}\d|\b\d{3}[- ]\d{3,4}[- ]\d{4}\b/g)},
 {id:'secrets.private_key',kind:'secrets',label:'Secrets (keys, tokens)',level:'restricted',max:10,
  find:t=>countRe(t,/-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/g)},
 {id:'secrets.bearer_token',kind:'secrets',label:'Secrets (keys, tokens)',level:'restricted',max:10,
  find:t=>countRe(t,/\bbearer\s+[A-Za-z0-9][A-Za-z0-9._~+\/-]{15,}={0,2}/gi)},
 {id:'secrets.provider_key',kind:'secrets',label:'Secrets (keys, tokens)',level:'restricted',max:10,
  // \b before sk-: task-classification-rules must not match.
  find:t=>countRe(t,/\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})/g)},
 {id:'secrets.labelled_value',kind:'secrets',label:'Secrets (keys, tokens)',level:'restricted',max:10,
  find:t=>labelledSecretCount(t)},
 // rc.58: bare topic words (invoice, salary, patient...) are ordinary
 // conversation, not sensitive data. Financial/health raise only with
 // sensitive context: a value, account/card number, or personal record.
 {id:'financial.sensitive_context',kind:'financial',label:'Financial terms',level:'confidential',max:20,
  find:t=>countRe(t,/\b(?:bank account|iban|credit card)\b[^\n]{0,24}\d|\b(?:invoice|salary|payment due)\b[^\n]{0,24}(?:[$\u00a3\u20ac\u20a6]\s?\d|\d[\d,]*\.?\d*\s?(?:usd|ngn|eur|gbp|dollars?|naira))|\bmy (?:salary|bank account|credit card|iban)\b[^\n]{0,24}\d/gi)},
 {id:'health.sensitive_context',kind:'health',label:'Health information',level:'confidential',max:20,
  find:t=>countRe(t,/\b(?:medical record|prescription)\b[^\n]{0,24}(?:for|of|:)\s*\w|\b(?:diagnosis|blood pressure)\b[^\n]{0,24}(?:\b(?:is|was)\b|:)\s*[\w\d]|\bpatient\b[^\n]{0,16}(?:name|id|record)\b/gi)}];
const DETECTORS=[...new Map(RULES.map(r=>[r.kind,
 {kind:r.kind,label:r.label,max:r.max,level:r.level}])).values()];
function ruleFindings(text,rules=RULES){
 const t=String(text||'');const out=[];
 for(const r of rules){const count=r.find(t);
  if(count>0)out.push({rule_id:r.id,kind:r.kind,level:r.level,count});}
 return out;}
function detectContent(bodyText=''){
 const rules=ruleFindings(bodyText);
 const byKind=new Map();
 for(const f of rules){
  const d=DETECTORS.find(x=>x.kind===f.kind);
  const cur=byKind.get(f.kind)||{kind:f.kind,label:d.label,level:f.level,count:0,max:d.max};
  cur.count=Math.min(cur.count+f.count,d.max);byKind.set(f.kind,cur);}
 const specifics=[];
 if(rules.some(f=>f.rule_id==='pii.email'))specifics.push('email');
 if(rules.some(f=>f.rule_id==='pii.account_number'))specifics.push('account number');
 if(rules.some(f=>f.kind==='secrets'))specifics.push('secret');
 if(rules.some(f=>f.kind==='financial'))specifics.push('financial term');
 if(rules.some(f=>f.kind==='health'))specifics.push('health term');
 return {matches:[...byKind.values()],specifics,rules};}
function normalizeClassification(declared){if(declared===null||declared===undefined||declared==='')return null;const v=String(declared).trim().toLowerCase().replace(/[\s-]+/g,'_');if(CLASSES.includes(v))return v;if(['local_only','localonly','private','secret','top_secret'].includes(v))return 'restricted';return 'confidential';}
function effectiveClassification(declared,bodyText=''){let c=normalizeClassification(declared)||'confidential';
 for(const m of detectContent(bodyText).matches)
  if(CLASSES.indexOf(m.level)>CLASSES.indexOf(c))c=m.level;
 return c;}
const localOnly=c=>c==='confidential'||c==='restricted';
// --- rc.57: separate inspection by request part ---------------------------
// System/developer instructions and tool definitions are client boilerplate:
// ordinary words (email, password, payment) and schema property names such
// as "password": {...} must NOT raise the class. Only a genuine credential
// (private key, bearer/provider key, labelled literal value) in those
// parts raises to restricted. User/assistant content, tool inputs and
// tool outputs keep the full shared rules above.
const SECRET_RULES=RULES.filter(r=>r.kind==='secrets');
function credentialFindings(text=''){return ruleFindings(text,SECRET_RULES);}
function credentialValuePresent(text=''){return credentialFindings(text).length>0;}
const BOILERPLATE_PARTS=new Set(['system','developer','tool_definitions']);
function partText(v){
 if(v===null||v===undefined)return '';
 if(typeof v==='string')return v;
 if(Array.isArray(v))return v.map(partText).join('\n');
 if(typeof v==='object'){
  if(typeof v.text==='string')return v.text;
  try{return JSON.stringify(v)}catch{return ''}}
 return String(v);}
function segmentsOf(value){
 if(value===null||value===undefined)return [];
 if(Array.isArray(value))return value.flatMap(segmentsOf);
 if(typeof value==='object'&&typeof value.text==='string'&&
    ('message_index' in value||'content_block_index' in value))
  return [{text:value.text,
   message_index:value.message_index??null,
   content_block_index:value.content_block_index??null}];
 const text=partText(value);
 return text?[{text,message_index:null,content_block_index:null}]:[];}
// Claude Desktop/Code inject client context (account email, git config,
// environment) into USER messages wrapped in <system-reminder> blocks.
// That is client boilerplate, not user-authored content: an email address
// there must not raise the whole request to confidential/local-only.
// Secrets inside a reminder still raise to restricted, and a genuine
// email typed outside any reminder still raises to confidential.
function splitReminders(text){
 const reminders=[];let rest='',last=0;
 const re=/<system-reminder>[\s\S]*?<\/system-reminder>/gi;let m;
 while((m=re.exec(text))){rest+=text.slice(last,m.index)+'\n';
  reminders.push(m[0]);last=m.index+m[0].length;}
 rest+=text.slice(last);
 return {rest,reminders};}
function inspectParts(parts={}){
 const findings=[];
 for(const [part,value] of Object.entries(parts||{})){
  for(const seg of segmentsOf(value)){
   if(!seg.text)continue;
   let found;
   if(BOILERPLATE_PARTS.has(part))found=credentialFindings(seg.text);
   else if(part==='user'||part==='assistant'){
    const {rest,reminders}=splitReminders(seg.text);
    found=[...ruleFindings(rest),
     ...reminders.flatMap(r=>credentialFindings(r))];}
   else found=ruleFindings(seg.text);
   for(const f of found)
    findings.push({part,kind:f.kind,level:f.level,rule_id:f.rule_id,
     message_index:seg.message_index,
     content_block_index:seg.content_block_index,count:f.count});}}
 return findings;}
function classifyRequest(declared,parts={}){
 // Explicit declaration is a floor, never downgraded; unrecognised labels
 // fail closed via normalizeClassification. Findings only raise.
 let c=normalizeClassification(declared)||'confidential';
 const findings=inspectParts(parts);
 for(const f of findings)
  if(CLASSES.indexOf(f.level)>CLASSES.indexOf(c))c=f.level;
 return {classification:c,findings};}
// Split a canonicalised request (gateway canonRequest output) into parts.
// Segments carry indices into the original canonical request:
// message_index = index in canon.messages, content_block_index = index
// of the content block within that message (tool calls follow content
// blocks). Tool definitions have no message: message_index null,
// content_block_index = tool index.
function requestParts(canon={}){
 const parts={system:[],developer:[],user:[],assistant:[],
  tool_definitions:[],tool_inputs:[],tool_outputs:[]};
 const seg=(part,text,mi,bi)=>{if(text)parts[part].push(
  {text,message_index:mi,content_block_index:bi});};
 (canon.messages||[]).forEach((m,mi)=>{
  if(!m)return;
  const role=String(m.role||'user').toLowerCase();
  const basePart=role==='system'?'system':role==='developer'?'developer'
   :(role==='tool'||role==='function')?'tool_outputs'
   :role==='assistant'?'assistant':'user';
  let blockCount=0;
  if(Array.isArray(m.content)){
   blockCount=m.content.length;
   m.content.forEach((block,bi)=>{
    if(!block||typeof block!=='object'){seg(basePart,partText(block),mi,bi);return;}
    if(block.type==='tool_result')seg('tool_outputs',partText(block.content??block),mi,bi);
    else if(block.type==='tool_use')
     seg('tool_inputs',partText(block.input??block.arguments??''),mi,bi);
    else seg(basePart,partText(block),mi,bi);});}
  else if(m.content){blockCount=1;seg(basePart,partText(m.content),mi,0);}
  (m.tool_calls||[]).forEach((tc,i)=>
   seg('tool_inputs',
    partText(tc.function?.arguments??tc.arguments??tc.input??''),
    mi,blockCount+i));
  if(m.function_call)
   seg('tool_inputs',partText(m.function_call.arguments||''),
    mi,blockCount+(m.tool_calls||[]).length);});
 (canon.tools||[]).forEach((tool,i)=>
  seg('tool_definitions',partText(tool),null,i));
 return parts;}

async function ssrfCheck(url,allowLocal=false){let u;try{u=new URL(url)}catch{throw new Error('invalid_url')}
 if(!['http:','https:'].includes(u.protocol))throw new Error('ssrf_blocked');
 const rawHost=u.hostname.replace(/^\[|\]$/g,'').toLowerCase();
 let host=rawHost;
 if(rawHost.startsWith('::ffff:')){
  const tail=rawHost.slice(7);
  const m=tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if(m){const hi=parseInt(m[1],16),lo=parseInt(m[2],16);
   host=`${hi>>8}.${hi&255}.${lo>>8}.${lo&255}`;}
  else host=tail;}
 const isMeta=host==='169.254.169.254'||/^169\.254\./.test(host);
 if(isMeta)throw new Error('ssrf_blocked_metadata');
 const isLoop=/^(127\.|0\.0\.0\.0$|::1$|localhost$)/.test(host);
 const isPriv=/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fc[0-9a-f]{2}:|fd[0-9a-f]{2}:|fe80:)/.test(host);
 const isNumericIp=/^(0x[0-9a-f]+|\d+)$/i.test(host);
 if(isNumericIp&&!allowLocal)throw new Error('ssrf_blocked_private');
 if((isLoop||isPriv)&&!allowLocal)throw new Error('ssrf_blocked_private');
 if(!isLoop&&!isPriv&&!/^\d+\.\d+\.\d+\.\d+$/.test(host)&&!host.includes(':')){try{const a=await dns.lookup(host);const addr=String(a.address||'').replace(/^::ffff:/i,'');if(/^(127\.|0\.0\.0\.0$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$)/.test(addr)&&!(allowLocal&&/^(127\.|::1$)/.test(addr)))throw new Error('ssrf_blocked_dns')}catch(e){if(e.message.startsWith('ssrf'))throw e}}
 return u;}
// Capacity ledger L1-L8: stock/flow typed, anti-double-count. Pools are
// deduped logically, expired pools and pools behind a disabled
// provider/key/model are excluded, and unknown quota/balance is reported
// as unknown (amount null when nothing is known) — never as 0.
function ledger(db){const nowMs=Date.now();
 const prov=new Map(db.prepare('SELECT id,enabled FROM providers').all().map(r=>[r.id,r]));
 const keys=new Map(db.prepare('SELECT id,enabled,expires_at FROM provider_keys').all().map(r=>[r.id,r]));
 const mods=new Map(db.prepare('SELECT id,approved,enabled FROM models').all().map(r=>[r.id,r]));
 const seen=new Set();const pools=[];
 for(const p of db.prepare('SELECT * FROM capacity_pools').all()){
  const dk=[p.provider_id,p.key_id||'',p.model_id||'',p.capacity_class,p.expires_at||'',p.reset_at||''].join('|');
  if(seen.has(dk))continue;seen.add(dk);
  if(p.expires_at&&Date.parse(p.expires_at)<nowMs)continue;
  const pr=prov.get(p.provider_id);if(pr&&!pr.enabled)continue;
  if(p.key_id){const k=keys.get(p.key_id);
   if(!k||!k.enabled||(k.expires_at&&Date.parse(k.expires_at)<nowMs))continue;}
  if(p.model_id){const m=mods.get(p.model_id);if(m&&(!m.approved||!m.enabled))continue;}
  pools.push(p);}
 const stock=(cls,field)=>{const ps=pools.filter(p=>p.capacity_class===cls);
  const known=ps.filter(p=>p[field]!==null&&p[field]!==undefined);
  const amount=known.reduce((a,p)=>a+(+p[field]||0),0);
  return {amount:known.length?amount:(ps.length?null:0),known_amount:amount,
   known_pools:known.length,unknown_pools:ps.length-known.length,
   unknown_count:ps.length-known.length};};
 const delivered=db.prepare("SELECT capacity_class,COALESCE(SUM(tokens),0)t FROM usage_ledger GROUP BY capacity_class").all();
 const d=c=>(delivered.find(x=>x.capacity_class===c)||{}).t||0;
 const cacheSaved=+(db.prepare("SELECT v FROM settings WHERE k='cache_tokens_saved'").get()?.v||0);
 const qev=kind=>db.prepare("SELECT COALESCE(SUM(amount),0)a,COUNT(*)n FROM quota_events WHERE kind=?").get(kind);
 const l1=stock('free','quota_tokens'),l3=stock('limited_time_paid','balance'),l4=stock('paid','balance');
 const l2=qev('no_cap_delivered'),l7=qev('expired');
 const lines=[
  {line:'L1',name:'Recurring free holdings',type:'stock',unit:'tokens/month',...l1},
  {line:'L2',name:'No-cap tail delivered',type:'flow',unit:'tokens delivered',amount:l2.a,events:l2.n},
  {line:'L3',name:'Limited-time paid holdings',type:'stock',unit:'USD balance',...l3},
  {line:'L4',name:'Paid holdings',type:'stock',unit:'USD balance',...l4},
  {line:'L5',name:'Local capacity',type:'stock',unit:'models',amount:db.prepare("SELECT COUNT(*)c FROM models m LEFT JOIN providers p ON p.id=m.provider_id WHERE m.capacity_class='local' AND m.approved=1 AND m.enabled=1 AND (p.id IS NULL OR p.enabled=1)").get().c},
  {line:'L6',name:'Cache/compression avoided',type:'cumulative',unit:'tokens avoided',amount:cacheSaved},
  {line:'L7',name:'Expired/wasted',type:'cumulative',unit:'tokens',amount:l7.a,events:l7.n},
  {line:'L8',name:'Total delivered',type:'cumulative',unit:'tokens delivered',amount:delivered.reduce((a,x)=>a+x.t,0)}];
 return {lines,note:'Holdings and delivered never summed; L8 is delivered only; L6 added to nothing. Expired/disabled/duplicate pools excluded; unknown quota is null/unknown_count, never 0.',pools:pools.length};}
function scoreModel(m,profile,nowMs=Date.now()){let s=(m.quality||50)*0.4+(m.speed||50)*0.2+(m.reliability||50)*0.3;
 const cls={free:30,limited_time_paid:25,local:15,paid:0}[GW.effectiveClass(m)]||0;s+=cls;
 if(profile==='auto:best')s+=(m.quality||50)*0.4;
 if(profile==='auto:private'&&GW.effectiveClass(m)==='local')s+=100;
 if(m.expires_at){const days=(Date.parse(m.expires_at)-nowMs)/864e5;if(days<7)s+=20;if(days<2)s+=20;}
 return s;}
function compress(text){return text.replace(/\s+/g,' ').trim();}
module.exports={vaultKey,enc,dec,hash,CLASSES,normalizeClassification,effectiveClassification,detectContent,credentialValuePresent,credentialFindings,CLASSIFIER_RULES:RULES.map(r=>r.id),inspectParts,classifyRequest,requestParts,DETECTORS:DETECTORS.map(({kind,label,max,level})=>({kind,label,max,level})),localOnly,ssrfCheck,ledger,scoreModel,compress};
// --- Wave 2: bandit (persisted), compression, expiry ---
function banditStats(db){try{return JSON.parse(db.prepare("SELECT v FROM settings WHERE k='bandit_stats'").get()?.v||'{}')}catch{return{}}}
function banditUpdate(db,modelId,ok,latencyMs){const s=banditStats(db);const m=s[modelId]||{a:1,b:1,n:0,lat:0};
 if(ok)m.a++;else m.b++;m.n++;m.lat=m.n?Math.round(m.lat+(latencyMs-m.lat)/m.n):latencyMs;s[modelId]=m;
 db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('bandit_stats',JSON.stringify(s));
 // reflect into model reliability (posterior mean) for dashboard truth
 db.prepare('UPDATE models SET reliability=? WHERE id=?').run(Math.round(100*m.a/(m.a+m.b)),modelId);
 return m;}
function banditScore(db,modelId){const m=banditStats(db)[modelId];if(!m||!m.n)return 0;
 const mean=m.a/(m.a+m.b);const ucb=Math.sqrt(2*Math.log(m.n+2)/(m.n)); // exploration bonus
 return (mean-0.5)*40+ucb*10-(m.lat>5000?5:0);}
function compressMessages(messages){let saved=0;const seen=new Set();
 const out=(messages||[]).map(m=>{if(typeof m.content!=='string')return m;
  let c=m.content.replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim();
  saved+=Math.max(0,Math.ceil((m.content.length-c.length)/4));return {...m,content:c};})
 .filter(m=>{if(m.role!=='system')return true;const k=hash(String(m.content));if(seen.has(k)){saved+=Math.ceil(String(m.content).length/4);return false}seen.add(k);return true;});
 return {messages:out,tokens_saved:saved};}
function expiryAlerts(db,nowMs=Date.now()){let made=0;
 const pools=db.prepare("SELECT * FROM capacity_pools WHERE expires_at IS NOT NULL").all();
 for(const p of pools){const days=(Date.parse(p.expires_at)-nowMs)/864e5;
  for(const t of [7,2,0])if(days<=t&&days>-1){const msg=`Capacity pool ${p.id} (${p.provider_id}/${p.capacity_class}) expires in ${Math.max(0,days).toFixed(1)}d — draw it or lose it`;
   if(!db.prepare('SELECT id FROM alerts WHERE kind=? AND message=?').get('expiry',msg)){
    db.prepare('INSERT INTO alerts VALUES(?,?,?,?,?,?)').run(require('crypto').randomUUID(),'expiry',msg,t===0?'critical':'warn',0,new Date().toISOString());made++;}
   if(days<=0&&p.quota_tokens>0&&!db.prepare("SELECT id FROM quota_events WHERE pool_id=? AND kind='expired'").get(p.id))
    db.prepare('INSERT INTO quota_events VALUES(?,?,?,?,?,?)').run(require('crypto').randomUUID(),p.id,'expired',p.quota_tokens,new Date().toISOString(),'pool expired with remaining quota (L7)');
   break;}}
 return made;}
module.exports.banditStats=banditStats;module.exports.banditUpdate=banditUpdate;
module.exports.banditScore=banditScore;module.exports.compressMessages=compressMessages;
module.exports.expiryAlerts=expiryAlerts;
