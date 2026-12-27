# NIKA Hub 1.0.0-rc.116

- Auto coding core fix: Claude (Anthropic messages) requests are coding Auto even before tools appear; only proven-free, coding-fit, tool-tested (>=8k) models are attempted. Weak fallback (ALLaM class) removed.
- Auto label names only the actual coding pick, never a weak shortlist top.
- Final Auto failures are clear non-retryable 400 with attempt trail/reset guidance, so Claude does not retry 10 times on 429/502.
