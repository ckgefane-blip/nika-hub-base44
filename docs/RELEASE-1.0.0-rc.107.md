# NIKA Hub 1.0.0-rc.107

- Picker cause fix: rate-limited/cooled provider keys no longer hide ticked/free models from Claude select list (only ALLaM survived before). Blocked Paid/Unknown and non-chat still hidden; state/cooldown shown.
- One picker entry per model (claude-hub alias), no duplicates; discovery Cache-Control no-store; Auto label names shortlist top Auto would really try.
- Stage 2 verified free shortlist: free+chat+real-request-verified+healthy, ranked by quality/health/reliability, max 10, max 4/provider, never padded. Auto tries shortlist first with failover; wider pool only if none verified. Refresh free tiers button + /api/free-shortlist.
- Brain consumes notification signals: repeated rate-limit/vanished pressure moves mode to FRAGILE/CONSERVE.
- Gateway auto-restarts on exit with backoff; Claude no longer left at "Can't reach 127.0.0.1:8317".
