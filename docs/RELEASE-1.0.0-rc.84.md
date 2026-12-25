# NIKA Hub 1.0.0-rc.84 — release notes (draft, not published)

- Installer: `NIKA-AI-HUB-Setup-1.0.0-rc.84.exe`
- Version: `1.0.0-rc.84`

## Installer update reliability (exe-lock fix)

- Verified install-directory-only shutdown before replacement; Retry/Cancel instead of Ignore; abort before overwrite when still locked.
- Unique staging/backup folders; staged payload verified; rename swap with rollback.
- Previous installation kept until finalisation (exe/app.asar, Uninstall.exe, marker, registration) succeeds; restored on any finalisation failure.
- Owner data, credentials, provider approvals, settings and database preserved.

## Validation

- Full regression gate passed locally; installer compiles. Real Windows update / locked-file Retry / Cancel-rollback acceptance still outstanding — not release-ready until proven on Windows.