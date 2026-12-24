'use strict';
const {DatabaseSync}=require('node:sqlite');const fs=require('fs'),path=require('path'),crypto=require('crypto');
const TABLES=['providers','provider_keys','models','capacity_pools','quota_windows','quota_events','catalog_presets','discovery_proposals','clients','client_tokens','routing_profiles','fallback_chains','requests','request_attempts','usage_ledger','capacity_ledger','alerts','audit_log','health_events','quality_suites','quality_runs','settings','response_cache','sticky_sessions','paid_reservations','schema_version'];
function openDb(file){fs.mkdirSync(path.dirname(file),{recursive:true});const db=new DatabaseSync(file);db.exec('PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;');
db.exec(`CREATE TABLE IF NOT EXISTS schema_version(v INTEGER);
CREATE TABLE IF NOT EXISTS providers(id TEXT PRIMARY KEY,name TEXT,base_url TEXT,kind TEXT,enabled INTEGER DEFAULT 0,terms_reviewed INTEGER DEFAULT 0,created_at TEXT);
CREATE TABLE IF NOT EXISTS provider_keys(id TEXT PRIMARY KEY,provider_id TEXT,label TEXT,secret_enc TEXT,capacity_class TEXT,balance REAL,expires_at TEXT,enabled INTEGER DEFAULT 1,created_at TEXT);
CREATE TABLE IF NOT EXISTS models(id TEXT PRIMARY KEY,provider_id TEXT,upstream_id TEXT,display_name TEXT,capacity_class TEXT,context_limit INTEGER,capabilities TEXT,approved INTEGER DEFAULT 0,enabled INTEGER DEFAULT 1,quality REAL DEFAULT 50,speed REAL DEFAULT 50,reliability REAL DEFAULT 50,price_in REAL,price_out REAL,source TEXT,created_at TEXT);
CREATE TABLE IF NOT EXISTS capacity_pools(id TEXT PRIMARY KEY,provider_id TEXT,key_id TEXT,model_id TEXT,capacity_class TEXT,quota_tokens REAL,quota_requests REAL,reset_at TEXT,expires_at TEXT,balance REAL,source TEXT,confidence TEXT);
CREATE TABLE IF NOT EXISTS quota_windows(id TEXT PRIMARY KEY,pool_id TEXT,window TEXT,limit_v REAL,used REAL DEFAULT 0,reset_at TEXT,UNIQUE(pool_id,window));
CREATE TABLE IF NOT EXISTS quota_events(id TEXT PRIMARY KEY,pool_id TEXT,kind TEXT,amount REAL,at TEXT,detail TEXT);
CREATE TABLE IF NOT EXISTS catalog_presets(id TEXT PRIMARY KEY,name TEXT,base_url TEXT,auth TEXT,free_tier TEXT,docs_url TEXT,verified INTEGER,setup_reason TEXT,updated_at TEXT);
CREATE TABLE IF NOT EXISTS discovery_proposals(id TEXT PRIMARY KEY,provider TEXT,model_id TEXT,display_name TEXT,capacity_class TEXT,quota TEXT,reset_info TEXT,expires_at TEXT,score REAL,evidence_url TEXT,terms_flag TEXT,status TEXT DEFAULT 'pending',created_at TEXT);
CREATE TABLE IF NOT EXISTS clients(id TEXT PRIMARY KEY,name TEXT,kind TEXT,version TEXT,enabled INTEGER DEFAULT 1,budget_usd REAL DEFAULT 0,profile TEXT DEFAULT 'auto:free-first',last_seen TEXT,config_path TEXT,created_at TEXT);
CREATE TABLE IF NOT EXISTS client_tokens(id TEXT PRIMARY KEY,client_id TEXT,token_hash TEXT,scopes TEXT,revoked INTEGER DEFAULT 0,created_at TEXT);
CREATE TABLE IF NOT EXISTS routing_profiles(id TEXT PRIMARY KEY,name TEXT,weights TEXT,constraints TEXT,version INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY,client_id TEXT,requested_model TEXT,classification TEXT,status TEXT,provider TEXT,upstream_model TEXT,fallback INTEGER DEFAULT 0,cost_usd REAL DEFAULT 0,tokens_in INTEGER DEFAULT 0,tokens_out INTEGER DEFAULT 0,latency_ms INTEGER,error TEXT,created_at TEXT);
CREATE TABLE IF NOT EXISTS request_attempts(id TEXT PRIMARY KEY,request_id TEXT,provider TEXT,model_id TEXT,status TEXT,detail TEXT,latency_ms INTEGER,at TEXT);
CREATE TABLE IF NOT EXISTS usage_ledger(id TEXT PRIMARY KEY,request_id TEXT,client_id TEXT,provider TEXT,model_id TEXT,tokens INTEGER,cost_usd REAL,capacity_class TEXT,at TEXT);
CREATE TABLE IF NOT EXISTS capacity_ledger(id TEXT PRIMARY KEY,line TEXT,amount REAL,unit TEXT,period TEXT,at TEXT,detail TEXT);
CREATE TABLE IF NOT EXISTS alerts(id TEXT PRIMARY KEY,kind TEXT,message TEXT,severity TEXT,acknowledged INTEGER DEFAULT 0,at TEXT);
CREATE TABLE IF NOT EXISTS audit_log(id TEXT PRIMARY KEY,actor TEXT,action TEXT,target TEXT,detail TEXT,at TEXT);
CREATE TABLE IF NOT EXISTS health_events(id TEXT PRIMARY KEY,provider TEXT,model_id TEXT,kind TEXT,detail TEXT,at TEXT);
CREATE TABLE IF NOT EXISTS quality_suites(id TEXT PRIMARY KEY,name TEXT,prompts TEXT,created_at TEXT);
CREATE TABLE IF NOT EXISTS quality_runs(id TEXT PRIMARY KEY,suite_id TEXT,model_id TEXT,score REAL,detail TEXT,at TEXT);
CREATE TABLE IF NOT EXISTS provider_verifications(provider_id TEXT PRIMARY KEY,verified_at TEXT);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT);
CREATE TABLE IF NOT EXISTS response_cache(k TEXT PRIMARY KEY,v TEXT,at TEXT);
CREATE TABLE IF NOT EXISTS sticky_sessions(id TEXT PRIMARY KEY,client_id TEXT,model_id TEXT,expires_at TEXT);
CREATE TABLE IF NOT EXISTS paid_reservations(id TEXT PRIMARY KEY,amount REAL,expires_at TEXT,created_at TEXT);
CREATE TABLE IF NOT EXISTS fallback_chains(id TEXT PRIMARY KEY,name TEXT UNIQUE,model_ids TEXT,created_at TEXT,updated_at TEXT);
`);
try{db.exec('ALTER TABLE catalog_presets ADD COLUMN capacity_class TEXT')}catch(e){}
for(const col of ['price_in REAL','price_out REAL','remind_until TEXT'])
 try{db.exec('ALTER TABLE discovery_proposals ADD COLUMN '+col)}catch(e){}
for(const col of ['cooldown_until TEXT','cooldown_reason TEXT'])
 try{db.exec('ALTER TABLE provider_keys ADD COLUMN '+col)}catch(e){}
// Wave 3: per-preset verification evidence (source URL, date, quota as stated)
for(const col of ['evidence_url TEXT','verified_at TEXT','quota_info TEXT'])
 try{db.exec('ALTER TABLE catalog_presets ADD COLUMN '+col)}catch(e){}
// Phase 5-7: modality on models/requests; key scope + test health.
for(const [table,col] of [['models','modality TEXT'],
 ['provider_keys',"model_scope TEXT DEFAULT '[]'"],['provider_keys','group_label TEXT'],
 ['provider_keys','last_test_at TEXT'],['provider_keys','last_test_ok INTEGER'],
 ['provider_keys','last_error TEXT'],['provider_keys','last_used_at TEXT'],
 // Explicit-connect verification marker. Existing installs have none, so an
 // upgrade can never turn a previously detected/credential-bearing provider
 // into a connected one: the owner connects each provider once, explicitly.
 ['provider_keys','verified_at TEXT'],
 ['requests',"modality TEXT DEFAULT 'chat'"],['requests','units REAL'],['client_tokens','label TEXT'],['client_tokens','suffix TEXT'],['client_tokens','last_used_at TEXT'],
 ['requests','unit_label TEXT'],['requests','hub_version TEXT'],['requests','boot_id TEXT']])
 try{db.exec('ALTER TABLE '+table+' ADD COLUMN '+col)}catch(e){}
// rc.30 rename: the native client is Jael (was seeded under a legacy id).
// Migrate the existing row + tokens/history so nothing is lost on upgrade.
{const legacy='nika-'+'studio';
 if(db.prepare('SELECT id FROM clients WHERE id=?').get(legacy)){
  if(!db.prepare("SELECT id FROM clients WHERE id='jael-ai'").get())
   db.prepare("UPDATE clients SET id='jael-ai',name='Jael' WHERE id=?").run(legacy);
  else db.prepare('DELETE FROM clients WHERE id=?').run(legacy);
  for(const t of ['client_tokens','requests','usage_ledger','sticky_sessions'])
   db.prepare('UPDATE '+t+" SET client_id='jael-ai' WHERE client_id=?").run(legacy);}}
seedDefaults(db);
return db;}
// Original factory defaults: settings, the Jael native client and the
// routing profiles. INSERT OR IGNORE so owner edits survive upgrades;
// reset-to-default wipes the tables first, then re-seeds these originals.
function seedDefaults(db){
const now=new Date().toISOString();
const ins=db.prepare('INSERT OR IGNORE INTO settings(k,v) VALUES(?,?)');
[['paid_ceiling_usd','0'],['default_classification','internal'],['catalog_version','2026.12.19'],['instance_id',crypto.randomUUID()],['watch_catalog','1'],['watch_provider_models','1'],['watch_official_pages','1'],['watch_interval_min','720'],['watch_models_interval_min','60'],['watch_pages_interval_min','1440'],['degraded_mode','0'],['hedge_ms','0'],['bandit_stats','{}'],['circuit_state','{}'],['retry_budget_ms','45000'],['max_attempts','8'],['circuit_threshold','3'],['circuit_cooldown_ms','60000'],['language','en'],['auto_configure_clients','0'],['auto_configure_opt_in','0'],['theme','system'],['routing_strategy','balanced'],['routing_weights','{"reliability":40,"speed":20,"intelligence":40}'],['manual_order','[]']].forEach(([k,v])=>ins.run(k,v));
// Owner's default_classification is respected as saved (no forced reset).
db.prepare('INSERT OR IGNORE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at) VALUES(?,?,?,?,?,?,?)').run('jael-ai','Jael','native',1,0,'auto:free-first',now);
for(const [cid,cname,ckind] of [['claude-desktop','Claude Desktop','desktop'],['grok-build','Grok Build','cli']])
 db.prepare('INSERT OR IGNORE INTO clients(id,name,kind,enabled,budget_usd,profile,created_at) VALUES(?,?,?,?,?,?,?)').run(cid,cname,ckind,1,0,'auto:free-first',now);
db.prepare("UPDATE clients SET name='Jael' WHERE id='jael-ai'").run();
[['auto:free-first','Free first'],['auto:best','Best'],['auto:private','Private']].forEach(([id,n])=>db.prepare('INSERT OR IGNORE INTO routing_profiles(id,name,weights,constraints) VALUES(?,?,?,?)').run(id,n,'{}','{}'));
// Page 4 reference profiles: real persisted defaults (never overwrite owner edits).
[['code-assistance','Code assistance',{coding:40,tool_use:30,structured:30},{task_family:'Coding',subtitle:'Optimized for software development tasks with tool usage and structured output.',description:'Route coding requests with tool use and structured outputs to the best available models.',quality_floor:0.75},3],
 ['reasoning','Reasoning',{coding:20,tool_use:20,structured:30},{task_family:'Reasoning',description:'General reasoning',quality_floor:0.7},1],
 ['local-confidential','Local confidential',{coding:25,tool_use:25,structured:25},{task_family:'General',description:'Sensitive data \u2022 Local first',quality_floor:0.7,local_only:true},2]
].forEach(([id,n,w,c,v])=>db.prepare('INSERT OR IGNORE INTO routing_profiles(id,name,weights,constraints,version) VALUES(?,?,?,?,?)').run(id,n,JSON.stringify(w),JSON.stringify(c),v));
}

const id=()=>crypto.randomUUID();const now=()=>new Date().toISOString();
module.exports={openDb,TABLES,id,now,seedDefaults};
