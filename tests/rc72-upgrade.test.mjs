/* rc72 upgrade safety: installing over a BROKEN previous install whose
   Uninstall.exe is missing must never launch that uninstaller, must repair
   the existing folder in place, must recreate a valid uninstaller +
   registration, and must leave %APPDATA%\NIKA AI HUB\data untouched.
   Static assertions on the real installer script. */
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const nsi=fs.readFileSync(path.join(ROOT,'electron/installer.nsi'),'utf8').replace(/\r\n/g,'\n');
const lines=nsi.split('\n');
let pass=0,fail=0;
async function t(n,fn){try{await fn();pass++;console.log('PASS',n)}catch(e){fail++;console.log('FAIL',n,e.message)}}

await t('setup never launches the old uninstaller',()=>{
  const bad=lines.filter(l=>/^\s*(nsExec::Exec(ToStack)?|Exec|ExecWait|ExecShell)\b/.test(l)&&/Uninstall\.exe/i.test(l));
  assert.deepEqual(bad,[],'launching Uninstall.exe: '+bad.join(' | '));
});

await t('setup adopts the recorded install location in every mode',()=>{
  const repair=nsi.indexOf('rc.73 repair-in-place');
  assert.ok(repair>0,'repair block present');
  const read=nsi.indexOf('ReadRegStr $1 HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NIKA Hub" "InstallLocation"');
  const silent=nsi.indexOf('${AndIf} ${Silent}');
  assert.ok(read>0&&silent>read,'InstallLocation read happens before the silent-only branch');
  assert.ok(nsi.includes('repair_none:'),'label for the no-previous-install path');
  const block=nsi.slice(repair,silent);
  assert.ok(block.includes('StrCpy $INSTDIR $1'),'repairs the existing folder in place');
  assert.ok(block.includes('.nika-ai-hub-install'),'only an actual NIKA Hub folder is adopted');
});

await t('uninstaller is written before it is registered, and verified',()=>{
  const write=nsi.indexOf('WriteUninstaller "$INSTDIR\\Uninstall.exe"');
  const reg=nsi.indexOf('"UninstallString" \'"$INSTDIR\\Uninstall.exe"\'');
  assert.ok(write>0,'WriteUninstaller present');
  assert.ok(reg>write,'UninstallString registered after the file is written');
  assert.equal(nsi.split('WriteUninstaller "$INSTDIR\\Uninstall.exe"').length-1,2,'one write site plus one retry');
  assert.ok(nsi.includes('IfFileExists "$INSTDIR\\Uninstall.exe" uninst_ready 0'),'existence check');
  assert.ok(nsi.includes('uninst_ready:'),'check label');
  assert.ok(/Uninstall\.exe could not be created/.test(nsi)&&nsi.includes('Goto finalise_failed'),'write failure rolls back instead of registering a dead path');
  const regStart=nsi.indexOf('"DisplayName" "${APPNAME}"');
  const regBlock=nsi.slice(regStart,nsi.indexOf('"InstallDate"',regStart));
  for(const k of ['DisplayName','DisplayVersion','Publisher','DisplayIcon','InstallLocation','QuietUninstallString'])
    assert.ok(regBlock.includes(k),'registration field '+k);
});

await t('owner data folder is never deleted or written by setup',()=>{
  assert.ok(!/\$APPDATA/.test(nsi),'no $APPDATA reference at all');
  assert.ok(!/NIKA AI HUB\\data/.test(nsi),'no direct data-path reference');
  const un=nsi.slice(nsi.indexOf('Section "Uninstall"'));
  assert.ok(un.includes('RMDir /r "$INSTDIR"'),'uninstall removes the install folder');
  assert.ok(!/RMDir[^\n]*\$APPDATA|Delete[^\n]*\$APPDATA/.test(un),'uninstall leaves %APPDATA% alone');
  assert.ok(un.includes('marker missing'),'uninstall still refuses a folder that is not a NIKA Hub install');
});

await t('uninstall shortcut is created only from the recreated uninstaller',()=>{
  const w=nsi.indexOf('WriteUninstaller "$INSTDIR\\Uninstall.exe"');
  const lnk=nsi.indexOf('CreateShortcut "$SMPROGRAMS\\NIKA Hub\\Uninstall.lnk"');
  assert.ok(lnk>w,'shortcut after the uninstaller write');
});

console.log(`\nrc72 upgrade: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);
