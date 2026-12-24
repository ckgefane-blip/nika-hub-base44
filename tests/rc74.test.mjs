/* rc74: release consistency — one version across package metadata, the NSIS
   installer script and the recorded Windows artifact, plus the upgrade
   guarantee that owner data lives outside the install folder. */
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const V = '1.0.0-rc.74';
let pass = 0, fail = 0;
const t = (n, fn) => { try { fn(); pass++; console.log('PASS', n); }
  catch (e) { fail++; console.log('FAIL', n, '-', e.message); } };

t('version rc74 in package.json', () =>
  assert.equal(JSON.parse(read('package.json')).version, V));

t('installer script carries rc74 and no stale rc73 version', () => {
  const nsi = read('electron/installer.nsi');
  assert.ok(nsi.includes('!define APPVERSION "' + V + '"'), 'APPVERSION');
  assert.ok(nsi.includes('VIProductVersion "1.0.0.74"'), 'VIProductVersion');
  assert.ok(nsi.includes('VIFileVersion "1.0.0.74"'), 'VIFileVersion');
  assert.ok(!/1\.0\.0-rc\.73"/.test(nsi), 'no rc73 version string left');
  assert.ok(nsi.includes('NIKA-AI-HUB-Setup-${APPVERSION}.exe'), 'OutFile follows APPVERSION');
});

t('EstimatedSize matches the measured rc74 payload', () =>
  assert.ok(read('electron/installer.nsi').includes('!define ESTIMATEDSIZE_KB 370564')));

t('installer docs record the rc74 artifact and its source commit', () => {
  const d = read('docs/WINDOWS-INSTALLER.md');
  assert.ok(d.includes('NIKA-AI-HUB-Setup-1.0.0-rc.74.exe'), 'artifact name');
  assert.ok(d.includes('3f25b286b2da85f0069e02b3bb3983c4c3dc37325d6b9d82bd8f665cbe099b81'), 'sha256');
  assert.ok(d.includes('2922ed5'), 'source commit');
});

t('upgrade keeps owner data outside the install folder', () => {
  const nsi = read('electron/installer.nsi');
  assert.ok(nsi.includes('InstallDir "$LOCALAPPDATA\\Programs\\NIKA AI HUB"'), 'per-user install dir');
  assert.ok(/deliberately NOT deleted/.test(nsi), 'uninstall leaves owner data');
});

console.log(`\nrc74: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
