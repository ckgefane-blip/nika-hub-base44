# NIKA Hub 1.0.0-rc.103

- Includes rc.101 (notification approvals) + rc.102 (picker excludes blocked models, Orpheus speech, billing unblock steps).
- Fix (owner): "gateway is not responding" dialog kept coming back. Cause: 3 heartbeat fails (~15s under load) triggered it and Wait reset the counter, repeating every ~15s. Now 6 fails on a backoff schedule, 5s health timeout, recovery recheck before showing (busy-but-recovered = no dialog), and 5-minute cooldown after Wait. Renderer unresponsive dialog gets the same cooldown.
