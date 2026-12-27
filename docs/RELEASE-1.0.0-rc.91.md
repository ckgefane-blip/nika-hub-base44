# NIKA Hub 1.0.0-rc.91

- Local owner password recovery: sign-in page "Forgot password? Reset
  locally" writes a one-time code file (nika-recovery-code.txt, 15 min,
  single use) into the Hub data folder on this PC; entering the code +
  new password resets only the owner password, clears lockout, and
  preserves providers, keys, settings and history. No new account needed.
- Honest sign-in error: "Owner name or password does not match" with
  attempts left / lock countdown (previously silent-looking failures).
- Username matching is case-insensitive (Awore = awore).
