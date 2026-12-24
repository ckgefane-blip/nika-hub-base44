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
| Branch head this handover was written against | `e98e72e005fcdefdf5cdd20ef71b19829d706334` — *Refactor provider model selection and sidebar layout* |
| Application version | `1.0.0-rc.79` (`package.json`, `electron/installer.nsi`) |
| Published release | `v1.0.0-rc.79` (2026-12-24 21:58Z), preceded by `v1.0.0-rc.78` and `v1.0.0-rc.77` |
| Next release | **rc.80** — rc.79 is already published and can never be re-issued |

This handover ships in the same commit as the work it describes, so the resume point
is **the head of `rc77-installer-branding-2`**, and its parent is `e98e72e`.

**Never treat a Base44 sandbox, a cached snapshot or a local workspace as
authoritative.** Fetch, compare, then work.

### Known repository anomaly

The tags `v1.0.0-rc.77`, `v1.0.0-rc.78` and `v1.0.0-rc.79` all point at main
`09fb648`, not at the commits that were actually released. The GitHub **releases**
carry the real artifacts and manifest; the tags do not identify the released code.

---

## 2. Build artifacts and distribution record

**No distributable artifact lives in this repository.** Every build artifact is a
GitHub Release asset on `ckgefane-blip/nika-hub-base44`, and the URLs below are the
only download locations that exist. Nothing in `release/`, `dist/` or any checked-in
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

### Incomplete

- The Add provider → choose models step was rebuilt this session (see §6) but has not
  been driven end to end against a real provider key.
- Sidebar width is remembered by the Hub, but the width chosen in the desktop build
  has not been checked on real Windows.

### Known regressions and defects

- **Add provider showed an empty catalogue and a misleading duplicate notice.** The
  "choose models" step was built from the Hub's already-approved models instead of
  the provider's own answer, so a fresh provider listed nothing and the console said
  every model was already in the list. Corrected this session (§6); the server
  contract is now covered by a test.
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

1. **Add provider / Add model** — verify the rebuilt flow against a real provider key
   (a fresh provider must list its own catalogue, and only then offer to add models).
2. **Sidebar** — the status block is gone and the width is adjustable and remembered;
   confirm the feel on real Windows in both themes.
3. **Installer and updater** — rc.79's published size and SHA-256 are now verified
   against the manifest and the file itself (§2). The artifact is still unsigned and
   the installed behaviour on real Windows is still unverified; that needs a Windows
   machine.
4. **rc.80** — only after 1–3 are verified.
5. Deferred: `CSP unsafe-inline` remediation.

---

## 6. Verification (this session)

Environment: the app runs from this checkout in a container (`node:24`, `node:sqlite`)
with the source bind-mounted; `docker compose … up` then `http://localhost:3000/`.

| Check | Result |
| --- | --- |
| `node tests/run.mjs` | **52 passed, 0 failed** (baseline before the changes: also 52/0) |
| `node tests/provider-connection-lifecycle.test.mjs` | **20 passed, 0 failed**, including the new catalogue test |
| Console renders, no console errors | passed |
| Sidebar footer status block removed | passed — no `.gw-card`, no injected "Getting started" row; the footer holds only the Settings gear |
| Sidebar drag | passed — dragged 280 → 360 px; `/api/settings` stored `sidebar_width: 360` |
| Width remembered across a restart | passed — a fresh load restored 360 px from the Hub's settings |
| Collapse / expand retained | passed — 64 px collapsed, back to the chosen 360 px expanded |
| Light theme | passed — theme switched through the app's own control, sidebar reads correctly |
| Tablet / mobile | passed — the resizer is hidden below 920 px and the sidebar becomes the drawer, as in the approved prototype |
| Add provider catalogue (server contract) | passed — `/api/connect/:presetId` returns the upstream model ids, each pending entry carrying its proposal id |
| Add provider catalogue (browser, end to end) | **not verified** — needs a real provider key |
| rc.79 installer re-downloaded and hashed | passed — 120,098,436 bytes, SHA-256 `8f04de2d…87e6`, equal to the manifest and to GitHub's asset digest |
| rc.79 update feed | passed — `releases/latest/download/update-manifest.json` is byte-identical to the tag asset and names `1.0.0-rc.79` with the published EXE's size and hash |
| rc.79 release assets | passed — exactly two assets (`.exe`, `update-manifest.json`); no ZIP |
| PE version strings inside the installer | **not verified** — no Windows or PE tooling in this environment |
| Installed behaviour on Windows | **not verified** — needs a real Windows machine |

**How the console was checked.** The Base44 preview has no saved owner session, so
the served console document was loaded in a same-origin frame after signing in with a
temporary local owner. That owner account and its sessions were deleted afterwards,
and the test `sidebar_width` value was cleared, so the workspace is back to first run.
Audit-log rows written by those requests were left in place rather than edited.

### Changes made this session

| File | Change |
| --- | --- |
| `public/redesign/app/50-shell.js` | Removed the sidebar status block (status, version, gateway URL) and its duplicate data; added the resize handle; "Getting started" moved to the account menu |
| `public/redesign/app/00-core.js` | Sidebar width in state, clamped 200–420 px (default 280), persisted locally and applied as `--sb` |
| `public/redesign/app/60-events.js` | Drag, arrow-key and double-click resize handlers saving to `/api/settings`; connect step now verifies with the Hub and reads its catalogue; models added by proposal id |
| `public/redesign/app/40-overlays.js` | "Choose models" lists the provider's own catalogue; truthful empty and all-installed notices |
| `public/redesign/onboarding.js` | No longer injects a row into the sidebar |
| `src/server.js` | `sidebar_width` accepted by `/api/settings` with validation (180–480 px) |
| `src/base44.js`, `src/redesign-data.js` | Sidebar width exposed to the console payload |
| `tests/provider-connection-lifecycle.test.mjs` | New test: Connect answers with the provider's own catalogue |
| `HANDOVER.md` | This file |

The artifact record in §2 was measured against the published release and added on
2026-12-25. No product code changed for it: `package.json` and `electron/installer.nsi`
still declare `1.0.0-rc.79` / `1.0.0.79`, which is what the published installer was
built from.

---

## 7. Exact next steps

1. Fetch the remote, confirm the head of `rc77-installer-branding-2`, and read this
   file before changing anything.
2. Run `node tests/run.mjs` and `node tests/provider-connection-lifecycle.test.mjs`
   inside the app container to confirm the baseline (52/0 and 20/0).
3. Inspect `public/redesign/app/40-overlays.js` (`connectModalHtml` step 3) and
   `60-events.js` (`connect-check`, `connect-finish`) before touching the provider
   flow. Do **not** reintroduce a catalogue built from `state.models` or
   `D.catalogModels` — that is the regression.
4. Inspect `src/lifecycle.js` before touching connection state. Do not let a test, a
   health probe or a listing write `verified_at` or `provider_verifications`.
5. Inspect `50-shell.js` / `00-core.js` / `60-events.js` before touching the sidebar.
   The approved geometry lives in `public/base44/REFERENCE-nika-ai-hub.html`.
6. Do not re-implement: pagination, the CSP policy, the installer pipeline, the local
   auth schema, or the lifecycle law. Extend them.
7. Do not publish rc.80 until the provider flow and the sidebar are verified on a real
   machine.
