# HANDOVER — NIKA Hub

**Read this file before doing any work, and update it before ending every completed
work session.** It is the single handover record for this project: one canonical
root-level file, never a copy in another directory.

---

## 1. Canonical source

| | |
| --- | --- |
| Repository | `ckgefane-blip/nika-hub-base44` (GitHub is the only source of truth) |
| Development branch | `rc77-installer-branding-2` |
| Branch head this handover was written against | `c16903af107185490645bab3b22254fd3b176809` — *Update release documentation for v1.0.0-rc.79* |
| Application version | `1.0.0-rc.79` (`package.json`, `electron/installer.nsi`) |
| Published release | `v1.0.0-rc.79` (2026-12-24 21:58Z), preceded by `v1.0.0-rc.78` and `v1.0.0-rc.77` |
| Next release | **rc.80** — rc.79 is already published and can never be re-issued |

This handover ships in the same commit as the work it describes, so the resume point
is **the head of `rc77-installer-branding-2`**, and its parent is `c16903af`.

**Never treat a Base44 sandbox, a cached snapshot or a local workspace as
authoritative.** Fetch, compare, then work.

### Known repository anomaly

The tags `v1.0.0-rc.77`, `v1.0.0-rc.78` and `v1.0.0-rc.79` all point at main
`09fb648`, not at the commits that were actually released. The GitHub **releases**
carry the real artifacts and manifest; the tags do not identify the released code.

---

## 2. Current project state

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

- The Add provider → choose models step was rebuilt this session (see §5) but has not
  been driven end to end against a real provider key.
- Sidebar width is remembered by the Hub, but the width chosen in the desktop build
  has not been checked on real Windows.

### Known regressions and defects

- **Add provider showed an empty catalogue and a misleading duplicate notice.** The
  "choose models" step was built from the Hub's already-approved models instead of
  the provider's own answer, so a fresh provider listed nothing and the console said
  every model was already in the list. Corrected this session (§5); the server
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

## 3. Development history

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

## 4. Outstanding work

1. **Add provider / Add model** — verify the rebuilt flow against a real provider key
   (a fresh provider must list its own catalogue, and only then offer to add models).
2. **Sidebar** — the status block is gone and the width is adjustable and remembered;
   confirm the feel on real Windows in both themes.
3. **Installer and updater** — the artifact is unsigned; Windows-only screens still
   need a real Windows machine. Verify size and SHA-256 against the manifest before
   claiming delivery.
4. **rc.80** — only after 1–3 are verified.
5. Deferred: `CSP unsafe-inline` remediation.

---

## 5. Verification (this session)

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
| Installer / updater delivery | **not re-verified** this session; unchanged |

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

---

## 6. Exact next steps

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
