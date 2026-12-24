document.addEventListener('error',function(e){var t=e.target;if(t&&t.classList&&t.classList.contains('pmark-img')){var s=document.createElement('span');s.className='pmark-letter';s.textContent=t.getAttribute('data-fallback-letter')||'?';t.replaceWith(s);}},true);
(function(){
'use strict';

/* ---------------- icons ---------------- */
var ICONS = {
  grid:'<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  layers:'<path d="M12 3 3 7.6l9 4.6 9-4.6L12 3Z"/><path d="m3 12.6 9 4.6 9-4.6"/><path d="m3 17.2 9 4.6 9-4.6"/>',
  plug:'<path d="M9 3v5"/><path d="M15 3v5"/><path d="M6.5 8h11v3.2A5.5 5.5 0 0 1 12 16.7a5.5 5.5 0 0 1-5.5-5.5V8Z"/><path d="M12 16.7V21"/>',
  branch:'<circle cx="6.5" cy="5.5" r="2.4"/><circle cx="6.5" cy="18.5" r="2.4"/><circle cx="17.5" cy="12" r="2.4"/><path d="M6.5 7.9v8.2"/><path d="M8.9 5.5h4.2a2 2 0 0 1 2 2v2.1"/>',
  chart:'<path d="M4 4v15.5h16"/><path d="m7.5 15.5 4-5 3.2 3 4.8-6.5"/>',
  list:'<path d="M4 6.5h16"/><path d="M4 12h11"/><path d="M4 17.5h7"/>',
  sliders:'<path d="M4 8h8.5"/><path d="M17 8h3"/><path d="M4 16h4"/><path d="M12.5 16H20"/><circle cx="15" cy="8" r="2.2"/><circle cx="10.2" cy="16" r="2.2"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
  bell:'<path d="M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6"/><path d="M10.4 20a2 2 0 0 0 3.2 0"/>',
  arrowUR:'<path d="M7 17 17 7"/><path d="M9.5 7H17v7.5"/>',
  plus:'<path d="M12 5v14"/><path d="M5 12h14"/>',
  refresh:'<path d="M20.2 12a8.2 8.2 0 1 1-2.6-6"/><path d="M20.5 4.2v5h-5"/>',
  check:'<path d="m4.8 12.6 4.7 4.7L19.4 6.6"/>',
  alert:'<path d="M12 4.2 2.9 20h18.2L12 4.2Z"/><path d="M12 10.2v4.3"/><path d="M12 17.4h.01"/>',
  copy:'<rect x="9" y="9" width="11" height="11" rx="2.6"/><path d="M15 5.6A2.6 2.6 0 0 0 12.4 3H5.6A2.6 2.6 0 0 0 3 5.6v6.8A2.6 2.6 0 0 0 5.6 15"/>',
  x:'<path d="m6 6 12 12"/><path d="m18 6-12 12"/>',
  trash:'<path d="M4 7h16"/><path d="M9.5 7V4.8h5V7"/><path d="M6.4 7l.9 13h9.4l.9-13"/>',
  edit:'<path d="M4 20h4.2L19 9.2 14.8 5 4 15.8V20Z"/><path d="m14 5.8 4.2 4.2"/>',
  download:'<path d="M12 4v10.5"/><path d="m8 11 4 4 4-4"/><path d="M5 20h14"/>',
  key:'<circle cx="8" cy="15.5" r="3.9"/><path d="m10.9 12.6 8-8"/><path d="m16 4.5 3 3"/><path d="m13.8 6.7 3 3"/>',
  zap:'<path d="M13.2 3 5.5 13.8h5.4L10.2 21l7.8-11h-5.5L13.2 3Z"/>',
  clock:'<circle cx="12" cy="12" r="8.4"/><path d="M12 7.4V12l3.2 2"/>',
  shield:'<path d="M12 3.4 19 6v5.8c0 4.4-2.9 7.2-7 8.6-4.1-1.4-7-4.2-7-8.6V6l7-2.6Z"/><path d="m9.2 11.9 2 2 3.7-3.9"/>',
  user:'<circle cx="12" cy="8.4" r="3.6"/><path d="M4.8 20a7.2 7.2 0 0 1 14.4 0"/>',
  logout:'<path d="M10 5H6.6A2.6 2.6 0 0 0 4 7.6v8.8A2.6 2.6 0 0 0 6.6 19H10"/><path d="m15 8.2 3.8 3.8-3.8 3.8"/><path d="M18.6 12H9"/>',
  more:'<circle cx="5.2" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18.8" cy="12" r="1.5"/>',
  filter:'<path d="M4 6.5h16"/><path d="M7 12h10"/><path d="M10 17.5h4"/>',
  info:'<circle cx="12" cy="12" r="8.4"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  gauge:'<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 12.5 3.4-3.4"/><circle cx="12" cy="17" r="1.3"/>',
  lock:'<rect x="5" y="10.6" width="14" height="9.4" rx="2.6"/><path d="M8.2 10.6V7.9a3.8 3.8 0 0 1 7.6 0v2.7"/>',
  grip:'<circle cx="9" cy="6" r="1.25"/><circle cx="15" cy="6" r="1.25"/><circle cx="9" cy="12" r="1.25"/><circle cx="15" cy="12" r="1.25"/><circle cx="9" cy="18" r="1.25"/><circle cx="15" cy="18" r="1.25"/>',
  up:'<path d="m6 14.5 6-6 6 6"/>',
  down:'<path d="m6 9.5 6 6 6-6"/>'
};
function icon(name, size, cls){
  size = size || 18; cls = cls || '';
  return '<svg class="ic '+cls+'" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICONS[name]||'')+'</svg>';
}
function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
function num(n){ return (n===null||n===undefined||n===''||isNaN(Number(n)))?'—':Number(n).toLocaleString('en-US'); }
function usd(n){ return n >= 1000 ? '$' + num(Math.round(n)) : '$' + Number(n).toFixed(2); }
function clone(o){ return JSON.parse(JSON.stringify(o)); }

/* ---------------- data layer ----------------
   The provider directory and first-run state live in live-data.js
   (window.NikaData) so a real backend replaces one file, not the interface. */
var CATALOG = window.NikaData.CATALOG;
var MARKS = window.NikaData.MARKS;
var CATALOG_MODELS = window.NikaData.CATALOG_MODELS;
function seed(){ return window.NikaData.seed(); }

var STORE_KEY = 'nika-hub-live-v1';
function loadState(){
  try {
    var raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && parsed.providers && parsed.models && parsed.settings) return parsed;
    }
  } catch(e) {}
  return seed();
}
function saveState(){
  try { window.localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch(e) {}
}

var state = loadState();
var ui = {
  providerFilter:'all',
  refreshing:false,
  live:false,
  connectStep:1,
  connectProvider:null,
  connectKey:'',
  connectBusy:false,
  connectSelected:[],
  connectError:'',
  connectShowKey:false,
  connectQuery:'',
  connectIndex:0,
  connectCustom:false,
  customName:'',
  customUrl:'',
  customKey:'',
  ruleDraft:null,
  rFeatures:null,
  rDrag:null,
  rTaskDraft:null,
  modelDraft:null,
  modelError:'',
  modelStep:'form',
  modelBusy:false,
  manageProvider:null,
  manageBusy:false,
  manageResult:'',
  dirty:false,
  paletteIndex:0,
  paletteQuery:'',
  savedSettings:null
};
var liveTimer = null;
var loadTimer = null;

/* ---------------- theme ---------------- */
function themePref(){ return (state.settings && state.settings.theme) || 'system'; }
function systemDark(){
  return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}
function applyTheme(){
  var p = themePref();
  var dark = p === 'dark' || (p === 'system' && systemDark());
  var root = document.documentElement;
  if (!root || !root.classList) return;
  if (dark) root.classList.add('theme-dark'); else root.classList.remove('theme-dark');
  root.style.colorScheme = dark ? 'dark' : 'light';
}

/* ---------------- sidebar width ----------------
   The sidebar resizes by dragging its right edge, the way desktop AI clients
   work. The chosen width is remembered per browser. */
var SIDEBAR_MIN = 220, SIDEBAR_MAX = 420, SIDEBAR_DEFAULT = 264;
function sidebarWidth(){
  var w = Number(state.settings && state.settings.sidebarW);
  if (!w || isNaN(w)) return SIDEBAR_DEFAULT;
  return Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, w));
}
function applySidebarWidth(){
  document.documentElement.style.setProperty('--sidebar-w', sidebarWidth() + 'px');
}
function setSidebarWidth(w){
  var next = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(w)));
  document.documentElement.style.setProperty('--sidebar-w', next + 'px');
  return next;
}
function saveSidebarWidth(w){
  state.settings.sidebarW = w;
  saveState();
}
function initSidebarResizer(){
  var handle = document.getElementById('sideResizer');
  if (!handle) return;
  var dragging = false;
  function onMove(e){ if (dragging) setSidebarWidth(e.clientX); }
  function stop(){
    if (!dragging) return;
    dragging = false;
    handle.classList.remove('dragging');
    document.body.classList.remove('side-resizing');
    saveSidebarWidth(sidebarWidth());
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
  }
  handle.addEventListener('pointerdown', function(e){
    if (window.matchMedia && window.matchMedia('(max-width:900px)').matches) return;
    e.preventDefault();
    dragging = true;
    handle.classList.add('dragging');
    document.body.classList.add('side-resizing');
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  });
  handle.addEventListener('dblclick', function(){
    setSidebarWidth(SIDEBAR_DEFAULT);
    saveSidebarWidth(SIDEBAR_DEFAULT);
  });
  handle.addEventListener('keydown', function(e){
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    saveSidebarWidth(setSidebarWidth(sidebarWidth() + (e.key === 'ArrowRight' ? 16 : -16)));
  });
}

/* ---------------- derived ---------------- */
function catalogOf(id){
  for (var i=0;i<CATALOG.length;i++) if (CATALOG[i].id===id) return CATALOG[i];
  var rec = providerRecord(id);
  if (rec && rec.name) {
    return { id:id, name:rec.name, subtitle:rec.subtitle || 'Custom endpoint', tint:'#eef2f0', accent:'#41504a', latency:rec.latency, capacity:rec.capacity };
  }
  return { id:id, name:id, subtitle:'', tint:'#f2f4f3', accent:'#41504a' };
}
function providerRecord(id){
  for (var i=0;i<state.providers.length;i++) if (state.providers[i].id===id) return state.providers[i];
  return null;
}
function mark(id){
  var c = catalogOf(id);
  return '<span class="pmark" style="background:'+c.tint+';color:'+c.accent+'">'+
    '<img class="pmark-img" data-fallback-letter="'+esc(c.name.charAt(0))+'" src="/provider-logos/'+encodeURIComponent(id)+'.ico" alt=""></span>';
}
function statusOf(p){
  if (state.health === 'offline') return 'unreachable';
  return p.status;
}
function statusPill(st){
  if (st === 'connected') return '<span class="pill pill-ok"><span class="d"></span>Connected</span>';
  if (st === 'rate_limited') return '<span class="pill pill-warn"><span class="d"></span>Rate limited</span>';
  if (st === 'unreachable' || st === 'failed') return '<span class="pill pill-err"><span class="d"></span>Failed</span>';
  if (st === 'not_verified') return '<span class="pill pill-mute"><span class="d"></span>Not verified</span>';
  return '<span class="pill pill-mute"><span class="d"></span>Not connected</span>';
}
/* usage totals live with the pages that show them (app-pages.js) */
function connectedCount(){ var c=window.__nikaLive&&window.__nikaLive.providerCounts; return c?c.configured:state.providers.filter(function(p){ return p.status !== 'not_connected'; }).length; }
function healthyCount(){ return state.providers.filter(function(p){ return p.status === 'connected'; }).length; }
function limitedCount(){ return state.providers.filter(function(p){ return p.status === 'rate_limited'; }).length; }
function fmtTokens(n){ return n >= 1000000 ? (n/1000000).toFixed(1)+'M' : (n >= 1000 ? Math.round(n/1000)+'k' : String(n)); }

/* ---------------- alias resolution ----------------
   A client may ask for an alias such as nika-fast. The gateway answers with a
   real model. The two names are kept apart everywhere: `requested` is what the
   client sent, `model` is what actually ran. */
function resolveAlias(requested){
  var name = String(requested || '').trim();
  var list = window.NikaData.ALIASES, i;
  for (i = 0; i < list.length; i++) {
    if (list[i].alias !== name) continue;
    var listed = state.models.some(function(m){ return m.name === list[i].target; });
    var local = /^local:/.test(list[i].target);
    return { requested:name, actual:list[i].target, kind:'alias', available:listed || local, why:list[i].why };
  }
  if (state.models.some(function(m){ return m.name === name; })) {
    return { requested:name, actual:name, kind:'direct', available:true,
      why:'The client named a model that is in your list, so the gateway sent it there unchanged.' };
  }
  return { requested:name, actual:'—', kind:'unresolved', available:false,
    why:'Neither a listed model nor a known alias, so a real gateway would refuse the request.' };
}
/* Resolve the alias a request will be answered by. */
function liveRequested(){
  var aliases = window.NikaData.ALIASES.filter(function(a){ return /^nika-fast|^nika-smart|^nika-cheap|^nika-code/.test(a.alias); });
  var pick = aliases[0];
  if (!pick) return null;
  var r = resolveAlias(pick.alias);
  return { requested:pick.alias, actual:r.actual === '—' ? pick.target : r.actual };
}

/* ---------------- chrome ---------------- */
var NAV = [
  { group:'Monitor', page:'overview', label:'Overview', icon:'grid' },
  { page:'traffic', label:'Live traffic', icon:'zap' },
  { page:'insights', label:'Insights', icon:'info' },
  { group:'Routing', page:'models', label:'Models', icon:'layers' },
  { page:'providers', label:'Providers', icon:'plug', badge:true },
  { page:'routing', label:'Routing', icon:'branch' },
  { page:'studio', label:'Model Studio', icon:'layers' },
  { page:'quality', label:'Quality Lab', icon:'check' },
  { group:'Operations', page:'reliability', label:'Reliability Center', icon:'shield' },
  { page:'usage', label:'Usage & costs', icon:'chart' },
  { page:'access', label:'Access & budgets', icon:'lock' },
  { page:'activity', label:'Activity log', icon:'list' },
  { group:'Governance', page:'clients', label:'Client connections', icon:'plug' },
  { page:'guide', label:'User guide', icon:'info' },
  { page:'about', label:'About', icon:'info' },
  { page:'security', label:'Security & audit', icon:'shield' }
];
var TITLES = { overview:'Overview', traffic:'Live traffic', insights:'Insights', models:'Models', providers:'Providers',
  routing:'Routing', studio:'Model Studio', quality:'Quality Lab', reliability:'Reliability Center', usage:'Usage & costs',
  access:'Access & budgets', activity:'Activity log', clients:'Client connections', guide:'User guide', about:'About', security:'Security & audit', settings:'Settings' };

function updateChrome(page){
  document.getElementById('nav').innerHTML = NAV.map(function(n){
    return (n.group ? '<div class="nav-label">'+esc(n.group)+'</div>' : '')+
      '<button class="nav-item'+(n.page===page?' active':'')+'" data-act="nav" data-page="'+n.page+'">'+
      icon(n.icon, 18)+'<span>'+n.label+'</span>'+
      (n.badge ? '<span class="nav-badge">'+state.providers.length+'</span>' : '')+
      '</button>';
  }).join('');
  var ns = document.getElementById('navSettings');
  ns.className = 'nav-item'+(page==='settings'?' active':'');
  ns.innerHTML = icon('sliders',18)+'<span>Settings</span>';
  document.getElementById('crumb').textContent = TITLES[page] || 'Overview';
  document.getElementById('wsName').textContent = state.ws.name;
  document.getElementById('wsSub').textContent = state.ws.sub;
  document.getElementById('wsAv').textContent = state.ws.initial;
  document.title = 'NIKA Hub · ' + (TITLES[page] || 'Overview');

  var map = {
    healthy:{ cls:'', title:'Gateway online', sub:((window.__nikaLive&&window.__nikaLive.healthSub)||'Measured health: online') },
    degraded:{ cls:'amber', title:'Degraded', sub:((window.__nikaLive&&window.__nikaLive.healthSub)||'Measured health: degraded') },
    limited:{ cls:'amber', title:'Limited — Auto working', sub:((window.__nikaLive&&window.__nikaLive.healthSub)||'') },
    offline:{ cls:'red', title:'Gateway offline', sub:((window.__nikaLive&&window.__nikaLive.healthSub)||'Health: Unknown') }
  };
  var h = map[state.health] || map.healthy;
  document.getElementById('gwCard').innerHTML =
    '<div class="gw-top"><span class="dot '+h.cls+'"></span><span class="gw-title">'+h.title+'</span><span class="gw-ver">'+esc((window.__nikaLive&&window.__nikaLive.version)||'Unknown')+'</span></div>'+
    '<div class="gw-sub">'+h.sub+'</div>'+
    '<div class="gw-line"></div>'+
    '<div class="gw-url"><span>'+esc((window.__nikaLive&&window.__nikaLive.rootEndpoint)||(window.location&&window.location.origin)||'Unknown')+'</span><button class="gw-copy" data-act="copy-url" aria-label="Copy gateway address">'+icon('copy',14)+'</button></div>';

  renderBell();
  renderAvatar();
  renderWsPop();
  var unread = state.notifications.filter(function(n){ return !n.read; }).length;
  var bell = document.getElementById('bellBtn');
  if (unread) bell.classList.add('has-dot'); else bell.classList.remove('has-dot');
  document.getElementById('kbdHint').textContent = (navigator.platform && /Mac/i.test(navigator.platform)) ? '⌘ K' : 'Ctrl K';
  applySidebarWidth();
}

/* ---------------- router ---------------- */
function parseParams(str){
  var out = {};
  if (!str) return out;
  str.split('&').forEach(function(pair){
    if (!pair) return;
    var eq = pair.indexOf('=');
    var k = eq < 0 ? pair : pair.slice(0, eq);
    var v = eq < 0 ? '1' : pair.slice(eq + 1);
    out[decodeURIComponent(k)] = decodeURIComponent(v);
  });
  return out;
}
function parseHash(){
  var raw = (location.hash || '').replace(/^#\/?/, '');
  var cut = raw.indexOf('?');
  var page = cut < 0 ? raw : raw.slice(0, cut);
  return { page: TITLES[page] ? page : 'overview', params: parseParams(cut < 0 ? '' : raw.slice(cut + 1)) };
}
function currentPage(){ return parseHash().page; }
function currentParams(){ return parseHash().params; }
function go(page, params){
  var qs = '';
  if (params) Object.keys(params).forEach(function(k){
    if (params[k] === undefined || params[k] === null || params[k] === '') return;
    qs += (qs ? '&' : '?') + encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
  });
  var next = '#/' + page + qs;
  if (location.hash === next) { render(false); return; }
  location.hash = next;
}
/* A KPI card opens the page that owns its number with the matching filter
   already applied, so the list explains the figure instead of showing it all. */
function applyRouteParams(){
  var p = currentParams();
  if (p.range && ['today','7d','30d'].indexOf(p.range) > -1) state.range = p.range;
  if (p.provider) {
    state.filters.models.provider = p.provider;
    state.filters.activity.provider = p.provider;
  }
  if (p.status) state.filters.activity.status = p.status;
  if (p.sort) {
    if (p.sort === 'requests' || p.sort === 'tokens' || p.sort === 'cost') {
      if (!state.filters.usage) state.filters.usage = { sort:'cost', dir:-1 };
      state.filters.usage.sort = p.sort;
      state.filters.usage.dir = p.dir ? Number(p.dir) : -1;
    } else {
      state.filters.models.sort = p.sort;
      state.filters.models.dir = p.dir ? Number(p.dir) : 1;
    }
  }
}
function skeleton(){
  return '<div style="display:flex;flex-direction:column;gap:18px">'+
    '<div style="display:flex;justify-content:space-between;align-items:center"><div class="sk" style="width:180px;height:30px"></div><div class="sk" style="width:220px;height:38px"></div></div>'+
    '<div class="sk" style="width:320px;height:14px"></div>'+
    '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:18px"><div class="sk" style="height:88px"></div><div class="sk" style="height:88px"></div><div class="sk" style="height:88px"></div></div>'+
    '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:18px"><div class="sk" style="height:230px"></div><div class="sk" style="height:230px"></div></div>'+
    '</div>';
}
function render(animate){
  applyRouteParams();
  var page = currentPage();
  updateChrome(page);
  var c = document.getElementById('content');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (animate && !reduce) {
    c.innerHTML = skeleton();
    if (loadTimer) clearTimeout(loadTimer);
    loadTimer = setTimeout(function(){ c.innerHTML = PAGES[page](); afterRender(page); }, 230);
  } else {
    c.innerHTML = PAGES[page]();
    afterRender(page);
  }
}
function paint(){
  var page = currentPage();
  updateChrome(page);
  try {
    document.getElementById('content').innerHTML = PAGES[page]();
  } catch (err) {
    /* A render fault must show an honest error, never load endlessly */
    document.getElementById('content').innerHTML =
      '<div class="card"><div class="empty"><div class="empty-t">This page could not be displayed</div>'+
      '<div class="empty-d">'+esc(String(err && err.message || err))+'</div>'+
      '<button class="btn btn-sm btn-primary" data-act="nav" data-page="overview" style="margin-top:6px">Back to Overview</button></div></div>';
    return;
  }
  afterRender(page);
}
function afterRender(page){
  if (liveTimer) { clearInterval(liveTimer); liveTimer = null; }
  /* live tail polls real traffic in the live layer; nothing generated */
  if (window.__relayRouting) window.__relayRouting.afterRender(page);
  if (window.__relayFeatures) window.__relayFeatures.afterRender(page);
  if (window.__relayOps) window.__relayOps.afterRender(page);
  if (window.__relayScreens) window.__relayScreens.afterRender(page);
}

/* ---------------- shared blocks ---------------- */
function pageHead(title, sub, actions){
  return '<div class="page-head"><div><h1>'+title+'</h1><p class="page-sub">'+sub+'</p></div>'+(actions?'<div class="head-actions">'+actions+'</div>':'')+'</div>';
}
function healthBanner(){
  var live = window.__nikaLive || {};
  if (state.health === 'limited') {
    var lr = (live.healthReasons || [])[0];
    return '<div class="banner">'+icon('info',17)+
      '<div><b>Limited.</b> '+esc(lr ? lr.label : 'Some providers are limited; Auto is using healthy routes.')+
      '<div style="margin-top:3px;opacity:.85">'+esc(live.healthSub || '')+'</div></div>'+
      '<div class="banner-actions"><button class="btn btn-sm" data-act="goto" data-page="'+esc(lr?lr.action:'providers')+'">'+esc(lr?lr.actionLabel:'View providers')+'</button></div></div>';
  }
  if (state.health === 'degraded') {
    var r = (live.healthReasons || [])[0];
    return '<div class="banner banner-warn">'+icon('alert',17)+
      '<div><b>Degraded.</b> '+esc(r ? r.label : (live.healthSub || 'Measured health: degraded'))+
      '<div style="margin-top:3px;opacity:.85">'+esc(live.healthSub || '')+'</div></div>'+
      '<div class="banner-actions"><button class="btn btn-sm" data-act="goto" data-page="'+esc(r?r.action:'providers')+'">'+esc(r?r.actionLabel:'View providers')+'</button></div></div>';
  }
  if (state.health === 'offline') {
    return '<div class="banner banner-err">'+icon('alert',17)+
      '<div><b>Gateway unreachable.</b> Health: Unknown — the Hub could not be measured.</div>'+
      '<div class="banner-actions"><button class="btn btn-sm" data-act="recover">Retry connection</button></div></div>';
  }
  return '';
}
function statCard(tone, ic, label, value, page, params){
  return '<button class="stat" data-act="goto" data-page="'+page+'"'+(params?' data-params="'+esc(params)+'"':'')+'>'+
    '<span class="stat-ico '+tone+'">'+icon(ic,19)+'</span>'+
    '<span style="min-width:0"><span class="stat-num">'+value+'</span><span class="stat-lbl" style="display:block">'+label+'</span></span>'+
    '<span class="stat-arrow">'+icon('arrowUR',15)+'</span></button>';
}
function rangeSeg(){
  return [['today','Today'],['7d','7 days'],['30d','30 days']].map(function(o){
    return '<button class="'+(state.range===o[0]?'on':'')+'" data-act="range" data-v="'+o[0]+'">'+o[1]+'</button>';
  }).join('');
}

/* Page renderers live in app-pages.js (the state-driven screens) and
   app-screens.js (traffic, insights, studio, quality, reliability, access,
   security). This file owns the shell, router, modals and events. */





/* ---------------- routing ---------------- */
/* The advanced routing page lives in app-routing.js and receives this module's
   state and helpers through window.__relayRouting.init(). */
function pageRouting(){
  if (window.__relayRouting) return window.__relayRouting.page();
  return pageHead('Routing','Decide which model answers each request.','');
}







/* Every page is rendered by its own module. app-pages.js holds the state-driven
   screens, app-screens.js the operational ones, app-features.js clients. */
function pageFrom(moduleName, name){
  var m = window[moduleName];
  if (m && m.PAGES && m.PAGES[name]) return m.PAGES[name]();
  return pageHead(TITLES[name] || name, 'This screen could not be loaded.', '');
}
function screenPage(name){ return function(){ return pageFrom('__relayScreens', name); }; }
function statePage(name){ return function(){ return pageFrom('__relayPages', name); }; }
var PAGES = {
  overview: statePage('overview'),
  traffic: screenPage('traffic'),
  insights: screenPage('insights'),
  models: statePage('models'),
  providers: statePage('providers'),
  routing: pageRouting,
  studio: screenPage('studio'),
  quality: screenPage('quality'),
  reliability: screenPage('reliability'),
  usage: statePage('usage'),
  access: screenPage('access'),
  activity: statePage('activity'),
  clients: function(){ return window.__relayFeatures ? window.__relayFeatures.page() : ''; },
  security: screenPage('security'),
  guide: function(){ return window.__nikaGuide ? window.__nikaGuide.page() : pageHead('User guide','Guide could not be loaded.',''); },
  about: function(){ return window.__nikaGuide ? window.__nikaGuide.aboutPage() : pageHead('About','About could not be loaded.',''); },
  settings: statePage('settings')
};

/* ---------------- toasts / files ---------------- */
function toast(title, desc, kind){
  kind = kind || 'ok';
  var el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = '<span class="toast-ico '+kind+'">'+icon(kind==='ok'?'check':(kind==='err'?'alert':'info'),13)+'</span>'+
    '<span style="min-width:0"><span class="toast-t">'+esc(title)+'</span>'+(desc?'<span class="toast-d">'+esc(desc)+'</span>':'')+'</span>';
  document.getElementById('toasts').appendChild(el);
  setTimeout(function(){
    el.classList.add('out');
    setTimeout(function(){ if (el.parentNode) el.parentNode.removeChild(el); }, 220);
  }, 3200);
}
function copyText(text){
  function fallback(){
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch(e) {}
    document.body.removeChild(ta);
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function(){ toast('Copied', text); }, function(){ fallback(); toast('Copied', text); });
  } else { fallback(); toast('Copied', text); }
}
function downloadFile(name, content, type){
  try {
    var blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    setTimeout(function(){ URL.revokeObjectURL(url); }, 1500);
    return true;
  } catch(e) { return false; }
}

/* ---------------- modals ---------------- */
function openModal(html){
  document.getElementById('overlayInner').innerHTML = html;
  document.getElementById('overlay').classList.add('open');
}
function closeModal(){
  document.getElementById('overlay').classList.remove('open');
  document.getElementById('overlayInner').innerHTML = '';
  ui.manageProvider = null; ui.manageBusy = false; ui.manageResult = '';
  ui.connectStep = 1; ui.connectProvider = null; ui.connectKey = '';
  ui.connectSelected = []; ui.connectError = ''; ui.connectBusy = false;
  ui.connectQuery = ''; ui.connectIndex = 0; ui.connectCustom = false;
  ui.ruleDraft = null;
  ui.rTaskDraft = null;
  ui.modelDraft = null; ui.modelError = '';
}
function modelsFor(id){
  var existing = state.models.filter(function(m){ return m.provider === id; });
  if (existing.length) return existing;
  return CATALOG_MODELS[id] || [];
}
/* ----- connect picker: search over the app's own provider + model data ----- */
function providerStatusLabel(id){
  var rec = providerRecord(id);
  if (!rec) return { text:'Not connected', tone:'mute' };
  var st = statusOf(rec);
  if (st === 'connected') return { text:'Connected', tone:'ok' };
  if (st === 'rate_limited') return { text:'Rate limited', tone:'warn' };
  return { text:'Unreachable', tone:'warn' };
}
function recentProviders(){
  var seen = {}, out = [];
  for (var i = 0; i < state.activity.length && out.length < 4; i++) {
    var id = state.activity[i].provider;
    if (seen[id]) continue;
    seen[id] = 1;
    if (providerRecord(id) || CATALOG_MODELS[id]) out.push({ type:'provider', id:id, label:catalogOf(id).name });
  }
  return out;
}
function connectResults(){
  var q = ui.connectQuery.trim().toLowerCase();
  if (!q) {
    var recent = recentProviders();
    /* First run: nothing has been used yet, so an empty picker would hide
       the whole catalogue behind a search box. Show it instead. */
    if (recent.length) return recent;
    return CATALOG.slice(0, 12).map(function(c){ return { type:'provider', id:c.id, label:c.name }; });
  }
  var out = [], ids = {};
  CATALOG.forEach(function(c){ ids[c.id] = 1; });
  state.providers.forEach(function(p){ ids[p.id] = 1; });
  Object.keys(ids).forEach(function(id){
    var c = catalogOf(id);
    if (c.name.toLowerCase().indexOf(q) > -1 || (c.subtitle || '').toLowerCase().indexOf(q) > -1) {
      out.push({ type:'provider', id:id, label:c.name });
    }
  });
  var models = state.models.map(function(m){ return { name:m.name, provider:m.provider, context:m.context }; });
  Object.keys(CATALOG_MODELS).forEach(function(pid){
    CATALOG_MODELS[pid].forEach(function(m){
      var dup = false;
      for (var j=0;j<models.length;j++) if (models[j].name === m.name) dup = true;
      if (!dup) models.push({ name:m.name, provider:pid, context:m.context });
    });
  });
  models.forEach(function(m){
    if (m.name.toLowerCase().indexOf(q) > -1) out.push({ type:'model', id:m.provider, label:m.name, model:m });
  });
  return out.slice(0, 40);
}
function connectRow(r, idx, sel){
  var st = providerStatusLabel(r.id);
  var right = r.type === 'model'
    ? '<span class="chip" style="margin-left:auto;height:22px;font-size:10.5px">'+fmtTokens(r.model.context)+' ctx</span>'
    : '<span class="sres-st '+st.tone+'" style="margin-left:auto">'+st.text+'</span>';
  var sub = r.type === 'model'
    ? esc(catalogOf(r.id).name) + ' · model'
    : esc(catalogOf(r.id).subtitle || '');
  return '<button class="sres'+(sel?' sel':'')+'" data-act="connect-choose" data-idx="'+idx+'">'+
    mark(r.id)+
    '<span style="min-width:0"><span class="sres-n">'+esc(r.label)+'</span><span class="sres-s">'+sub+'</span></span>'+
    right+'</button>';
}
function connectResultsInner(){
  var rows = connectResults(), q = ui.connectQuery.trim();
  if (!rows.length) {
    if (!q) return '<div class="sres-hint">Type to search providers and models.</div>';
    return '<div class="nores">'+icon('search',18)+
      '<div class="nores-t">No matches for “'+esc(q)+'”</div>'+
      '<div class="nores-d">Check the spelling, or connect a provider that is not in the catalogue yet.</div>'+
      '<button class="btn btn-sm" data-act="connect-custom">'+icon('plus',14)+'Add a custom provider</button></div>';
  }
  var sel = Math.min(ui.connectIndex, rows.length - 1);
  return '<div class="sres-head"><span>'+(q ? 'Results' : (recentProviders().length ? 'Recently used' : 'Provider catalogue'))+'</span><span>'+rows.length+'</span></div>'+
    rows.map(function(r, i){ return connectRow(r, i, i === sel); }).join('');
}
function connectResultsClass(){
  var q = ui.connectQuery.trim();
  return 'search-results' + ((!q && !connectResults().length) ? ' is-empty' : '');
}
function refreshConnectList(){
  var host = document.getElementById('connectResults');
  if (!host) return;
  host.className = connectResultsClass();
  host.innerHTML = connectResultsInner();
}
function connectKeyBody(){
  var rec = providerRecord(ui.connectProvider);
  var st = providerStatusLabel(ui.connectProvider);
  var c = catalogOf(ui.connectProvider);
  return '<div style="padding-top:4px">'+
    '<div class="chosen">'+mark(ui.connectProvider)+
      '<span style="min-width:0"><span class="sres-n">'+esc(c.name)+'</span><span class="sres-s">'+esc(c.subtitle || '')+'</span></span>'+
      '<span class="sres-st '+st.tone+'" style="margin-left:auto">'+st.text+'</span>'+
      '<button class="btn btn-xs" data-act="connect-change">Change</button></div>'+
    '<div class="field" style="margin-top:14px"><label for="apiKey">API key</label>'+
      '<div class="input-wrap">'+
        '<span class="ic">'+icon('key',15)+'</span>'+
        '<input class="input'+(ui.connectError?' invalid':'')+'" id="apiKey" data-act="connect-key" type="'+(ui.connectShowKey?'text':'password')+'" placeholder="sk-live-…" value="'+esc(ui.connectKey)+'" style="padding-right:64px" autocomplete="off">'+
        '<button class="btn btn-xs" data-act="toggle-key" style="position:absolute;right:6px">'+(ui.connectShowKey?'Hide':'Show')+'</button>'+
      '</div>'+
      (ui.connectProvider==='cloudflare'
        ? '<div class="field" style="margin-top:12px"><label for="cfAccount">Cloudflare Account ID</label>'+
          '<input class="input" id="cfAccount" placeholder="32-character Account ID from the Cloudflare dashboard" autocomplete="off" spellcheck="false">'+
          '<span style="font-size:11.5px;color:var(--muted)">Cloudflare needs both: Account ID + API token. Hub checks the token against your account model list.</span></div>'
        : '')+
      (ui.connectError ? '<span class="err">'+icon('alert',13)+esc(ui.connectError)+'</span>' : '')+
      '<span style="font-size:11.5px;color:var(--muted)">Checked for shape only — the key itself is never stored.</span>'+
    '</div>'+
    '<button class="link-btn" data-act="get-key" data-provider="'+esc(ui.connectProvider)+'" style="margin-top:10px">'+
      icon('arrowUR',13)+'Get API key</button></div>';
}
function connectCustomBody(){
  return '<div style="padding-top:4px">'+
    '<button class="link-btn" data-act="connect-custom-back" style="margin-bottom:12px">Back to search</button>'+
    '<div class="field"><label for="cName">Provider name</label>'+
      '<input class="input" id="cName" data-act="custom-field" data-key="name" placeholder="My inference server" value="'+esc(ui.customName)+'" autocomplete="off"></div>'+
    '<div class="field" style="margin-top:12px"><label for="cUrl">Base URL <span class="muted">(optional)</span></label>'+
      '<input class="input" id="cUrl" data-act="custom-field" data-key="url" placeholder="localhost:8000/v1" value="'+esc(ui.customUrl)+'" autocomplete="off"></div>'+
    '<div class="field" style="margin-top:12px"><label for="cKey">API key <span class="muted">(optional)</span></label>'+
      '<input class="input" id="cKey" data-act="custom-field" data-key="key" type="password" placeholder="sk-…" value="'+esc(ui.customKey)+'" autocomplete="off"></div>'+
    '<p style="font-size:11.5px;color:var(--muted);margin-top:12px">A custom provider starts with no models. Everything stays local to this file.</p>'+
    '</div>';
}
function connectPickBody(){
  if (ui.connectCustom) return connectCustomBody();
  if (ui.connectProvider) return connectKeyBody();
  return '<div style="padding-top:4px">'+
    '<div class="input-wrap">'+
      '<span class="ic">'+icon('search',15)+'</span>'+
      '<input class="input" id="connectSearch" data-act="connect-search" placeholder="Search providers or models" value="'+esc(ui.connectQuery)+'" autocomplete="off" spellcheck="false">'+
    '</div>'+
    '<div class="'+connectResultsClass()+'" id="connectResults">'+connectResultsInner()+'</div>'+
    '</div>';
}
function chooseConnectResult(r){
  if (!r) return;
  ui.connectProvider = r.id;
  ui.connectSelected = modelsFor(r.id).map(function(m){ return m.name; });
  ui.connectQuery = ''; ui.connectIndex = 0; ui.connectError = '';
  renderConnect();
}

function connectBody(){
  if (ui.connectBusy) {
    return '<div class="busy"><span class="spinner"></span><div style="font-size:13px;font-weight:550">Discovering models…</div>'+
      '<div style="font-size:12px;color:var(--muted)">Reading the provider catalogue</div></div>';
  }
  if (ui.connectStep === 1) return connectPickBody();
  var c = catalogOf(ui.connectProvider);
  var models = modelsFor(ui.connectProvider);
  var allOn = models.length > 0 && ui.connectSelected.length === models.length;
  return '<div style="padding-top:2px">'+
    '<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2);margin-bottom:14px">'+
      mark(c.id)+
      '<span style="min-width:0"><span style="font-size:13px;font-weight:560;display:block">'+esc(c.name)+'</span>'+
      '<span style="font-size:11.5px;color:var(--muted);display:block">'+esc(c.subtitle)+'</span></span>'+
      '<button class="btn btn-xs" data-act="connect-back" style="margin-left:auto">Change</button>'+
    '</div>'+
    '<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">'+
      '<span class="lbl">Models found</span>'+
      '<span class="chip" style="margin-left:auto">'+ui.connectSelected.length+' of '+models.length+' selected</span>'+
      '<button class="btn btn-xs" data-act="select-all">'+(allOn?'Clear all':'Select all')+'</button>'+
    '</div>'+
    '<div class="mlist">'+models.map(function(m){
      var on = ui.connectSelected.indexOf(m.name) > -1;
      return '<button class="mrow" data-act="toggle-model" data-id="'+esc(m.name)+'">'+
        '<span class="cb'+(on?' on':'')+'">'+(on?icon('check',11):'')+'</span>'+
        '<span class="mrow-n">'+esc(m.name)+'</span>'+
        '<span class="mrow-m">'+(m.context==null?'Unknown ctx':num(m.context)+' ctx')+' · '+(m.priceIn==null?'Unknown price':'$'+Number(m.priceIn).toFixed(2))+'</span></button>';
    }).join('')+'</div>'+
    '<p style="font-size:11.5px;color:var(--muted);margin-top:10px">Selected models appear in Models and can be used in routing rules.</p>'+
    '</div>';
}
function renderConnect(){
  var foot = '';
  if (!ui.connectBusy) {
    if (ui.connectCustom) {
      foot = '<button class="btn" data-act="connect-custom-back">Back</button><span class="spacer"></span>'+
        '<button class="btn btn-primary" data-act="add-custom">Add provider</button>';
    } else if (ui.connectStep === 1) {
      foot = '<button class="btn" data-act="close-modal">Cancel</button><span class="spacer"></span>'+
        '<button class="btn btn-primary" data-act="connect-continue">Continue</button>';
    } else {
      foot = '<button class="btn" data-act="connect-back">Back</button><span class="spacer"></span>'+
        '<button class="btn btn-primary" data-act="connect-add"'+(ui.connectSelected.length?'':' disabled')+'>'+
        (ui.connectSelected.length ? 'Add '+ui.connectSelected.length+' model'+(ui.connectSelected.length>1?'s':'') : 'Select a model')+'</button>';
    }
  }
  var title = ui.connectCustom ? 'Add a custom provider' : (ui.connectStep === 1 ? 'Connect provider' : 'Select models');
  var sub = ui.connectCustom
    ? 'Point the gateway at any endpoint you run yourself.'
    : 'Search for a provider or one of its models, then connect it once.';
  var steps = ui.connectCustom ? '' :
    '<div class="steps"><span class="step-dot on">1</span><span>Key</span><span class="step-line"></span>'+
      '<span class="step-dot'+(ui.connectStep===2?' on':'')+'">2</span><span>Models</span><span class="step-line"></span>'+
      '<span class="step-dot">3</span><span>Add</span></div>';
  openModal('<div class="modal">'+
    '<div class="modal-head"><div><div class="modal-title">'+title+'</div>'+
      '<div class="modal-sub">'+sub+'</div></div>'+
      '<button class="modal-x" data-act="close-modal" aria-label="Close">'+icon('x',17)+'</button></div>'+
    steps+
    '<div class="modal-body">'+connectBody()+'</div>'+
    '<div class="modal-foot">'+foot+'</div></div>');
  if (ui.connectBusy) return;
  var key = document.getElementById('apiKey');
  if (key && ui.connectStep === 1 && ui.connectProvider) { key.focus(); return; }
  var search = document.getElementById('connectSearch');
  if (search) search.focus();
  var cName = document.getElementById('cName');
  if (cName) cName.focus();
}
function renderManage(){
  var p = providerRecord(ui.manageProvider);
  if (!p) return;
  var c = catalogOf(p.id);
  var models = state.models.filter(function(m){ return m.provider === p.id; });
  var st = statusOf(p);
  openModal('<div class="modal">'+
    '<div class="modal-head"><div style="display:flex;align-items:center;gap:11px">'+
      mark(p.id)+
      '<div><div class="modal-title">'+esc(c.name)+'</div><div class="modal-sub">'+esc(c.subtitle)+'</div></div></div>'+
      '<button class="modal-x" data-act="close-modal" aria-label="Close">'+icon('x',17)+'</button></div>'+
    '<div class="modal-body">'+
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:14px;flex-wrap:wrap">'+statusPill(st)+
        '<span class="chip mono">'+esc(p.keyHint||'No key stored')+'</span>'+
        '<span class="muted" style="margin-left:auto;font-size:11px">Vault — never copied out</span></div>'+
      '<div class="kv"><span class="kv-k">Median latency</span><span class="kv-v">'+((st==='unreachable' || !p.latency)?'—':num(p.latency)+' ms')+'</span></div>'+
      '<div class="kv"><span class="kv-k">Capacity remaining</span><span class="kv-v">'+(st==='unreachable'||p.capacity==null?'Unknown':p.capacity+'%')+'</span></div>'+
      '<div class="kv"><span class="kv-k">Models</span><span class="kv-v">'+models.length+(p.pendingModels?' · '+p.pendingModels+' awaiting approval':'')+'</span></div>'+
      '<div class="kv"><span class="kv-k">Last checked</span><span class="kv-v">'+esc(p.checked||'Never checked')+'</span></div>'+
      '<div style="margin-top:14px;border-top:1px solid var(--line-soft);padding-top:12px">'+
        '<div class="lbl" style="margin-bottom:6px">Data terms</div>'+
        (p.terms && p.terms.approved
          ? '<span class="pill pill-ok"><span class="d"></span>Approved for internal</span>'+
            '<div class="muted" style="font-size:12px;margin-top:6px">Approved by '+esc(p.terms.approvedBy||'owner')+(p.terms.approvedAt?' · '+esc(String(p.terms.approvedAt).slice(0,10)):'')+'. Internal material may go to this provider.</div>'+
            '<button class="btn btn-sm" style="margin-top:8px" data-act="terms-approve" data-id="'+esc(p.id)+'" data-approved="0">Withdraw approval</button>'
          : '<span class="pill pill-warn"><span class="d"></span>Not approved — public only</span>'+
            '<div class="muted" style="font-size:12px;margin-top:6px">'+esc((p.terms&&p.terms.notes)||'You have not approved this provider for internal material. Internal requests will not go here.')+'</div>'+
            '<button class="btn btn-sm btn-primary" style="margin-top:8px" data-act="terms-approve" data-id="'+esc(p.id)+'" data-approved="1">Approve for internal</button>')+
      '</div>'+
      '<div style="margin-top:14px"><div class="lbl" style="margin-bottom:7px">Models through this provider</div>'+
        '<div class="mlist">'+models.map(function(m){
          return '<div class="mrow"><span class="mrow-n">'+esc(m.name)+'</span><span class="mrow-m">'+(m.context==null?'Unknown ctx':num(m.context)+' ctx')+' · '+(m.latency==null?'Unknown':num(m.latency)+' ms')+'</span></div>';
        }).join('')+'</div></div>'+
      (ui.manageResult ? '<div style="margin-top:12px"><span class="pill '+(ui.manageResult.ok?'pill-ok':'pill-err')+'"><span class="d"></span>'+esc(ui.manageResult.text)+'</span></div>' : '')+
    '</div>'+
    '<div class="modal-foot">'+
      '<button class="btn btn-sm btn-danger" data-act="disconnect">'+icon('trash',14)+'Disconnect</button>'+
      '<span class="spacer"></span>'+
      '<button class="btn btn-sm" data-act="test-connection"'+(ui.manageBusy?' disabled':'')+'>'+icon('zap',14)+(ui.manageBusy?'Testing…':'Test connection')+'</button>'+
      '<button class="btn btn-sm btn-primary" data-act="close-modal">Done</button>'+
    '</div></div>');
}
function renderRule(){
  var d = ui.ruleDraft;
  var modelOpts = state.models.map(function(m){
    return '<option value="'+esc(m.name)+'"'+(d.target===m.name?' selected':'')+'>'+esc(m.name)+' · '+esc(catalogOf(m.provider).name)+'</option>';
  }).join('');
  var conds = ['Always','Context > 100k','Latency first','Cost sensitive','On 429','On 5xx'];
  openModal('<div class="modal">'+
    '<div class="modal-head"><div><div class="modal-title">'+(d.id?'Edit rule':'New rule')+'</div>'+
      '<div class="modal-sub">Rules run top to bottom. The first match decides the model.</div></div>'+
      '<button class="modal-x" data-act="close-modal" aria-label="Close">'+icon('x',17)+'</button></div>'+
    '<div class="modal-body">'+
      '<div class="field"><label>Rule name</label><input class="input" data-act="rule-field" data-key="name" value="'+esc(d.name)+'" placeholder="Long context"></div>'+
      '<div class="field" style="margin-top:14px"><label>Condition</label><select class="select" data-act="rule-field" data-key="cond">'+
        conds.map(function(v){ return '<option value="'+esc(v)+'"'+(d.cond===v?' selected':'')+'>'+esc(v)+'</option>'; }).join('')+'</select></div>'+
      '<div class="field" style="margin-top:14px"><label>Send to model</label><select class="select" data-act="rule-field" data-key="target">'+modelOpts+'</select></div>'+
      '<div class="sw-row" style="margin-top:6px"><div><div class="sw-t">Enabled</div><div class="sw-d">Turn off to keep the rule without using it.</div></div>'+
        '<button class="sw'+(d.on?' on':'')+'" data-act="rule-toggle" aria-label="Toggle rule"></button></div>'+
    '</div>'+
    '<div class="modal-foot"><button class="btn" data-act="close-modal">Cancel</button><span class="spacer"></span>'+
      '<button class="btn btn-primary" data-act="save-rule">'+(d.id?'Save rule':'Create rule')+'</button></div></div>');
}

/* ---------------- add model ----------------
   One dialog, two steps: details, then a review of exactly what will be added.
   The commit goes through the gateway (NikaGateway.addModel) — the screen never
   writes to the model list itself. */
function modelChecks(d){
  var prov = providerRecord(d.provider);
  var name = (d.name || '').trim();
  return [
    { ok:!!name, label:'Model name', detail:name ? 'Ready to add' : 'Required — use the name the provider expects' },
    { ok:!state.models.some(function(m){ return m.name === name; }), label:'Not already listed', detail:'Model names must be unique' },
    { ok:!!prov, label:'Provider connected', detail:prov ? catalogOf(d.provider).name : 'Connect this provider first' },
    { ok:(d.apiKey || '').trim().length >= 8, label:'API key', detail:'Checked once for shape, then never stored' }
  ];
}
function modelReviewBody(d){
  var prov = providerRecord(d.provider);
  var rows = [
    ['Model', (d.name || '').trim() || '—'],
    ['Provider', catalogOf(d.provider).name + (prov ? '' : ' (not connected)')],
    ['API key', d.apiKey ? 'ends in ' + String(d.apiKey).slice(-4) : 'not set'],
    ['Privacy', d.privacy || 'internal'],
    ['Endpoint', d.useBaseUrl && d.baseUrl ? d.baseUrl : 'Provider default'],
    ['Context window', d.context==null||d.context==='' ? 'Unknown' : num(Number(d.context)) + ' tokens'],
    ['p50 latency', d.latency==null||d.latency==='' ? 'Unknown' : Number(d.latency) + ' ms'],
    ['Price in / out', (d.priceIn==null||d.priceIn===''?'Unknown':'$' + Number(d.priceIn).toFixed(2)) + ' / ' + (d.priceOut==null||d.priceOut===''?'Unknown':'$' + Number(d.priceOut).toFixed(2)) + ' per 1M']
  ];
  var checks = modelChecks(d);
  var ok = checks.every(function(c){ return c.ok; });
  return '<div class="modal-body">'+
    '<div class="steps"><span class="step-dot on">1</span><span>Details</span><span class="step-line"></span>'+
      '<span class="step-dot on">2</span><span>Review</span><span class="step-line"></span>'+
      '<span class="step-dot">3</span><span>Add</span></div>'+
    rows.map(function(r){
      return '<div class="kv"><span class="kv-k">'+esc(r[0])+'</span><span class="kv-v">'+esc(String(r[1]))+'</span></div>';
    }).join('')+
    '<div class="section-label" style="margin-top:16px">Checks</div>'+
    checks.map(function(c){
      return '<div class="kv"><span><span class="kv-v">'+esc(c.label)+'</span>'+
        '<span class="hint" style="display:block">'+esc(c.detail)+'</span></span>'+
        '<span class="pill '+(c.ok ? 'pill-ok' : 'pill-err')+'"><span class="d"></span>'+(c.ok ? 'Pass' : 'Fix')+'</span></div>';
    }).join('')+
    '<p class="muted" style="font-size:11.5px;margin-top:12px">The key is tested with the provider; models roll out here for you to Add.</p>'+
    '</div>'+
    '<div class="modal-foot"><button class="btn" data-act="model-back">Back to edit</button><span class="spacer"></span>'+
      '<button class="btn btn-primary" data-act="save-model"'+(ok && !ui.modelBusy ? '' : ' disabled')+'>'+
      (ui.modelBusy ? 'Adding…' : 'Add model')+'</button></div>';
}
function renderModelReview(){
  openModal('<div class="modal">'+
    '<div class="modal-head"><div><div class="modal-title">Review before adding</div>'+
      '<div class="modal-sub">Check these details. Nothing is added until you press Add model.</div></div>'+
      '<button class="modal-x" data-act="close-modal" aria-label="Close">'+icon('x',17)+'</button></div>'+
    modelReviewBody(ui.modelDraft)+'</div>');
}
function renderModelModal(){
  var d = ui.modelDraft;
  if (!d) return;
  if (ui.modelStep === 'review') { renderModelReview(); return; }
  var provs = state.providers.map(function(p){
    return '<option value="'+p.id+'"'+(d.provider===p.id?' selected':'')+'>'+esc(catalogOf(p.id).name)+'</option>';
  }).join('');
  openModal('<div class="modal">'+
    '<div class="modal-head"><div><div class="modal-title">Add a model</div>'+
      '<div class="modal-sub">Add any model your provider serves. You review it before it is added.</div></div>'+
      '<button class="modal-x" data-act="close-modal" aria-label="Close">'+icon('x',17)+'</button></div>'+
    '<div class="steps"><span class="step-dot on">1</span><span>Details</span><span class="step-line"></span>'+
      '<span class="step-dot">2</span><span>Review</span><span class="step-line"></span>'+
      '<span class="step-dot">3</span><span>Add</span></div>'+
    '<div class="modal-body">'+
      '<div class="field"><label for="mName">Model name</label>'+
        '<input class="input'+(ui.modelError?' invalid':'')+'" id="mName" data-act="model-field" data-key="name" value="'+esc(d.name)+'" placeholder="llama-3.3-70b-versatile" autocomplete="off" spellcheck="false">'+
        (ui.modelError?'<span class="err">'+icon('alert',13)+esc(ui.modelError)+'</span>':'')+'</div>'+
      '<div class="field" style="margin-top:14px"><label>Provider</label>'+
        '<select class="select" data-act="model-field" data-key="provider">'+provs+'</select></div>'+
      '<div class="field" style="margin-top:14px"><label for="mKey">API key<span class="req">Required</span></label>'+
        '<input class="input'+(ui.modelKeyError?' invalid':'')+'" id="mKey" type="password" data-act="model-field" data-key="apiKey" value="'+esc(d.apiKey)+'" placeholder="sk-…" autocomplete="off" spellcheck="false">'+
        (ui.modelKeyError?'<span class="err">'+icon('alert',13)+esc(ui.modelKeyError)+'</span>':'<span class="hint">Every model needs the key of the provider it calls. It is checked for shape and never stored.</span>')+'</div>'+
      '<div class="sw-row" style="margin-top:14px;padding-bottom:12px">'+
        '<div><div class="sw-t">Custom base URL</div>'+
          '<div class="sw-d">Send this model’s requests to your own endpoint instead of the provider default.</div></div>'+
        '<button class="sw'+(d.useBaseUrl?' on':'')+'" data-act="toggle-baseurl" role="switch" aria-checked="'+(d.useBaseUrl?'true':'false')+'" aria-label="Custom base URL"></button></div>'+
      '<div class="field" style="margin-top:12px"><label for="mUrl">Base URL<span class="opt">Optional</span></label>'+
        '<input class="input" id="mUrl" data-act="model-field" data-key="baseUrl" value="'+esc(d.baseUrl)+'" placeholder="https://api.example.com/v1" autocomplete="off" spellcheck="false"'+(d.useBaseUrl?'':' disabled')+'>'+
        '<span class="hint">Turn the switch on to route this model to that address.</span></div>'+
      '<div class="field" style="margin-top:14px"><label>Privacy</label>'+
        '<select class="select" data-act="model-field" data-key="privacy">'+
          '<option value="public"'+(d.privacy==='public'?' selected':'')+'>Public — safe to send to any provider</option>'+
          '<option value="internal"'+(d.privacy!=='public'&&d.privacy!=='confidential'?' selected':'')+'>Internal — providers you trust</option>'+
          '<option value="confidential"'+(d.privacy==='confidential'?' selected':'')+'>Confidential — local or approved only</option>'+
        '</select></div>'+
      '<div class="set-grid" style="margin-top:14px">'+
        '<div class="field"><label>Context window</label><input class="input" data-act="model-field" data-key="context" inputmode="numeric" value="'+esc(d.context)+'" placeholder="128000"></div>'+
        '<div class="field"><label>Latency p50 (ms)</label><input class="input" data-act="model-field" data-key="latency" inputmode="numeric" value="'+esc(d.latency)+'" placeholder="240"></div>'+
        '<div class="field"><label>Price in ($/1M)</label><input class="input" data-act="model-field" data-key="priceIn" inputmode="decimal" value="'+esc(d.priceIn)+'" placeholder="0.30"></div>'+
        '<div class="field"><label>Price out ($/1M)</label><input class="input" data-act="model-field" data-key="priceOut" inputmode="decimal" value="'+esc(d.priceOut)+'" placeholder="2.50"></div>'+
      '</div>'+
      '<p class="muted" style="font-size:11.5px;margin-top:12px">The model is added only after you click Add; unknown price/context stay Unknown.</p>'+
    '</div>'+
    '<div class="modal-foot"><button class="btn" data-act="close-modal">Cancel</button><span class="spacer"></span>'+
      '<button class="btn btn-primary" data-act="review-model">Review model</button></div></div>');
  var el = document.getElementById('mName');
  if (el) el.focus();
}

/* ---------------- popovers ---------------- */
function renderBell(){
  var unread = state.notifications.filter(function(n){ return !n.read; }).length;
  var items = state.notifications.length ? state.notifications.map(function(n,i){
    var tone = n.kind === 'warn' ? 'a' : (n.kind === 'ok' ? 'g' : 'n');
    var ic = n.kind === 'warn' ? 'alert' : (n.kind === 'ok' ? 'check' : 'info');
    return '<button type="button" class="note" data-act="note-open" data-idx="'+i+'"'+
      ' data-id="'+esc(n.id||'')+'" data-model="'+esc(n.modelId||'')+'"'+
      ' data-provider="'+esc(n.providerId||'')+'" data-page="'+esc(n.page||'')+'"'+
      ' style="width:100%;text-align:left;background:none;border:none;cursor:pointer;font:inherit;color:inherit">'+
      '<span class="note-ico stat-ico '+tone+'">'+icon(ic,13)+'</span>'+
      '<span style="min-width:0"><span class="note-t" style="display:block;'+(n.read?'font-weight:450;color:var(--muted)':'')+'">'+esc(n.title)+'</span>'+
      '<span class="note-d" style="display:block">'+esc(n.desc)+'</span></span></button>';
  }).join('') : '<div class="empty" style="padding:26px 12px"><div class="empty-ico">'+icon('bell',18)+'</div><div class="empty-t">You are all caught up</div></div>';
  document.getElementById('bellPop').innerHTML =
    '<div class="bell-head" style="display:flex;align-items:center;padding:8px 9px 6px"><span class="pop-head" style="padding:0">Notifications</span>'+
      (unread?'<button class="btn btn-xs" data-act="mark-read" style="margin-left:auto">Mark all read</button>':'')+'</div>'+
    '<div class="bell-list" id="bellList" tabindex="0" role="list" aria-label="Notifications, scrollable">'+items+'</div>';
  var bl=document.getElementById('bellList');
  if(bl&&!bl.__keys){bl.__keys=1;bl.addEventListener('keydown',function(e){
    var step={ArrowDown:56,ArrowUp:-56,PageDown:bl.clientHeight,PageUp:-bl.clientHeight}[e.key];
    if(step!==undefined){e.preventDefault();bl.scrollTop+=step;}
    else if(e.key==='Home'){e.preventDefault();bl.scrollTop=0;}
    else if(e.key==='End'){e.preventDefault();bl.scrollTop=bl.scrollHeight;}
  });}
}
function renderAvatar(){
  document.getElementById('avatarPop').innerHTML = window.__relayFeatures
    ? window.__relayFeatures.avatarPop()
    : '<button class="pop-item" data-act="profile">'+icon('user',15)+'Profile</button>';
}
function renderWsPop(){
  var items = window.NikaData.WORKSPACES.map(function(w){
    var on = state.ws.name === w.name;
    return '<div class="pop-item" aria-disabled="true">'+esc(w.name)+' — one local workspace</div>';
  }).join('');
  document.getElementById('wsPop').innerHTML = '<div class="pop-head">Workspaces</div>'+items+'<div class="pop-sep"></div>'+
    '<button class="pop-item" data-act="goto" data-page="guide">'+icon('info',15)+'User guide</button>';
}
function closePopovers(){
  ['wsWrap','bellWrap','avatarWrap'].forEach(function(id){ document.getElementById(id).classList.remove('open'); });
}
function closeMenus(){
  var open = document.querySelectorAll('.menu-wrap.open');
  for (var i=0;i<open.length;i++) open[i].classList.remove('open');
}

/* ---------------- palette ---------------- */
function paletteItems(){
  var items = NAV.map(function(n){ return { label:n.label, kind:'Page', icon:n.icon, act:'goto', page:n.page }; });
  items.push({ label:'Settings', kind:'Page', icon:'sliders', act:'goto', page:'settings' });
  state.providers.forEach(function(p){
    items.push({ label:catalogOf(p.id).name, kind:'Provider', icon:'plug', act:'manage', id:p.id });
  });
  state.models.forEach(function(m){
    items.push({ label:m.name, kind:'Model · '+catalogOf(m.provider).name, icon:'layers', act:'use-model', id:m.name });
  });
  var q = ui.paletteQuery.toLowerCase();
  if (q) items = items.filter(function(i){ return i.label.toLowerCase().indexOf(q) > -1 || i.kind.toLowerCase().indexOf(q) > -1; });
  return items.slice(0, 40);
}
function paletteListHtml(){
  var items = paletteItems();
  if (!items.length) {
    return '<div class="empty" style="padding:30px 16px"><div class="empty-ico">'+icon('search',18)+'</div>'+
      '<div class="empty-t">Nothing found</div><div class="empty-d">Try a page name, provider or model.</div></div>';
  }
  return items.map(function(i, idx){
    return '<button class="pal-item'+(idx===ui.paletteIndex?' sel':'')+'" data-act="pal-go" data-idx="'+idx+'">'+
      icon(i.icon,15)+'<span class="pal-t">'+esc(i.label)+'</span><span class="pal-k">'+esc(i.kind)+'</span></button>';
  }).join('');
}
function renderPalette(){
  openModal('<div class="palette">'+
    '<div class="pal-input">'+icon('search',17)+
      '<input id="palInput" data-act="pal-input" placeholder="Search pages, providers, models…" value="'+esc(ui.paletteQuery)+'" autocomplete="off">'+
      '<span class="kbd">Esc</span></div>'+
    '<div class="pal-list" id="palList">'+paletteListHtml()+'</div>'+
    '<div class="pal-foot"><span>↑↓ to move</span><span>↵ to open</span><span>Esc to close</span></div></div>');
  var inp = document.getElementById('palInput');
  if (inp) inp.focus();
}
function paletteChoose(){
  var it = paletteItems()[ui.paletteIndex];
  if (!it) return;
  closeModal();
  if (it.act === 'goto') go(it.page);
  else if (it.act === 'manage') { ui.manageProvider = it.id; renderManage(); }
  else if (it.act === 'use-model') startRule(it.id);
}
function updatePaletteSel(){
  var els = document.querySelectorAll('#palList .pal-item');
  for (var i=0;i<els.length;i++) {
    if (i === ui.paletteIndex) els[i].classList.add('sel'); else els[i].classList.remove('sel');
  }
}
function startRule(modelName){
  ui.ruleDraft = { id:null, name:'', desc:'', cond:'Always', target:modelName || state.settings.defaultModel, on:true };
  renderRule();
}
function condDesc(cond){
  var map = {
    'Always':'Every request without a matching rule',
    'Context > 100k':'Prompts above 100k tokens',
    'Latency first':'Latency sensitive traffic',
    'Cost sensitive':'Offline jobs, cost over speed',
    'On 429':'When a provider returns 429',
    'On 5xx':'When a provider returns a server error'
  };
  return map[cond] || 'Custom condition';
}
function setDirty(v){
  ui.dirty = v;
  var bar = document.getElementById('savebar');
  var txt = document.getElementById('savebarText');
  if (bar) { if (v) bar.classList.add('dirty'); else bar.classList.remove('dirty'); }
  if (txt) txt.textContent = v ? 'Unsaved changes' : 'All changes saved';
}
function closeSidebar(){
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('scrim').classList.remove('on');
}

/* ---------------- events ---------------- */
document.addEventListener('click', function(e){
  var t = e.target.closest('[data-act]');
  if (!t) { closeMenus(); closePopovers(); return; }
  var act = t.dataset.act;
  if (act !== 'menu-toggle') closeMenus();
  if (act !== 'bell-toggle' && act !== 'avatar-toggle' && act !== 'ws-toggle' && act !== 'mark-read' && act !== 'note-open') closePopovers();
  if (window.__relayRouting && window.__relayRouting.act(act, t)) return;
  if (window.__relayFeatures && window.__relayFeatures.act(act, t)) return;
  if (window.__relayOps && window.__relayOps.act(act, t)) return;
  if (window.__relayPages && window.__relayPages.act(act, t)) return;
  if (window.__relayScreens && window.__relayScreens.act(act, t)) return;

  switch (act) {
    case 'nav': closeSidebar(); go(t.dataset.page); break;
    case 'goto': go(t.dataset.page, parseParams(t.dataset.params)); break;
    case 'mobile-menu':
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('scrim').classList.add('on');
      break;
    case 'range': state.range = t.dataset.v; paint(); break;
    case 'copy-url': copyText((window.__nikaLive&&window.__nikaLive.rootEndpoint)||(window.location&&window.location.origin)||''); break;
    case 'copy-key': toast('Key','Provider keys stay in the vault and are never copied out','info'); break;

    case 'refresh-providers': toast('Refresh','Provider status is measured by the Hub','info'); break;
    case 'only-limited': ui.providerFilter = 'limited'; paint(); break;
    case 'clear-provider-filter': ui.providerFilter = 'all'; paint(); break;
    case 'retry-provider': toast('Retry','The Hub re-checks this provider','info'); break;
    case 'recover': toast('Health','Gateway health is measured, not set by hand','info'); break;

    case 'open-connect':
      ui.connectStep = 1; ui.connectProvider = null; ui.connectKey = '';
      ui.connectSelected = []; ui.connectError = ''; ui.connectBusy = false;
      renderConnect();
      break;
    case 'close-modal': closeModal(); break;
    case 'connect-choose':
      chooseConnectResult(connectResults()[Number(t.dataset.idx)]);
      break;
    case 'connect-change':
      ui.connectProvider = null; ui.connectError = '';
      ui.connectQuery = ''; ui.connectIndex = 0;
      renderConnect();
      break;
    case 'connect-custom':
      ui.connectCustom = true; ui.connectError = '';
      renderConnect();
      break;
    case 'connect-custom-back':
      ui.connectCustom = false;
      renderConnect();
      break;
    case 'add-custom': toast('Custom provider','The Hub tests and saves it','info'); break;
    case 'toggle-key': ui.connectShowKey = !ui.connectShowKey; renderConnect(); break;
    case 'connect-back': ui.connectStep = 1; renderConnect(); break;
    case 'connect-continue':
      if (!ui.connectProvider) { ui.connectError = 'Choose a provider first.'; renderConnect(); break; }
      if (!ui.connectKey || ui.connectKey.trim().length < 8) { ui.connectError = 'Enter a valid API key to continue.'; renderConnect(); break; }
      ui.connectError = ''; ui.connectBusy = true; renderConnect();
      setTimeout(function(){
        ui.connectBusy = false; ui.connectStep = 2;
        ui.connectSelected = modelsFor(ui.connectProvider).map(function(m){ return m.name; });
        renderConnect();
      }, 800);
      break;
    case 'select-all': {
      var all = modelsFor(ui.connectProvider);
      ui.connectSelected = ui.connectSelected.length === all.length ? [] : all.map(function(m){ return m.name; });
      renderConnect();
      break;
    }
    case 'toggle-model': {
      var id = t.dataset.id, i = ui.connectSelected.indexOf(id);
      if (i > -1) ui.connectSelected.splice(i,1); else ui.connectSelected.push(id);
      renderConnect();
      break;
    }
    case 'connect-add': {
      var pid = ui.connectProvider;
      var chosen = modelsFor(pid).filter(function(m){ return ui.connectSelected.indexOf(m.name) > -1; });
      if (!chosen.length) break;
      var existing = providerRecord(pid);
      if (!existing) {
        var c = catalogOf(pid);
        state.providers.push({ id:pid, status:'connected', latency:c.latency, capacity:c.capacity, checked:'just now', retries:0 });
        chosen.forEach(function(m){
          state.models.push({ name:m.name, provider:pid, context:m.context, priceIn:m.priceIn, priceOut:m.priceOut, latency:m.latency });
        });
        toast(c.name + ' connected', chosen.length + ' model' + (chosen.length>1?'s':'') + ' added');
      } else {
        var have = state.models.filter(function(m){ return m.provider === pid; }).map(function(m){ return m.name; });
        var added = 0;
        chosen.forEach(function(m){
          if (have.indexOf(m.name) === -1) {
            state.models.push({ name:m.name, provider:pid, context:m.context, priceIn:m.priceIn, priceOut:m.priceOut, latency:m.latency });
            added++;
          }
        });
        toast('Models updated', added ? added + ' new model' + (added>1?'s':'') + ' added' : 'Nothing new to add');
      }
      saveState(); closeModal(); paint();
      break;
    }
    case 'manage': ui.manageProvider = t.dataset.id; ui.manageResult = ''; ui.manageBusy = false; renderManage(); break;
    case 'test-connection': {
      ui.manageBusy = true; ui.manageResult = ''; renderManage();
      var mp = providerRecord(ui.manageProvider);
      setTimeout(function(){
        ui.manageBusy = false;
        if (state.health === 'offline') ui.manageResult = { ok:false, text:'No response — the gateway is offline' };
        else if (mp && mp.status === 'rate_limited') ui.manageResult = { ok:false, text:'429 rate limited — try again shortly' };
        else ui.manageResult = { ok:true, text:'Connected · ' + (mp ? num(mp.latency) : '—') + ' ms' };
        renderManage();
      }, 900);
      break;
    }
    case 'disconnect': {
      var dp = providerRecord(ui.manageProvider);
      if (!dp) break;
      var nm = catalogOf(dp.id).name;
      state.providers = state.providers.filter(function(x){ return x.id !== dp.id; });
      state.models = state.models.filter(function(m){ return m.provider !== dp.id; });
      saveState(); closeModal(); paint();
      toast(nm + ' disconnected', 'Its models were removed from the gateway');
      break;
    }

    case 'toggle-setting':
      state.settings[t.dataset.key] = !state.settings[t.dataset.key];
      saveState(); paint();
      break;
    case 'noop': toast('Telemetry is always off', 'This build never contacts a network', 'info'); break;
    case 'save-settings':
      state.health = state.settings.healthState;
      ui.savedSettings = clone(state.settings);
      saveState(); setDirty(false); paint();
      toast('Settings saved', 'Applied to this local gateway');
      break;
    case 'discard':
      if (ui.savedSettings) state.settings = clone(ui.savedSettings);
      setDirty(false); paint();
      toast('Changes discarded', 'Back to the last saved settings', 'info');
      break;
    case 'reset-live':
      try { window.localStorage.removeItem(STORE_KEY); } catch(err) {}
      state = seed();
      ui.savedSettings = clone(state.settings);
      ui.dirty = false; ui.providerFilter = 'all'; ui.live = false;
      paint();
      toast('Live state restored', 'Everything is back to the live Hub state');
      break;

    case 'toggle-rule': {
      var r = state.rules.filter(function(x){ return x.id === t.dataset.id; })[0];
      if (!r) break;
      r.on = !r.on; saveState(); paint();
      break;
    }
    case 'delete-rule':
      state.rules = state.rules.filter(function(x){ return x.id !== t.dataset.id; });
      saveState(); paint(); toast('Rule deleted');
      break;
    case 'dupe-rule': {
      var src = state.rules.filter(function(x){ return x.id === t.dataset.id; })[0];
      if (!src) break;
      state.rules.push({ id:'r' + Date.now(), name:src.name + ' copy', desc:src.desc, cond:src.cond, target:src.target, on:false });
      saveState(); paint(); toast('Rule duplicated', 'The copy starts disabled');
      break;
    }
    case 'set-theme':
      state.settings.theme = t.dataset.v;
      applyTheme(); saveState(); paint();
      break;
    case 'new-model':
      ui.modelDraft = { name:'', provider:(state.providers[0] || { id:'google' }).id, context:'128000', latency:'', priceIn:'', priceOut:'', apiKey:'', baseUrl:'', useBaseUrl:false, privacy:'internal' };
      ui.modelError = '';
      ui.modelKeyError = '';
      ui.modelStep = 'form';
      ui.modelBusy = false;
      renderModelModal();
      break;
    case 'review-model': {
      var rd = ui.modelDraft;
      if (!rd) break;
      var rn = (rd.name || '').trim();
      if (!rn) { ui.modelError = 'Use the model name your provider expects.'; renderModelModal(); break; }
      if (state.models.some(function(m){ return m.name === rn; })) { ui.modelError = 'A model with that name is already listed.'; renderModelModal(); break; }
      if (!(rd.apiKey || '').trim()) { ui.modelKeyError = 'An API key is required to add a model.'; renderModelModal(); break; }
      ui.modelError = ''; ui.modelKeyError = '';
      ui.modelStep = 'review';
      renderModelModal();
      break;
    }
    case 'model-back':
      ui.modelStep = 'form';
      renderModelModal();
      break;
    case 'save-model': {
      var md = ui.modelDraft;
      if (!md || ui.modelBusy) break;
      var badCheck = modelChecks(md).filter(function(c){ return !c.ok; })[0];
      if (badCheck) {
        ui.modelError = badCheck.label + ' — ' + badCheck.detail;
        ui.modelStep = 'form';
        renderModelModal();
        break;
      }
      ui.modelBusy = true;
      renderModelModal();
      window.NikaGateway.addModel({
        name:(md.name || '').trim(),
        providerId:md.provider,
        providerConnected:!!providerRecord(md.provider),
        duplicate:state.models.some(function(m){ return m.name === (md.name || '').trim(); }),
        hasKey:(md.apiKey || '').trim().length >= 8,
        keyLast4:(md.apiKey || '').trim().slice(-4),
        context:md.context, priceIn:md.priceIn, priceOut:md.priceOut, latency:md.latency,
        privacy:md.privacy, baseUrl:md.useBaseUrl ? (md.baseUrl || '').trim() : ''
      }).then(function(res){
        ui.modelBusy = false;
        state.models.push(res.model);
        saveState(); closeModal(); paint();
        toast('Model added', res.model.name + ' is available to routing');
      }, function(err){
        ui.modelBusy = false; ui.modelStep = 'form';
        ui.modelError = (err && err.message) || 'The model could not be added.';
        if (err && err.code === 'MISSING_KEY') ui.modelKeyError = ui.modelError;
        renderModelModal();
        toast('Model not added', ui.modelError, 'err');
      });
      break;
    }
    case 'toggle-baseurl': {
      var bd = ui.modelDraft; if (!bd) break;
      bd.useBaseUrl = !bd.useBaseUrl;
      if (t.classList) t.classList.toggle('on', bd.useBaseUrl);
      if (t.setAttribute) t.setAttribute('aria-checked', bd.useBaseUrl ? 'true' : 'false');
      var urlIn = document.getElementById('mUrl');
      if (urlIn) { urlIn.disabled = !bd.useBaseUrl; if (bd.useBaseUrl && urlIn.focus) urlIn.focus(); }
      break;
    }
    case 'new-rule': startRule(state.settings.defaultModel); break;
    case 'edit-rule': {
      var er = state.rules.filter(function(x){ return x.id === t.dataset.id; })[0];
      if (!er) break;
      ui.ruleDraft = clone(er); renderRule();
      break;
    }
    case 'use-model': startRule(t.dataset.id); break;
    case 'rule-toggle': ui.ruleDraft.on = !ui.ruleDraft.on; renderRule(); break;
    case 'save-rule': {
      var d = ui.ruleDraft;
      var name = (d.name || '').trim();
      if (!name) { toast('Give the rule a name', 'A short label like “Long context”', 'err'); break; }
      if (d.id) {
        var target = state.rules.filter(function(x){ return x.id === d.id; })[0];
        if (target) { target.name = name; target.cond = d.cond; target.target = d.target; target.on = d.on; target.desc = condDesc(d.cond); }
      } else {
        state.rules.push({ id:'r' + Date.now(), name:name, desc:condDesc(d.cond), cond:d.cond, target:d.target, on:d.on });
      }
      saveState(); closeModal(); paint();
      toast(d.id ? 'Rule updated' : 'Rule created', name);
      break;
    }

    case 'mstatus': state.filters.models.status = t.dataset.v; paint(); break;
    case 'sort': {
      var f = state.filters.models;
      if (f.sort === t.dataset.key) f.dir = -f.dir; else { f.sort = t.dataset.key; f.dir = 1; }
      paint();
      break;
    }
    case 'clear-model-filters':
      state.filters.models = { q:'', provider:'all', status:'all', sort:'name', dir:1 };
      paint();
      break;
    case 'clear-activity-filters':
      state.filters.activity = { q:'', status:'all', provider:'all' };
      paint();
      break;
    case 'astatus': state.filters.activity.status = t.dataset.v; paint(); break;
    case 'toggle-live':
      ui.live = !ui.live; paint();
      toast(ui.live ? 'Live tail on' : 'Live tail off', ui.live ? 'New requests appear every few seconds' : 'The log is paused', 'info');
      break;
    case 'clear-activity':
      state.activity = []; saveState(); paint();
      toast('Activity log cleared', 'New requests will appear here');
      break;
    case 'export': {
      var rows = [['Model','Provider','Requests','Tokens','Cost USD']];
      (window.__relayPages ? window.__relayPages.usageRows() : []).forEach(function(r){
        rows.push([r.name, catalogOf(r.provider).name, r.requests, r.tokens, r.cost.toFixed(4)]);
      });
      var csv = rows.map(function(r){ return r.join(','); }).join('\n');
      var ok = downloadFile('nika-ai-hub-usage-' + state.range + '.csv', csv, 'text/csv;charset=utf-8');
      toast(ok ? 'Export ready' : 'Export blocked', ok ? 'nika-ai-hub-usage-' + state.range + '.csv' : 'Your browser blocked the download', ok ? 'ok' : 'err');
      break;
    }

    case 'bell-toggle': document.getElementById('bellWrap').classList.toggle('open'); break;
    case 'avatar-toggle': document.getElementById('avatarWrap').classList.toggle('open'); break;
    case 'ws-toggle': document.getElementById('wsWrap').classList.toggle('open'); break;
    case 'mark-read':
      state.notifications.forEach(function(n){ n.read = true; });
      saveState(); renderBell(); updateChrome(currentPage());
      document.getElementById('bellBtn').classList.remove('has-dot');
      break;
    case 'note-open': {
      var note = state.notifications[Number(t.dataset.idx)];
      if (note) note.read = true;
      saveState(); renderBell(); updateChrome(currentPage());
      closePopovers();
      if (t.dataset.provider && providerRecord(t.dataset.provider)) {
        ui.manageProvider = t.dataset.provider; renderManage();
      } else if (t.dataset.model) go('models');
      else if (t.dataset.page) go(t.dataset.page);
      else go('activity');
      break; }
    case 'profile': toast('Profile', 'Profile is in Settings', 'info'); break;
    case 'signout': toast('Signed out', 'Reload the file to start again', 'info'); break;
    case 'pick-ws':
      state.ws = { name:t.dataset.name, sub:t.dataset.sub, initial:t.dataset.initial };
      saveState(); paint(); toast('Workspace switched', state.ws.name);
      break;
    case 'new-ws': toast('Create workspace', 'One private workspace on this computer', 'info'); break;

    case 'open-palette': ui.paletteQuery = ''; ui.paletteIndex = 0; renderPalette(); break;
    case 'pal-go': ui.paletteIndex = Number(t.dataset.idx); paletteChoose(); break;
    case 'menu-toggle': {
      var wrap = t.parentElement;
      var wasOpen = wrap.classList.contains('open');
      closeMenus();
      if (!wasOpen) wrap.classList.add('open');
      break;
    }
    default: break;
  }
});

document.addEventListener('input', function(e){
  var t = e.target.closest('[data-act]');
  if (!t) return;
  var act = t.dataset.act;
  if (window.__relayRouting && window.__relayRouting.input(act, t)) return;
  if (window.__relayFeatures && window.__relayFeatures.input(act, t)) return;
  if (window.__relayOps && window.__relayOps.input(act, t)) return;
  if (window.__relayScreens && window.__relayScreens.input(act, t)) return;
  if (act === 'msearch') {
    state.filters.models.q = t.value;
    var body = document.getElementById('modelRows');
    if (body && window.__relayPages) {
      body.innerHTML = window.__relayPages.modelRows();
      var count = document.getElementById('modelCount');
      if (count) count.textContent = window.__relayPages.filteredModels().length + ' of ' + state.models.length + ' models';
    }
  } else if (act === 'asearch') {
    state.filters.activity.q = t.value;
    var rows = document.getElementById('activityRows');
    if (rows && window.__relayPages) rows.innerHTML = window.__relayPages.activityRows();
  } else if (act === 'connect-search') {
    ui.connectQuery = t.value;
    ui.connectIndex = 0;
    refreshConnectList();
  } else if (act === 'custom-field') {
    var ck = t.dataset.key;
    if (ck === 'name') ui.customName = t.value;
    else if (ck === 'url') ui.customUrl = t.value;
    else ui.customKey = t.value;
  } else if (act === 'connect-key') {
    ui.connectKey = t.value;
    if (ui.connectError) {
      ui.connectError = '';
      t.classList.remove('invalid');
      var err = t.parentElement.parentElement.querySelector('.err');
      if (err) err.parentNode.removeChild(err);
    }
  } else if (act === 'pal-input') {
    ui.paletteQuery = t.value;
    ui.paletteIndex = 0;
    var list = document.getElementById('palList');
    if (list) list.innerHTML = paletteListHtml();
  } else if (act === 'model-field') {
    if (ui.modelDraft) ui.modelDraft[t.dataset.key] = t.value;
    if (ui.modelError) ui.modelError = '';
    if (ui.modelKeyError) ui.modelKeyError = '';
  } else if (act === 'rule-field') {
    ui.ruleDraft[t.dataset.key] = t.value;
  } else if (act === 'set') {
    state.settings[t.dataset.key] = t.value;
    setDirty(true);
  }
});

document.addEventListener('change', function(e){
  var t = e.target.closest('[data-act]');
  if (!t) return;
  var act = t.dataset.act;
  if (window.__relayRouting && window.__relayRouting.change(act, t)) return;
  if (window.__relayFeatures && window.__relayFeatures.change(act, t)) return;
  if (window.__relayOps && window.__relayOps.change(act, t)) return;
  if (window.__relayScreens && window.__relayScreens.change(act, t)) return;
  if (act === 'mprovider') { state.filters.models.provider = t.value; paint(); }
  else if (act === 'aprovider') { state.filters.activity.provider = t.value; paint(); }
  else if (act === 'health') {
    state.settings.healthState = t.value;
    state.health = t.value;
    saveState(); paint();
    toast(t.value === 'healthy' ? 'Gateway healthy' : (t.value === 'degraded' ? 'Measured health' : 'Measured health'),
      t.value === 'healthy' ? 'Health is measured from live providers' : 'Health is measured, not set by hand', t.value === 'healthy' ? 'ok' : 'err');
  }
});

document.addEventListener('keydown', function(e){
  var meta = e.metaKey || e.ctrlKey;
  if (meta && e.key.toLowerCase() === 'k') {
    e.preventDefault(); ui.paletteQuery = ''; ui.paletteIndex = 0; renderPalette(); return;
  }
  var cSearch = document.getElementById('connectSearch');
  if (cSearch) {
    var cRows = connectResults();
    if (e.key === 'ArrowDown') {
      e.preventDefault(); ui.connectIndex = Math.min(ui.connectIndex + 1, Math.max(cRows.length - 1, 0));
      refreshConnectList(); return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault(); ui.connectIndex = Math.max(ui.connectIndex - 1, 0);
      refreshConnectList(); return;
    }
    if (e.key === 'Enter') {
      e.preventDefault(); chooseConnectResult(cRows[Math.min(ui.connectIndex, cRows.length - 1)]); return;
    }
  }
  if (e.key === 'Enter' && document.activeElement && document.activeElement.id === 'apiKey') {
    e.preventDefault();
    var continueBtn = document.querySelector('[data-act="connect-continue"]');
    if (continueBtn) continueBtn.click();
    return;
  }
  if (e.key === 'Escape') {
    if (document.getElementById('overlay').classList.contains('open')) { closeModal(); return; }
    closePopovers(); closeMenus();
  }
  if (document.getElementById('palInput')) {
    var items = paletteItems();
    if (e.key === 'ArrowDown') { e.preventDefault(); ui.paletteIndex = Math.min(ui.paletteIndex + 1, items.length - 1); updatePaletteSel(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); ui.paletteIndex = Math.max(ui.paletteIndex - 1, 0); updatePaletteSel(); }
    else if (e.key === 'Enter') { e.preventDefault(); paletteChoose(); }
  }
});

document.getElementById('overlay').addEventListener('click', function(e){
  if (e.target.id === 'overlay') closeModal();
});
document.getElementById('scrim').addEventListener('click', closeSidebar);
window.addEventListener('hashchange', function(){ closeSidebar(); render(true); });

/* ---------------- init ---------------- */
if (window.__relayRouting) {
  window.__relayRouting.init({
    state:function(){ return state; },
    ui:ui, esc:esc, icon:icon, clone:clone, toast:toast,
    saveState:saveState, paint:paint, openModal:openModal, closeModal:closeModal,
    pageHead:pageHead, currentPage:currentPage
  });
}
if (window.__relayFeatures) {
  window.__relayFeatures.init({
    state:function(){ return state; },
    ui:ui, esc:esc, icon:icon, toast:toast,
    saveState:saveState, paint:paint, openModal:openModal, closeModal:closeModal,
    pageHead:pageHead, catalogOf:catalogOf, providerRecord:providerRecord,
    usd:usd, num:num, fmtTokens:fmtTokens, downloadFile:downloadFile, copyText:copyText, go:go,
    openConnect:function(id){
      ui.connectProvider = id; ui.connectStep = 1; ui.connectKey = ''; ui.connectError = '';
      ui.connectShowKey = false; ui.connectSelected = []; ui.connectBusy = false;
      ui.connectCustom = false; ui.connectQuery = ''; ui.connectIndex = 0;
      renderConnect();
    },
    replaceState:function(next){ state = next; ui.savedSettings = clone(state.settings); },
    resetLive:function(){
      try { window.localStorage.removeItem(STORE_KEY); } catch(e) {}
      state = seed();
      ui.savedSettings = clone(state.settings);
    }
  });
}
if (window.__relayOps) {
  window.__relayOps.init({
    state:function(){ return state; },
    ui:ui, esc:esc, icon:icon, toast:toast,
    saveState:saveState, paint:paint, openModal:openModal, closeModal:closeModal,
    catalogOf:catalogOf, copyText:copyText,
    seedCopy:function(){ return seed(); },
    settingsChanged:function(){ ui.savedSettings = clone(state.settings); ui.dirty = false; applyTheme(); },
    resetLive:function(){
      try { window.localStorage.removeItem(STORE_KEY); } catch(e) {}
      state = seed();
      ui.savedSettings = clone(state.settings);
      ui.dirty = false;
      applyTheme();
    }
  });
}
if (window.__relayPages) {
  window.__relayPages.init({
    state:function(){ return state; }, ui:ui,
    esc:esc, icon:icon, num:num, usd:usd, fmtTokens:fmtTokens,
    catalogOf:catalogOf, providerRecord:providerRecord, statusOf:statusOf, statusPill:statusPill, mark:mark,
    pageHead:pageHead, statCard:statCard, rangeSeg:rangeSeg, healthBanner:healthBanner,
    connectedCount:connectedCount, limitedCount:limitedCount, resolveAlias:resolveAlias,
    saveState:saveState, paint:paint, toast:toast, openModal:openModal, closeModal:closeModal,
    downloadFile:downloadFile
  });
}
if (window.__relayScreens) {
  window.__relayScreens.init({
    state:function(){ return state; }, ui:ui,
    esc:esc, icon:icon, num:num, usd:usd, fmtTokens:fmtTokens, clone:clone,
    catalogOf:catalogOf, providerRecord:providerRecord, statusOf:statusOf, statusPill:statusPill, mark:mark,
    pageHead:pageHead, statCard:statCard, resolveAlias:resolveAlias,
    saveState:saveState, paint:paint, toast:toast, openModal:openModal, closeModal:closeModal,
    go:go, currentPage:currentPage,
    usageRows:function(){ return window.__relayPages ? window.__relayPages.usageRows() : []; },
    totals:function(){
      if (window.__relayPages && window.__relayPages.totals) return window.__relayPages.totals();
      return { requests:0, tokens:0, cost:0, avg:0 };
    }
  });
}
applyTheme();
initSidebarResizer();
applySidebarWidth();
if (window.matchMedia) {
  var scheme = window.matchMedia('(prefers-color-scheme: dark)');
  var onScheme = function(){ if (themePref() === 'system') applyTheme(); };
  if (scheme.addEventListener) scheme.addEventListener('change', onScheme);
  else if (scheme.addListener) scheme.addListener(onScheme);
}
ui.savedSettings = clone(state.settings);
renderBell();
renderAvatar();
renderWsPop();
render(false);
})();