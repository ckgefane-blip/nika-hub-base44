'use strict';
/*
 * NIKA Hub — Routing Engine 2.0 core (standalone, pure).
 *
 * No I/O, no globals mutated except the caller-owned `state` object passed to
 * applyFailure/route. Persistence (quota buckets, circuit breaker), upstream
 * sending, clock and sleep are injected:
 *
 *   route(request, candidates, {
 *     send(candidate, request, attempt) -> Promise<response>  (throws/returns
 *        {error:{status,code,...}} on failure; a thrown error may carry
 *        .status/.code/.committed/.resetAt/.retryAfterMs)
 *     store: {                                   // optional
 *       reserveBucket(bucketId, amount, meta) -> bool | {ok}
 *       releaseBucket(bucketId, amount, meta)
 *       claimBreaker(candidate, meta) -> bool | {ok}   // claimed LAST
 *       releaseBreaker(candidate, meta)
 *       settleReservation(reservation, outcome)        // optional
 *       transaction(fn)                                // optional, e.g. sqlite
 *     },
 *     state,            // from createState(); survives across requests
 *     now() -> ms, sleep(ms) -> Promise, maxAttempts (default 6),
 *     onEvent(event)    // optional observer: attempt/failure/wait/reject
 *   })
 *
 * Candidate (route) fields — all optional unless a gate needs them:
 *   id (or routeId), providerId, modelId, keyId, poolId (shared quota pool;
 *   defaults to providerId), approved (must be true), userState:
 *   'include'|'default'|'exclude' (or included/excluded booleans),
 *   chat (false = not a chat route; or modality!=='chat'), capabilities
 *   (array | Set | {name:true}), contextTokens, maxOutputTokens, local,
 *   canBill (===false means provably free/limited; anything else = paid lane),
 *   limited (limited-time free offer), expiresAt (offer/key expiry, ms),
 *   priceInPerM / priceOutPerM (USD per 1M tokens), perRequestUsd,
 *   hasKey (false = no key; local routes need none), keyDead,
 *   termsApproved (owner approved this provider's data terms for internal
 *   material; privacyOk is the legacy spelling of the same fact), historyOk
 *   (false = cannot take conversation history), unstable, health,
 *   q (Brain adaptive RELIABILITY score while Brain is on; undefined =
   neutral prior when Brain is off — it is NOT measured answer quality
   unless qKind says reliability+quality) | quality:{prior,pass,total},
   ok/fail (reliability counts),
 *   ttftMs, headroom (0..1) or buckets:[{id,kind,limit,used,reserved,amount}],
 *   fit (0..1), lastEmptyAt, active (currently-active route, hysteresis).
 *
 * Request fields:
 *   profile/taskType: coding|reasoning|heavy|agent|vision|fast|general,
 *   estIn (est. input tokens), maxOut (requested max output tokens),
 *   needTokens (defaults estIn+maxOut), requiredCapabilities:[...],
 *   pinnedRouteId (or pinnedId), fallbackRouteIds:[...] (user order wins),
 *   localOnly, localFirst, privacy:'normal'|'restricted'|'local_only',
 *   classification:'public'|'internal'|'confidential'|'restricted',
 *   confidentialRouting:'local_only'|'approved_cloud' (confidential only;
 *   default local_only),
 *   allowPaid (false = paid lane off), ceilingMicro (spend ceiling, micro-USD;
 *   0 = never pay), historyRequired / hasHistory, activeRouteId.
 */

const WEIGHTS = Object.freeze({
  coding:    { Q: 0.50, R: 0.25, V: 0.10, H: 0.10, F: 0.05 },
  reasoning: { Q: 0.55, R: 0.25, V: 0.05, H: 0.10, F: 0.05 },
  heavy:     { Q: 0.40, R: 0.25, V: 0.05, H: 0.20, F: 0.10 },
  agent:     { Q: 0.40, R: 0.35, V: 0.10, H: 0.10, F: 0.05 },
  vision:    { Q: 0.50, R: 0.25, V: 0.10, H: 0.10, F: 0.05 },
  fast:      { Q: 0.20, R: 0.30, V: 0.35, H: 0.12, F: 0.03 },
  general:   { Q: 0.40, R: 0.30, V: 0.15, H: 0.10, F: 0.05 },
});

const REJECT_CODES = Object.freeze([
  'NOT_APPROVED', 'NOT_PINNED', 'USER_EXCLUDED', 'NOT_CHAT', 'CAPABILITY',
  'CONTEXT', 'OUTPUT_LIMIT', 'LOCAL_ONLY', 'PRIVACY', 'TERMS_NOT_APPROVED',
  'NO_KEY', 'EXPIRED',
  'PAID_OFF', 'UNKNOWN_PRICE', 'CEILING', 'HISTORY',
]);

const LANE_ORDER = Object.freeze(['free', 'limited', 'paid', 'local']);
const HYSTERESIS = 0.05;
const MAX_ATTEMPTS = 6;
const MAX_WAIT_MS = 10_000;
const URGENT_MS = 72 * 3600 * 1000;
const EMPTY_PENALTY_WINDOW_MS = 600 * 1000;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const idOf = (c) => c.id != null ? c.id : c.routeId;
const poolOf = (c) => c.poolId != null ? c.poolId : c.providerId;
const pairOf = (c) => `${c.providerId != null ? c.providerId : ''}::${c.modelId != null ? c.modelId : idOf(c)}`;
const num = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? x : d);

function profileOf(req) {
  const p = (req && (req.profile || req.taskType)) || 'general';
  return WEIGHTS[p] ? p : 'general';
}
function needOf(req) {
  if (req && req.needTokens != null) return req.needTokens;
  return num(req && req.estIn, 0) + num(req && req.maxOut, 0);
}

/* Lane: local is its own lane; a route that can bill (canBill !== false,
 * including unknown) is paid — never assume free. Only a provably-free
 * route (canBill === false) is free, or limited if it is a limited offer. */
function laneOf(c) {
  if (c.local) return 'local';
  if (c.canBill !== false) return 'paid';
  if (c.limited || c.lane === 'limited' || c.offerType === 'limited') return 'limited';
  return 'free';
}
function isPaid(c) { return laneOf(c) === 'paid'; }

/* costMicro = ceil(marginIn*priceInPerM + maxOut*priceOutPerM + perReq*1e6)
 * marginIn  = ceil(estIn * 1.15)
 * (tokens x USD-per-1M-tokens = micro-USD). Returns null if price unknown
 * for a paid route; 0 for a provably-free/local route with no prices. */
function costMicro(c, req) {
  const estIn = num(req && req.estIn, 0);
  const maxOut = num(req && req.maxOut, 0);
  const marginIn = Math.ceil(estIn * 1.15);
  const pIn = c.priceInPerM, pOut = c.priceOutPerM, perReq = num(c.perRequestUsd, 0);
  if (pIn == null && pOut == null && !perReq) return isPaid(c) ? null : 0;
  if ((marginIn > 0 && pIn == null) || (maxOut > 0 && pOut == null)) {
    return isPaid(c) ? null : 0;
  }
  return Math.ceil(marginIn * num(pIn, 0) + maxOut * num(pOut, 0) + perReq * 1e6);
}

/* ---------------- gates ----------------
 * Returns a REJECT_CODES string, or null if the candidate may serve.
 * Gate order follows REJECT_CODES order. `state` (optional) adds runtime
 * exclusions learned from failures (cooled pools, dead keys/routes, ...);
 * those return their own codes, checked after the static gates. */
function reject(c, req, opts) {
  req = req || {}; opts = opts || {};
  const now = opts.now != null ? opts.now : Date.now();
  const pinned = req.pinnedRouteId != null ? req.pinnedRouteId : req.pinnedId;

  if (c.approved !== true) return 'NOT_APPROVED';
  if (pinned != null && idOf(c) !== pinned) return 'NOT_PINNED';
  if (c.userState === 'exclude' || c.excluded === true) return 'USER_EXCLUDED';
  if (c.chat === false || (c.modality != null && c.modality !== 'chat')) return 'NOT_CHAT';

  const required = req.requiredCapabilities || [];
  if (required.length) {
    const caps = c.capabilities;
    const has = (name) => {
      if (!caps) return false;
      if (caps instanceof Set) return caps.has(name);
      if (Array.isArray(caps)) return caps.includes(name);
      return caps[name] === true;
    };
    if (!required.every(has)) return 'CAPABILITY';
  }

  const state = opts.state;
  const cap = state && state.contextCaps ? state.contextCaps.get(idOf(c)) : undefined;
  const ctxLimit = cap != null ? cap : c.contextTokens;
  if (ctxLimit != null && needOf(req) > ctxLimit) return 'CONTEXT';
  if (c.maxOutputTokens != null && num(req.maxOut, 0) > c.maxOutputTokens) return 'OUTPUT_LIMIT';

  if ((req.localOnly || req.privacy === 'local_only') && !c.local) return 'LOCAL_ONLY';
  /* Data-terms / classification gate (mirrors hub2.termsAllows; candidateStages
   * is the single point, this is defence in depth for direct router use):
   * public -> any; internal -> local or terms-approved; confidential ->
   * local only unless confidentialRouting is approved_cloud, then local or
   * terms-approved; restricted -> local only, approval never opens it.
   * An unrecognized classification label fails closed as confidential. */
  if (!c.local) {
    const rawCls = req.classification != null ? req.classification
      : (req.privacy === 'restricted' ? 'restricted' : null);
    if (rawCls != null) {
      const cls = String(rawCls).trim().toLowerCase().replace(/[\s-]+/g, '_');
      const termsOk = c.termsApproved === true ||
        (c.termsApproved === undefined && c.privacyOk === true);
      if (cls === 'restricted' || cls === 'local_only' || cls === 'private' ||
          cls === 'secret' || cls === 'top_secret') return 'PRIVACY';
      if (cls === 'internal') { if (!termsOk) return 'TERMS_NOT_APPROVED'; }
      else if (cls !== 'public') { // confidential + unknown labels
        if (req.confidentialRouting !== 'approved_cloud') return 'PRIVACY';
        if (!termsOk) return 'TERMS_NOT_APPROVED';
      }
    }
  }

  if (!c.local && (c.hasKey === false || c.keyDead === true)) return 'NO_KEY';
  if (c.expiresAt != null && c.expiresAt <= now) return 'EXPIRED';
  if (c.keyExpiresAt != null && c.keyExpiresAt <= now) return 'EXPIRED';

  if (isPaid(c)) {
    if (req.allowPaid === false) return 'PAID_OFF';
    const cost = costMicro(c, req);
    if (cost == null) return 'UNKNOWN_PRICE';
    if (req.ceilingMicro != null && cost > req.ceilingMicro) return 'CEILING';
  }

  if ((req.historyRequired || req.hasHistory) && c.historyOk === false) return 'HISTORY';

  if (state) {
    if (state.routeDead && state.routeDead.has(idOf(c))) return 'ROUTE_DEAD';
    if (state.keyDead && c.keyId != null && state.keyDead.has(c.keyId)) return 'NO_KEY';
    if (state.blockedPairs && state.blockedPairs.has(pairOf(c))) return 'BLOCKED_PAIR';
    if (state.exhausted && (state.exhausted.has(poolOf(c)) || state.exhausted.has(c.providerId))) return 'EXHAUSTED';
    if (state.suspect && state.suspect.has(idOf(c))) return 'SUSPECT';
    if (state.cooledPools) {
      const until = state.cooledPools.get(poolOf(c));
      if (until != null && until > now) return 'COOLED';
    }
  }
  return null;
}

/* ---------------- scoring ---------------- */
function quality(c) {
  if (c.q != null) return clamp01(c.q);
  const q = c.quality || {};
  if (q.score != null) return clamp01(q.score);
  const pass = num(q.pass, 0), total = num(q.total, 0);
  if (q.prior != null) return clamp01((20 * q.prior + pass) / (20 + total));
  return clamp01((10 * 0.5 + pass) / (10 + total));
}
function reliability(c) {
  const ok = num(c.ok, num(c.reliability && c.reliability.ok, 0));
  const fail = num(c.fail, num(c.reliability && c.reliability.fail, 0));
  return (2 + ok) / (3 + ok + fail);
}
function velocity(c, req) {
  if (c.ttftMs == null) return 0.5;
  const L = profileOf(req) === 'fast' ? 1500 : 5000;
  return Math.exp(-c.ttftMs / L);
}
function headroom(c) {
  if (c.headroom != null) return clamp01(c.headroom);
  const buckets = c.buckets || [];
  let min = null;
  for (const b of buckets) {
    if (b.limit == null || b.limit <= 0) continue;
    const share = clamp01((b.limit - num(b.used, 0) - num(b.reserved, 0)) / b.limit);
    if (min == null || share < min) min = share;
  }
  return min == null ? 0.5 : min;
}
function fit(c, req) {
  if (c.fit != null) return clamp01(c.fit);
  if (c.contextTokens == null || c.contextTokens <= 0) return 0;
  return clamp01(1 - needOf(req) / c.contextTokens);
}
function penalties(c, now) {
  let p = 0;
  if (c.unstable === true || c.health === 'unstable') p += 0.10;
  if (c.lastEmptyAt != null && now - c.lastEmptyAt < EMPTY_PENALTY_WINDOW_MS) p += 0.05;
  return p;
}
function score(c, req, opts) {
  req = req || {}; opts = opts || {};
  const now = opts.now != null ? opts.now : Date.now();
  const w = WEIGHTS[profileOf(req)];
  const Q = quality(c), R = reliability(c), V = velocity(c, req);
  const H = headroom(c), F = fit(c, req), pen = penalties(c, now);
  const S = w.Q * Q + w.R * R + w.V * V + w.H * H + w.F * F - pen;
  return { S, Q, qKind: c.q != null ? (c.qKind || 'reliability') : 'prior',
    R, V, H, F, penalties: pen, weights: w, lane: laneOf(c) };
}

/* ---------------- ordering ----------------
 * Lane order free -> limited -> paid -> local (local first if requested).
 * Inside a lane: urgent limited offers (expiring <72h, unless unstable or
 * Q<0.35) first, then user Include before Default, then score with active
 * route hysteresis (+0.05 to the active route, so a challenger must beat
 * it by more than 0.05 to displace it). A user fallback list, when given,
 * overrides ordering: listed routes in list order, then the rest normally.
 * Gates still apply to listed routes. Returns [{candidate, score, lane,
 * reject}] for eligible candidates only unless opts.includeRejected. */
function orderCandidates(candidates, req, opts) {
  req = req || {}; opts = opts || {};
  const now = opts.now != null ? opts.now : Date.now();
  const lanes = (req.localFirst || req.privacy === 'local_only')
    ? ['local', 'free', 'limited', 'paid'] : LANE_ORDER;
  const fallback = req.fallbackRouteIds || req.fallbackList || null;
  const activeId = req.activeRouteId;

  const rows = (candidates || []).map((c, i) => {
    const code = reject(c, req, { now, state: opts.state });
    const sc = score(c, req, { now });
    const urgent = sc.lane === 'limited' && c.expiresAt != null &&
      c.expiresAt - now < URGENT_MS && c.expiresAt > now &&
      !(c.unstable === true || c.health === 'unstable') && sc.Q >= 0.35;
    const included = c.userState === 'include' || c.included === true;
    const active = c.active === true || (activeId != null && idOf(c) === activeId);
    return {
      candidate: c, index: i, reject: code, score: sc, lane: sc.lane,
      urgent, included, active,
      effective: sc.S + (active ? HYSTERESIS : 0),
      fallbackIndex: fallback ? fallback.indexOf(idOf(c)) : -1,
    };
  });

  const eligible = rows.filter((r) => r.reject == null);
  eligible.sort((a, b) => {
    if (fallback) {
      const af = a.fallbackIndex >= 0, bf = b.fallbackIndex >= 0;
      if (af && bf) return a.fallbackIndex - b.fallbackIndex;
      if (af !== bf) return af ? -1 : 1;
    }
    const la = lanes.indexOf(a.lane), lb = lanes.indexOf(b.lane);
    if (la !== lb) return la - lb;
    if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
    if (a.included !== b.included) return a.included ? -1 : 1;
    if (b.effective !== a.effective) return b.effective - a.effective;
    return a.index - b.index;
  });
  if (opts.includeRejected) {
    return { ordered: eligible, rejected: rows.filter((r) => r.reject != null) };
  }
  return eligible;
}

/* ---------------- reservation ----------------
 * Reserve every bucket, or none: on any bucket failure, roll back the
 * buckets already taken. The circuit-breaker claim is made LAST, after all
 * buckets; if it fails, buckets roll back too. If the store offers a
 * transaction(fn) (e.g. node:sqlite), the whole reservation runs inside it.
 * With no store injected, reservation is a no-op success (pure ordering). */
function bucketAmount(bucket, c, req, cost) {
  if (bucket.amount != null) return bucket.amount;
  const estIn = num(req && req.estIn, 0), maxOut = num(req && req.maxOut, 0);
  switch (bucket.kind) {
    case 'requests': case 'request': return 1;
    case 'inputTokens': return Math.ceil(estIn * 1.15);
    case 'outputTokens': return maxOut;
    case 'tokens': return Math.ceil(estIn * 1.15) + maxOut;
    case 'costMicro': case 'cost': case 'microUsd': return cost || 0;
    default: return 1;
  }
}
function reserve(c, req, store, meta) {
  const cost = costMicro(c, req);
  const buckets = c.buckets || [];
  if (!store) return { ok: true, costMicro: cost, buckets: [], breaker: false };
  if (buckets.length && typeof store.reserveBucket !== 'function') {
    throw new TypeError('store.reserveBucket is required when candidates carry buckets');
  }
  const doReserve = () => {
    const taken = [];
    const rollback = () => {
      for (const t of taken.reverse()) {
        if (typeof store.releaseBucket === 'function') {
          store.releaseBucket(t.id, t.amount, { candidate: c, ...(meta || {}) });
        }
      }
    };
    for (const b of buckets) {
      const amount = bucketAmount(b, c, req, cost);
      const r = store.reserveBucket(b.id, amount, { candidate: c, ...(meta || {}) });
      const ok = r === true || (r && r.ok === true);
      if (!ok) { rollback(); return { ok: false, reason: 'BUCKET', bucketId: b.id, costMicro: cost }; }
      taken.push({ id: b.id, amount });
    }
    let breaker = false;
    if (typeof store.claimBreaker === 'function') {
      const r = store.claimBreaker(c, { ...(meta || {}) });
      breaker = r === true || (r && r.ok === true);
      if (!breaker) { rollback(); return { ok: false, reason: 'BREAKER_OPEN', costMicro: cost }; }
    }
    return { ok: true, costMicro: cost, buckets: taken, breaker };
  };
  return typeof store.transaction === 'function' ? store.transaction(doReserve) : doReserve();
}
function releaseReservation(reservation, c, store, outcome) {
  if (!store || !reservation || !reservation.ok) return;
  if (typeof store.settleReservation === 'function') {
    store.settleReservation(reservation, { candidate: c, outcome });
    return;
  }
  if (typeof store.releaseBucket === 'function') {
    for (const t of reservation.buckets || []) {
      store.releaseBucket(t.id, t.amount, { candidate: c, outcome });
    }
  }
  if (reservation.breaker && typeof store.releaseBreaker === 'function') {
    store.releaseBreaker(c, { outcome });
  }
}

/* ---------------- failure handling ---------------- */
function createState() {
  return {
    cooledPools: new Map(),   // poolId -> until (ms)
    exhausted: new Set(),     // poolId / providerId out of budget
    keyDead: new Set(),       // keyId
    blockedPairs: new Set(),  // providerId::modelId
    routeDead: new Set(),     // route id
    contextCaps: new Map(),   // route id -> lowered context limit
    suspect: new Set(),       // route id, unsupported-capability suspect
    badRequestProviders: new Set(),
    emptyAt: new Map(),       // route id -> last empty-response ms
  };
}
function errText(e) {
  return `${(e && e.code) || ''} ${(e && e.type) || ''} ${(e && e.name) || ''} ${(e && e.message) || ''}`.toLowerCase();
}
/* Classify one upstream failure, record its effect in `state`, and say what
 * route() should do: NEXT (fail over), RETURN (give this error to caller),
 * BAD_REQUEST (request itself is at fault — 2 providers said so). */
function applyFailure(state, c, error, opts) {
  opts = opts || {};
  const now = opts.now != null ? opts.now : Date.now();
  const req = opts.request || {};
  const e = error || {};
  const status = e.status != null ? e.status : e.statusCode;
  const text = errText(e);
  const out = (action, code, extra) => ({ action, code, status, ...(extra || {}) });

  if (e.committed === true || opts.committed === true) return out('RETURN', 'COMMITTED');
  if (/refusal|content[_ ]?filter|moderation/.test(text) && status !== 429) {
    return out('RETURN', 'REFUSAL');
  }
  if (/abort/.test(text) || status === 499) return out('RETURN', 'ABORTED');

  if (status === 429 || /rate[_ ]?limit|too many requests/.test(text)) {
    const until = e.resetAt != null ? e.resetAt
      : now + (e.retryAfterMs != null ? e.retryAfterMs
        : e.retryAfter != null ? e.retryAfter * 1000 : 60_000);
    state.cooledPools.set(poolOf(c), until);
    return out('NEXT', 'RATE_LIMITED', { poolId: poolOf(c), resetAt: until, waitMs: until - now });
  }
  if (status === 402 || /budget|insufficient.*(fund|balance|credit)|quota.*exhaust/.test(text)) {
    state.exhausted.add(poolOf(c));
    if (c.providerId != null) state.exhausted.add(c.providerId);
    return out('NEXT', 'BUDGET_EXHAUSTED', { poolId: poolOf(c) });
  }
  if (status === 401) {
    if (c.keyId != null) state.keyDead.add(c.keyId);
    c.keyDead = true;
    return out('NEXT', 'KEY_DEAD', { keyId: c.keyId });
  }
  if (status === 403) {
    state.blockedPairs.add(pairOf(c));
    return out('NEXT', 'PAIR_BLOCKED', { pair: pairOf(c) });
  }
  if (status === 404) {
    state.routeDead.add(idOf(c));
    return out('NEXT', 'ROUTE_DEAD', { routeId: idOf(c) });
  }
  if (status === 400 || status === 422) {
    if (/context|too long|max.*token|token.*limit|length/.test(text)) {
      const parsed = /(\d{4,})\s*(?:tokens?|context)/.exec(text);
      const cap = parsed ? Number(parsed[1])
        : Math.max(0, Math.min(
            c.contextTokens != null ? Math.floor(c.contextTokens * 0.8) : Infinity,
            needOf(req) > 0 ? needOf(req) - 1 : Infinity));
      if (Number.isFinite(cap)) state.contextCaps.set(idOf(c), cap);
      return out('NEXT', 'CONTEXT_LOWERED', { routeId: idOf(c), contextCap: cap });
    }
    if (/unsupported|not support|unknown parameter|invalid parameter|tool|vision|image|audio|modality/.test(text)) {
      state.suspect.add(idOf(c));
      return out('NEXT', 'UNSUPPORTED_SUSPECT', { routeId: idOf(c) });
    }
    state.badRequestProviders.add(c.providerId != null ? c.providerId : idOf(c));
    if (state.badRequestProviders.size >= 2) return out('BAD_REQUEST', 'BAD_REQUEST');
    return out('NEXT', 'REQUEST_FAULT', { providers: [...state.badRequestProviders] });
  }
  if (/empty/.test(text) || e.empty === true) {
    state.emptyAt.set(idOf(c), now);
    c.lastEmptyAt = now;
    return out('NEXT', 'EMPTY_RESPONSE');
  }
  return out('NEXT', 'UPSTREAM_FAULT');
}
function applySuccess(state, c) {
  state.badRequestProviders.clear();
  if (state.cooledPools.get(poolOf(c)) != null) state.cooledPools.delete(poolOf(c));
}

/* ---------------- route ----------------
 * Try eligible candidates in order, at most maxAttempts (default 6) sends.
 * A committed (partially streamed) failure is never retried. If every
 * remaining candidate is cooled and the soonest reset is <=10s away, wait
 * for it (injected sleep) and retry; a longer reset is not waited out. */
async function route(req, candidates, deps) {
  req = req || {}; deps = deps || {};
  if (typeof deps.send !== 'function') throw new TypeError('route: deps.send is required');
  const state = deps.state || createState();
  const now = deps.now || (() => Date.now());
  const sleep = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const maxAttempts = deps.maxAttempts != null ? deps.maxAttempts : MAX_ATTEMPTS;
  const emit = (ev) => { if (typeof deps.onEvent === 'function') deps.onEvent(ev); };

  const tried = [];
  let attempts = 0;
  let lastError = null;
  let waited = false;

  while (attempts < maxAttempts) {
    const { ordered, rejected } = orderCandidates(candidates, req,
      { now: now(), state, includeRejected: true });
    const next = ordered.find((r) => !tried.includes(idOf(r.candidate)));

    if (!next) {
      // Nothing eligible right now. Wait only for a near reset (<=10s).
      if (!waited && attempts < maxAttempts) {
        let soonest = null;
        for (const r of rejected) {
          if (r.reject !== 'COOLED') continue;
          const until = state.cooledPools.get(poolOf(r.candidate));
          if (until != null && (soonest == null || until < soonest)) soonest = until;
        }
        if (soonest != null) {
          const waitMs = soonest - now();
          if (waitMs > 0 && waitMs <= MAX_WAIT_MS) {
            emit({ type: 'wait', waitMs, resetAt: soonest });
            await sleep(waitMs);
            waited = true;
            for (const [pool, until] of state.cooledPools) {
              if (until <= now()) state.cooledPools.delete(pool);
            }
            // A waited-out route may be tried again.
            tried.length = 0;
            continue;
          }
        }
      }
      break;
    }

    const c = next.candidate;
    const reservation = reserve(c, req, deps.store, { attempt: attempts + 1 });
    if (!reservation.ok) {
      emit({ type: 'reserve_failed', candidate: c, reason: reservation.reason });
      tried.push(idOf(c));
      lastError = { code: reservation.reason, routeId: idOf(c) };
      continue;
    }

    attempts += 1;
    tried.push(idOf(c));
    emit({ type: 'attempt', candidate: c, attempt: attempts, score: next.score, lane: next.lane });
    let response, failure = null;
    try {
      response = await deps.send(c, req, attempts);
      if (response && response.error) failure = response.error;
      else if (response && response.empty === true) failure = { empty: true, message: 'empty response' };
    } catch (e) {
      failure = e;
    }

    if (!failure) {
      applySuccess(state, c);
      releaseReservation(reservation, c, deps.store, 'success');
      return {
        ok: true, candidate: c, routeId: idOf(c), response,
        attempts, tried: [...tried], score: next.score, lane: next.lane,
        costMicro: reservation.costMicro, state,
      };
    }

    releaseReservation(reservation, c, deps.store, 'failure');
    lastError = failure;
    const verdict = applyFailure(state, c, failure, { now: now(), request: req });
    emit({ type: 'failure', candidate: c, attempt: attempts, verdict, error: failure });
    if (verdict.action === 'RETURN' || verdict.action === 'BAD_REQUEST') {
      return {
        ok: false, code: verdict.code, error: failure, candidate: c,
        attempts, tried: [...tried], state,
      };
    }
    // NEXT: loop re-orders with updated state (cooled/dead routes drop out).
  }

  return {
    ok: false,
    code: attempts >= maxAttempts ? 'MAX_ATTEMPTS' : (lastError && lastError.code) || 'NO_ELIGIBLE_ROUTE',
    error: lastError, attempts, tried: [...tried], state,
  };
}

module.exports = {
  WEIGHTS, REJECT_CODES, LANE_ORDER, HYSTERESIS, MAX_ATTEMPTS, MAX_WAIT_MS,
  laneOf, isPaid, costMicro, reject, score, orderCandidates,
  reserve, releaseReservation, createState, applyFailure, applySuccess, route,
  _internals: { quality, reliability, velocity, headroom, fit, penalties, idOf, poolOf, pairOf },
};
