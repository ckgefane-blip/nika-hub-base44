'use strict';
/* NIKA Hub redesigned console — payload builder.
 *
 * `buildHubData(db, port, setting)` returns the one object the interface is
 * handed at boot (window.__HUB_DATA__, injected by src/redesign.js). The shape
 * — every top-level key and every per-record field name — is the design's own
 * schema (the design bundle's data/hub-data.json). The values are the real
 * workspace, read through the existing live-data layer
 * (src/base44.js -> liveData) so the console and the classic UI can never
 * disagree about the same database.
 *
 * House rule, same as the live-data layer: nothing here is invented. A number
 * the database does not hold is null, a list with no rows is [], unmeasured
 * text is 'Unknown'. No sample requests, latencies, scores, prices or
 * timestamps are ever produced here.
 */

const B44 = require('./base44');
const HUB2 = require('./hub2');
const HERO = require('./hero');
const FR = require('./free-rank');

/* ------------------------------------------------------------------ utils -- */

const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (v === null || v === undefined ? '' : String(v));
const num = (v) => (v === null || v === undefined || v === '' || isNaN(+v) ? null : +v);
const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* A stored ISO timestamp rendered the way the screens print it
   ('Today, 14:12' / 'Yesterday, 09:15' / '22 Dec, 01:10'). Unparseable input is
   passed through as stored — never replaced by a made-up time. */
function whenLabel(iso) {
  const t = Date.parse(str(iso));
  if (!t) return str(iso);
  const d = new Date(t);
  const hhmm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  const startOfDay = new Date(t); startOfDay.setHours(0, 0, 0, 0);
  const days = Math.round((startOfToday - startOfDay) / 864e5);
  if (days === 0) return 'Today, ' + hhmm;
  if (days === 1) return 'Yesterday, ' + hhmm;
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + ', ' + hhmm;
}

/* 'just now' / '12 minutes ago' / '3 hours ago' / '2 days ago' from a real
   stored timestamp. */
function relLabel(iso) {
  const t = Date.parse(str(iso));
  if (!t) return str(iso) || 'Unknown';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return m + (m === 1 ? ' minute ago' : ' minutes ago');
  const h = Math.round(m / 60);
  if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
  const d = Math.round(h / 24);
  return d + (d === 1 ? ' day ago' : ' days ago');
}

/* One or two characters taken from the provider's own name: initials of the
   first two words, else the camel-case humps ('OpenRouter' -> OR), else the
   first letters of a single word ('Groq' -> Gq). */
function shortOf(name) {
  const words = str(name).split(/[\s\-_/.]+/).filter(Boolean);
  const initial = (w) => (w.match(/[A-Za-z0-9]/) || [''])[0].toUpperCase();
  if (words.length >= 2 && initial(words[0]) && initial(words[1])) return initial(words[0]) + initial(words[1]);
  const word = words[0] || '';
  const humps = word.match(/[A-Z]/g) || [];
  if (humps.length >= 2) return (humps[0] + humps[1]).toUpperCase();
  const chars = word.match(/[A-Za-z0-9]/g) || [];
  if (!chars.length) return '?';
  return chars.length > 1 ? chars[0].toUpperCase() + chars[1].toLowerCase() : chars[0].toUpperCase();
}

/* The settings table stores a language code; the screens print its name. */
function languageName(code) {
  const c = str(code);
  if (!c) return 'Unknown';
  const name = safe(() => new Intl.DisplayNames(['en'], { type: 'language' }).of(c), null);
  if (name && name !== c) return name.charAt(0).toUpperCase() + name.slice(1);
  return c;
}

/* The Hub's own provider statuses folded onto the four the interface draws
   (statusMeta in the app core): connected / rate_limited / connection_pending /
   disconnected. The raw reason always travels in `note`. */
const PROVIDER_STATUS = {
  connected: 'connected',
  rate_limited: 'rate_limited',
  not_verified: 'connection_pending',
  not_connected: 'disconnected',
  failed: 'disconnected', // benched by the owner — no traffic either way
  unreachable: 'disconnected',
};

/* Audit rows carry a dotted action ('models.health_probe'); the screens group
   by kind. Only the real action string decides the bucket. */
function auditKind(action) {
  const s = str(action).toLowerCase();
  if (/routing|route|chain|rule|failover/.test(s)) return 'routing';
  if (/provider|key|terms/.test(s)) return 'provider';
  if (/client|token/.test(s)) return 'client';
  if (/model|quality|eval|health/.test(s)) return 'model';
  if (/setting|config|update|backup|export/.test(s)) return 'settings';
  return 'system';
}

const HEALTH_TONES = { rate_limited: 'warn', terms_unapproved: 'warn', paused: 'warn', not_verified: 'info', setup: 'info' };
const HEALTH_TITLES = {
  rate_limited: 'A provider is rate limiting requests',
  not_verified: 'A provider connection is not verified yet',
  terms_unapproved: 'Data terms are not approved for a provider',
  setup: 'Workspace setup is not finished',
  paused: 'External routing is paused',
};

/* ------------------------------------------------------------- the payload -- */

function buildHubData(db, port, setting) {
  /* Everything real comes from the live-data layer; if it cannot be built the
     payload still has every key, just empty. */
  const L = safe(() => B44.liveData(db, port, setting), null) || {};

  const catalogue = arr(L.catalog);
  const providers = arr(L.providers);
  const models = arr(L.models);
  const proposals = arr(L.proposals);
  const clientsRaw = arr(L.clients);
  const routing = L.routing && typeof L.routing === 'object' ? L.routing : {};
  const liveSettings = L.settings && typeof L.settings === 'object' ? L.settings : {};
  const liveProfile = L.profile && typeof L.profile === 'object' ? L.profile : {};
  const liveBudgets = L.budgets && typeof L.budgets === 'object' ? L.budgets : {};
  const stats = (L.overviewStats && L.overviewStats.today) || {};

  /* ----- catalog: every preset the Hub knows, plus custom endpoints ----- */
  const catalogById = {};
  const catalog = catalogue.map((c) => {
    /* The Hub stores one own text per preset (its free-tier / base-URL line).
       There is no second, longer description in the database, so the own text
       is reused instead of writing prose here. */
    const ownText = str(c.subtitle) || str(c.baseUrl) || 'Unknown';
    const record = {
      id: str(c.id),
      name: str(c.name) || str(c.id),
      short: shortOf(c.name || c.id),
      subtitle: ownText,
      keyUrl: str(c.getKeyUrl),
      description: ownText,
      capacityClass: c.capacityClass === null || c.capacityClass === undefined ? null : str(c.capacityClass),
    };
    catalogById[record.id] = record;
    return record;
  });

  /* ----- providers (drawn under the design's `seedProviders` key) ----- */
  const seedProviders = providers.map((p) => {
    const preset = catalogById[str(p.id)];
    return {
      id: str(p.id),
      /* The lifecycle state is authoritative; the folded status is only a
         fallback for payloads from an older Hub. */
      status: str(p.state) || PROVIDER_STATUS[str(p.status)] || 'disconnected',
      state: str(p.state) || PROVIDER_STATUS[str(p.status)] || 'disconnected',
      canConnect: !!p.canConnect,
      canDisconnect: !!p.canDisconnect,
      hasCredentials: !!p.hasCredentials,
      billingOn: !!p.billingOn,
      billingConfirmedNoBilling: !!p.billingConfirmedNoBilling,
      latency: num(p.latency),
      quotaUsed: num(p.capacity), // percent of the measured allowance, null when unmeasured
      quotaLabel: preset ? preset.subtitle : (str(p.capacityNote) || 'Unknown'),
      checked: str(p.checked) || 'Never checked',
      note: str(p.statusReason),
      /* Data-terms consent, exactly as recorded: approved only by the
         owner's explicit action in the Data terms control. */
      terms: {
        approved: !!(p.terms && p.terms.approved),
        approvedAt: (p.terms && p.terms.approvedAt) || null,
        approvedBy: (p.terms && p.terms.approvedBy) || null,
        notes: str(p.terms && p.terms.notes),
        termsClass: str(p.termsClass) || 'unknown',
        needsReconfirm: !!(p.terms && p.terms.needsReconfirm)
          || str(p.termsClass) === 'needs_reconfirm',
        allowedClasses: p.terms && p.terms.approved ? ['public', 'internal'] : ['public'],
      },
      termsApproved: !!(p.terms && p.terms.approved),
    };
  });

  /* One-screen re-confirmation of the owner's 2026-12-23 approval: listed
     only when at least one of those six providers exists here and is still
     unapproved. Groq was not in that approval and is never listed.
     Building this payload approves nothing. */
  const termsReconfirmation = safe(() => HUB2.termsReconfirmation(db), null) || {
    show: false, provenance_date: HUB2.TERMS_RECONFIRM.provenanceDate,
    providers: [], excluded: HUB2.TERMS_RECONFIRM.excluded.map((x) => ({ ...x })),
  };

  /* ----- models: approved models, with the real 'today' usage per model ----- */
  /* rangeFactors below is 1 for every range, so these numbers are exactly what
     the ledger recorded today — never multiplied by a guess. */
  const usageToday = arr(L.usageByRange && L.usageByRange.today);
  const usageByKey = {};
  const usageByName = {};
  for (const u of usageToday) {
    usageByKey[str(u.provider) + '/' + str(u.name)] = u;
    if (!(str(u.name) in usageByName)) usageByName[str(u.name)] = u;
  }
  const usageOf = (m) => usageByKey[str(m.provider) + '/' + str(m.name)] || usageByName[str(m.name)] || null;

  const modelById = {};
  for (const m of models) modelById[str(m.id)] = m;
  const modelName = (id) => (modelById[str(id)] && str(modelById[str(id)].name)) || str(id);

  /* Aliases point at a model name; a model carries the aliases aimed at it. */
  const aliasesRaw = arr(L.aliases);
  const aliasesFor = (name) => aliasesRaw
    .filter((a) => str(a.target) === str(name) && str(a.alias))
    .map((a) => str(a.alias));

  /* Playground exact-model eligibility (internal classification): only
     chat-capable, terms-approved, within the paid ceiling, keyed models
     are offered; every excluded model carries its exact reason. */
  const ceiling = num(safe(() => setting('paid_ceiling_usd'), 0)) || 0;
  /* Unify with the live router: run the same HUB2.order (router2 reject
     gates incl. SUSPECT/PAID_OFF/dead/exhausted/cooled) over the raw
     approved models for an internal exact request. A model the router
     would reject is never offered/recommended in Playground. */
  const routerRejected = {};
  const routeStateById = {};
  safe(() => {
    for (const r of db.prepare('SELECT * FROM hub_route_state').all())
      routeStateById[str(r.route_id)] = r;
    const raw = db.prepare('SELECT * FROM models WHERE approved=1 AND enabled=1').all();
    const ordered = HUB2.order(db, raw, {
      classification: 'internal', confidentialRouting: 'local_only',
      reqModel: 'auto:free-first', profile: 'auto:free-first', body: {},
      est: { tokens_in: 1000, tokens_out: 512 },
      overrides: safe(() => HERO.modelOverrides(db), {}),
      healthOf: (mid) => safe(() => HERO.healthOf(db, mid), { status: 'unknown' }),
      poolFor: () => null, ceilingUsd: ceiling, spentUsd: 0,
      exactId: null, fallbackAllowed: true, brainScores: {},
    });
    for (const r of ordered.rejected || []) routerRejected[str(r.id)] = str(r.reason);
    return true;
  }, false);
  const pgReason = (m) => {
    const rs = routeStateById[str(m.id)];
    if (rs && /subscription/i.test(str(rs.last_error)))
      return 'provider requires a subscription for this model (last upstream error)';
    if (routerRejected[str(m.id)])
      return 'router would reject this exact model: ' + routerRejected[str(m.id)];
    if (m.chatCapable === false) return 'not a chat model (' + (str(m.modality) || 'non-chat') + ')';
    if (m.providerEnabled === false) return 'provider not enabled/connected';
    if (!m.apiKeySet && m.effectiveCapacityClass !== 'local') return 'no usable API key';
    if (!m.termsApproved && m.effectiveCapacityClass !== 'local') return 'data terms not approved for internal material';
    const cls = str(m.effectiveCapacityClass) || 'paid';
    const priceKnown = m.priceIn !== null && m.priceIn !== undefined || m.priceOut !== null && m.priceOut !== undefined;
    const paidish = cls !== 'free' && cls !== 'local' && !(cls === 'limited_time_paid' && priceKnown && (num(m.priceIn) || 0) === 0 && (num(m.priceOut) || 0) === 0);
    if (paidish && ceiling <= 0) return 'paid model — paid ceiling is $0';
    if (paidish && m.priceIn === null && m.priceOut === null) return 'paid model — price unknown, fail-closed';
    if (str(m.override) === 'exclude') return 'excluded by owner routing override';
    if (str(m.health) === 'red') return 'health red (failing checks)';
    return null;
  };
  const pgBest = {};
  for (const m of models) {
    if (pgReason(m)) continue;
    const rs = routeStateById[str(m.id)] || {};
    // Same free-rank algorithm as live queue/routing: intelligence first.
    const fr = FR.rankFreeModel(
      { upstream_id: m.name, quality: m.quality, reliability: null,
        context: m.context, capabilities: {} },
      { health: m.health, healthProof: m.healthProof,
        okCount: rs.ok_count, failCount: rs.fail_count, latencyMs: m.latency });
    m._freeRank = fr;
    const rank = [
      m.effectiveCapacityClass === 'free' || m.effectiveCapacityClass === 'local' ? 0 : 1,
      -fr.score];
    const cur = pgBest[str(m.provider)];
    if (!cur || rank[0] < cur.rank[0] || (rank[0] === cur.rank[0] && rank[1] < cur.rank[1]))
      pgBest[str(m.provider)] = { id: str(m.id), rank };
  }
  const modelsOut = models.map((m) => {
    const u = usageOf(m);
    const reason = pgReason(m);
    const rs = routeStateById[str(m.id)] || {};
    const fr = m._freeRank || FR.rankFreeModel(
      { upstream_id: m.name, quality: m.quality, context: m.context, capabilities: {} },
      { health: m.health, healthProof: m.healthProof,
        okCount: rs.ok_count, failCount: rs.fail_count, latencyMs: m.latency });
    return {
      freeRankScore: fr.score, freeRankParts: fr.parts,
      intelligence: fr.intelligence, intelligenceSource: fr.intelligenceSource,
      freeRankExplain: fr.explain,
      playgroundEligible: !reason,
      playgroundReason: reason,
      playgroundRecommended: !reason && pgBest[str(m.provider)] && pgBest[str(m.provider)].id === str(m.id),
      capacityClass: str(m.effectiveCapacityClass) || null,
      modality: str(m.modality) || null,
      id: str(m.id),
      name: str(m.name),
      provider: str(m.provider),
      context: num(m.context),
      priceIn: num(m.priceIn),
      priceOut: num(m.priceOut),
      latency: num(m.latency),
      /* no ledger row in the range means no traffic was recorded — a real zero */
      requests: u ? num(u.requests) : 0,
      tokens: u ? num(u.tokens) : 0,
      cost: u ? num(u.cost) : 0,
      aliases: aliasesFor(m.name),
      /* Model-level verification travels with the model: only a real request
         that succeeded sets proof 'inference' (see hero.js healthStatus). */
      health: str(m.health) || 'unknown',
      healthProof: m.healthProof ? str(m.healthProof) : null,
      privacy: m.privacy === null || m.privacy === undefined ? null : str(m.privacy),
    };
  });

  /* ----- catalogModels: the same approved models, the design's short shape ----- */
  const catalogModels = models.map((m) => ({
    name: str(m.name),
    provider: str(m.provider),
    context: num(m.context),
    priceIn: num(m.priceIn),
    priceOut: num(m.priceOut),
    latency: num(m.latency),
  }));

  /* ----- discovery: pending proposals, exactly as the discovery run saw them ----- */
  const discovery = proposals.map((p) => {
    const ev = p.evidence && typeof p.evidence === 'object' ? p.evidence : {};
    return {
      id: str(p.id),
      provider: str(p.provider),
      modelId: str(p.modelId),
      capacityClass: str(p.capacityClass),
      name: str(p.name) || str(p.upstream),
      context: num(p.context),
      priceIn: num(p.priceIn),
      priceOut: num(p.priceOut),
      latency: num(p.latency),
      found: relLabel(p.found),
      note: str(ev.note),
      privacy: null, // a proposal carries no privacy classification until it is approved
      evidence: {
        source: str(ev.source),
        endpoint: str(ev.endpoint),
        checked: relLabel(ev.checked),
        note: str(ev.note),
      },
    };
  });

  /* ----- aliases: the virtual models the router really answers ----- */
  const aliases = aliasesRaw.map((a) => ({
    alias: str(a.alias),
    target: str(a.target),
    why: str(a.why),
  }));

  /* ----- rules: fallback chains, the only routing rules the Hub stores ----- */
  const rules = arr(L.rules).map((r) => {
    const targets = arr(r.modelIds).map(modelName);
    return {
      id: str(r.id),
      name: str(r.name),
      desc: str(r.desc),
      cond: str(r.cond) || 'Unknown',
      target: targets.length ? targets[0] : (str(r.target) || 'Unknown'),
      fallback: targets.slice(1).join(' → '),
      hits: null, // the Hub keeps no per-rule hit counter
      on: !!r.on,
    };
  });

  /* Conditions offered to the rule editor: the ones real rules use. */
  const conditions = Array.from(new Set(rules.map((r) => r.cond).filter((c) => c && c !== 'Unknown')));

  /* ----- queue: the live routing queue, when the router has one ----- */
  const queue = arr(routing.queue).map((e, i) => ({
    id: str(e.id) || 'q' + (i + 1),
    task: str(e.task),
    client: str(e.client), // the queue entry carries no client id in the DB
    tier: str(e.tier) || 'Unknown',
    state: str(e.state),
    age: num(e.age),
    reason: str(e.reason),
    requested: str(e.requested),
    score: num(e.score), freeRank: e.freeRank || null,
    actual: modelName(e.actual), // the queue stores the model id; show its name
  }));

  /* ----- activity: real requests, newest first ----- */
  const clientName = {};
  for (const c of clientsRaw) clientName[str(c.id)] = str(c.name) || str(c.id);
  const activity = arr(L.activity).map((r) => ({
    id: str(r.id),
    t: str(r.t),
    requested: str(r.requested),
    model: str(r.model),
    provider: str(r.provider),
    status: num(r.status),
    latency: num(r.latency),
    tokens: num(r.tokens),
    path: str(r.path),
    client: clientName[str(r.client)] || str(r.client),
    cost: num(r.cost),
    failover: !!r.failover,
  }));

  /* ----- quality: real evaluation runs and the suites they belong to ----- */
  const evals = arr(L.evals).map((e) => ({
    id: str(e.id),
    at: whenLabel(e.at),
    suite: str(e.suite),
    model: modelName(e.model),
    score: num(e.score),
    cases: num(e.cases),
    cost: num(e.cost), // the run record keeps no cost column
    state: str(e.state) || 'done',
  }));
  const evalSuites = arr(L.suites).map((s) => str(s.name)).filter(Boolean);

  /* ----- incidents: real health events ----- */
  const incidents = arr(L.incidents).map((i) => ({
    id: str(i.id),
    at: whenLabel(i.at),
    provider: str(i.provider),
    kind: str(i.kind),
    impact: str(i.impact),
    state: str(i.state),
    minutes: num(i.minutes),
  }));

  /* ----- SLOs: the four the design shows, filled only from measured data ----- */
  const targetOf = (raw) => (raw === null || raw === undefined || raw === '' ? 'Not set' : str(raw));
  const targetNumber = (raw) => {
    const n = parseFloat(str(raw).replace(/[^0-9.]/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const answerTarget = targetOf(L.sloAnswer);
  const p50Target = targetOf(L.sloP50);
  const failoverTarget = targetOf(L.sloFailover);
  const successRate = num(stats.successRate);
  const p50 = num(stats.p50);
  const answerOk = successRate !== null && targetNumber(answerTarget) !== null
    ? successRate >= targetNumber(answerTarget) : null;
  const p50Ok = p50 !== null && targetNumber(p50Target) !== null
    ? p50 <= targetNumber(p50Target) : null;
  const requestsToday = num(stats.requests) || 0;
  const okToday = num(stats.ok) || 0;
  const slos = [
    {
      name: 'Answer rate',
      target: answerTarget,
      value: successRate === null ? 'Unknown' : (Math.round(successRate * 10) / 10).toFixed(1) + '%',
      ok: answerOk,
      note: requestsToday
        ? 'Today · ' + okToday + ' of ' + requestsToday + ' finished requests returned 2xx'
        : 'Today · no finished requests recorded yet',
    },
    {
      name: 'p50 latency',
      target: p50Target,
      value: p50 === null ? 'Unknown' : p50 + ' ms',
      ok: p50Ok,
      note: 'Today · median of the latencies the Hub measured',
    },
    {
      name: 'Failover success',
      target: failoverTarget,
      value: 'Unknown',
      ok: null,
      note: 'The Hub records each failover but no success rate for them',
    },
    {
      name: 'Queue wait',
      target: 'Not set',
      value: 'Unknown',
      ok: null,
      note: 'Queue wait time is not measured',
    },
  ];

  /* ----- clients: the agents/clients the Hub knows, connected or not ----- */
  const clients = clientsRaw.map((c) => ({
    id: str(c.id),
    name: str(c.name) || str(c.id),
    kind: str(c.kind) || 'Client',
    state: str(c.state) || 'detected',
    last: str(c.last) || 'Not connected',
    requests: num(c.requestCount) || 0,
    note: str(c.note),
    /* detection / registration / configuration / verified connection */
    lifecycle: {
      detected: !!(c.lifecycle && c.lifecycle.detected),
      registered: !!(c.lifecycle && c.lifecycle.registered),
      configured: !!(c.lifecycle && c.lifecycle.configured),
      verified: !!(c.lifecycle && c.lifecycle.verified),
    },
  }));

  /* ----- notifications: real alerts, read state included ----- */
  const notifications = arr(L.notifications).map((n) => ({
    id: str(n.id),
    /* rc.101: rawKind is the real signal kind (free_model_available etc.);
       kind alone was folded to info/warn, so clicking a waiting-approval
       notice went to Models instead of the approval list. */
    kind: str(n.rawKind) || str(n.kind) || 'info',
    model_id: str(n.modelId) || str(n.model_id),
    provider_id: str(n.providerId) || str(n.provider_id),
    title: str(n.title),
    desc: str(n.desc),
    page: str(n.page),
    read: !!n.read,
    action_state: str(n.action_state) || 'logged',
    action_detail: str(n.action_detail),
  }));

  /* ----- budgets: one row per agent the Hub keeps an amount for ----- */
  /* The Hub stores one monthly ceiling and a per-agent amount; it stores no
     per-agent spend, so the row carries the agent's own amount in `spent`
     rather than a fabricated spend figure. */
  const routingAgent = {};
  for (const a of arr(routing.agents)) routingAgent[str(a.id)] = a;
  const monthlyUsd = num(liveBudgets.monthlyUsd);
  const budgets = Object.entries(liveBudgets.agents && typeof liveBudgets.agents === 'object' ? liveBudgets.agents : {})
    .map(([id, amount]) => {
      const agent = routingAgent[id] || {};
      const client = clients.find((c) => c.id === id) || {};
      const paid = str(agent.paid);
      return {
        id,
        name: client.name || str(agent.name) || id,
        detail: [client.kind, str(agent.profile), str(agent.classification)].filter(Boolean).join(' · '),
        /* The Hub keeps a per-agent amount and no per-agent spend, so the row
           shows that amount as the cap and leaves spend unmeasured rather than
           presenting a cap as money already spent. */
        spent: null,
        budget: num(amount),
        requests: num(client.requests) || 0,
        /* paused only when the Hub says the agent has no paid access; null when
           the Hub does not describe the agent at all */
        paused: paid === 'none' ? true : paid ? false : null,
      };
    });

  /* ----- audit: real log rows ----- */
  const audit = arr(L.audit).map((a) => ({
    t: whenLabel(a.at),
    actor: str(a.actor) || 'system',
    action: str(a.action),
    target: str(a.detail),
    kind: auditKind(a.action),
  }));

  /* ----- insights: only real signals (health reasons + open incidents) ----- */
  const insights = [];
  arr(L.healthReasons).forEach((r, i) => {
    const code = str(r.code);
    insights.push({
      id: 'hr' + (i + 1),
      tone: HEALTH_TONES[code] || 'info',
      title: HEALTH_TITLES[code] || str(r.label).split(' — ')[0],
      body: str(r.label),
      action: str(r.actionLabel) || 'Open',
      page: str(r.action),
      metric: null, // the reason carries no number of its own
      metricLabel: '',
    });
  });
  arr(L.incidents).filter((i) => str(i.state) === 'open').forEach((inc, i) => {
    insights.push({
      id: 'inc' + (i + 1),
      tone: 'warn',
      title: str(inc.kind) + ' · ' + str(inc.provider),
      body: str(inc.impact) || str(inc.kind),
      action: 'View reliability',
      page: 'reliability',
      metric: null,
      metricLabel: '',
    });
  });

  /* ----- charts: the 24 hourly buckets the Hub measured today ----- */
  const hourly = (v) => {
    const out = arr(v).slice(0, 24).map((n) => num(n) || 0);
    while (out.length < 24) out.push(0); // hours with no row really had no traffic
    return out;
  };

  /* ----- settings: the design's field names over the live settings ----- */
  const settings = {
    gatewayName: str(liveSettings.gatewayName) || 'NIKA Hub',
    port: str(liveSettings.port) || str(port),
    defaultProvider: str(liveSettings.defaultProvider),
    defaultModel: str(liveSettings.defaultModel),
    timeout: num(liveSettings.timeout),
    retries: num(liveSettings.retries),
    autoRetry: !!liveSettings.autoRetry,
    streaming: !!liveSettings.stream,
    logPrompts: !!liveSettings.logPrompts,
    confidentialRouting: str(liveSettings.confidentialRouting) === 'approved_cloud' ? 'approved_cloud' : 'local_only',
    autoLockSeconds: num(liveSettings.autoLockSeconds) || 0,
    requireKey: !!liveSettings.requireKey,
    retention: str(liveSettings.retention) || 'Unknown',
    telemetry: !!liveSettings.telemetry,
    language: languageName(L.language),
    logLevel: str(liveSettings.logLevel) || 'Unknown',
    density: str(L.density) || 'comfortable',
    /* the owner's sidebar width, stored by /api/settings */
    sidebarWidth: num(liveSettings.sidebarWidth) || 0,
    healthInterval: str(L.healthInterval),
    lastRestart: '', // the live-data layer exposes no restart timestamp
  };

  /* ----- profile: the owner of this workspace ----- */
  const profile = {
    name: str(liveProfile.name) || 'Owner',
    role: str(liveProfile.role) || 'This machine',
    initial: str(liveProfile.initial),
    avatar: str(liveProfile.avatar),
  };

  /* Measured totals for today — the only numbers the screens may present as
     requests, answered share, spend or latency. Nothing here is derived from a
     guess: a value the Hub has not measured stays null and the screen shows a
     dash. */
  const totals = {
    requests: num(stats.requests),
    ok: num(stats.ok),
    failed: num(stats.failed),
    successRate: num(stats.successRate),
    p50: num(stats.p50),
    spend: num(stats.spend),
    since: stats.since || null,
    budget: num(L.budgets && L.budgets.monthlyUsd),
  };

  /* Brain card payload: real brainStatus, or honest Unknown/off shape.
   * Mode is advisory; score is reliability (quality not measured). */
  const brainRaw = safe(() => require('./hub2').brainStatus(db), null);
  const brain = brainRaw ? {
    available: !!brainRaw.available,
    enabled: !!brainRaw.enabled,
    paused: !!brainRaw.paused,
    mode: str(brainRaw.mode) || 'UNKNOWN',
    modeDescription: str(brainRaw.mode_description),
    modeEffect: str(brainRaw.mode_effect),
    scoreLabel: str(brainRaw.score_label) || 'reliability score (answer quality not measured)',
    learning: {
      totalOutcomes: num(brainRaw.learning && brainRaw.learning.totalOutcomes) || 0,
      successes: num(brainRaw.learning && brainRaw.learning.successes) || 0,
      failures: num(brainRaw.learning && brainRaw.learning.failures) || 0,
      routes: num(brainRaw.learning && brainRaw.learning.routes) || 0,
      qualitySamples: num(brainRaw.learning && brainRaw.learning.qualitySamples) || 0,
      recording: !!(brainRaw.learning && brainRaw.learning.recording),
      adaptive: !!(brainRaw.learning && brainRaw.learning.adaptive),
    },
    voice: arr(brainRaw.voice).slice(0, 3).map((v) => ({
      level: str(v.level), what: str(v.what), did: str(v.did), at: str(v.at),
    })),
    dormant: brainRaw.dormant || null,
  } : {
    available: false, enabled: false, paused: false, mode: 'UNKNOWN',
    modeDescription: 'Brain status unavailable.', modeEffect: 'advisory',
    scoreLabel: 'reliability score (answer quality not measured)',
    learning: { totalOutcomes: 0, successes: 0, failures: 0, routes: 0,
      qualitySamples: 0, recording: false, adaptive: false },
    voice: [], dormant: null,
  };

  return {
    brain,
    stats: totals,
    catalog,
    seedProviders,
    termsReconfirmation,
    /* Catalogue entries with no provider record: available/detected only,
       each with its own explicit Connect control. */
    detectedProviders: arr(L.detected).map((d) => ({
      id: str(d.id),
      name: str(d.name) || str(d.id),
      short: shortOf(d.name || d.id),
      subtitle: str(d.subtitle) || 'Provider catalogue',
      state: str(d.state) || 'available',
      status: str(d.state) || 'available',
      reason: str(d.reason),
      canConnect: true,
      hasCredentials: false,
      models: num(d.models),
    })),
    models: modelsOut,
    catalogModels,
    discovery,
    aliases,
    rules,
    conditions,
    queue,
    autoDisplay: str(routing.autoDisplay) || 'NIKA Hub Auto',
    activeModel: str(routing.activeModel) || null,
    activity,
    lastAttempts: safe(()=>db.prepare(`SELECT provider,model_id,status,detail error,latency_ms,at
      FROM request_attempts ORDER BY at DESC LIMIT 12`).all().map(r=>({
      provider:str(r.provider),model:str(r.model_id),status:str(r.status),
      error:str(r.error).slice(0,160),latency:num(r.latency_ms),at:whenLabel(r.at)})),[]),
    evals,
    evalSuites,
    incidents,
    slos,
    clients,
    clientModelLists: (L.clientModelLists && typeof L.clientModelLists === 'object') ? L.clientModelLists : {},
    notifications,
    budgets,
    audit,
    insights,
    series: hourly(L.series),
    usageSeries: hourly(L.seriesHourlyCost),
    /* The screens scale one model list by these factors. Emitting today's real
       numbers means every range factor is exactly 1 — a switch of range never
       multiplies a measured number by a guess. Per-range totals the database
       really holds stay available in the live layer (usageByRange). */
    rangeFactors: { today: 1, '7d': 1, '30d': 1 },
    settings,
    profile,
  };
}

module.exports = { buildHubData };
