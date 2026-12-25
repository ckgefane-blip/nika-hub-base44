# NIKA Hub 1.0.0-rc.97
- Gateway moved out of Electron main into a utility process; synchronous
  routing/SQLite work can no longer freeze the App window.
- Watchdog heartbeat with Wait / Restart gateway dialog.
- Overview paint coalescing (one render per animation frame).
