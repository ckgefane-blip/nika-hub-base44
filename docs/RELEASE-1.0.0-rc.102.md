# NIKA Hub 1.0.0-rc.102

- Includes rc.101 notification-approvals fix.
- Fix (owner screenshot): Claude/client picker no longer lists blocked/unusable models — billing/ceiling-blocked (e.g. NVIDIA Unknown, Paid at $0) excluded from `/v1/models`; Hub Models keeps them visible. Billing panel now gives clear unblock steps for Paid and Unknown models.
- Groq Orpheus is speech (TTS), not chat — typed audio everywhere, excluded from chat picker/routing.
