'use strict';
/* Stage 2: verified free shortlist. Pure, no I/O.
   Entry law: genuinely Free (evidence class passed in), chat, verified by a
   real successful request with the owner's key (inference proof or recorded
   successes), currently healthy (not red, no cooldown, not exhausted/dead).
   Ranked by free-rank quality score; max 10, max 4 per provider; never
   padded with Limited/Paid/Unknown/unverified. */
const FR = require('./free-rank');
function verified(m, ctx = {}) {
  if (ctx.healthProof === 'inference' || m.healthProof === 'inference') return true;
  const ok = +(ctx.okCount ?? m.ok_count ?? 0) || 0;
  return ok > 0;
}
function buildShortlist(models, ctxOf = () => ({}), opts = {}) {
  const max = opts.max ?? 10, perProvider = opts.perProvider ?? 4;
  const scored = [];
  for (const m of models || []) {
    const ctx = ctxOf(m) || {};
    const cls = ctx.category || m.effectiveClass || m.capacity_class;
    if (cls !== 'free' && cls !== 'local') continue;
    if ((ctx.type || m.type || 'chat') !== 'chat') continue;
    if (!verified(m, ctx)) continue;
    const health = String(ctx.health || m.health || 'unknown').toLowerCase();
    if (health === 'red') continue;
    if (ctx.cooldownUntil && ctx.cooldownUntil > Date.now()) continue;
    if (ctx.exhausted || ctx.dead || ctx.suspect) continue;
    if (ctx.excluded) continue;
    const rank = FR.rankFreeModel(m, ctx);
    scored.push({ model: m, score: rank.score, parts: rank.parts,
      intelligence: rank.intelligence, intelligenceSource: rank.intelligenceSource,
      explain: rank.explain, verified: true, health });
  }
  scored.sort((a, b) => b.score - a.score
    || String(a.model.provider_id).localeCompare(String(b.model.provider_id))
    || String(a.model.id).localeCompare(String(b.model.id)));
  const out = [], per = {};
  for (const s of scored) {
    const p = s.model.provider_id || 'unknown';
    if ((per[p] || 0) >= perProvider) continue;
    per[p] = (per[p] || 0) + 1;
    out.push({ ...s, rank: out.length + 1 });
    if (out.length >= max) break;
  }
  return out;
}
module.exports = { buildShortlist, verified };
