import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const { buildMenuTemplate } = require(path.join(ROOT, 'electron/menu.js'));
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('PASS', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); } };

const calls = [];
const actions = {};
for (const n of ['about','settings','setStartWithWindows','restartGateway','backup',
  'restoreBackup','quit','addProvider','addClient','refreshModels','testConnections',
  'copyEndpoint','setBrainPaused','navigate','toggleSidebar','setTheme','reload',
  'userGuide','tutorial','keyboardShortcuts','checkForUpdates','openLogsFolder',
  'exportDiagnostics','reportProblem'])
  actions[n] = (...a) => calls.push([n, ...a]);

const menu = buildMenuTemplate(
  { theme:'dark', brainPaused:true, startWithWindows:true }, actions);
const labels = (items) => items.filter(i => i.label).map(i => i.label);
const find = (items, label) => items.find(i => i.label === label);

t('five top-level menus in order', () =>
  assert.deepEqual(labels(menu), ['NIKA Hub','Edit','Gateway','View','Help']));
t('NIKA Hub dropdown complete', () => assert.deepEqual(labels(menu[0].submenu),
  ['About NIKA Hub','Settings','Start with Windows','Restart Gateway',
   'Back Up Data','Restore Backup','Quit']));
t('Edit dropdown complete with roles', () => {
  assert.deepEqual(labels(menu[1].submenu),
    ['Undo','Redo','Cut','Copy','Paste','Select All']);
  assert.deepEqual(menu[1].submenu.filter(i=>i.role).map(i=>i.role),
    ['undo','redo','cut','copy','paste','selectAll']); });
t('Gateway dropdown complete', () => assert.deepEqual(labels(menu[2].submenu),
  ['Add Provider','Add Client','Refresh Models','Test Connections',
   'Copy Endpoint','Pause Brain']));
t('View dropdown + nested Zoom/Theme', () => {
  assert.deepEqual(labels(menu[3].submenu),
    ['Overview','Live Traffic','Activity Log','Toggle Sidebar','Zoom','Theme','Reload']);
  assert.deepEqual(labels(find(menu[3].submenu,'Zoom').submenu),
    ['Zoom In','Zoom Out','Reset Zoom']);
  assert.deepEqual(labels(find(menu[3].submenu,'Theme').submenu),
    ['Light','Dark','System']); });
t('Help dropdown complete', () => assert.deepEqual(labels(menu[4].submenu),
  ['User Guide','Tutorial','Keyboard Shortcuts','Check for Updates',
   'Open Logs Folder','Export Diagnostics','Report a Problem']));
t('checked states sync (start/brain/theme dark)', () => {
  assert.equal(find(menu[0].submenu,'Start with Windows').checked, true);
  assert.equal(find(menu[2].submenu,'Pause Brain').checked, true);
  const th = find(menu[3].submenu,'Theme').submenu;
  assert.deepEqual(th.map(i=>[i.label,i.checked,i.type]),
    [['Light',false,'radio'],['Dark',true,'radio'],['System',false,'radio']]); });
t('unchecked defaults + theme fallback system', () => {
  const m = buildMenuTemplate({}, actions);
  assert.equal(find(m[0].submenu,'Start with Windows').checked, false);
  assert.equal(find(m[2].submenu,'Pause Brain').checked, false);
  assert.equal(find(find(m[3].submenu,'Theme').submenu,'System').checked, true); });
t('separators present in every dropdown', () => {
  for (const top of menu)
    assert.ok(top.submenu.some(i => i.type === 'separator'), top.label); });
t('accelerators on key commands', () => {
  const acc = {};
  const walk = (items) => items.forEach(i => {
    if (i.label && i.accelerator) acc[i.label] = i.accelerator;
    if (i.submenu) walk(i.submenu); });
  walk(menu);
  for (const [label, want] of Object.entries({
    'Settings':'CmdOrCtrl+,','Quit':'CmdOrCtrl+Q','Undo':'CmdOrCtrl+Z',
    'Copy':'CmdOrCtrl+C','Paste':'CmdOrCtrl+V','Select All':'CmdOrCtrl+A',
    'Add Provider':'CmdOrCtrl+Shift+P','Refresh Models':'CmdOrCtrl+Shift+M',
    'Copy Endpoint':'CmdOrCtrl+Shift+E','Overview':'CmdOrCtrl+1',
    'Toggle Sidebar':'CmdOrCtrl+B','Zoom In':'CmdOrCtrl+Plus',
    'Reset Zoom':'CmdOrCtrl+0','Reload':'CmdOrCtrl+R',
    'Keyboard Shortcuts':'CmdOrCtrl+/'}))
    assert.equal(acc[label], want, label); });
t('every non-role item has a working click', () => {
  const walk = (items) => items.forEach(i => {
    if (i.label && !i.role && !i.submenu)
      assert.equal(typeof i.click, 'function', i.label);
    if (i.submenu) walk(i.submenu); });
  walk(menu); });
t('clicks dispatch real actions with state', () => {
  calls.length = 0;
  find(menu[0].submenu,'Settings').click();
  find(menu[0].submenu,'Start with Windows').click({checked:false});
  find(menu[2].submenu,'Add Provider').click();
  find(menu[2].submenu,'Pause Brain').click({checked:false});
  find(menu[3].submenu,'Live Traffic').click();
  find(find(menu[3].submenu,'Theme').submenu,'Light').click();
  find(menu[4].submenu,'Export Diagnostics').click();
  assert.deepEqual(calls, [['settings'],['setStartWithWindows',false],
    ['addProvider'],['setBrainPaused',false],['navigate','traffic'],
    ['setTheme','light'],['exportDiagnostics']]); });
t('main wires menu + confirmations + diagnostics', () => {
  const main = fs.readFileSync(path.join(ROOT,'electron/main.js'),'utf8');
  for (const s of ['buildMenuTemplate','refreshMenu','/api/menu/state',
    'in progress. Restart anyway?','Restore a backup?',
    '/api/diagnostics/bundle','clipboard.writeText(URL)',
    "'/api/watchers/run'","'/api/models/health/check'","'/api/brain/pause'",
    'guide-tour-start','open-connect','add-client'])
    assert.ok(main.includes(s), s); });
t('server menu state + in-flight + diagnostics scrub', () => {
  const srv = fs.readFileSync(path.join(ROOT,'src/server.js'),'utf8');
  for (const s of ["/api/menu/state",'inFlightInference','[redacted]',
    'no provider keys, tokens, vault material'])
    assert.ok(srv.includes(s), s); });
t('version rc59', () => assert.equal(
  JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8')).version,
  '1.0.0-rc.101'));

console.log(`rc59: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
