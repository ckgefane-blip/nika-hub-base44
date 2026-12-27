'use strict';
/* Base44 design/layout preserved; all placeholder/sample surfaces
   removed (rc.39). Data is live DB state injected here; Unknown
   where unmeasured. No generated requests, scores or claims.

   Live wiring notes (rc38 audit):
   - app-features.js / app-routing.js carry their OWN liveClients /
     liveLedger / defaultRouting copies, so overriding NikaData
     alone is shadowed. seed() therefore pre-populates extras, routing,
     ops, evals and budgets with real DB rows (real ids throughout).
   - Unknown latency / capacity / context / price stay null. Nothing
     is invented (no 128000 context, no 0 ms latency).
   - localStorage is not wiped: only UI preferences (sidebar width,
     filters, range, a pre-existing avatar) are carried into the fresh
     live seed; theme (System default), density, language (10) and
     profile come from backend settings. */
const fs = require('fs'), path = require('path');
const CS = require('./clientstatus');
const LIFE = require('./lifecycle');
const DIR = path.join(__dirname, '..', 'public', 'base44');
const ORDER = ['shell-top.html', 'app.css', 'shell-mid.html', 'live-data.js',
  'gateway-api-live.js', 'app-routing.js', 'app-features.js', 'app-ops.js',
  'app-pages.js', 'app-screens.js', 'app-guide.js', 'script-break.html', 'app.js', 'shell-end.html'];
let cache = null;
function parts() {
  if (cache) return cache;
  const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
  cache = ORDER.map(f => read(f).replaceAll('__NIKA_VERSION__', VERSION.replace(/^v/, '')));
  cache.logos = { light: read('logo-light.txt').trim(), dark: read('logo-dark.txt').trim() };
  return cache;
}
const escJson = o => JSON.stringify(o).replace(/</g, '\\u003c');
const VERSION = (() => { try { return 'v' + require('../package.json').version; } catch { return 'Unknown'; } })();
const LANGUAGES = [['en', 'English'], ['ru', 'Русский'], ['yo', 'Yorùbá'], ['ar', 'العربية'],
  ['fr', 'Français'], ['es', 'Español'], ['pt', 'Português'], ['de', 'Deutsch'],
  ['hi', 'हिन्दी'], ['zh', '中文']];

function relTime(iso, future) {
  const t = Date.parse(iso); if (!t) return 'Unknown';
  const s = Math.round((future ? t - Date.now() : Date.now() - t) / 1000);
  if (s < 45) return future ? 'in under a minute' : 'just now';
  const m = Math.round(s / 60); if (m < 60) return future ? 'in ' + m + ' minute' + (m===1?'':'s') : m + ' minute' + (m===1?'':'s') + ' ago';
  const h = Math.round(m / 60); if (h < 24) return future ? 'in ' + h + ' hour' + (h===1?'':'s') : h + ' hour' + (h===1?'':'s') + ' ago';
  const d = Math.round(h / 24); return future ? 'in ' + d + ' day' + (d===1?'':'s') : d + ' day' + (d===1?'':'s') + ' ago';
}
const TINTS = { anthropic:['#fbeee9','#c96442'], openai:['#eef3f0','#1f3d33'], google:['#eef3fe','#2f6fd6'],
  groq:['#fdeeee','#c9503c'], mistral:['#fff3e6','#d97a16'], cerebras:['#eaf6f3','#0e7a5c'],
  cloudflare:['#fff1e6','#e07a1f'], nvidia:['#eef6e6','#5a8f1f'], openrouter:['#f0eefc','#5b4bc4'],
  together:['#eef3fe','#2f6fd6'], cohere:['#eef6f3','#2f7a5c'], fireworks:['#fdeef4','#c23a6e'], deepinfra:['#eef2f7','#41504a'] };
function liveData(db, port, setting) {
  const q = (s, ...a) => { try { return db.prepare(s).all(...a); } catch { return []; } };
  const one = (s, ...a) => { try { return db.prepare(s).get(...a); } catch { return null; } };
  const set = k => { try { const v = setting(k); return v === undefined ? null : v; } catch { return null; } };
  const setJson = (k, dflt) => { try { const v = JSON.parse(set(k) || 'null'); return v == null ? dflt : v; } catch { return dflt; } };
  const num = v => (v === null || v === undefined || v === '' || isNaN(+v)) ? null : +v;
  let H = null, getKeyUrl = null, GW = null;
  try { H = require('./hero'); } catch { H = null; }
  try { getKeyUrl = require('./catalog').getKeyUrl; } catch { getKeyUrl = null; }
  try { GW = require('./gateway'); } catch { GW = null; }

  const ceiling = num(set('paid_ceiling_usd')) || 0;
  const modelHealth = setJson('model_health', {});
  const overrides = setJson('model_overrides', {});
  const agentProfiles = setJson('agent_profiles', {});
  const modelPrivacy = setJson('model_privacy', {});
  const chainConds = setJson('chain_conditions', {});
  const autoState = setJson('auto_clients_state', {});
  const autoResults = (autoState && autoState.results) || {};
  const circuits = setJson('circuit_state', {});

  /* ---------- providers / keys / capacity ---------- */
  const keyAgg = {};
  for (const k of q(`SELECT provider_id, COUNT(*) n,
      MAX(last_test_at) last_test_at, MAX(last_used_at) last_used_at
      FROM provider_keys WHERE enabled=1 GROUP BY provider_id`)) keyAgg[k.provider_id] = k;
  const keyTest = {};
  for (const k of q(`SELECT provider_id, last_test_ok, last_error FROM provider_keys
      WHERE enabled=1 ORDER BY COALESCE(last_test_at, created_at) DESC`))
    if (!(k.provider_id in keyTest)) keyTest[k.provider_id] = k;
  const pools = q('SELECT * FROM capacity_pools');
  const usedByModel = {};
  for (const u of q('SELECT model_id, COALESCE(SUM(tokens),0) t FROM usage_ledger GROUP BY model_id'))
    usedByModel[u.model_id] = u.t;
  const capByProvider = {};
  for (const p of pools) {
    if (p.quota_tokens === null || p.quota_tokens === undefined) continue;
    const c = capByProvider[p.provider_id] = capByProvider[p.provider_id] || { remaining: 0, total: 0 };
    c.remaining += +p.quota_tokens || 0;
    c.total += (+p.quota_tokens || 0) + (usedByModel[p.model_id] || 0);
  }
  const latByProvider = {}, latByModel = {};
  for (const r of q(`SELECT provider, upstream_model, AVG(latency_ms) avg_ms, COUNT(*) n
      FROM requests WHERE latency_ms IS NOT NULL GROUP BY provider, upstream_model`)) {
    if (r.upstream_model) latByModel[r.provider + '/' + r.upstream_model] = Math.round(r.avg_ms);
  }
  for (const r of q(`SELECT provider, AVG(latency_ms) avg_ms FROM requests
      WHERE latency_ms IS NOT NULL AND provider IS NOT NULL GROUP BY provider`))
    latByProvider[r.provider] = Math.round(r.avg_ms);
  const recentErr = {};
  for (const r of q(`SELECT provider, status, error, created_at FROM requests
      WHERE provider IS NOT NULL ORDER BY created_at DESC LIMIT 200`))
    if (!(r.provider in recentErr)) recentErr[r.provider] = r;

  const providerRows = q('SELECT * FROM providers ORDER BY name');
  const providers = providerRows.map(p => {
    /* The lifecycle module owns what a provider's state actually is; the
       display status above is only that state folded for the screens. */
    const life = (() => { try { return LIFE.stateOf(db, p.id, p); } catch { return null; } })();
    const keys = keyAgg[p.id] ? keyAgg[p.id].n : 0;
    const cap = capByProvider[p.id];
    const healths = Object.values(modelHealth).filter(h => h && h.provider === p.id);
    const checked = [keyAgg[p.id] && keyAgg[p.id].last_test_at,
      ...healths.map(h => h.last_checked)].filter(Boolean).sort().pop() || null;
    const circ = circuits[p.id];
    const last = recentErr[p.id];
    /* Verified is the lifecycle's fact — an explicit owner Connect recorded by
       the Hub. A key test or a green model listing is evidence, never a
       connection, so it cannot make a provider read as Connected. */
    const verified = life ? !!life.verified : false;
    let status = 'not_connected', statusReason = 'No key stored';
    if (p.enabled && (keys > 0 || p.kind === 'local')) {
      status = verified ? 'connected' : 'not_verified';
      statusReason = verified ? 'Key verified' : 'Key stored — never verified. Open Manage and Test connection.';
      const cooled = q(`SELECT MAX(cooldown_until) cu FROM provider_keys WHERE provider_id=? AND enabled=1`, p.id)[0];
      if (circ && circ.benched) { status = 'failed'; statusReason = 'Benched by owner'; }
      else if ((circ && circ.state === 'open') || (cooled && cooled.cu && Date.parse(cooled.cu) > Date.now()) ||
        (last && last.status !== 'ok' && last.status !== 'cached' &&
        /\b429\b|rate.?limit|quota/i.test(String(last.error || '')) &&
        Date.now() - Date.parse(last.created_at || 0) < 30 * 60 * 1000)) {
        status = 'rate_limited';
        statusReason = 'Rate limited (429)' + (cooled && cooled.cu && Date.parse(cooled.cu) > Date.now()
          ? ' — resets ' + new Date(cooled.cu).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}) : ' — Auto fails over to another route');
      }
      else if (healths.length && healths.every(h => h.status === 'red')) { status = 'unreachable'; statusReason = 'All models failing health checks'; }
    }
    return {
      id: p.id, name: p.name || p.id, subtitle: p.base_url || '',
      status, statusReason, verified, enabled: !!p.enabled, baseUrl: p.base_url || '',
      state: life ? life.state : status, lifecycle: life,
      canConnect: life ? !!life.can_connect : false,
      canDisconnect: life ? !!life.can_disconnect : false,
      hasCredentials: life ? !!life.has_credentials : keys > 0,
      billingOn: (()=>{try{return JSON.parse(db.prepare("SELECT v FROM settings WHERE k='provider_billing'").get()?.v||'{}')[p.id]?.on===true}catch{return false}})(),
      billingConfirmedNoBilling: (()=>{try{return JSON.parse(db.prepare("SELECT v FROM settings WHERE k='provider_billing'").get()?.v||'{}')[p.id]?.confirmed_no_billing===true}catch{return false}})(),
      pendingModels: (one('SELECT COUNT(*) c FROM discovery_proposals WHERE provider=? AND status=?', p.id, 'pending')||{}).c || 0,
      latency: latByProvider[p.id] !== undefined ? latByProvider[p.id] : null,
      capacity: cap && cap.total > 0 ? Math.max(0, Math.min(100, Math.round(cap.remaining / cap.total * 100))) : null,
      capacityLabel: cap && cap.total > 0 ? Math.round(cap.remaining / cap.total * 100) + '%' : 'Unknown',
      terms: (() => { try { const t = q('SELECT * FROM hub_provider_terms WHERE provider_id=?', p.id)[0];
        return t ? { approved: !!t.approved_internal, approvedAt: t.approved_at, approvedBy: t.approved_by, notes: t.notes,
            needsReconfirm: t.terms_class === 'needs_reconfirm' }
          : { approved: false, approvedAt: null, approvedBy: null, needsReconfirm: false, notes: 'Not approved — public material only' }; }
        catch { return { approved: false, approvedAt: null, approvedBy: null, needsReconfirm: false, notes: 'Not approved — public material only' }; } })(),
      get termsApproved() { return this.terms.approved; },
      termsClass: (() => { try { const t = q('SELECT terms_class FROM hub_provider_terms WHERE provider_id=?', p.id)[0];
        return t ? t.terms_class : 'unknown'; } catch { return 'unknown'; } })(),
      capacityRemainingTokens: cap ? cap.remaining : null,
      capacityTotalTokens: cap ? cap.total : null,
      checked: checked ? relTime(checked) : 'Never checked', checkedAt: checked,
      capacityNote: (() => { const b = q(`SELECT kind,reset_at FROM hub_quota_buckets WHERE provider_id=? AND reset_at IS NOT NULL ORDER BY reset_at LIMIT 1`, p.id)[0];
        if (cap && cap.total > 0) return b ? 'Resets ' + relTime(b.reset_at, true) : 'Measured from provider limits';
        return 'Capacity not measured'; })(),
      retries: healths.reduce((m, h) => Math.max(m, h.consecutive_failures || 0), 0),
      apiKeySet: keys > 0, keyCount: keys,
      keyHint: keys > 0 ? '•••• vault (' + keys + ' key' + (keys === 1 ? '' : 's') + ')' : null,
      lastTestOk: keyTest[p.id] ? (keyTest[p.id].last_test_ok == null ? null : !!keyTest[p.id].last_test_ok) : null,
      lastError: keyTest[p.id] ? (keyTest[p.id].last_error || null) : null
    };
  });
  const providerById = Object.fromEntries(providers.map(p => [p.id, p]));

  /* ---------- catalog (presets + custom providers) ---------- */
  const presets = q('SELECT * FROM catalog_presets ORDER BY verified DESC, name');
  const catalog = presets.map(p => ({
    id: p.id, name: p.name,
    subtitle: p.free_tier || p.base_url || 'Provider',
    tint: (TINTS[p.id]||['#eef2f0','#41504a'])[0], accent: (TINTS[p.id]||['#eef2f0','#41504a'])[1],
    latency: providerById[p.id] ? providerById[p.id].latency : null,
    capacity: providerById[p.id] ? providerById[p.id].capacity : null,
    verified: !!p.verified, capacityClass: p.capacity_class || null,
    getKeyUrl: getKeyUrl ? (getKeyUrl(p) || null) : (p.docs_url || null),
    docsUrl: p.docs_url || null, baseUrl: p.base_url || ''
  }));
  for (const p of providers)
    if (!catalog.some(c => c.id === p.id))
      catalog.push({ id: p.id, name: p.name, subtitle: p.baseUrl || 'Custom endpoint',
        tint: '#eef2f0', accent: '#41504a', latency: p.latency, capacity: p.capacity,
        verified: false, capacityClass: null, getKeyUrl: null, docsUrl: null, baseUrl: p.baseUrl });
  /* Catalogue entries the Hub knows but has never connected. They are listed
     so the owner can connect them explicitly — never as providers, keys or
     connections. Detection creates nothing. */
  const detected = [];
  try {
    const known = new Set(providers.map(p => p.id));
    for (const c of catalog) {
      if (known.has(c.id)) continue;
      const s = LIFE.stateOf(db, c.id, null);
      if (!s) continue;
      detected.push({ id: c.id, name: c.name, subtitle: c.subtitle,
        state: s.state, reason: s.reason, hasCredentials: false, models: s.models });
    }
  } catch { /* catalogue unavailable — no detected rows rather than invented ones */ }

  const keyPages = {};
  for (const c of catalog) if (c.getKeyUrl)
    keyPages[c.id] = { url: c.getKeyUrl, note: 'Create a key on the official ' + c.name + ' page, then paste it here. It is stored vault-encrypted in the Hub only.' };

  /* ---------- models ---------- */
  const models = q(`SELECT * FROM models WHERE approved=1 AND enabled=1 ORDER BY display_name, id`)
    .map(m => {
      const h = modelHealth[m.id] || {};
      const prov = providerById[m.provider_id];
      let caps = {};
      try { caps = JSON.parse(m.capabilities || '{}') || {}; } catch { caps = {}; }
      return {
        id: m.id, name: m.upstream_id || m.display_name || m.id,
        displayName: m.display_name || m.upstream_id || m.id,
        provider: m.provider_id,
        context: num(m.context_limit),
        priceIn: num(m.price_in), priceOut: num(m.price_out),
        latency: h.latency_ms !== null && h.latency_ms !== undefined ? Math.round(h.latency_ms)
          : (latByModel[m.id] !== undefined ? latByModel[m.id] : null),
        privacy: modelPrivacy[m.id] || caps.privacy ||
          (m.capacity_class === 'local' ? 'confidential' : 'internal'),
        capacityClass: m.capacity_class || null,
        effectiveCapacityClass: GW ? GW.effectiveClass(m) : (m.capacity_class || 'paid'),
        chatCapable: H ? (H.modalitiesOf(m).includes('chat') && !H.chatIncompatible(m)) : true,
        termsApproved: !!(prov && prov.termsApproved),
        providerEnabled: !!(prov && prov.enabled),
        health: h.status || 'unknown', healthProof: h.proof || null, healthCheckedAt: h.last_checked || null,
        apiKeySet: m.capacity_class === 'local' ? true : !!(prov && prov.apiKeySet),
        apiKeyHint: prov && prov.keyHint ? prov.keyHint : null,
        baseUrl: prov ? prov.baseUrl : '',
        modality: H ? H.modalitiesOf(m).join('+') : (m.modality || 'chat'),
        quality: num(m.quality), override: overrides[m.id] || null,
        upstreamId: m.upstream_id || null, capabilities: caps
      };
    });
  const modelById = Object.fromEntries(models.map(m => [m.id, m]));

  /* ---------- discovery proposals (real proposal ids) ---------- */
  const proposals = q(`SELECT * FROM discovery_proposals WHERE status='pending'
      ORDER BY score DESC, created_at DESC LIMIT 1000`).map(p => {
    const upstream = String(p.model_id || '').includes('/')
      ? String(p.model_id).slice(String(p.model_id).indexOf('/') + 1) : (p.model_id || '');
    return {
      id: p.id, provider: p.provider, modelId: p.model_id,
      name: p.display_name || upstream || p.id, upstream,
      context: num(p.context_limit),
      priceIn: num(p.price_in), priceOut: num(p.price_out),
      latency: null, capacityClass: p.capacity_class || null,
      found: p.created_at || '',
      evidence: {
        source: 'Provider catalogue (' + p.provider + ')',
        checked: p.created_at || '',
        endpoint: p.evidence_url || '/models',
        note: 'Live discovery proposal ' + p.id + ' for ' + p.model_id +
          '. Nothing is added until you click Add.' +
          (p.quota ? ' Quota: ' + p.quota + '.' : '') +
          (p.terms_flag ? ' Terms: ' + p.terms_flag + '.' : '')
      }
    };
  });

  /* ---------- usage / series / activity (real requests) ---------- */
  const usageFor = days => {
    const since = days === 0
      ? new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z'
      : new Date(Date.now() - days * 864e5).toISOString();
    return q(`SELECT upstream_model name, provider, COUNT(*) requests,
        COALESCE(SUM(tokens_in + tokens_out),0) tokens,
        COALESCE(SUM(cost_usd),0) cost
        FROM requests WHERE created_at >= ? AND status IN ('ok','cached')
        GROUP BY upstream_model, provider ORDER BY requests DESC LIMIT 100`, since)
      .map(u => ({ name: u.name || 'unknown', provider: u.provider || '',
        requests: u.requests, tokens: u.tokens, cost: u.cost }));
  };
  const usageByRange = { today: usageFor(0), '7d': usageFor(7), '30d': usageFor(30) };
  /* rc.52: ONE window/filter for every Overview KPI. Requests = terminal
     requests in range; success = ok+cached / terminal; p50 = median of
     measured latencies in same range. They now reconcile. */
  const overviewStats = {};
  for (const [range, days] of [['today',0],['7d',7],['30d',30]]) {
    const since = days === 0 ? new Date(new Date().setHours(0,0,0,0)).toISOString()
      : new Date(Date.now() - days * 864e5).toISOString();
    const rows = q(`SELECT status, latency_ms, cost_usd FROM requests
      WHERE created_at >= ? AND status IN ('ok','cached','error','blocked','interrupted')`, since);
    const ok = rows.filter(r => r.status === 'ok' || r.status === 'cached').length;
    const lats = rows.map(r => r.latency_ms).filter(v => v !== null && v !== undefined).sort((a,b)=>a-b);
    overviewStats[range] = { requests: rows.length, ok, failed: rows.length - ok,
      successRate: rows.length ? ok / rows.length * 100 : null,
      p50: lats.length ? lats[Math.floor(lats.length/2)] : null,
      spend: rows.reduce((a,r)=>a+(r.cost_usd||0),0), since };
  }
  const series = new Array(24).fill(0);
  const seriesHourlyCost = new Array(24).fill(0);
  for (const r of q(`SELECT substr(created_at,12,2) h, COALESCE(SUM(cost_usd),0) cost FROM requests
      WHERE substr(created_at,1,10) = date('now') GROUP BY h`)) {
    const h = parseInt(r.h, 10);
    if (h >= 0 && h < 24) seriesHourlyCost[h] = r.cost;
  }
  for (const r of q(`SELECT substr(created_at,12,2) h, COUNT(*) n FROM requests
      WHERE substr(created_at,1,10) = date('now') GROUP BY h`)) {
    const h = parseInt(r.h, 10);
    if (h >= 0 && h < 24) series[h] = r.n;
  }
  const seriesByDay = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
    const row = one(`SELECT COUNT(*) n, COALESCE(SUM(tokens_in+tokens_out),0) tokens,
      COALESCE(SUM(cost_usd),0) cost FROM requests WHERE substr(created_at,1,10)=?`, d);
    seriesByDay.push({ day: d, requests: row ? row.n : 0,
      tokens: row ? row.tokens : 0, cost: row ? row.cost : 0 });
  }
  const httpStatus = r => {
    if (r.status === 'ok' || r.status === 'cached') return 200;
    const m = String(r.error || '').match(/\b(4\d\d|5\d\d)\b/);
    if (m) return +m[1];
    if (r.status === 'blocked') return 403;
    if (r.status === 'interrupted') return 499;
    return 500;
  };
  const activity = q(`SELECT * FROM requests ORDER BY created_at DESC LIMIT 100`).map(r => ({
    id: r.id, at: r.created_at || '',
    t: r.created_at ? new Date(r.created_at).toLocaleTimeString('en-GB') : '', /* rc.113 local time, was UTC slice */
    requested: r.requested_model || '', model: r.upstream_model || '',
    provider: r.provider || '', client: r.client_id || '',
    status: httpStatus(r), rawStatus: r.status || '',
    latency: r.latency_ms === null || r.latency_ms === undefined ? null : r.latency_ms,
    tokens: (r.tokens_in || 0) + (r.tokens_out || 0),
    cost: r.cost_usd || 0, fallback: !!r.fallback,
    classification: r.classification || null, error: r.error || null,
    path: r.modality === 'embeddings' ? '/v1/embeddings'
      : r.modality && r.modality !== 'chat' ? '/v1/' + r.modality
      : '/v1/chat/completions'
  }));

  /* ---------- clients (DB rows, real ids) ---------- */
  const tokenAgg = {};
  for (const t of q(`SELECT client_id, COUNT(*) n, MAX(suffix) suffix, MAX(last_used_at) last_used
      FROM client_tokens WHERE revoked=0 GROUP BY client_id`)) tokenAgg[t.client_id] = t;
  const trafficAgg = {};
  for (const t of q(`SELECT client_id, COUNT(*) n, MAX(created_at) last FROM requests GROUP BY client_id`))
    trafficAgg[t.client_id] = t;
  const lastReq = {};
  for (const r of q(`SELECT id,client_id,status,requested_model,provider,upstream_model,error,created_at,modality,hub_version,boot_id
      FROM requests WHERE client_id IS NOT NULL ORDER BY created_at DESC LIMIT 500`))
    if (!(r.client_id in lastReq)) lastReq[r.client_id] = r;
  const bootCtx = { version: VERSION.replace(/^v/, ''),
    bootId: set('gateway_boot_id'), bootAt: set('gateway_boot_at') };
  const clearedFor = cid => { const m = setJson('client_status_cleared_' + cid, null);
    return m && m.request_id ? m.request_id : null; };
  const clients = q(`SELECT * FROM clients ORDER BY CASE id WHEN 'jael-ai' THEN 0 ELSE 1 END, name`)
    .map(c => {
      const auto = autoResults[c.id] || {};
      const traffic = trafficAgg[c.id];
      const lr = lastReq[c.id] || null;
      /* rc.60: only a request served by THIS gateway process/version is
         current evidence. Older/previous-process/cleared requests are
         history (kept in Activity), never current Connected/failing. */
      const assess = CS.assessLastRequest(lr,
        { ...bootCtx, clearedRequestId: clearedFor(c.id) });
      const cur = assess.current ? lr : null;
      const lastOk = !!(cur && (cur.status === 'ok' || cur.status === 'cached'));
      const verified = lastOk; // rc.53: any traffic (incl 403) is NOT connected
      const manual = c.id === 'claude-desktop' || c.id === 'grok-build' || auto.via === 'manual' || auto.format === 'manual';
      const connected = !!(c.enabled && lastOk && auto.status !== 'disconnected');
      const failing = !!(cur && !lastOk && cur.status !== 'running');
      const hasToken = !!(tokenAgg[c.id] && tokenAgg[c.id].n > 0);
      return {
        id: c.id, name: c.name, kind: c.kind || 'Client',
        state: connected ? 'connected' : 'detected',
        status: connected ? 'connected' : failing ? 'configured_not_working' : ((lr || auto.status === 'connected' || (hasToken && manual)) ? 'configured_unverified' : auto.status === 'disconnected' ? 'disconnected' : 'detected'),
        gatewayVersion: bootCtx.version, gatewayBootAt: bootCtx.bootAt,
        lastRequest: lr ? { id: lr.id, at: lr.created_at, status: lr.status, requested: lr.requested_model,
          provider: lr.provider, model: lr.upstream_model, hubVersion: lr.hub_version || null,
          current: assess.current, stale: assess.stale, cleared: assess.cleared,
          staleReason: assess.reason,
          error: lr.error ? String(lr.error).slice(0, 240) : null } : null,
        manual, enabled: !!c.enabled,
        endpoint: 'http://127.0.0.1:' + port,
        token: tokenAgg[c.id] ? 'nik_••••' + (tokenAgg[c.id].suffix || '') : '',
        tokenCount: tokenAgg[c.id] ? tokenAgg[c.id].n : 0,
        /* Four separate lifecycle facts, never collapsed into one claim: the
           agent is installed on this PC (detected), it has a row in this Hub
           (registered), its own config points here with a Hub token
           (configured), and a real request through the Hub proved it
           (verified). */
        lifecycle: { detected: true, registered: true,
          configured: !!(hasToken || lr || auto.status === 'connected'), verified },
        trafficVerified: verified, requestCount: traffic ? traffic.n : 0,
        last: c.last_seen || (traffic && traffic.last) || 'Not connected',
        lastSeen: c.last_seen || null,
        profile: c.profile || 'auto:free-first',
        budgetUsd: num(c.budget_usd) || 0,
        note: failing ? 'Last request failed (' + (lr.status || 'error') + ')' +
            (lr.error ? ': ' + String(lr.error).slice(0, 180) : '') +
            (/terms|TERMS_NOT_APPROVED|provider_terms/.test(String(lr.error||''))
              ? ' — approve a provider for internal material in Providers → select the provider → Configuration → Data terms → Approve for internal material, then retry.' : '')
          : connected ? 'Connected — last real request succeeded on ' + bootCtx.version +
            (lr && lr.upstream_model ? ' via ' + (lr.provider || '') + '/' + lr.upstream_model : '') + '.'
          : (lr && assess.stale) ? CS.staleNote(lr, assess, bootCtx) +
              (manual ? ' Manual setup — Gateway form in ' + c.name + '.' : '')
          : manual ? 'Manual setup — Gateway form in ' + c.name + '. Hub never writes its config. Connected only after a real request succeeds.'
          : (auto.detail || '')
      };
    });

  /* ---------- capacity ledger (per provider, real pools/usage) ---------- */
  const ledgerFor = days => {
    const since = new Date(Date.now() - days * 864e5).toISOString();
    const delivered = {}, paid = {}, wasted = {}, remaining = {}, expiring = {};
    for (const u of q(`SELECT provider, capacity_class, COALESCE(SUM(tokens),0) t,
        COALESCE(SUM(cost_usd),0) cost FROM usage_ledger WHERE at >= ? GROUP BY provider, capacity_class`, since)) {
      if (!u.provider) continue;
      delivered[u.provider] = (delivered[u.provider] || 0) + u.t;
      if (u.capacity_class === 'paid' || u.capacity_class === 'limited_time_paid')
        paid[u.provider] = (paid[u.provider] || 0) + u.cost;
    }
    for (const p of pools) {
      if (p.quota_tokens === null || p.quota_tokens === undefined) continue;
      remaining[p.provider_id] = (remaining[p.provider_id] || 0) + (+p.quota_tokens || 0);
      if (p.expires_at && Date.parse(p.expires_at) - Date.now() < 30 * 864e5 &&
          Date.parse(p.expires_at) > Date.now())
        expiring[p.provider_id] = (expiring[p.provider_id] || 0) + (+p.quota_tokens || 0);
    }
    for (const e of q(`SELECT cp.provider_id provider, COALESCE(SUM(qe.amount),0) a
        FROM quota_events qe JOIN capacity_pools cp ON cp.id = qe.pool_id
        WHERE qe.kind='expired' AND qe.at >= ? GROUP BY cp.provider_id`, since))
      wasted[e.provider] = e.a;
    const ids = [...new Set([...providers.map(p => p.id), ...Object.keys(delivered),
      ...Object.keys(remaining)])];
    return ids.map(id => ({
      provider: id,
      delivered: (delivered[id] || 0) / 1e6,
      remaining: (remaining[id] || 0) / 1e6,
      remainingKnown: id in remaining,
      expiring: (expiring[id] || 0) / 1e6,
      wasted: (wasted[id] || 0) / 1e6,
      paid: paid[id] || 0
    })).filter(r => r.delivered || r.remaining || r.paid || providerById[r.provider]);
  };
  const ledgerByRange = { '7': ledgerFor(7), '30': ledgerFor(30),
    '90': ledgerFor(90), all: ledgerFor(3650) };

  /* ---------- routing: queue / tiers / agents / chains ---------- */
  let queueEntries = [], switches = [], strategy = null;
  try {
    if (H && H.queue) {
      const qq = H.queue(db);
      queueEntries = qq.entries || [];
      switches = qq.switches || [];
    }
    if (H && H.getStrategy) strategy = H.getStrategy(db);
  } catch { queueEntries = []; }
  if (!queueEntries.length && models.length) {
    /* DB fallback if hero queue is unavailable: approved models in
       manual order, paid blocked at a $0 ceiling. */
    const manual = (strategy && strategy.manual_order) || setJson('manual_order', []);
    const ordered = [...models].sort((a, b) => {
      const ai = manual.indexOf(a.id), bi = manual.indexOf(b.id);
      return (ai < 0 ? 1e9 : ai) - (bi < 0 ? 1e9 : bi);
    });
    queueEntries = ordered.map((m, i) => ({
      position: i + 1, model_id: m.id, provider: m.provider,
      display_name: m.displayName, capacity_class: m.capacityClass,
      status: ceiling <= 0 && m.capacityClass === 'paid' ? 'blocked'
        : i === 0 ? 'active' : 'queued',
      health: m.health, latency_ms: m.latency,
      reasons: ceiling <= 0 && m.capacityClass === 'paid'
        ? ['Paid ceiling is $0 — never silent paid'] : []
    }));
  }
  const tierOf = cls => cls === 'paid' ? 'paid'
    : cls === 'limited_time_paid' ? 'limited' : 'free';
  const tierLabel = { free: 'Free', limited: 'Limited-time paid', paid: 'Paid' };
  const queue = queueEntries.slice(0, 200).map(e => ({
    id: e.model_id, task: e.display_name || e.model_id,
    agent: e.provider || '', tier: tierLabel[tierOf(e.capacity_class)],
    state: e.status === 'active' ? 'running'
      : e.status === 'queued' ? 'queued' : 'blocked',
    rawState: e.status, age: 0,
    reason: e.reason || (e.reasons && e.reasons.join('; ')) ||
      (e.status === 'active' ? 'Active — first eligible for auto:free-first'
        : e.status === 'queued' ? 'Next in line (health ' + (e.health || 'unknown') + ')'
        : e.status),
    requested: 'auto:free-first', actual: e.model_id,
    provider: e.provider || '', capacityClass: e.capacity_class || null,
    score: e.score !== undefined ? e.score : null,
    freeRank: e.free_rank || null,
    health: e.health || 'unknown', latency: e.latency_ms !== undefined ? e.latency_ms : null
  }));
  const tierOrderSetting = setJson('routing_tier_order', null);
  const tierDefs = {
    free: { id: 'free', label: 'Free', hint: 'Local models and free tiers', items: [] },
    limited: { id: 'limited', label: 'Limited-time paid', hint: 'Trials and promotional credit', items: [] },
    paid: { id: 'paid', label: 'Paid within limit', hint: 'Only up to your ceiling', items: [] }
  };
  for (const e of queueEntries) {
    const t = tierDefs[tierOf(e.capacity_class)];
    if (t) t.items.push({ id: e.model_id,
      label: (modelById[e.model_id] && modelById[e.model_id].name) || e.display_name || e.model_id,
      kind: e.capacity_class || 'free' });
  }
  const tierOrder = Array.isArray(tierOrderSetting) &&
    tierOrderSetting.every(id => tierDefs[id]) && tierOrderSetting.length === 3
    ? tierOrderSetting : ['free', 'limited', 'paid'];
  const manualIdx = new Map(((strategy && strategy.manual_order) || []).map((id, i) => [id, i]));
  for (const t of Object.values(tierDefs))
    t.items.sort((a, b) => (manualIdx.has(a.id) ? manualIdx.get(a.id) : 1e9) -
      (manualIdx.has(b.id) ? manualIdx.get(b.id) : 1e9));
  const tiers = tierOrder.map(id => tierDefs[id]);

  const agents = clients.map(c => {
    const prof = agentProfiles[c.id] || {};
    const allowed = Array.isArray(prof.allowed_classes) ? prof.allowed_classes : null;
    return {
      id: c.id, name: c.name,
      kind: c.manual ? 'Manual setup' : 'Client',
      on: c.state === 'connected',
      profile: prof.routing_profile ||
        (['confidential', 'restricted'].includes(prof.classification_default)
          ? 'local-first' : 'remote-first'),
      paid: allowed ? (allowed.includes('paid') ? 'ceiling'
          : allowed.includes('limited_time_paid') ? 'limited' : 'none')
        : 'none',
      classification: prof.classification_default || 'internal',
      budgetUsd: num(prof.monthly_usd) !== null ? num(prof.monthly_usd) : c.budgetUsd
    };
  });
  const chains = q('SELECT * FROM fallback_chains ORDER BY created_at, name').map(ch => {
    let ids = [];
    try { ids = JSON.parse(ch.model_ids || '[]'); } catch { ids = []; }
    return { id: ch.id, name: ch.name, modelIds: Array.isArray(ids) ? ids : [] };
  });
  const rules = chains.map(ch => ({
    id: ch.id, name: ch.name,
    desc: 'Callable as auto:' + ch.name,
    cond: chainConds[ch.id] || chainConds[ch.name] || 'Always',
    target: ch.modelIds.map(id => (modelById[id] && modelById[id].name) || id).join(' → ') || '—',
    on: !setJson('chain_disabled', []).includes(ch.name), chain: true, modelIds: ch.modelIds
  }));
  /* rc.117: Auto label names ONLY a proven coding pick (proven-free +
     coding-fit + tool-tested >=8k + terms + key). Queue active was
     ALLaM — never label Auto with a weak/unproven queue entry. */
  const provenAutoPick = (() => { try {
    const S2 = require('./stage2'), FIT = require('./fit');
    const cand = models.filter(m => m.effectiveCapacityClass === 'free'
      && m.chatCapable && m.termsApproved && m.providerEnabled && m.apiKeySet
      && S2.codingFit({ upstream_id: m.upstreamId || m.name, id: m.id, context_limit: m.context, capabilities: m.capabilities }, {}).ok
      && FIT.toolTested({ capabilities: m.capabilities }, 8000).ok);
    cand.sort((a, b) => (b.quality || 0) - (a.quality || 0));
    return cand[0] ? (cand[0].upstreamId || cand[0].name) : null;
  } catch { return null; } })();
  const routing = {
    master: set('advanced_routing') !== '0',
    features: Object.assign({ tasks: true, agents: true, priority: true, failover: true, queue: true },
      setJson('routing_features', {})),
    profile: set('routing_profile') || 'custom',
    ceiling,
    exhausted: set('routing_exhausted') || 'stop',
    taskRules: setJson('task_rules', []),
    agents, tiers, queue,
    autoDisplay: provenAutoPick ? 'NIKA Hub Auto \u00b7 ' + provenAutoPick : 'NIKA Hub Auto',
    activeModel: provenAutoPick,
    failover: {
      attempts: Math.min(5, Math.max(1, num(set('max_attempts')) || 3)),
      attemptsReal: num(set('max_attempts')),
      budget: Math.round((num(set('retry_budget_ms')) || 20000) / 1000),
      retries: num(set('routing_retries')) || 0,
      on429: set('failover_on429') !== '0',
      on5xx: set('failover_on5xx') !== '0',
      onTimeout: set('failover_onTimeout') === '1'
    },
    log: switches.slice(0, 12).map(s => ({
      t: s.at ? new Date(s.at).toLocaleTimeString('en-GB') : '',
      text: (s.from_model || '—') + ' → ' + (s.to_model || '—') + ' · ' + (s.reason || 'switch')
    })),
    strategy: strategy ? strategy.name : (set('routing_strategy') || 'balanced'),
    manualOrder: strategy ? strategy.manual_order : setJson('manual_order', [])
  };

  /* ---------- quality / incidents / notifications / audit ---------- */
  const suites = q('SELECT id, name, prompts FROM quality_suites ORDER BY name')
    .map(s => { let n = 0; try { n = (JSON.parse(s.prompts || '[]') || []).length; } catch { n = 0; }
      return { id: s.id, name: s.name, cases: n }; });
  const evals = q(`SELECT qr.*, qs.name suite FROM quality_runs qr
      LEFT JOIN quality_suites qs ON qs.id = qr.suite_id ORDER BY qr.at DESC LIMIT 100`)
    .map(r => {
      let cases = null;
      try { const d = JSON.parse(r.detail || 'null'); if (Array.isArray(d)) cases = d.length; } catch { cases = null; }
      return { id: r.id, at: r.at || '', suite: r.suite || r.suite_id,
        suiteId: r.suite_id, model: r.model_id, score: num(r.score),
        cases, cost: null, state: 'done' };
    });
  const incidents = q(`SELECT * FROM health_events ORDER BY at DESC LIMIT 50`).map(h => ({
    id: h.id, at: h.at || '', provider: h.provider || '',
    kind: h.kind || 'Health event', impact: h.detail || '',
    state: /red|dead|unavailable/i.test(String(h.kind) + ' ' + String(h.detail)) ? 'open' : 'resolved',
    minutes: null, modelId: h.model_id || null
  }));
  const notifications = [];
  try {
    const HUB2 = require('./hub2');
    for (const n of HUB2.notifications(db, 50))
      notifications.push({ id: n.id, kind: n.kind === 'model_vanished' || n.kind === 'update_failed' ? 'warn'
          : n.kind === 'model_live' ? 'ok' : 'info',
        rawKind: n.kind, title: n.title, desc: n.desc, read: n.read, at: n.at || '',
        modelId: n.model_id, providerId: n.provider_id, page: n.page,
        action_state: n.action_state || 'logged', action_detail: n.action_detail || '' });
  } catch {
    for (const a of q(`SELECT * FROM alerts WHERE acknowledged=0 ORDER BY at DESC LIMIT 20`))
      notifications.push({ kind: a.severity === 'error' ? 'warn' : 'info',
        title: a.kind === 'model_vanished'
          ? 'A model is no longer listed by its provider' : (a.kind || 'Alert'),
        desc: String(a.message || '').replace(/^model_vanished:\s*/i, ''),
        read: false, at: a.at || '' });
  }
  const audit = q('SELECT * FROM audit_log ORDER BY at DESC LIMIT 200').map(a => ({
    at: a.at || '', actor: a.actor || 'owner', action: a.action || '',
    detail: [a.target, a.detail].filter(Boolean).join(' · ')
  }));

  /* ---------- health overall (truthful, not always healthy) ---------- */
  const providerCounts = { total: providers.length,
    configured: providers.filter(p => p.apiKeySet || p.status !== 'not_connected').length,
    connected: providers.filter(p => p.status === 'connected').length,
    limited: providers.filter(p => p.status === 'rate_limited').length,
    failed: providers.filter(p => p.status === 'unreachable' || p.status === 'failed').length,
    notVerified: providers.filter(p => p.status === 'not_verified').length,
    notConnected: providers.filter(p => p.status === 'not_connected').length,
    other: 0 };
  providerCounts.other = Math.max(0, providerCounts.configured -
    providerCounts.connected - providerCounts.limited - providerCounts.failed -
    providerCounts.notVerified);
  const healthReasons = [];
  const limitedNames = providers.filter(p=>p.status==='rate_limited').map(p=>p.name);
  if (limitedNames.length) healthReasons.push({ code:'rate_limited',
    label: limitedNames.length + ' provider' + (limitedNames.length===1?'':'s') + ' rate limited (' + limitedNames.join(', ') + ') — Auto fails over to another eligible route; each limited model cools only itself until its reset.',
    action:'providers', actionLabel:'View providers' });
  const nvNames = providers.filter(p=>p.status==='not_verified').map(p=>p.name);
  if (nvNames.length) healthReasons.push({ code:'not_verified',
    label: nvNames.join(', ') + ' not verified yet — open Manage and Test connection.',
    action:'providers', actionLabel:'Verify' });
  const unapproved = providers.filter(p=>p.apiKeySet && !p.termsApproved).map(p=>p.name);
  if (unapproved.length && providers.some(p=>p.apiKeySet))
    healthReasons.push({ code:'terms_unapproved',
      label: 'Internal material is blocked from ' + unapproved.length + ' provider(s) you have not approved for data terms (' + unapproved.join(', ') + '). Approve each one in Providers → select the provider → Configuration → Data terms → Approve for internal material, or send as public.',
      action:'providers', actionLabel:'Review terms' });
  if (!providers.length || !models.length) healthReasons.push({ code:'setup',
    label: !providers.length ? 'No provider connected yet.' : 'No approved model yet — Add a model from a connected provider.',
    action:'providers', actionLabel:'Connect provider' });
  if (set('external_routing_paused') === '1') healthReasons.unshift({ code:'paused',
    label:'External routing is paused by you — only local models may answer.', action:'routing', actionLabel:'Review routing' });
  const healthyEligible = models.some(m => {
    const prov = providerById[m.provider];
    return prov && prov.status === 'connected' && prov.termsApproved &&
      /chat/.test(m.modality || 'chat') && overrides[m.id] !== 'exclude' &&
      (m.capacityClass !== 'paid' || ceiling > 0);
  });
  let health = 'healthy';
  if (!healthyEligible || !models.length ||
      set('external_routing_paused') === '1') health = 'degraded';
  else if (providerCounts.limited || providerCounts.failed ||
      providerCounts.notVerified || providerCounts.other) health = 'limited';
  const opsHealth = {};
  for (const p of providers) {
    const ms = models.filter(m => m.provider === p.id);
    const states = ms.map(m => m.health);
    const state = !ms.length ? 'unknown'
      : states.every(s => s === 'red') ? 'unavailable'
      : states.some(s => s === 'red' || s === 'yellow') ? 'degraded'
      : states.some(s => s === 'green') ? 'available' : 'unknown';
    const at = ms.map(m => m.healthCheckedAt).filter(Boolean).sort().pop() || p.checkedAt;
    opsHealth[p.id] = { providerId: p.id, state,
      source: ms.length ? 'Hub per-model health (' +
        states.filter(s => s === 'green').length + ' live, ' +
        states.filter(s => s === 'yellow').length + ' unstable, ' +
        states.filter(s => s === 'red').length + ' dead, ' +
        states.filter(s => s === 'unknown').length + ' unknown)'
        : 'No approved models for this provider',
      checkedAt: at || '' };
  }

  /* ---------- aliases (real virtual models + chains) ---------- */
  const activeEntry = queueEntries.find(e => e.status === 'active');
  const bestModel = [...models].sort((a, b) =>
    (b.quality || 0) - (a.quality || 0))[0];
  const localModel = models.find(m => m.capacityClass === 'local');
  const aliases = [
    { alias: 'auto:free-first',
      target: provenAutoPick || '— (no proven coding model yet)',
      why: 'Proven-free, coding-fit, tool-tested models only. Run Test free models for coding if none is proven yet.' },
    { alias: 'auto:best', target: bestModel ? bestModel.name : '—',
      why: 'Highest quality eligible model under the same ceiling and classification rules.' },
    { alias: 'auto:private', target: localModel ? localModel.name : '—',
      why: 'Local models only. Confidential content never leaves this machine.' },
    ...chains.map(ch => ({ alias: 'auto:' + ch.name,
      target: ch.modelIds.length
        ? ((modelById[ch.modelIds[0]] || {}).name || ch.modelIds[0]) : '—',
      why: 'Fallback chain: ' + ch.modelIds.join(' → ') }))
  ];

  /* ---------- settings / profile / budgets ---------- */
  const language = LANGUAGES.some(l => l[0] === set('language')) ? set('language') : 'en';
  const theme = ['system', 'light', 'dark'].includes(set('theme')) ? set('theme') : 'system';
  const density = set('density') === 'compact' ? 'compact' : 'comfortable';
  const ownerName = set('owner_name') || 'Awore';
  const profile = {
    name: ownerName, role: 'Workspace admin',
    initial: ownerName.split(/\s+/).map(w => w.charAt(0)).join('').slice(0, 2).toUpperCase() || 'A',
    avatar: set('owner_avatar') || ''
  };
  const settings = {
    gatewayName: set('gateway_name') || 'NIKA Hub',
    /* the owner's sidebar width in pixels; 0 means "never chosen" */
    sidebarWidth: num(set('sidebar_width')) || 0,
    port: String(port),
    defaultProvider: set('default_provider') ||
      (providers.find(p => p.status === 'connected') || providers[0] || {}).id || '',
    defaultModel: set('default_model') || (models[0] && models[0].name) || 'auto:free-first',
    timeout: num(set('request_timeout_s')) || 30,
    retries: num(set('routing_retries')) || 0,
    logLevel: set('log_level') || 'info',
    autoRetry: set('auto_retry') !== '0',
    stream: set('stream_responses') !== '0',
    logPrompts: set('body_capture') === '1' || set('log_prompts') === '1',
    confidentialRouting: set('confidential_routing') === 'approved_cloud' ? 'approved_cloud' : 'local_only',
    autoLockSeconds: num(set('auto_lock_seconds')) || 0,
    requireKey: set('require_local_key') === '1',
    retention: set('activity_retention') || '30 days',
    telemetry: false, theme, healthState: health, chainDisabled: set('chain_disabled') || '[]'
  };
  const budgets = { monthlyUsd: ceiling, agents: {} };
  for (const a of agents) budgets.agents[a.id] = a.budgetUsd || 0;

  const listsInclude = {}, listsApplied = [], listsExcluded = [];
  for (const m of models) {
    if (overrides[m.id] === 'include') { listsInclude[m.name] = true; listsApplied.push(m.name); }
    if (overrides[m.id] === 'exclude') listsExcluded.push(m.name);
  }

  return {
    catalog, providers, detected, models, proposals, usageByRange, series, seriesByDay,
    activity, clients, ledgerByRange, routing, rules, chains, suites, evals,
    version: VERSION, endpoint: 'http://127.0.0.1:' + port, rootEndpoint: 'http://127.0.0.1:' + port, port: port,
    seriesHourlyCost,
    /* Real connections only: a provider that merely holds a key is not
       connected, so the headline never counts it as one. */
    healthSub: providerCounts.connected + ' of ' + providerCounts.total + ' connected · ' +
      providerCounts.connected + ' healthy' +
      (providerCounts.limited ? ' · ' + providerCounts.limited + ' rate limited' : '') +
      (providerCounts.failed ? ' · ' + providerCounts.failed + ' failed' : '') +
      (providerCounts.notVerified ? ' · ' + providerCounts.notVerified + ' not verified' : '') +
      (providerCounts.other ? ' · ' + providerCounts.other + ' not connected' : '') +
      ' · ' + models.length + ' models',
    providerCounts, healthReasons, overviewStats, healthyEligible,
    brainEnabled: set('brain_enabled') === '1',
    incidents, notifications, audit, health, opsHealth, aliases, keyPages,
    settings, profile, budgets, ceiling, port: String(port),
    language, theme, density,
    sloAnswer: set('slo_answer_rate'), sloP50: set('slo_p50_latency'), sloFailover: set('slo_failover_success'),
    healthInterval: String(num(set('health_probe_interval_min')) ?? 5),
    lists: { include: listsInclude, applied: listsApplied, excluded: listsExcluded, savedAt: '' },
    overrides,
    clientModelLists: (()=>{try{return JSON.parse(set('client_model_lists')||'{}')}catch{return{}}})(),
    counts: { providers: providers.length, models: models.length,
      clients: clients.length, rules: rules.length, proposals: proposals.length }
  };
}

function liveOverride(db, port, setting) {
  const L = liveData(db, port, setting);
  return `/* LIVE data layer — real DB state only; Unknown where unmeasured. */
(function(){var L=${escJson(L)};var S=window.NikaData;if(!S)return;
  var ORIGIN=(window.location&&window.location.origin)||('http://127.0.0.1:'+L.port);
  L.port=String((window.location&&window.location.port)||L.port);
  L.endpoint=ORIGIN; L.rootEndpoint=ORIGIN;
  L.clients.forEach(function(c){c.endpoint=ORIGIN;});
  if(L.settings){L.settings.port=L.port;L.settings.endpoint=ORIGIN;L.settings.rootEndpoint=ORIGIN;}
  /* rc.42 migration: rewrite any persisted stale endpoint/port
     (from an earlier fallback port) to the live origin. */
  try{['nika-hub-live-v1','relay-gateway-demo-v1'].forEach(function(k){
    var raw=localStorage.getItem(k);if(!raw)return;var old=JSON.parse(raw);
    if(old&&old.settings){old.settings.port=L.port;old.settings.endpoint=ORIGIN;old.settings.rootEndpoint=ORIGIN;}
    if(old&&old.extras&&old.extras.clients)old.extras.clients.forEach(function(c){c.endpoint=ORIGIN;});
    if(old&&old.clients)old.clients.forEach(function(c){c.endpoint=ORIGIN;});
    localStorage.setItem(k,JSON.stringify(old));});}catch(e){}
  window.__nikaLive=L;
  S.CATALOG=L.catalog;
  S.CATALOG_MODELS={};
  L.proposals.forEach(function(p){(S.CATALOG_MODELS[p.provider]=S.CATALOG_MODELS[p.provider]||[])
    .push({name:p.upstream||p.name,displayName:p.name,context:p.context,priceIn:p.priceIn,
      priceOut:p.priceOut,latency:p.latency,proposalId:p.id,modelId:p.modelId});});
  L.models.forEach(function(m){var l=S.CATALOG_MODELS[m.provider]=S.CATALOG_MODELS[m.provider]||[];
    if(!l.some(function(x){return x.name===m.name;}))
      l.push({name:m.name,context:m.context,priceIn:m.priceIn,priceOut:m.priceOut,
        latency:m.latency,modelId:m.id});});
  S.KEY_PAGES=L.keyPages;
  S.ALIASES=L.aliases;
  S.EVAL_SUITES=L.suites.map(function(s){return s.name;});
  S.evalRuns=function(){return JSON.parse(JSON.stringify(L.evals));};
  S.incidents=function(){return JSON.parse(JSON.stringify(L.incidents));};
  S.liveDiscovery=function(){return JSON.parse(JSON.stringify(L.proposals));};
  S.liveClients=function(){return JSON.parse(JSON.stringify(L.clients));};
  S.liveLedger=function(){return JSON.parse(JSON.stringify(L.ledgerByRange['7']));};
  S.WORKSPACES=[{name:'Personal workspace',sub:'Local gateway',initial:'P'}];
  S.SLOS=[{name:'Answer rate',target:L.sloAnswer||'Unknown',note:'Requests that returned a 2xx response'},{name:'p50 latency',target:L.sloP50||'Unknown',note:'Half of all requests finish faster than this'},{name:'Failover success',target:L.sloFailover||'Unknown',note:'Requests that recovered after a fallback'},{name:'Queue wait',target:'Unknown',note:'Not measured yet'}];
  S.HEALTH_SOURCES={};
  S.HEALTH_INTERVAL_DEFAULT=L.healthInterval;
  S.LANGUAGES=${escJson(LANGUAGES.map(l => ({ code: l[0], label: l[1] })))};
  S.FALLBACK_LANGUAGE='en';
  S.GATEWAY={host:'127.0.0.1',scheme:'http',path:'',port:L.port,origin:ORIGIN};
  var origSeed=S.seed;
  function buildState(prefs){
    var s=origSeed();
    var range=(prefs&&prefs.range)||'today';
    if(!L.usageByRange[range])range='today';
    var mult=range==='7d'?6.7:range==='30d'?27.4:1;
    s.health=L.health;s.range=range;
    s.ws={name:'Personal workspace',sub:'Local gateway',initial:'P'};
    s.providers=JSON.parse(JSON.stringify(L.providers));
    s.models=JSON.parse(JSON.stringify(L.models));
    s.rules=JSON.parse(JSON.stringify(L.rules));
    /* usageRows() in the preserved UI multiplies by range; divide so
       the displayed totals are the real totals for the chosen range. */
    s.usage=L.usageByRange[range].map(function(u){return{name:u.name,provider:u.provider,
      requests:u.requests/mult,tokens:u.tokens/mult,cost:u.cost/mult};});
    s.series=L.series.slice();
    s.activity=JSON.parse(JSON.stringify(L.activity));
    s.notifications=JSON.parse(JSON.stringify(L.notifications));
    s.budgets=JSON.parse(JSON.stringify(L.budgets));
    s.settings=Object.assign({},s.settings,JSON.parse(JSON.stringify(L.settings)));
    s.settings.port=L.port;s.settings.endpoint=ORIGIN;s.settings.rootEndpoint=ORIGIN;
    if(prefs&&prefs.sidebarW)s.settings.sidebarW=prefs.sidebarW;
    if(prefs&&prefs.filters)s.filters=prefs.filters;
    s.routing=JSON.parse(JSON.stringify(L.routing));
    s.evals=JSON.parse(JSON.stringify(L.evals));
    var ledgerRange=(prefs&&prefs.ledgerRange)||'7';
    if(!L.ledgerByRange[ledgerRange])ledgerRange='7';
    var lf=ledgerRange==='7'?1:ledgerRange==='30'?4.2:ledgerRange==='90'?12.6:21;
    s.extras={
      discovery:JSON.parse(JSON.stringify(L.proposals)),
      clients:JSON.parse(JSON.stringify(L.clients)),
      /* ledgerRows() multiplies by range factor; divide so displayed
         rows are the real capacity rows for the chosen range. */
      ledger:L.ledgerByRange[ledgerRange].map(function(r){return{provider:r.provider,
        delivered:r.delivered/lf,remaining:r.remaining/lf,expiring:r.expiring/lf,
        wasted:r.wasted/lf,paid:r.paid/lf,remainingKnown:r.remainingKnown};}),
      lists:JSON.parse(JSON.stringify(L.lists)),
      profile:JSON.parse(JSON.stringify(L.profile)),
      signedOut:false,ledgerRange:ledgerRange,
      tools:{healthInterval:L.healthInterval,language:L.language}
    };
    if(prefs&&prefs.avatar&&!s.extras.profile.avatar)s.extras.profile.avatar=prefs.avatar;
    s.ops={density:L.density,language:L.language,
      health:JSON.parse(JSON.stringify(L.opsHealth)),
      audit:JSON.parse(JSON.stringify(L.audit))};
    return s;
  }
  S.seed=function(){return buildState(readPrefs());};
  S.defaultRouting=function(){return JSON.parse(JSON.stringify(L.routing));};
  function readPrefs(){
    var prefs={};
    try{
      prefs.range=localStorage.getItem('nika-range')||undefined;
      prefs.ledgerRange=localStorage.getItem('nika-ledger-range')||undefined;
      var raw=localStorage.getItem('nika-hub-live-v1')||localStorage.getItem('relay-gateway-demo-v1');
      if(raw){var old=JSON.parse(raw);
        if(old&&old.settings&&old.settings.sidebarW)prefs.sidebarW=old.settings.sidebarW;
        if(old&&old.filters)prefs.filters=old.filters;
        if(old&&old.extras&&old.extras.profile&&old.extras.profile.avatar)
          prefs.avatar=old.extras.profile.avatar;
      }
    }catch(e){}
    return prefs;
  }
  /* Refresh the stored state to live DB rows on every load, carrying
     only UI preferences forward — never wipe blindly, never let stale
     state shadow the backend. */
  try{
    var fresh=buildState(readPrefs());
    localStorage.setItem('nika-hub-live-v1',JSON.stringify(fresh));
  }catch(e){}
})();`;
}
function render(db, port, setting, consoleToken) {
  const p = parts().slice();
  /* live override runs before app.js, so seed() already returns live
     state. UI files untouched. */
  p.splice(ORDER.indexOf('app.js'), 0, liveOverride(db, port, setting));
  /* rc.47: every JS file gets its OWN script block. Previously all UI
     files were concatenated into one block, so a single syntax error
     (rc.46: an unescaped apostrophe) killed live-data + every page
     and the App opened blank. Separate blocks contain the damage. */
  const names = ORDER.slice(); names.splice(ORDER.indexOf('app.js'), 0, 'live-override.js');
  const BREAK = '</scr' + 'ipt>\n<scr' + 'ipt>';
  let html = '';
  p.forEach((part, i) => {
    if (i > 0 && names[i].endsWith('.js') && names[i - 1].endsWith('.js')) html += BREAK + '\n';
    html += part + '\n';
  });
  return html
    .replaceAll('__LOGO_LIGHT__', 'data:image/png;base64,' + parts().logos.light)
    .replaceAll('__LOGO_DARK__', 'data:image/png;base64,' + parts().logos.dark)
    .replaceAll('__NIKA_CONSOLE_TOKEN__', ''); // rc64: console auth is HttpOnly cookie, never renderer-visible
}
module.exports = { render, ORDER, liveData };
