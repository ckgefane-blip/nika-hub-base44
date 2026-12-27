# NIKA Hub 1.0.0-rc.96

- "Update available" bell notice now auto-vanishes once that version (or newer) is installed — no manual dismiss for an update already applied. Newer-version notices still show.
- Approve for internal material is no longer buried: Providers page top panel "Approve providers for internal material" lists every configured unapproved provider with its own Approve button. Same control remains in select provider → Configuration → Data terms → Approve for internal material. Nothing approves without the owner's click.
- Responsiveness (App Not Responding): health probe yields the Electron main process between model batches; Models page renders first 100 rows with Show more (search resets); 15s Auto poll skips while hidden/in-flight; window-state save debounced async; main-process fetches time out; update-progress poll 1s guarded; renderer unresponsive watchdog offers Wait / Reload window.
