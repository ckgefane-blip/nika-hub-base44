# NIKA Hub 1.0.0-rc.90

- Fix sign-in loop: server listens on both loopbacks (127.0.0.1 + ::1);
  desktop shell never switches host mid-session, so the host-only session
  cookie survives. Login verifies the session before redirecting.
- One-time lockout clear on upgrade (password/account/data untouched).
- Windows Hello: sign-in page explains enable path when not enabled;
  Unlock button appears after enabling in account menu.
- Note: two Python terminals at startup are not NIKA Hub (no Python in
  the Hub); they are Claude's old NIKA Studio control plane.
