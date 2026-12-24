# NIKA AI HUB — Windows installer build (exact steps)

Honest status: the installer builds and is genuinely self-contained. The
current artifact is `NIKA-AI-HUB-Setup-1.0.0-rc.76.exe`
(120,104,585 bytes, sha256
f5c99de5bd203bde3101cc0d712d4b798ebc813dfb68472e4e757d5ad1e64e11),
built from the rc76-development tree with the `56-style-apply.js`
declaration fix and the `font-src 'self' data:` policy correction. It
embeds the complete Electron 45.8.2 runtime and the packaged
`app.asar`; it installs with no network access and needs no separately
installed Node.js, Electron or npm dependencies. The previous one,
`NIKA-AI-HUB-Setup-1.0.0-rc.74.exe` (120,099,332 bytes, sha256
3f25b286b2da85f0069e02b3bb3983c4c3dc37325d6b9d82bd8f665cbe099b81,
commit 2922ed5), was produced from the rc.74 tree with the Linux route
below — no Windows
machine and no Wine were needed for the `--win dir` payload, only
`makensis` 3.08 (on Linux, invoke it with the ABSOLUTE script path so
the script's own `${__FILEDIR__}` language folder and its relative
`..\dist\win-unpacked` payload both resolve). Code-signing is still
pending: no Authenticode certificate exists in this build environment,
so the artifact is unsigned and Windows SmartScreen will warn on it.
That warning is expected; it is not a sign of damage.

## What you need on the Windows build machine

1. Windows 10/11 64-bit.
2. Node.js 24 or newer (https://nodejs.org) — check: `node --version`.
3. NSIS 3.x (https://nsis.sourceforge.io/Download) — check in a new
   terminal: `makensis /VERSION`.
4. (Optional, for signing) Windows SDK signtool + the owner's
   Authenticode certificate (.pfx) and its password.

## Build steps (numbered, in order)

1. Copy the repository to the Windows machine and open a terminal in its
   root folder (the folder containing `package.json`).
2. Install the desktop build tools (one time; downloads Electron):
   `npm install --no-save electron electron-builder`
3. Produce the unpacked app:
   `npx electron-builder --win dir --x64 --config electron/electron-builder.json`
   - Success looks like a new folder `dist\win-unpacked\` containing
     `NIKA AI HUB.exe`.
   - If it fails on icon format, convert `electron\icon.png` to
     `electron\icon.ico` (256x256) with any icon tool and re-run.
4. Build the installer from the script:
   `makensis electron\installer.nsi`
   - Success looks like `release\NIKA-AI-HUB-Setup-1.0.0-rc.76.exe`.
   - Alternative one-step route (electron-builder's own NSIS target,
     using the same config): `npx electron-builder --win nsis --x64
     --config electron/electron-builder.json` — use ONE route, not both,
     so there is exactly one installer artifact to vet.
5. Record the artifact: in PowerShell,
   `Get-FileHash release\NIKA-AI-HUB-Setup-1.0.0-rc.76.exe -Algorithm SHA256`
   and note the size. These numbers go in the vet-once pack.
6. Test install on a clean Windows user account: run the installer,
   accept the directory, finish with "Start NIKA AI HUB now", confirm
   the console opens and the first-run wizard appears, connect a real
   provider key, Add model, test chat, then uninstall from
   Settings > Apps and confirm shortcuts/registry entries are gone.
   Owner data is intentionally left behind by uninstall.

## Signing (owner certificate required)

1. With the certificate file available, sign the installer:
   `signtool sign /f <certificate.pfx> /p <password> /tr http://timestamp.digicert.com /td sha256 /fd sha256 release\NIKA-AI-HUB-Setup-1.0.0-rc.76.exe`
2. Verify: `signtool verify /pa /v release\NIKA-AI-HUB-Setup-1.0.0-rc.76.exe`
3. Re-record the SHA-256 hash AFTER signing (signing changes the file).
4. Never commit the .pfx or its password to the repository.

## Minimum requirements (floor)

Windows 10/11 64-bit, 2 GB free RAM, 500 MB free disk for the Hub.
No particular PC or GPU is required; local models need their own
extra RAM/disk. The portable zip additionally needs Node.js 24+;
the Electron installer bundles its runtime and does not.

## Standalone check (what was actually verified for rc.76)

Everything below was measured on the rc.76 artifact, not assumed:

1. **The payload is inside the exe.** `7z l` on the installer reports an
   NSIS-3 Unicode archive (LZMA:22) holding 86 entries / 119,924,714 bytes:
   `NIKA AI HUB.exe` (250,922,496 bytes unpacked), `ffmpeg.dll`,
   `d3dcompiler_47.dll`, `dxcompiler.dll`, `vk_swiftshader.dll`,
   `vulkan-1.dll`, `resources.pak`, `icudtl.dat`, `snapshot_blob.bin`,
   `v8_context_snapshot.bin`, 55 `locales/*.pak`, `LICENSES.chromium.html`,
   `resources/app.asar` (4,203,424 bytes) and `Uninstall.exe`. No download
   plugin (`NSISdl`, `inetc`, `InLoad`) is compiled into it — the script uses
   `File /r "${UNPACKED}/*.*"`, so nothing is fetched at install time.
2. **It installs offline.** In a clean Wine prefix with the container network
   disabled, `NIKA-AI-HUB-Setup-1.0.0-rc.76.exe /S` produced 81 files /
   370,724 KB in `%LOCALAPPDATA%\Programs\NIKA AI HUB`, with **zero** payload
   files missing against the archive listing, the install marker file, the
   Start Menu shortcut and the uninstall registration. Re-running the same
   installer over that install repaired it in place with the same complete
   tree.
3. **The packaged app runs on the bundled runtime.** Starting
   `resources/app.asar` with the bundled Electron 45.8.2 (offline) brought the
   local gateway up: `/healthz` 200, the console page 200 (789,956 bytes),
   CSP `script-src 'self' 'nonce-…'; style-src 'self' 'nonce-…'; img-src
   'self' data:; font-src 'self' data:`, and **0** page errors. The app has no
   npm dependencies (only Node built-ins, including `node:sqlite`), so the
   packaged tree is the whole runtime.
4. **Not verified here:** launching the installed app on Windows itself. Wine
   8 cannot execute Electron 45 (the process dies with an unhandled exception
   before its first window), so the installed-app launch and the Windows
   install/upgrade/repair/uninstall screens still need a real Windows machine.
   The artifact is also **unsigned**.

## Remaining internet requirements (after installation)

Installation and local operation need no network. The Hub still reaches the
internet only when you ask it to:

- **Provider traffic.** Requests you send through the Hub go to the provider
  you configured (Anthropic, OpenAI, Groq, …) — that is the point of the
  gateway and needs a working connection and a provider key.
- **Update check.** The app asks for a release manifest at launch; offline it
  logs `Update check: check_failed` and continues normally.
- **Client discovery.** Detected coding agents (Claude Desktop, Grok Build,
  Jael) are found locally; anything they themselves call needs their own
  network access.



Cross-building the `dir` target needs no Wine: electron-builder only
unpacks the Windows Electron zip, and `makensis` (Debian package `nsis`)
compiles the installer. Run inside `node:22` with the repository mounted
at `/project`:

1. `apt-get update && apt-get install -y nsis`
2. `npm install --no-save electron electron-builder` — if
   `node_modules/electron/dist` stays empty (npm skipped the postinstall),
   finish the download with `node node_modules/electron/install.js`.
3. `npx electron-builder --win dir --x64 --config electron/electron-builder.json`
   → `dist/win-unpacked/` with `NIKA AI HUB.exe`.
4. `cd electron && makensis -DUNPACKED=../dist/win-unpacked -DOUTFILE=../release/NIKA-AI-HUB-Setup-1.0.0-rc.76.exe installer.nsi`
   - The `EstimatedSize` define in `installer.nsi` is the measured
     `du -sk dist/win-unpacked` of that payload (370,580 KB for rc.76);
     update it when the payload changes size.
   - The custom Yoruba language line is Windows-authored:
     `MUI_LANGUAGEEX "${__FILEDIR__}/lang" "Yoruba"` is joined by the NSIS
     macro with a backslash, which Linux cannot resolve. For a Linux build,
     create the literal-name symlink it asks for first, and delete it after:
     `ln -sf lang/Yoruba.nlf 'electron/lang\Yoruba.nlf'`. On Windows this
     step is not needed.

Payload facts worth keeping: Electron 45.8.2 carries Node 24.24.0, so
`node:sqlite` (the Hub's database) works inside the packaged app — checked
by starting `src/server.js` under Electron's Node and getting the normal
`admin_unauthorized` health answer. The installer is per-user
(`%LOCALAPPDATA%\Programs\NIKA AI HUB`), keeps owner data in
`%APPDATA%\NIKA AI HUB\data`, and leaves that folder behind on uninstall.
Artifacts (`dist/`, `release/`) and `node_modules/` stay git-ignored: the
installer is published as a release download, never committed.
