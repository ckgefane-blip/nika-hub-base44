/* rc74: release consistency — one version across package metadata, the NSIS
   installer script and the recorded Windows artifact, plus the upgrade
   guarantee that owner data lives outside the install folder. */
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const V = '1.0.0-rc.82';
let pass = 0, fail = 0;
const t = (n, fn) => { try { fn(); pass++; console.log('PASS', n); }
  catch (e) { fail++; console.log('FAIL', n, '-', e.message); } };

t('version rc74 in package.json', () =>
  assert.equal(JSON.parse(read('package.json')).version, V));

t('installer script carries rc74 and no stale rc73 version', () => {
  const nsi = read('electron/installer.nsi');
  assert.ok(nsi.includes('!define APPVERSION "' + V + '"'), 'APPVERSION');
  assert.ok(nsi.includes('VIProductVersion "1.0.0.82"'), 'VIProductVersion');
  assert.ok(nsi.includes('VIFileVersion "1.0.0.82"'), 'VIFileVersion');
  assert.ok(!/1\.0\.0-rc\.73"/.test(nsi), 'no rc73 version string left');
  assert.ok(nsi.includes('NIKA-AI-HUB-Setup-${APPVERSION}.exe'), 'OutFile follows APPVERSION');
});

t('EstimatedSize matches the measured rc80 payload', () =>
  assert.ok(read('electron/installer.nsi').includes('!define ESTIMATEDSIZE_KB 370824')));

t('installer docs record the published rc77 artifact and its source commit', () => {
  const d = read('docs/WINDOWS-INSTALLER.md');
  assert.ok(d.includes('NIKA-AI-HUB-Setup-1.0.0-rc.77.exe'), 'artifact name');
  assert.ok(d.includes('eda15845561dfea3ad4db61471149699c3f5c164d99d6a2fd7cf49e8a77647a5'), 'published sha256');
  assert.ok(d.includes('78fb6cf'), 'source commit');
});

t('upgrade keeps owner data outside the install folder', () => {
  const nsi = read('electron/installer.nsi');
  assert.ok(nsi.includes('InstallDir "$LOCALAPPDATA\\Programs\\NIKA AI HUB"'), 'per-user install dir');
  assert.ok(/deliberately NOT deleted/.test(nsi), 'uninstall leaves owner data');
});

console.log(`\nrc74: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
