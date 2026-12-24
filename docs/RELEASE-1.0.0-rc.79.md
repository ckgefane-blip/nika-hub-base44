# NIKA Hub 1.0.0-rc.79 — release notes

Date: 2026-12-25 · branch `rc77-installer-branding-2`

## Why rc.79: the brand palette is corrected

rc.78 shipped the installer, sign-in screen and onboarding tour in chocolate
brown `#3D2B1F` and lime `#C0D930`. That is not the NIKA Hub identity. The
brand book (v1.0, OTSI Ltd.) defines **Hub Navy `#0B1F33`** and **Signal Teal
`#17C3AE`**, with Cloud `#F5F8FA`, White and Dark Gray `#2A3A4A`, set in Inter.
rc.79 replaces every brown/lime surface; nothing else in the product changes.

The updater only offers a release newer than the installed one, so this is a new
version rather than a rebuild of rc.78.

## What changed

1. **Installer and uninstaller.** Welcome, finish, header strip and the
   installing page use Hub Navy with the shipped reversed logo (white wordmark,
   teal bars) exactly as supplied — the generator no longer recolours it. Teal
   rules, a teal progress fill, Dark Gray text on a Cloud details area, and a
   navy and teal Setup icon.
2. **Splash and sign-in.** Navy splash with the real reversed logo and a teal
   progress rule; the account card is white with the real primary logo, navy
   text, a teal primary button with navy text (7.5:1), Inter type and 8 px
   spacing steps. The name is no longer retyped in CSS.
3. **Onboarding tour.** Navy header with the reversed logo, teal primary
   buttons and active step marker, Dark Gray body text.
4. **Unchanged:** the owner account, sessions, lockout, onboarding behaviour and
   the owner-data guarantees are exactly those of rc.78.

## Windows installer

| | |
|---|---|
| File | `NIKA-AI-HUB-Setup-1.0.0-rc.79.exe` |
| Size and SHA-256 | published in this release's `update-manifest.json`, measured from the published file itself (never typed) |
| PE FileVersion / ProductVersion | `1.0.0.79` |
| Signing | **unsigned** — no Authenticode certificate exists, so SmartScreen will warn |

The progress bar uses a classic (non-themed) bar so the teal fill is honoured
where Windows allows it; Windows 10/11 with themes on can still draw the system
accent colour, which the script cannot override.

## Owner data and update feed

Unchanged from rc.78: `%APPDATA%\NIKA AI HUB\data` is separate from the program
files, install-over keeps every credential, key, setting and the owner account,
and the feed `https://github.com/ckgefane-blip/nika-hub-base44/releases/latest/download/update-manifest.json`
moves to the newest release, so rc.76–rc.78 installs that point at it see rc.79.
