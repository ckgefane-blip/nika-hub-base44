# NIKA Hub 1.0.0-rc.89

- Fix stuck "Starting local gateway" splash: splash auto-hides after 2.4s even if page script is blocked.
- Startup health check uses 127.0.0.1 (server bind address); window falls back from localhost to 127.0.0.1 on load failure instead of looping.
- Includes rc.88 responsive KPI table and percent rounding.
- Data, keys, approvals and settings preserved on update.
