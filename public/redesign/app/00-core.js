'use strict'

const D = window.__HUB_DATA__
const ICONS = window.__HUB_ICONS__
/* Presentation preferences only: every record the screens draw (providers,
   models, rules, activity, clients, budgets, notifications, settings) is served
   fresh by the Hub on each load, so a stale browser copy can never shadow it. */
const STORAGE_KEY = 'nika-hub-ui-v1'
const GATEWAY_URL = (window.location && window.location.origin) || 'http://127.0.0.1:8317'

const PAGE_META = {
  overview: { title: 'Overview', eyebrow: 'Workspace' },
  providers: { title: 'Providers', eyebrow: 'Gateway' },
  models: { title: 'Models', eyebrow: 'Gateway' },
  playground: { title: 'Playground', eyebrow: 'Gateway' },
  routing: { title: 'Routing', eyebrow: 'Gateway' },
  traffic: { title: 'Live traffic', eyebrow: 'Observe' },
  insights: { title: 'Insights', eyebrow: 'Observe' },
  usage: { title: 'Usage & costs', eyebrow: 'Observe' },
  activity: { title: 'Activity log', eyebrow: 'Observe' },
  reliability: { title: 'Reliability', eyebrow: 'Observe' },
  studio: { title: 'Model Studio', eyebrow: 'Improve' },
  quality: { title: 'Quality Lab', eyebrow: 'Improve' },
  access: { title: 'Access & budgets', eyebrow: 'Govern' },
  clients: { title: 'Client connections', eyebrow: 'Govern' },
  security: { title: 'Security & audit', eyebrow: 'Govern' },
  settings: { title: 'Settings', eyebrow: 'Workspace' },
}

const NAV_GROUPS = [
  {
    id: 'gateway',
    label: 'Gateway',
    items: [
      { page: 'providers', label: 'Providers', icon: 'plug', badge: 'providers' },
      { page: 'models', label: 'Models', icon: 'layers' },
      { page: 'playground', label: 'Playground', icon: 'flask' },
      { page: 'routing', label: 'Routing', icon: 'branch' },
    ],
  },
  {
    id: 'observe',
    label: 'Observe',
    items: [
      { page: 'traffic', label: 'Live traffic', icon: 'activity' },
      { page: 'insights', label: 'Insights', icon: 'lightbulb' },
      { page: 'usage', label: 'Usage & costs', icon: 'chart' },
      { page: 'activity', label: 'Activity log', icon: 'list' },
      { page: 'reliability', label: 'Reliability', icon: 'shieldCheck' },
    ],
  },
  {
    id: 'improve',
    label: 'Improve',
    items: [
      { page: 'studio', label: 'Model Studio', icon: 'sparkles' },
      { page: 'quality', label: 'Quality Lab', icon: 'flask' },
    ],
  },
  {
    id: 'govern',
    label: 'Govern',
    items: [
      { page: 'access', label: 'Access & budgets', icon: 'wallet' },
      { page: 'clients', label: 'Client connections', icon: 'monitor' },
      { page: 'security', label: 'Security & audit', icon: 'shield' },
    ],
  },
]

/* --------------------------------------------------------------- helpers -- */

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function icon(name, size, cls) {
  const s = size || 18
  const paths = ICONS[name] || ICONS.circle
  return `<svg class="ic${cls ? ' ' + cls : ''}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
}

function brandMark(size) {
  const s = size || 20
  return `<svg width="${Math.round(s * 1.2)}" height="${s}" viewBox="0 0 48 40" fill="none" aria-hidden="true"><rect x="0" y="28" width="9" height="12" rx="3.2" fill="#17C3AE"/><rect x="13" y="18" width="9" height="22" rx="3.2" fill="#17C3AE"/><rect x="26" y="9" width="9" height="31" rx="3.2" fill="#17C3AE"/><rect x="39" y="0" width="9" height="40" rx="3.2" fill="#17C3AE"/></svg>`
}

function brandLockup() {
  return `<span class="brand-lockup" aria-hidden="true"><img class="brand-lockup-light" src="data:image/png;base64,/*__BRAND_LIGHT__*/" alt="" width="151" height="20"><img class="brand-lockup-dark" src="data:image/png;base64,/*__BRAND_DARK__*/" alt="" width="151" height="20"></span><span class="brand-compact" aria-hidden="true">${brandMark(20)}</span>`
}

/* Calls the Hub's own API from this page. The console cookie the Hub served
   this document with is the whole authorisation story; no token is kept here.
   A refusal throws, so a screen can never report a success the Hub did not
   record. */
function hubPost(path, body) {
  return fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(function (r) {
    return r.json().catch(function () { return {} }).then(function (j) {
      if (!r.ok || j.ok === false) {
        throw new Error((j.error && j.error.message) || j.hint || ('Request failed (' + r.status + ')'))
      }
      return j
    })
  })
}

function clone(v) {
  return JSON.parse(JSON.stringify(v))
}

function fmtNumber(n) {
  return Number(n || 0).toLocaleString('en-US')
}
function fmtUsd(n, digits) {
  const d = digits === undefined ? 2 : digits
  return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
}
function fmtTokens(n) {
  if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M'
  if (n >= 1000) return Math.round(n / 1000) + 'k'
  return String(n)
}
function fmtContext(n) {
  if (n >= 1000000) return (n / 1048576).toFixed(n % 1048576 === 0 ? 0 : 1) + 'M'
  return Math.round(n / 1000) + 'k'
}
function fmtPrice(n) {
  if (n === 0) return 'Free'
  return '$' + Number(n).toFixed(2)
}

function catalogOf(id) {
  return D.catalog.find((c) => c.id === id) || { id, name: id || 'Local', short: (id || 'L').slice(0, 2).toUpperCase(), subtitle: 'Local provider', keyUrl: '', description: '' }
}
function providerName(id) {
  return catalogOf(id).name
}
function statusMeta(status) {
  switch (status) {
    case 'connected':
      return { label: 'Connected', short: 'Connected', tone: 'ok' }
    case 'rate_limited':
      return { label: 'Rate limited', short: 'Rate limited', tone: 'warn' }
    case 'connection_pending':
      return { label: 'Connection pending', short: 'Pending', tone: 'muted' }
    case 'available':
      return { label: 'Available in catalogue', short: 'Available', tone: 'muted' }
    case 'detected':
      return { label: 'Detected — not connected', short: 'Detected', tone: 'muted' }
    case 'not_configured':
      return { label: 'Not configured', short: 'Not configured', tone: 'muted' }
    case 'configured':
      return { label: 'Configured — not verified', short: 'Unverified', tone: 'warn' }
    case 'connecting':
      return { label: 'Connecting', short: 'Connecting', tone: 'warn' }
    case 'failed':
      return { label: 'Connection failed', short: 'Failed', tone: 'err' }
    case 'disconnected':
      return { label: 'Disconnected', short: 'Disconnected', tone: 'err' }
    default:
      return { label: 'Not connected', short: 'Not connected', tone: 'muted' }
  }
}
function pill(tone, content, dot) {
  return `<span class="pill ${tone}">${dot === false ? '' : '<i aria-hidden="true"></i>'}${content}</span>`
}
function statusPill(status, short) {
  const m = statusMeta(status)
  return `<span class="pill ${m.tone}"><i aria-hidden="true"></i>${esc(short ? m.short : m.label)}</span>`
}
function dot(tone, live) {
  const cls = tone === 'ok' ? 'ok' : tone === 'warn' ? 'warn' : tone === 'err' ? 'err' : ''
  return `<span class="dot ${cls}${live ? ' live' : ''}" aria-hidden="true"></span>`
}
var LOGOS = window.__HUB_LOGOS__ || {};
var PROVIDER_LOGOS = { google: 'google', anthropic: 'anthropic', openai: 'openai', cerebras: 'cerebras', groq: 'groq', mistral: 'mistral', openrouter: 'openrouter', nvidia: 'nvidia', cloudflare: 'cloudflare', together: 'together', cohere: 'cohere', deepinfra: 'deepinfra' };
var CLIENT_LOGOS = { 'claude desktop': 'claude', 'claude code': 'claude', cursor: 'cursor', codex: 'codex', n8n: 'n8n', cline: 'cline', windsurf: 'windsurf', zed: 'zed' };
function providerLogoSlug(id) {
  return PROVIDER_LOGOS[id] || null;
}
function nameLogoSlug(name) {
  var key = String(name || '').trim().toLowerCase();
  if (CLIENT_LOGOS[key]) return CLIENT_LOGOS[key];
  if (key.indexOf('claude') === 0) return 'claude';
  if (key.indexOf('cursor') === 0) return 'cursor';
  if (key.indexOf('gemini') === 0) return 'google';
  if (key.indexOf('gpt') === 0 || key.indexOf('codex') === 0) return 'openai';
  if (key.indexOf('llama') === 0) return 'meta';
  if (key.indexOf('mistral') === 0 || key.indexOf('codestral') === 0) return 'mistral';
  if (key.indexOf('deepseek') === 0) return 'deepseek';
  if (key.indexOf('qwen') === 0) return 'qwen';
  return null;
}
function brandLogo(slug, size) {
  var src = slug && LOGOS[slug];
  if (!src) return '';
  var px = size || 18;
  return `<span class="brand-logo" data-s="width:${px}px;height:${px}px;--logo-src:url(${src})" aria-hidden="true"></span>`;
}
function pm(id, size) {
  var slug = providerLogoSlug(id);
  var px = size === 'lg' ? 24 : size === 'sm' ? 14 : 18;
  return `<span class="pm${size ? ' ' + size : ''}${slug && LOGOS[slug] ? ' has-logo' : ''}" aria-hidden="true">${slug ? brandLogo(slug, px) || esc(catalogOf(id).short) : esc(catalogOf(id).short)}</span>`;
}
function clientMarkHtml(name, connected, size) {
  var slug = nameLogoSlug(name);
  var px = size === 'lg' ? 24 : 18;
  var cls = 'client-av' + (size === 'lg' ? ' lg' : '') + (slug && LOGOS[slug] ? ' has-logo' : '') + (connected ? ' on' : '');
  if (slug && LOGOS[slug]) return `<span class="${cls}" aria-hidden="true">${brandLogo(slug, px)}</span>`;
  return `<span class="${cls}" aria-hidden="true">${esc(name.split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase())}</span>`;
}
function switchBtn(on, act, attrs, label) {
  return `<button type="button" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="${esc(label)}" class="switch${on ? ' on' : ''}" data-act="${act}" ${attrs || ''}><span></span></button>`
}
function segHtml(value, options, act, label, key) {
  const keyAttr = key ? ` data-key="${esc(key)}"` : ''
  return `<div class="seg" role="group" aria-label="${esc(label)}">${options.map((o) => `<button type="button" class="${value === o.value ? 'on' : ''}" aria-pressed="${value === o.value}" data-act="${act}"${keyAttr} data-value="${esc(o.value)}">${o.icon ? icon(o.icon, 14) : ''}${esc(o.label)}</button>`).join('')}</div>`
}
const CAPACITY_LABELS = { free: 'Free', limited: 'Limited-time', paid: 'Paid', local: 'Local' }
function classBadgeHtml(cls) {
  return `<span class="class-badge ${cls}"><i aria-hidden="true"></i><span>${CAPACITY_LABELS[cls] || cls}</span></span>`
}

function pageTabsHtml(idBase, label, tabs, active) {
  const items = tabs
    .map((t) => {
      const on = active === t.id
      const count = t.count !== undefined && t.count !== null ? `<span class="tab-count${t.tone === 'warn' ? ' warn' : ''}">${t.count}</span>` : ''
      return `<button type="button" role="tab" id="${idBase}-tab-${t.id}" aria-selected="${on}" aria-controls="${idBase}-panel-${t.id}" tabindex="${on ? '0' : '-1'}" class="page-tab${on ? ' on' : ''}" data-act="page-tab" data-page="${idBase}" data-id="${t.id}">${t.icon ? icon(t.icon, 14) : ''}${esc(t.label)}${count}</button>`
    })
    .join('')
  return `<div class="page-tabs" role="tablist" aria-label="${esc(label)}">${items}</div>`
}

function tabPanelOpen(idBase, id) {
  return `<div class="tab-panel" role="tabpanel" id="${idBase}-panel-${id}" aria-labelledby="${idBase}-tab-${id}">`
}

function emptyHtml(ic, title, desc, action) {
  return `<div class="empty"><span class="empty-ico">${icon(ic, 18)}</span><div class="empty-t">${esc(title)}</div>${desc ? `<div class="empty-d">${esc(desc)}</div>` : ''}${action || ''}</div>`
}
function panelHead(title, sub, right, hint) {
  return `<div class="panel-head"><div data-s="min-width:0"><div class="panel-title">${title}${hint ? `<span class="panel-hint">${esc(hint)}</span>` : ''}</div>${sub ? `<div class="panel-sub">${sub}</div>` : ''}</div>${right || ''}</div>`
}

function sparklineHtml(values, width, height) {
  const w = width || 124
  const h = height || 40
  const max = Math.max.apply(null, values.concat([1]))
  const min = Math.min.apply(null, values.concat([0]))
  const span = max - min || 1
  const step = w / Math.max(values.length - 1, 1)
  const pts = values.map((v, i) => [(i * step).toFixed(1), (h - 3 - ((v - min) / span) * (h - 8)).toFixed(1)])
  const d = pts.map((p, i) => (i === 0 ? 'M' : 'L') + p[0] + ',' + p[1]).join(' ')
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path class="area" d="M0,${h} L${pts.map((p) => p[0] + ',' + p[1]).join(' L')} L${w},${h} Z"/><path class="line" d="${d}"/></svg>`
}

/* ---------------------------------------------------------- state + UI -- */

const ROUTING_FEATURES = [
  { key: 'tasks', label: 'Task rules', desc: 'Send each kind of work to the model you choose.' },
  { key: 'agents', label: 'Per-agent settings', desc: 'Give each client its own profile and paid access.' },
  { key: 'priority', label: 'Priority order', desc: 'Free, then limited-time paid, then paid within your limit.' },
  { key: 'failover', label: 'Failover', desc: 'Attempts, time budget and which errors switch provider.' },
  { key: 'queue', label: 'Live queue', desc: 'Ordering, waiting limits and the switch log.' },
]
const PAID_CEILINGS = [0, 5, 20, 50, 100]
const HEALTH_INTERVALS = [['1', 'Every minute'], ['5', 'Every 5 minutes'], ['15', 'Every 15 minutes'], ['30', 'Every 30 minutes'], ['60', 'Every hour']]
const PRIVACY_META = {
  public: { label: 'Public', tone: 'ok' },
  internal: { label: 'Internal', tone: 'muted' },
  confidential: { label: 'Confidential', tone: 'warn' },
}
const AGENT_PROFILES = [['local-first', 'Local-first'], ['remote-first', 'Remote-first'], ['custom', 'Custom']]
const AGENT_PAID = [['none', 'Free only'], ['limited', '+ limited-time'], ['ceiling', '+ paid (within ceiling)']]
const INTEGRATION_POINTS = [
  ['addProvider', 'Providers · Add provider', '{ providerId, key }', 'Invalid key shape, provider already connected'],
  ['connectClient', 'Client connections · Connect', '{ clientId }', 'Unknown client, token missing'],
  ['addRule / updateRule / deleteRule', 'Routing · Rules', '{ rule }', 'Last rule cannot be deleted'],
  ['applyRouting', 'Routing · Advanced routing', '{ routing }', 'Paid ceiling is $0'],
  ['sendTestRequest', 'Routing · Route tester', '{ alias }', 'Model not approved'],
  ['setCeiling / setCap', 'Access & budgets', '{ usd }', 'Negative amount'],
  ['validateConfiguration', 'Settings · Validate configuration', '{}', 'Gateway unreachable'],
  ['restartGateway', 'Settings · Restart gateway', '{}', 'Restart already running'],
  ['backup / restore', 'Settings · Back up & restore', '{ file }', 'Invalid backup file'],
  ['removeAllConnections', 'Settings · Remove all connections', '{ confirmation }', 'Confirmation missing'],
]

function privacyOf(m) {
  return (m && m.privacy) || 'internal'
}

function defaultRouting() {
  return {
    master: false,
    features: { tasks: true, agents: true, priority: true, failover: true, queue: true },
    profile: 'local-first',
    ceiling: 0,
    exhausted: 'queue',
    /* No task rule is invented here: the Hub's own routing rules are the ones
       the screens list (state.rules, read from its chains). */
    taskRules: [],
    /* Agents and the switch log come from the Hub's own routing state; none is
       invented here, so an unconfigured Hub shows an empty list. */
    agents: [],
    caps: {},
    log: [],
  }
}

function initialsOf(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return 'JD'
  const initials = words.map((word) => word[0]).join('').slice(0, 2).toUpperCase()
  return initials || 'JD'
}

/* The sidebar is the owner's to size: wide enough to read the navigation,
   never so wide that the content loses its room. */
const SIDEBAR_MIN = 200
const SIDEBAR_MAX = 420
const SIDEBAR_DEFAULT = 280

function clampSidebarWidth(w) {
  const n = Math.round(Number(w))
  if (!isFinite(n) || n <= 0) return SIDEBAR_DEFAULT
  return Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, n))
}

function initState() {
  return {
    page: 'overview',
    profile: Object.assign({ name: 'Owner', role: 'This machine', avatar: '' }, D.profile || {}),
    theme: 'dark',
    collapsed: false,
    sidebarW: clampSidebarWidth(D.settings && D.settings.sidebarWidth),
    mobileNav: false,
    groups: { gateway: true, observe: false, improve: false, govern: false },
    range: 'today',
    providers: clone(D.seedProviders),
    termsReconfirmation: clone(D.termsReconfirmation || { show: false, provenance_date: '2026-12-23', providers: [], excluded: [] }),
    detectedProviders: clone(D.detectedProviders || []),
    models: clone(D.models),
    discovery: clone(D.discovery),
    rules: clone(D.rules),
    aliases: clone(D.aliases),
    evals: clone(D.evals),
    notifications: clone(D.notifications),
    budgets: clone(D.budgets),
    activity: clone(D.activity),
    settings: Object.assign({ logLevel: 'info', density: 'comfortable', healthInterval: '5', lastRestart: '' }, clone(D.settings)),
    paused: false,
    audit: clone(D.audit),
    connectedClients: {},
    clientTokens: {},
    clientLastRequest: {},
    routing: defaultRouting(),
    brain: clone(D.brain || null),
    customClients: [],
    modelLists: Object.fromEntries((D.models || []).filter((m) => m.override).map((m) => [m.id, m.override === 'include'])),
    clientModelLists: clone(D.clientModelLists || {}),
  }
}

function loadState() {
  const base = initState()
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return base
    const saved = JSON.parse(raw)
    return {
      ...base,
      /* The console is dark-first now. A preference saved before that change
         reads "system", which resolved to the old light look, so it starts on
         the new default; a choice made from here on sticks. */
      theme: saved.themeVersion === 2 ? (saved.theme || base.theme) : (saved.theme === 'dark' ? 'dark' : base.theme),
      collapsed: Boolean(saved.collapsed),
      sidebarW: saved.sidebarW ? clampSidebarWidth(saved.sidebarW) : base.sidebarW,
      groups: { ...base.groups, ...(saved.groups || {}) },
      range: saved.range || base.range,
      profile: { ...base.profile, avatar: (saved.profile && saved.profile.avatar) || base.profile.avatar },
    }
  } catch (e) {
    return base
  }
}

function persist() {
  try {
    const payload = {
      theme: state.theme,
      themeVersion: 2,
      collapsed: state.collapsed,
      sidebarW: state.sidebarW,
      groups: state.groups,
      range: state.range,
      profile: { avatar: state.profile && state.profile.avatar },
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch (e) {
    /* storage can be unavailable in hardened browsers; the interface still works in memory */
  }
}

function clearPersisted() {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch (e) {}
}

let state = initState()

/* The Hub's failover settings are read from its API after first paint; this is
   the single hook the page exposes so the switches show what the Hub stored. */
window.__nikaPolicy = function (p) {
  Object.assign(ui.policy, p || {})
  paint()
}

const ui = {
  drawer: null,
  modal: null,
  paletteOpen: false,
  paletteQuery: '',
  paletteIndex: 0,
  ctx: null,
  popover: null,
  surface: null,
  providerTab: 'overview',
  clientTab: 'setup',
  clientSnippet: 'curl',
  providerTesting: false,
  providerTestResult: null,
  termsBusy: null,
  termsReconfirmBusy: false,
  termsReconfirmDismissed: false,
  providerTestTimer: null,
  ruleDraft: null,
  ruleExpanded: null,
  ruleDrag: null,
  ruleOver: null,
  profileDraft: null,
  routingStaged: null,
  taskRuleDraft: null,
  modelsShowLists: false,
  modelsLimit: 100,
  listsMode: 'recommended',
  listsClient: 'claude-desktop',
  listsQuery: '',
  listsSel: null,
  modelsChecking: false,
  discoveryEvidence: null,
  ledgerRange: 'today',
  settingsChecks: null,
  settingsValidating: false,
  settingsRestarting: false,
  addingClient: false,
  newClientName: '',
  newClientKind: 'Desktop app',
  queue: clone(D.queue),
  /* Filled from the Hub's own failover settings (GET /api/settings) after the
     first paint; null means the Hub has not stated it yet. */
  policy: { on429: null, on5xx: null, timeout: null },
  testerQuery: '',
  playgroundModel: '',
  playgroundPrompt: 'Hello',
  playgroundBusy: false,
  playgroundResult: null,
  testerResult: null,
  connect: null,
  discoverySel: [],
  discoveryChecking: false,
  discoveryHighlight: null,
  discoveryMissing: '',
  evalSuite: D.evalSuites[0] || '',
  evalModel: D.models[0] ? D.models[0].name : '',
  evalRunning: false,
  evalDone: false,
  evalResult: null,
  budgetDraft: null,
  routingTab: 'rules',
  usageTab: 'spend',
  usageShowAll: false,
  accessTab: 'ceiling',
  settingsSection: 'general',
  settingsDraft: null,
  aliasEditing: null,
  aliasEditTarget: '',
  aliasAdding: false,
  aliasNewName: '',
  aliasNewTarget: '',
  calcModel: 'gemini-2.5-flash',
  calcIn: '2000',
  calcOut: '500',
  calcReq: '1000',
  providersQuery: '',
  providersFilter: 'all',
  modelsQuery: '',
  modelsProvider: 'all',
  modelsSort: 'name',
  modelsDir: 1,
  activityQuery: '',
  activityFilter: 'all',
  activityProvider: 'all',
  clientsQuery: '',
  clientsFilter: 'all',
  trafficFeed: null,
  trafficArrivals: 0,
  trafficTimer: null,
  kbd: 'Ctrl K',
}

/* -------------------------------------------------------------- routing -- */

function routeForRequest(requested) {
  const name = String(requested || '').trim()
  const alias = state.aliases.find((a) => a.alias === name)
  const direct = state.models.find((m) => m.name === name)
  const targetName = alias ? alias.target : direct ? direct.name : ''
  const targetModel = state.models.find((m) => m.name === targetName)
  const provider = targetModel ? state.providers.find((p) => p.id === targetModel.provider) : null
  const steps = [{ label: 'Request', value: name || '—', icon: 'message', tone: 'hit' }]
  if (!name) return { steps, ok: false, summary: 'Enter an alias or model name to test a route.' }
  if (alias) steps.push({ label: 'Alias table', value: alias.alias + ' → ' + alias.target, icon: 'sparkles', tone: 'hit' })
  else if (direct) steps.push({ label: 'Model list', value: direct.name + ' named directly', icon: 'layers', tone: 'hit' })
  else {
    steps.push({ label: 'Resolution', value: 'No alias or listed model matches', icon: 'alertCircle', tone: 'err' })
    return { steps, ok: false, summary: '"' + name + '" is not a listed alias or model. A real gateway would refuse this request with 404.' }
  }
  const matchedRule = state.rules.find((r) => r.on && r.target === targetName) || state.rules.find((r) => r.on && r.cond === 'Always')
  if (matchedRule) steps.push({ label: 'Routing rule', value: matchedRule.name + ' · ' + matchedRule.cond, icon: 'branch', tone: 'hit' })
  else {
    steps.push({ label: 'Routing rule', value: 'No active rule — request blocked', icon: 'ban', tone: 'err' })
    return { steps, ok: false, summary: 'No active rule accepts this request. Enable a rule or add a default route.' }
  }
  if (!provider) {
    steps.push({ label: 'Provider', value: 'Not in the active provider list', icon: 'plug', tone: 'err' })
    return { steps, ok: false, summary: targetName + ' points at a provider that is not connected.' }
  }
  if (provider.status === 'rate_limited') {
    const fm = state.models.find((m) => m.name === matchedRule.fallback)
    const fp = fm ? state.providers.find((p) => p.id === fm.provider) : null
    if (fm && fp && (fp.status === 'connected' || fp.status === 'rate_limited')) {
      steps.push({ label: 'First choice', value: providerName(provider.id) + ' · ' + statusMeta(provider.status).label, icon: 'plug', tone: 'err' })
      steps.push({ label: 'Failover', value: fm.name + ' via ' + providerName(fp.id), icon: 'swap', tone: 'hit' })
      return { steps, ok: true, summary: "First choice is rate limited. The rule's failover answers with " + fm.name + '.' }
    }
    steps.push({ label: 'Provider', value: providerName(provider.id) + ' is rate limited', icon: 'alert', tone: 'err' })
    return { steps, ok: false, summary: 'The target provider is rate limited and no healthy failover is configured.' }
  }
  if (provider.status === 'connection_pending') {
    steps.push({ label: 'Provider', value: providerName(provider.id) + ' is not verified yet', icon: 'alert', tone: 'err' })
    return { steps, ok: false, summary: 'The provider connection is pending. It will not receive routed traffic until verified.' }
  }
  if (provider.status !== 'connected') {
    steps.push({ label: 'Provider', value: providerName(provider.id) + ' is not connected', icon: 'plug', tone: 'err' })
    return { steps, ok: false, summary: 'The target provider is not connected.' }
  }
  steps.push({ label: 'Provider', value: providerName(provider.id) + ' · connected', icon: 'plug', tone: 'hit' })
  steps.push({ label: 'Answers with', value: targetName, icon: 'cpu', tone: 'hit' })
  return {
    steps,
    ok: true,
    summary: name + ' resolves to ' + targetName + ' on ' + providerName(provider.id) + '. ' + (alias ? alias.why + '.' : 'The model was named directly.'),
  }
}

/* ---------------------------------------------------------- toast/copy -- */

let toastSeq = 0
function toast(title, desc, kind) {
  const root = document.getElementById('toast-root')
  if (!root) return
  const id = 'toast-' + ++toastSeq
  const k = kind || 'ok'
  const el = document.createElement('div')
  el.className = 'toast'
  el.id = id
  el.setAttribute('role', 'status')
  el.innerHTML = `<span class="toast-ico">${icon(k === 'ok' ? 'check' : k === 'err' ? 'alert' : 'info', 13)}</span><span data-s="min-width:0"><span class="toast-t">${esc(title)}</span>${desc ? `<span class="toast-d">${esc(desc)}</span>` : ''}</span>`
  root.appendChild(el)
  while (root.children.length > 4) root.removeChild(root.firstChild)
  window.setTimeout(() => {
    el.classList.add('out')
    window.setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el) }, 220)
  }, 4000)
}

function copyText(text, label) {
  const done = () => toast(label || 'Copied', text.length > 72 ? text.slice(0, 72) + '…' : text, 'ok')
  const fallback = () => {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    } catch (e) {}
    done()
  }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback)
  else fallback()
}

function downloadFile(name, content, type) {
  try {
    const blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
  } catch (e) {}
}

/* -------------------------------------------------------- navigation -- */

function pageFromHash() {
  const raw = (location.hash || '').replace(/^#\/?/, '').split('?')[0]
  return raw && PAGE_META[raw] ? raw : 'overview'
}

function setHash(page) {
  if (location.hash !== '#/' + page) {
    try {
      history.pushState(null, '', '#/' + page)
    } catch (e) {
      location.hash = '#/' + page
    }
  }
}

function go(page, opts) {
  if (state.page !== page) ui.settingsDraft = null
  state.page = PAGE_META[page] ? page : 'overview'
  state.mobileNav = false
  ui.drawer = null
  ui.modal = null
  ui.paletteOpen = false
  ui.ctx = null
  ui.popover = null
  setHash(state.page)
  paint({ top: true, focus: opts && opts.focus })
}

function applyTheme() {
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
  const resolved = state.theme === 'system' ? (mq && mq.matches ? 'dark' : 'light') : state.theme
  document.documentElement.dataset.theme = resolved
  document.documentElement.style.colorScheme = resolved
  document.documentElement.dataset.density = state.settings && state.settings.density === 'compact' ? 'compact' : 'comfortable'
  /* The shell's rail width. Collapsed keeps its own 64px override in hub.css. */
  document.documentElement.style.setProperty('--sb', clampSidebarWidth(state.sidebarW) + 'px')
}

function toggleTheme() {
  const isDark = document.documentElement.dataset.theme === 'dark'
  state.theme = isDark ? 'light' : 'dark'
  persist()
  paint()
}

function activeTheme() {
  return document.documentElement.dataset.theme || 'light'
}

/* ---------------------------------------------------------- focus util -- */

function focusSelector(sel, caretEnd) {
  if (!sel) return
  const el = document.querySelector(sel)
  if (!el) return
  try {
    el.focus({ preventScroll: true })
    if (caretEnd && typeof el.value === 'string' && el.setSelectionRange && el.type !== 'number') {
      const len = el.value.length
      el.setSelectionRange(len, len)
    }
  } catch (e) {}
}

function scrollLock() {
  const locked = Boolean(ui.drawer || ui.modal || ui.paletteOpen || state.mobileNav)
  document.body.style.overflow = locked ? 'hidden' : ''
}
