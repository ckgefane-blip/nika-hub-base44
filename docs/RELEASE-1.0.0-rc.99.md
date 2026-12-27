# NIKA Hub 1.0.0-rc.99

Stage 1 safety/truth + NIKA Brain section moved to bottom of Overview.

- Free needs evidence: zero model price, `:free`, or dated official rule.
  No provider-preset inheritance, no add-path Free default; otherwise
  Unknown and excluded from Auto. Cerebras Limited (trial), Mistral and
  NVIDIA Unknown, Cloudflare Workers Free recurring allowance Free.
- Per-provider billing ON/OFF switch, default OFF, owner decides, never
  auto. OFF blocks Paid/Limited/Unknown; ON still respects $0 ceiling.
  Confirmed-no-billing attestation enables Unknown manual use after
  warning. Both reset on key rotation.
- Include/Exclude are Auto-only; manual choice and client model list are
  not hidden/blocked by them. `/v1/models` carries category/type/state/
  cooldown/billing/blocked reason.
- Type from metadata/maintained list: Nano Banana=image, Genie=world,
  Antigravity=agent — visible, not chat-routable.
- Dead/exhausted/suspect flags clear on recheck/key change/manual
  refresh. Empty 200 is a failure. Cooldown key fixed to
  provider:model. Paid spend is calendar-month.
- Reclassification preview/apply with DB backup first; restore by
  replacing nika.db with the backup and restarting.
- NIKA Brain card is now the last section on Overview.
- Test: stage1-safety-truth 19 PASS.
