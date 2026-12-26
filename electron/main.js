'use strict';
// NIKA Hub desktop shell: single instance, tray, menu, window state,
// honest update check (no silent self-update; owner installs releases).
const {app,BrowserWindow,Tray,Menu,nativeImage,shell,dialog,session,clipboard,utilityProcess}=require('electron');
const {buildMenuTemplate}=require('./menu');
const path=require('path'),fs=require('fs');
const APP_VERSION=(()=>{try{return require('../package.json').version}catch{return app.getVersion()}})();
/* rc.48 icon: packaged, electron/icon.png lives inside app.asar.
   BrowserWindow/Tray/nativeImage on Windows need a real file path;
   an asar path silently falls back to the default Electron icon.
   Prefer the asar-unpacked copy (shipped beside app.asar), then the
   dev/repo path. Same existing Hub logo everywhere. */
function iconPath(){const cands=[
  path.join(process.resourcesPath||'','app.asar.unpacked','electron','icon.png'),
  path.join(__dirname,'icon.png'),
  path.join(__dirname,'..','public','app-icon.png')];
 for(const f of cands){try{if(f&&fs.existsSync(f))return f;}catch{}}
 return cands[1];}
const ICON_PATH=iconPath();
try{app.setAppUserModelId('cc.otsi.nika-ai-hub');}catch{}
process.env.PORT=process.env.PORT||'8317';
// URL is dynamic (rc.25): if 8317 is held by an older Hub in the tray or
// another program, the core falls back to a free port and publishes it;
// the shell must follow the real endpoint, never crash on EADDRINUSE.
let URL='http://localhost:'+process.env.PORT; // localhost = secure context + WebAuthn RP ID for Windows Hello; gateway clients still use 127.0.0.1
let win=null,tray=null,quitting=false,updateWin=null,updateWinClosedFor=null;
if(!app.requestSingleInstanceLock()){app.quit();}
else{
 app.on('second-instance',(e,argv)=>{if((argv||[]).includes('--quit-for-update')){quitting=true;app.quit();return;}openConsole();}); // focus existing instance; installer quit signal (rc.84) quits tray instance gracefully
 function stateFile(){return path.join(app.getPath('userData'),'window-state.json');}
 function loadState(){try{return JSON.parse(fs.readFileSync(stateFile(),'utf8'))}catch{return{width:1400,height:900}}}
 let saveStateTimer=null;
 function saveState(){if(!win||win.isDestroyed())return;const b=win.getBounds();
  if(saveStateTimer)clearTimeout(saveStateTimer);
  saveStateTimer=setTimeout(()=>{fs.writeFile(stateFile(),JSON.stringify(b),()=>{});},400);} // rc.96: resize/move flood must not sync-block main

 /* rc.97: gateway in utility process; main only window/tray/menu. */
 let gatewayProc=null,gatewayReady=null,gatewayRestarts=[];
 function startGateway(port){
  if(gatewayReady)return gatewayReady;
  gatewayReady=new Promise((resolve,reject)=>{
   const entry=path.join(__dirname,'..','src','server-process.js');
   const env={...process.env,PORT:String(port||process.env.PORT||8317)};
   let proc=null;
   try{proc=utilityProcess.fork(entry,[],{env,serviceName:'NIKA Hub Gateway',stdio:'pipe'});}
   catch(e){console.log('utilityProcess fork failed, child fallback',e.message);
    proc=require('child_process').fork(entry,[],{env:{...env,ELECTRON_RUN_AS_NODE:'1'},execPath:process.execPath,stdio:'pipe'});}
   gatewayProc=proc;
   let settled=false;
   const timer=setTimeout(()=>{if(!settled){settled=true;reject(new Error('Gateway did not answer within 30 seconds'));}},30000);
   const onMsg=(msg)=>{const d=msg&&msg.data?msg.data:msg;if(!d)return;
    if(d.type==='booted'){try{proc.postMessage?proc.postMessage({type:'start',port:+env.PORT}):proc.send({type:'start',port:+env.PORT});}catch(e){if(!settled){settled=true;clearTimeout(timer);reject(e);}}}
    if(d.type==='ready'&&!settled){settled=true;clearTimeout(timer);resolve(d.info);}
    if(d.type==='error'&&!settled){settled=true;clearTimeout(timer);reject(new Error(d.message||'Gateway failed to start'));}};
   if(proc.on)proc.on('message',onMsg);
   if(proc.stdout)proc.stdout.on('data',d=>console.log('[gateway]',String(d).trim()));
   if(proc.stderr)proc.stderr.on('data',d=>console.log('[gateway]',String(d).trim()));
   proc.on('exit',(code)=>{console.log('gateway process exited',code);
    const wasCurrent=gatewayProc===proc;
    if(wasCurrent){gatewayProc=null;gatewayReady=null;}
    if(!settled){settled=true;clearTimeout(timer);reject(new Error('Gateway process exited ('+code+')'));}
    /* rc.107: a dead gateway must not leave Claude staring at
       "Can't reach 127.0.0.1:8317" until the owner notices. Auto-restart
       with backoff (max 5 in 5 min), window reloads when back. */
    else if(wasCurrent&&!quitting){
     const nowMs=Date.now();
     gatewayRestarts=gatewayRestarts.filter(t=>nowMs-t<5*60*1000);
     if(gatewayRestarts.length<5){gatewayRestarts.push(nowMs);
      const delay=Math.min(15000,1000*Math.pow(2,gatewayRestarts.length-1));
      console.log('gateway auto-restart in',delay,'ms');
      setTimeout(()=>{if(quitting||gatewayProc)return;
       restartGatewayProcess().then(()=>{if(win&&!win.isDestroyed())win.webContents.reloadIgnoringCache();})
        .catch(e=>console.log('gateway auto-restart failed',e.message));},delay);}}});
  });
  gatewayReady.catch(()=>{gatewayReady=null;});
  return gatewayReady;}
 async function restartGatewayProcess(){
  const port=+new URL(URL).port;
  if(gatewayProc){try{gatewayProc.kill();}catch{}}
  gatewayProc=null;gatewayReady=null;
  await new Promise(r=>setTimeout(r,400));
  const info=await startGateway(port);
  if(info&&info.url)URL=info.url.replace('127.0.0.1','localhost');
  return info;}
 function createWindow(){const st=loadState();
  win=new BrowserWindow({width:st.width||1400,height:st.height||900,x:st.x,y:st.y,
   title:'NIKA Hub v'+APP_VERSION,icon:ICON_PATH,autoHideMenuBar:false,
   webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.loadURL(URL+'/?v='+APP_VERSION);
  /* rc.47: never leave a blank window. If the local page fails to
     load (core still starting after an update), retry a few times;
     the page itself also carries a paint guard with a Reload card. */
  let loadRetries=0;
  win.webContents.on('did-fail-load',(e,code,desc,url,isMain)=>{
   console.log('did-fail-load',code,desc,url);
   if(isMain&&loadRetries<5){loadRetries++;
    /* rc.90: never switch host mid-session. The session cookie is
       host-only; localhost -> 127.0.0.1 dropped it and sign-in looped.
       Server now listens on both loopbacks, so retry localhost. */
    setTimeout(()=>{if(win&&!win.isDestroyed())win.loadURL(URL+'/?v='+APP_VERSION);},1000*loadRetries);}});
  win.webContents.on('did-finish-load',()=>{loadRetries=0;});
  /* rc.96 responsiveness watchdog: if renderer hangs, offer Wait/Reload
     instead of Windows killing the App. */
  let unresponsiveShown=false,unresponsiveCooldownUntil=0;
  win.on('unresponsive',async()=>{if(unresponsiveShown||quitting||Date.now()<unresponsiveCooldownUntil)return;unresponsiveShown=true;
   console.log('renderer unresponsive');
   try{const r=await dialog.showMessageBox(win,{type:'warning',title:'NIKA Hub is not responding',
    message:'NIKA Hub is taking a long time to respond.',
    detail:'Your data, keys and settings are safe. Wait a few seconds, or reload the window — the gateway and your clients keep running either way.',
    buttons:['Wait','Reload window'],defaultId:0,cancelId:0});
    if(r.response===1&&win&&!win.isDestroyed())win.webContents.reloadIgnoringCache();
   }catch{} unresponsiveShown=false;unresponsiveCooldownUntil=Date.now()+5*60*1000;});
  win.on('responsive',()=>{console.log('renderer responsive again');});
  win.webContents.on('console-message',(e)=>{try{if(e.level==='error')console.log('page error:',e.message);}catch{}});
  win.webContents.setWindowOpenHandler(({url})=>{try{const u=new URL(url);if(u.protocol==='https:'||u.protocol==='http:')shell.openExternal(u.href);}catch{}return{action:'deny'};});
  win.on('close',e=>{saveState();if(!quitting){e.preventDefault();win.hide();}});
  win.on('resize',saveState);win.on('move',saveState);}


 /* rc.67: immediate branded update pop-up (owner request,
    Antigravity-style). The moment an update starts (bell click ->
    server progress phase checking/downloading/...), a separate
    branded window pops up with the download progress bar inside it.
    Progress no longer lives in the bell panel. Main window hides so
    only the pop-up shows, like Setup; on error/close it returns. */
 function openUpdateWindow(){
  if(updateWin&&!updateWin.isDestroyed()){updateWin.show();updateWin.focus();return;}
  updateWin=new BrowserWindow({width:560,height:360,center:true,resizable:false,
   minimizable:false,maximizable:false,alwaysOnTop:true,skipTaskbar:false,
   title:'NIKA Hub Update',icon:ICON_PATH,autoHideMenuBar:true,backgroundColor:'#0B1F33',
   webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});
  updateWin.setMenuBarVisibility(false);
  updateWin.loadURL(URL+'/update-window?v='+APP_VERSION);
  updateWin.on('closed',()=>{updateWin=null;updateWinClosedFor='downloading';
   if(win&&!win.isDestroyed()&&!quitting){win.show();win.focus();}});
  if(win&&!win.isDestroyed())win.hide();
  updateWin.show();updateWin.focus();}
 let updatePollTimer=null;
 function watchUpdateProgress(){
  if(updatePollTimer)return;
  let pollBusy=false;
  updatePollTimer=setInterval(async()=>{
   if(quitting||pollBusy)return;pollBusy=true;try{
   let p=null;try{p=await api('/api/update/progress');}catch{return;}
   if(!p)return;
   const active=['checking','downloading','verifying','installing'].includes(p.phase);
   const fresh=p.updated_at&&(Date.now()-Date.parse(p.updated_at)<15000);
   if(active&&fresh){
     if(updateWinClosedFor!==p.phase||p.phase==='installing')openUpdateWindow();
   }else if(p.phase==='error'&&fresh){
     openUpdateWindow();
   }
   if(updateWin&&!updateWin.isDestroyed()&&p.phase==='idle'){
     const w=updateWin;updateWin=null;w.close();}
   }finally{pollBusy=false;}
  },1000);
  if(updatePollTimer.unref)updatePollTimer.unref();}
 function openConsole(){if(!win||win.isDestroyed()){createWindow();return;}
  if(win.isMinimized())win.restore();win.show();win.focus();
  const u=win.webContents.getURL();
  if(!u||u==='about:blank'||win.webContents.isCrashed())win.loadURL(URL+'/?v='+APP_VERSION);}
 async function openHelpFile(rel,title){
  // Packaged: docs are asar-unpacked so the OS can open them; dev: repo path.
  const candidates=[path.join(__dirname,'..',rel),
   path.join(process.resourcesPath||'','app.asar.unpacked',rel)];
  for(const f of candidates){if(fs.existsSync(f)){
   const err=await shell.openPath(f);
   if(!err)return;
   console.log('openPath failed',f,err);break;}}
  // Fallback: show the content in a dialog, honestly.
  try{const content=fs.readFileSync(candidates[0],'utf8');
   await dialog.showMessageBox(win,{type:'info',title,message:title,
    detail:content.slice(0,3500)+(content.length>3500?'\n\n… (full text in '+rel+' inside the app folder)':''),
    buttons:['OK']});}
  catch(e){await dialog.showMessageBox(win,{type:'error',title,
   message:'Could not open '+title,detail:'Looked for '+rel+' in the app folder. Error: '+e.message,buttons:['OK']});}}
 function trayIcon(){const f=ICON_PATH;
  if(fs.existsSync(f)){const im=nativeImage.createFromPath(f);if(!im.isEmpty())return im.resize({width:16,height:16,quality:'best'});}
  return nativeImage.createEmpty();}
 async function checkUpdates(showResult){
  try{const tok=await consoleToken();const r=await (await fetch(URL+'/api/update/check',{headers:{'X-NIKA-Console-Token':tok},signal:AbortSignal.timeout(10000)})).json();
   console.log('Update check:',r.status);
   if(showResult&&win){const msg=JSON.stringify(r.message||'Update check finished.');
    const dl=r.status==='update_available'&&r.download_url?JSON.stringify(r.download_url):'null';
    win.webContents.executeJavaScript(
     '(function(){var dl='+dl+';if(dl&&confirm('+msg+'+"\\n\\nOpen the download page now?"))window.open(dl,"_blank");else if(!dl)alert('+msg+');})()').catch(()=>{});}
   return r;}catch(e){console.log('Update check failed:',e.message);
   if(showResult&&win)win.webContents.executeJavaScript('alert("Could not check for updates — the Hub core is not answering yet. Try again in a moment.")').catch(()=>{});}}

 // ---- rc.59 complete menu actions (real APIs / real UI clicks) ----
 async function consoleToken(){try{const cs=await session.defaultSession.cookies.get({url:URL,name:'nika_console'});return cs&&cs[0]?cs[0].value:''}catch{return ''}}
 async function api(pathname,method,body){
  let tok=await consoleToken();
  // rc.68: if the console cookie is not in the session yet (fresh
  // start / cache purge), prime it from the console page and re-read,
  // so the update pop-up watcher never silently 401s forever.
  if(!tok){try{await fetch(URL+'/',{signal:AbortSignal.timeout(5000)});}catch{} tok=await consoleToken();}
  const r=await fetch(URL+pathname,{method:method||'GET',signal:AbortSignal.timeout(15000),
   headers:{'X-NIKA-Console-Token':tok,'content-type':'application/json'},
   body:body===undefined?undefined:JSON.stringify(body)});
  const text=await r.text();let j=null;try{j=JSON.parse(text)}catch{}
  if(!r.ok)throw new Error((j&&(j.message||j.error))||('HTTP '+r.status));
  return j;}
 function js(code){if(win&&!win.isDestroyed())return win.webContents.executeJavaScript(code).catch(e=>{console.log('menu js',e.message)});return Promise.resolve();}
 function navigate(page){openConsole();return js('location.hash='+JSON.stringify('#/'+page)+';true');}
 async function clickAct(page,act,delay){
  await navigate(page);
  await new Promise(r=>setTimeout(r,delay||650));
  return js('(function(){var el=document.querySelector(\'[data-act="'+act+'"]\');if(el){el.click();return true}return false})()');}
 function notice(title,message){if(win)dialog.showMessageBox(win,{icon:ICON_PATH,type:'info',title,message,buttons:['OK']}).catch(()=>{});}
 function failNotice(title,e){if(win)dialog.showMessageBox(win,{type:'error',title,message:title,detail:String(e&&e.message||e),buttons:['OK']}).catch(()=>{});}
 let menuState={theme:'system',brainPaused:false};
 async function refreshMenu(){
  let start=false;try{start=!!app.getLoginItemSettings().openAtLogin}catch{}
  try{const st=await api('/api/menu/state');
   menuState={theme:st.theme||'system',brainPaused:!!st.brain_paused};}catch{}
  Menu.setApplicationMenu(Menu.buildFromTemplate(buildMenuTemplate(
   {theme:menuState.theme,brainPaused:menuState.brainPaused,startWithWindows:start},menuActions)));}
 const menuActions={
  about:()=>{navigate('about');},
  settings:()=>navigate('settings'),
  setStartWithWindows:(on)=>{try{app.setLoginItemSettings({openAtLogin:on});}catch(e){failNotice('Start with Windows failed',e);}refreshMenu();},
  restartGateway:async()=>{
   try{const st=await api('/api/menu/state').catch(()=>({in_flight:0}));
    if(st.in_flight>0){const r=await dialog.showMessageBox(win,{type:'warning',title:'Restart Gateway',
      message:st.in_flight+' request(s) are in progress. Restart anyway?',
      detail:'In-progress requests may fail. Your data, keys and settings are preserved.',
      buttons:['Cancel','Restart'],defaultId:0,cancelId:0});
     if(r.response!==1)return;}
    await restartGatewayProcess();
    notice('Restart Gateway','Gateway restarting — the window reloads in a few seconds.');
    setTimeout(()=>{if(win)win.webContents.reloadIgnoringCache();refreshMenu();},2500);
   }catch(e){failNotice('Restart Gateway failed',e);}},
  backup:()=>clickAct('settings','backup'),
  restoreBackup:async()=>{
   const r=await dialog.showMessageBox(win,{type:'warning',title:'Restore Backup',
    message:'Restore a backup?',
    detail:'You will choose the backup file and passphrase next, then type RESTORE. It applies on Hub restart; current data is kept as a pre-restore copy.',
    buttons:['Cancel','Continue'],defaultId:0,cancelId:0});
   if(r.response===1)clickAct('settings','restore');},
  quit:()=>{quitting=true;app.quit();},
  addProvider:()=>clickAct('providers','open-connect'),
  addClient:()=>clickAct('clients','add-client'),
  refreshModels:async()=>{try{notice('Refresh Models','Checking provider catalogues for new models…');
    await api('/api/watchers/run','POST',{});await navigate('models');
    notice('Refresh Models','Discovery check complete. New models wait for your approval on Models.');
   }catch(e){failNotice('Refresh Models failed',e);}},
  testConnections:async()=>{try{notice('Test Connections','Checking provider connections (no tokens spent)…');
    const r=await api('/api/models/health/check','POST',{});
    const s=r.summary||{};
    notice('Test Connections','Checked '+(r.checked||0)+' models: '+(s.green||0)+' live, '+(s.yellow||0)+' unstable, '+(s.red||0)+' dead, '+(s.unknown||0)+' unknown.');
    navigate('providers');
   }catch(e){failNotice('Test Connections failed',e);}},
  copyEndpoint:()=>{clipboard.writeText(URL);notice('Copy Endpoint','Copied: '+URL);},
  setBrainPaused:async(on)=>{try{await api('/api/brain/pause','POST',{paused:on});
    menuState.brainPaused=on;notice('Pause Brain',on?'Brain paused. Guardrails, routing and failover keep running.':'Brain resumed.');
   }catch(e){failNotice('Pause Brain failed',e);}refreshMenu();},
  navigate:(page)=>navigate(page),
  toggleSidebar:()=>{openConsole();js('(function(){var sb=document.getElementById("sidebar");if(!sb)return false;var hidden=sb.style.display==="none";sb.style.display=hidden?"":"none";return true})()');},
  setTheme:async(v)=>{try{await api('/api/settings','POST',{theme:v});menuState.theme=v;
    if(win)win.webContents.reloadIgnoringCache();
   }catch(e){failNotice('Theme failed',e);}setTimeout(refreshMenu,800);},
  reload:()=>{if(win)win.webContents.reloadIgnoringCache();},
  userGuide:()=>navigate('guide'),
  tutorial:()=>clickAct('guide','guide-tour-start'),
  keyboardShortcuts:()=>notice('Keyboard Shortcuts',
   'Ctrl+, Settings\nCtrl+Q Quit\nCtrl+Z / Ctrl+Shift+Z Undo / Redo\nCtrl+X / C / V / A Cut / Copy / Paste / Select All\nCtrl+Shift+P Add Provider\nCtrl+Shift+C Add Client\nCtrl+Shift+M Refresh Models\nCtrl+Shift+T Test Connections\nCtrl+Shift+E Copy Endpoint\nCtrl+1 Overview · Ctrl+2 Live Traffic · Ctrl+3 Activity Log\nCtrl+B Toggle Sidebar\nCtrl++ / Ctrl+- / Ctrl+0 Zoom In / Out / Reset\nCtrl+R Reload\nCtrl+Shift+G User Guide\nCtrl+/ Keyboard Shortcuts\nCtrl+K Command palette'),
  checkForUpdates:()=>checkUpdates(true),
  openLogsFolder:async()=>{const dir=process.env.NIKA_DATA||app.getPath('userData');
   try{fs.mkdirSync(dir,{recursive:true});}catch{}
   const err=await shell.openPath(dir);if(err)failNotice('Open Logs Folder failed',new Error(err+' ('+dir+')'));},
  exportDiagnostics:async()=>{try{const tok=await consoleToken();
    const r=await fetch(URL+'/api/diagnostics/bundle',{headers:{'X-NIKA-Console-Token':tok},signal:AbortSignal.timeout(30000)});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const text=await r.text();
    const save=await dialog.showSaveDialog(win,{title:'Export Diagnostics',
     defaultPath:'nika-diagnostics.json',filters:[{name:'JSON',extensions:['json']}]});
    if(save.canceled||!save.filePath)return;
    fs.writeFileSync(save.filePath,text);
    notice('Export Diagnostics','Saved scrubbed diagnostics to '+save.filePath+'\nNo keys, tokens, credentials or message content included.');
   }catch(e){failNotice('Export Diagnostics failed',e);}},
  reportProblem:async()=>{const detail='NIKA Hub v'+APP_VERSION+'\nGateway: '+URL+
    '\n\nDescribe the problem, what you clicked, and any Activity Log error. '+
    'Export Diagnostics (Help menu) creates a scrubbed file you can share — it contains no keys, tokens or message content.';
   const r=await dialog.showMessageBox(win,{icon:ICON_PATH,type:'info',title:'Report a Problem',
    message:'Report a problem',detail,buttons:['Copy report details','Export diagnostics','Close'],defaultId:0,cancelId:2});
   if(r.response===0){clipboard.writeText(detail);notice('Report a Problem','Report details copied — paste them to Awore / support.');}
   else if(r.response===1)menuActions.exportDiagnostics();}
 };
 // Cache purge on upgrade: stale UI cache must never keep a flawed old
 // view. Only HTTP/code caches are cleared; owner data, vault, settings
 // and localStorage (theme + language) are preserved.
 async function purgeCacheOnUpgrade(){
  // rc.21: purge UI cache on EVERY launch (local app, negligible cost).
  // Version-file-only purge failed owners whose last-version already
  // matched while a stale UI/dark view persisted. Owner data, vault,
  // settings and localStorage are preserved; only code/HTTP caches go.
  const vf=path.join(app.getPath('userData'),'last-version.json');
  let last=null;try{last=JSON.parse(fs.readFileSync(vf,'utf8')).version}catch{}
  const cur=app.getVersion();
  try{await session.defaultSession.clearCache();}catch(e){console.log('clearCache',e.message)}
  try{await session.defaultSession.clearStorageData({storages:['cachestorage','serviceworkers','shadercache','httpcache']});}catch(e){console.log('clearStorageData',e.message)}
  try{fs.writeFileSync(vf,JSON.stringify({version:cur,previous:last,at:new Date().toISOString()}))}catch{}
  console.log('UI cache purged',last,'->',cur);}
 // Installer language: NSIS writes installer-language.txt beside the exe
 // and HKCU value; first launch adopts it if owner has not chosen yet.
 function installerLanguage(){
  const map={1033:'en',1049:'ru',3082:'es',1036:'fr',1031:'de',1046:'pt',1025:'ar',2052:'zh',1081:'hi',1130:'yo',en:'en',ru:'ru',es:'es',fr:'fr',de:'de',pt:'pt',ar:'ar',zh:'zh',hi:'hi',yo:'yo'};
  try{const f=path.join(path.dirname(process.execPath),'installer-language.txt');
   const v=fs.readFileSync(f,'utf8').trim().toLowerCase();return map[v]||null}catch{return null}}
 app.setAboutPanelOptions({iconPath:ICON_PATH,applicationName:'NIKA Hub',applicationVersion:APP_VERSION,copyright:'Copyright (C) OTSI Ltd',credits:'NIKA Hub by OTSI Ltd — private gateway for Jael'});
 app.whenReady().then(async ()=>{
  await purgeCacheOnUpgrade();
  process.env.NIKA_INSTALLER_LANG=installerLanguage()||'';
  // Owner data lives in the per-user app-data folder (writable, survives
  // install/uninstall), never in Program Files.
  process.env.NIKA_DATA=process.env.NIKA_DATA||path.join(app.getPath('userData'),'data');
  fs.mkdirSync(process.env.NIKA_DATA,{recursive:true});
  let info=null;
  try{info=await startGateway(+process.env.PORT);} // rc.97 utility process, resilient fallback port
  catch(e){await dialog.showMessageBox({type:'error',title:'NIKA Hub could not start',
    message:'NIKA Hub could not start its local gateway.',
    detail:'Reason: '+e.message+'\n\nClose the program using the port, then start NIKA Hub again. Your data is safe.',
    buttons:['OK']});quitting=true;app.quit();return;}
  if(info&&info.url)URL=info.url.replace('127.0.0.1','localhost');
  // Wait until the core answers before showing the app window.
  for(let i=0;i<50;i++){try{const r=await fetch(URL.replace('localhost','127.0.0.1')+'/healthz',{signal:AbortSignal.timeout(2000)});if(r.ok)break;}catch{} await new Promise(r=>setTimeout(r,200));}
  createWindow();
  watchUpdateProgress();
  if(info&&info.fallback){const old=info.existingHub&&info.existingHub.isHub;
   dialog.showMessageBox(win,{type:'info',title:'NIKA Hub is running',
    message:'Port '+info.preferred+' was already in use'+(old?' by NIKA Hub '+info.existingHub.version+' (probably still in the system tray)':' by another program')+'.',
    detail:'No problem — this Hub is running at '+URL+' and your clients have been updated to this endpoint.\n\nTip: quit the older Hub from the system tray (right-click its icon → Quit) so only one Hub runs.',
    buttons:['OK']}).catch(()=>{});}
  try{tray=new Tray(trayIcon());tray.setToolTip('NIKA Hub — private gateway for Jael');
   tray.setContextMenu(Menu.buildFromTemplate([
    {label:'Open NIKA Hub',click:openConsole},
    {label:'Check for updates',click:()=>checkUpdates(true)},
    {label:'Start Hub when I sign in',type:'checkbox',checked:(()=>{try{return app.getLoginItemSettings().openAtLogin}catch{return false}})(),click:(item)=>{try{app.setLoginItemSettings({openAtLogin:item.checked});}catch(e){}}},
    {type:'separator'},
    {label:'Quit (stops Hub)',click:()=>{quitting=true;app.quit();}}]));
   tray.on('click',()=>{win&&win.isVisible()?win.hide():openConsole();});}catch(e){console.log('Tray unavailable:',e.message);}
  await refreshMenu();
  checkUpdates(false);
  /* rc.97 watchdog: main-process heartbeat, independent of renderer.
     Gateway blocked in its own process -> dialog from unblocked main. */
  /* rc.103: heartbeat false positives under load kept popping this dialog.
     Cause: 3 fails (~15s) triggered it and Wait reset the counter, so it
     repeated every ~15s while the gateway was merely busy. Now: 6 fails
     over a backoff schedule, a recovery recheck before showing, and a
     5-minute cooldown after Wait — no repeated popup. */
  let healthFails=0,watchdogShown=false,restarting=false,watchdogCooldownUntil=0;
  const healthOk=async()=>{try{const r=await fetch(URL.replace('localhost','127.0.0.1')+'/healthz',{signal:AbortSignal.timeout(5000)});return r.ok;}catch{return false;}};
  const heartbeatTick=async()=>{
   if(quitting)return;
   let delay=10000;
   if(!restarting&&!watchdogShown){
    if(await healthOk()){healthFails=0;}
    else{healthFails++;delay=Math.min(30000,10000*Math.pow(2,Math.min(healthFails,2)));
     if(healthFails>=6&&Date.now()>=watchdogCooldownUntil){
      /* Auto-dismiss recovery: recheck once more; busy-but-recovered
         gateway never sees the dialog. */
      if(await healthOk()){healthFails=0;}
      else{watchdogShown=true;healthFails=0;
       try{const r=await dialog.showMessageBox(win,{type:'warning',title:'NIKA Hub gateway is not responding',
        message:'The gateway has not answered for over a minute.',
        detail:'Your data, keys and settings are safe. Wait (this will not pop up again for 5 minutes), or restart the gateway — the window stays open and clients reconnect automatically.',
        buttons:['Wait','Restart gateway'],defaultId:0,cancelId:0});
        if(r.response===1){restarting=true;
         try{await restartGatewayProcess();
          if(win&&!win.isDestroyed())win.webContents.reloadIgnoringCache();}
         catch(e2){console.log('gateway restart',e2.message);}
         restarting=false;}
        else watchdogCooldownUntil=Date.now()+5*60*1000;
       }catch{} watchdogShown=false;}}}}
   const t=setTimeout(heartbeatTick,delay);if(t.unref)t.unref();};
  heartbeatTick();
 });
 app.on('before-quit',()=>{quitting=true;saveState();if(gatewayProc){try{gatewayProc.kill();}catch{}}});
 app.on('window-all-closed',()=>{});
}
