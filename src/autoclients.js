'use strict';
// Automated Local Client connection (owner directive 2026-12-19): on first
// launch — and whenever a new client appears later — Hub detects every
// known AI client on this machine, registers it, issues a scoped Hub token
// (never a provider key), writes the Hub endpoint into the client's own
// config backup-first, verifies, and rolls back on failure. No manual
// per-machine process. Truthful status per client:
//   detected (installed, no usable model yet — NEVER shown Connected) |
//   connected (only after provider key tested + model Added + config
//   written/verified) | needs_manual | not_installed | disconnected
// Idempotent: re-runs reuse a still-valid token already in the config and
// never duplicate entries or overwrite the original .nika-backup.
const fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto'),{execFileSync}=require('child_process');
const {hash}=require('./core');
const {GET_KEY_URLS}=require('./catalog');
// Provider choice is NEVER tied to a client app: every client routes
// through Hub, so any approved provider/model works for every client —
// free, limited-time, paid within the owner's ceiling, or local. These
// five are only recommended free starting points (official key pages);
// the owner may instead choose any other provider in Providers & Keys.
const RECOMMENDED_PROVIDERS=[
 ['google','Google'],['groq','Groq'],['openrouter','OpenRouter'],
 ['mistral','Mistral'],['cerebras','Cerebras']].map(([id,name])=>(
 {id,name,capacity_class:'free',get_key_url:GET_KEY_URLS[id]||null}));
function providerFields(def){
 return {provider_choice:'any',
  recommended_providers:RECOMMENDED_PROVIDERS.map(p=>({...p}))};}
function detectedDetail(def,opts={},restored=false){
 const head=(restored?'Original config restored — Hub had pointed this client at itself before any model was ready. ':'')
  +'Detected on this PC — not connected yet. ';
 const flow=opts.hasProviderKey
  ?'Your provider key is saved and tested. Next: Add a model (Discovery proposal or + Add model) — only then does this client become Connected automatically.'
  :'Choose a provider — any approved provider/model works for this client (free, limited-time, paid within your ceiling, or local; not one specific provider). Recommended free starting points: Google, Groq, OpenRouter, Mistral or Cerebras. Get an API key from the provider you choose, paste it in Providers & Keys, Connect & test — Hub discovers models — then Add a model. Only then does this client become Connected automatically.';
 const manual=def.format==='manual'?' After a model is ready, one manual step remains for this client (see below).':'';
 return head+flow+manual+' Until then it keeps working exactly as before; its config is untouched.';}

const MODEL='auto:free-first';
// Formats that REPLACE the client's model endpoint. Rewriting these while
// Hub has no usable approved model hijacks a working client (rc.16 lesson:
// Claude Code broke). MCP-only formats only ADD Hub tools, never reroute.
const MODEL_FORMATS=new Set(['claude-settings','codex-toml','opencode','continue','aider-yaml']);
function dirs(home,platform,env=process.env){
 const own=home===os.homedir();
 const appData=own&&env.APPDATA?env.APPDATA:path.join(home,'AppData','Roaming');
 const localAppData=own&&env.LOCALAPPDATA?env.LOCALAPPDATA:path.join(home,'AppData','Local');
 const programFiles=own&&env.ProgramFiles?env.ProgramFiles:'C:\\Program Files';
 const programFilesX86=own&&env['ProgramFiles(x86)']?env['ProgramFiles(x86)']:'C:\\Program Files (x86)';
 const programData=own&&env.ProgramData?env.ProgramData:'C:\\ProgramData';
 const macCfg=path.join(home,'Library','Application Support');
 const xdg=own&&env.XDG_CONFIG_HOME?env.XDG_CONFIG_HOME:path.join(home,'.config');
 const cfg=platform==='win32'?appData:platform==='darwin'?macCfg:xdg;
 const vscode=path.join(cfg,'Code','User');
 const startMenu=path.join(appData,'Microsoft','Windows','Start Menu','Programs');
 const commonStartMenu=path.join(programData,'Microsoft','Windows','Start Menu','Programs');
 return {appData,localAppData,programFiles,programFilesX86,programData,startMenu,commonStartMenu,macCfg,xdg,cfg,vscode,vscodeExt:path.join(vscode,'globalStorage')};}
function clientDefs(home=process.env.NIKA_CLIENT_HOME||os.homedir(),platform=process.platform,env=process.env){
 const d=dirs(home,platform,env);const J=path.join;
 const win=platform==='win32';
 const app=(...parts)=>win?[J(d.localAppData,'Programs',...parts),J(d.localAppData,...parts),J(d.programFiles,...parts),J(d.programFilesX86,...parts)]:[];
 const shortcut=name=>win?[J(d.startMenu,name),J(d.commonStartMenu,name),J(home,'Desktop',name)]:[];
 const npm=name=>win?[J(d.appData,'npm',name+'.cmd'),J(d.appData,'npm',name+'.ps1'),J(home,'.local','bin',name+'.exe'),J(home,'.local','bin',name)]:[J(home,'.local','bin',name)];
 return [
  {id:'jael-ai',name:'Jael',kind:'native',via:'native',binary:'jael-ai',target:null,
   detect:[...app('JAEL AI','JAEL AI.exe'),...app('JAEL-AI','JAEL AI.exe'),
     ...shortcut('JAEL AI.lnk'),J(home,'.jael-ai'),J(d.cfg,'JAEL AI')]},
  {id:'claude-code',name:'Claude Code',kind:'cli',via:'anthropic',binary:'claude',
   detect:[J(home,'.claude','settings.json'),J(home,'.claude.json'),J(home,'.claude'),
     ...npm('claude'),J(home,'.local','bin','claude.exe'),...app('Claude Code','Claude Code.exe'),
     J(d.localAppData,'Programs','Claude Code','claude.exe'),...shortcut('Claude Code.lnk')],
   target:J(home,'.claude','settings.json'),format:'claude-settings'},
  {id:'claude-desktop',name:'Claude Desktop',kind:'desktop',via:'mcp',binary:null,
   detect:[J(d.cfg,'Claude','claude_desktop_config.json'),J(d.cfg,'Claude'),
     J(d.localAppData,'AnthropicClaude','Claude.exe'),J(d.localAppData,'AnthropicClaude','app-*','Claude.exe'),
     J(d.localAppData,'AnthropicClaude'),J(d.localAppData,'Packages','Claude_*','LocalCache','Roaming','Claude'),
     ...app('Claude','Claude.exe'),...app('Anthropic','Claude','Claude.exe'),
     J(d.localAppData,'Claude','Claude.exe'),...shortcut('Claude.lnk'),...shortcut('Claude Desktop.lnk')],
   target:J(d.cfg,'Claude','claude_desktop_config.json'),format:'manual',
   manual:'Claude Desktop ignores ANTHROPIC_BASE_URL and its config file only holds stdio MCP servers, so Hub cannot write its gateway config. Use Claude Desktop Third-Party Inference (Gateway) with the Hub values shown — one manual form, then Relaunch.'},
  {id:'codex',name:'Codex',kind:'cli',via:'openai',binary:'codex',
   detect:[J(home,'.codex','config.toml'),J(home,'.codex'),...npm('codex'),J(home,'.local','bin','codex.exe'),
     ...app('Codex','Codex.exe'),...app('OpenAI','Codex','Codex.exe'),
     J(d.localAppData,'Packages','OpenAI.Codex_*'),...shortcut('Codex.lnk')],
   target:J(home,'.codex','config.toml'),format:'codex-toml'},
  {id:'antigravity',name:'Antigravity',kind:'ide',via:'mcp',binary:'antigravity',
   detect:[J(home,'.gemini','antigravity','mcp_config.json'),J(home,'.gemini','antigravity'),
     J(d.cfg,'Antigravity','User','settings.json'),J(d.cfg,'Antigravity'),
     ...app('Antigravity','Antigravity.exe'),...app('Google','Antigravity','Antigravity.exe'),
     ...shortcut('Antigravity.lnk')],
   target:J(home,'.gemini','antigravity','mcp_config.json'),format:'mcp-serverurl'},
  {id:'copilot',name:'Copilot (VS Code)',kind:'ide',via:'mcp',binary:'code',
   detect:[J(d.vscode,'mcp.json'),J(d.vscode,'settings.json'),J(d.cfg,'Code'),
     ...app('Microsoft VS Code','Code.exe'),J(d.programFiles,'Microsoft VS Code','Code.exe'),
     J(home,'.vscode','extensions','github.copilot-*'),J(home,'.vscode','extensions','github.copilot-chat-*'),
     ...shortcut('Visual Studio Code.lnk')],
   target:J(d.vscode,'mcp.json'),format:'vscode-mcp'},
  {id:'gemini-cli',name:'Gemini CLI',kind:'cli',via:'mcp',binary:'gemini',
   detect:[J(home,'.gemini','settings.json'),J(home,'.gemini'),...npm('gemini')],
   target:J(home,'.gemini','settings.json'),format:'gemini-settings'},
  {id:'cline',name:'Cline',kind:'ide',via:'mcp',binary:null,
   detect:[J(d.vscodeExt,'saoudrizwan.claude-dev','settings','cline_mcp_settings.json'),
     J(d.vscodeExt,'saoudrizwan.claude-dev'),J(home,'.vscode','extensions','saoudrizwan.claude-dev-*')],
   target:J(d.vscodeExt,'saoudrizwan.claude-dev','settings','cline_mcp_settings.json'),format:'mcp-url'},
  {id:'roo-code',name:'Roo Code',kind:'ide',via:'mcp',binary:null,
   detect:[J(d.vscodeExt,'rooveterinaryinc.roo-cline','settings','mcp_settings.json'),
     J(d.vscodeExt,'rooveterinaryinc.roo-cline'),J(home,'.vscode','extensions','rooveterinaryinc.roo-cline-*')],
   target:J(d.vscodeExt,'rooveterinaryinc.roo-cline','settings','mcp_settings.json'),format:'mcp-url'},
  {id:'cursor',name:'Cursor',kind:'ide',via:'mcp',binary:'cursor',
   detect:[J(home,'.cursor','mcp.json'),J(d.cfg,'Cursor','User','settings.json'),J(home,'.cursor'),J(d.cfg,'Cursor'),
     ...app('Cursor','Cursor.exe'),...shortcut('Cursor.lnk')],
   target:J(home,'.cursor','mcp.json'),format:'mcp-url'},
  {id:'opencode',name:'OpenCode',kind:'cli',via:'openai',binary:'opencode',
   detect:[J(d.xdg,'opencode','opencode.json'),J(home,'.config','opencode','opencode.json'),J(d.xdg,'opencode'),
     ...npm('opencode'),...app('OpenCode','OpenCode.exe')],
   target:J(d.xdg,'opencode','opencode.json'),format:'opencode'},
  {id:'continue',name:'Continue',kind:'ide',via:'openai',binary:null,
   detect:[J(home,'.continue','config.json'),J(home,'.continue','config.yaml'),J(home,'.continue'),
     J(home,'.vscode','extensions','Continue.continue-*')],
   target:J(home,'.continue','config.json'),format:'continue'},
  {id:'aider',name:'Aider',kind:'cli',via:'openai',binary:'aider',
   detect:[J(home,'.aider.conf.yml'),...npm('aider'),
     J(d.localAppData,'Programs','Python','Python312','Scripts','aider.exe'),
     J(d.localAppData,'Programs','Python','Python311','Scripts','aider.exe')],
   target:J(home,'.aider.conf.yml'),format:'aider-yaml'},
  {id:'windsurf',name:'Windsurf',kind:'ide',via:'mcp',binary:'windsurf',
   detect:[J(home,'.codeium','windsurf','mcp_config.json'),J(d.cfg,'Windsurf','User','settings.json'),J(home,'.codeium','windsurf'),J(d.cfg,'Windsurf'),
     ...app('Windsurf','Windsurf.exe'),...shortcut('Windsurf.lnk')],
   target:J(home,'.codeium','windsurf','mcp_config.json'),format:'mcp-serverurl'},
  {id:'grok-build',name:'Grok Build',kind:'cli',via:'openai',binary:'grok',
   detect:[J(home,'.grok'),J(home,'.grok','config.json'),J(home,'.grok','config.toml'),
     J(d.cfg,'Grok'),J(d.cfg,'Grok Build'),...npm('grok'),...npm('grok-build'),
     ...app('Grok','Grok.exe'),...app('Grok Build','Grok Build.exe'),
     ...shortcut('Grok.lnk'),...shortcut('Grok Build.lnk')],
   target:null,format:'manual',
   manual:'Grok Build uses an OpenAI-compatible provider: base URL is the Hub root endpoint + /v1 (Grok appends /chat/completions), API key is a Hub client token, model auto:free-first. Hub does not write Grok config; Connected only after a real Grok request succeeds.'},
  {id:'zed',name:'Zed',kind:'ide',via:'openai',binary:'zed',
   detect:[J(d.xdg,'zed','settings.json'),J(d.xdg,'zed'),J(d.cfg,'Zed'),...app('Zed','Zed.exe'),...shortcut('Zed.lnk')],
   target:J(d.xdg,'zed','settings.json'),format:'manual',
   manual:'Zed reads its OpenAI key from the OPENAI_API_KEY environment variable, not from settings.json, so Hub cannot store its token there safely. Set OPENAI_API_KEY to a Hub client token and language_models.openai.api_url to the Hub root endpoint shown on the Clients page (no /v1 at the end) in Zed settings.'},
 ];}
function onPath(bin,env=process.env,platform=process.platform){if(!bin)return false;
 const ds=(env.PATH||'').split(path.delimiter).filter(Boolean);
 const exts=platform==='win32'?['','.exe','.cmd','.bat','.ps1']:[''];
 for(const dir of ds)for(const e of exts){try{fs.accessSync(path.join(dir,bin+e),fs.constants.X_OK);return path.join(dir,bin+e);}catch{}}
 return false;}
function globExists(pattern){
 if(!pattern.includes('*'))return fs.existsSync(pattern)?pattern:null;
 const parts=pattern.split(path.sep);let cur=[pattern.startsWith(path.sep)?path.sep:'.'];
 for(const part of parts){if(!part)continue;const next=[];
  for(const base of cur){if(part.includes('*')){let names=[];try{names=fs.readdirSync(base)}catch{}
    const re=new RegExp('^'+part.replace(/[.+^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*')+'$','i');
    for(const n of names)if(re.test(n))next.push(path.join(base,n));}
   else next.push(path.join(base,part));}
  cur=next;if(!cur.length)break;}
 return cur.find(p=>fs.existsSync(p))||null;}
const REGISTRY_NAMES={'claude-desktop':['Claude'],'claude-code':['Claude Code'],'codex':['Codex'],
 'antigravity':['Antigravity'],'copilot':['Microsoft Visual Studio Code','Visual Studio Code'],
 'cursor':['Cursor'],'windsurf':['Windsurf'],'zed':['Zed'],'jael-ai':['JAEL AI'],'grok-build':['Grok Build','Grok']};
// rc.32: Hub spawns NO Python and no visible console at startup. The only
// child process in the whole app is this registry read: 4 hidden queries
// total (cached for every client), windowsHide:true, no shell. Previously
// it ran per-client (up to 36 reg.exe launches on every detect pass),
// which flashed console windows in the taskbar on Windows.
let _registryCache=null;
function registryTexts(){
 if(_registryCache)return _registryCache;
 const out=[];
 for(const root of ['HKCU','HKLM'])for(const sub of ['Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
   'Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall']){
  let text='';try{text=execFileSync('reg.exe',['query',root+'\\'+sub,'/s','/v','DisplayName'],
   {encoding:'utf8',timeout:4000,windowsHide:true,maxBuffer:4*1024*1024})}catch(e){text=String(e.stdout||'')}
  out.push({root,text});}
 _registryCache=out;return out;}
function registryEvidence(def,platform,env){
 if(platform!=='win32'||env.NIKA_DISABLE_REGISTRY==='1'||process.platform!=='win32')return [];
 const names=REGISTRY_NAMES[def.id]||[];const out=[];
 for(const {root,text} of registryTexts())
  for(const name of names)if(new RegExp('DisplayName\\s+REG_\\w+\\s+'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?! Code)','i').test(text))
   out.push('Windows uninstall registry: '+name+' ('+root+')');
 return [...new Set(out)];}
function detect(def,opts={}){const platform=opts.platform||process.platform;
 const env=opts.env||process.env;
 const searched=[...(def.detect||[])];
 let found=null;for(const p of searched){found=globExists(p);if(found)break;}
 const bin=def.binary?onPath(def.binary,env,platform):null;
 const registry=found||bin?[]:registryEvidence(def,platform,env);
 const evidence=[found&&('Found: '+found),bin&&('PATH: '+bin),...registry].filter(Boolean);
 return {installed:!!(found||bin||registry.length),found,bin,registry,evidence,
  searched:searched.concat(def.binary?['PATH: '+def.binary]:[],
   platform==='win32'?['Windows uninstall registry (HKCU/HKLM)']:[])};}
function manualSteps(def,base){
 if(def.id==='grok-build')return {title:'Grok Build setup — OpenAI-compatible provider',
  why:'Grok appends /chat/completions to its base URL, so its base must end in /v1.',
  steps:['Add a custom OpenAI-compatible provider in Grok Build.',
   'Base URL: '+(base?base+'/v1':'Unknown — reopen Hub and copy the live endpoint, then add /v1'),
   'API key: Generate / rotate Hub token in Hub, copy once, paste here. Never a provider key.',
   'Model: auto:free-first',
   'Send a message in Grok — Connected only after that real request succeeds.'],
  values:{base_url:base?base+'/v1':null,model_id:'auto:free-first',api:'chat_completions'}};
 if(def.id!=='claude-desktop')return null;
 return {title:'Claude Desktop manual setup — Third-Party Inference',
  why:'Claude Desktop ignores ANTHROPIC_BASE_URL/settings.json and claude_desktop_config.json only holds stdio MCP servers, so Hub cannot write this for you. One form inside Claude Desktop connects it.',
  steps:['In Claude Desktop open Help → Troubleshooting → Enable Developer Mode.',
   'Open Developer → Configure Third-Party Inference…',
   'Inference provider: Gateway. Credential kind: Static API key.',
   'Gateway base URL: '+(base||'Unknown — reopen Hub and copy the live endpoint')+'  (no /v1 at the end)',
   'Gateway API key: click Generate / rotate Hub token in Hub, copy it once, paste it here. Never a provider key.',
   'Gateway auth scheme: Bearer. Leave OIDC fields blank. Gateway-managed Claude Code: off.',
   'Model ID: claude-hub-auto  (Hub alias for auto:free-first; actual model shown in Hub attribution).',
   'Click Apply Changes / Apply locally, then Relaunch now. Open the Code tab and send a message — Hub Live Traffic shows it.'],
  values:{inference_provider:'Gateway',credential_kind:'Static API key',
   gateway_base_url:base||null,gateway_auth_scheme:'Bearer',
   model_id:'claude-hub-auto'}};}
function handshakeOf(opts,id){return (opts.handshakes||{})[id]||null;}
function jaelResult(def,det,opts){
 const hs=handshakeOf(opts,def.id);
 const base={id:def.id,name:def.name,kind:def.kind,via:'native',...providerFields(def),
  installed:det.installed||!!hs?.last_seen,detection_evidence:det.evidence,searched:det.searched,
  binary_path:det.bin||null,last_seen:hs?.last_seen||null};
 if(hs?.last_seen&&hs.token_valid)return {...base,installed:true,status:'connected',next_action:'none',
  detail:'Client #1 native — real Jael handshake recorded ('+hs.last_seen+') with a valid Hub token.'+
   (opts.hasApprovedModel===false?' No usable model is approved yet, so requests will wait for Add model.':' Approved model ready.')};
 if(det.installed)return {...base,status:'detected',
  next_action:opts.hasApprovedModel===false?(opts.hasProviderKey?'add_model':'get_api_key'):'handshake',
  detail:'Client #1 native — Jael app detected on this PC, but it has not connected to Hub yet. '+
   (opts.hasApprovedModel===false?detectedDetail(def,opts)
    :'Open Jael and connect it with the Hub endpoint + Jael API key; only its real handshake/token use makes it Connected.')};
 return {...base,status:'not_installed',next_action:'none',
  detail:'Client #1 native — Jael app not detected on this PC and no Jael handshake has reached Hub. It becomes Detected when installed, and Connected only after Jael itself connects with its Hub token. Remember: any approved provider/model works for Jael (recommended free starting points: Google, Groq, OpenRouter, Mistral or Cerebras).'};}
function stripJsonc(s){let out='',i=0,inStr=false,esc=false;
 while(i<s.length){const c=s[i],n=s[i+1];
  if(inStr){out+=c;if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')inStr=false;i++;continue;}
  if(c==='"'){inStr=true;out+=c;i++;continue;}
  if(c==='/'&&n==='/'){while(i<s.length&&s[i]!=='\n')i++;continue;}
  if(c==='/'&&n==='*'){i+=2;while(i<s.length&&!(s[i]==='*'&&s[i+1]==='/'))i++;i+=2;continue;}
  out+=c;i++;}
 return out.replace(/,(\s*[}\]])/g,'$1');}
function parseJson(text){if(!text.trim())return{};
 try{return JSON.parse(text)}catch(e1){try{return JSON.parse(stripJsonc(text))}
  catch(e2){throw Object.assign(new Error('config is not valid JSON/JSONC ('+e1.message+') — Hub will not overwrite it'),{manual:true});}}}
const mcpEntry=(base,token,style)=>{
 if(style==='serverurl')return {serverUrl:base+'/mcp',headers:{Authorization:'Bearer '+token}};
 if(style==='httpurl')return {httpUrl:base+'/mcp',headers:{Authorization:'Bearer '+token},timeout:30000};
 return {url:base+'/mcp',headers:{Authorization:'Bearer '+token},disabled:false};};
function transform(def,text,base,token){
 const f=def.format;
 if(f==='manual')throw Object.assign(new Error(def.manual),{manual:true});
 if(f==='codex-toml'){
  let s=text.replace(/# >>> NIKA Hub \(managed\)[\s\S]*?# <<< NIKA Hub \(managed\)\n?/g,'');
  const lines=s.split('\n');let inTable=false;const kept=[];
  for(const ln of lines){if(/^\s*\[/.test(ln))inTable=true;
   if(!inTable&&/^\s*(model|model_provider)\s*=/.test(ln))continue;kept.push(ln);}
  s=kept.join('\n').replace(/\n{3,}/g,'\n\n');
  const head=`# >>> NIKA Hub (managed) — remove this block + the two keys below to disconnect\nmodel = "${MODEL}"\nmodel_provider = "nika-hub"\n# <<< NIKA Hub (managed)\n`;
  const block=`\n# >>> NIKA Hub (managed)\n[model_providers.nika-hub]\nname = "NIKA Hub"\nbase_url = "${base}/v1"\nexperimental_bearer_token = "${token}"\nwire_api = "responses"\n# <<< NIKA Hub (managed)\n`;
  return head+s.replace(/^\n+/,'')+block;}
 if(f==='aider-yaml'){
  let s=text.replace(/# >>> NIKA Hub \(managed\)[\s\S]*?# <<< NIKA Hub \(managed\)\n?/g,'');
  s=s.split('\n').filter(ln=>!/^(openai-api-base|openai-api-key|model)\s*:/.test(ln)).join('\n');
  return s.replace(/\n*$/,'\n')+`# >>> NIKA Hub (managed)\nopenai-api-base: ${base}/v1\nopenai-api-key: ${token}\nmodel: openai/${MODEL}\n# <<< NIKA Hub (managed)\n`;}
 const j=parseJson(text);
 if(typeof j!=='object'||Array.isArray(j))throw Object.assign(new Error('config root is not a JSON object — Hub will not overwrite it'),{manual:true});
 if(f==='claude-settings'){j.env={...(j.env||{}),ANTHROPIC_BASE_URL:base,ANTHROPIC_AUTH_TOKEN:token,ANTHROPIC_MODEL:MODEL};}
 else if(f==='gemini-settings'){j.mcpServers={...(j.mcpServers||{}),'nika-hub':mcpEntry(base,token,'httpurl')};}
 else if(f==='mcp-url'){j.mcpServers={...(j.mcpServers||{}),'nika-hub':mcpEntry(base,token,'url')};}
 else if(f==='mcp-serverurl'){j.mcpServers={...(j.mcpServers||{}),'nika-hub':mcpEntry(base,token,'serverurl')};}
 else if(f==='vscode-mcp'){j.servers={...(j.servers||{}),'nika-hub':{type:'http',url:base+'/mcp',headers:{Authorization:'Bearer '+token}}};}
 else if(f==='opencode'){j.$schema=j.$schema||'https://opencode.ai/config.json';
  j.provider={...(j.provider||{}),'nika-hub':{npm:'@ai-sdk/openai-compatible',name:'NIKA Hub',
   options:{baseURL:base+'/v1',apiKey:token},
   models:{[MODEL]:{name:'NIKA Auto · Free first'},'auto:best':{name:'NIKA Auto · Best'},'auto:private':{name:'NIKA Auto · Private (local)'}}}};
  j.model='nika-hub/'+MODEL;}
 else if(f==='continue'){const models=Array.isArray(j.models)?j.models.filter(m=>m&&m.title!=='NIKA Hub'):[];
  models.unshift({title:'NIKA Hub',provider:'openai',model:MODEL,apiBase:base+'/v1',apiKey:token});
  j.models=models;}
 else if(f==='zed'){j.language_models={...(j.language_models||{}),
   openai:{...((j.language_models||{}).openai||{}),api_url:base+'/v1',
    available_models:[{name:MODEL,display_name:'NIKA Auto · Free first',max_tokens:200000}]}};
  j.assistant={...(j.assistant||{}),default_model:{provider:'openai',model:MODEL}};}
 else throw new Error('unknown format '+f);
 return JSON.stringify(j,null,2)+'\n';}
function extractToken(text){const m=String(text||'').match(/nika_[A-Za-z0-9_-]{16,}/);return m?m[0]:null;}
function configPointsAtHub(text,base){return !!text&&text.includes(base);}

const getS=(db,k)=>db.prepare('SELECT v FROM settings WHERE k=?').get(k)?.v;
const setS=(db,k,v)=>db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(k,String(v));
function autoEnabled(db){return getS(db,'auto_configure_clients')==='1'&&getS(db,'auto_configure_opt_in')==='1';} // user choice law: OFF unless owner explicitly opted in
function loadState(db){try{return JSON.parse(getS(db,'auto_clients_state')||'{}')}catch{return{}}}
function saveState(db,st){setS(db,'auto_clients_state',JSON.stringify(st));}
function tokenValid(db,clientId,token){if(!token)return false;
 return !!db.prepare('SELECT id FROM client_tokens WHERE client_id=? AND token_hash=? AND revoked=0').get(clientId,hash(token));}
function issueToken(db,clientId){const t='nika_'+crypto.randomBytes(24).toString('base64url');
 db.prepare('INSERT INTO client_tokens(id,client_id,token_hash,scopes,revoked,created_at,suffix) VALUES(?,?,?,?,?,?,?)').run(crypto.randomUUID(),clientId,hash(t),'inference,models',0,new Date().toISOString(),t.slice(-4));
 return t;}
function ensureClient(db,def,configPath){
 const row=db.prepare('SELECT * FROM clients WHERE id=?').get(def.id);
 if(!row)db.prepare('INSERT INTO clients(id,name,kind,version,enabled,budget_usd,profile,config_path,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
  .run(def.id,def.name,def.kind,'',1,0,MODEL,configPath,new Date().toISOString());
 else if(configPath)db.prepare('UPDATE clients SET config_path=? WHERE id=?').run(configPath,def.id);
 return db.prepare('SELECT * FROM clients WHERE id=?').get(def.id);}
function backupOnce(target){
 const bak=target+'.nika-backup',absent=target+'.nika-backup.absent';
 if(fs.existsSync(bak)||fs.existsSync(absent))return fs.existsSync(bak)?bak:null;
 if(fs.existsSync(target)){fs.copyFileSync(target,bak);return bak;}
 fs.mkdirSync(path.dirname(target),{recursive:true});
 fs.writeFileSync(absent,'Config file did not exist before NIKA Hub auto-configuration. Rollback deletes the created file.\n');
 return null;}
function rollbackFile(target){const bak=target+'.nika-backup',absent=target+'.nika-backup.absent';
 if(fs.existsSync(bak)){fs.copyFileSync(bak,target);return {restored:bak};}
 if(fs.existsSync(absent)){try{fs.unlinkSync(target)}catch{}return {restored:'(created file removed)'};}
 return null;}

async function configureOneInner(db,def,base,opts={}){
 const det=detect(def,opts);
 if(def.id==='jael-ai'){ensureClient(db,def,det.found||det.bin||null);return jaelResult(def,det,opts);}
 if(!det.installed)return {id:def.id,name:def.name,kind:def.kind,status:'not_installed',via:def.via,installed:false,detection_evidence:[],searched:det.searched,
  detail:'Not detected on this machine. Install it and Hub detects it automatically on next launch or Detect changes.'};
 const row=ensureClient(db,def,def.target);
 const st=loadState(db);const prev=(st.results||{})[def.id]||{};
 if(prev.opted_out||row.enabled===0)return {id:def.id,name:def.name,kind:def.kind,status:'disconnected',via:def.via,
  detail:'Disconnected by you. Reconnect from this page any time; auto-configuration respects your choice.'};
 const target=def.target;
 let existing='';try{existing=fs.readFileSync(target,'utf8')}catch{}
 // SAFETY (rc.17): no usable approved model yet -> never rewrite a model
 // endpoint config. Detect+register only. If an earlier version already
 // pointed this client at Hub, restore its original config now.
 if(opts.hasApprovedModel===false){
  // DETECTED, never Connected, for every client incl. MCP-only and manual:
  // no config is written until a usable approved model exists.
  let restored=false;
  if(existing&&configPointsAtHub(existing,base)){const r=rollbackFile(target);restored=!!r;
   try{existing=fs.readFileSync(target,'utf8')}catch{existing=''}}
  return {id:def.id,name:def.name,kind:def.kind,status:'detected',via:def.via,config_path:target,...providerFields(def),
   next_action:opts.hasProviderKey?'add_model':'get_api_key',
   detail:detectedDetail(def,opts,restored)+(def.format==='manual'?' '+def.manual:'')};}
 const existingToken=extractToken(existing);
 if(existing&&configPointsAtHub(existing,base)&&tokenValid(db,def.id,existingToken)){
  let healthy=true;if(opts.verifyHealth){try{healthy=await opts.verifyHealth(existingToken)}catch{healthy=false}}
  if(healthy)return {id:def.id,name:def.name,kind:def.kind,status:'connected',via:def.via,config_path:target,
   backup:fs.existsSync(target+'.nika-backup')?target+'.nika-backup':null,
   detail:'Already configured automatically — verified, nothing rewritten.'};}
 if(def.id==='continue'&&!existing&&fs.existsSync(path.join(path.dirname(target),'config.yaml')))
  return {id:def.id,name:def.name,kind:def.kind,status:'needs_manual',via:def.via,config_path:target,
   detail:'Continue is using the new YAML hub config (config.yaml); Hub will not create a legacy config.json beside it. Add a model with provider openai, apiBase '+base+'/v1 and a Hub client token as apiKey in Continue hub settings.'};
 // Preflight with a placeholder: manual/invalid configs fail BEFORE any
 // token is minted, so re-runs never accumulate tokens.
 try{transform(def,existing,base,'nika_placeholder0000000000');}
 catch(e){return {id:def.id,name:def.name,kind:def.kind,status:'needs_manual',via:def.via,config_path:target,
  detail:e.manual?e.message:'Auto-configuration failed: '+e.message};}
 const token=tokenValid(db,def.id,existingToken)?existingToken:issueToken(db,def.id);
 let backup=null,wrote=false;
 try{
  const next=transform(def,existing,base,token);
  backup=backupOnce(target);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  const tmp=target+'.nika-tmp';fs.writeFileSync(tmp,next,{mode:0o600});fs.renameSync(tmp,target);wrote=true;
  const reread=fs.readFileSync(target,'utf8');
  if(!configPointsAtHub(reread,base)||extractToken(reread)!==token||!tokenValid(db,def.id,token))
   throw new Error('post-write verification failed');
  if(opts.verifyHealth&&!(await opts.verifyHealth(token)))throw new Error('Hub health check with the new client token failed');
  return {id:def.id,name:def.name,kind:def.kind,status:'connected',via:def.via,config_path:target,backup,
   detail:'Connected — configured automatically on this machine ('+def.via+') now that an approved model is ready. Original config backed up; disconnect/rollback any time.'};
 }catch(e){
  if(wrote){try{rollbackFile(target)}catch{}}
  return {id:def.id,name:def.name,kind:def.kind,status:'needs_manual',via:def.via,config_path:target,backup,
   detail:(e.manual?e.message:'Auto-configuration failed and was rolled back: '+e.message)};
 }}
async function configureOne(db,def,base,opts={}){const r=await configureOneInner(db,def,base,opts);const det=detect(def,opts);
 return {...providerFields(def),manual_steps:manualSteps(def,base),installed:r.installed??det.installed,detection_evidence:r.detection_evidence||det.evidence,searched:r.searched||det.searched,binary_path:r.binary_path??det.bin??null,
  next_action:r.status==='detected'?(opts.hasProviderKey?'add_model':'get_api_key')
   :r.status==='needs_manual'?'manual':'none',...r};}
async function runAutoConfigure(db,base,opts={}){
 _registryCache=null; // Detect changes must rescan, never serve stale registry
 const defs=clientDefs(opts.home,opts.platform,opts.env);
 const enabled=autoEnabled(db);
 const results=[];
 for(const def of defs){
  if(!enabled&&def.id!=='jael-ai'){const det=detect(def,opts);
   results.push({id:def.id,name:def.name,kind:def.kind,via:def.via,...providerFields(def),
    status:det.installed?'detected':'not_installed',installed:det.installed,detection_evidence:det.evidence,searched:det.searched,binary_path:det.bin||null,
    next_action:det.installed?(opts.hasProviderKey?'add_model':'get_api_key'):'none',
    detail:det.installed?detectedDetail(def,opts)+' Auto-configuration is OFF in Settings, so it will not connect itself after Add model until you turn it on or reconnect.':'Not detected on this machine.'});
   continue;}
  results.push(await configureOne(db,def,base,opts));}
 const st=loadState(db);const prevResults=st.results||{};
 const merged={};for(const r of results)merged[r.id]={...r,opted_out:!!(prevResults[r.id]&&prevResults[r.id].opted_out),at:new Date().toISOString()};
 const summary={installed:results.filter(r=>r.installed).length,
  connected:results.filter(r=>r.status==='connected').length,
  needs_manual:results.filter(r=>r.status==='needs_manual').length,
  not_installed:results.filter(r=>r.status==='not_installed').length,
  disconnected:results.filter(r=>r.status==='disconnected').length,
  detected:results.filter(r=>r.status==='detected').length,
  waiting_model:0,total:results.length};
 const state={last_run:new Date().toISOString(),enabled,base,summary,results:merged};
 saveState(db,state);
 return {enabled,base,summary,clients:results,last_run:state.last_run};}
function configFacts(db,def,det,row,opts={}){
 const target=def.target||null;let text='';try{if(target)text=fs.readFileSync(target,'utf8')}catch{}
 const base=opts.base||null,points=!!(base&&text&&configPointsAtHub(text,base));
 const tok=extractToken(text),tokOk=!!(tok&&tokenValid(db,def.id,tok));
 const backup=target&&fs.existsSync(target+'.nika-backup')?target+'.nika-backup':null;
 const absent=target&&fs.existsSync(target+'.nika-backup.absent')?target+'.nika-backup.absent':null;
 const tokenActive=!!db.prepare('SELECT id FROM client_tokens WHERE client_id=? AND revoked=0').get(def.id);
 return {endpoint:base,proposed_gateway:base||null,
  current_gateway:points?base:(text?'Existing client config (not Hub)':'Not configured'),
  config_points_hub:points,config_token_valid:tokOk,token_active:tokenActive,
  backup_path:backup||absent,backup_exists:!!(backup||absent),backup_kind:backup?'file':absent?'absent':'none',
  // Drift = config points at Hub but broken/stale (invalid token or old
  // Hub port). A backup with the ORIGINAL config restored is disconnected/
  // detected, never drift — that mislabelled Claude Code/Codex forever.
  config_drift:!!(det.installed&&((points&&!tokOk)||
   (!points&&/127\.0\.0\.1:\d+/.test(text)&&/nika_[A-Za-z0-9_-]{16,}/.test(text)))),
  contract_version:'v1',model_alias:(row&&row.profile)||MODEL};}
function statusList(db,opts={}){const st=loadState(db);const defs=clientDefs(opts.home,opts.platform,opts.env);
 const known=new Set(defs.map(d=>d.id));
 const customs=db.prepare('SELECT * FROM clients').all().filter(c=>!known.has(c.id)).map(c=>{
  const exists=!!(c.config_path&&fs.existsSync(c.config_path));
  const hs=(opts.handshakes||{})[c.id];
  const connected=!!(hs?.last_seen&&hs.token_valid);
  return {id:c.id,name:c.name,kind:c.kind||'custom',via:'custom',...providerFields({}),
   installed:exists||connected,registered:true,config_path:c.config_path,config_exists:exists,
   detection_evidence:exists?['Found: '+c.config_path]:connected?['Hub token used: '+hs.last_seen]:[],
   searched:c.config_path?[c.config_path]:[],binary_path:null,last_seen:c.last_seen||null,
   endpoint:opts.base||null,proposed_gateway:opts.base||null,
   current_gateway:'Not configured',config_points_hub:false,config_token_valid:false,
   token_active:!!db.prepare('SELECT id FROM client_tokens WHERE client_id=? AND revoked=0').get(c.id),
   backup_path:null,backup_exists:false,config_drift:false,contract_version:'v1',
   model_alias:c.profile||MODEL,manual_steps:null,opted_out:false,
   status:connected?'connected':exists?'detected':'not_installed',
   next_action:connected?'none':exists?'connect':'none',
   detail:connected?'Custom client connected — Hub token verified in use.'
    :exists?'Custom client detected from its config path — paste its Hub token + endpoint into the app to connect.'
    :'Custom client saved — config path not found on this PC yet.'};});
 return [...defs.map(def=>{const det=detect(def,opts);const r=(st.results||{})[def.id];
  const row=db.prepare('SELECT * FROM clients WHERE id=?').get(def.id);
  const pf=providerFields(def);
  if(def.id==='jael-ai'){const out=jaelResult(def,det,opts);
   return {...out,...configFacts(db,def,det,row,opts),registered:!!row,config_path:det.found||det.bin||null,
    config_exists:!!(det.found&&fs.existsSync(det.found)),opted_out:false};}
  const common={...configFacts(db,def,det,row,opts),manual_steps:manualSteps(def,opts.base),installed:det.installed,registered:!!row,
   config_exists:def.target?fs.existsSync(def.target):false,binary_path:det.bin||null,
   detection_evidence:det.evidence,searched:det.searched,
   last_seen:row?row.last_seen:null};
  if(!det.installed)return {id:def.id,name:def.name,kind:def.kind,via:def.via,...pf,...common,
   config_path:def.target,opted_out:!!(r&&r.opted_out),status:'not_installed',next_action:'none',
   detail:'Not detected on this PC. Searched app/config locations, PATH and the Windows uninstall registry; Detect changes rescans.'};
  if(r){let out={...r,...pf,...common,opted_out:!!r.opted_out};
   delete out.provider_id;delete out.provider_name;delete out.get_key_url;
   if(out.opted_out||out.status==='disconnected')return {...out,status:'disconnected',next_action:'connect',
    detail:'Detected on this PC — disconnected from Hub, original config restored. Connect through Hub any time; auto-configuration respects your choice until you do.'};
   // Truthful Connected: config must still point at this Hub with a valid token.
   if(out.status==='connected'){
    let text='';try{text=fs.readFileSync(def.target,'utf8')}catch{}
    const tok=extractToken(text);
    const verified=!!opts.base&&configPointsAtHub(text,opts.base)&&tokenValid(db,def.id,tok);
    if(!verified)out={...out,status:'detected',
     detail:'Detected on this PC — previous Hub connection is no longer verified in its config. '+
      (opts.hasApprovedModel===false?detectedDetail(def,opts):'Apply & verify reconnects it backup-first.')};}
   if(opts.hasApprovedModel===false&&out.status!=='disconnected')
    out={...out,status:'detected',next_action:opts.hasProviderKey?'add_model':'get_api_key',
     detail:detectedDetail(def,opts)+(def.format==='manual'?' '+def.manual:'')};
   else if(out.config_drift&&out.status!=='connected')out={...out,status:'needs_manual',next_action:'repair',
     detail:'Detected on this PC — its config points at Hub with an invalid or stale token/endpoint. Repair rewrites it backup-first and verifies.'};
   else if(out.status==='detected')out={...out,next_action:opts.hasApprovedModel?'connect':opts.hasProviderKey?'add_model':'get_api_key'};
   return out;}
  return {id:def.id,name:def.name,kind:def.kind,via:def.via,...pf,...common,
   config_path:def.target,opted_out:false,
   status:'detected',next_action:opts.hasProviderKey?'add_model':'get_api_key',
   detail:detectedDetail(def,opts)+(def.format==='manual'?' '+def.manual:'')};}),...customs];}
/* Coding-agent lifecycle, steps 1 and 2: detection and registration.
   Read-only towards the agents themselves — it records that an agent is
   installed on this PC and registers the row the console lists it under. It
   never writes a token, a config file or an endpoint: configuration and a
   verified connection are separate, later states that only an explicit owner
   action can reach. */
function detectAndRegister(db,opts={}){
 const defs=clientDefs(opts.home,opts.platform,opts.env);
 const detected=[],registered=[],newly_registered=[];
 for(const def of defs){
  let det={};try{det=detect(def,opts)}catch{continue}
  if(!det.installed)continue;
  detected.push(def.id);
  const had=!!db.prepare('SELECT id FROM clients WHERE id=?').get(def.id);
  ensureClient(db,def,det.found||def.target||null);
  registered.push(def.id);
  if(!had)newly_registered.push(def.id);
 }
 return {detected,registered,newly_registered};
}
function disconnect(db,id,opts={}){const def=clientDefs(opts.home,opts.platform,opts.env).find(d=>d.id===id);
 if(!def)return null;let rolled=null;
 if(def.target)rolled=rollbackFile(def.target);
 const revoked=db.prepare('UPDATE client_tokens SET revoked=1 WHERE client_id=? AND revoked=0').run(id).changes;
 db.prepare('UPDATE clients SET enabled=0 WHERE id=?').run(id);
 const st=loadState(db);st.results=st.results||{};
 st.results[id]={id,name:def.name,kind:def.kind,via:def.via,status:'disconnected',opted_out:true,config_path:def.target,
  detail:'Disconnected by you — original config restored, token revoked. Auto-configuration will not reconnect it until you reconnect.',at:new Date().toISOString()};
 saveState(db,st);
 return {id,disconnected:true,rolled_back:rolled,revoked};}
async function reconnect(db,id,base,opts={}){const def=clientDefs(opts.home,opts.platform,opts.env).find(d=>d.id===id);
 if(!def)return null;
 const st=loadState(db);if(st.results&&st.results[id])delete st.results[id].opted_out;saveState(db,st);
 ensureClient(db,def,def.target);db.prepare('UPDATE clients SET enabled=1 WHERE id=?').run(id);
 const r=await configureOne(db,def,base,opts);
 const st2=loadState(db);st2.results=st2.results||{};st2.results[id]={...r,opted_out:false,at:new Date().toISOString()};saveState(db,st2);
 return r;}

function restoreAll(db,opts={}){const out=[];
 // Count ACTUAL restores only: clients Hub actually configured (backup
 // marker, config pointing at Hub/token, active Hub token, or recorded
 // connected state). Untouched clients are not "restored".
 const st=loadState(db);
 for(const def of clientDefs(opts.home,opts.platform,opts.env)){if(def.id==='jael-ai')continue;
  let text='';try{if(def.target)text=fs.readFileSync(def.target,'utf8')}catch{}
  const actual=!!((def.target&&(fs.existsSync(def.target+'.nika-backup')||fs.existsSync(def.target+'.nika-backup.absent')))
   ||/nika_[A-Za-z0-9_-]{16,}/.test(text)
   ||db.prepare('SELECT id FROM client_tokens WHERE client_id=? AND revoked=0').get(def.id)
   ||(st.results&&st.results[def.id]&&st.results[def.id].status==='connected'));
  if(!actual)continue;
  const r=disconnect(db,def.id,opts);if(r)out.push(r);}
 return {restored:out.filter(r=>r.rolled_back).length,disconnected:out.length,clients:out};}
module.exports={clientDefs,detect,detectAndRegister,transform,extractToken,runAutoConfigure,configureOne,providerFields,RECOMMENDED_PROVIDERS,
 statusList,disconnect,reconnect,rollbackFile,restoreAll,autoEnabled,jaelResult,globExists,clientDefs,manualSteps,MODEL,MODEL_FORMATS};
