# NIKA Hub 1.0.0-rc.110

- Auto/Manual fit: token estimate includes system prompt and tool definitions; context/TPM/TPD/RPM/RPD checked before routing; oversized requests skip models, clear non-retryable error if nothing fits.
- Picker/request eligibility parity with real blocked reasons; manual exact model never substituted, explains why/reset.
- Owner-started coding tool test (Models → Choose Claude models): preview shows eligible free count, requests and tokens first; free models only, max 10/run, account-wide daily budget subtracted and recorded; pass requires valid tool call.
- Unknown limits never unlimited: verified/assumed/unverified capacity labelled; Groq/OpenRouter official limits applied.
- Output size clamped to fit known limits (coding minimum 1,024); upstream too-large never becomes retryable 429.
- One attempt limit and deadline across first pass and retry; daily-cooled keys skipped, model cooldown isolated.
- Billing never auto: switches OFF by default, $0 ceiling default unchanged.
