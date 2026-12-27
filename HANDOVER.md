# HANDOVER — NIKA Hub

**Read this file before doing any work, and update it before ending every completed
work session.** It is the single handover record for this project: one canonical
root-level file, never a copy in another directory.

Distributable build artifacts — where they live, their exact size and SHA-256 — are
recorded in **§2**. That section is the only place in this file where a download URL,
a file size or a hash may be stated.

---

## 1. Canonical source

| | |
| --- | --- |
| Repository | `ckgefane-blip/nika-hub-base44` (GitHub is the only source of truth) |
| Development branch | `rc77-installer-branding-2` |
| Branch head this handover was written against | the head of `rc77-installer-branding-2` that contains this file; its parent is `89244df` — *Show the checksum file on the run page too* |
| Application version | `1.0.0-rc.82` (`package.json`, `electron/installer.nsi`) — release publication in progress |
| Published release | `v1.0.0-rc.79` (2026-12-24 21:58Z), preceded by `v1.0.0-rc.78` and `v1.0.0-rc.77`. **rc.79 is the current feed until the rc.82 publication workflow succeeds** |
| Next release | **rc.82 — publication requested**. Release workflow will build the installer, publish the release asset and update manifest, then verify the stable in-app feed URL |

This handover ships in the same commit as the work it describes, so the resume point
is **the head of `rc77-installer-branding-2`**, and its parent is `89244df` (*Show the
checksum file on the run page too*). The three commits before it — `9e9ac11`,
`3c4e1cd`, `c2b210d` — added the build-only installer workflow (§2); `d4167f3` is
*Update release version and handover documentation*; `08c2993` is the rc.80 version
bump; `682dc6a` is the previous handover (*Update handover documentation*); `8d07123`
is the provider-flow and sidebar session; `adb61b4` is the rc.79 handover, and
`e98e72e` is *its* parent. **None of `89244df`, `9e9ac11`, `3c4e1cd`, `c2b210d`,
`d4167f3`, `08c2993`, `682dc6a`, `8d07123`, `adb61b4` or `e98e72e` is the branch
head** — earlier notes that called one of them the head were stale by one to ten
commits.

**Never treat a Base44 sandbox, a cached snapshot or a local workspace as
authoritative.** Fetch, compare, then work.

### Known repository anomaly

The tags `v1.0.0-rc.77`, `v1.0.0-rc.78` and `v1.0.0-rc.79` all point at main
`09fb648`, not at the commits that were actually released. The GitHub **releases**
carry the real artifacts and manifest; the tags do not identify the released code.

---

## 2. Build artifacts and distribution record

**No distributable artifact lives in this repository.** Every distributable build
artifact is a GitHub Release asset on `ckgefane-blip/nika-hub-base44`, and the URLs
below are the only download locations that exist. (A build-only Actions artifact, which
is not a distribution channel and expires, is described at the end of this section.) Nothing in `release/`, `dist/` or any checked-in
folder is a release — those are build output paths and are not tracked.

Artifacts are produced by `.github/workflows/release-windows-installer.yml`: it
cross-builds the Electron payload and the NSIS installer on Linux, generates
`update-manifest.json` from the built EXE with `scripts/release-manifest.mjs` (size
and SHA-256 measured, never typed), uploads both to the release, then fetches the
`releases/latest` feed to prove it answers.

### rc.79 — published (current update feed)

| | |
| --- | --- |
| GitHub Release | `NIKA Hub 1.0.0-rc.79` — https://github.com/ckgefane-blip/nika-hub-base44/releases/tag/v1.0.0-rc.79 |
| Tag | `v1.0.0-rc.79` — published 2026-12-24 21:58:56Z, assets refreshed 22:33:56Z |
| Installer file | `NIKA-AI-HUB-Setup-1.0.0-rc.79.exe` — a release asset, **not** in the repository |
| Direct download | https://github.com/ckgefane-blip/nika-hub-base44/releases/download/v1.0.0-rc.79/NIKA-AI-HUB-Setup-1.0.0-rc.79.exe |
| Exact size | **120,098,436 bytes** (114.5 MiB) |
| SHA-256 | `8f04de2d498c8081dc21642879b77a9f977ce5a1aaa0def147f679ba378c87e6` |
| Build commit | `4dcceb9cf99d45295b1c4c3ddf5292eede5ef867` — *feat(auth): add create-account option to the sign-in form* |
| Source branch | `rc77-installer-branding-2` |
| Build run | `release-windows-installer` run `51678706283`, 2026-12-24 22:30:36Z → success; EXE asset uploaded 22:33:38Z |
| ZIP / source archive | **none attached.** No `.zip` release asset exists for rc.79 |
| Update-manifest asset | `update-manifest.json` — 8,038 bytes, SHA-256 `bfe1b00a3139578903e340888ca7431fa9eea6eaa5cfbb4fb21b1deedaeb7f35` |
| Update-manifest URL | https://github.com/ckgefane-blip/nika-hub-base44/releases/latest/download/update-manifest.json |
| Manifest verification | **verified 2026-12-25** — see below |

**What "verified" means here, measured this session.** The published EXE was
downloaded again and hashed independently: 120,098,436 bytes, SHA-256
`8f04de2d…87e6` — identical to the manifest's `size`/`sha256` and to the digest
GitHub computed for the asset. The `releases/latest` feed and the tag URL serve
byte-identical manifests (both `bfe1b00a…7f35`), and that manifest declares
`version` `1.0.0-rc.79` and the download URL above. The file starts with an `MZ`
header and carries the Nullsoft installer signature. **Not verified:** the PE
`FileVersion`/`ProductVersion` strings (no Windows or PE tooling in this
environment) and any installed behaviour on Windows.

**Source archives are not release assets.** GitHub adds automatic "Source code
(zip)" / "(tar.gz)" links to every release, generated from the tag. All three rc.77 –
rc.79 tags point at main `09fb648` (see §1), whose `package.json` says
`1.0.0-rc.70`, so those archives are **not** the released source. The rc.79 source
is `4dcceb9` on `rc77-installer-branding-2`.

### rc.81 — built and delivered for download, NOT uploaded, NOT published

| | |
| --- | --- |
| Status | **built and delivered.** No GitHub Release, no tag, no asset. `releases/latest` still answers `1.0.0-rc.79` and the rc.81 asset URL below answers **404** |
| Built from | this branch's tree, committed as the head that contains this file (parent `d4167f3`). The only files it packages that changed this session are `public/redesign/app/50-shell.js`, `public/redesign/app/60-events.js` and `public/redesign/hub.css`; the version strings and this document are not part of the payload |
| Source branch | `rc77-installer-branding-2` |
| Installer file | `NIKA-AI-HUB-Setup-1.0.0-rc.81.exe` |
| Exact size | **120,078,292 bytes** (114.5 MiB) — measured on the delivered file |
| SHA-256 | `02c0ee1d53365161befb2ebbc96f0bfd709f15b55e97c4f6bdfcee1ef9188544` |
| Payload | 370,824 KiB / 379,551,222 bytes of files (`du -sk` unchanged, so `ESTIMATEDSIZE_KB` stays 370824); `resources/app.asar` carries `1.0.0-rc.81` |
| Delivered download | a session-scoped https link served from the Base44 sandbox that built it; the owner downloaded from it. Not a release feed, not recorded here — its host embeds a rotating sandbox id |
| Intended asset URL | https://github.com/ckgefane-blip/nika-hub-base44/releases/download/v1.0.0-rc.81/NIKA-AI-HUB-Setup-1.0.0-rc.81.exe |
| Artifact location | `release/` in the building sandbox, git-ignored. **Nothing is stored in the repository**; the release workflow rebuilds equivalent bytes from the same commit |

**What rc.81 changes** (both requested by the owner, nothing else touched):

1. **Sidebar footer restored to the reference layout.** Commit `8d07123` had removed the
   gateway card from `.side-foot`, and the card rc.79 shipped wrapped the version onto its
   own line under a truncated title (`No provide…`). The card is back with the owner's
   reference arrangement: status dot and title on the left with the version chip beside
   them on the same row, the count line under it (`N configured · N connected · N rate
   limited · N not verified · N not connected · N models`), then the gateway address with
   its copy button. `.gw-title` wraps instead of clipping, `.gw-ver` is a right-aligned
   chip, and `.gw-detail` is new. The collapsed rail still shows only the status dot.
2. **The bell can report an update on its own.** The Hub has always recorded an
   `update_available` alert when `GET /api/update/check` finds a newer feed version, but
   nothing ran that check unless the owner pressed *Check for updates* in Settings, so the
   bell could only ever say "You are all caught up". The console now runs the same check
   once per load and repaints the bell from the Hub's own notification store. It still
   shows an update only when the feed's `version` is newer than the installed one — with
   rc.81 installed against the rc.79 feed it correctly reports nothing.

### rc.80 — built and delivered earlier in this cycle, superseded by rc.81, NOT published

| | |
| --- | --- |
| Status | **built and delivered.** The EXE was built on this branch's tree and handed to the owner as a downloadable file in a Base44 session. No GitHub Release, no tag, no asset: `releases/latest` still answers `1.0.0-rc.79`, and the rc.80 asset URL below answers **404**, which is exactly what "not published" means |
| Built from | `08c2993` (*Prepare version 1.0.0-rc.80*), on a clean checkout with no source edit. Only this documentation file changed afterwards, and the installer packages neither `HANDOVER.md` nor `tests/` |
| Source branch | `rc77-installer-branding-2` |
| Installer file | `NIKA-AI-HUB-Setup-1.0.0-rc.80.exe` |
| Exact size | **120,077,367 bytes** (114.5 MiB) — measured on the delivered file |
| SHA-256 | `78c3cdd15135d3ebbcc15385a903c63f7f946f9112e192e7df96d2f5207139d0` |
| Delivered download | a session-scoped https link served from the Base44 sandbox that built the file; the owner downloaded from it in that session. It is **not** a release feed and it dies with that sandbox, so the URL is not recorded here (its host embeds a rotating sandbox id). The durable location remains the rc.80 asset URL below, which is 404 until publication |
| Portable ZIP | `NIKA-Hub-1.0.0-rc.80-portable.zip` — **1,499,597 bytes**, SHA-256 `26c7e645beea0ba30364c041fe54d8eaf14892247a7271acba757b43bc866096`, 129 entries, 4,536,191 bytes uncompressed. Needs Node.js 24+ (the documented portable route) |
| Update manifest | `update-manifest.json` — **6,979 bytes**, SHA-256 `05761d133493a947b4e4e50434037d3ddb6f536d8c4415cd1a93a15aa470913d`, carrying `version 1.0.0-rc.80`, `docs/RELEASE-1.0.0-rc.80.md` as `notes`, and the size and SHA-256 of the **earlier candidate build** below. It was not regenerated for this delivery: the delivery did not touch the update feed |
| Intended asset URL | https://github.com/ckgefane-blip/nika-hub-base44/releases/download/v1.0.0-rc.80/NIKA-AI-HUB-Setup-1.0.0-rc.80.exe |
| Intended feed | https://github.com/ckgefane-blip/nika-hub-base44/releases/latest/download/update-manifest.json — unchanged until rc.80 is published |
| Artifact location | the build directory of the building sandbox (`release/`, git-ignored) and the delivery container that served the download. **Nothing is stored in the repository and no release asset exists.** These exact bytes are lost when that sandbox is destroyed; the release workflow rebuilds equivalent bytes from the same commit |

**Two rc.80 builds exist, and both package the same payload.** An earlier session built
`120,077,443` bytes / `93bd736e…`; this delivery rebuilt it and measured
`120,077,367` bytes / `78c3cdd1…`. The unpacked payload is byte-identical in both
(379,548,399 bytes, 370,824 KiB of files, `resources/app.asar` at `1.0.0-rc.80`); only
the NSIS container differs, by 76 bytes, because the builder and `makensis` versions of
the two environments differ. The table above records the file actually delivered.

**How they were produced and measured** (this is a Linux cross-build, not a Windows build):

- **Installer** — the documented route in `docs/WINDOWS-INSTALLER.md`: `electron@45.8.2`
  and `electron-builder` installed with `--no-save`, `electron-builder --win dir --x64
  --publish never --config electron/electron-builder.json`, then `makensis` 3.08 over
  `electron/installer.nsi` with `-DUNPACKED` and `-DOUTFILE` absolute, the Yoruba
  language-name workaround applied as the workflow does. No Wine was used. Payload
  measured at 379,548,399 bytes / 370,824 KiB — the value now in
  `ESTIMATEDSIZE_KB` — and `resources/app.asar` carries `1.0.0-rc.80`. The delivery
  build repeated exactly this route in a `node:24` container on the `08c2993` checkout
  and reproduced the same payload size; `makensis` 3.08 (Debian `nsis`
  3.08-3+deb12u1) reported `Install data: 119,919,183 / 379,954,309 bytes` and wrote
  a 120,077,367-byte container.
- **PE metadata, read with `pefile`, not assumed** — FileVersion `1.0.0-rc.80`,
  ProductVersion `1.0.0-rc.80`, ProductName `NIKA Hub`, CompanyName `OTSI Ltd`,
  FileDescription `NIKA Hub Setup - private gateway for Jael`, OriginalFilename
  `NIKA-AI-HUB-Setup-1.0.0-rc.80.exe`. The file starts `MZ` and carries the Nullsoft
  installer signature. **Unsigned:** electron-builder logged "no code signing
  certificate configured, signing is skipped". No Authenticode signature was verified
  because none exists.
- **ZIP** — the source/portable package the docs describe (needs Node 24+), built from
  this tree. Verified by extracting it and running the extracted copy:
  `/healthz` answered `version 1.0.0-rc.80` and the console page served.
- **Manifest** — generated by `scripts/release-manifest.mjs` from the real EXE, so its
  size and SHA-256 are measured, never typed.
- **Updater** — the app's own `checkUpdate()` (`src/wave4.js`) was run against the
  manifest generated from the earlier candidate, served over loopback: installed
  `1.0.0-rc.76`, `1.0.0-rc.78` and `1.0.0-rc.79` all answer `update_available` with
  `latest 1.0.0-rc.80`, `size 120077443`, `sha256 93bd736e…`; installed `1.0.0-rc.80`
  answers `up_to_date`. Not verified against the published feed, because rc.80 is not
  published. The delivery build generated no new manifest, so the delivered file's
  numbers are recorded here directly rather than through a manifest.

**Publishing rc.80 is one deliberate action, and it was not taken.** The workflow
`.github/workflows/release-windows-installer.yml` triggers on a push to this branch
only when that file itself changes, so its top comment is the publish switch. Editing
that comment and pushing makes CI rebuild, upload the EXE and manifest, and create the
public release. This session deliberately did **not** touch that file.

### rc.78 and rc.77 — published, superseded by the feed

| | rc.78 | rc.77 |
| --- | --- | --- |
| Release | https://github.com/ckgefane-blip/nika-hub-base44/releases/tag/v1.0.0-rc.78 | https://github.com/ckgefane-blip/nika-hub-base44/releases/tag/v1.0.0-rc.77 |
| Installer | `NIKA-AI-HUB-Setup-1.0.0-rc.78.exe` | `NIKA-AI-HUB-Setup-1.0.0-rc.77.exe` |
| Direct download | https://github.com/ckgefane-blip/nika-hub-base44/releases/download/v1.0.0-rc.78/NIKA-AI-HUB-Setup-1.0.0-rc.78.exe | https://github.com/ckgefane-blip/nika-hub-base44/releases/download/v1.0.0-rc.77/NIKA-AI-HUB-Setup-1.0.0-rc.77.exe |
| Exact size | 120,097,967 bytes | 120,128,128 bytes |
| SHA-256 | `0a396635049e3c1f9c1f970585c55b0321140e5d9e2ef2e2b70ccfacc03f024d` | `eda15845561dfea3ad4db61471149699c3f5c164d99d6a2fd7cf49e8a77647a5` |
| Build commit | `a50350a81d26632887b1eda905cb795cc4510591` | `09ab465a175446ff5f6775a6e6989b3271d7ccad` |
| Source branch | `rc77-installer-branding-2` | `rc77-installer-branding-2` |
| Published | 2026-12-24 21:42:15Z | 2026-12-24 18:37:57Z |
| Manifest asset | 6,861 bytes, `012ae8213ae05facad2e01a394f38e8dc6276cfdb7e2e44651c533c0fbe6e84a` | 3,858 bytes, `af43ebd87073e707adde2d6567446af6a46107876b50857f17da92233da2b912` |
| ZIP | none | none |

For rc.77 and rc.78 the size and hash are GitHub's computed digests of the published
assets (each asset's upload timestamp matches the build run named above); those two
files were not re-downloaded this session. Earlier artifacts (rc.1 portable ZIP …
rc.76) went to the app's artifact store, not GitHub Releases, so they are not
reachable from this repository's release list — treat them as historical.
`BUILD-PROGRESS.md` records their sizes and hashes; that file is a build log, not a
distribution channel.

### Rules for every future release

1. **The standalone Windows installer is mandatory.** A version with no verified
   `NIKA-AI-HUB-Setup-<version>.exe` asset is not released.
2. **A ZIP only if it is really built and verified.** No ZIP was produced for rc.77 –
   rc.79 and none is claimed anywhere. If a ZIP distribution is ever built, upload it
   as a release asset and record its filename, size, SHA-256 and URL here.
3. **Never state that an installer or ZIP is "in the repository".** Artifacts exist
   only as release assets; only the source is in Git.
4. **Record measured numbers, not intended ones.** Take size and SHA-256 from the
   published asset (or the manifest generated from it), never from a build log line.
5. **Verify the feed before announcing.** Fetch
   `releases/latest/download/update-manifest.json` and confirm it names the new
   version with the same size and hash as the uploaded EXE.
6. **Record the build commit** from the workflow run whose artifact timestamps match
   the uploaded asset — the tag does not identify it (§1).

### Rebuilding an installer from GitHub — the build-only workflow

`.github/workflows/build-windows-installer.yml` compiles the Windows installer from
whatever is committed on `rc77-installer-branding-2` and publishes it as an **Actions
artifact**. It exists so an installer can be produced and fetched from GitHub alone,
with no Base44 sandbox and no other build machine: it runs the same Linux/NSIS
cross-build as `docs/WINDOWS-INSTALLER.md` (`electron-builder --win dir --x64`, then
`makensis` over `electron/installer.nsi` with `-DUNPACKED` / `-DOUTFILE` and the Yoruba
language-file symlink), with the version read from `package.json` at build time.

| | |
| --- | --- |
| Trigger | `workflow_dispatch` (manual) — plus **every push to `rc77-installer-branding-2` that changes anything other than documentation**. The push filter is an ignore list (`**.md`, `docs/**`), not a list of source paths, so a new source file or directory is covered without editing the workflow; a push that mixes docs with source still builds. `workflow_dispatch` is only offered once this file is on the default branch, and `main` carries no workflows |
| Permissions | `contents: read` — the job cannot write a release, tag or manifest |
| Artifact | `nika-ai-hub-windows-installer-<version>`, retention **30 days**, `compression-level: 0` |
| Contents | `NIKA-AI-HUB-Setup-<version>.exe`, `NIKA-AI-HUB-Setup-<version>.exe.sha256`, `build-info.txt` |
| Verified run | `51703160913` — 2026-12-25 01:38Z → **success**, commit `89244df`, branch `rc77-installer-branding-2`; artifact `nika-ai-hub-windows-installer-1.0.0-rc.81`, 120,101,293 bytes, expires 2027-01-24 |
| Build measured | `NIKA-AI-HUB-Setup-1.0.0-rc.81.exe` — **120,100,073 bytes**, SHA-256 `6a4801b02bd3f012aa1926debd4f69eae4c82cfc90f879cf36c4808f96c6a6f5`; the `.sha256` file carries the same digest and filename |
| `build-info.txt` | `version 1.0.0-rc.81`, installer name, `size_bytes`, `sha256`, `signed: no`, `commit: 89244df52f37d2fc923427c21de970dea2e6ba4d`, `branch: rc77-installer-branding-2`, run URL, `built_at 2026-12-25T01:41:47Z`, `electron: 45.8.2`, `nsis: v3.10-2` |
| Published by it | **nothing.** No release, tag, asset or `update-manifest.json`; `gh release list` still ends at `v1.0.0-rc.79` and no `release-windows-installer` run started |

**These bytes are not the rc.81 file recorded above.** CI installs NSIS 3.10-2 while the
delivered rc.80 / rc.81 files were built with 3.08, so the NSIS container differs even
though the payload is the same source. A published release is built by
`release-windows-installer.yml`, not by this workflow; the artifact here is for
building, inspecting and installing a candidate without touching the feed.

**To build the next installer.** Bump `package.json` (and `electron/installer.nsi`) as
usual and push to `rc77-installer-branding-2`: any non-documentation change starts a
build. A manual *Run workflow* on
`.github/workflows/build-windows-installer.yml` for `rc77-installer-branding-2` also
works (that button appears once the file is on `main`). A **docs-only** push builds
nothing — remember that `INSTALL.md`, `docs/USER-GUIDE.md`, `docs/VET-ONCE.md` and
`docs/AUDIT-PRODUCTION.md` are shipped inside the installer
(`electron/electron-builder.json` `files` / `asarUnpack`), so when one of those changes
on its own, press *Run workflow* to refresh the shipped copy. Download the
run's `nika-ai-hub-windows-installer-<version>` artifact, read `build-info.txt` and
check its `commit:` line is the commit you meant to build, then verify the EXE with
`sha256sum -c NIKA-AI-HUB-Setup-<version>.exe.sha256`. Nothing is published by this
workflow: publishing an installer and moving the update feed stays the deliberate
`release-windows-installer.yml` action (§7, step 5).

**Limitations.** The build is **unsigned** (no Authenticode certificate in CI, so
SmartScreen warns), and no install has been run on Windows from this artifact — its
bytes were measured in CI only. `main` has no workflows at all, so until this file is
merged the manual button is unavailable and the push trigger is the only route.

---

## 3. Current project state

### Implemented and working

- Local-first gateway on `127.0.0.1:8317` with the redesigned console served from
  the same process (`public/redesign`, assembled by `src/redesign.js`).
- Provider catalogue, vault-encrypted keys, provider lifecycle
  (`src/lifecycle.js`), routing, capacity ledger, discovery proposals, quality lab,
  client auto-configuration, audit log, backup/restore, update feed.
- Local owner account (`src/localauth.js`, `src/authpage.js`): scrypt hashing,
  lockout after repeated failures, sessions, first-run onboarding tour.
- Windows installer built and published by
  `.github/workflows/release-windows-installer.yml`, with the in-app updater reading
  `update-manifest.json` from the latest release.
- Universal pagination: one shared page control (`public/redesign/app/55-pagination.js`)
  for every table and record list, 10 records per page.
- Model-level verification in the console: the model drawer reads the health record
  and shows Verified only when a real request was answered (`health: green`,
  `proof: inference`), otherwise Connection pending or Failing.

### Incomplete

- The Add provider → choose models step is now driven end to end in the sandbox
  against a real HTTP upstream (§6): the provider's own catalogue, selection, bulk
  add, the pending → verified rule, a rejected key and a duplicate re-connect all
  behave correctly. It is still **not** exercised with a vendor key, and an upstream
  5xx was not run: no provider credential exists in the development environment.
- Sidebar width is remembered by the Hub and was re-verified in the sandbox at both
  width limits, across a reload, in light and dark, and in the narrow-window drawer.
  The desktop build has still not been checked on real Windows.
- A model's own verification state is now shown in the model drawer (§6). It is not
  a column in the Models table.

### Known regressions and defects

- **Add provider showed an empty catalogue and a misleading duplicate notice.** The
  "choose models" step was built from the Hub's already-approved models instead of
  the provider's own answer, so a fresh provider listed nothing and the console said
  every model was already in the list. Corrected in the rc.79 session; re-verified
  end to end in the sandbox, including the duplicate re-connect (§6).
- **A model's verification was invisible.** The connect dialog promised that selected
  models stay "Connection pending" until a real request succeeds, but nothing in the
  console showed that state per model. The model drawer now carries a Verification
  row (§6), driven by the health record the router already uses.
- The Windows installer is **unsigned** — SmartScreen warns.
- The NSIS progress bar still uses the system accent colour under a themed Windows.
- `CSP unsafe-inline` remediation remains deferred.

### Architectural decisions and constraints

- Single owner, single machine, no cloud account, no Base44-hosted backend.
- Owner data lives in `%APPDATA%\NIKA AI HUB\data` (`nika.db`, `vault.key`).
  Install, upgrade, repair and uninstall must never delete it.
- **A stored key is never a connection.** `provider_keys.verified_at` (or
  `provider_verifications` for a keyless provider) is written only by an explicit
  owner Connect after a real request succeeded. Tests, health probes and model
  listings record evidence only.
- Catalogue availability is not connection; detection creates no provider row.
- The console is one self-contained document: inline CSS/JS/fonts, `style-src` allows
  no inline styles, so declarations travel as `data-s` attributes applied by
  `public/redesign/app/56-style-apply.js`.
- The approved design reference is `public/base44/REFERENCE-nika-ai-hub.html`.
- Do not modify `main`, rewrite history or force-push.

---

## 4. Development history

### The two development lines (read this before merging anything)

History diverged at main `09fb648`:

- `rc74-development` → `rc75-development` (`2c0a6ca`, pagination) → `rc76-development`
  (`c25faa7`, standalone installer, CSP fix).
- `09fb648` → `rc77-installer-branding` → **`rc77-installer-branding-2`** (`c16903a`).

`rc77-installer-branding-2` does **not** descend from rc.75 or rc.76, but its tree
contains their work: `public/redesign/app/55-pagination.js` is byte-identical, the
rc.76/rc.77 tests are present, and the preview host allowlist is present. No file
from rc.75 or rc.76 is missing from it. **rc77-installer-branding-2 is the superset
and the branch to work on**; rc.75/rc.76 are closed lines and must not be merged in.

### Changes through rc.77 – rc.79

- **rc.77** — release workflow that cross-builds the NSIS installer on Linux,
  publishes it to GitHub Releases and regenerates `update-manifest.json`;
  `scripts/release-manifest.mjs`; delivery proven against the published feed.
- **rc.78** — branded installer bitmaps derived from the shipped wordmark by
  `scripts/installer-branding.mjs`; local owner account, sessions and lockout;
  first-run onboarding tour; `docs/screens/rc77-installer/`; version bumped because
  rc.77 was already published.
- **rc.79** — Hub Navy / Signal Teal / Cloud brand palette applied to the installer,
  splash, sign-in page, tour and console dark theme (`56-style-apply.js`,
  `hub.css`, `legacy-theme.css`); create-account option on the sign-in form;
  `tests/rc79.test.mjs`, `tests/rc79-brand.test.mjs`.
- **rc.80 (built and verified, publication held — §2)** — Connect step 3 renders the
  provider's own returned catalogue instead of a list rebuilt from the Hub's approved
  models; the model drawer states Verified / Connection pending / Failing from health
  plus the `inference` proof; the sidebar is owner-resizable (200–420 px, persisted
  through `/api/settings` as `sidebar_width`), its duplicated status block is gone and
  "Getting started" moved to the account menu. Versions bumped to `1.0.0-rc.80`
  (`package.json`, `APPVERSION`, `VIProductVersion`/`VIFileVersion` `1.0.0.80`), the
  version assertions in the 20 test files that pin it were updated as every previous
  bump did, `docs/RELEASE-1.0.0-rc.80.md` added, and `ESTIMATEDSIZE_KB` set to the
  measured 370,824. Installer, portable ZIP and update manifest built and measured;
  nothing uploaded or published.

### Recovered Muse references

The Muse rc.54 baseline is `f15c7a33` and is already an ancestor of this repository's
main, so nothing has to be imported from `ckgefane-blip/nika-hub`.

| Area | File |
| --- | --- |
| Model listing / discovery | `src/discovery.js`, `src/catalog.js` |
| Upstream auth headers | `src/gateway.js` (`providerAuthHeaders`) |
| Connect + discover | `src/server.js` — `/api/connect/:presetId`, `testAndDiscover`, `recordDiscovered`, proposal ranking |
| Lifecycle gate (added later) | `src/lifecycle.js` |

The Muse `/api/discover` handler is the current one with `PIN.pinnedFetch`
substituted; the discovery regression was in the console, not in that handler.

---

## 5. Outstanding work

Everything that can be checked in this environment has been checked (§6). What is
left needs an owner credential or an owner machine:

1. **Provider flow with a vendor key** — repeat the §6 run with a real key from a real
   provider (Groq's free tier is the cheapest way to do it): the provider's own
   catalogue must list, only the chosen models must be added, and the provider must
   read Connected only after the request the Hub sends during Connect.
2. **Sidebar on Windows** — drag the handle in the installed app in both themes,
   reload and restart, and confirm the width returns; check the narrow-window drawer.
3. **Installer on Windows** — install, launch, upgrade over rc.79 and repair, and
   confirm `%APPDATA%\NIKA AI HUB\data` (`nika.db`, `vault.key`) survives all three.
   The installer is unsigned, so SmartScreen warns.
4. **rc.80** — built, verified and held (§2). Publish only after 1–3 pass: one comment
   edit at the top of `.github/workflows/release-windows-installer.yml`, then push.
   Nothing else is outstanding for the release itself.
5. Deferred: `CSP unsafe-inline` remediation.

---

## 6. Verification (this session)

Environment: the app runs from this checkout in a container (`node:24`, `node:sqlite`)
with the source bind-mounted; `docker compose … up` then `http://localhost:3000/`.

| Check | Result |
| --- | --- |
| `node tests/run.mjs` | **52 passed, 0 failed** — run before and after this session's one code change |
| `node tests/provider-connection-lifecycle.test.mjs` | **20 passed, 0 failed** — run before and after the same change |
| Connect with a rejected key (real HTTP 401) | passed — the console showed "The provider rejected this key — check you copied the whole key from the official dashboard.", stayed on the key step and offered no model list |
| Connect with a valid key (real HTTP upstream) | passed — step 3 listed the upstream's own three model ids and said "3 models listed by the provider · 3 not in your list yet" |
| Selecting a subset and adding | passed — 2 of 3 approved through `/api/proposals/bulk`; the third stayed a pending proposal |
| Duplicate re-connect | passed — 4 listed, 2 "In list", 2 selectable, header "4 models listed by the provider · 2 not in your list yet"; the false "every model this provider listed is already in your list" notice did **not** appear |
| A model stays unverified until a real request | passed — `/api/models` reported `health: unknown` after the add; one real `/v1/chat/completions` through the gateway answered 200 and that model became `health: green`, `proof: inference`; the two models never requested stayed `unknown` |
| Model verification visible in the console | passed — drawer shows "Verified · A real request was answered by this model" and, for the untouched model, "Connection pending · No request has answered through it yet" |
| Sidebar drag | passed — 280 → 420 px (maximum clamp) and → 200 px (minimum clamp); after the drag `/api/settings` held `sidebar_width: 420` |
| Width after a reload | passed — a fresh load restored 420 px from the Hub's settings |
| Collapse / expand | passed — 64 px collapsed, the owner's 420 px restored |
| Light and dark themes | passed — both chosen through the app's own theme menu; sidebar reads correctly |
| Narrow window | passed — resizer `display: none` below 920 px, the hamburger opens the drawer |
| Sidebar footer status block | passed — no `.gw-card`; the footer holds only the settings gear |
| Console errors during the whole run | none |
| rc.79 release record (§2) re-read from the GitHub release API | passed — exactly two assets: the `.exe` (120,098,436 bytes, digest `8f04de2d…87e6`) and `update-manifest.json` (8,038 bytes, `bfe1b00a…7f35`); no ZIP asset |
| Provider flow with a vendor key | **not verified** — no provider credential exists in this environment |
| Sidebar and installer on real Windows | **not verified** — needs a Windows machine |
| PE version strings inside the installer | **not verified** — no Windows or PE tooling in this environment |

**How the provider flow was driven.** No provider credential exists here, so the
upstream was a real local HTTP server (`/tmp/upstream.mjs` in the container, never in
the repository) implementing `GET /v1/models` and `POST /v1/chat/completions`,
answering 401 without the expected bearer key, and listing three paid model ids plus
one `:free` id. `catalog_presets.custom.base_url` pointed at it for the run and was
set back to `''` afterwards, so the app's own code path — fetch, auth header, parse,
proposals, bulk add, health — ran unmodified; only the vendor was substituted. The
`:free` model was necessary because the Hub's $0 ceiling correctly refuses paid models
(`paid_over_ceiling`), which is itself a passing check of the routing law.

**How the console was checked.** The preview had no saved owner session, so the
first-run form created a temporary local owner; that account and its sessions were
deleted afterwards, `sidebar_width` / `theme` / `model_health` / `onboarding_completed`
were cleared and the test traffic rows removed, so the workspace is back to first run
(`has_owner: false`). Audit-log rows were left in place rather than edited.

### Session 2026-12-25 — reconciliation and full-suite baseline

| Check | Result |
| --- | --- |
| Remote head of `rc77-installer-branding-2` | **verified** — `8d071236d455de2f420857cf12d233ca84e6b87f`, identical to the workspace HEAD, `0` ahead / `0` behind after `git fetch` |
| The previous session's four-file change | **already committed and pushed** as `8d07123` (parent `adb61b4`, grandparent `e98e72e`): `HANDOVER.md`, `public/redesign/app/40-overlays.js`, `src/base44.js`, `src/redesign-data.js`, +122/−63. Nothing was left unpushed |
| Working tree before this session's edits | clean |
| `node tests/run.mjs` | **52 passed, 0 failed** |
| `node tests/provider-connection-lifecycle.test.mjs` | **20 passed, 0 failed** |
| **Every** `tests/*.test.mjs` suite — 34 files | **all exit 0** — 407 counted assertions plus `brain.test.mjs`, which reports no count. This is the first session to run the whole directory; earlier records named only the two suites above |
| rc.79 release record, re-read with `gh release view` | passed — published, not draft, not prerelease, exactly two assets (`NIKA-AI-HUB-Setup-1.0.0-rc.79.exe`, `update-manifest.json`), **no ZIP** |
| Version declarations | `package.json` `1.0.0-rc.79`; `installer.nsi` `APPVERSION "1.0.0-rc.79"` and `VIProductVersion` / `VIFileVersion` `1.0.0.79` |
| `docs/RELEASE-1.0.0-rc.80.md` | **absent** at that point — the workflow feeds it to `gh release create --notes-file`, so rc.80 could not publish until it existed. The rc.80 session below adds it |
| Verification-law audit — static, source read only | passed — `provider_keys.verified_at` is written only in the `/api/connect/:presetId` success branch (after `testAndDiscover` resolved) and in key rotate; `testAndDiscover` itself writes only `last_test_at` / `last_test_ok`; `/api/connect/:presetId/test` writes neither |
| Upstream 5xx during Connect | **not exercised** — `/api/connect/*` requires a console (owner) session, and the 401 `auth` path was already driven last session. The 500 `upstream` branch was read in source (`stage: r.status===401||403?'auth':'upstream'`, caught by the `ok:false` handler) but not run |
| Provider flow with a vendor key | **not verified** — no provider credential in this environment |
| Sidebar and installer on real Windows | **not verified** — needs a Windows machine |
| rc.80 artifact | **none built, none published** at that point; the rc.80 session below builds and measures it (§2) |

**No product file changed in this session** — the only edited file is this handover.

The 53 `tests/wave*.mjs` files are historical standalone harnesses, not wired into
`run.mjs` or CI, and were not run.

### Changes made this session

| File | Change |
| --- | --- |
| `public/redesign/app/40-overlays.js` | New `modelVerify()` and a Verification row in the model drawer: Verified only when the health is green **and** the proof is `inference`; otherwise Connection pending, or Failing |
| `src/redesign-data.js` | `health` and `healthProof` carried into the console payload for every model |
| `src/base44.js` | The live data layer exposes `healthProof` next to `health` |
| `HANDOVER.md` | This file |

The artifact record in §2 was re-read from the GitHub release API this session and
matches: `package.json` and `electron/installer.nsi` still declare `1.0.0-rc.79` /
`1.0.0.79`, which is what the published installer was built from. **No rc.80 artifact
was built or published** — see §5 and §7.

---

### Session 2026-12-25 — rc.80 prepared, publication held

Baseline: workspace at `682dc6a`, `0` ahead / `0` behind
`origin/rc77-installer-branding-2`, clean tree.

| Check | Result |
| --- | --- |
| Remote head before any edit | **verified** — `682dc6a189267955828a08066102a39904a08723` (*Update handover documentation*), parent `8d07123`. GitHub had advanced one commit past the documented head; the work continued from there |
| Version bump | `package.json` `1.0.0-rc.80`; `installer.nsi` `APPVERSION "1.0.0-rc.80"`, `VIProductVersion` / `VIFileVersion` `1.0.0.80`; `ESTIMATEDSIZE_KB` set to the measured payload, 370,824 |
| Stale version declarations | none — a tree-wide search for `1.0.0-rc.79` / `1.0.0.79` outside `docs/`, `HANDOVER.md` and `BUILD-PROGRESS.md` returns nothing |
| Version assertions in tests | 20 files updated `rc.79 → rc.80`, the same mechanical change the rc.78 bump commit (`a140aca`) made to the same files |
| `node tests/run.mjs` (in the container) | **52 passed, 0 failed** |
| `node tests/provider-connection-lifecycle.test.mjs` | **20 PASS, 0 FAIL** |
| Every `tests/*.test.mjs` suite — 34 files | **all exit 0**; per-suite counts are listed in `docs/RELEASE-1.0.0-rc.80.md` |
| The Hub on port 3000 | **verified** — `curl /` returned 200 with the console page; `/healthz` reported `version 1.0.0-rc.80` |
| Installer cross-build | **built** — the documented Linux route; the measured file is in §2 |
| PE version strings | **verified** with `pefile`: FileVersion and ProductVersion `1.0.0-rc.80` |
| Code signature | **absent** — electron-builder reported no signing certificate. Nothing was signed, and no signature was verified |
| Portable ZIP | **built and run** — extracted, started with Node 24, `/healthz` answered `1.0.0-rc.80` |
| Update manifest | **generated** from the real EXE by `scripts/release-manifest.mjs`; its version, size and SHA-256 agree with the installer |
| In-app updater against these manifest bytes | **verified** — `checkUpdate()` from `src/wave4.js`: rc.76 / rc.78 / rc.79 → `update_available` with latest `1.0.0-rc.80` and the manifest's size and SHA-256; rc.80 → `up_to_date` |
| GitHub release state | **verified untouched** — `gh release list` shows rc.77–rc.79 only, no rc.80; the live feed still answers `1.0.0-rc.79`; the rc.80 asset URL answers **404** |
| Upload of the rc.80 assets | **NOT done** — this environment has no GitHub write credential for shell use, and the `gh` tool available here is read-only for releases. Uploading needs the owner's authorisation, the same gate as publication (§7 step 5) |
| Owner-data safety | **reviewed in source; nothing changed** — the uninstaller deletes app files only and refuses a folder without the install marker; upgrade adopts the recorded install location and overwrites app files without running the old uninstaller; `vaultKey()` creates a key only when `vault.key` is absent; schema changes are `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ADD COLUMN` in try/catch. This session changed no schema, migration, vault or first-run code |
| Provider flow with a vendor key | **not verified** — no vendor credential exists here |
| Windows install / upgrade over rc.79 / repair / data preservation / sidebar after restart | **not verified** — no Windows machine |
| Upstream 5xx during Connect | **not exercised** — source read only, unchanged from the previous session's note |

**Changes made this session**

| File | Change |
| --- | --- |
| `package.json` | version `1.0.0-rc.80` |
| `electron/installer.nsi` | `APPVERSION` `1.0.0-rc.80`; `VIProductVersion` / `VIFileVersion` `1.0.0.80`; `ESTIMATEDSIZE_KB` 370824 (measured) |
| `docs/RELEASE-1.0.0-rc.80.md` | **new** — the release notes the workflow feeds to `gh release create --notes-file` |
| `tests/rc55, rc57, rc58, rc59, rc60, rc61, rc62, rc63, rc63-antigravity, rc64, rc65, rc66, rc67, rc68, rc69, rc70, rc73, rc74, rc76, classifier` | version assertions `1.0.0-rc.79 → 1.0.0-rc.80` and `1.0.0.79 → 1.0.0.80` (20 files, 43 lines) |
| `HANDOVER.md` | this file |

No product behaviour changed: the only non-doc, non-test edits are the version strings
and the installer's estimated size.

### Session 2026-12-25 — rc.80 installer rebuilt and delivered for download

Baseline: `rc77-installer-branding-2` at `08c2993` (*Prepare version 1.0.0-rc.80*),
clean tree. Scope was deliberately narrow: build the EXE and hand it over. No source,
version, test or workflow file was touched — `HANDOVER.md` is the only changed file.

| Check | Result |
| --- | --- |
| Checkout | **verified** — `rc77-installer-branding-2` at `08c2993`; `main` untouched |
| Build route | **the documented one** (`docs/WINDOWS-INSTALLER.md`): `node:24` container with the checkout bind-mounted, `nsis` 3.08-3+deb12u1, `electron@45.8.2` + `electron-builder` via `npm install --no-save --no-package-lock`, `electron-builder --win dir --x64 --publish never --config electron/electron-builder.json`, then `makensis` on `electron/installer.nsi` with absolute `-DUNPACKED`/`-DOUTFILE` and the Yoruba language-name symlink workaround. No Wine, no Windows machine |
| Payload | **built** — `dist/win-unpacked` 370,828 KiB / 379,548,399 bytes; identical file total to the earlier candidate, so the packaged content did not change |
| Installer | **compiled** — `release/NIKA-AI-HUB-Setup-1.0.0-rc.80.exe`, 120,077,367 bytes; `makensis` reported `Install data: 119,919,183 / 379,954,309 bytes`, 10 language tables, `Uninstall.exe` included |
| SHA-256 | **measured** — `78c3cdd15135d3ebbcc15385a903c63f7f946f9112e192e7df96d2f5207139d0` |
| PE / installer identity | **verified** — the file starts `MZ`; its embedded manifest declares `Nullsoft.NSIS.exehead`, `Nullsoft Install System v3.08-3+deb12u1`, `asInvoker`. PE `FileVersion`/`ProductVersion` strings were **not** re-read (no `pefile` in this sandbox); the earlier session's read of the same payload stands |
| Code signature | **absent** — electron-builder logged "no code signing certificate configured, signing is skipped". Nothing was signed and no signature was verified |
| Delivery | **verified by re-download** — the file was served over the sandbox's public https host; a fresh download through that URL answered `200`, `120,077,367` bytes, SHA-256 `78c3cdd1…`, and `cmp` against the built file reported **identical**. The owner was given the link in that session |
| Persistence of the link | **session-scoped, and said so** — it lives only while that sandbox does. No release, tag or feed change was made, so there is still no durable rc.80 URL |
| GitHub release state | **untouched** — no release, tag, asset or workflow edit; `releases/latest` still answers `1.0.0-rc.79` |
| Portable ZIP | **not built** — explicitly out of scope this session; the earlier candidate's ZIP record above is unchanged and was not re-verified |
| Update manifest / feed | **not regenerated, not changed** |
| Windows install / launch / upgrade | **not verified** — no Windows machine in this environment |
| `node tests/*` | **not run** — no source or test file changed in this session, and the earlier session's 52/0 and 20/0 baseline describes the same tree |

### Session 2026-12-25 — rc.81: sidebar footer restored, bell wired to the update check, installer delivered

Baseline: `rc77-installer-branding-2` at `d4167f3` (*Update release version and handover
documentation*), clean tree. Two owner-reported defects fixed, version bumped, installer
rebuilt and delivered. No other product behaviour changed.

| Check | Result |
| --- | --- |
| Footer card — reference layout | **verified** in a temporary render of this tree's own console (fixture providers, page deleted after the capture; the signed-in console was not opened because this sandbox has no owner account): title `Limited — Auto working` and the `v1.0.0-rc.81` chip on the **same row**, title **not clipped** (`scrollWidth` within `clientWidth`), count line complete, card 171 px tall, no horizontal overflow |
| Footer card — collapsed rail | **verified** in the same render: 36 px, only the status dot visible, title/version/counts hidden |
| Footer card — reference vs rc.79 | the two defects in the owner's screenshot are gone: the version chip no longer sits on its own line under a truncated title |
| Bell wiring — request on load | **verified**: the console calls `GET /api/update/check` during boot (observed in the same render; it answered `401` because that page was unauthenticated, which is the correct refusal) |
| Bell wiring — alert recorded | **covered by the suites**: `tests/rc49.test.mjs` (update dismiss / same version does not repeat in the bell) and `tests/wave8.mjs` (feed saved → `update_available`, semver compared) both pass. Not re-driven end to end against a signed-in console, and the published feed still names `1.0.0-rc.79`, so an installed rc.81 correctly shows no update |
| `node tests/run.mjs` | **52 passed, 0 failed** (in a `node:24` container on this tree) |
| Every `tests/*.test.mjs` suite | **all exit 0** (34 files, after the version-assertion bump) |
| Version bump | `package.json` `1.0.0-rc.81`; `installer.nsi` `APPVERSION "1.0.0-rc.81"`, `VIProductVersion` / `VIFileVersion` `1.0.0.81`; 20 test files `1.0.0-rc.80 → 1.0.0-rc.81` and `1.0.0.80 → 1.0.0.81`; `ESTIMATEDSIZE_KB` left at 370824 (measured `du -sk` unchanged) |
| Installer build | **built** — the documented Linux route (`node:24`, `nsis` 3.08, `electron@45.8.2`, `electron-builder --win dir`, `makensis`); 120,078,292 bytes, sha256 `02c0ee1d…` (§2) |
| Delivery | **verified by re-download** — `200`, 120,078,292 bytes, SHA-256 `02c0ee1d…`, `cmp` against the built file **identical** |
| Windows install / launch | **not verified** — no Windows machine here; the artifact is unsigned |
| Published release / feed / workflow | **untouched** — no release, tag, asset or `.github/workflows` edit |
| Temporary capture route | **removed** — the throwaway `GET /__console-check` route used for the layout capture is not in this commit (`src/server.js` is unmodified) |

### Session 2026-12-25 — permanent build-only installer workflow

The installer could previously only be produced inside a Base44 sandbox. This session
added `.github/workflows/build-windows-installer.yml` to the canonical branch (§2) and
built the installer from GitHub alone, four times; the last run is the record.

| Check | Result |
| --- | --- |
| Branch source | `rc77-installer-branding-2` at `89244df`: `package.json` `1.0.0-rc.81`, and `electron/icon.ico`, `icon.png`, `header.bmp`, `welcome.bmp` all present |
| Application change | **none** — the only files touched are the new workflow and this document |
| Workflow | `workflow_dispatch` plus a push on its own path, `contents: read`, version from `package.json`, `upload-artifact@v4`, 30-day retention |
| Run | `51703160913` → **success**, 3 m 17 s, all 10 steps green |
| Artifact | `nika-ai-hub-windows-installer-1.0.0-rc.81` — 120,101,293 bytes, 3 files, expires 2027-01-24 |
| Files in it | `NIKA-AI-HUB-Setup-1.0.0-rc.81.exe`, `NIKA-AI-HUB-Setup-1.0.0-rc.81.exe.sha256`, `build-info.txt` — named by the run's own upload notice |
| Installer | 120,100,073 bytes, SHA-256 `6a4801b0…a6f5`; the `.sha256` file carries the same digest and filename |
| Build info | `commit: 89244df52f37d2fc923427c21de970dea2e6ba4d`, `branch: rc77-installer-branding-2`, `built_at 2026-12-25T01:41:47Z`, electron 45.8.2, nsis v3.10-2 |
| Release / feed | **untouched** — `gh release list` still ends at `v1.0.0-rc.79`, the tags are unchanged, and no `release-windows-installer` run started |
| Manual dispatch | **not exercised from here** — GitHub only offers `workflow_dispatch` for a file on the default branch and `main` has no workflows; all four builds started from the push trigger |
| Windows install | **not verified** — no Windows machine; the build is unsigned |

### Session 2026-12-25 — the installer build now follows application-source pushes

The trigger filtered on `on.push.paths` with one entry, the workflow file itself, so an
ordinary application-source push to the canonical branch built nothing and the installer
went stale behind the console. This session replaces that filter with an ignore list.

| Check | Result |
| --- | --- |
| Trigger rule now | a push to `rc77-installer-branding-2` that changes **anything outside `**.md` and `docs/**`** builds the installer; `workflow_dispatch` is unchanged |
| Workflow change | `on.push.paths: [.github/workflows/build-windows-installer.yml]` → `on.push.paths-ignore: ['**.md', 'docs/**']`; build steps, `permissions: contents: read`, concurrency and artifact naming are untouched |
| Why an ignore list | a new source file or directory triggers a build without editing the workflow; a push mixing docs with source still builds, so only a purely documentary push is skipped |
| Application change | **none in this commit** — the workflow file and this document only |
| Run (workflow-file push) | `51704861442` → **success**, event `push`, commit `01770ec`, 01:51:49Z → 01:54:38Z |
| Artifact | `nika-ai-hub-windows-installer-1.0.0-rc.81` — 120,101,280 bytes, digest `sha256:17f26ac7…c829`, expires 2027-01-24 |
| Run (application-source push) | `51705673613` → **success**, event `push`, commit `d7a578a`, 01:58:29Z → 02:01:12Z — an ordinary source push now builds, which the old filter never did |
| Artifact (that run) | `nika-ai-hub-windows-installer-1.0.0-rc.81` — 120,101,324 bytes, digest `sha256:2bd00396…145f`, expires 2027-01-24 |
| Source-change test | the only application-source edit is one comment line in `electron/installer.nsi` (build trigger note); no version, behaviour or payload path changed, so the rebuilt installer is the same rc.81 application |
| Docs-only push | commit `0bea544` (`HANDOVER.md` only) → **no run created**: `gh run list` still showed `51704861442` as the newest run, so a documentary push spends no build |
| Published release / feed | **untouched** — no release, tag, asset, `update-manifest.json` or `release-windows-installer` run; the workflow stays build-only |

---

## 7. Exact next steps

0. **rc.81 is prepared and its installer is built** — version bumped everywhere, installer
   rebuilt and delivered for download (120,078,292 bytes, `02c0ee1d…`, §2), sidebar footer
   and bell wiring fixed. The rc.80 release notes and manifest from the earlier session
   describe rc.80 and are now one version behind. Do not repeat the bump; the only release
   action left is publishing.
1. Fetch the remote, confirm the head of `rc77-installer-branding-2`, and read this
   file before changing anything.
2. Run `node tests/run.mjs` and `node tests/provider-connection-lifecycle.test.mjs`
   in the app container to confirm the baseline (**52/0** and **20/0**).
3. **Owner machine — provider flow.** Connect a real provider with a real key and
   confirm its own catalogue lists, the chosen models are added, and the provider reads
   Connected only after the Hub's Connect request succeeded. If no key can be
   supplied, this step stays open and rc.80 stays unpublished.
4. **Owner machine — Windows.** Sidebar: drag, minimum and maximum, reload, restart,
   both themes, narrow-window drawer. Installer: install, launch, upgrade over rc.79,
   repair — and confirm `%APPDATA%\NIKA AI HUB\data` survives all of it.
5. **Publishing rc.80 — only with explicit owner authorisation.** Edit the comment at
   the top of `.github/workflows/release-windows-installer.yml` (its `paths` filter
   watches only that file, so a version bump alone builds nothing) and push. CI rebuilds
   from this commit, uploads the EXE and `update-manifest.json`, and creates the public
   release. Two caveats: CI rebuilds, so the published bytes will differ slightly from
   the hashes in §2 and its own manifest will describe what it actually uploaded; and
   **the workflow uploads only the EXE and the manifest — the portable ZIP must be
   uploaded separately**:
   `gh release upload v1.0.0-rc.80 NIKA-Hub-1.0.0-rc.80-portable.zip`.
   To serve instead the exact bytes measured in §2, upload them with a write
   credential: `gh release create v1.0.0-rc.80 NIKA-AI-HUB-Setup-1.0.0-rc.80.exe
   update-manifest.json --title "NIKA Hub 1.0.0-rc.80" --notes-file
   docs/RELEASE-1.0.0-rc.80.md`, then the ZIP as above. A `--draft` release is not
   public but does **not** move `releases/latest`, so the in-app feed only reaches
   rc.80 once the release is published.
6. After the run, verify the release assets: download the EXE and check its size and
   SHA-256 against the manifest and GitHub's asset digest, fetch
   `releases/latest/download/update-manifest.json`, confirm it names `1.0.0-rc.80`, and
   only then record it in §2 and move the rc.79 block to "superseded".
7. Before touching the provider flow, read `40-overlays.js` (`connectModalHtml` step 3)
   and `60-events.js` (`connect-check`, `connect-finish`). Do **not** reintroduce a
   catalogue built from `state.models` or `D.catalogModels` — that is the regression.
8. Read `src/lifecycle.js` before touching connection state. Do not let a test, a
   health probe or a listing write `verified_at` or `provider_verifications`, and do
   not let anything except a real answered request set a model's health to green with
   proof `inference`.
9. Do not re-implement: pagination, the CSP policy, the installer pipeline, the local
   auth schema, the lifecycle law, or the sidebar geometry.
10. **Build an installer from GitHub.** See §2 ("Rebuilding an installer from GitHub"):
    run `.github/workflows/build-windows-installer.yml` on `rc77-installer-branding-2`,
    or — until that file is on `main` — push a change to the workflow file. It publishes
    an artifact only; publishing stays step 5 above.


### Session 2026-12-25 — updater console controls and Cloudflare Account ID repair (in progress)

Baseline branch head: `0f84ae66a73beecbab1472d84ec87f461c2f49b0`. Partial implementation checkpoint; not a test-ready release.

| Area | Change | Verification |
| --- | --- | --- |
| In-app updates | Restored Settings → General controls for checking/applying updates; update bell entries receive explicit Update now and Dismiss actions. | Source-level change only; runtime tests not yet run. |
| Cloudflare connect | Added a dedicated Account ID field separate from the API token; sends `account_id` and validates it before submission. | Source-level change only; no live Cloudflare account/key available here. |
| Cloudflare manual model route | Manual model and additional-key endpoints pass `account_id` into the Cloudflare endpoint builder. | Source-level change only; live discovery/inference not exercised. |
| Provider reliability | Earlier commits `47be3e1` and `0f84ae6` narrowed provider-wide 403 classification and added scheduled/auth-retry update checks. | Full provider failover acceptance suite remains outstanding. |

No release/feed publication or installer replacement was performed. Continue provider/model reliability audit, regression tests, full updater route/UI checks, and a complete handover before owner testing.

### Session 2026-12-25 — provider 403 classification and failover regression coverage

- Inference attempt traces now retain the explicit `auth_error` classification. The terminal `provider_auth_failed` response is returned only when attempts were actually classified as credential-auth failures, not merely because an upstream returned HTTP 403.
- A generic 403 can also rotate to another stored key before moving to the next model. Explicit invalid/expired credential responses still rotate keys and skip the affected provider for that request.
- Extended `tests/rc62.test.mjs` with a Groq-style 500 failover case and a regression asserting that a generic NVIDIA model-entitlement 403 is reported as a provider failure, not a credential failure.
- These changes are committed but the regression suite has not yet been executed in this environment. No release/feed publication occurred.

### Session 2026-12-25 — provider entitlement scope and automated CI checks

- Upstream 403 messages explicitly identifying a model entitlement/access restriction are now classified as model-incompatible, not provider credential failures. This prevents a model-specific NVIDIA 403 from poisoning provider-wide health.
- Settings now refreshes its update status text after manual/background checks and while install progress is polled.
- Added `tests/rc82-integration-wiring.test.mjs` to guard updater controls, bell actions, Cloudflare Account ID wiring, and provider 403 classification.
- Updated the build-only GitHub Actions workflow to run `tests/run.mjs`, the provider lifecycle suite, and every `tests/*.test.mjs` suite before compiling the installer. This workflow remains build-only and does not publish a release or update feed.
- The new CI test gate has not yet completed. Owner-machine Windows installation and real vendor credentials remain unavailable in this environment.

### Session 2026-12-25 — Cloudflare account ID persistence and all manual-add surfaces

- Cloudflare Account ID is now persisted in the Hub settings store under its own provider-scoped key after a successful connection/manual model test; it remains separate from the encrypted API token.
- The Account ID is also used as a fallback when rebuilding the Cloudflare endpoint on later operations.
- Added the dedicated Account ID field to both legacy provider-connect and manual Add Model surfaces, and wired the gateway bridge's manual Add Model payload to pass `account_id`.
- The regression wiring test now checks the legacy surfaces and separate Account ID persistence as well as the redesigned console.

### CI correction — wait for the integration server instead of a fixed startup delay

- The first automated CI run stopped before any test assertions: `tests/run.mjs` read the generated Jael token after a fixed 800 ms delay, before the Hub had finished starting on the hosted runner.
- Replaced the fixed delay with a bounded `/healthz` readiness loop (30 seconds) and a clear startup failure if the Hub does not become ready. This addresses the observed test-harness race; it does not change application startup behaviour.

### Session 2026-12-25 — restore the update feed setting

- Added the update manifest URL field to Settings → General, with Save feed URL and Use built-in feed actions. Both call the existing `POST /api/update/settings` route; saving then immediately rechecks the selected feed.
- Extended the wiring regression test to cover feed display, save, and reset controls.

### Session 2026-12-25 — updater progress terminal states

- Fixed the update-apply progress state for no-update, invalid-download-URL, and missing-checksum responses: each now enters an explicit error phase instead of leaving the UI polling forever.
- Non-Windows verified downloads now enter a complete phase (the installer remains a manual step on non-Windows), and the console progress poller stops on complete as well as error/idle.
- Extended the updater wiring regression checks for these terminal states.

### Release candidate version for the completed repair package

- Bumped the package and NSIS installer metadata to `1.0.0-rc.82` so the repaired build can be installed over the owner's existing rc.81 test installation.
- Updated the release-consistency/version assertions across the test suites. Historical rc.81 fixtures remain where they intentionally represent the prior installed/request version.
- This is a build-only candidate. The release feed remains unchanged and no GitHub Release/tag was published.

### CI regression correction — isolate the generic 403 test

- The first full test pass reached `tests/rc62.test.mjs` and correctly showed the new 403 case was being pre-empted by the same provider's cooldown after the preceding Auto failover test. The test now uses a separate, fresh mock provider for the direct 403 assertion so it tests the intended terminal error classification rather than cooldown eligibility.
- The earlier suites through `rc61` passed in that run; the full run stopped at this one test and has not yet completed.

- Adjusted the generic-403 regression to isolate the single model under test and send it through the same Claude Messages Auto route; this avoids the exact-model pin/cooldown gate masking the upstream 403 being tested.

### CI correction — rc.82 current-process fixtures

- Updated the rc.60 client-status fixtures to use rc.82 for the current build, same-version prior-process and current-boot request cases. The earlier test run reached rc.60 and correctly exposed that its liveData fixture still advertised rc.81, so the current requests were being classified as old-version evidence.
- Kept rc.81 only where it intentionally represents a historical prior version.
- Simplified the generic 403 regression to test the separate, fresh mock provider directly, after the earlier cooldown tests have completed.

### Scope correction — preserve the retired legacy UI

- Restored `public/index.html` and `public/base44/gateway-api-live.js` to their pre-repair contents. The retired monolithic UI is not served by the current console and must remain preserved rather than being used as an implementation target.
- The active redesigned provider-connect form has the Cloudflare Account ID input; the backend manual Add Model endpoint independently accepts `account_id`, builds the Cloudflare endpoint and persists the Account ID separately. The regression test now checks the active UI and backend contract only.

### Session 2026-12-25 — updater exception terminal states

- Added explicit error progress states for manifest-fetch exceptions, verified-installer file-save failures, and installer launch failures. These paths now return a meaningful error without leaving the update window/Settings poller stuck in a nonterminal phase.
- Extended the updater wiring regression assertions for all three exception paths.

### CI correction — installer file-version assertion

- The rc.82 CI run passed syntax checks, the main integration suite, and regression tests through rc.62 (including the new Groq 500 / NVIDIA 403 failover coverage). It stopped at one stale assertion in `rc63-antigravity.test.mjs`, which still expected NSIS `VIProductVersion` / `VIFileVersion` 1.0.0.81 after the installer was correctly bumped to 1.0.0.82.
- Updated those assertions and corrected the Cloudflare wiring test to match the saved-account fallback variable used by the endpoint builder.

### Session 2026-12-25 — active manual Add Model UI and Cloudflare path

- Added an **Add model manually** action to the redesigned Models screen and command palette. The modal supports catalogue providers, custom compatible endpoints, exact model ID, capacity class, optional context/quota, optional vault key, and an explicit Add anyway override when provider listing/test does not recognize the model.
- Cloudflare receives a dedicated Account ID field, separate from the API token; the manual Add Model API sends `account_id` to the endpoint builder. Missing IDs now produce a Cloudflare-specific validation message.
- The modal explicitly states that adding a model does not connect its provider. New providers and unverified keys remain disconnected until the owner explicitly connects them.
- Refactored the stale Wave 8 smoke test away from the retired legacy page. It now checks the active console, the manual Add Model UI/API (including Cloudflare Account ID), and the current GitHub Releases update feed. Added Wave 8 to the automated build gate.

### Cloudflare Account ID reuse

- The redesigned manual Add Model dialog exposes the Account ID separately and sends it as `account_id`. When an Account ID has already been saved by a prior Cloudflare connection, the field can be left blank and the backend reuses the saved value.
- Removed client-side validation that forced re-entry even when a saved Account ID existed. Both connect and manual-add routes now return a Cloudflare-specific message if neither a supplied nor saved Account ID is available.
- The Wave 8 mock exercises the Cloudflare Workers AI model-list endpoint shape rather than falling back to a generic chat ping.

### Wave 8 integration findings — manual Add Model state and active console

- The first Wave 8 run passed the Cloudflare manual-add path and confirmed the new provider remained disconnected. It also correctly showed that a local manual model is not exposed in the routing dropdown until the owner explicitly connects that local provider. The test now performs that explicit connect before asserting the local model appears.
- Removed a stale assertion that treated any internal `not_configured` error-code handling in the active event script as a raw UI stub; current updater controls and feed behavior are covered directly by the active Settings source and API checks.


### Wave 8 correction — use a chat-capable local fixture

- The next CI run confirmed the local provider was explicitly connected, but the local model still did not appear in the Claude/chat model picker. The fixture used the model ID `mock-embed`, which the Hub correctly classifies as embeddings-only and excludes from a chat picker.
- Updated only the local test fixture to use the mock's chat-capable `mock-llama-1` model and its matching expected Hub model ID. The Hub's modality eligibility filter is unchanged.
- The corrected full regression gate and installer build are pending a fresh CI run. No release/feed publication or change to `main` occurred.

- The remaining Wave 8 dropdown assertion used an embeddings-only model ID while checking the chat model picker. The test now uses a chat-capable local model for the local group assertion; embeddings are intentionally not listed in the chat picker.

### Final rc.82 build — ready for owner testing

- GitHub Actions run: https://github.com/ckgefane-blip/nika-hub-base44/actions/runs/51717335798
- Code commit built: `2b437f09f4292c6b419ad2f62e336fd14c059fa1`; branch: `rc77-installer-branding-2`.
- Automated checks passed: JavaScript syntax checks; `tests/run.mjs`; refactored Wave 8 smoke test; every `tests/*.test.mjs` regression test; Windows installer compilation and artifact upload.
- Installer artifact: `NIKA-AI-HUB-Setup-1.0.0-rc.82.exe` (120,103,326 bytes).
- SHA-256: `ab02ae2c0247dc418204caf0d9ebdad992e6b35abec86c3287f5b5d8c1fe01d5`.
- The installer is unsigned because CI has no Authenticode certificate; Windows SmartScreen may show an unknown-publisher warning.
- This build-only artifact was delivered for owner testing. A separate release workflow is now being triggered to publish rc.82 and move the stable in-app update feed.
- Still outstanding: owner-side Windows install/upgrade validation and the real Claude Desktop → Hub → Auto model inference/failover acceptance test. Automated tests do not substitute for those machine-level checks.


### Session 2026-12-25 — publish rc.82 to the in-app updater

- Owner explicitly instructed publication of the in-app update now, before testing the Cloudflare and provider-routing fixes.
- Added `docs/RELEASE-1.0.0-rc.82.md` with the implemented changes and the remaining owner-side acceptance checks; no real vendor credential test is claimed.
- Triggering the existing `release-windows-installer.yml` workflow on the canonical branch. It rebuilds the Windows installer from the rc.82 source, measures the actual file, generates the update manifest from that installer, publishes GitHub Release `v1.0.0-rc.82`, and verifies `releases/latest/download/update-manifest.json`.
- The stable in-app feed URL is designed to follow the latest published release automatically. The feed is not considered updated until the workflow's published-feed verification step succeeds.
- No change to `main`; no force push or history rewrite.


### Session 2026-12-25 — restore the bell-to-popup update interaction

- Owner clarified the existing update UX contract: an Update Available notification in the bell is the action; clicking it starts the in-app download, opens the existing branded update popup, installs, and relaunches NIKA Hub automatically. This flow is to be preserved, not redesigned.
- Code inspection found a regression in `public/redesign/app/60-events.js`: the `note-open` handler sent `update_available` notifications to Settings instead of calling the existing `applyHubUpdate()` action.
- Restored the direct action: clicking an `update_available` notification now invokes `applyHubUpdate()`, which starts the existing progress polling and `/api/update/apply` flow. Existing `electron/main.js` progress watcher opens the separate popup; existing NSIS `/UPDATE` path relaunches the Hub after install.
- Updated the notification description in `src/server.js` to tell the owner to click to download/install and that the Hub reopens automatically.
- Added a Wave 8 regression assertion covering the bell notification → `applyHubUpdate()` → progress polling path.
- These source corrections were committed on `rc77-installer-branding-2` (latest commit `dde88316276d5e273cdc131dbb8360ec483b0393`). Build/regression run `51720677610` is in progress. The already-published RC.82 asset was built before this final interaction correction and must be rebuilt/replaced before owner testing; do not treat the currently published asset as containing this last correction until the release workflow and published-feed verification succeed.
- No changes to `main`; no tag force-push or history rewrite.

- Follow-up validation: build/regression run `51720677610` completed the full application regression suite successfully, including the new bell-to-popup assertion. Its installer steps were cancelled by the subsequent source/workflow push before compilation; the dedicated RC.82 release rebuild `51720869381` is now running from commit `9081046851cbccdd317a0fec79ef0929c2c82826` and will replace both RC.82 assets, then verify the stable latest-release manifest URL.


### RC.82 corrected updater release published — 2026-12-25

- The corrected source, including the bell notification direct action to the existing `applyHubUpdate()` popup installer flow, passed the complete application regression suite and was packaged successfully.
- Release workflow `51720869381` completed successfully, including installer compilation, manifest generation from the real installer, GitHub release publication, and the workflow's published-feed verification step.
- Published release: `v1.0.0-rc.82` — https://github.com/ckgefane-blip/nika-hub-base44/releases/tag/v1.0.0-rc.82
- Corrected Windows installer: `NIKA-AI-HUB-Setup-1.0.0-rc.82.exe`, 120,103,258 bytes, SHA-256 `8fec6eec605ce0ca7144d72dedf359e2e33e30edfbf845566e9d995d2a45e3f1`.
- Release update manifest uploaded as `update-manifest.json`; the GitHub latest release API now resolves to RC.82. Release workflow's final step `Prove the published feed answers` passed.
- Owner testing remains required for the real installed-app bell → popup → download/install → automatic relaunch sequence, Cloudflare account credentials/inference, and Claude Desktop → Hub → Auto model response. Do not claim those owner-machine acceptance tests are completed.
- `main` remains untouched.


### Session 2026-12-25 — Cloudflare token verification and permission diagnostics

- Owner reported that Cloudflare Workers AI still rejected the credential in RC.82 with the generic “provider rejected this key” message.
- Inspection found the Cloudflare connection path classified every HTTP 401/403 from the Workers AI model catalogue as an invalid key. This concealed the distinction between an invalid/expired token and a valid token that lacks access to the selected account or Workers AI permissions.
- Updated `testAndDiscover()` to call Cloudflare's official `GET /user/tokens/verify` endpoint first and require an active token before testing the account-scoped Workers AI model catalogue.
- If token verification succeeds but the account/model catalogue returns 401/403, the failure is now classified as an account-scope/permission failure and reports Cloudflare's actual error code/message. The guidance identifies the Account ID/token account match and the documented Workers AI Read + Edit permissions.
- Invalid/expired tokens remain classified separately as authentication failures. No rejected replacement key is stored or enabled, and an existing working provider connection remains preserved.
- Extended Wave 8 mock coverage for valid-token verification, permission-denied response, invalid-token response, successful Cloudflare connection, visible permission guidance in the actual UI response, and preservation of disconnected state after a failed candidate.
- Corrected the connect route's user-facing hint mapping so the new permission-stage diagnostic is actually shown in the onboarding dialog rather than falling through to the generic network message.
- Official Cloudflare references: Verify Token API; Workers AI Model Search API; Workers AI REST setup guide.
- This change improves the app's diagnosis and safe connection flow. It does not claim that the owner's live Cloudflare token has been accepted; the rebuilt app must still be tested against the actual account.

- First CI run exposed a test-only mismatch: the internal `error` field is deliberately capped at 300 characters while the owner-facing `hint` carries the full diagnostic. Updated the assertion to validate the bounded status field separately and the complete, visible permission guidance through `hint`. The first run did not proceed to installer compilation because Wave 8 stopped on that assertion; rerun is required.


### RC.83 release preparation — Cloudflare Workers AI credential diagnosis

- Prepared the next installer version after the owner reported Cloudflare Workers AI still displaying the generic provider-key rejection in RC.82.
- RC.83 contains the independent Cloudflare token verification step, explicit invalid-token versus account-permission classification, Cloudflare's upstream error detail, and owner-visible guidance for account scope plus Workers AI Read/Edit permissions.
- Expanded Wave 8 tests cover invalid token, valid token with insufficient account permission, successful token/account check, and the user-visible error message. The full application regression gate passed in workflow run 51724625370 before the RC.83 version bump.
- RC.83 release build will publish the corrected installer and update manifest. Real owner Cloudflare credentials/inference remain unverified until the owner tests the new installer; no successful live connection is claimed.

- RC.83 build regression run 51725042833 correctly exposed stale release-version assertions in the classifier and rc.63 installer-version tests (plus rc.60 current-build fixtures). Updated those current-version expectations to rc.83; historical rc.81 fixtures remain unchanged. Wave 8 Cloudflare tests all passed in that run. A fresh full regression/build run is required.

- Full RC.83 regression run 51725196727 passed the Cloudflare Wave 8 tests but found a series of historical test assertions still pinning the current app/installer version to RC.82. Updated all current-version assertions/fixtures in rc.55, rc.57–rc.70, rc.73, rc.74 and rc.76 to RC.83; historical RC.81 fixtures are retained. A fresh full regression run is required before accepting the build.


### RC.83 published and regression gate passed — 2026-12-25

- Published release: `v1.0.0-rc.83` — https://github.com/ckgefane-blip/nika-hub-base44/releases/tag/v1.0.0-rc.83
- Installer: `NIKA-AI-HUB-Setup-1.0.0-rc.83.exe`, 120,103,688 bytes.
- Installer SHA-256: `796803f622827b22d18666d69df92f72efb052c569f897ca0815af5d8a0f4a97`.
- Manifest: `update-manifest.json`, SHA-256 `8fdd466851421abc4bb8b6f7c6c2ca24eb9cf8f9c13f48c9bfa7e15e821953c4`.
- Release workflow run 51725042780 completed successfully: Electron payload, branded installer compilation, manifest generation from the measured installer, release publication, and published latest-feed verification all passed.
- Full application regression gate passed on final RC.83 source/test fixtures in build workflow run 51725674491, including Wave 8 Cloudflare token verification, invalid-token versus permission-denied handling, visible permission guidance, and the updated RC.83 version assertions.
- Current canonical branch commit before this handover update: `6d46423104eea1d6c46378910e0a4f3406fa0917`. `main` remains untouched.
- Owner-side acceptance remains: install/update to RC.83, then test Cloudflare Workers AI using an active API token with Account > Workers AI > Read and Account > Workers AI > Edit permissions, scoped to the same Account ID. The real credential and inference have not been tested by CI and are not claimed as verified.
- If an installed RC.82 app still reports RC.82 as latest after this publication, inspect its saved update-feed override and reset it to the official default GitHub Releases feed.

### RC.84 installer exe-lock fix — prepared 2026-12-25, NOT release-ready

- Owner rc.83 update failed overwriting `%LOCALAPPDATA%\Programs\NIKA AI HUB\NIKA AI HUB.exe` ("Unable to open file for writing"). Root cause: old `CloseRunningHub` force-killed by image name ~30s then proceeded regardless into in-place `File /r`; no lock verification, Abort/Retry/Ignore could leave a partial install.
- Fix (version rc.84; rc.83 never rebuilt/relabelled): `electron/close-running-hub.ps1` closes only install-dir processes (graceful `--quit-for-update` -> WM_CLOSE -> force verified PIDs -> verify gone; Setup excluded; no taskkill/`/T`); Retry/Cancel gates install/uninstall, abort before overwrite; unique per-run staging/backup paths (tick+PID+counter) — pre-existing folders are never recursively deleted on a marker alone; staged payload exe/app.asar verified non-empty; directory-rename swap with rollback.
- Backup lifecycle (Technical Lead correction): `$BackupDir` is kept until finalisation fully succeeds — exe/app.asar verified in place, `Uninstall.exe` created, install marker created, essential registration written and read back. Any finalisation failure renames the new folder aside, restores the backup and prior registration, then removes the failed folder; if a restore rename fails the backup is kept and its path reported. Backup deleted only after full finalisation. Owner data/credentials/approvals/settings/database live outside `$INSTDIR` and are untouched; no Brain/routing changes.
- Tests passed locally 2026-12-25: `tests/rc84-installer-lock.test.mjs` 16 PASS (static ordering + executable filesystem simulation: shutdown failure/Retry/Cancel, same-name-outside filter, staging failure, planted-marker folder untouched, locked swap, swap rollback, finalisation failure at uninstaller/marker/registration restoring old install+registration, data intact). Full CI gate: syntax checks OK, `tests/run.mjs` 52/52, `tests/wave8.mjs` 37/37, all 36 `tests/*.test.mjs` suites PASS. makensis compile succeeded with dummy payload + real branding assets (112,918-byte test Setup) — syntax/compile evidence only, not a shippable installer.
- Limitations / Windows acceptance OUTSTANDING: simulation mirrors NSIS logic, does not execute NSIS/PowerShell on Windows. Not release-ready until real Windows passes: update over running tray Hub (close/install/relaunch, data intact), locked-file Retry, Cancel leaving old version working, finalisation-failure rollback. No release/feed publication made for rc.84.

### RC.84 Brain honesty — prepared 2026-12-25, NOT owner-accepted

- Brain architecture preserved (`src/brain.mjs` + `src/router2.js` + `src/hub2.js` wiring); deterministic routing unchanged. OFF (`brain_enabled=0`) now truly stops: learning recording (`brainOutcome`/`recordOutcome` no-op), supervision cycles (`brainEvent` gated, timer stopped), and adaptive score influence (`brainScores()` returns `{}` when off/paused, so router2 `q` is neutral/undefined; `buildCandidate` also gates on `brainEnabled===false`).
- Voice honesty: Hub adapter executes only `health-check` (probe started) and `release-stale-lease`; every other Brain action returns `loggedOnly` and voice says logged/recommended, never executed. Mode voice is deferred until mode actions run, so `did` reflects done vs logged vs failed. State flags (backgroundHeld, paidStopped, disabledKeys) only change on executed actions.
- Learning: failure outcomes are recorded (server attempt catch + Brain diagnosis, deduped by attempt id; 400/422 bad-request and network failures do not penalise a route), so reliability discriminates success vs failure. No per-request answer-quality signal exists, so the score is labelled **reliability score (answer quality not measured)** everywhere (`scoreKind`/`scoreLabel`, router2 `qKind`, Brain card); `qualityScore` is null until real quality samples are supplied.
- Sensors are real or Unknown: internet is a cached (60s) DNS probe, `null` until measured (never assumed online); cooldown routes from `hub_route_state`/`provider_keys`; free remaining/reset/burn from `capacity_pools` + last-hour `usage_ledger` (unknown burn = unknown forecast). Trust sensors are `null` (not measured), not hardcoded true.
- Modes are advisory supervision labels only (`mode_effect` in `/api/brain`, Brain card text); a mode never gates or reorders deterministic routing. The only routing influence while ON is the adaptive reliability score.
- Dormant parts: guardrails **wired** in `hub2.order()` as a post-order assertion filter (can only drop hard-rule violators, advisory mode not used); judge **retired/not wired** (not injected, deterministic rules only); prediction **retired** (`predict()` always unavailable/retired); reflex `decideRoute` pure library only (router2 is the request path). Stated in code comments, `/api/brain` `dormant`, and the redesign Brain card.
- Redesign Overview gained a Brain card (on/off switch via `POST /api/brain/enabled`, mode, learning success/failure counts, accurate state) fed by `brainStatus` through `redesign-data`.
- Tests: `tests/rc84-brain.test.mjs` plus existing `tests/brain.test.mjs`/`tests/router2.test.mjs`. Not pushed/published; owner acceptance outstanding.

### rc.84 recovery (terms + Cloudflare + Brain) — 2026-12-25

- PR #5 merged to rc77-installer-branding-2 (merge c7ff841b). Recovery on
  branch rc84-recovery, same rc.84, no release/feed publication.
- Terms: approve/withdraw UI in served redesign drawer (Configuration ->
  Data terms), real state pill, one-screen re-confirmation for Cerebras/
  OpenRouter/Cloudflare/Google/Mistral/NVIDIA (2026-12-23 provenance, Groq
  excluded, never silent), single-point gate in candidateStages all
  modalities/router modes, seeding one-time migration, consent hardening
  (API validation, reset clears approvals, base_url change suspends).
- Cloudflare: verify-by-token-type diagnostic only, discovery pagination +
  task filter (found vs chat counts), errors[] mapping, permission wording
  (account-resource first, Read OR Write), connect gate = models/search +
  1-token chat ping. Live token proof still outstanding.
- Brain: OFF stops learning/supervision/score (deterministic routing
  continues), voice logged/recommended never claimed executed, failure
  learning, reliability-labelled score (quality not measured), real
  sensors, modes advisory, guardrails wired assertion filter, judge/
  prediction retired, Brain card in redesign.
- Evidence: 39/39 tests/*.test.mjs suites, run.mjs 52/52, wave8 37/37,
  rc84 terms 21, brain 9+, cloudflare 6, installer-lock 16. makensis
  dummy-payload compile OK (195,970-byte test Setup, not shippable).
  Served-UI screenshot blocked (headless Chrome policy); served page +
  payload asserted in tests.
- NOT release-ready: real Windows update over running tray Hub, locked-file
  Retry, Cancel/rollback, six-provider live retest, Cloudflare live proof,
  owner acceptance — all outstanding.

### rc.84 installer audit fixes — crash recovery (2026-12-25)

- HIGH fixed: interrupted directory swap (power loss/kill between
  install->backup and staging->install renames) is now recovered in
  `.onInit` (`RecoverInterruptedSwap`) before install-location adoption:
  missing/incomplete install folder + valid `.nika-backup-*` sibling
  (install marker + exe; `.nika-backup` note not required) is restored by
  rename, incomplete folder renamed aside first and removed only after
  restore succeeds. Every failure aborts with the only recoverable backup
  preserved and its path named; other backups untouched. Validated stale
  staging cleanup: marker content must match and no install marker present.
- Full registration capture/restore on finalisation rollback (all uninstall
  values + installer language), not just version/location/string.
- Installer language file/registry written AND read back as critical
  finalisation; shortcuts explicitly non-critical, verified and warned in
  details log, never rollback a working install.
- PID-reuse race: close-running-hub.ps1 re-verifies each PID's executable
  path under the install dir immediately before WM_CLOSE/force.
- Uninstaller marker check precedes closing any process (un.onInit + section).
- Evidence: rc84-installer-lock 24 PASS (incl. crash-between-renames,
  incomplete-folder, locked/restore-failure backup-preserved, invalid-backup,
  validated-staging simulations); full gate 39/39 tests/*.test.mjs suites
  (rc72 static slice fixed for capture lines), run.mjs 52/52, wave8 37/37;
  makensis dummy-payload compile OK (114,031-byte test Setup, not shippable).
- Limitations: simulations mirror NSIS logic; NSIS/PowerShell not executed
  on Windows. Recovery scenarios verified in simulation only. Real Windows
  acceptance OUTSTANDING: update over running tray Hub, locked-file Retry,
  Cancel, interrupted replacement, rollback. rc.84 unpublished; merged/green
  is not release approval.

### rc.84 acceptance installer built — evidence levels (2026-12-25)

- Automated tests: 39/39 suites, run.mjs 52/52, wave8 37/37 (prior entry).
- Simulations: installer-lock 24 PASS incl. interrupted-swap recovery.
- Real-payload build (NEW, compilation evidence only): local Linux
  cross-build per docs/WINDOWS-INSTALLER.md from a982a30 (build-only CI
  workflow triggers only on rc77-installer-branding-2 push / default-branch
  dispatch, so no CI artifact from rc84-recovery; no release/feed touched).
  NIKA-AI-HUB-Setup-1.0.0-rc.84.exe, 120,105,731 bytes, SHA-256
  368e26fe530c7a008553d5c947c763eb2134a264fdb7b6317e88f581be46d44f,
  PE/version strings 1.0.0-rc.84, payload non-zero (exe packed 79,308,116;
  app.asar packed 1,075,915, dist 4,554,110). Unsigned.
  Acceptance copy: Drive portal file 1rAcdn1uH8fFvaXTfaEb4-zXf3ZgeqkZz.
- Actual Windows acceptance: OUTSTANDING (tray update, locked Retry/Cancel,
  interrupted swap + Setup relaunch, finalisation rollback, data intact).
- Live provider verification: OUTSTANDING (six providers separate from
  Cloudflare; discovery/connection is not chat-path proof).
- rc.84 unpublished; no merge/publication/feed change until owner acceptance.

### rc.84 acceptance installer REBUILT from 8357d8c (2026-12-25)

- Owner tray-update attempt with a982a30 build failed at swap rename:
  "Setup could not move the new version into place and roll back. Your
  previous version and data are untouched; please run setup again."
  Rollback preserved previous version/data (verified by owner report).
- Fix 8357d8c: installer leaves staging cwd before swap rename.
  rc84-installer-lock 25 PASS incl. cwd-leaves-staging assertion.
- Rebuilt real-payload acceptance installer from 8357d8c, local Linux
  cross-build (electron-builder --win dir + makensis 3.09), no
  merge/publication/feed change. NIKA-AI-HUB-Setup-1.0.0-rc.84.exe,
  120,106,262 bytes, SHA-256
  9caeeb6d70b37785fff472c2a99f30b69cd367dac85048344c9425f166c2b21b,
  PE/version strings 1.0.0-rc.84, payload non-zero (exe packed
  79,308,084; app.asar packed 1,076,344, dist 4,555,579; 87 files).
  Unsigned. Drive acceptance copy updated in place, anyone-with-link
  reader: file 1rAcdn1uH8fFvaXTfaEb4-zXf3ZgeqkZz, Drive size verified
  120,106,262.
- Actual Windows acceptance: STILL OUTSTANDING — rerun tray update with
  rebuilt installer; then locked Retry/Cancel, interrupted swap,
  rollback, data intact, six providers separate from Cloudflare.
- rc.84 unpublished until owner acceptance.

### rc.84 Claude Desktop pii.email false positive (2026-12-25)

- Owner: terms re-confirmation approved, 1-token claude-hub-auto inference
  succeeded (1350 ms), but real Claude Desktop request refused:
  confidential/restricted local-only, raised by pii.email in user message 2.
- Cause: Claude injects client context (account/git email) into user
  messages wrapped in <system-reminder> blocks; classifier scanned that
  boilerplate as user-authored content, raising internal -> confidential,
  local-only by default (Settings -> Privacy -> Confidential traffic,
  default "Local only"; "Approved providers" is the owner opt-in).
- Fix: <system-reminder> blocks in user/assistant messages scan as
  boilerplate (secrets only, still restricted); genuine user-typed email
  outside a reminder still raises to confidential; tool outputs unchanged.
- Evidence: classifier 54 PASS incl. reminder-email internal, genuine
  email confidential, reminder secret restricted; 39/39 suites,
  run.mjs 52/52, wave8 37/37.
- Windows acceptance: owner retest Claude Desktop with rebuilt exe
  OUTSTANDING. rc.84 unpublished; no merge/feed change. Cloudflare paused.
- Owner E2E SUCCESS (2026-12-25, installed rc.84 before this classifier
  fix): Claude Desktop works after owner set Settings -> Privacy ->
  Confidential traffic = "Approved providers" (approved_cloud; default
  remains "Local only"). This proves terms approvals + approved-cloud
  confidential routing + Claude gateway path end to end. It does NOT by
  itself prove the system-reminder classifier fix or release readiness;
  with the fix, ordinary Claude metadata should route as internal even
  under Local only, while genuine confidential email content remains
  confidential (local-only unless owner keeps Approved providers).
  Remaining Windows acceptance: rebuilt-exe tray install, Claude retest
  under Local only, locked Retry/Cancel, interrupted swap, rollback,
  six-provider chat retest. No merge/publication/feed change.

### Future repository structure — owner decision (2026-12-25, FUTURE PLAN, NO ACTION NOW)

Owner-established agreed future direction:

- **`nika-hub`** — Production application.
- **`nika-hub-base44-`** — Development and project repository (canonical workspace).
  (Current canonical development repository is `ckgefane-blip/nika-hub-base44`;
  the trailing-hyphen name above is recorded exactly as the owner wrote it.)

Intention: separate the actual NIKA Hub desktop application — the complete
source and essential build files required to build, test, package and release
the Windows EXE — from the wider development workspace.

- Keep `nika-hub-base44-` as the canonical development repository, retaining
  all existing Base44 material, research, documentation, specifications,
  handovers and development history.
- The future `nika-hub` production repository should contain only the clean,
  production-ready application and everything necessary to build, test,
  package and release it.
- This must be a deliberate production-source separation, not simply copying
  the installer or deleting files indiscriminately. Preserve reproducible
  builds, versioning and release traceability between both repositories.

**This is a future plan, not an instruction to act now.** Do not create,
migrate, rename, delete or restructure either repository. Keep the existing
development and release workflow unchanged while we stabilise and complete
the current milestone. Once that milestone is complete and accepted, the
separation can be undertaken deliberately.

### rc.94 gentle section branding (2026-12-25)

- Owner confirmed the rc.93 in-App (bell) update worked on his PC.
- Page sections branded gently/mildly across the board (hub.css): soft teal
  wash fading across panel headers, small teal brand bar beside panel/section
  titles, quiet accent line atop panels/KPI strips, short teal rule under
  page titles. Theme tokens only — light and dark both in brand, no layout
  or behaviour change.

### rc.95 manual model regulation + live Auto name (2026-12-25)

- Model lists Include/Exclude were dead (no handlers, state never seeded).
  Now wired id-keyed, seeded from saved overrides, Default button added,
  Apply saves via /api/models/override.
- Include = allowlist governing client discovery list + Auto routing;
  Exclude always hides; Default normal eligibility if no Include list.
- Auto display preserves name, appends active model:
  `NIKA Hub Auto · <active model>` in /v1/models display_name, routing
  queue (auto_display_name/active_model), attribution, Overview map and
  Live queue panel, realtime poll 15s. Protocol model field unchanged.

### rc.96 update notice + approval panel + responsiveness (2026-12-25)
- Update-available notice auto-vanishes once that version installed.
- Providers top panel: Approve providers for internal material, per-provider.
- Health batches yield, Models capped 100+Show more, polls guarded,
  resize save debounced, fetch timeouts, renderer watchdog.

### rc.97 gateway utility process (2026-12-25)
- Owner approved after rc.96 still showed Windows "(Not Responding)".
- Root cause: gateway server + synchronous SQLite ran in Electron main.
- Gateway now runs in Electron utilityProcess (src/server-process.js,
  child-process fallback); main only window/tray/menu + HTTP.
- Watchdog: main heartbeat /healthz 5s, 3 fails -> Wait/Restart gateway
  dialog from unblocked main; restart kills + reforks gateway process.
- Overview paint coalesced via requestAnimationFrame (one render/frame).
- Test rc97-utility: child boot, healthz, kill PASS.

### rc.98 notification signals auto-used (2026-12-25)
- Owner: notifications give real dynamic data; unsure App auto-uses it
  to enhance performance (algorithm/intelligence function).
- Audit: signals were used at source (health->rank, vanished->demote,
  expiry->draw-first, cooldown/circuit->routing) but notification rows
  were display-only with no acted/logged truth.
- Now hub_notifications.action_state/detail/acted_at: acted (live-green,
  vanished benched, expiry, rate-limit/circuit surfaced), waiting
  (free-model Add, update install — consent unchanged), logged (Brain
  advisory, catalog/page change, update-check failure).
- Panel chips + detail; Brain sensors carry counts; backfill old rows.
- Test rc98-notification-signals 20 PASS.

## Stage 1 safety/truth (2026-12-26, local branch stage1-safety-truth, NOT pushed/packaged)
- Base 91fee6a rc.98. Billing: per-provider ON/OFF switch, default OFF, owner
  alone decides, never auto; OFF blocks Paid/Limited/Unknown traffic. Separate
  confirmed-no-billing attestation enables Unknown manual use after warning;
  both reset on key rotation.
- Free needs evidence (zero price/:free/dated official rule in src/stage1.js);
  no provider-preset inheritance, no add-path Free default. Mistral Unknown
  (not Paid), Cerebras Limited (trial), Cloudflare recurring allowance Free,
  NVIDIA Unknown (prototype-only licence). Unknown never enters Auto.
- Include/Exclude Auto-only; client /v1/models lists all connected chat models
  labelled category/type/state/cooldown/blocked (Claude picker cannot show
  search/badges/grouping — display_name/description carry the truth).
- Included red-health bypass removed; dead/exhausted/suspect clear on
  recheck/key-change/manual refresh; empty 200 = failure; cooldown key
  provider:model; paid spend calendar-month.
- Reclassification: GET /api/stage1/reclassify-preview, POST .../reclassify-apply
  backs up DB file first (nika.db.pre-stage1-<ts>.bak); restore = stop Hub,
  replace nika.db with backup, restart. Not applied to owner data.
- Tests: stage1-safety-truth 19 PASS; stale rc87/88 version assertions updated
  to rc98 (classifier,rc55,rc57-59,rc61-66,rc63,rc70,rc76,rc88-kpi PASS; rc62
  1 FAIL remains). Baseline 91fee6a: 107 files 44 PASS/61 FAIL/2 TIMEOUT.
- Release test gate: docs/STAGE1-PROPOSED-RELEASE-TEST-GATE.diff only.
- Stage 2 (verified shortlist) NOT started; needs separate approval.

## rc.100 — On green / Off red standard rule (owner, 2026-12-26)
- Every switch/toggle/checkbox and On/Off label: On = green, Off = red, across redesign + legacy surfaces. Billing is now a real switch with coloured ON/OFF.

## rc.109 (2026-12-26)
Auto cross-provider failover, reserve tier, wait-reset <=10s, last-attempts diagnostics. Tests rc109 5 PASS, rc108 6, stage1 19, classifier 54.
