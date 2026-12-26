/* rc65: bell update must show visible Setup progress window
   (Antigravity-style), even when launched by an OLD installed Hub
   that still uses silent /S + hidden waiter (<=rc.62 launcher). */
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
let pass=0,fail=0;
const t=(name,fn)=>{try{fn();pass++;console.log('PASS',name)}catch(e){fail++;console.log('FAIL',name,e.message)}};
t('version rc65',()=>assert.equal(JSON.parse(read('package.json')).version,'1.0.0-rc.103'));
t('launcher: /UPDATE visible (style 1), never silent /S hidden',()=>{
  const srv=read('src/server.js');
  assert.ok(srv.includes("spawn(file,['/UPDATE']")&&srv.includes('windowsHide:false'),'direct visible /UPDATE launch');
  assert.ok(!srv.includes('&" /S",0,True'),'old silent hidden launch gone');
});
t('installer: /UPDATE skips welcome/directory/finish, instfiles progress only',()=>{
  const nsi=read('electron/installer.nsi');
  assert.ok(nsi.includes('"/UPDATE"')&&nsi.includes('SkipIfUpdate'));
  assert.ok(nsi.includes('MUI_PAGE_HEADER_TEXT "Installing, please wait..."'));
  assert.ok(nsi.includes('SetAutoClose true'));
});
t('installer: silent launch over existing install converts to visible update',()=>{
  const nsi=read('electron/installer.nsi');
  assert.ok(nsi.includes('SetSilent normal'),'un-silence on update');
  assert.ok(nsi.includes('.nika-ai-hub-install'),'existing-install detection');
  assert.ok(nsi.includes('InstallLocation'),'registry install dir honoured');
});
t('installer: update window forced visible+foreground (hidden launcher defeated)',()=>{
  const nsi=read('electron/installer.nsi');
  assert.ok(nsi.includes('UpdateGUIInit')&&nsi.includes('ShowWindow')&&nsi.includes('BringToFront'));
});
t('installer: update preserves language + relaunches Hub',()=>{
  const nsi=read('electron/installer.nsi');
  assert.ok(nsi.includes('InstallerLanguageId'));
  assert.ok(/\$UpdateMode == 1[\s\S]*Exec '"\$INSTDIR/.test(nsi),'relaunch in update mode');
});
console.log(`\nrc65: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);
