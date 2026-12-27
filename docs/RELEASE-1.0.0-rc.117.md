# NIKA Hub 1.0.0-rc.117

- Why Claude showed only allam-2-7b: the Auto label fell back to the stale routing-queue active entry (ALLaM) when no proven coding pick was on the shortlist, and Claude's 1-token gateway inference check bypassed the coding gate (any format, no tools, tiny) — so it went green on a weak model that proves nothing about Claude coding. Model discovery (9 models) only proves listing, not coding capacity.
- Fix: Auto label (Claude picker + Hub UI) names ONLY a proven coding pick — proven-free + coding-fit (never ALLaM-class) + tool-tested >=8k + usable key + terms approved + not access-benched. No proven pick = plain 'NIKA Hub Auto', never a guessed name. Queue fallback removed everywhere.
- Fix: claude-hub-auto is always coding Auto; tiny gateway probes (<=16 output tokens) go through the same proven gate. A green connection test now means a proven model answered.
- If no proven model fits, Auto says so once, clearly, non-retryable — run Test free models for coding or pick a manual model.
