# NIKA Hub 1.0.0-rc.80 — release notes

Date: 2026-12-25 · branch `rc77-installer-branding-2`

## Why rc.80: the provider catalogue is the provider's own, and the rail is the owner's

rc.79 shipped the brand palette correction. Two behaviours behind it were still
wrong in ways the owner could see:

1. **The "choose models" step showed the Hub's own approved models instead of
   what the provider actually listed.** A freshly connected provider therefore
   appeared to offer nothing, and the console showed the misleading notice
   "every model this provider listed is already in your list". The catalogue is
   now the answer the Hub gets back from the provider for that key.
2. **A model could read as connected before it had ever answered.** The drawer
   now states verification from evidence only: a model is Verified when its
   health is green **and** the proof is a real answered inference. A stored key,
   a provider listing or a successful health probe is not a connection.
3. **The sidebar had a fixed width and a duplicated status block.** The owner
   sets the width, and the block is gone.

The updater only offers a release newer than the installed one, so this is a new
version rather than a rebuild of rc.79.

## What changed

1. **Connect, step 3 — the provider's real catalogue.** The console renders the
   models `/api/connect/<preset>` returned for the key that was just verified:
   the upstream model id, its capacity class and the prices the provider
   reported (or "price unknown"), each marked either **Awaiting approval** or
   **In list**. Pending entries are added by their proposal id through the
   existing bulk-add path; an approved entry has no proposal and cannot be
   selected again. The header states how many models the provider listed and how
   many are not in the list yet. An empty catalogue and an all-present catalogue
   now produce two different, accurate notices instead of one wrong one.
2. **Model verification in the drawer.** A new Verification row reads
   **Verified** (green health with proof `inference`, "A real request was
   answered by this model"), **Connection pending** (listed but never answered),
   or **Failing** (the last request failed). The proof travels from the server's
   model health record (`healthProof`) into the console payload, so the console
   cannot award Verified on its own.
3. **Sidebar width is the owner's.** A drag handle sizes the rail between 200
   and 420 px, clamped, and the choice is saved through `/api/settings`
   (`sidebar_width`, validated server-side as a whole number 180–480 and refused
   with `invalid_sidebar_width` otherwise, saving nothing). The width is
   restored on load, survives collapse and expand (collapsed keeps its own
   64 px rail), adjusts in 16 px steps with the arrow keys, and resets to 280 px
   on double-click or Home. Below 920 px the handle is hidden and the existing
   drawer behaviour applies unchanged.
4. **The duplicated bottom status block is gone.** The sidebar footer holds only
   the settings gear; the gateway address and connection state it duplicated are
   still on the Overview page.
5. **"Getting started" moved to the account menu.** It is a normal menu item
   (`open-tour`) instead of an entry injected into the sidebar and re-attached by
   a MutationObserver on every repaint.
6. **Unchanged:** the owner account, sessions, lockout, vault, routing law,
   lifecycle law, pagination, installer pipeline and update architecture are
   exactly those of rc.79. No database schema, migration or first-run behaviour
   changed, and nothing here deletes, regenerates or rewrites owner data.

## Verification (measured on this tree)

Everything below was run in the sandbox container against this commit. It is
not a Windows test and it used no vendor credential — see the limits at the end.

- `node tests/run.mjs` — **52 passed, 0 failed**.
- `node tests/provider-connection-lifecycle.test.mjs` — **20 PASS, 0 FAIL**,
  including the new case *connect returns the provider's real catalogue, not the
  approved list*: a real local HTTP upstream answers, `/api/connect` returns the
  ids it listed, every pending entry carries the proposal id the console adds it
  by, every entry states pending or approved, and a verified key reads Connected.
- Every `tests/*.test.mjs` suite — **34 files, all exit 0**. Counted assertions
  per suite include classifier 53, rc49 31, rc57 22, router2 17, rc76 16, rc60 16,
  rc58 16, provider-lifecycle 15, rc59 15, rc63-antigravity 15, rc77 13,
  rc75-pagination 12, rc55 12, rc63 11, rc71 10, rc73 10, rc79-brand 10,
  rc73-cross-client 9, rc52 8, rc64 8, rc61 7, rc62 7, rc67 7, rc70 7, rc54 6,
  rc65 6, rc66 5, rc68 5, rc72-upgrade 5, rc74 5, rc79 5, rc69 3, plus
  `brain.test.mjs`, which reports no count.
- The running Hub — `http://localhost:3000/` answered **200** with the console
  page, and `/healthz` reported `version 1.0.0-rc.80`.
- The installer — built with the documented Linux cross-build (electron-builder
  `--win dir` + `makensis` 3.08, no Wine). Its PE metadata reads FileVersion and
  ProductVersion `1.0.0-rc.80`, ProductName "NIKA Hub", CompanyName "OTSI Ltd",
  OriginalFilename `NIKA-AI-HUB-Setup-1.0.0-rc.80.exe`. It carries the Nullsoft
  installer signature, and its `resources/app.asar` carries `1.0.0-rc.80`.
  **Unsigned** — no Authenticode certificate exists in this environment, so
  SmartScreen will warn. Sizes and hashes are recorded in `HANDOVER.md` §2 only.
- The portable ZIP — built from this tree and verified by extracting it and
  running it: `/healthz` answered `version 1.0.0-rc.80` and the console page
  served. It needs Node.js 24 or newer, as documented for the portable route.

## Not verified in this release — stated plainly

- **No real vendor credential was used.** The provider flow was exercised
  against a real local HTTP upstream implementing the provider's endpoints, so
  the Hub's own fetch, auth, parse, proposal and health paths ran unmodified, but
  no vendor account was contacted.
- **Nothing was run on Windows.** Install, launch, upgrade over rc.79, repair,
  owner-data preservation and the sidebar after a restart are untested on a real
  machine, and the in-app update has not been installed from on Windows.
- **The upstream 5xx branch of Connect was read, not run.** Its code path is
  inspected (`stage: r.status===401||403?'auth':'upstream'`, handled by the
  `ok:false` path); no 5xx response was driven through it.
