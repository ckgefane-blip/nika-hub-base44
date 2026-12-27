# NIKA Hub 1.0.0-rc.92

- Sign-in script fixed: template literal ate regex backslashes (`/+/g` invalid), killing every sign-in click handler since rc.87 — Forgot/reset, Sign in, tabs and Windows Hello were all dead. Escaped; inline styles moved into the nonce'd stylesheet (CSP). Real simulated-DOM click test added.
- Windows Hello biometric wired end to end in the console: account menu toggle now has a handler (status → register options → platform credential → register; remove when enabled). Sign-in unlock button appears after enabling; password fallback always works. Sign out handler added too.
- Auto-lock after inactivity: owner sets seconds or minutes in Settings → Privacy (0 = off, persisted as `auto_lock_seconds`). Warning toast before locking; session closes at expiry and sign-in returns. Server-side idle expiry agrees (activity ping only on real user activity, never API polling).
- Recovery code generation always yields 12 characters.
