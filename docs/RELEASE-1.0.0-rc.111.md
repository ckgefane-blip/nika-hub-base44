# NIKA Hub 1.0.0-rc.111

- Fix: in-App update check failed ("Could not reach the update feed") even though the feed was live. Cause: 8-second timeout, pinned-IP-only fetch that breaks behind proxy/VPN or IPv6-first DNS, error cause swallowed, and a stale saved feed URL overriding the built-in feed forever.
- Update check now retries once with a 20-second timeout, falls back to a normal hostname fetch, reports the real error code, and resets a stale saved feed to the built-in feed when only the saved one fails. Installer SHA-256 verification unchanged.
- Pinned fetch prefers IPv4 and tries every validated address.
- Includes rc.110: Auto/Manual fit, coding tool test with quota accounting, unknown limits never unlimited, manual exact never substituted. Billing OFF by default, $0 ceiling unchanged.
