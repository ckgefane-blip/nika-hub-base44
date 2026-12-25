# NIKA Hub 1.0.0-rc.95

- Manual model regulation wired: Models → Model lists → Include / Exclude / Default per model → Apply list. Include is an allowlist: if any model is Included, the client discovery list (Claude picker) and NIKA Hub Auto use ONLY Included models. Exclude always hides/blocks. Default = normal eligibility while no Include list exists.
- NIKA Hub Auto name preserved, active model appended in discovery, live queue and attribution: `NIKA Hub Auto · <active model>` (e.g. recursive/flint-v1.1:free), updating in realtime (15s poll + every discovery/queue read). Response `model` field still carries the real model id per protocol.
