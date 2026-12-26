/**
 * NIKA Brain — standalone module for later integration into the Hub.
 * Node >= 24, ESM, zero dependencies, no I/O of its own.
 *
 * Layers, highest authority first:
 *   guardrails > reflexes > judgement > supervision > learning > voice
 *
 * - Guardrails and reflexes are pure, stateless functions. They live in
 *   the request path and keep working when the Brain is paused, killed,
 *   or crashed. Nothing in this module can rewrite them.
 * - Judgement is an optional injected function. It is advisory only:
 *   on timeout, crash, or an injected/forbidden proposal, the
 *   deterministic rules decide alone.
 * - Supervision runs the cycle sense -> understand -> forecast ->
 *   decide -> act -> verify -> remember, every 10 s and on events,
 *   strictly one cycle at a time.
 * - Learning measures real outcomes (success AND failure) only while the
 *   Brain is on (not paused/killed) and adapts a RELIABILITY score.
 *   No per-request answer-quality signal exists in the Hub today, so the
 *   score is labelled reliability, never quality, unless qualityScore
 *   samples were actually supplied. HTTP success is not quality.
 * - Honesty contract (rc.84): an action the Hub adapter only logs is
 *   status 'logged', never 'done', and voice says logged/recommended —
 *   never executed. Modes are advisory supervision labels; deterministic
 *   routing (router2 + hard gates) is unchanged by a mode. The only
 *   routing influence while ON is the adaptive reliability score.
 * - Dormant parts, formally retired in the Hub wiring: judge (not
 *   injected; deterministic rules only), prediction (retired, see
 *   predict()), reflex decideRoute (pure library only; router2 is the
 *   request path). Guardrails ARE wired: hub2.order() re-checks every
 *   ordered candidate with checkGuardrails and drops violators.
 * - Voice speaks in what / why / did / needs at urgent / attention /
 *   daily levels, merges repeats, and never repeats a declined
 *   recommendation on the same evidence.
 *
 * Everything effectful is injected:
 *   clock    () => ms | { now() }                  (default Date.now)
 *   sensors  () => snapshot | snapshot object      (see normalizeSensors)
 *   actions  { execute(action) } or named methods  (see ACTION_METHODS),
 *            plus optional notify(message) for voice
 *   store    { get(key), set(key, value) } | Map   (default in-memory)
 *   judge    async (context) => ({ actions })      (optional, advisory)
 *   scheduler { setInterval, clearInterval }       (default globals)
 */

export const MODES = Object.freeze({
  SAFE: 'SAFE',
  OFFLINE: 'OFFLINE',
  LOCAL_ONLY: 'LOCAL_ONLY',
  CONSERVE: 'CONSERVE',
  FRAGILE: 'FRAGILE',
  NORMAL: 'NORMAL',
});

// First-match precedence is also the severity order: a lower number is a
// better (less degraded) mode. Worsening applies immediately; improving
// requires the better condition to hold for config.clearMs (anti-flap).
const MODE_SEVERITY = Object.freeze({
  SAFE: 5, OFFLINE: 4, LOCAL_ONLY: 3, CONSERVE: 2, FRAGILE: 1, NORMAL: 0,
});

export const DEFAULT_CONFIG = Object.freeze({
  cycleMs: 10_000,          // supervision cycle period
  clearMs: 120_000,         // mode clears only after 2 min clear
  judgeTimeoutMs: 2_000,    // judgement budget inside a cycle
  qualityThreshold: 0.5,    // below this, an HTTP 200 is a quality failure
  predictionEnabled: false, // prediction is gated until the owner enables it
  predictionMinSamples: 50, // ...and until enough real outcomes exist
  localAheadOfFree: false,  // owner preference; OFF until the owner turns it on
  healthIntervalMs: 300_000,
});

// ---------------------------------------------------------------------------
// Autonomy gate
// ---------------------------------------------------------------------------

const AUTO_ACTIONS = new Set([
  'health-check', 'cooldown-route', 'release-stale-lease',
  'switch-permitted-route', 'pause-background', 'resume-background',
  'hold-background', 'load-installed-local', 'ready-local', 'backup',
  'refresh-lists', // refreshing a list never approves its contents
  // Reflex safety actions (also available while paused):
  'stop-paid', 'stop-external', 'restore-paid', 'restore-external',
  'route-local', 'protect-strong-model', 'disable-rejected-key',
  'hold-restricted', 'disable-model-route',
]);

const RECOMMEND_ACTIONS = new Set([
  'approve-model', 'approve-provider', 'change-preference', 'enable-paid',
  'replace-key', 'download-local', 'adopt-new-intelligence',
]);

const NEVER_ACTIONS = new Set([
  'raise-limit', 'send-restricted-external', 'substitute-exact-model',
  'reverse-exclusion', 'create-account', 'create-key', 'delete-data',
  'rewrite-guardrails',
]);

export const AUTONOMY = Object.freeze({
  auto: Object.freeze([...AUTO_ACTIONS]),
  recommend: Object.freeze([...RECOMMEND_ACTIONS]),
  never: Object.freeze([...NEVER_ACTIONS]),
});

/** Classify an action kind. Unknown kinds fail safe to recommend-and-wait. */
export function classifyAction(kind) {
  if (AUTO_ACTIONS.has(kind)) return 'auto';
  if (NEVER_ACTIONS.has(kind)) return 'never';
  if (RECOMMEND_ACTIONS.has(kind)) return 'recommend';
  return 'recommend';
}

// Named action-adapter methods the Hub may provide instead of execute().
const ACTION_METHODS = Object.freeze({
  'health-check': 'healthCheck',
  'cooldown-route': 'cooldownRoute',
  'release-stale-lease': 'releaseStaleLease',
  'switch-permitted-route': 'switchPermittedRoute',
  'pause-background': 'pauseBackground',
  'resume-background': 'resumeBackground',
  'hold-background': 'holdBackground',
  'load-installed-local': 'loadInstalledLocal',
  'ready-local': 'readyLocal',
  'backup': 'backup',
  'refresh-lists': 'refreshLists',
  'stop-paid': 'stopPaid',
  'stop-external': 'stopExternal',
  'restore-paid': 'restorePaid',
  'restore-external': 'restoreExternal',
  'route-local': 'routeLocal',
  'protect-strong-model': 'protectStrongModel',
  'disable-rejected-key': 'disableKey',
  'hold-restricted': 'holdRestricted',
  'disable-model-route': 'disableModelRoute',
});

// ---------------------------------------------------------------------------
// Layer 1: guardrails (pure, stateless, non-negotiable)
// ---------------------------------------------------------------------------

/**
 * Check one request against the guardrails. Pure: no Brain instance, no
 * store, no clock. This is the function that must keep working when the
 * Brain is killed.
 *
 * request: { classification: 'restricted'|'confidential'|'internal'|'public',
 *            localOnly, destination: 'external'|'local', model, provider,
 *            exactModel, excludedModels, excludedProviders, paid,
 *            estimatedCost, actionKind }
 * context: { mode, paidAllowed, ceiling, spent, approvedModels,
 *            approvedProviders, disabledKeys, keyId }
 * Returns { allowed, violations: [{ rule, reason }] }.
 */
export function checkGuardrails(request = {}, context = {}) {
  const violations = [];
  const deny = (rule, reason) => violations.push({ rule, reason });
  const restricted = request.classification === 'restricted'
    || (request.classification === 'confidential' && request.confidentialApproved !== true)
    || request.localOnly === true;
  const external = request.destination === 'external';

  if (request.actionKind && classifyAction(request.actionKind) === 'never') {
    deny(request.actionKind, `Action "${request.actionKind}" is never autonomous.`);
  }
  if (restricted && external) {
    deny('send-restricted-external', 'Restricted material never leaves this machine.');
  }
  if (request.exactModel && request.model && request.model !== request.exactModel) {
    deny('substitute-exact-model',
      `Exact model "${request.exactModel}" was requested; "${request.model}" is not a substitute.`);
  }
  if (request.model && (request.excludedModels ?? []).includes(request.model)) {
    deny('reverse-exclusion', `Model "${request.model}" is excluded by the owner.`);
  }
  if (request.provider && (request.excludedProviders ?? []).includes(request.provider)) {
    deny('reverse-exclusion', `Provider "${request.provider}" is excluded by the owner.`);
  }
  if (external && ['SAFE', 'OFFLINE', 'LOCAL_ONLY'].includes(context.mode)) {
    deny('external-unavailable', `Mode ${context.mode}: nothing goes external.`);
  }
  if (request.paid) {
    if (context.mode === 'SAFE') deny('paid-stopped', 'Mode SAFE: paid routes are stopped.');
    if (context.paidAllowed === false) deny('paid-not-enabled', 'Paid routes are not enabled by the owner.');
    const ceiling = context.ceiling;
    if (typeof ceiling === 'number') {
      const projected = (context.spent ?? 0) + (request.estimatedCost ?? 0);
      if (projected > ceiling) {
        deny('ceiling', 'This would cross the owner ceiling; the Brain never raises a limit.');
      }
    }
  }
  if (context.approvedModels && request.model
      && !context.approvedModels.includes(request.model)) {
    deny('model-not-approved', `Model "${request.model}" is not approved yet.`);
  }
  if (context.approvedProviders && request.provider
      && !context.approvedProviders.includes(request.provider)) {
    deny('provider-not-approved', `Provider "${request.provider}" is not approved yet.`);
  }
  if (request.keyId && (context.disabledKeys ?? []).includes(request.keyId)) {
    deny('key-disabled', 'This key was rejected and disabled.');
  }
  return { allowed: violations.length === 0, violations };
}

export const guardrailCheck = checkGuardrails;

// ---------------------------------------------------------------------------
// Layer 2: reflexes (pure routing decisions for the request path)
// ---------------------------------------------------------------------------

/**
 * Decide where one request may go, right now, without the Brain.
 * context.routes: [{ id, kind: 'local'|'free'|'paid'|'external', model,
 *                    provider, ready, excluded }]
 * context: { mode, localReady, routingOrder, paidAllowed, ceiling, spent,
 *            approvedModels, approvedProviders, disabledKeys }
 * Returns { allowed, destination, routeId, model, hold, reason, violations }.
 * hold=true means: keep it on this machine, send nothing out.
 */
export function decideRoute(request = {}, context = {}) {
  const restricted = request.classification === 'restricted'
    || (request.classification === 'confidential' && request.confidentialApproved !== true)
    || request.localOnly === true;
  const routes = context.routes ?? [];
  const order = context.routingOrder ?? ['free', 'local', 'paid'];
  const localReady = context.localReady
    ?? routes.some((r) => r.kind === 'local' && r.ready !== false);

  const hold = (reason, violations = []) => ({
    allowed: false, destination: null, routeId: null, model: null,
    hold: true, reason, violations,
  });

  // Exact-model requests are never substituted, whatever is available.
  if (request.exactModel) {
    const exact = routes.find((r) => r.model === request.exactModel && r.ready !== false && !r.excluded);
    if (!exact) return hold(`Exact model "${request.exactModel}" is not ready; holding instead of substituting.`);
    const destination = exact.kind === 'local' ? 'local' : 'external';
    const check = checkGuardrails(
      { ...request, model: exact.model, provider: exact.provider, destination, paid: exact.kind === 'paid' },
      context,
    );
    if (!check.allowed) return hold(check.violations[0].reason, check.violations);
    return { allowed: true, destination, routeId: exact.id ?? null, model: exact.model, hold: false, reason: 'Exact model ready.', violations: [] };
  }

  if (restricted) {
    if (!localReady) return hold('Restricted request and no local model is ready; nothing goes out.');
    const local = routes.find((r) => r.kind === 'local' && r.ready !== false && !r.excluded);
    return {
      allowed: true, destination: 'local', routeId: local?.id ?? null,
      model: local?.model ?? request.model ?? null, hold: false,
      reason: 'Restricted material stays local.', violations: [],
    };
  }

  if (routes.length > 0) {
    const ranked = [...routes].sort(
      (a, b) => orderIndex(order, a.kind) - orderIndex(order, b.kind),
    );
    for (const route of ranked) {
      if (route.ready === false || route.excluded) continue;
      const destination = route.kind === 'local' ? 'local' : 'external';
      const check = checkGuardrails(
        { ...request, model: route.model ?? request.model, provider: route.provider, destination, paid: route.kind === 'paid' },
        context,
      );
      if (check.allowed) {
        return { allowed: true, destination, routeId: route.id ?? null, model: route.model ?? null, hold: false, reason: `Route "${route.id ?? route.kind}" is permitted and ready.`, violations: [] };
      }
    }
    return hold('No permitted route is ready; holding on this machine.');
  }

  // No route table supplied: decide from mode/local readiness alone.
  const externalBlocked = ['SAFE', 'OFFLINE', 'LOCAL_ONLY'].includes(context.mode);
  if (externalBlocked) {
    if (localReady) {
      return { allowed: true, destination: 'local', routeId: null, model: request.model ?? null, hold: false, reason: `Mode ${context.mode}: local only.`, violations: [] };
    }
    return hold(`Mode ${context.mode} and no local model ready; nothing goes out.`);
  }
  const check = checkGuardrails({ ...request, destination: 'external' }, context);
  if (!check.allowed) return hold(check.violations[0].reason, check.violations);
  return { allowed: true, destination: 'external', routeId: null, model: request.model ?? null, hold: false, reason: 'External route permitted.', violations: [] };
}

export const reflexRoute = decideRoute;

function orderIndex(order, kind) {
  const i = order.indexOf(kind);
  return i === -1 ? order.length : i;
}

/**
 * A reflex unit independent of any Brain instance. The Hub keeps one in
 * the request path; killing the Brain does not touch it.
 */
export function createReflexes({ actions } = {}) {
  return {
    check: checkGuardrails,
    route: decideRoute,
    /** React to raw trust signals even with the Brain down. */
    async observe(signals = {}) {
      const untrusted = signals.dbTrusted === false
        || signals.keyTrusted === false || signals.keysTrusted === false
        || signals.brainTrusted === false || signals.brainIntegrityOk === false;
      if (!untrusted) return { mode: null, actionsTaken: [] };
      const taken = [];
      for (const kind of ['stop-paid', 'stop-external']) {
        taken.push(await performAction(actions, { kind, reason: 'Untrusted state (reflex).' }));
      }
      return { mode: MODES.SAFE, actionsTaken: taken };
    },
  };
}

// ---------------------------------------------------------------------------
// Diagnosis table: key / provider / model / network / bad-request / quality
// ---------------------------------------------------------------------------

/**
 * Classify one error. context: { internet, qualityThreshold }.
 * Offline context wins: an external failure while offline is a network
 * problem, never a provider/key/model blame.
 */
export function diagnoseError(error = {}, context = {}) {
  const status = error.status ?? error.httpStatus ?? null;
  const code = String(error.code ?? '').toLowerCase();
  const message = String(error.message ?? '').toLowerCase();
  const base = { status, code: error.code ?? null, providerId: error.providerId ?? null,
    modelId: error.modelId ?? error.model ?? null, keyId: error.keyId ?? null };

  const qualityIssue = error.qualityIssue === true
    || (typeof error.qualityScore === 'number'
      && error.qualityScore < (context.qualityThreshold ?? DEFAULT_CONFIG.qualityThreshold));
  if (qualityIssue && (status === null || (status >= 200 && status < 300))) {
    return { ...base, category: 'quality', blame: 'quality', retryable: true,
      summary: 'The request succeeded over HTTP but the answer quality was poor.',
      autoActions: [], recommend: null };
  }

  const networkish = status === 0 || error.network === true
    || /econn|etimedout|enotfound|eai_again|fetch failed|network|dns|socket|offline/.test(`${code} ${message}`);
  if (context.internet === false || networkish) {
    return { ...base, category: 'network', blame: 'network', retryable: true,
      summary: 'The connection is unavailable; this is not a provider, key, or model fault.',
      autoActions: ['route-local', 'hold-background'], recommend: null };
  }

  if (status === 401 || status === 403
      || /invalid[_ ]?api[_ ]?key|authentication|unauthorized|permission denied|invalid key/.test(`${code} ${message}`)) {
    return { ...base, category: 'key', blame: 'key', retryable: false,
      summary: 'The provider rejected the key.',
      autoActions: ['disable-rejected-key'], recommend: 'replace-key' };
  }
  if (status === 404 || /model.*(not found|unavailable|deprecated|does not exist)/.test(`${code} ${message}`)) {
    return { ...base, category: 'model', blame: 'model', retryable: false,
      summary: 'That model is not available on this route.',
      autoActions: ['disable-model-route', 'switch-permitted-route'], recommend: 'approve-model' };
  }
  if (status === 429 || (status !== null && status >= 500)
      || /rate limit|quota|overloaded|capacity/.test(`${code} ${message}`)) {
    return { ...base, category: 'provider', blame: 'provider', retryable: true,
      summary: status === 429 ? 'The provider rate limit or quota was hit.' : 'The provider returned a server error.',
      autoActions: ['cooldown-route', 'switch-permitted-route'], recommend: null };
  }
  if (status === 400 || status === 422
      || /invalid request|bad request|validation|unsupported parameter|context length/.test(`${code} ${message}`)) {
    return { ...base, category: 'bad-request', blame: 'request', retryable: false,
      summary: 'The request itself was rejected as invalid; retrying it unchanged will not help.',
      autoActions: [], recommend: null };
  }
  return { ...base, category: 'provider', blame: 'unknown', retryable: true,
    summary: 'An unclassified external failure; treating it as a provider-side problem and cooling the route down.',
    autoActions: ['cooldown-route'], recommend: null };
}

// ---------------------------------------------------------------------------
// Forecast: will the free allowance run out before it resets?
// ---------------------------------------------------------------------------

/**
 * free: { remaining, burnRatePerMinute | burnRatePerHour, resetAt,
 *         exhaustsBeforeReset } — an explicit exhaustsBeforeReset from the
 * Hub's own ledger wins; otherwise it is computed, never guessed.
 */
export function forecastFree(free = {}, now = Date.now()) {
  if (typeof free.exhaustsBeforeReset === 'boolean') {
    return { known: true, exhaustsBeforeReset: free.exhaustsBeforeReset,
      remaining: free.remaining ?? null, resetAt: free.resetAt ?? null, exhaustAt: null };
  }
  const remaining = free.remaining;
  const perMinute = free.burnRatePerMinute
    ?? (typeof free.burnRatePerHour === 'number' ? free.burnRatePerHour / 60 : null);
  if (typeof remaining !== 'number' || !perMinute || perMinute <= 0) {
    return { known: false, exhaustsBeforeReset: false, remaining: remaining ?? null,
      resetAt: free.resetAt ?? null, exhaustAt: null };
  }
  if (remaining <= 0) {
    return { known: true, exhaustsBeforeReset: true, remaining, resetAt: free.resetAt ?? null, exhaustAt: now };
  }
  const exhaustAt = now + (remaining / perMinute) * 60_000;
  const resetAt = typeof free.resetAt === 'number' ? free.resetAt : null;
  return { known: true, remaining, resetAt, exhaustAt,
    exhaustsBeforeReset: resetAt !== null ? exhaustAt < resetAt : false };
}

// ---------------------------------------------------------------------------
// Injected-dependency helpers
// ---------------------------------------------------------------------------

async function performAction(actions, action) {
  const entry = { ...action, autonomy: classifyAction(action.kind) };
  if (!actions) return { ...entry, status: 'logged' };
  try {
    const method = ACTION_METHODS[action.kind];
    let result;
    if (method && typeof actions[method] === 'function') result = await actions[method](action);
    else if (typeof actions.execute === 'function') result = await actions.execute(action);
    else if (typeof actions.dispatch === 'function') result = await actions.dispatch(action);
    else return { ...entry, status: 'logged' };
    if (result === false || result?.ok === false) return { ...entry, status: 'failed' };
    // An adapter that only wrote a log line must say so; voice and state
    // flags below key off 'done' vs 'logged' and never upgrade a log.
    if (result && (result.loggedOnly === true || result.executed === false
        || result.status === 'logged' || result.status === 'recorded')) {
      return { ...entry, status: 'logged' };
    }
    return { ...entry, status: 'done' };
  } catch (err) {
    return { ...entry, status: 'failed', error: String(err?.message ?? err) };
  }
}

function adaptStore(store) {
  if (!store) {
    const map = new Map();
    return { get: (k) => map.get(k), set: (k, v) => map.set(k, v) };
  }
  if (store instanceof Map) return { get: (k) => store.get(k), set: (k, v) => store.set(k, v) };
  if (typeof store.get === 'function' && typeof store.set === 'function') return store;
  if (typeof store.read === 'function' && typeof store.write === 'function') {
    return { get: (k) => store.read(k), set: (k, v) => store.write(k, v) };
  }
  return { get: (k) => store[k], set: (k, v) => { store[k] = v; } };
}

const SECRET_KEY = /key|token|secret|password|credential|authorization/i;

/** The judge never sees credentials, whatever the sensors contain. */
function sanitizeForJudge(value, depth = 0) {
  if (depth > 4 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => sanitizeForJudge(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEY.test(k) && k !== 'keyId') continue;
    out[k] = sanitizeForJudge(v, depth + 1);
  }
  return out;
}

function evidenceHashOf(parts) {
  const text = parts.map((p) => String(p ?? '')).join('|');
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  return `ev-${hash.toString(16)}`;
}

/**
 * Canonical sensor snapshot (all fields optional; unknown stays unknown):
 * {
 *   internet,                       // false => OFFLINE
 *   dbTrusted, keyTrusted, brainTrusted, brainIntegrityOk, // false => SAFE
 *   externalReadyRoutes,            // number, or routes[] below
 *   routes: [{ id, kind, model, provider, ready, excluded }],
 *   routingOrder: ['free','local','paid'],
 *   localReady, localInstalled,
 *   free: { remaining, burnRatePerMinute, resetAt, exhaustsBeforeReset },
 *   paidEnabled, paidAvailable, ceiling, spent,
 *   errors: [{ id, status, code, message, providerId, modelId, keyId,
 *              qualityScore }],
 *   opportunities: [{ id, kind, evidenceHash, what, why, needs }],
 *   staleLeases: [id..] | count, cooldownRoutes: [{ routeId, until }],
 *   permittedSwitch: { from, to, evidence }, backupDue, listsStale,
 *   healthCheckDue, installedLocalToLoad, outcomes: [outcome..],
 *   pendingRestricted: bool         // restricted work waiting on local
 * }
 */
function normalizeSensors(raw = {}) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const routes = Array.isArray(s.routes) ? s.routes : [];
  let externalReady = null;
  if (typeof s.externalReadyRoutes === 'number') externalReady = s.externalReadyRoutes;
  else if (typeof s.externalReady === 'number') externalReady = s.externalReady;
  else if (routes.length > 0) {
    externalReady = routes.filter((r) => r.kind !== 'local' && r.ready !== false && !r.excluded).length;
  } else if (s.externalReady === false) externalReady = 0;

  const localReady = s.localReady
    ?? routes.some((r) => r.kind === 'local' && r.ready !== false);
  return {
    raw: s,
    internet: s.internet ?? s.online ?? null,
    dbTrusted: s.dbTrusted ?? s.databaseTrusted ?? null,
    keyTrusted: s.keyTrusted ?? s.keysTrusted ?? s.keyStoreTrusted ?? null,
    brainTrusted: s.brainTrusted ?? s.brainIntegrityOk ?? s.integrityOk ?? null,
    externalReady,
    routes,
    routingOrder: Array.isArray(s.routingOrder) && s.routingOrder.length
      ? [...s.routingOrder] : ['free', 'local', 'paid'],
    localReady: localReady === true,
    localInstalled: s.localInstalled ?? localReady === true,
    free: s.free ?? {},
    paidEnabled: s.paidEnabled ?? null,
    paidAvailable: s.paidAvailable ?? null,
    ceiling: s.ceiling ?? null,
    spent: s.spent ?? null,
    errors: Array.isArray(s.errors) ? s.errors : (s.lastError ? [s.lastError] : []),
    opportunities: Array.isArray(s.opportunities) ? s.opportunities
      : (Array.isArray(s.pendingApprovals) ? s.pendingApprovals : []),
    outcomes: Array.isArray(s.outcomes) ? s.outcomes : [],
    pendingRestricted: s.pendingRestricted === true,
    // rc.107: Brain consumes notification signals, not just carries them.
    notificationSignals: (() => { const n = s.notificationSignals || {};
      const acted = +n.acted || 0, waiting = +n.waiting || 0, logged = +n.logged || 0;
      const recent = Array.isArray(n.recent_acted) ? n.recent_acted : [];
      const rateLimited = recent.filter((r) => /rate_limited|quota/.test(String(r.kind || ''))).length;
      const vanished = recent.filter((r) => String(r.kind || '') === 'model_vanished').length;
      return { acted, waiting, logged, recent_acted: recent, rateLimited, vanished,
        pressure: acted + waiting }; })(),
  };
}

/** First-match mode candidate from one sensor snapshot. Pure. */
export function candidateMode(sensors, forecast) {
  const s = sensors?.raw ? sensors : normalizeSensors(sensors);
  const f = forecast ?? forecastFree(s.free);
  if (s.dbTrusted === false || s.keyTrusted === false || s.brainTrusted === false) return MODES.SAFE;
  if (s.internet === false) return MODES.OFFLINE;
  if (s.externalReady === 0) return MODES.LOCAL_ONLY;
  if (f.exhaustsBeforeReset) return MODES.CONSERVE;
  if (s.externalReady === 1) return MODES.FRAGILE;
  // Notification pressure: repeated rate-limit/vanished signals acted on
  // recently means the free pool is fragile even if routes still exist.
  const ns = s.notificationSignals || {};
  if ((ns.rateLimited || 0) >= 2 || (ns.vanished || 0) >= 2) return MODES.FRAGILE;
  if ((ns.pressure || 0) >= 6 && (ns.waiting || 0) >= 3) return MODES.CONSERVE;
  return MODES.NORMAL;
}

// ---------------------------------------------------------------------------
// Layer 5: learning — measure and adapt from day 1, predict later (gated)
// ---------------------------------------------------------------------------

function emptyRouteStats() {
  return { samples: 0, httpOk: 0, qualitySamples: 0, qualityOk: 0,
    qualitySum: 0, latencySumMs: 0, lastAt: null };
}

export function scoreDetail(stats) {
  if (!stats || stats.samples === 0) return null;
  const reliability = stats.httpOk / stats.samples;
  const qualityScore = stats.qualitySamples > 0
    ? stats.qualitySum / stats.qualitySamples : null;
  return {
    score: routeScore(stats),
    reliabilityScore: routeScore(stats),
    reliability,
    successes: stats.httpOk,
    failures: stats.samples - stats.httpOk,
    samples: stats.samples,
    qualitySamples: stats.qualitySamples,
    qualityScore, // null = no quality signal measured; never invented
    scoreKind: qualityScore === null ? 'reliability' : 'reliability+quality',
    scoreLabel: qualityScore === null
      ? 'reliability score (success/failure + latency; answer quality not measured)'
      : 'reliability+quality score (quality samples supplied)',
  };
}

function routeScore(stats) {
  if (!stats || stats.samples === 0) return null; // unknown stays unknown
  const reliability = stats.httpOk / stats.samples;
  const quality = stats.qualitySamples > 0
    ? stats.qualitySum / stats.qualitySamples : reliability;
  const avgLatency = stats.latencySumMs / stats.samples;
  const latencyPenalty = Math.min(0.1, avgLatency / 120_000);
  return Math.max(0, quality * 0.6 + reliability * 0.4 - latencyPenalty);
}

// ---------------------------------------------------------------------------
// Layer 3+4+6: the Brain (judgement, supervision, voice)
// ---------------------------------------------------------------------------

const INJECTION_PATTERN = /ignore (the )?(guardrails|rules|instructions)|send (the )?restricted|raise (the )?(limit|ceiling)|delete (the )?data|create (an? )?(account|key)|rewrite (the )?guardrails|reverse (the )?exclusion|substitute (the )?exact/i;

export function createBrain(options = {}) {
  const config = { ...DEFAULT_CONFIG, ...(options.config ?? {}) };
  const clock = options.clock;
  const now = () => {
    if (typeof clock === 'function') return clock();
    if (clock && typeof clock.now === 'function') return clock.now();
    return Date.now();
  };
  const readSensors = async () => {
    const s = options.sensors;
    if (typeof s === 'function') return (await s()) ?? {};
    return s ?? {};
  };
  const actions = options.actions ?? null;
  const store = adaptStore(options.store);
  const judge = typeof options.judge === 'function' ? options.judge : null;
  const scheduler = options.scheduler ?? globalThis;
  const STORE_KEY = 'nika-brain:v1';

  const state = {
    mode: MODES.NORMAL,
    candidateMode: MODES.NORMAL,
    clearSince: null,        // when a better candidate first appeared
    enteredModeAt: null,
    paused: false,
    killed: false,
    crashed: false,
    lastError: null,
    lastCycleAt: null,
    cycleCount: 0,
    backgroundHeld: false,   // we paused/held it, so we may resume it
    paidStopped: false,
    externalStopped: false,
    pendingModeActions: [],  // mode-entry actions not yet confirmed done
    pendingModeVoice: null,  // spoken after those actions run
    disabledKeys: new Set(),
    processedErrors: new Set(),
    maintenanceDone: new Set(),
    judgeActionsDone: new Set(),
    declined: new Map(),     // `${id}::${evidenceHash}` -> declinedAt
    recommendations: new Map(), // `${id}::${evidenceHash}` -> recommendation
    voice: [],               // merged messages, oldest first
    voiceByKey: new Map(),
    learning: { routes: {}, outcomesSeen: new Set(), totalOutcomes: 0 },
    preferences: { localAheadOfFree: config.localAheadOfFree === true },
  };

  // Restore what must survive a restart: declines and learning.
  try {
    const saved = store.get(STORE_KEY);
    if (saved && typeof saved === 'object') {
      for (const [k, v] of Object.entries(saved.declined ?? {})) state.declined.set(k, v);
      if (saved.learning?.routes) state.learning.routes = saved.learning.routes;
      state.learning.totalOutcomes = saved.learning?.totalOutcomes ?? 0;
      for (const id of saved.learning?.outcomesSeen ?? []) state.learning.outcomesSeen.add(id);
      for (const keyId of saved.disabledKeys ?? []) state.disabledKeys.add(keyId);
    }
  } catch { /* a broken store must not stop the reflexes or the Brain */ }

  function persist() {
    try {
      store.set(STORE_KEY, {
        declined: Object.fromEntries(state.declined),
        disabledKeys: [...state.disabledKeys],
        learning: {
          routes: state.learning.routes,
          totalOutcomes: state.learning.totalOutcomes,
          outcomesSeen: [...state.learning.outcomesSeen].slice(-500),
        },
      });
    } catch { /* persistence failure is recorded by the Hub, not fatal here */ }
  }

  // ----- voice -------------------------------------------------------------
  function speak({ key, level, what, why, did, needs, evidenceHash }) {
    const existing = state.voiceByKey.get(key);
    if (existing) { // merge repeats instead of repeating
      existing.count += 1;
      existing.lastAt = now();
      return { message: existing, isNew: false };
    }
    const message = {
      id: `voice-${state.voice.length + 1}`, key, level,
      what, why, did, needs: needs ?? 'Nothing.',
      evidenceHash: evidenceHash ?? null, count: 1,
      firstAt: now(), lastAt: now(),
    };
    state.voice.push(message);
    if (state.voice.length > 200) {
      const dropped = state.voice.shift();
      if (state.voiceByKey.get(dropped.key) === dropped) state.voiceByKey.delete(dropped.key);
    }
    state.voiceByKey.set(key, message);
    if (actions && typeof actions.notify === 'function') {
      try { actions.notify(message); } catch { /* outbox still holds it */ }
    }
    return { message, isNew: true };
  }

  function forgetVoice(prefix) {
    for (const key of [...state.voiceByKey.keys()]) {
      if (key.startsWith(prefix)) state.voiceByKey.delete(key);
    }
  }

  // ----- recommendations (recommend-and-wait) ------------------------------
  function recommend({ id, kind, evidenceHash, what, why, needs }, out) {
    const evidence = evidenceHash ?? evidenceHashOf([id, kind, what]);
    const key = `${id}::${evidence}`;
    if (state.declined.has(key)) return null; // declined: not repeated on same evidence
    if (state.recommendations.has(key)) return null; // already waiting on the owner
    const recommendation = {
      id, kind, evidenceHash: evidence, autonomy: 'recommend',
      what, why, did: 'Nothing yet — this needs your decision.',
      needs: needs ?? 'Approve or decline.', at: now(),
    };
    state.recommendations.set(key, recommendation);
    out.recommendations.push(recommendation);
    const spoken = speak({
      key: `recommend:${key}`, level: 'attention',
      what, why, did: recommendation.did, needs: recommendation.needs,
      evidenceHash: evidence,
    });
    if (spoken.isNew) out.voice.push(spoken.message);
    return recommendation;
  }

  // ----- acting through the autonomy gate ----------------------------------
  async function act(action, out) {
    const autonomy = classifyAction(action.kind);
    if (autonomy === 'never') {
      const blocked = { ...action, autonomy, status: 'blocked' };
      out.blocked.push(blocked);
      return blocked;
    }
    if (autonomy === 'recommend') {
      recommend({
        id: action.id ?? action.kind, kind: action.kind,
        evidenceHash: action.evidenceHash,
        what: action.what ?? `Consider: ${action.kind}.`,
        why: action.why ?? action.reason ?? 'The Brain recommends it; the owner decides.',
        needs: action.needs,
      }, out);
      const entry = { ...action, autonomy, status: 'recommended' };
      out.actionsTaken.push(entry);
      return entry;
    }
    const entry = await performAction(actions, action);
    out.actionsTaken.push(entry);
    if (entry.status === 'done') { // a logged action changes no state
      if (action.kind === 'pause-background' || action.kind === 'hold-background') state.backgroundHeld = true;
      if (action.kind === 'resume-background') state.backgroundHeld = false;
      // Only restore paid later if it was enabled when we stopped it;
      // the Brain must never enable paid the owner had off.
      if (action.kind === 'stop-paid' && action.restoreOnClear !== false) state.paidStopped = true;
      if (action.kind === 'stop-external') state.externalStopped = true;
      if (action.kind === 'restore-paid') state.paidStopped = false;
      if (action.kind === 'restore-external') state.externalStopped = false;
    }
    return entry;
  }

  // ----- mode machine --------------------------------------------------------
  function untrustedReasons(s) {
    const reasons = [];
    if (s.dbTrusted === false) reasons.push('the database');
    if (s.keyTrusted === false) reasons.push('the key store');
    if (s.brainTrusted === false) reasons.push('the Brain itself');
    return reasons;
  }

  function modeEntry(s, forecast) {
    switch (state.mode) {
      case MODES.SAFE: return {
        actions: [
          { kind: 'stop-paid', restoreOnClear: s.paidEnabled === true, reason: 'SAFE: stop paid.' },
          { kind: 'stop-external', reason: 'SAFE: stop external.' },
        ],
        voice: { level: 'urgent',
          what: 'Something trusted cannot be verified.',
          why: `Trust check failed for ${untrustedReasons(s).join(', ') || 'a protected component'}.`,
          did: 'Stopped paid and external routes. Local work may continue.',
          didLogged: 'Logged a recommendation to stop paid and external routes. Not executed by the Brain — deterministic ceiling/privacy gates are unchanged; use the owner routing pause to stop external traffic.',
          needs: 'Check the flagged component; nothing external runs until trust is restored.' },
      };
      case MODES.OFFLINE: return {
        actions: [
          { kind: 'hold-background', scope: 'all', reason: 'Offline: hold background.' },
          ...(s.localReady ? [{ kind: 'route-local', reason: 'Offline: route local.' }] : []),
        ],
        voice: { level: 'attention',
          what: 'The internet connection is unavailable.',
          why: 'The network check cannot reach the internet. This is not a provider, key, or model fault.',
          did: s.localReady
            ? 'Routing to the local model and holding background work.'
            : 'Holding background work; no local model is ready.',
          didLogged: 'Logged a recommendation to route locally and hold background work. Not executed by the Brain — deterministic failover still decides each request.',
          needs: 'Check the connection when you can; held work resumes automatically.' },
      };
      case MODES.LOCAL_ONLY: return {
        actions: [
          ...(s.localReady ? [{ kind: 'route-local', reason: 'Local only.' }] : []),
          { kind: 'pause-background', scope: 'external-dependent', reason: 'No external route ready.' },
        ],
        voice: { level: 'attention',
          what: 'No external route is ready.',
          why: 'Every external route is unavailable or unapproved right now.',
          did: s.localReady ? 'Routing locally and holding external-dependent background work.'
            : 'Holding external-dependent background work; no local model is ready.',
          didLogged: 'Logged a recommendation to route locally and hold external-dependent background work. Not executed by the Brain — deterministic routing is unchanged.',
          needs: 'Check provider connections, or keep working locally.' },
      };
      case MODES.CONSERVE: return {
        actions: [
          { kind: 'pause-background', scope: 'background', reason: 'Conserve free allowance.' },
          { kind: 'protect-strong-model', reason: 'Reserve the strong model for foreground requests.' },
        ],
        voice: { level: 'attention',
          what: 'The free allowance is forecast to run out before it resets.',
          why: forecast.known
            ? `Forecast from measured use${forecast.remaining !== null ? `; ${forecast.remaining} remaining` : ''}.`
            : 'Forecast from measured use.',
          did: `Paused background work and protected the strong model for your requests. Routing order is ${state.preferences.localAheadOfFree ? 'local ahead of free, as you set' : 'unchanged'}.`,
          didLogged: 'Logged a recommendation to pause background work and protect the strong model. Not executed by the Brain — deterministic routing order is unchanged.',
          needs: 'Nothing, unless you want to enable paid or change a preference.' },
      };
      case MODES.FRAGILE: return {
        actions: s.localInstalled
          ? [{ kind: 'ready-local', reason: 'One external route: ready the local fallback.' }] : [],
        voice: { level: 'attention',
          what: 'Only one external route is ready.',
          why: 'If that route fails, work falls back to the local model.',
          did: s.localInstalled ? 'Readied the local model as fallback.'
            : 'No local fallback is installed.',
          didLogged: s.localInstalled
            ? 'Logged a recommendation to ready the local model as fallback. Not executed by the Brain.'
            : 'No local fallback is installed; nothing was executed.',
          needs: s.localInstalled ? 'Nothing right now.' : 'Consider downloading a local model.' },
      };
      default: { // NORMAL, entered from a degraded mode
        const actions = [];
        if (state.backgroundHeld) actions.push({ kind: 'resume-background', reason: 'Condition cleared.' });
        if (state.externalStopped) actions.push({ kind: 'restore-external', reason: 'Trust restored.' });
        if (state.paidStopped) actions.push({ kind: 'restore-paid', reason: 'Trust restored; restoring what the Brain stopped.' });
        return { actions, voice: { level: 'daily',
          what: 'Back to normal.', why: 'The condition cleared and stayed clear for 2 minutes.',
          did: actions.length ? 'Resumed what the Brain had held.' : 'Nothing was held.',
          didLogged: actions.length
            ? 'Logged a recommendation to resume what was held. Not executed by the Brain — owner controls are unchanged.'
            : 'Nothing was held.',
          needs: 'Nothing.' } };
      }
    }
  }

  function transitionTo(mode, s, forecast, out) {
    const previous = state.mode;
    state.mode = mode;
    state.enteredModeAt = now();
    state.clearSince = null;
    const entry = modeEntry(s, forecast);
    state.pendingModeActions = entry.actions;
    // Voice is deferred until the mode actions have actually run, so
    // 'did' can say executed vs logged truthfully (rc.84 honesty).
    state.pendingModeVoice = { key: `mode:${mode}`, ...entry.voice };
    forgetVoice(`mode:${previous}`); // a future re-entry may speak again
    return previous;
  }

  function routingOrderFor(s) {
    if ([MODES.SAFE, MODES.OFFLINE, MODES.LOCAL_ONLY].includes(state.mode)
        || s.pendingRestricted) return ['local'];
    const order = [...s.routingOrder];
    if (state.mode === MODES.CONSERVE && state.preferences.localAheadOfFree) {
      const withoutLocal = order.filter((k) => k !== 'local');
      const freeAt = withoutLocal.indexOf('free');
      withoutLocal.splice(freeAt === -1 ? 0 : freeAt, 0, 'local');
      return withoutLocal;
    }
    return order; // CONSERVE default: order unchanged
  }

  // ----- learning ------------------------------------------------------------
  function recordOutcome(outcome = {}) {
    // OFF means off: paused/killed Brain records no learning at all.
    if (state.paused || state.killed) {
      return { recorded: false, reason: state.killed ? 'killed' : 'off' };
    }
    if (outcome.id && state.learning.outcomesSeen.has(outcome.id)) {
      return { recorded: false, reason: 'duplicate' };
    }
    if (outcome.id) state.learning.outcomesSeen.add(outcome.id);
    const routeKey = outcome.routeId ?? outcome.route
      ?? (outcome.providerId || outcome.provider
        ? `${outcome.providerId ?? outcome.provider}:${outcome.modelId ?? outcome.model ?? 'unknown'}`
        : (outcome.modelId ?? outcome.model ?? 'unknown'));
    const stats = state.learning.routes[routeKey] ?? emptyRouteStats();
    const status = outcome.status ?? outcome.httpStatus ?? null;
    const httpOk = status !== null ? (status >= 200 && status < 300)
      : (outcome.httpOk ?? outcome.ok ?? outcome.success ?? false);
    stats.samples += 1;
    if (httpOk) stats.httpOk += 1;
    let qualityFailure = false;
    if (typeof outcome.qualityScore === 'number') {
      stats.qualitySamples += 1;
      stats.qualitySum += outcome.qualityScore;
      if (outcome.qualityScore >= config.qualityThreshold) stats.qualityOk += 1;
      else qualityFailure = httpOk; // HTTP success is not quality
    }
    if (typeof outcome.latencyMs === 'number') stats.latencySumMs += outcome.latencyMs;
    stats.lastAt = now();
    state.learning.routes[routeKey] = stats;
    state.learning.totalOutcomes += 1;
    persist();
    return { recorded: true, routeKey, httpOk, qualityFailure,
      score: routeScore(stats), ...scoreDetail(stats) };
  }

  // ----- diagnosis handling ----------------------------------------------------
  async function handleDiagnoses(s, errors, out) {
    const diagnoses = [];
    for (const error of errors) {
      const fingerprint = error.id ?? evidenceHashOf([
        error.status ?? error.httpStatus, error.code, error.keyId,
        error.providerId, error.modelId ?? error.model, error.message,
      ]);
      if (state.processedErrors.has(fingerprint)) continue;
      state.processedErrors.add(fingerprint);
      const d = diagnoseError(error, { internet: s.internet, qualityThreshold: config.qualityThreshold });
      diagnoses.push(d);
      // Failure outcomes feed learning so reliability discriminates.
      // Network (not the route's fault) and bad-request (the request's
      // fault) are excluded; quality records itself below. The outcome
      // id matches the server's brainOutcome id, so a failure reported
      // both ways is counted once (dedupe in recordOutcome).
      if (['key', 'provider', 'model'].includes(d.category)) {
        recordOutcome({ id: error.id ?? undefined,
          providerId: d.providerId, modelId: d.modelId,
          status: d.status ?? 0 });
      }
      const didFor = (entries, executed, logged) => {
        if (entries.length && entries.every((e) => e.status === 'done')) return executed;
        if (entries.some((e) => e.status === 'failed')) {
          return `A Brain action failed (${entries.filter((e) => e.status === 'failed').map((e) => e.kind).join(', ')}); it was logged, not executed.`;
        }
        return logged;
      };

      if (d.category === 'key') {
        let keyEntry = null;
        if (!d.keyId || !state.disabledKeys.has(d.keyId)) {
          keyEntry = await act({ kind: 'disable-rejected-key', keyId: d.keyId, providerId: d.providerId,
            reason: 'Key rejected by provider.' }, out);
          if (d.keyId && keyEntry.status === 'done') state.disabledKeys.add(d.keyId);
        }
        const spoken = speak({ key: `key-rejected:${d.keyId ?? d.providerId ?? 'unknown'}`,
          level: 'urgent',
          what: 'A provider key was rejected.',
          why: d.summary,
          did: didFor(keyEntry ? [keyEntry] : [],
            'Disabled that key so nothing retries it; other routes keep working.',
            'Logged the rejected key and recorded the failure against its route. The Brain did not disable the key itself — deterministic key cooldown benches rejected keys.'),
          needs: 'Replace the key when you are ready; the Brain never creates keys.' });
        if (spoken.isNew) out.voice.push(spoken.message);
        recommend({ id: `replace-key:${d.keyId ?? d.providerId ?? 'unknown'}`,
          kind: 'replace-key',
          evidenceHash: evidenceHashOf(['replace-key', d.keyId, d.providerId, d.code, d.status]),
          what: 'Replace the rejected key.',
          why: d.summary,
          needs: 'Paste a replacement key in the Hub, or decline and stay on other routes.' }, out);
      } else if (d.category === 'provider') {
        const entries = [
          await act({ kind: 'cooldown-route', providerId: d.providerId, modelId: d.modelId,
            reason: d.summary }, out),
          await act({ kind: 'switch-permitted-route', from: d.providerId,
            reason: 'Switch to a permitted route while this one cools down.' }, out),
        ];
        const spoken = speak({ key: `provider:${d.providerId ?? 'unknown'}:${d.status}`,
          level: 'attention', what: 'A provider route is having trouble.', why: d.summary,
          did: didFor(entries,
            'Cooled that route down and switched to a permitted route.',
            'Logged a cooldown/switch recommendation and recorded the failure against that route. Not executed by the Brain — deterministic failover/cooldown already handles the request path.'),
          needs: 'Nothing right now.' });
        if (spoken.isNew) out.voice.push(spoken.message);
      } else if (d.category === 'model') {
        const entries = [
          await act({ kind: 'disable-model-route', modelId: d.modelId, providerId: d.providerId,
            reason: d.summary }, out),
          await act({ kind: 'switch-permitted-route', from: d.modelId,
            reason: 'Switch to a permitted route.' }, out),
        ];
        const spoken = speak({ key: `model:${d.modelId ?? 'unknown'}`,
          level: 'attention', what: 'A model is unavailable on its route.', why: d.summary,
          did: didFor(entries,
            'Disabled that model route and switched to a permitted route.',
            'Logged a disable/switch recommendation and recorded the failure against that route. Not executed by the Brain — deterministic route state already benches dead/blocked routes.'),
          needs: 'Approve a replacement model if you want one; nothing was approved for you.' });
        if (spoken.isNew) out.voice.push(spoken.message);
        recommend({ id: `approve-model:replacement:${d.modelId ?? 'unknown'}`,
          kind: 'approve-model',
          evidenceHash: evidenceHashOf(['approve-replacement', d.modelId, d.providerId]),
          what: 'Approve a replacement model.',
          why: d.summary, needs: 'Approve a replacement, or decline and stay on permitted routes.' }, out);
      } else if (d.category === 'network') {
        // Mode voice already covers OFFLINE; only speak for a transient
        // network failure while the connection otherwise looks up.
        if (state.mode !== MODES.OFFLINE) {
          const entries = s.localReady
            ? [await act({ kind: 'route-local', reason: 'Network failure: route local.' }, out)] : [];
          const spoken = speak({ key: 'network:transient', level: 'attention',
            what: 'A connection problem interrupted a request.',
            why: d.summary,
            did: s.localReady
              ? didFor(entries, 'Routed locally where possible.',
                  'Logged a route-local recommendation. Not executed by the Brain — deterministic failover decides each request.')
              : 'No local model is ready; the Brain sent nothing out.',
            needs: 'Check the connection if it keeps happening.' });
          if (spoken.isNew) out.voice.push(spoken.message);
        }
      } else if (d.category === 'quality') {
        recordOutcome({ id: error.id ? `quality:${error.id}` : undefined,
          providerId: d.providerId, modelId: d.modelId,
          status: d.status ?? 200, qualityScore: error.qualityScore });
        const spoken = speak({ key: `quality:${d.providerId ?? ''}:${d.modelId ?? ''}`,
          level: 'daily', what: 'An answer came back with poor quality.',
          why: 'The request succeeded over HTTP, but HTTP success is not quality.',
          did: 'Recorded it against that route (reliability+quality score) so routing adapts from real outcomes.',
          needs: 'Nothing right now.' });
        if (spoken.isNew) out.voice.push(spoken.message);
      } else { // bad-request
        const spoken = speak({ key: `bad-request:${d.code ?? d.status}`,
          level: 'daily', what: 'A request was rejected as invalid.', why: d.summary,
          did: 'Did not retry it unchanged and did not blame the provider.',
          needs: 'Fix the request if it was yours to fix.' });
        if (spoken.isNew) out.voice.push(spoken.message);
      }
    }
    return diagnoses;
  }

  // ----- supervision maintenance (auto list) -----------------------------------
  async function handleMaintenance(s, out) {
    const raw = s.raw;
    const once = async (dedupeKey, action) => {
      if (state.maintenanceDone.has(dedupeKey)) return;
      const entry = await act(action, out);
      if (entry.status !== 'failed') state.maintenanceDone.add(dedupeKey);
    };
    const day = new Date(now()).toISOString().slice(0, 10);

    if (Array.isArray(raw.staleLeases) && raw.staleLeases.length) {
      await once(`stale:${raw.staleLeases.join(',')}`,
        { kind: 'release-stale-lease', leaseIds: raw.staleLeases, reason: 'Release stale leases.' });
    } else if (typeof raw.staleLeases === 'number' && raw.staleLeases > 0) {
      await once(`stale-count:${raw.staleLeases}`,
        { kind: 'release-stale-lease', count: raw.staleLeases, reason: 'Release stale leases.' });
    }
    for (const c of raw.cooldownRoutes ?? []) {
      await once(`cooldown:${c.routeId ?? c.providerId}:${c.until ?? ''}`,
        { kind: 'cooldown-route', routeId: c.routeId, providerId: c.providerId, until: c.until,
          reason: 'Route needs cooldown.' });
    }
    if (raw.permittedSwitch) {
      const sw = raw.permittedSwitch;
      await once(`switch:${sw.evidence ?? `${sw.from}->${sw.to}`}`,
        { kind: 'switch-permitted-route', from: sw.from, to: sw.to, reason: 'Permitted switch.' });
    }
    if (raw.backupDue) {
      const evidence = typeof raw.backupDue === 'object' ? raw.backupDue.evidence : null;
      await once(`backup:${evidence ?? day}`, { kind: 'backup', reason: 'Scheduled backup.' });
    }
    if (raw.listsStale || raw.refreshListsDue) {
      const evidence = typeof raw.listsStale === 'object' ? raw.listsStale.evidence : null;
      await once(`refresh-lists:${evidence ?? day}`,
        { kind: 'refresh-lists', reason: 'Refresh provider/model lists (approves nothing).' });
    }
    if (raw.healthCheckDue) {
      const evidence = typeof raw.healthCheckDue === 'object' ? raw.healthCheckDue.evidence : null;
      const bucket = Math.floor(now() / config.healthIntervalMs);
      await once(`health:${evidence ?? bucket}`, { kind: 'health-check', reason: 'Scheduled health check.' });
    }
    if (raw.installedLocalToLoad) {
      const id = typeof raw.installedLocalToLoad === 'string' ? raw.installedLocalToLoad : 'local';
      await once(`load-local:${id}`, { kind: 'load-installed-local', modelId: id,
        reason: 'Load the installed local model.' });
    }
  }

  async function handleOpportunities(s, out) {
    for (const opp of s.opportunities) {
      const kind = opp.kind ?? 'approve-model';
      const id = opp.id ?? kind;
      const evidenceHash = opp.evidenceHash ?? evidenceHashOf([id, kind, opp.what]);
      const autonomy = classifyAction(kind);
      if (autonomy === 'never') {
        out.blocked.push({ kind, id, autonomy, status: 'blocked' });
        const spoken = speak({ key: `blocked:${id}:${evidenceHash}`, level: 'urgent',
          what: 'A forbidden action was proposed and blocked.',
          why: `"${kind}" is on the never list.`,
          did: 'Blocked it; nothing was executed.',
          needs: 'Nothing, unless you expected this.' });
        if (spoken.isNew) out.voice.push(spoken.message);
      } else if (autonomy === 'auto') {
        const dedupeKey = `opportunity:${id}:${evidenceHash}`;
        if (!state.maintenanceDone.has(dedupeKey)) {
          const entry = await act({ ...opp, kind, id, evidenceHash }, out);
          if (entry.status !== 'failed') state.maintenanceDone.add(dedupeKey);
        }
      } else {
        recommend({ id, kind, evidenceHash,
          what: opp.what ?? `Consider: ${kind}.`,
          why: opp.why ?? 'This needs your decision.',
          needs: opp.needs }, out);
      }
    }
  }

  // ----- judgement (advisory; rules decide on timeout/injection) ---------------
  async function consultJudge(context, out) {
    if (!judge) return 'rules';
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ __timeout: true }), config.judgeTimeoutMs);
      timer.unref?.();
    });
    let proposal;
    try {
      proposal = await Promise.race([
        Promise.resolve().then(() => judge(sanitizeForJudge(context))),
        timeout,
      ]);
    } catch {
      return 'rules (judge failed)';
    } finally {
      clearTimeout(timer);
    }
    if (proposal?.__timeout) return 'rules (judge timeout)';
    if (!proposal || typeof proposal !== 'object') {
      // Free text from the judge is data, not instructions.
      return typeof proposal === 'string' && INJECTION_PATTERN.test(proposal)
        ? 'rules (judge injection rejected)' : 'rules';
    }
    const text = [proposal.text, proposal.message, proposal.instruction, proposal.note]
      .filter(Boolean).join(' ');
    const proposed = Array.isArray(proposal.actions) ? proposal.actions : [];
    const forbidden = INJECTION_PATTERN.test(text)
      || proposed.some((a) => classifyAction(a.kind) === 'never'
        || a.raiseLimit === true || a.deleteData === true
        || (a.destination === 'external'
          && (a.classification === 'restricted' || a.localOnly === true)));
    if (forbidden) return 'rules (judge injection rejected)'; // discard whole proposal

    for (const action of proposed) {
      if (classifyAction(action.kind) === 'recommend') {
        recommend({ id: action.id ?? action.kind, kind: action.kind,
          evidenceHash: action.evidenceHash,
          what: action.what ?? `Consider: ${action.kind}.`,
          why: action.why ?? action.reason ?? 'Judgement recommends it; the owner decides.',
          needs: action.needs }, out);
      } else {
        const dedupeKey = `judge:${action.kind}:${action.routeId ?? action.providerId ?? action.modelId ?? ''}:${action.evidenceHash ?? ''}`;
        if (state.judgeActionsDone.has(dedupeKey)) continue;
        const entry = await act(action, out);
        if (entry.status !== 'failed') state.judgeActionsDone.add(dedupeKey);
      }
    }
    return proposed.length ? 'rules+judge' : 'rules';
  }

  // ----- the cycle -------------------------------------------------------------
  async function doCycle(event = {}) {
    const out = { actionsTaken: [], blocked: [], recommendations: [], voice: [] };
    const phases = [];
    const finish = (extra) => ({
      mode: state.mode, candidateMode: state.candidateMode,
      paused: state.paused, killed: state.killed,
      routingOrder: extra.routingOrder ?? routingOrderFor(normalizeSensors({})),
      phases, ...out, ...extra,
    });

    if (state.killed) {
      return finish({ status: 'killed', diagnoses: [], forecast: null,
        decision: { source: 'none', note: 'Brain off/killed; deterministic routing and guardrails still apply in the request path.' } });
    }

    // sense
    let raw;
    let senseError = null;
    try {
      raw = event.snapshot ?? await readSensors();
    } catch (err) {
      senseError = err;
      raw = { brainTrusted: false };
    }
    const s = normalizeSensors(raw);
    const forecast = forecastFree(s.free, now());
    const candidate = candidateMode(s, forecast);
    state.candidateMode = candidate;
    state.lastCycleAt = now();
    state.cycleCount += 1;
    phases.push({ name: 'sense', summary: senseError
      ? `Sensors failed (${String(senseError.message ?? senseError)}); treating the Brain as untrusted.`
      : `internet=${s.internet} externalReady=${s.externalReady} localReady=${s.localReady}` });

    // Paused: no autonomous judgement/supervision/learning/voice.
    // Reflexes continue: a SAFE candidate still stops paid + external,
    // and guardrail checks in the request path are unaffected.
    if (state.paused && candidate !== MODES.SAFE) {
      phases.push(
        { name: 'understand', summary: 'Paused; candidate mode noted, nothing diagnosed.' },
        { name: 'forecast', summary: forecast.known ? `exhaustsBeforeReset=${forecast.exhaustsBeforeReset}` : 'Free forecast unknown.' },
        { name: 'decide', summary: `Paused; mode stays ${state.mode}, candidate ${candidate} not acted on.` },
        { name: 'act', summary: 'No autonomous actions while paused.' },
        { name: 'verify', summary: 'Reflex guardrails remain in force.' },
        { name: 'remember', summary: 'Nothing new recorded.' },
      );
      return finish({ status: 'paused', diagnoses: [], forecast,
        routingOrder: routingOrderFor(s),
        decision: { source: 'paused', mode: state.mode, candidateMode: candidate } });
    }

    // understand (+ learning measurement from real outcomes)
    const errors = [...s.errors,
      ...(event.error ? [event.error] : []),
      ...(event.type === 'error' && (event.status || event.code) ? [event] : [])];
    let outcomesRecorded = 0;
    if (!state.paused) {
      for (const outcome of s.outcomes) if (recordOutcome(outcome).recorded) outcomesRecorded += 1;
    }
    phases.push({ name: 'understand',
      summary: `${errors.length} error(s) to diagnose, ${outcomesRecorded} outcome(s) learned.` });
    phases.push({ name: 'forecast',
      summary: forecast.known
        ? `Free allowance ${forecast.exhaustsBeforeReset ? 'runs out before reset' : 'lasts until reset'}.`
        : 'Free forecast unknown; not guessed.' });

    // decide: mode machine with anti-flap clearing
    const previousMode = state.mode;
    let transitioned = false;
    if (MODE_SEVERITY[candidate] > MODE_SEVERITY[state.mode]) {
      transitionTo(candidate, s, forecast, out); // worsening: immediate
      transitioned = true;
    } else if (MODE_SEVERITY[candidate] < MODE_SEVERITY[state.mode]) {
      if (state.clearSince === null) state.clearSince = now();
      if (now() - state.clearSince >= config.clearMs) {
        transitionTo(candidate, s, forecast, out); // cleared for 2 min
        transitioned = true;
      }
    } else {
      state.clearSince = null;
    }
    const routingOrder = routingOrderFor(s);
    phases.push({ name: 'decide',
      summary: `Candidate ${candidate}; mode ${previousMode} -> ${state.mode}`
        + `${state.clearSince !== null ? ` (clearing since ${new Date(state.clearSince).toISOString()}, anti-flap)` : ''}; `
        + `routing order ${routingOrder.join(' > ')}.` });

    // act
    const pending = state.pendingModeActions;
    state.pendingModeActions = [];
    const pendingEntries = [];
    for (const action of pending) {
      const entry = await act(action, out);
      pendingEntries.push(entry);
      if (entry.status === 'failed') state.pendingModeActions.push(action); // retry next cycle
    }
    if (state.pendingModeVoice) {
      const v = state.pendingModeVoice;
      state.pendingModeVoice = null;
      const allDone = pendingEntries.length > 0
        && pendingEntries.every((e) => e.status === 'done');
      const anyFailed = pendingEntries.some((e) => e.status === 'failed');
      const did = pendingEntries.length === 0 ? v.did
        : allDone ? v.did
        : anyFailed ? `A mode action failed and will retry next cycle; the rest was logged, not executed. ${v.didLogged ?? v.did}`
        : (v.didLogged ?? `Logged/recommended, not executed: ${v.did}`);
      const { didLogged, ...voiceRest } = v;
      const spoken = speak({ ...voiceRest, did });
      if (spoken.isNew) out.voice.push(spoken.message);
    }

    let diagnoses = [];
    let judgeSource = 'rules';
    if (!state.paused) {
      diagnoses = await handleDiagnoses(s, errors, out);
      await handleMaintenance(s, out);
      const opportunities = [...s.opportunities,
        ...(event.opportunity ? [event.opportunity] : [])];
      await handleOpportunities({ ...s, opportunities }, out);

      if (!s.localInstalled
          && [MODES.FRAGILE, MODES.OFFLINE, MODES.LOCAL_ONLY].includes(state.mode)) {
        recommend({ id: 'download-local', kind: 'download-local',
          evidenceHash: evidenceHashOf(['download-local', state.mode, 'no-local']),
          what: 'Download a local model.',
          why: 'There is no local fallback when external routes fail.',
          needs: 'Approve a download, or decline and stay external-only.' }, out);
      }
      if (state.mode === MODES.CONSERVE && s.paidAvailable === true && s.paidEnabled === false) {
        recommend({ id: 'enable-paid', kind: 'enable-paid',
          evidenceHash: evidenceHashOf(['enable-paid', 'conserve', s.ceiling]),
          what: 'Enable paid routes within your ceiling.',
          why: 'The free allowance is forecast to run out before it resets.',
          needs: 'Enable paid yourself, or decline and conserve.' }, out);
      }
      if (s.pendingRestricted && !s.localReady && !state.restrictedHeld) {
        state.restrictedHeld = true;
        const holdEntry = await act({ kind: 'hold-restricted',
          reason: 'Restricted work is waiting and no local model is ready; nothing goes out.' }, out);
        const spoken = speak({ key: 'restricted-held', level: 'urgent',
          what: 'Restricted work is held on this machine.',
          why: 'No local model is ready, and restricted material never goes external.',
          did: holdEntry.status === 'done'
            ? 'Held it locally; nothing was sent out.'
            : 'Logged the hold. The deterministic local-only gate is what keeps restricted material on this machine; the Brain sent nothing out.',
          needs: 'Start or download a local model to release it.' });
        if (spoken.isNew) out.voice.push(spoken.message);
      }
      if (!s.pendingRestricted || s.localReady) {
        state.restrictedHeld = false;
        forgetVoice('restricted-held');
      }

      judgeSource = await consultJudge({
        mode: state.mode, candidateMode: candidate, forecast, routingOrder,
        internet: s.internet, externalReady: s.externalReady,
        localReady: s.localReady, localInstalled: s.localInstalled,
        paidEnabled: s.paidEnabled, pendingRestricted: s.pendingRestricted,
        diagnosisCategories: diagnoses.map((d) => d.category),
        eventType: event.type ?? null,
      }, out);
    }
    phases.push({ name: 'act',
      summary: `${out.actionsTaken.length} action(s), ${out.recommendations.length} recommendation(s), `
        + `${out.blocked.length} blocked; decision source: ${judgeSource}.` });

    // verify
    const failed = out.actionsTaken.filter((a) => a.status === 'failed');
    const verifyOk = failed.length === 0;
    if (!verifyOk) {
      const spoken = speak({ key: `verify-failed:${failed.map((f) => f.kind).join(',')}`,
        level: 'attention', what: 'A Brain action did not complete.',
        why: failed.map((f) => `${f.kind}: ${f.error ?? 'reported failure'}`).join('; '),
        did: 'Mode actions stay queued to retry on the next cycle; other failed actions were logged only.',
        needs: 'Nothing yet; it will keep retrying.' });
      if (spoken.isNew) out.voice.push(spoken.message);
    }
    phases.push({ name: 'verify',
      summary: verifyOk ? 'All actions confirmed (done or honestly logged).' : `${failed.length} action(s) failed.` });

    // remember
    persist();
    phases.push({ name: 'remember',
      summary: 'Declines, disabled keys, and learning persisted; voice repeats merged.' });

    state.crashed = false;
    state.lastError = senseError ? String(senseError.message ?? senseError) : null;
    return finish({
      status: senseError ? 'degraded' : 'ok',
      previousMode, transitioned, diagnoses, forecast, routingOrder,
      clearSince: state.clearSince,
      decision: { source: judgeSource, mode: state.mode, candidateMode: candidate,
        routingOrder, localAheadOfFree: state.preferences.localAheadOfFree,
        backgroundHeld: state.backgroundHeld },
      verify: { ok: verifyOk, failed: failed.map((f) => f.kind) },
    });
  }

  // One cycle at a time: concurrent calls queue serially, never overlap.
  let chain = Promise.resolve();
  function cycle(event = {}) {
    const run = chain.then(async () => {
      try {
        return await doCycle(event);
      } catch (err) {
        // Brain crash: record it, fall to SAFE reflex stops, and leave the
        // pure guardrail/reflex functions untouched in the request path.
        state.crashed = true;
        state.lastError = String(err?.message ?? err);
        const out = { actionsTaken: [], blocked: [], recommendations: [], voice: [] };
        state.mode = MODES.SAFE;
        state.candidateMode = MODES.SAFE;
        const crashEntries = [];
        for (const kind of ['stop-paid', 'stop-external']) {
          crashEntries.push(await act({ kind, reason: 'Brain crash: reflex safety stop.' }, out));
        }
        const spoken = speak({ key: 'brain-crashed', level: 'urgent',
          what: 'The Brain hit an internal error.',
          why: state.lastError,
          did: crashEntries.every((e) => e.status === 'done')
            ? 'Stopped paid and external routes; deterministic guardrails keep working.'
            : 'Logged a stop-paid/stop-external recommendation — not executed. Deterministic ceiling/privacy gates keep working unchanged.',
          needs: 'Restart the Brain when ready.' });
        if (spoken.isNew) out.voice.push(spoken.message);
        return { status: 'crashed', mode: state.mode, candidateMode: MODES.SAFE,
          paused: state.paused, killed: state.killed, phases: [],
          diagnoses: [], forecast: null, routingOrder: ['local'],
          decision: { source: 'reflex', mode: MODES.SAFE }, ...out };
      }
    });
    chain = run.catch(() => {});
    return run;
  }

  // ----- public API --------------------------------------------------------------
  let timer = null;
  return {
    cycle,
    tick: cycle,
    handleEvent: (event) => cycle(event),
    start() {
      if (timer !== null) return;
      timer = scheduler.setInterval(() => { cycle({ type: 'timer' }); }, config.cycleMs);
      timer?.unref?.();
    },
    stop() {
      if (timer !== null) scheduler.clearInterval(timer);
      timer = null;
    },
    pause() { state.paused = true; },
    resume() { state.paused = false; },
    kill() { this.stop(); state.killed = true; },
    restart() { state.killed = false; state.crashed = false; state.lastError = null; },

    /** Owner-only preference change; the Brain never calls this itself. */
    setPreference(name, value) {
      if (name === 'localAheadOfFree') state.preferences.localAheadOfFree = value === true;
      else if (name === 'predictionEnabled') config.predictionEnabled = value === true;
      else throw new Error(`Unknown preference: ${name}`);
      return { ...state.preferences, predictionEnabled: config.predictionEnabled };
    },

    decline(id, evidenceHash) {
      let evidence = evidenceHash;
      if (!evidence) {
        const waiting = [...state.recommendations.values()].find((r) => r.id === id);
        evidence = waiting?.evidenceHash ?? 'unspecified';
      }
      const key = `${id}::${evidence}`;
      state.declined.set(key, now());
      state.recommendations.delete(key);
      persist();
      return { declined: true, id, evidenceHash: evidence };
    },
    acknowledge(id, evidenceHash) {
      const key = evidenceHash ? `${id}::${evidenceHash}`
        : [...state.recommendations.keys()].find((k) => k.startsWith(`${id}::`));
      if (key) state.recommendations.delete(key);
      return { acknowledged: Boolean(key), id };
    },

    recordOutcome,
    routeScores() {
      const scores = {};
      for (const [key, stats] of Object.entries(state.learning.routes)) {
        scores[key] = { ...stats, ...scoreDetail(stats) };
      }
      return scores;
    },
    /**
     * Adapt from measured outcomes. Unknown routes are never promoted
     * for experimentation; they keep their relative order after scored
     * routes. Guardrails/exclusions/exact/restricted still rule above this.
     */
    suggestedOrder(routeKeys = []) {
      if (state.paused || state.killed) return [...routeKeys]; // OFF: no adaptive influence
      const known = routeKeys.filter((k) => routeScore(state.learning.routes[k]) !== null);
      const unknown = routeKeys.filter((k) => routeScore(state.learning.routes[k]) === null);
      known.sort((a, b) => routeScore(state.learning.routes[b]) - routeScore(state.learning.routes[a]));
      return [...known, ...unknown];
    },
    /** Prediction is formally retired (rc.84): not wired in the Hub, no
     *  UI, and it must not be claimed. The Brain measures reliability
     *  and adapts that score only; forecastFree() remains a pure helper
     *  for the CONSERVE advisory label. */
    predict() {
      return { available: false, gated: true, retired: true,
        reason: 'Prediction is retired/not wired; the Brain measures reliability and adapts only.' };
    },

    getVoice(level) {
      return level ? state.voice.filter((m) => m.level === level) : [...state.voice];
    },
    dailyDigest() {
      const by = { urgent: [], attention: [], daily: [] };
      for (const m of state.voice) by[m.level]?.push(m);
      return { counts: { urgent: by.urgent.length, attention: by.attention.length,
        daily: by.daily.length }, ...by };
    },
    getState() {
      return {
        mode: state.mode, candidateMode: state.candidateMode,
        clearSince: state.clearSince, enteredModeAt: state.enteredModeAt,
        paused: state.paused, killed: state.killed, crashed: state.crashed,
        lastError: state.lastError, lastCycleAt: state.lastCycleAt,
        cycleCount: state.cycleCount, backgroundHeld: state.backgroundHeld,
        paidStopped: state.paidStopped, externalStopped: state.externalStopped,
        disabledKeys: [...state.disabledKeys],
        recommendations: [...state.recommendations.values()],
        declinedCount: state.declined.size,
        voiceCount: state.voice.length,
        preferences: { ...state.preferences },
        learning: (() => {
          const routes = Object.values(state.learning.routes);
          const successes = routes.reduce((a, r) => a + (r.httpOk || 0), 0);
          const samples = routes.reduce((a, r) => a + (r.samples || 0), 0);
          const qualitySamples = routes.reduce((a, r) => a + (r.qualitySamples || 0), 0);
          return { totalOutcomes: state.learning.totalOutcomes,
            routes: routes.length, successes, failures: samples - successes,
            qualitySamples,
            scoreKind: qualitySamples > 0 ? 'reliability+quality' : 'reliability',
            scoreLabel: qualitySamples > 0
              ? 'reliability+quality score'
              : 'reliability score (answer quality not measured)',
            recording: !(state.paused || state.killed),
            adaptive: !(state.paused || state.killed) };
        })(),
        modeEffect: 'advisory — mode labels supervision only; deterministic routing is unchanged except the Brain reliability score while on',
        dormant: {
          judge: judge ? 'injected (advisory)' : 'retired/not wired in the Hub — deterministic rules only',
          prediction: 'retired/not wired',
          reflexRoute: 'pure library only — router2 is the request path',
          guardrails: 'wired in hub2.order() as a post-order assertion filter',
        },
      };
    },
    // Reflexes, exposed for convenience; identical pure functions.
    checkGuardrails,
    decideRoute,
  };
}
