'use strict';
/* Free-model intelligence ranking — one deterministic algorithm shared by
 * live routing (hero.score/rankModels), the live queue, curated set,
 * router2 candidate quality prior (hub2.buildCandidate) and Playground ★.
 *
 * Score 0..100, explained in parts:
 *   intelligence 40 — measured quality when present, else name-tier prior
 *                     (frontier families/size/reasoning/coding signals);
 *                     preview/beta penalty. A prior, never claimed measured.
 *   health/proof 20 — green + inference-proof strongest; red excluded by
 *                     eligibility upstream, scored lowest here.
 *   reliability  15 — Bayesian ok/fail from route state + stored reliability.
 *   latency      10 — measured latency velocity; unknown = neutral.
 *   context      10 — log-scaled context window; unknown = low-neutral.
 *   capability    5 — tools/vision/json capabilities.
 * Free-ness itself is a lane/eligibility gate (router2/candidateStages),
 * not points here, so within the free lane the smartest working model wins.
 */
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const num = (v) => (v === null || v === undefined || v === '' || isNaN(+v) ? null : +v);

function nameOf(m) {
  return String((m && (m.upstream_id || m.name || m.display_name || m.id)) || '').toLowerCase();
}
/* Intelligence prior from model identity. Deliberately coarse tiers:
 * frontier > large/reasoning > mid > small/fast. Recursive Flint and other
 * newer families land mid-high via size/version signals, and a measured
 * quality score (Quality Lab) always overrides the prior. */
function intelligencePrior(m) {
  const n = nameOf(m);
  let s = 0.45;
  if (/opus|fable|gpt-5|gpt-6|o3|o4|ultra|max\b|405b|671b|685b|550b|480b|235b/.test(n)) s = 0.95;
  else if (/sonnet|gpt-4|pro\b|large|120b|122b|118b|100b|90b|80b|72b|70b|65b|62b|55b|49b/.test(n)) s = 0.85;
  else if (/reason|think|deepseek-r|\br1\b|qwq|magistral|flint|thinking/.test(n)) s = 0.82;
  else if (/cod(e|er|ing)|devstral|starcoder|codex|codestral/.test(n)) s = 0.78;
  else if (/32b|31b|30b|27b|26b|24b|22b|20b|17b|16b|14b|13b|12b/.test(n)) s = 0.68;
  else if (/flash|turbo|instant|haiku|mini|small|lite|nano|tiny|8b|7b|4b|3b|1b/.test(n)) s = 0.52;
  if (/preview|beta|experimental|-exp\b/.test(n)) s -= 0.06;
  if (/free/.test(n)) s += 0.0; // free is lane, not intelligence
  return clamp01(s);
}
function intelligence(m) {
  const q = num(m && m.quality);
  // Stored quality defaults to 50 in schema; only treat as measured when a
  // quality run/proof exists or it differs from the untouched default with
  // route outcomes. Callers pass qualityMeasured when known.
  if (m && m.qualityMeasured && q !== null) return { value: clamp01(q / 100), source: 'measured' };
  if (q !== null && q !== 50) return { value: clamp01((q / 100) * 0.3 + intelligencePrior(m) * 0.7), source: 'stored+prior' };
  return { value: intelligencePrior(m), source: 'prior' };
}
function rankFreeModel(m, ctx = {}) {
  const intel = intelligence(m);
  const health = String(ctx.health || m.health || 'unknown').toLowerCase();
  const proof = ctx.healthProof || m.healthProof || null;
  const healthScore = health === 'green' ? (proof === 'inference' ? 1 : 0.85)
    : health === 'yellow' ? 0.45 : health === 'red' ? 0 : 0.6;
  const ok = num(ctx.okCount ?? m.ok_count) || 0;
  const fail = num(ctx.failCount ?? m.fail_count) || 0;
  const storedRel = num(m.reliability);
  const bayes = (2 + ok) / (3 + ok + fail);
  const reliability = ok + fail > 0 ? bayes
    : storedRel !== null && storedRel !== 50 ? clamp01(storedRel / 100) : 0.6;
  const latency = num(ctx.latencyMs ?? m.latency_ms ?? m.latency);
  const latencyScore = latency === null ? 0.5 : Math.exp(-latency / 4000);
  const context = num(m.context_limit ?? m.context);
  const contextScore = context === null || context <= 0 ? 0.35
    : clamp01((Math.log2(context) - 12) / (20 - 12)); // 4k..1M log scale
  let caps = m.capabilities;
  if (typeof caps === 'string') { try { caps = JSON.parse(caps || '{}'); } catch { caps = {}; } }
  caps = caps || {};
  const capability = clamp01(((caps.tools !== false ? 0.5 : 0)
    + (caps.vision ? 0.3 : 0) + (caps.json !== false ? 0.2 : 0)));
  const parts = {
    intelligence: Math.round(intel.value * 40 * 10) / 10,
    health: Math.round(healthScore * 20 * 10) / 10,
    reliability: Math.round(reliability * 15 * 10) / 10,
    latency: Math.round(latencyScore * 10 * 10) / 10,
    context: Math.round(contextScore * 10 * 10) / 10,
    capability: Math.round(capability * 5 * 10) / 10,
  };
  const score = Math.round(Object.values(parts).reduce((a, b) => a + b, 0) * 10) / 10;
  return { score, parts, intelligence: Math.round(intel.value * 1000) / 1000,
    intelligenceSource: intel.source,
    explain: 'intelligence ' + parts.intelligence + '/40 (' + intel.source + ')'
      + ' + health/proof ' + parts.health + '/20'
      + ' + reliability ' + parts.reliability + '/15'
      + ' + latency ' + parts.latency + '/10'
      + ' + context ' + parts.context + '/10'
      + ' + capability ' + parts.capability + '/5 = ' + score };
}
module.exports = { rankFreeModel, intelligence, intelligencePrior };
