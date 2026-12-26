/* rc68: rc.66->rc.67 owner saw NO Setup pop-up. Force-show must not
   depend on one early ShowWindow: Banner topmost pop-up + repeated
   restore/topmost/foreground + spawn outcome logging. */
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
let pass=0,fail=0;
const t=(n,fn)=>{try{fn();pass++;console.log('PASS',n)}catch(e){fail++;console.log('FAIL',n,e.message)}};
t('version rc68',()=>assert.equal(JSON.parse(read('package.json')).version,'1.0.0-rc.103'));
t('installer Banner pop-up in update mode, destroyed before relaunch',()=>{
  const nsi=read('electron/installer.nsi');
  assert.ok(nsi.includes('Banner::show /NOUNLOAD "NIKA Hub update'));
  assert.ok((nsi.match(/Banner::destroy/g)||[]).length>=3);
  assert.ok(nsi.indexOf('Banner::show')<nsi.indexOf('Call CloseHubWithRetry',nsi.indexOf('Section "Install"')));
});
t('force-show repeated GUIInit+PRE+section, restore+topmost+foreground',()=>{
  const nsi=read('electron/installer.nsi');
  assert.ok((nsi.match(/Call ForceShowUpdateWindow/g)||[]).length>=3);
  assert.ok(nsi.includes('ShowWindow(p $HWNDPARENT, i 9)'));
  assert.ok(nsi.includes('SetWindowPos(p $HWNDPARENT, p -1'));
  assert.ok(nsi.includes('SetForegroundWindow')&&nsi.includes('SetDetailsView show'));
});
t('launcher logs spawn pid/error/exit, direct visible retained',()=>{
  const srv=read('src/server.js');
  assert.ok(srv.includes("spawn(file,['/UPDATE']")&&srv.includes('windowsHide:false'));
  assert.ok(srv.includes('setup spawned pid=')&&srv.includes('setup spawn ERROR')&&srv.includes('setup exit code='));
});
t('electron watcher primes console cookie if missing',()=>{
  const main=read('electron/main.js');
  assert.ok(main.includes("if(!tok){try{await fetch(URL+'/');}"));
  assert.ok(main.includes('openUpdateWindow'));
});
console.log(`\nrc68: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);
