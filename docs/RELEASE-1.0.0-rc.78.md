# NIKA Hub 1.0.0-rc.78 — release notes

Date: 2026-12-24 · branch `rc77-installer-branding-2`

## Why rc.78 and not another rc.77 build

`1.0.0-rc.77` is already published: release `v1.0.0-rc.77` serves the installer
built from `09ab465a17`, and the published `update-manifest.json` advertises
version `1.0.0-rc.77` with that file's measured size and SHA-256. The branding,
local sign-in and onboarding work below was written after that build.

The updater only offers a release when the feed's version is **newer** than the
installed one (`semverCmp(latest, current) > 0` in `src/wave4.js`). A rebuilt
`1.0.0-rc.77` would therefore read `up_to_date` on every machine already running
rc.77 and could never be delivered, and re-uploading the same tag would also
contradict the hash recorded in the published manifest. rc.78 is the next
version that reaches those installations.

## What this release adds

1. **Branded installer and uninstaller.** Both wizards carry the NIKA Hub
   identity — chocolate brown `#3D2B1F`, lime green `#C0D930`, white wordmark —
   generated from the shipped wordmark by `node scripts/installer-branding.mjs`,
   so the installer, the uninstaller and the console show one mark. The
   uninstaller now walks welcome → confirm → progress → completion instead of
   the stock NSIS pages, and every page says the owner's data is kept.
2. **Branded startup splash.** The console's first paint is the lockup on
   `#3D2B1F` with a lime rule and "Starting local gateway", handing over to the
   form after 1.15 s (150 ms with *reduce motion*). It is served for every
   signed-out visit, not just the first install.
3. **Local owner account.** No cloud account, no identity provider, no network
   call: the owner name and a password of at least 8 characters are stored in
   `nika.db` as a 16-byte salt plus `scrypt` (N=16384, r=8, p=1, 64-byte key),
   with the parameters recorded so a future upgrade can verify old rows and
   re-hash on the next sign-in. `src/localauth.js` requires only `node:crypto`.
4. **Sessions and lockout.** A 32-byte random token in an `HttpOnly`,
   `SameSite=Strict` cookie; the database stores only its SHA-256, so a copy of
   `nika.db` cannot be replayed as a login. Sessions last 12 hours. Five wrong
   passwords lock the account for 60 s, each further wrong attempt while locked
   doubles the wait up to 15 minutes, and a successful sign-in clears the
   counter. The form counts down and disables the button.
5. **First-run onboarding.** A six-step tour opens once, after the owner's first
   sign-in, and can be skipped. Skipping marks it complete, so it does not
   reappear on the next launch; **Getting started** in the sidebar reopens it at
   any time. The state is one owner setting (`onboarding_completed`).
6. **The console document is no longer served to a signed-out request.** A
   request with no local session receives the splash and the form, and no
   console cookie. The desktop shell's console token still works for `/api/`, so
   the Electron window and the owner's own scripts are unaffected.

## Windows installer

| | |
|---|---|
| File | `NIKA-AI-HUB-Setup-1.0.0-rc.78.exe` |
| Size and SHA-256 | published in this release's `update-manifest.json`, measured from the published file itself (never typed) |
| PE FileVersion / ProductVersion | `1.0.0.78` |
| OriginalFilename | `NIKA-AI-HUB-Setup-1.0.0-rc.78.exe` |
| Packaged app version | `1.0.0-rc.78` |
| Build | `electron-builder --win dir` payload + `makensis` on `electron/installer.nsi`, by the `release-windows-installer` workflow |
| Signing | **unsigned** — no Authenticode certificate exists, so SmartScreen will warn |

The installer embeds the complete Electron 45.8.2 runtime (Node 24.24.0 inside,
which is what `node:sqlite` needs) and the packaged `resources/app.asar`.
Nothing is downloaded at install time: the NSIS script embeds the payload with
`File /r` and compiles no download plugin.

### Branding bitmaps

| Bitmap | Size | Used by |
|---|---|---|
| `electron/welcome.bmp` | 164×314, 24-bit | installer welcome and completion pages |
| `electron/unwelcome.bmp` | 164×314, 24-bit | uninstaller welcome and completion pages |
| `electron/header.bmp` | 150×57, 24-bit | installer directory / installing page strip |
| `electron/unheader.bmp` | 150×57, 24-bit | uninstaller confirm / progress page strip |
| `electron/installer-icon.ico` | 16–256 px | Setup and Uninstall program icon |

The installing page uses a classic (non-themed) progress bar so the lime fill is
honoured where Windows allows it; on Windows 10/11 with themes on, the bar still
draws with the system accent colour — Windows behaviour this script cannot
override.

## Owner data

`%APPDATA%\NIKA AI HUB\data` (database, vault key, tokens, settings, and now the
local owner account) is separate from the replaceable program files in
`%LOCALAPPDATA%\Programs\NIKA AI HUB`, so installing rc.78 over rc.76 or rc.77
keeps every credential, key and setting, and uninstalling leaves that data
folder in place. The rc.78 schema is additive: `local_accounts` and
`local_sessions` are new tables in the same `nika.db`, and no existing table is
dropped or rewritten.

An rc.77 installation has no owner account yet, so the first launch after the
upgrade shows *Create your owner account* — providers, keys, models and settings
are already there and unchanged.

## Update feed

The feed URL does not change:

    https://github.com/ckgefane-blip/nika-hub-base44/releases/latest/download/update-manifest.json

`releases/latest` moves to the newest non-draft, non-prerelease release, so an
installation that already points at this feed (every rc.77+ install, and an
rc.76 install after its one-time configuration) sees rc.78 without any further
configuration. The manifest is generated from the compiled artifact, so its size
and SHA-256 are measured rather than typed.

## Verification

See `BUILD-PROGRESS.md` items 99–105 for the evidence recorded for this release:
pixel readback of the committed bitmaps and of the bitmaps extracted from the
compiled Setup, screenshots of every installer and uninstaller page from a real
run, a real uninstall proving the data folder survives, the first-run splash and
owner-account form, the tour appearing once and staying closed after skipping,
the lockout countdown, and the account surviving a restart.
