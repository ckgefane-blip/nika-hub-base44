# NIKA Hub 1.0.0-rc.115

- Real-time free-model detection: Free is evidence, not a catalogue zero. A dated provider rule wins over price fields — Mistral/NVIDIA list price 0 but are Unknown/subscription, which wasted 9 of 10 coding-test slots in rc.114 (1 passed: groq/openai/gpt-oss-120b).
- Coding tool test selects proven-free only (dated official rule, or zero price with no contrary rule), accessible with your key, fitting the request. Unknown/Limited/Paid never consume a slot. Already-passed models are not re-tested. Provider round-robin, max 4 per provider first pass, then fill with proven models only.
- Live access truth: a subscription/entitlement failure benches that provider for that key (persisted, survives restart) until the key changes. Auto never spends slots on it; siblings are skipped in the same run/request; manual exact selection gets the clear subscription reason with no quota spent retrying. A live success clears the bench.
- Preview shows the free evidence (basis/source/date) for every model to be tested.
