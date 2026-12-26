# NIKA Hub 1.0.0-rc.82 — release notes

Date: 2026-12-25 · source branch: `rc77-installer-branding-2`

RC.82 packages the provider reliability, Cloudflare manual model setup and in-app updater repairs for owner testing.

## What changed

1. **Provider failure classification and routing.** HTTP 401 remains an authentication failure. HTTP 403 is treated as a credential failure only when the response explicitly identifies invalid, expired, revoked or incorrect credentials, or an authentication failure. A model-specific 403 no longer automatically marks the entire provider as authentication-dead. Generic 403 responses do not consume the ordinary retry budget, allowing other eligible models/providers to be considered.
2. **Cloudflare Workers AI setup.** Provider connection and manual Add Model expose a dedicated Cloudflare Account ID field, separate from the API token. Manual model discovery passes `account_id` to the endpoint builder; a previously saved Account ID can be reused. Adding a model does not automatically connect its provider.
3. **In-app updater controls and recovery.** The redesigned console includes update-feed settings, manual check, update notifications/actions and progress reporting. Check scheduling, retries and terminal error states are wired into the active console so failed manifest/download/launch paths do not leave progress polling stuck.
4. **Regression coverage.** The build gate runs the main integration suite, Wave 8 active-console/provider/update checks and every `tests/*.test.mjs` regression suite before compiling the Windows installer.

## Windows installer

- Installer: `NIKA-AI-HUB-Setup-1.0.0-rc.82.exe`
- Version: `1.0.0-rc.82`
- Signing: **unsigned** — no Authenticode certificate is configured in CI; Windows SmartScreen may warn.

## Owner acceptance still required

Automated tests and installer compilation do not replace testing on the owner's Windows machine. Confirm install-over preserves the existing Hub database, provider credentials, vault entries and settings. Then test Cloudflare Workers AI using the owner's real Account ID/token, and test Claude Desktop → NIKA Hub → Auto against a real model/provider response. No live vendor credential test is claimed by this release.
