# NIKA Hub 1.0.0-rc.76 — release notes

Date: 2026-12-24 · branch `rc76-development`

## What this release fixes

1. **The console no longer needs `unsafe-inline`.** The served policy carries a
   per-response nonce on every inline script and style element, and the views'
   inline `style` attributes became `data-s` declarations applied through the
   CSSOM by an allowlisting module (`public/redesign/app/56-style-apply.js`).
   Live policy: `script-src 'self' 'nonce-…'; style-src 'self' 'nonce-…';
   img-src 'self' data:; font-src 'self' data:`, with `frame-ancestors 'none'`,
   `base-uri 'self'` and `form-action 'self'` unchanged.
2. **The deprecated monolith is no longer served.** `/legacy` answers 302 to
   `/`; the old files stay in the repository byte-identical. The original
   complaint text for this item is not recoverable from the repository's
   history, so the change is reported as "not served", not as a claim about
   the lost wording.
3. **Coding-agent lifecycle is explicit.** Detection and registration happen
   only at startup and never write configuration. Detected, registered,
   configured and verified-connected are four separate facts, and each
   detected agent carries its own adjacent Configure control in Govern.
   Nothing is configured or connected without an owner action.
4. **Provider-logo rendering regression fixed.** The first `data-s` pass split
   declarations on every `;`, which truncated the inline-image logo at
   `data:image/svg+xml` and made the browser report `net::ERR_INVALID_URL`.
   Declarations now split only at the top level, outside quotes and
   parentheses.
5. **The console's own fonts load again.** The hardened policy had no
   `font-src`, so `default-src 'self'` blocked the Inter woff2 files that
   `src/redesign.js` inlines as `data:` URIs — the console silently fell back
   to a system face. The policy now carries `font-src 'self' data:`;
   `unsafe-inline` stays disallowed.
6. **Universal pagination unchanged** (rc.75): at most 10 records per page,
   accurate "Showing 1–10 of N" counts, Previous/Next, search and filters
   reset to page 1, sorting and row actions intact.

## Windows installer

| | |
|---|---|
| File | `NIKA-AI-HUB-Setup-1.0.0-rc.76.exe` |
| Size | 120,104,585 bytes |
| SHA-256 | `f5c99de5bd203bde3101cc0d712d4b798ebc813dfb68472e4e757d5ad1e64e11` |
| PE FileVersion / ProductVersion | `1.0.0.76` |
| OriginalFilename | `NIKA-AI-HUB-Setup-1.0.0-rc.76.exe` |
| Packaged app version | `1.0.0-rc.76` |
| Build | `electron-builder --win dir` payload (370,580 KB) + `makensis` 3.08 |
| Signing | **unsigned** — no Authenticode certificate exists in this environment, so SmartScreen will warn |

The installer was built from the rc.76 tree after the logo and font fixes, and
both fixes are present inside the packaged `public/redesign/app/56-style-apply.js`
and `src/wave5.js`.

### It is a real standalone installer

- **The runtime is inside the exe.** The NSIS archive holds 86 entries /
  119,924,714 bytes: the whole Electron 45.8.2 tree (`NIKA AI HUB.exe`
  250,922,496 bytes unpacked, its DLLs, `resources.pak`, `icudtl.dat`,
  `snapshot_blob.bin`, 55 locale packs) plus `resources/app.asar` and
  `Uninstall.exe`. No Node.js, Electron or npm install is required on the
  target machine.
- **No download at install time.** The script embeds the payload with
  `File /r`; no `NSISdl`/`inetc` download plugin is present. Installed with the
  container network disabled into a clean Wine prefix: 81 files / 370,724 KB,
  zero payload files missing, install marker, Start Menu shortcut and uninstall
  entry present. Re-running it repaired that install in place.
- **The packaged app boots on the bundled runtime.** Starting the shipped
  `app.asar` with the bundled Electron 45.8.2 offline brought the local gateway
  up (`/healthz` 200, console 200, 789,956 bytes) with 0 page errors.

### Still needs the internet after installation

Provider traffic (the Hub forwards your requests to the provider you
configured), the launch-time update check (offline it logs
`Update check: check_failed` and continues), and whatever a detected coding
agent calls itself. Installation and local operation need no network.

## Owner data is preserved

Per-user install in `%LOCALAPPDATA%\Programs\NIKA AI HUB`; owner data
(database, vault keys, provider credentials, settings, client tokens) lives in
`%APPDATA%\NIKA AI HUB\data` and is untouched by install, upgrade, repair,
uninstall and reinstall. A broken previous install is repaired in place with
its uninstaller recreated.

## Verification run

- `tests/run.mjs` — 52 passed, 0 failed.
- All 29 `tests/*.test.mjs` suites plus `tests/brain.test.mjs` — 0 FAIL
  (rc76 16, rc63-antigravity 15, classifier 53, rc49 31, rc75 12, rc73 10 + 9,
  rc74 5, rc72 5, provider lifecycle 14, brain 10 via `node:test`, and the
  rest).
- Live console: HTTP 200, nonce CSP with no `unsafe-inline`, `font-src 'self'
  data:` present, Inter reported `loaded` by the browser, dark theme
  rendering, 0 console errors.

## Not verified here

- **Signed artifact**: blocked on the owner's Authenticode certificate.
- **Windows install / upgrade / repair / uninstall on Windows itself**: the
  installer's file placement and repair-in-place were exercised under Wine 8
  with the network off (complete payload, no missing files), and the
  guarantees are asserted by `tests/rc72-upgrade.test.mjs` and the NSIS
  script — but no Windows machine was available to click through the
  installer, and Wine cannot launch Electron 45, so the installed app's first
  window and the Windows wizard screens remain unverified.
- **Genuine Claude/Anthropic upstream streaming and error envelopes against
  the real API**: the protocol shape is asserted locally
  (`tests/rc63-antigravity.test.mjs`, F-06/F-07), but no real credentials were
  used, so upstream behaviour itself is unverified.
