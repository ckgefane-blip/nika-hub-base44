# NIKA Hub 1.0.0-rc.84 — release notes

- Installer: `NIKA-AI-HUB-Setup-1.0.0-rc.84.exe`
- Version: `1.0.0-rc.84`
- Published 2026-12-25 on owner order so in-App (bell) update works: rc.83 installs are offered rc.84; future releases move the same feed.

## What changed

- Claude Desktop working end to end through Hub: provider data-terms re-confirmation/approve UI + single-point terms gate; classifier no longer raises confidential from Claude system-reminder metadata (genuine private email still protected; confidential traffic policy in Settings → Privacy).
- Free-model intelligence ranking: free tier first, then limited, then paid within ceiling; smartest eligible free model first in live routing queue and Playground recommended picks; bell notification when a new free model is available (Connect/Add, nothing auto-added).
- Playground restored in redesign (Gateway → Playground), eligible chat models only with reasons for hidden models.
- Diagnostics bundle in Settings → General (secrets scrubbed).
- Brain honesty: OFF stops learning/supervision/score; advisory mode, deterministic routing decides.
- Installer reliability: install-directory-only shutdown, Retry/Cancel never Ignore, staging/backup rename swap with rollback and interrupted-swap recovery; owner data, credentials, approvals, settings and database preserved across update.

## Validation

- Owner Windows: tray install over running Hub PASS; Claude Desktop hello PASS; Cerebras exact-model chat PASS.
- Automated: 39/39 suites, run.mjs 52/52, wave8 37/37, classifier 54, terms 22, installer-lock 25, free-rank 6, playground 10.
- Unsigned installer: SmartScreen More info → Run anyway.
