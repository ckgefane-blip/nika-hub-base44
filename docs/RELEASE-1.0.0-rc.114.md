# NIKA Hub 1.0.0-rc.114
- Live traffic refetches /api/traffic every 5s (boot payload was stale forever; coding-tool-test rows never appeared).
- Times shown in local time (were UTC slices, 3h behind MSK).
- Coding tool test results persist in settings and panel auto-shows last run; recovered from recorded requests rows for pre-rc.114 runs.
