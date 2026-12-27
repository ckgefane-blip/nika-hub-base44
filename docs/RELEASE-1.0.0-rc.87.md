# NIKA Hub 1.0.0-rc.87 — release notes

- Installer: `NIKA-Hub-Setup-1.0.0-rc.87.exe`
- Version: `1.0.0-rc.87` (includes rc.85 naming/bump and rc.86 onboarding)

## Optional biometric unlock (Windows Hello)

- Account menu → "Windows Hello unlock" registers a platform passkey;
  private key stays in Windows Hello, Hub stores only the public key.
- Sign-in page then offers "Unlock with Windows Hello"; password sign-in
  always remains as fallback. Disable any time from the same menu item.
- Local only: WebAuthn RP ID `localhost`, no cloud, no network. Desktop
  shell loads the console from localhost; gateway clients still use
  127.0.0.1. Internal app ID, data, keys, approvals and API unchanged.

## Also in this build

- rc.85: installer filename/title/shortcuts are NIKA Hub; version bumped
  so the bell offers the update.
- rc.86: full-screen branded onboarding, skippable/revisitable.
