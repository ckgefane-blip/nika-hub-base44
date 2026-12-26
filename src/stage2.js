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
/* rc.108 coding/agent fit: Claude coding sends tools + large context.
   Weak/small/no-tool models (e.g. ALLaM-2-7b) must never be Auto's coding
   pick while stronger free models exist. Pure. */
function codingFit(m, opts = {}) {
  const n = String(m.upstream_id || m.id || '').toLowerCase();
  const intel = FR.intelligence(m).value;
  let caps = m.capabilities;
  if (typeof caps === 'string') { try { caps = JSON.parse(caps || '{}'); } catch { caps = {}; } }
  caps = caps || {};
  if (caps.tools === false) return { ok: false, reason: 'no_tools', intelligence: intel };
  const size = n.match(/(\d+(?:\.\d+)?)b\b/);
  if (/allam|nano|tiny|(^|[-_/])mini([-_/]|$)|(^|[-_/])lite([-_/]|$)|haiku|small/.test(n) /* rc.109 gemini != mini */ || (size && +size[1] <= 8))
    return { ok: false, reason: 'weak_small', intelligence: intel };
  if (intel < 0.65) return { ok: false, reason: 'weak_intelligence', intelligence: intel };
  const ctx = +(m.context_limit || m.context || 0) || 0;
  const need = +(opts.needTokens || 0) || 0;
  if (ctx && ctx < Math.max(32768, need)) return { ok: false, reason: 'context_too_small', intelligence: intel };
  if (!ctx && need > 32000) return { ok: false, reason: 'context_unknown_large_request', intelligence: intel };
  return { ok: true, reason: null, intelligence: intel };
}
function filterCoding(models, opts = {}) {
  const scored = (models || []).map(m => ({ m, fit: codingFit(m, opts),
    score: FR.rankFreeModel(m, opts.ctxOf ? opts.ctxOf(m) : {}).score }));
  const ok = scored.filter(x => x.fit.ok).sort((a, b) => b.score - a.score);
  if (ok.length) return { list: ok.map(x => x.m), excluded: scored.filter(x => !x.fit.ok)
    .map(x => ({ model_id: x.m.id, reason: x.fit.reason, intelligence: x.fit.intelligence })) };
  /* Never dead-end: strongest available only, still quality-ordered. */
  const top = scored.sort((a, b) => b.fit.intelligence - a.fit.intelligence || b.score - a.score).slice(0, 3);
  return { list: top.map(x => x.m), excluded: scored.slice(3)
    .map(x => ({ model_id: x.m.id, reason: x.fit.reason || 'weak_fallback_cut', intelligence: x.fit.intelligence })),
    fallback_weak: true };
}
/* rc.109: round-robin providers so Auto failover crosses Google/Groq/
   OpenRouter early instead of burning one rate-limited provider's models. */
function interleaveProviders(models){
 const queues=new Map();
 for(const m of models||[]){const k=m.provider_id||'?';
  if(!queues.has(k))queues.set(k,[]);queues.get(k).push(m);}
 const order=[...queues.keys()],out=[];
 let left=(models||[]).length;
 while(left>0)for(const k of order){const q=queues.get(k);
  if(q.length){out.push(q.shift());left--;}}
 return out;}
/* Earliest reset worth waiting for (owner rule: wait at most 10s). */
function waitForResetMs(failed,capMs=10000){
 const secs=(failed||[]).filter(f=>f.status===429&&+f.retry_after>0)
  .map(f=>+f.retry_after);
 if(!secs.length)return 0;
 const ms=Math.min(...secs)*1000;
 return ms<=capMs?ms:0;}
module.exports = { buildShortlist, verified, codingFit, filterCoding, interleaveProviders, waitForResetMs };
