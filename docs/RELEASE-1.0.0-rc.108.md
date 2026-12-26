# NIKA Hub 1.0.0-rc.108

- Coding/agent Auto excludes weak/small/no-tool/context-short models (ALLaM-2-7b class), quality-ordered.
- Server-error/rate-limit/context/tool route failures fail over to next eligible model before returning; coding retry budget 90s, wider pool.
- Anthropic error shape: top-level request_id, error.type/message.
- Claude picker: Auto + every selected model (77 selected = 78 entries), quality order, no auto:* cap waste, limit/after_id pagination, diagnostics endpoint /api/client-model-lists/diagnostics.
- Manual exact listed model attempted despite key/model/route cooldown flags; success clears them.
