/* rc84: rc.83 owner update failed overwriting the running exe
   ("Unable to open file for writing"). Old CloseRunningHub force-killed
   by image name ~30s then proceeded regardless into File /r.
   Fix: verified install-dir-only shutdown, Retry/Cancel, unique staging,
   rename swap, backup KEPT until finalisation (exe/asar, Uninstall.exe,
   marker, registration read-back) succeeds, rollback on any failure.
   This suite: (a) static ordering assertions on installer.nsi/ps1,
   (b) EXECUTABLE simulation of the same algorithm on a real filesystem
   (rename swap, staging failure, swap failure, finalisation rollback,
   Retry/Cancel, same-name-outside filter). The simulation mirrors the
   NSIS logic; it does not execute NSIS/PowerShell on Windows — real
   Windows acceptance remains outstanding and is NOT claimed here. */
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import assert from 'node:assert';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
let pass=0,fail=0;
const t=(n,fn)=>{try{fn();pass++;console.log('PASS',n)}catch(e){fail++;console.log('FAIL',n,e.message)}};
const nsi=read('electron/installer.nsi');
const ps=read('electron/close-running-hub.ps1');
const main=read('electron/main.js');
const section=nsi.slice(nsi.indexOf('Section "Install"'));

/* ---- static: shutdown scoping ---- */
t('no taskkill anywhere in installer or helper (never /T, never image-wide)',()=>{
  assert.ok(!/taskkill(\.exe)?["'\s]/i.test(nsi.replace(/;.*$/gm,'')));
  assert.ok(!/taskkill/i.test(ps.replace(/#.*$/gm,'')));
});
t('shutdown scoped to install-dir executables, Setup excluded',()=>{
  assert.ok(ps.includes('StartsWith($root'));
  assert.ok(ps.includes('$_.ProcessId -ne $ExcludePid'));
  assert.ok(ps.includes('$setupFull'));
  assert.ok(nsi.includes('-InstallDir "$INSTDIR"'));
  assert.ok(nsi.includes('-SetupPath "$EXEPATH"'));
});
t('graceful quit signal, WM_CLOSE, bounded force, verify gone',()=>{
  assert.ok(ps.includes("'--quit-for-update'"));
  assert.ok(ps.includes('CloseMainWindow'));
  assert.ok(ps.includes('Stop-Process -Id $p.ProcessId -Force'));
  assert.ok(ps.includes('Wait-Gone 15'));
  assert.ok(ps.includes('exit 3'));
  assert.ok(main.includes("argv||[]).includes('--quit-for-update')"));
  assert.ok(main.includes('quitting=true;app.quit()'));
});
t('close result gates install: Retry/Cancel, abort before overwrite',()=>{
  assert.ok(nsi.includes('MB_RETRYCANCEL'));
  assert.ok(!nsi.includes('MB_ABORTRETRYIGNORE'));
  assert.ok(section.indexOf('Call CloseHubWithRetry')<section.indexOf('File /r'));
});

/* ---- static: staging / backup / finalisation ordering ---- */
t('unique staging+backup paths; pre-existing folder never marker-deleted',()=>{
  assert.ok(section.includes('"$INSTDIR.nika-staging-$UniqueSuffix"'));
  assert.ok(section.includes('"$INSTDIR.nika-backup-$UniqueSuffix"'));
  assert.ok(section.includes('GetTickCount')&&section.includes('GetCurrentProcessId'));
  // old defect: RMDir /r on a folder solely because marker existed
  assert.ok(!/IfFileExists "\$StageDir\\\.nika-staging" 0 \w+\s*\n\s*RMDir/.test(section));
  assert.ok(!/IfFileExists "\$BackupDir\\\.nika-backup" 0 \w+\s*\n\s*RMDir/.test(section));
});
t('backup deleted only AFTER exe/asar, Uninstall.exe, marker, registration read-back',()=>{
  const del=section.indexOf('RMDir /r /REBOOTOK "$BackupDir"');
  assert.ok(del>0);
  for(const needle of ['swap_done:','IfFileExists "$INSTDIR\\${EXENAME}"',
    'IfFileExists "$INSTDIR\\resources\\app.asar"','WriteUninstaller "$INSTDIR\\Uninstall.exe"',
    'FileOpen $4 "$INSTDIR\\.nika-ai-hub-install" w',
    'ReadRegStr $0 HKCU','"DisplayVersion"','uninstall registration could not be verified']){
    assert.ok(section.indexOf(needle)>-1&&section.indexOf(needle)<del,needle);
  }
  assert.equal((section.match(/RMDir \/r \/REBOOTOK "\$BackupDir"/g)||[]).length,1);
});
t('finalisation failure restores backup + prior registration, keeps backup on rename failure',()=>{
  const fin=section.slice(section.indexOf('\n  finalise_failed:'));
  assert.ok(fin.includes('Rename "$INSTDIR" "$FailedDir"'));
  assert.ok(fin.includes('Rename "$BackupDir" "$INSTDIR"'));
  assert.ok(fin.includes('preserved at $BackupDir'));
  assert.ok(fin.includes('"$OldDisplayVersion"'));
  assert.ok(fin.includes('DeleteRegKey HKCU'));
  assert.ok(!fin.includes('RMDir /r "$BackupDir"'));
});
t('staged payload verified non-empty before swap; version is rc.84',()=>{
  assert.ok(section.includes('FileSeek $4 0 END $5'));
  assert.ok(section.indexOf('staged_ok:')<section.indexOf('Rename "$INSTDIR" "$BackupDir"'));
  assert.ok(nsi.includes('!define APPVERSION "1.0.0-rc.103"'));
  assert.ok(nsi.includes('VIProductVersion "1.0.0.87"'));
  assert.ok(!nsi.includes('rc.83"'));
});
t('uninstall uses same verified close; owner data never deleted',()=>{
  const un=nsi.slice(nsi.indexOf('Section "Uninstall"'));
  assert.ok(un.indexOf('Call un.CloseHubWithRetry')<un.indexOf('RMDir /r "$INSTDIR"'));
  assert.ok(!/RMDir[^\n]*(APPDATA|userData)/i.test(nsi));
});

/* ---- executable simulation of the installer algorithm ---- */
function makeWorld(){
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'nika-rc84-'));
  const inst=path.join(base,'NIKA AI HUB'), data=path.join(base,'appdata');
  fs.mkdirSync(path.join(inst,'resources'),{recursive:true});
  fs.mkdirSync(data,{recursive:true});
  fs.writeFileSync(path.join(inst,'NIKA AI HUB.exe'),'OLD-EXE');
  fs.writeFileSync(path.join(inst,'resources','app.asar'),'OLD-ASAR');
  fs.writeFileSync(path.join(inst,'.nika-ai-hub-install'),'old marker');
  fs.writeFileSync(path.join(data,'hub.db'),'OWNER-DB');
  fs.writeFileSync(path.join(data,'vault'),'OWNER-KEYS');
  return {base,inst,data,reg:{DisplayVersion:'1.0.0-rc.83',InstallLocation:inst}};
}
/* Mirrors installer.nsi: close(retry/cancel) -> unique staging -> verify
   -> swap -> finalise(exe/asar, uninstaller, marker, registration)
   -> delete backup. opts inject failures at each stage. */
function simulate(w,opts={}){
  const log=[]; let suffix=opts.suffix||'111-222',counter=0;
  const unique=(kind)=>{let p;do{p=`${w.inst}.nika-${kind}-${suffix}${counter?'-'+counter:''}`;counter++;}
    while(fs.existsSync(p)&&fs.readdirSync(p).length);counter=0;return p;};
  // close with Retry/Cancel
  let attempts=0;
  while(true){attempts++;
    if(opts.closeFailures>=attempts){log.push('close-failed');
      if(opts.userChoice==='cancel'){log.push('cancel-abort');return{ok:false,log,attempts};}
      log.push('retry');continue;}
    log.push('closed');break;}
  const stage=unique('staging'),backup=unique('backup');
  fs.mkdirSync(path.join(stage,'resources'),{recursive:true});
  fs.writeFileSync(path.join(stage,'.nika-staging'),'marker '+suffix);
  fs.writeFileSync(path.join(stage,'NIKA AI HUB.exe'),opts.zeroExe?'':'NEW-EXE');
  fs.writeFileSync(path.join(stage,'resources','app.asar'),opts.zeroAsar?'':'NEW-ASAR');
  const stagedOk=['NIKA AI HUB.exe','resources/app.asar'].every(f=>{
    const p=path.join(stage,f);return fs.existsSync(p)&&fs.statSync(p).size>0;})
    &&fs.existsSync(path.join(stage,'.nika-staging'));
  if(!stagedOk){fs.rmSync(stage,{recursive:true});log.push('staging-abort');
    return{ok:false,log,attempts};}
  fs.rmSync(path.join(stage,'.nika-staging'));
  const oldReg={...w.reg};
  try{ if(opts.swapLocked)throw new Error('locked');
    fs.renameSync(w.inst,backup);log.push('install-to-backup');
  }catch{ fs.rmSync(stage,{recursive:true});log.push('locked-abort');
    return{ok:false,log,attempts};}
  try{ if(opts.swapFails)throw new Error('swap');
    fs.renameSync(stage,w.inst);log.push('staging-to-install');
  }catch{ fs.renameSync(backup,w.inst);fs.rmSync(stage,{recursive:true});
    log.push('swap-rollback');return{ok:false,log,attempts};}
  // finalisation, backup retained throughout
  const finFail=opts.failAt||null;
  const steps=[['exe',()=>fs.existsSync(path.join(w.inst,'NIKA AI HUB.exe'))],
    ['asar',()=>fs.existsSync(path.join(w.inst,'resources','app.asar'))],
    ['uninstaller',()=>{if(finFail!=='uninstaller')
      fs.writeFileSync(path.join(w.inst,'Uninstall.exe'),'UN');
      return fs.existsSync(path.join(w.inst,'Uninstall.exe'));}],
    ['marker',()=>{if(finFail!=='marker')
      fs.writeFileSync(path.join(w.inst,'.nika-ai-hub-install'),'new marker');
      return fs.existsSync(path.join(w.inst,'.nika-ai-hub-install'));}],
    ['registration',()=>{if(finFail!=='registration')
      Object.assign(w.reg,{DisplayVersion:'1.0.0-rc.103',InstallLocation:w.inst,
        UninstallString:`"${w.inst}\\Uninstall.exe"`});
      return w.reg.DisplayVersion==='1.0.0-rc.103'&&!!w.reg.UninstallString;}]];
  for(const [name,fn] of steps){
    if(!fn()){log.push('finalise-failed:'+name);
      assert.ok(fs.existsSync(backup),'backup must exist at finalisation failure');
      const failed=unique('failed');
      fs.renameSync(w.inst,failed);fs.renameSync(backup,w.inst);
      fs.rmSync(path.join(w.inst,'.nika-backup'),{force:true});
      fs.rmSync(failed,{recursive:true});w.reg=oldReg;log.push('restored');
      return{ok:false,log,attempts};}
    log.push('finalised:'+name);}
  fs.rmSync(backup,{recursive:true});log.push('backup-deleted');
  return{ok:true,log,attempts};
}
const exe=w=>fs.readFileSync(path.join(w.inst,'NIKA AI HUB.exe'),'utf8');
const dataOk=w=>fs.readFileSync(path.join(w.data,'hub.db'),'utf8')==='OWNER-DB'
  &&fs.readFileSync(path.join(w.data,'vault'),'utf8')==='OWNER-KEYS';

t('SIM success: swap, finalise in order, backup deleted last, data intact',()=>{
  const w=makeWorld();const r=simulate(w);
  assert.ok(r.ok);assert.equal(exe(w),'NEW-EXE');assert.ok(dataOk(w));
  assert.ok(r.log.indexOf('backup-deleted')>r.log.indexOf('finalised:registration'));
  assert.equal(w.reg.DisplayVersion,'1.0.0-rc.103');
});
t('SIM shutdown failure then Retry succeeds; Cancel aborts untouched',()=>{
  let w=makeWorld();let r=simulate(w,{closeFailures:2,userChoice:'retry'});
  assert.ok(r.ok&&r.attempts===3);
  w=makeWorld();r=simulate(w,{closeFailures:99,userChoice:'cancel'});
  assert.ok(!r.ok);assert.equal(exe(w),'OLD-EXE');assert.ok(dataOk(w));
  assert.equal(w.reg.DisplayVersion,'1.0.0-rc.83');
});
t('SIM staging failure (zero-byte asar/exe) aborts, old install intact',()=>{
  for(const o of [{zeroAsar:true},{zeroExe:true}]){
    const w=makeWorld();const r=simulate(w,o);
    assert.ok(!r.ok&&r.log.includes('staging-abort'));
    assert.equal(exe(w),'OLD-EXE');assert.ok(dataOk(w));}
});
t('SIM pre-existing marker folder untouched by unique staging',()=>{
  const w=makeWorld();
  const planted=`${w.inst}.nika-staging-111-222`;
  fs.mkdirSync(planted);fs.writeFileSync(path.join(planted,'.nika-staging'),'planted');
  fs.writeFileSync(path.join(planted,'keep.txt'),'KEEP');
  const r=simulate(w);assert.ok(r.ok);
  assert.equal(fs.readFileSync(path.join(planted,'keep.txt'),'utf8'),'KEEP');
});
t('SIM locked swap aborts before overwrite; swap failure rolls back',()=>{
  let w=makeWorld();let r=simulate(w,{swapLocked:true});
  assert.ok(!r.ok&&r.log.includes('locked-abort'));assert.equal(exe(w),'OLD-EXE');
  w=makeWorld();r=simulate(w,{swapFails:true});
  assert.ok(!r.ok&&r.log.includes('swap-rollback'));
  assert.equal(exe(w),'OLD-EXE');assert.ok(dataOk(w));
});
t('SIM finalisation failure at each stage restores old install+registration',()=>{
  for(const failAt of ['uninstaller','marker','registration']){
    const w=makeWorld();const r=simulate(w,{failAt});
    assert.ok(!r.ok&&r.log.includes('restored'),failAt);
    assert.equal(exe(w),'OLD-EXE',failAt);
    assert.equal(fs.readFileSync(path.join(w.inst,'.nika-ai-hub-install'),'utf8'),'old marker');
    assert.equal(w.reg.DisplayVersion,'1.0.0-rc.83',failAt);
    assert.ok(dataOk(w),failAt);}
});
t('SIM same-name process filter: only install-dir paths selected',()=>{
  const root='C:\\Users\\O\\AppData\\Local\\Programs\\NIKA AI HUB\\';
  const setup='C:\\Users\\O\\Downloads\\Setup.exe';
  const sel=(procs)=>procs.filter(p=>p.path&&p.pid!==999&&p.pid!==555
    &&p.path.toLowerCase().startsWith(root.toLowerCase())&&p.path!==setup);
  const got=sel([
    {pid:1,path:root+'NIKA AI HUB.exe'},
    {pid:2,path:root+'resources\\helper.exe'},
    {pid:3,path:'C:\\Other\\NIKA AI HUB.exe'},               // same name elsewhere
    {pid:4,path:root.slice(0,-1)+'2\\NIKA AI HUB.exe'},       // sibling prefix trick
    {pid:555,path:root+'NIKA AI HUB.exe'},                    // excluded PID
    {pid:6,path:setup},                                       // Setup itself
    {pid:7,path:null}]).map(p=>p.pid);
  assert.deepEqual(got,[1,2]);
  assert.ok(ps.includes("TrimEnd('\\') + '\\'")); // trailing slash defeats prefix trick
});
/* ---- rc.84 audit fixes: crash recovery, registration, PID, uninstall ---- */
t('crash recovery in .onInit before install-location adoption',()=>{
  const oninit=nsi.slice(nsi.indexOf('Function .onInit'),nsi.indexOf('Function StrContains'));
  assert.ok(nsi.includes('Function RecoverInterruptedSwap'));
  assert.ok(oninit.indexOf('Call RecoverInterruptedSwap')>-1);
  assert.ok(oninit.indexOf('Call RecoverInterruptedSwap')<oninit.indexOf('repair_none:'));
  const rec=nsi.slice(nsi.indexOf('Function RecoverInterruptedSwap'),nsi.indexOf('Function .onInit'));
  assert.ok(rec.includes('"$RecoverDir.nika-backup-*"'));
  assert.ok(rec.includes('"$R5\\$R6\\.nika-ai-hub-install"'));
  assert.ok(rec.includes('"$R5\\$R6\\${EXENAME}"'));
  assert.ok(rec.includes('Rename "$BackupDir" "$RecoverDir"'));
  assert.ok(!rec.includes('RMDir /r "$BackupDir"')); // never destroy only backup
  assert.ok(rec.includes('preserved at $BackupDir'));
  // stale staging: content-validated, no install marker, one sibling
  assert.ok(rec.includes('Push "NIKA Hub staging"'));
  assert.ok(rec.includes('IfFileExists "$R5\\$R6\\.nika-ai-hub-install" staging_next'));
});
t('full registration capture/restore incl. language',()=>{
  for(const v of ['$OldRegName','$OldRegPublisher','$OldRegComments','$OldRegIcon',
    '$OldRegUninstall','$OldRegQuietUninstall','$OldRegUrl','$OldRegSize',
    '$OldRegLocation','$OldRegDate','$OldRegNoModify','$OldRegNoRepair','$OldLang']){
    assert.ok((section.match(new RegExp(v.replace('$','\\$'),'g'))||[]).length>=2,v);}
  const fin=section.slice(section.indexOf('\n  finalise_failed:'));
  assert.ok(fin.includes('"EstimatedSize" $OldRegSize'));
  assert.ok(fin.includes('"InstallDate" "$OldRegDate"'));
});
t('language critical-verified; shortcuts non-critical reported, before backup delete',()=>{
  const del=section.indexOf('RMDir /r /REBOOTOK "$BackupDir"');
  assert.ok(section.indexOf('installer language could not be saved')<del);
  assert.ok(section.indexOf('Warning (non-critical)')<del);
  assert.ok(section.includes('NON-CRITICAL'));
});
t('PID re-verified at kill time; uninstaller marker before close',()=>{
  assert.ok(ps.includes('function Test-StillHub'));
  assert.ok(ps.includes('if (Test-StillHub $p.ProcessId)'));
  const uninit=nsi.slice(nsi.indexOf('Function un.onInit'),nsi.indexOf('!macro BrandProgressArea'));
  assert.ok(uninit.indexOf('.nika-ai-hub-install')<uninit.indexOf('Call un.CloseHubWithRetry'));
  const un=nsi.slice(nsi.indexOf('Section "Uninstall"'));
  assert.ok(un.indexOf('un_marker_ok:')<un.indexOf('Call un.CloseHubWithRetry'));
});
/* Simulation of RecoverInterruptedSwap: interrupted between renames. */
function recover(w,opts={}){
  const log=[];
  const complete=fs.existsSync(path.join(w.inst,'.nika-ai-hub-install'))
    &&fs.existsSync(path.join(w.inst,'NIKA AI HUB.exe'));
  if(complete)return{ok:true,log:['complete']};
  const parent=path.dirname(w.inst),base=path.basename(w.inst);
  const backups=fs.readdirSync(parent).filter(n=>n.startsWith(base+'.nika-backup-'))
    .map(n=>path.join(parent,n))
    .filter(p=>fs.existsSync(path.join(p,'.nika-ai-hub-install'))
      &&fs.existsSync(path.join(p,'NIKA AI HUB.exe')));
  if(!backups.length)return{ok:true,log:['fresh']};
  const backup=backups[0];
  if(opts.locked){log.push('abort-backup-preserved');return{ok:false,log,backup};}
  let aside=null;
  if(fs.existsSync(w.inst)){aside=w.inst+'.nika-failed-recovery-1';
    fs.renameSync(w.inst,aside);log.push('incomplete-aside');}
  try{ if(opts.restoreFails)throw new Error('rename');
    fs.renameSync(backup,w.inst);log.push('restored');
  }catch{ if(aside)fs.renameSync(aside,w.inst);
    log.push('abort-backup-preserved');return{ok:false,log,backup};}
  fs.rmSync(path.join(w.inst,'.nika-backup'),{force:true});
  if(aside)fs.rmSync(aside,{recursive:true});
  // validated stale staging cleanup
  for(const n of fs.readdirSync(parent).filter(n=>n.startsWith(base+'.nika-staging-'))){
    const p=path.join(parent,n),m=path.join(p,'.nika-staging');
    if(fs.existsSync(m)&&!fs.existsSync(path.join(p,'.nika-ai-hub-install'))
      &&fs.readFileSync(m,'utf8').includes('NIKA Hub staging')){
      fs.rmSync(p,{recursive:true});log.push('staging-cleaned');break;}}
  return{ok:true,log};
}
function interruptedWorld(incomplete){
  const w=makeWorld();
  const backup=w.inst+'.nika-backup-111-222';
  fs.renameSync(w.inst,backup); // crash after first rename
  if(incomplete){fs.mkdirSync(w.inst);fs.writeFileSync(path.join(w.inst,'partial.txt'),'PARTIAL');}
  return{w,backup};
}
t('SIM crash between renames: missing install restored from backup',()=>{
  const{w}=interruptedWorld(false);const r=recover(w);
  assert.ok(r.ok&&r.log.includes('restored'));assert.equal(exe(w),'OLD-EXE');
  assert.ok(dataOk(w));
});
t('SIM crash with incomplete folder: aside, restore, partial removed',()=>{
  const{w}=interruptedWorld(true);const r=recover(w);
  assert.ok(r.ok);assert.equal(exe(w),'OLD-EXE');
  assert.ok(!fs.existsSync(path.join(w.inst,'partial.txt')));assert.ok(dataOk(w));
});
t('SIM locked/restore-failure: abort, only backup preserved untouched',()=>{
  for(const o of [{locked:true},{restoreFails:true}]){
    const{w,backup}=interruptedWorld(true);const r=recover(w,o);
    assert.ok(!r.ok);assert.ok(fs.existsSync(path.join(backup,'NIKA AI HUB.exe')));
    assert.equal(fs.readFileSync(path.join(backup,'NIKA AI HUB.exe'),'utf8'),'OLD-EXE');}
});
t('SIM invalid backup ignored; validated staging cleaned, planted kept',()=>{
  const{w,backup}=interruptedWorld(false);
  fs.rmSync(path.join(backup,'.nika-ai-hub-install')); // invalid: no marker
  let r=recover(w);assert.ok(r.log.includes('fresh'));
  assert.ok(fs.existsSync(backup)); // never destroyed
  const w2=interruptedWorld(false).w;
  const good=w2.inst+'.nika-staging-1',bad=w2.inst+'.nika-staging-2';
  fs.mkdirSync(good);fs.writeFileSync(path.join(good,'.nika-staging'),'NIKA Hub staging 1.0.0-rc.103 x');
  fs.mkdirSync(bad);fs.writeFileSync(path.join(bad,'.nika-staging'),'planted');
  fs.writeFileSync(path.join(bad,'keep.txt'),'KEEP');
  r=recover(w2);assert.ok(r.ok&&r.log.includes('staging-cleaned'));
  assert.ok(!fs.existsSync(good));
  assert.equal(fs.readFileSync(path.join(bad,'keep.txt'),'utf8'),'KEEP');
});
t('cwd leaves staging/install before rename (owner acceptance defect)',()=>{
  const extract=section.indexOf('SetOutPath "$StageDir"');
  const leave=section.indexOf('SetOutPath "$R8"',extract);
  const swap=section.indexOf('Rename "$StageDir" "$INSTDIR"');
  assert.ok(extract>=0&&leave>extract&&swap>leave);
  const fin=section.indexOf('\n  finalise_failed:');
  assert.ok(section.indexOf('SetOutPath "$R8"',fin)<section.indexOf('Rename "$INSTDIR" "$FailedDir"',fin));
  assert.ok(section.includes('swap_stage_retry'));
  assert.ok(section.includes('GetLastError'));
  assert.ok(section.includes('could not restore the previous folder automatically'));
});
console.log(`\nrc84-installer-lock: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);