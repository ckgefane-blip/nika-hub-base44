# NIKA Hub 1.0.0-rc.109
- Auto failover crosses providers (Google/Groq/OpenRouter interleaved); cooled-key/soft-state models are reserve tier, not vanished.
- Gemini no longer excluded from coding Auto by "mini" substring.
- Wait-for-reset up to 10s once before surfacing 429; coding pool 60, budget 150s.
- Overview: Last routing attempts panel; GET /api/diagnostics/last-attempts (admin).
