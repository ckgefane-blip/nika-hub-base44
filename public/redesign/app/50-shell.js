/* ------------------------------------------------------------------ shell -- */

function viewForPage() {
  switch (state.page) {
    case 'providers':
      return viewProviders()
    case 'models':
      return viewModels()
    case 'playground':
      return viewPlayground()
    case 'routing':
      return viewRouting()
    case 'traffic':
      return viewTraffic()
    case 'insights':
      return viewInsights()
    case 'usage':
      return viewUsage()
    case 'activity':
      return viewActivity()
    case 'reliability':
      return viewReliability()
    case 'studio':
      return viewStudio()
    case 'quality':
      return viewQuality()
    case 'access':
      return viewAccess()
    case 'clients':
      return viewClients()
    case 'security':
      return viewSecurity()
    case 'settings':
      return viewSettings()
    default:
      return viewOverview()
  }
}

function wsPopoverHtml() {
  return `<div class="popover left" role="menu" aria-label="Workspace menu">
    <div class="pop-head">Workspace</div>
    <div class="pop-item" data-s="cursor:default"><span class="ws-av">P</span><span data-s="min-width:0;flex:1"><span class="ws-name">Personal workspace</span><span class="ws-sub">Local gateway</span></span>${pill('ok', 'Current')}</div>
    <div class="pop-note">One local workspace on this machine. Team workspaces are not part of this Hub.</div>
    <div class="pop-sep"></div>
    <button type="button" class="pop-item" data-act="open-guide">${icon('book', 15)} User guide</button>
    <button type="button" class="pop-item" data-act="open-about">${icon('info', 15)} About NIKA Hub</button>
  </div>`
}

function noteActionHtml(n) {
  const map = { acted: ['ok', 'Acted \u2713'], waiting: ['warn', 'Waiting for you'], logged: ['', 'Logged'] }
  const m = map[n.action_state] || map.logged
  return `<span class="row wrap" data-s="gap:6px;margin-top:6px;align-items:center">${pill(m[0], m[1])}${n.action_detail ? `<span class="note-desc">${esc(n.action_detail)}</span>` : ''}</span>`
}
function notificationsHtml() {
  const unread = state.notifications.filter((n) => !n.read).length
  const items = state.notifications.length
    ? state.notifications
        .map((n) => {
          const warn = n.kind === 'warn'
          if (n.kind === 'update_available') {
            const version = String(n.title || '').replace(/^Update available:\s*/, '')
            return `<div class="note-item${n.read ? ' read' : ''}"><span class="note-ico info">${icon('download',13)}</span><span data-s="min-width:0;flex:1"><span class="note-title">${esc(n.title)}</span><span class="note-desc">${esc(n.desc)}</span>${noteActionHtml(n)}<span class="row wrap" data-s="gap:6px;margin-top:8px"><button type="button" class="btn btn-xs btn-primary" data-act="update-apply">Update now</button><button type="button" class="btn btn-xs" data-act="update-dismiss" data-version="${esc(version)}">Dismiss</button></span></span></div>`
          }
          if (n.kind === 'free_model_available' || n.kind === 'model_awaiting_approval') {
            return `<div class="note-item${n.read ? ' read' : ''}"><span class="note-ico info">${icon('sparkles',13)}</span><span data-s="min-width:0;flex:1"><span class="note-title">${esc(n.title)}</span><span class="note-desc">${esc(n.desc)}</span>${noteActionHtml(n)}<span class="row wrap" data-s="gap:6px;margin-top:8px"><button type="button" class="btn btn-xs btn-primary" data-act="note-open" data-id="${n.id}">Approve in Discovery</button></span></span></div>`
          }
          return `<button type="button" class="note-item${n.read ? ' read' : ''}" data-act="note-open" data-id="${n.id}"><span class="note-ico ${warn ? 'warn' : 'info'}">${icon(warn ? 'alert' : 'info', 13)}</span>
            <span data-s="min-width:0;flex:1"><span class="note-title">${!n.read ? '<span class="unread" aria-hidden="true"></span>' : ''}${esc(n.title)}</span><span class="note-desc">${esc(n.desc)}</span>${noteActionHtml(n)}</span></button>`
        })
        .join('')
    : '<div class="pop-note">You are all caught up. New alerts would appear here.</div>'
  return `<div class="popover" role="dialog" aria-label="Notifications">
    <div class="pop-head"><span>Notifications</span>${unread ? `<button type="button" class="btn btn-xs" data-act="mark-all-read">Mark all read</button>` : ''}</div>
    <div class="pop-list">${items}</div>
    <div class="pop-sep"></div>
    <div class="pop-note">Acted = Hub already used this signal (routing/health/quota). Waiting = your decision needed. Logged = recorded only.</div>
  </div>`
}

function avatarPopoverHtml() {
  const p = state.profile
  const face = p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : esc(initialsOf(p.name))
  return `<div class="popover narrow" role="menu" aria-label="Account menu">
    <div class="pop-head">Owner</div>
    <div class="pop-item" data-s="cursor:default"><span class="ws-av">${face}</span><span data-s="min-width:0"><span class="ws-name">${esc(p.name)}</span><span class="ws-sub">${esc(p.role)}</span></span></div>
    <div class="pop-sep"></div>
    <button type="button" class="pop-item" data-act="open-profile">${icon('users', 15)} Profile</button>
    <button type="button" class="pop-item" data-act="go" data-page="settings">${icon('gear', 15)} Settings</button>
    <button type="button" class="pop-item" data-act="open-guide">${icon('book', 15)} User guide</button>
    <button type="button" class="pop-item" data-act="open-tour">${icon('checkCircle', 15)} Getting started</button>
    <button type="button" class="pop-item" data-act="open-about">${icon('info', 15)} About NIKA Hub</button>
    <div class="pop-sep"></div>
    <button type="button" class="pop-item" data-act="biometric-toggle">${icon('lock', 15)} Windows Hello unlock</button>
    <button type="button" class="pop-item" data-act="sign-out">${icon('lock', 15)} Sign out</button>
    <div class="pop-note">Local session on this machine · no cloud account</div>
  </div>`
}

function sidebarHtml() {
  const attentionCount = state.providers.filter((p) => p.status !== 'connected').length
  const connected = state.providers.filter((p) => p.status === 'connected').length
  const limited = state.providers.filter((p) => p.status === 'rate_limited').length
  /* "Online" only when a provider is actually connected and answering. */
  const online = limited === 0 && connected > 0
  /* The footer card states the same counts the Providers page draws, so the
     four buckets always add up to the configured total. */
  const pending = state.providers.filter((p) => p.status === 'connection_pending' || p.status === 'not_verified' || p.status === 'configured').length
  const offline = Math.max(0, state.providers.length - connected - limited - pending)
  const gwStats = [
    `${state.providers.length} configured`,
    `${connected} connected`,
    `${limited} rate limited`,
    `${pending} not verified`,
    `${offline} not connected`,
    `${state.models.length} models`,
  ].join(' · ')
  const attentionParts = []
  if (limited) attentionParts.push(`${limited} rate limited`)
  if (pending) attentionParts.push(`${pending} not verified`)
  if (offline) attentionParts.push(`${offline} not connected`)
  const attentionLabel = attentionCount ? `${attentionCount} configured provider${attentionCount === 1 ? '' : 's'} need${attentionCount === 1 ? 's' : ''} attention${attentionParts.length ? ` (${attentionParts.join(', ')})` : ''}` : ''
  const connectedLabel = connected ? `${connected} configured provider${connected === 1 ? '' : 's'} connected` : ''
  /* Attention badge: amber/yellow while every provider is at least reachable
     (rate limited / not verified), red once any provider is not connected. */
  const attentionTone = offline > 0 ? 'danger' : 'warn'
  const providerBadges = `<span class="nav-badges">${connected ? `<span class="nav-badge ok" title="${esc(connectedLabel)}" aria-label="${esc(connectedLabel)}">${connected}</span>` : ''}${attentionCount ? `<span class="nav-badge ${attentionTone}" title="${esc(attentionLabel)}" aria-label="${esc(attentionLabel)}">${attentionCount}</span>` : ''}</span>`
  const providerTip = [connectedLabel, attentionLabel].filter(Boolean).join('; ')
  const nav = NAV_GROUPS.map((g) => {
    const open = Boolean(state.groups[g.id])
    const items = g.items
      .map(
        (it) => { const tip = it.badge === 'providers' && providerTip ? `${it.label} — ${providerTip}` : it.label; return `<button type="button" class="nav-link tip tip-right${state.page === it.page ? ' active' : ''}" data-tip="${esc(tip)}" title="${esc(tip)}" aria-label="${esc(tip)}" data-act="go" data-page="${it.page}"${state.page === it.page ? ' aria-current="page"' : ''}>${icon(it.icon, 17)}<span>${esc(it.label)}</span>${it.badge === 'providers' && (connected > 0 || attentionCount > 0) ? providerBadges : ''}</button>` },
      )
      .join('')
    return `<div class="nav-group${open ? ' open' : ''}">
      <button type="button" class="nav-group-btn" aria-expanded="${open}" data-act="toggle-group" data-id="${g.id}"><span>${esc(g.label)}</span>${icon('chevronRight', 12, 'chev')}</button>
      <div class="nav-group-items"><div class="nav-group-inner">${items}</div></div></div>`
  }).join('')
  return `<aside class="sidebar${state.mobileNav ? ' open' : ''}" aria-label="Workspace navigation">
    <div class="side-head">
      <a class="brand" href="#/overview" aria-label="NIKA Hub — go to overview" data-act="go" data-page="overview">${brandLockup()}</a>
      <button type="button" class="collapse-btn" aria-label="${state.collapsed ? 'Expand sidebar' : 'Collapse sidebar'}" title="${state.collapsed ? 'Expand sidebar' : 'Collapse sidebar'}" data-act="toggle-collapse">${icon('panelLeft', 16)}</button>
    </div>
    <div class="pop-anchor">
      <button type="button" class="ws-btn" aria-haspopup="menu" aria-expanded="${ui.popover === 'ws'}" data-act="toggle-pop" data-pop="ws"><span class="ws-av">P</span><span data-s="min-width:0;flex:1"><span class="ws-name">Personal workspace</span><span class="ws-sub">Local gateway</span></span><span class="ws-chev">${icon('chevronDown', 14)}</span></button>
      ${ui.popover === 'ws' ? wsPopoverHtml() : ''}
    </div>
    <nav class="side-nav" aria-label="Primary">
      <button type="button" class="nav-link tip tip-right${state.page === 'overview' ? ' active' : ''}" data-tip="Overview" data-act="go" data-page="overview">${icon('grid', 17)}<span>Overview</span></button>
      ${nav}
    </nav>
    <div class="side-foot">
      <div class="gw-card" aria-label="Gateway status">
        <div class="gw-top">${dot(connected === 0 ? '' : online ? 'ok' : 'warn')}<span class="gw-title">${connected === 0 ? 'No provider connected' : online ? 'Gateway online' : 'Limited — Auto working'}</span>${window.__HUB_VERSION__ ? `<span class="gw-ver">v${esc(window.__HUB_VERSION__)}</span>` : ''}</div>
        <div class="gw-detail">${esc(gwStats)}</div>
        <div class="gw-url"><span>http://127.0.0.1:${esc(state.settings.port || '8317')}</span><button type="button" aria-label="Copy gateway address" title="Copy gateway address" data-act="copy-gateway">${icon('copy', 13)}</button></div>
      </div>
      <button type="button" class="side-gear tip tip-right${state.page === 'settings' ? ' active' : ''}" data-tip="Settings" aria-label="Settings" data-act="go" data-page="settings">${icon('gear', 22)}</button>
    </div>
    <div class="sb-resizer" role="separator" aria-orientation="vertical" aria-label="Resize sidebar" tabindex="0" title="Drag to resize · double-click to reset"></div>
  </aside>
  <div class="scrim${state.mobileNav ? ' on' : ''}" data-act="close-mobile" aria-hidden="true"></div>`
}

const THEME_OPTIONS = [
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
  { value: 'system', label: 'System', icon: 'monitor' },
]
function themeLabel() {
  return (THEME_OPTIONS.find((o) => o.value === state.theme) || THEME_OPTIONS[0]).label
}
function themeIcon() {
  return (THEME_OPTIONS.find((o) => o.value === state.theme) || THEME_OPTIONS[0]).icon
}
function themePopoverHtml() {
  return `<div class="popover narrow" role="menu" aria-label="Theme"><div class="pop-head">Theme</div>${THEME_OPTIONS.map((o) => `<button type="button" role="menuitemradio" aria-checked="${state.theme === o.value}" class="pop-item" data-act="set-theme" data-value="${o.value}">${icon(o.icon, 15)}${esc(o.label)}${state.theme === o.value ? `<span class="pop-check">${icon('check', 14)}</span>` : ''}</button>`).join('')}</div>`
}

function topbarHtml() {
  const meta = PAGE_META[state.page] || PAGE_META.overview
  const unread = state.notifications.filter((n) => !n.read).length
  const dark = activeTheme() === 'dark'
  return `<header class="topbar">
    <button type="button" class="icon-btn only-mobile" aria-label="Open navigation" data-act="open-mobile">${icon('menu', 19)}</button>
    <div class="crumbs"><span class="crumb-ws">Personal workspace</span><span class="sep" aria-hidden="true">/</span><span class="crumb-cur">${esc(meta.title)}</span></div>
    <span class="proto-chip" title="Served by this Hub — every record comes from its own database."><i aria-hidden="true"></i> This Hub</span>
    <div class="top-actions">
      <button type="button" class="cmd-trigger" aria-label="Search or jump to a page, provider, model or action" data-act="open-palette">${icon('search', 15)}<span>Search or jump to…</span><span class="kbd">${esc(ui.kbd)}</span></button>
      <div class="pop-anchor">
        <button type="button" class="icon-btn" aria-label="Theme: ${esc(themeLabel())}" title="Theme" aria-haspopup="menu" aria-expanded="${ui.popover === 'theme'}" data-act="toggle-pop" data-pop="theme">${icon(themeIcon(), 17)}</button>
        ${ui.popover === 'theme' ? themePopoverHtml() : ''}
      </div>
      <div class="pop-anchor">
        <button type="button" class="icon-btn${unread ? ' has-dot' : ''}" aria-label="Notifications${unread ? ', ' + unread + ' unread' : ''}" aria-haspopup="menu" aria-expanded="${ui.popover === 'bell'}" data-act="toggle-pop" data-pop="bell">${icon('bell', 17)}</button>
        ${ui.popover === 'bell' ? notificationsHtml() : ''}
      </div>
      <div class="pop-anchor">
        <button type="button" class="avatar-btn" aria-label="Account menu" aria-haspopup="menu" aria-expanded="${ui.popover === 'avatar'}" data-act="toggle-pop" data-pop="avatar">${state.profile.avatar ? `<img src="${esc(state.profile.avatar)}" alt="">` : esc(initialsOf(state.profile.name))}</button>
        ${ui.popover === 'avatar' ? avatarPopoverHtml() : ''}
      </div>
    </div>
  </header>`
}

let paintQueued=false,paintOpts=null
function paint(opts) {
  /* rc.97: coalesce paint bursts into one render per frame. */
  paintOpts={...(paintOpts||{}),...(opts||{})}
  if (paintQueued) return
  paintQueued=true
  requestAnimationFrame(()=>{paintQueued=false;const o=paintOpts;paintOpts=null;paintNow(o)})
}
function paintNow(opts) {
  const o = opts || {}
  const prevScroll = window.scrollY
  const prevDrawer = document.querySelector('.drawer-body')
  const drawerScroll = prevDrawer ? prevDrawer.scrollTop : 0
  const prevPop = document.querySelector('.pop-list')
  const popScroll = prevPop ? prevPop.scrollTop : 0
  const prevModalBody = document.querySelector('.modal-body')
  const modalBodyScroll = prevModalBody ? prevModalBody.scrollTop : 0
  const prevChoose = document.querySelector('.choose-list')
  const chooseScroll = prevChoose ? prevChoose.scrollTop : 0

  applyTheme()
  persist()
  const app = document.getElementById('app')
  app.innerHTML = `<div class="app-shell${state.collapsed ? ' collapsed' : ''}">${sidebarHtml()}<div class="main">${topbarHtml()}<main class="content" id="content">${viewForPage()}</main></div></div>`
  renderOverlay()
  scrollLock()
  document.title = 'NIKA Hub — ' + (PAGE_META[state.page] || PAGE_META.overview).title
  if (window.HubI18n) HubI18n.apply(state.settings && state.settings.language)

  const db = document.querySelector('.drawer-body')
  if (db && drawerScroll) db.scrollTop = drawerScroll
  const pl = document.querySelector('.pop-list')
  if (pl && popScroll) pl.scrollTop = popScroll
  const mb = document.querySelector('.modal-body')
  if (mb && modalBodyScroll) mb.scrollTop = modalBodyScroll
  const cl = document.querySelector('.choose-list')
  if (cl && chooseScroll) cl.scrollTop = chooseScroll
  window.scrollTo(0, o.top ? 0 : prevScroll)

  afterPaint(o)
}

function afterPaint(o) {
  if (o && o.focus) focusSelector(o.focus, true)
  else if (ui.paletteOpen) focusSelector('#palInput', true)
  const discHot = document.getElementById('discHighlightRow')
  if (discHot && discHot.scrollIntoView) discHot.scrollIntoView({ block: 'center' })
  if (state.page === 'overview') bindGatewayMap()
  if (state.page === 'usage') bindUsageChart()
  syncTrafficTimer()
  if (state.page === 'settings') syncSettingsBar()
  /* One page control for every record collection on the page just painted. */
  if (window.NikaPager) NikaPager.mount(document.getElementById('app'))
  /* Declarations the views carry as data-s are applied here, inside the paint,
     so no view is ever shown unstyled (style-src allows no inline styles). */
  if (window.NikaStyle) NikaStyle.applyTree(document.getElementById('app'))
}
