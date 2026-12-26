/* rc66: bell update Setup window must POP UP (Antigravity-style).
   Cause rc65: hidden wscript chain propagated hidden state; ShowWindow
   in .onGUIInit ran before NSIS dialog existed. */
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
let pass=0,fail=0;
const t=(n,fn)=>{try{fn();pass++;console.log('PASS',n)}catch(e){fail++;console.log('FAIL',n,e.message)}};
t('version rc66',()=>assert.equal(JSON.parse(read('package.json')).version,'1.0.0-rc.101'));
t('launcher spawns Setup directly visible, no hidden chain',()=>{
  const srv=read('src/server.js');
  assert.ok(srv.includes("spawn(file,['/UPDATE']")&&srv.includes('windowsHide:false'));
  assert.ok(!srv.includes('&" /UPDATE",1,True'),'waiter no longer launches Setup');
  assert.ok(srv.includes('update-launch.log'),'launch log');
});
t('installer force-shows from instfiles PRE after dialog exists',()=>{
  const nsi=read('electron/installer.nsi');
  assert.ok(nsi.includes('MUI_PAGE_CUSTOMFUNCTION_PRE ShowUpdateWindow'));
  assert.ok(nsi.includes('SetForegroundWindow')&&nsi.includes('ShowWindow'));
});
t('installer robust /UPDATE substring parse',()=>{
  const nsi=read('electron/installer.nsi');
  assert.ok(nsi.includes('Call StrContains')&&nsi.includes('Function StrContains'));
});
t('installer launch-mode log + silent conversion retained',()=>{
  const nsi=read('electron/installer.nsi');
  assert.ok(nsi.includes('nika-hub-update.log')&&nsi.includes('LogUpdateMode'));
  assert.ok(nsi.includes('SetSilent normal')&&nsi.includes('SetAutoClose true'));
});
console.log(`\nrc66: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);
