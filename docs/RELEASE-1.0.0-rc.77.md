# NIKA Hub 1.0.0-rc.77 — release notes

Date: 2026-12-24 · branch `rc77-installer-branding`

## What this release fixes

1. **Keyless providers can no longer connect themselves.** rc.76 still treated
   "needs no credential" as proof of connection: `stateOf()` counted any enabled
   keyless provider as verified, and `routingEligible()` let it carry traffic.
   A local runtime or an auth-free catalogue preset therefore read as Connected
   (and could route) the moment its row existed. Keyless is now only a reason
   not to need a key — the owner's explicit Connect must record its proof, in a
   new `provider_verifications` row, before the provider is Connected or
   routable. `POST /api/providers/:id/connect` and the preset connect flow
   (`POST /api/connect/:presetId`) write that proof only after their real
   verification request succeeds; `markVerified()` still refuses a null key id,
   so a keyless Connect can no longer pretend to have verified a key.
2. **Disconnect withdraws the keyless proof too**, so a disconnected local or
   auth-free provider loses routing and failover eligibility immediately, and a
   failed Connect clears any previous proof.
3. **Startup, health probes, discovery, imports and dashboard refreshes remain
   unable to connect anything** (rc.77 keeps rc.77-prior behaviour and adds the
   keyless regression coverage that was missing).
4. **Version** `1.0.0-rc.77`, so an installed rc.76 instance sees this release
   in the bell's update check.

## Windows installer

| | |
|---|---|
| File | `NIKA-AI-HUB-Setup-1.0.0-rc.77.exe` |
| Size | 120,106,146 bytes |
| SHA-256 | `be74c422c3ad884bd01bb8ea6c94beb055add7b9ac049938f57427a248dc67f8` |
| PE FileVersion / ProductVersion | `1.0.0.77` |
| OriginalFilename | `NIKA-AI-HUB-Setup-1.0.0-rc.77.exe` |
| Packaged app version | `1.0.0-rc.77` |
| Build | `electron-builder --win dir` payload (370,584 KB) + `makensis` 3.08 |
| Signing | **unsigned** — no Authenticode certificate exists in this environment, so SmartScreen will warn |

The installer embeds the complete Electron 45.8.2 runtime (Node 24.24.0 inside,
which is what `node:sqlite` needs) and the packaged `resources/app.asar`
(1,039,254 bytes). Nothing is downloaded at install time: the NSIS script embeds
the payload with `File /r` and compiles no download plugin.

## Owner data

`%APPDATA%\NIKA AI HUB\data` (database, vault key, tokens, settings) is separate
from the replaceable program files in `%LOCALAPPDATA%\Programs\NIKA AI HUB`, so
installing a newer Setup over an older one keeps every credential, key and
setting, and uninstalling leaves that data folder in place.

## Update feed

`release/update-manifest.json` is produced by
`node scripts/release-manifest.mjs --exe <installer> --url <public https URL>`
and is the only input the in-app update check needs. The Hub verifies the
downloaded file's SHA-256 and size against it, and installs only on the owner's
explicit action (bell → Update now), never silently.
