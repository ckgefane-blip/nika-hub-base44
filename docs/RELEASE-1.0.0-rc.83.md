# NIKA Hub 1.0.0-rc.83 — release notes

- Installer: `NIKA-AI-HUB-Setup-1.0.0-rc.83.exe`
- Version: `1.0.0-rc.83`

## Cloudflare Workers AI connection correction

- Verify the Cloudflare API token independently through Cloudflare's official token verification endpoint before checking the account-scoped Workers AI model catalogue.
- Distinguish an invalid/expired token from a valid token denied access because of account scope or Workers AI permissions.
- Surface Cloudflare's actual API error code/message and actionable guidance in the connection dialog.
- Preserve any existing working provider connection and credential when a replacement key fails its test.
- Keep the Account ID separate from the API token; retain the existing manual Add Model Account ID support.

## Validation

- Full application regression suites and expanded Wave 8 Cloudflare tests passed in build workflow run 51724625370.
- The real owner Cloudflare token, account scope, model inference, and Windows installation still require owner-side acceptance testing. Automated mock tests do not claim a live provider connection.
