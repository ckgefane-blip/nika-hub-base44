# NIKA Hub 1.0.0-rc.98

Notification signals auto-used, truthfully labelled.

- Every notification now carries action_state: acted / waiting / logged,
  with a plain detail of what the Hub did with the signal.
- Acted: model live again (green health already boosts routing rank),
  model vanished (benched via cooldown so Auto routes around it),
  capacity expiry (routing draws earliest-expiring pool first),
  rate-limit/cooldown/circuit (Auto already routing around; now surfaced
  in the panel once per provider+reset).
- Waiting for you: new free/awaiting model (nothing added until
  Connect/Add), Hub update (installs only on Update now). Consent rules
  unchanged — no auto-add, no auto-approve, no auto-install.
- Logged: Brain advisory, catalog/official-page changes (re-verify),
  update-check failures. No automatic change claimed.
- Notifications panel shows the chip + detail per notice; Brain sensors
  carry acted/waiting/logged counts. Pre-rc.98 notices backfilled.
- Test: rc98-notification-signals 20 PASS.
