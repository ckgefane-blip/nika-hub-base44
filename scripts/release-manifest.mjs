/* Build the update-feed manifest the Hub already checks for
   (src/wave4.js checkUpdate + POST /api/update/apply).

   The manifest is the existing update mechanism's only input:
     { version, download_url, sha256, size, notes, platform }

   Usage:
     node scripts/release-manifest.mjs \
       --exe release/NIKA-AI-HUB-Setup-1.0.0-rc.77.exe \
       --url https://example.invalid/NIKA-AI-HUB-Setup-1.0.0-rc.77.exe \
       [--notes-file docs/RELEASE-1.0.0-rc.77.md] \
       [--out release/update-manifest.json]

   The Hub refuses to download anything without a 64-hex sha256, so the hash is
   always computed from the actual artifact here, never typed by hand.
*/
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pkg = require('../package.json');

const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

const exe = arg('exe', `release/NIKA-AI-HUB-Setup-${pkg.version}.exe`);
const url = arg('url');
const out = arg('out', 'release/update-manifest.json');
const notesFile = arg('notes-file');

if (!url) {
  console.error('Missing --url: the public https URL this exact installer will be served from.');
  process.exit(1);
}
if (!/^https:\/\//.test(url) && !/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) {
  console.error('--url must be https:// (http:// is accepted only for a localhost test feed).');
  process.exit(1);
}
if (!fs.existsSync(exe)) {
  console.error('Installer not found: ' + exe);
  process.exit(1);
}

const buf = fs.readFileSync(exe);
const manifest = {
  version: pkg.version,
  platform: 'win32-x64',
  download_url: url,
  sha256: crypto.createHash('sha256').update(buf).digest('hex'),
  size: buf.length,
  notes: notesFile && fs.existsSync(notesFile) ? fs.readFileSync(notesFile, 'utf8').trim() : '',
  published_at: new Date().toISOString(),
};

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(manifest, null, 2) + '\n');
console.log(`${out}\n  version ${manifest.version} (${manifest.platform})\n  ${manifest.size} bytes\n  sha256 ${manifest.sha256}\n  url ${manifest.download_url}`);
