# NIKA AI HUB — Windows installer build (exact steps)

Honest status: the installer builds, is genuinely self-contained, and is
published. The current release artifact is
`NIKA-AI-HUB-Setup-1.0.0-rc.79.exe` — **120,098,436 bytes**, sha256
`8f04de2d498c8081dc21642879b77a9f977ce5a1aaa0def147f679ba378c87e6` — served at
https://github.com/ckgefane-blip/nika-hub-base44/releases/download/v1.0.0-rc.79/NIKA-AI-HUB-Setup-1.0.0-rc.79.exe
and described by the update manifest at
https://github.com/ckgefane-blip/nika-hub-base44/releases/latest/download/update-manifest.json
(both values are what the published manifest carries, re-measured from the
downloaded file, and match the digest GitHub computed for the uploaded asset).
It is built from the `rc77-installer-branding-2` tree (commit 4dcceb9) by the
`release-windows-installer` workflow, and carries the branded installer and
uninstaller, the local owner sign-in with its create-account entry point, and
the first-run onboarding. Extracting the published file with `7z` yields 86
files / 379,988,898 bytes: `NIKA AI HUB.exe`, `Uninstall.exe`,
`resources/app.asar` (version `1.0.0-rc.79`) and the whole Electron runtime.
The rc.78 artifact it replaces (120,097,967 bytes, sha256
`0a396635…3f024d`, built from commit a50350a) stays downloadable from
`v1.0.0-rc.78`.

The artifact the earlier build environment produced (120,106,146 bytes, sha256
`be74c422…dc67f8`) was **not** recoverable: it was git-ignored, no release or
CI artifact ever held it, and that environment no longer exists. The published
file is a fresh build of the same commit, so its bytes differ slightly; the
manifest and this document carry the measured values of the file actually
served. It embeds the complete
Electron 45.8.2 runtime and the packaged `app.asar`; it installs with
no network access and needs no separately installed Node.js, Electron
or npm dependencies. The previous one,
`NIKA-AI-HUB-Setup-1.0.0-rc.76.exe` (120,104,585 bytes, sha256
f5c99de5bd203bde3101cc0d712d4b798ebc813dfb68472e4e757d5ad1e64e11),
was produced from the rc76-development tree. Both were produced with
the Linux route below — no Windows machine and no Wine were needed for
the `--win dir` payload, only `makensis` 3.08 (on Linux, invoke it with
the ABSOLUTE script path so the script's own `${__FILEDIR__}` language
folder and its relative `..\dist\win-unpacked` payload both resolve).
Code-signing is still pending: no Authenticode certificate exists in
this build environment, so the artifact is unsigned and Windows
SmartScreen will warn on it. That warning is expected; it is not a sign
of damage.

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
   - Success looks like `release\NIKA-AI-HUB-Setup-1.0.0-rc.78.exe`.
   - Alternative one-step route (electron-builder's own NSIS target,
     using the same config): `npx electron-builder --win nsis --x64
     --config electron/electron-builder.json` — use ONE route, not both,
     so there is exactly one installer artifact to vet.
5. Record the artifact: in PowerShell,
   `Get-FileHash release\NIKA-AI-HUB-Setup-1.0.0-rc.78.exe -Algorithm SHA256`
   and note the size. These numbers go in the vet-once pack.
6. Test install on a clean Windows user account: run the installer,
   accept the directory, finish with "Start NIKA AI HUB now", confirm
   the console opens on the owner-account form and the six-step tour
   follows the first sign-in, connect a real
   provider key, Add model, test chat, then uninstall from
   Settings > Apps and confirm shortcuts/registry entries are gone.
   Owner data is intentionally left behind by uninstall.

## Branding bitmaps

MUI2 reads fixed-size 24-bit BMPs, so the installer identity is not an SVG or a
PNG. `node scripts/installer-branding.mjs` derives all four from the shipped
reversed wordmark (`public/redesign/brand/nika-hub-dark.png`) **unmodified** on
Hub Navy `#0B1F33`, with Signal Teal `#17C3AE` rules (brand book v1.0: the logo
is never recoloured), so the installer, the uninstaller and the console show
one mark:

| File | Size | Pages |
|---|---|---|
| `electron/welcome.bmp` | 164×314 | installer welcome + completion |
| `electron/unwelcome.bmp` | 164×314 | uninstaller welcome + completion |
| `electron/header.bmp` | 150×57 | installer directory + installing strip |
| `electron/unheader.bmp` | 150×57 | uninstaller confirm + progress strip |

Run it with `--check` to confirm the committed bitmaps still match the wordmark.
`electron/installer.nsi` wires them through `MUI_WELCOMEFINISHPAGE_BITMAP`,
`MUI_UNWELCOMEFINISHPAGE_BITMAP`, `MUI_HEADERIMAGE_BITMAP` and
`MUI_HEADERIMAGE_UNBITMAP`; the compiling step above needs no extra flags.

The installing page uses `MUI_INSTFILESPAGE_PROGRESSBAR "smooth colored"` so the
teal fill is honoured where Windows allows it. With themes on, Windows 10/11
still paints the bar in the system accent colour — that is Windows behaviour and
cannot be overridden from the script.

## Signing (owner certificate required)

1. With the certificate file available, sign the installer:
   `signtool sign /f <certificate.pfx> /p <password> /tr http://timestamp.digicert.com /td sha256 /fd sha256 release\NIKA-AI-HUB-Setup-1.0.0-rc.78.exe`
2. Verify: `signtool verify /pa /v release\NIKA-AI-HUB-Setup-1.0.0-rc.78.exe`
3. Re-record the SHA-256 hash AFTER signing (signing changes the file).
4. Never commit the .pfx or its password to the repository.

## Minimum requirements (floor)

Windows 10/11 64-bit, 2 GB free RAM, 500 MB free disk for the Hub.
No particular PC or GPU is required; local models need their own
extra RAM/disk. The portable zip additionally needs Node.js 24+;
the Electron installer bundles its runtime and does not.

## Standalone check (what was actually verified for rc.77)

Everything below was measured on the rc.77 artifact built in the earlier build
environment (120,106,146 bytes), not assumed. The published rebuild is the same
commit, payload and script — its payload measures 379,352,061 bytes against the
recorded `du -sk` 370,584 KiB — so the archive listing below describes the same
payload; only the NSIS container bytes differ (120,128,128 bytes published).

1. **The payload is inside the exe.** `7z l` on the installer reports an
   NSIS-3 archive holding 86 entries / 119,927,281 bytes: 78 application files
   plus 7 `$PLUGINSDIR` runtime files and `Uninstall.exe`. Among them
   `NIKA AI HUB.exe` (250,922,496 bytes unpacked), `ffmpeg.dll`,
   `d3dcompiler_47.dll`, `dxcompiler.dll`, `vk_swiftshader.dll`,
   `vulkan-1.dll`, `resources.pak`, `icudtl.dat`, `snapshot_blob.bin`,
   `v8_context_snapshot.bin`, 55 `locales/*.pak`, `LICENSES.chromium.html` and
   `resources/app.asar` (1,039,254 bytes). The archive listing was diffed
   against `dist/win-unpacked`: **no payload file is missing**. No download
   plugin (`NSISdl`, `inetc`, `InLoad`) is compiled into it — the script uses
   `File /r "${UNPACKED}/*.*"`, so nothing is fetched at install time.
2. **It installs offline.** In a clean Wine prefix with the container network
   disabled (`docker run --network none`, verified: no DNS), the installer
   `NIKA-AI-HUB-Setup-1.0.0-rc.77.exe /S` produced 81 files / 370,752 KB in
   `%LOCALAPPDATA%\Programs\NIKA AI HUB` (78 payload files + `Uninstall.exe` +
   `.nika-ai-hub-install` marker + `installer-language.txt`), with the Start
   Menu shortcuts `NIKA Hub\NIKA Hub.lnk` and `NIKA Hub\Uninstall.lnk` created.
   Re-running the same installer over that install repaired it in place with
   the same complete tree (81 files / 370,752 KB).
3. **The packaged app runs on the bundled runtime.** `resources/app.asar` was
   extracted and started with Node 24 (the runtime Electron 45.8.2 embeds,
   which is what `node:sqlite` needs) in a container with no network: the local
   gateway came up with `/healthz` 200 reporting `1.0.0-rc.77`, the console page
   200 (741,027 bytes), 107 packaged files, and the Providers lifecycle
   reporting **93 providers, 0 connected, 0 verified, 0 keys**. The app has no
   npm dependencies (only Node built-ins), so the packaged tree is the whole
   runtime.
4. **Not verified here:** launching the installed app on Windows itself. Wine
   8 cannot execute Electron 45 (the process dies with an unhandled exception
   before its first window; the same limitation was recorded for rc.76), so the
   installed-app launch and the interactive Windows install/upgrade/uninstall
   screens still need a real Windows machine. The artifact is also **unsigned**.

## Publishing a release to the in-app bell (Update Available)

The Hub already has one update mechanism; a release is published by giving it
its manifest. Nothing else is needed and no second system was added.

**Automated (standard route): `.github/workflows/release-windows-installer.yml`.**
A push that touches that workflow file (or a manual *Run workflow*) builds the
installer with the Linux route below, publishes a GitHub Release tagged
`v<version>` with the `.exe`, generates `update-manifest.json` from that file
with `scripts/release-manifest.mjs`, uploads it to the same release, then
downloads both back through `releases/latest/download/…` to prove they answer.
`GITHUB_TOKEN` with `contents: write` is the only credential; no host outside
the owner's own repository is involved. Because the feed is
`releases/latest/download/update-manifest.json`, a later release moves the feed
with no re-configuration.

**Manual route (if the workflow is unavailable).** Do the same steps by hand:

1. **Build the installer** with the steps above. The artifact is git-ignored
   (`release/`), so it is never committed.
2. **Upload the `.exe`** to a static https host the owner controls. Note its
   public URL.
3. **Generate the manifest** from the real artifact, so the hash is measured,
   not typed:
   ```
   node scripts/release-manifest.mjs \
     --exe release/NIKA-AI-HUB-Setup-1.0.0-rc.78.exe \
     --url https://<host>/NIKA-AI-HUB-Setup-1.0.0-rc.78.exe \
     --notes-file docs/RELEASE-1.0.0-rc.78.md \
     --out release/update-manifest.json
   ```
   It writes `version`, `platform`, `download_url`, `sha256`, `size`, `notes`
   and `published_at` — exactly the fields `src/wave4.js checkUpdate()` reads.
4. **Publish the manifest** at the feed URL an installed Hub checks. The
   built-in default is `DEFAULT_UPDATE_MANIFEST` in `src/server.js` — since
   rc.77 that is this repository's
   `releases/latest/download/update-manifest.json` — and a feed set in
   Settings & System → *Update feed manifest URL* overrides it. The feed must
   be a stable https URL: never a development-session URL. An **already
   installed rc.76** still carries the older built-in feed it shipped with, so
   on that one installation paste the manifest URL once into Settings & System
   → *Update feed manifest URL*; every installation from rc.77 on needs no
   configuration at all.
5. **Verify with an older install.** An installed rc.76 instance pointed at the
   new manifest reports `update_available` and the bell shows
   `Update available: 1.0.0-rc.77`; selecting it downloads the installer,
   checks its SHA-256 and size, and only then runs Setup in `/UPDATE` mode on
   the owner's explicit click. Owner data in `%APPDATA%\NIKA AI HUB\data` is
   never touched.

Verified for rc.77 against the **published https feed** (not a local mock), by
running the app's own server from the rc.76 tree (commit 78fb6cf) and from the
rc.77 tree and driving `GET /api/update/check`, the bell notification table and
`POST /api/update/apply`:

| check | result |
|---|---|
| published manifest (https) | `version 1.0.0-rc.77`, `platform win32-x64`, `size 120128128`, `sha256 eda15845…7647a5`, `download_url` → the release asset |
| published installer (https) | `200 application/octet-stream`, downloaded 120,128,128 bytes, sha256 `eda15845561dfea3ad4db61471149699c3f5c164d99d6a2fd7cf49e8a77647a5` — equal to the manifest |
| rc.76 install vs the published feed | `status: update_available`, `current 1.0.0-rc.76`, `latest 1.0.0-rc.77`, `show_in_bell: true` |
| bell notification record | `Update available: 1.0.0-rc.77` (kind `update_available`, unread, page `settings`) |
| rc.76 apply against the published feed | downloaded 120,128,128 bytes, SHA-256 and size matched, `launched: false` (explicit owner action only) |
| rc.77 vs the published feed (built-in default) | `status: up_to_date`, `show_in_bell: false`, no notification created |
| rc.76 with the older built-in feed it shipped with | `status: up_to_date` (`latest 1.0.0-rc.72`, the stale Drive manifest) — this is why the bell stayed silent before publication |

An earlier run also proved the refusal paths against a local feed: a manifest
with a wrong SHA-256 gives `502 checksum_mismatch` and nothing is downloaded or
installed.

Verified for rc.78 against the **published https feed**, after the
`release-windows-installer` run for commit `a50350a` published `v1.0.0-rc.78`:

| check | result |
|---|---|
| release `v1.0.0-rc.78` | published (not draft, not prerelease), assets `NIKA-AI-HUB-Setup-1.0.0-rc.78.exe` and `update-manifest.json` |
| published manifest via `releases/latest` | `version 1.0.0-rc.78`, `platform win32-x64`, `size 120097967`, `sha256 0a396635…3f024d`, `download_url` → the release asset |
| published installer (https) | downloaded 120,097,967 bytes, sha256 `0a396635049e3c1f9c1f970585c55b0321140e5d9e2ef2e2b70ccfacc03f024d` — equal to the manifest |
| rc.76 install vs the published feed | `status: update_available`, `latest 1.0.0-rc.78` |
| rc.77 install vs the published feed | `status: update_available`, `latest 1.0.0-rc.78` |
| rc.78 install vs the published feed | `status: up_to_date`, no notification |

The three delivery rows were produced by calling the app's own
`checkUpdate()` (`src/wave4.js`) from the packaged source against the live
`releases/latest` URL, so they exercise the same code path the bell and
Settings & System use.

## Delivery evidence for rc.79 (measured on this tree)

Re-verified for rc.79 against the **published https feed**, after the
`release-windows-installer` run for commit `4dcceb9` published `v1.0.0-rc.79`:

| check | result |
|---|---|
| release `v1.0.0-rc.79` | published (not draft, not prerelease), assets `NIKA-AI-HUB-Setup-1.0.0-rc.79.exe` and `update-manifest.json` |
| published manifest, read by the app from `releases/latest` | `version 1.0.0-rc.79`, `platform win32-x64`, `size 120098436`, `sha256 8f04de2d…87e6`, `download_url` → the release asset |
| uploaded asset digest reported by GitHub | `sha256:8f04de2d498c8081dc21642879b77a9f977ce5a1aaa0def147f679ba378c87e6`, size 120098436 — identical to the manifest |
| installer downloaded by the app's own updater (no credentials) | 120,098,436 bytes, SHA-256 verified by `POST /api/update/apply`, which answered `downloaded: true` |
| extracted payload | 86 files, 379,988,898 bytes: `NIKA AI HUB.exe`, `Uninstall.exe`, `resources/app.asar` (version `1.0.0-rc.79`, `id="tabSetup"`), the Electron runtime; installer bitmaps navy with teal bars |
| rc.78 install vs the published feed | `status: update_available`, `latest 1.0.0-rc.79`, `show_in_bell: true`, and an `update_available` row in `/api/notifications` |
| Update now | progress 27 % → 75 % → 100 %, then `downloaded: true`; the automatic launch answers `launched: false` ("Automatic install launch is Windows-only") |

Not verified, because this build environment is Linux: running the Setup on
Windows, the in-place upgrade of an existing installation, and the updater's
automatic installer launch. The installer script's upgrade rules are covered by
`tests/rc72-upgrade.test.mjs` (5 passed), and owner data lives in
`%APPDATA%\NIKA AI HUB\data`, outside the program files.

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
4. `cd electron && makensis -DUNPACKED=../dist/win-unpacked -DOUTFILE=../release/NIKA-AI-HUB-Setup-1.0.0-rc.78.exe installer.nsi`
   - The `EstimatedSize` define in `installer.nsi` is the measured
     `du -sk dist/win-unpacked` of that payload (370,584 KB for rc.77);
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
