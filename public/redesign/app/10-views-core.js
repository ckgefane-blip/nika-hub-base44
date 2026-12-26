/* ------------------------------------------------------------ core views -- */

/* A price or context window the Hub has not recorded is printed as a dash,
   never as a zero: only a stored zero is a free model or a real size. */
function priceText(n) {
  return n == null ? '—' : fmtPrice(n)
}
function contextText(n) {
  return n == null ? '—' : fmtContext(n)
}

function reqRowHtml(item) {
  const ok = item.status != null && item.status < 400
  const route =
    item.requested !== item.model
      ? `<span class="alias">${esc(item.requested)}</span>${icon('arrowRight', 12, 'arrow')}<span class="actual">${esc(item.model)}</span>`
      : `<span class="actual">${esc(item.model)}</span>`
  return `<button type="button" class="req-row" data-act="open-request" data-id="${esc(item.id)}">
    <span class="req-time">${esc(item.t)}</span>
    <span class="req-route">${route}</span>
    <span class="req-status ${ok ? 'ok' : 'err'}">${dot(ok ? 'ok' : 'err')} ${ok ? (item.failover ? item.status + ' · failover' : item.status) : item.status == null ? '—' : item.status}</span>
    <span class="req-lat">${item.latency == null ? '—' : item.latency + ' ms'}</span>
    <span class="req-arrow">${icon('chevronRight', 14)}</span>
  </button>`
}

/* Brain card (rc.84): accurate state only. Mode is advisory, the score
   is reliability (answer quality is not measured), OFF means no
   learning, no supervision and no adaptive score in routing. */
function brainCardHtml() {
  const b = state.brain
  if (!b) return ''
  const on = Boolean(b.enabled)
  const learn = b.learning || {}
  const stateText = !b.available
    ? 'Unavailable'
    : on
      ? b.paused
        ? 'On — paused (no learning, no adaptive score)'
        : 'On — learning reliability, advising'
      : 'Off — no learning, no supervision, no adaptive score'
  const voice = (b.voice || [])[0]
  return `<section class="panel" aria-label="NIKA Brain" data-s="margin-bottom:16px">
    ${panelHead('NIKA Brain', 'Advisory supervision + reliability learning. Deterministic routing decides every request; the mode label changes nothing by itself.', pill(on && !b.paused ? 'ok' : b.paused && on ? 'warn' : 'err', on ? (b.paused ? 'Paused' : 'On') : 'Off'))}
    <div class="panel-pad">
      <div class="setting-row"><div><div class="setting-row-label">${esc(stateText)}</div>
      <div class="setting-row-desc">Mode: ${esc(b.mode || 'UNKNOWN')}${b.modeDescription ? ' — ' + esc(b.modeDescription) : ''}</div>
      <div class="setting-row-desc">Score: ${esc(b.scoreLabel || 'reliability score (answer quality not measured)')} · Outcomes recorded: ${fmtNumber(learn.totalOutcomes || 0)} (${fmtNumber(learn.successes || 0)} success, ${fmtNumber(learn.failures || 0)} failure) across ${fmtNumber(learn.routes || 0)} routes · Quality samples: ${fmtNumber(learn.qualitySamples || 0)}</div>
      <div class="setting-row-desc">Most Brain actions are logged/recommended only, never executed. Judge and prediction are retired/not wired.</div>
      ${voice ? `<div class="setting-row-desc">Latest: ${esc(voice.what)} — ${esc(voice.did)}</div>` : ''}
      </div>${switchBtn(on, 'brain-toggle', 'data-enabled="' + (on ? '1' : '0') + '"', 'Enable NIKA Brain')}</div>
    </div>
  </section>`
}

function viewOverview() {
  const stat = D.stats || {}
  const factor = D.rangeFactors[state.range]
  const totalRequests = stat.requests != null ? stat.requests : state.models.reduce((s, m) => s + m.requests, 0)
  const totalCost = state.models.reduce((s, m) => s + m.cost, 0) * factor
  const connected = state.providers.filter((p) => p.status === 'connected')
  const limited = state.providers.filter((p) => p.status === 'rate_limited')
  const pending = state.providers.filter((p) => p.status === 'connection_pending')
  const unapproved = state.discovery.filter((d) => !d.approved)
  const healthWarn = limited.length > 0
  /* The map draws the providers this Hub actually has, in its own order. */
  const mapProviders = state.providers.slice(0, 5)
  const recent = state.activity.slice(0, 6)
  const topModels = state.models.filter((m) => m.requests > 0).slice().sort((a, b) => b.requests - a.requests).slice(0, 4)
  const maxReq = topModels[0] ? topModels[0].requests : 1
  const attentionCount = [limited.length > 0, pending.length > 0, unapproved.length > 0].filter(Boolean).length
  const healthRows = state.providers.slice().sort((a, b) => {
    const rank = (s) => (s === 'rate_limited' ? 0 : s === 'connection_pending' ? 1 : 2)
    return rank(a.status) - rank(b.status)
  })
  const attention = []
  if (limited.length)
    attention.push(`<button type="button" class="attention-item" data-act="open-provider" data-id="${limited[0].id}">
      <span class="attention-ico warn">${icon('alert', 14)}</span>
      <span data-s="min-width:0"><span class="attention-title">${esc(limited.map((p) => providerName(p.id)).join(' and '))} ${limited.length > 1 ? 'are' : 'is'} rate limiting</span>
      <span class="attention-desc">The provider is refusing some requests. Auto fails over to a healthy route.</span></span>
      <span class="attention-arrow">${icon('chevronRight', 15)}</span></button>`)
  pending.forEach((p) => {
    attention.push(`<button type="button" class="attention-item" data-act="open-provider" data-id="${p.id}">
      <span class="attention-ico info">${icon('clock', 14)}</span>
      <span data-s="min-width:0"><span class="attention-title">${esc(providerName(p.id))} is waiting for verification</span>
      <span class="attention-desc">The key is saved. It stays pending until the first request succeeds.</span></span>
      <span class="attention-arrow">${icon('chevronRight', 15)}</span></button>`)
  })
  if (unapproved.length)
    attention.push(`<button type="button" class="attention-item" data-act="open-discovery">
      <span class="attention-ico info">${icon('sparkles', 14)}</span>
      <span data-s="min-width:0"><span class="attention-title">${unapproved.length} discovered models await approval</span>
      <span class="attention-desc">Nothing is added until you review them.</span></span>
      <span class="attention-arrow">${icon('chevronRight', 15)}</span></button>`)

  /* Left column: the clients this Hub knows, with the traffic it recorded. */
  const mapClients = clientList()
    .slice(0, 4)
    .map(
      (c, i) => `<button type="button" class="map-node${i === 0 ? ' is-active' : ''}" data-map-side="left" data-map-id="${esc(c.id)}" data-act="go" data-page="clients">${nameLogoSlug(c.name) ? `<span class="map-node-mark has-logo">${brandLogo(nameLogoSlug(c.name), 14)}</span>` : icon('monitor', 13)}<span class="map-node-body"><span class="map-node-name">${esc(c.name)}</span><span class="map-node-sub">${c.requests ? fmtNumber(c.requests) + ' req today' : 'No traffic yet'}</span></span></button>`,
    )
    .join('')
  const mapProvHtml = mapProviders
    .map((p) => {
      const m = statusMeta(p.status)
      const count = state.models.filter((x) => x.provider === p.id).length
      return `<button type="button" class="map-node" data-map-side="right" data-map-id="${p.id}" data-act="open-provider" data-id="${p.id}">
        ${dot(m.tone)}<span class="map-node-mark${providerLogoSlug(p.id) ? ' has-logo' : ''}">${brandLogo(providerLogoSlug(p.id), 14) || esc(catalogOf(p.id).short)}</span>
        <span class="map-node-body"><span class="map-node-name">${esc(catalogOf(p.id).name)}</span><span class="map-node-sub">${count} model${count === 1 ? '' : 's'} · ${esc(m.short.toLowerCase())}</span></span></button>`
    })
    .join('')

  return `<div class="page">
    <div class="page-head">
      <div><div class="page-eyebrow">${esc(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))}</div><h1 class="page-title">Welcome back, ${esc((state.profile && state.profile.name) || 'there')}.</h1>
      <p class="page-sub">${state.providers.length === 0 ? 'No provider is connected yet. Add one and the Hub will start routing through it.' : limited.length ? esc(limited.map((p) => providerName(p.id)).join(' and ')) + (limited.length > 1 ? ' are' : ' is') + ' rate limiting; Auto is routing around them.' : connected.length === 0 ? 'No provider is answering right now. Connect one to start routing.' : 'Your gateway is moving traffic normally.'}</p></div>
      <div class="head-actions"><button type="button" class="btn" data-act="go" data-page="routing">${icon('branch', 15)} Route tester</button>
      <button type="button" class="btn btn-primary" data-act="open-connect">${icon('plus', 15)} Add provider</button></div>
    </div>
    <div class="status-strip${healthWarn || connected.length === 0 ? ' warn' : ''}" role="status">${dot(state.providers.length === 0 ? '' : healthWarn || connected.length === 0 ? 'warn' : 'ok', true)}
      ${state.providers.length === 0
        ? `<strong>No provider connected.</strong><span>Add a provider and the Hub will start routing through it.</span><span class="strip-meta">Gateway ${window.__HUB_VERSION__ || ''}</span><button type="button" class="btn" data-act="open-connect">Add provider</button>`
        : healthWarn
          ? `<strong>Limited — Auto is working.</strong><span>${esc(limited.map((p) => providerName(p.id)).join(' and '))} rate limited; Auto is failing over.</span><span class="strip-meta">${connected.length} of ${state.providers.length} providers healthy</span><button type="button" class="btn" data-act="go" data-page="reliability">View incidents</button>`
          : connected.length === 0
            ? `<strong>No provider is answering.</strong><span>None of the ${state.providers.length} configured providers is connected.</span><span class="strip-meta">${connected.length} of ${state.providers.length} providers healthy</span><button type="button" class="btn" data-act="go" data-page="providers">View providers</button>`
            : `<strong>All systems nominal.</strong><span>${connected.length} of ${state.providers.length} providers connected and answering.</span><span class="strip-meta">Gateway ${window.__HUB_VERSION__ || ''}</span><button type="button" class="btn" data-act="go" data-page="models">View models</button>`}
    </div>
    <div class="panel kpi-strip">
      <button type="button" class="kpi" data-act="go" data-page="activity"><span class="kpi-label">Requests today</span><div class="kpi-value">${fmtNumber(totalRequests)}</div><div class="kpi-meta">${stat.requests ? fmtNumber(stat.ok || 0) + ' answered · ' + fmtNumber(stat.failed || 0) + ' failed' : 'nothing measured yet'}</div><span class="kpi-arrow">${icon('arrowUpRight', 14)}</span></button>
      <button type="button" class="kpi" data-act="go" data-page="reliability"><span class="kpi-label">Answered</span><div class="kpi-value">${stat.successRate == null ? '—' : (Math.round(stat.successRate * 10) / 10).toFixed(1) + '%'}</div><div class="kpi-meta">${stat.requests ? fmtNumber(stat.ok) + ' of ' + fmtNumber(stat.requests) + ' answered' : 'nothing measured yet'}</div><span class="kpi-arrow">${icon('arrowUpRight', 14)}</span></button>
      <button type="button" class="kpi" data-act="go" data-page="usage"><span class="kpi-label">Spend today</span><div class="kpi-value">${fmtUsd(totalCost)}</div><div class="kpi-meta">${stat.budget ? (stat.budget > 0 ? Math.round((totalCost / stat.budget) * 100) + '% of the ' + fmtUsd(stat.budget) + ' monthly budget' : 'paid routes locked at a $0 ceiling') : 'no monthly budget set'}</div><span class="kpi-arrow">${icon('arrowUpRight', 14)}</span></button>
      <button type="button" class="kpi" data-act="go" data-page="traffic"><span class="kpi-label">Median latency</span><div class="kpi-value">${stat.p50 == null ? '—' : fmtNumber(stat.p50) + '<small>ms</small>'}</div><div class="kpi-meta">${stat.p50 == null ? 'nothing measured yet' : 'measured by the Hub today'}</div><span class="kpi-arrow">${icon('arrowUpRight', 14)}</span></button>
    </div>
    <div class="two-col overview-cols" data-s="margin-bottom:16px">
      <section class="panel" aria-label="Gateway map">
        ${panelHead('Gateway map', 'Clients, the gateway and the providers it routes to', `<div class="legend"><span>${dot('ok')} Connected</span><span>${dot('warn')} Limited</span></div>`, 'click a provider')}
        <div class="gw-map" id="gwMap">
          <svg class="gw-lines" id="gwLines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>
          <div class="map-col map-clients"><div class="map-col-label">Clients</div>${mapClients}</div>
          <div class="map-center"><div class="map-hub" data-map-hub>
            <div class="map-hub-top"><span class="brand-mark">${brandMark(20)}</span><span class="map-hub-name">NIKA Hub</span></div>
            <div class="map-hub-sub" data-auto-display>${esc(D.autoDisplay || 'NIKA Hub Auto')}</div>
            <div class="map-hub-sub">${connected.length ? `Auto routing across ${connected.length} healthy provider${connected.length === 1 ? '' : 's'}` : 'No healthy provider yet'}</div>
            <div class="map-hub-metric">${dot('ok', true)}<span><b>${fmtNumber(totalRequests)}</b> routed</span></div>
          </div></div>
          <div class="map-col map-providers"><div class="map-col-label">Providers</div>${mapProvHtml}</div>
        </div>
        <div class="map-foot"><span>${state.providers.length ? `Showing ${mapProviders.length} of ${state.providers.length} providers · hover to trace a route` : 'No provider is connected yet.'}</span>
          <button type="button" class="link-btn link-accent" data-act="go" data-page="routing">Open routing ${icon('arrowRight', 13)}</button></div>
      </section>
      <div class="stack">
        <section class="panel" aria-label="Needs attention">
          ${panelHead('Needs attention', attentionCount + ' item' + (attentionCount === 1 ? '' : 's'))}
          <div class="attention-list">${attention.join('') || `<div class="panel-pad"><div class="notice-line">${icon('checkCircle', 14)} Nothing needs your attention.</div></div>`}</div>
        </section>
        <section class="panel" aria-label="Top models today">
          ${panelHead('Top models today', 'By requests routed', `<button type="button" class="link-btn" data-act="go" data-page="usage">Usage ${icon('arrowUpRight', 12)}</button>`)}
          <div>${topModels
            .map((m) => `<button type="button" data-act="open-model" data-name="${esc(m.name)}" data-s="display:block;width:100%;text-align:left;padding:9px 16px;border-top:1px solid var(--line)">
              <div class="row-between"><span class="cell-main mono">${esc(m.name)}</span><span class="cell-mono">${fmtNumber(m.requests)}</span></div>
              <div data-s="margin-top:6px"><div class="meter"><i data-s="width:${(m.requests / maxReq) * 100}%"></i></div></div></button>`)
            .join('')}</div>
        </section>
      </div>
    </div>
    <div class="two-col">
      <section class="panel" aria-label="Recent requests">
        ${panelHead('Recent requests', 'Newest first · click a row for the full trace', `<button type="button" class="link-btn" data-act="go" data-page="activity">All activity ${icon('arrowUpRight', 12)}</button>`)}
        <div class="req-list">${recent.map(reqRowHtml).join('')}</div>
      </section>
      <section class="panel" aria-label="Provider health">
        ${panelHead('Provider health', 'Latest measured status', `<button type="button" class="link-btn" data-act="go" data-page="providers">All providers ${icon('arrowUpRight', 12)}</button>`)}
        <div class="health-list">${healthRows
          .slice(0, 6)
          .map((p) => {
            const m = statusMeta(p.status)
            return `<button type="button" class="health-row" data-act="open-provider" data-id="${p.id}">${pm(p.id, 'sm')}<span class="health-name">${esc(providerName(p.id))}</span><span class="pill ${m.tone}" data-s="margin-left:auto;padding:2px 8px">${esc(m.short)}</span><span class="health-meta" data-s="margin-left:4px;min-width:48px;text-align:right">${p.latency != null ? p.latency + ' ms' : '—'}</span></button>`
          })
          .join('')}</div>
        <div class="panel-foot"><span class="notice-line">${icon('info', 13)} Status and latency measured by this Hub.</span>
          <button type="button" class="link-btn" data-act="go" data-page="reliability">Reliability ${icon('arrowRight', 12)}</button></div>
      </section>
    </div>
    <section class="panel" aria-label="Last routing attempts">
      ${panelHead('Last routing attempts', 'Every provider/model Auto tried, newest first — 429s fail over, never straight to Claude')}
      <div>${(D.lastAttempts||[]).map(a=>`<div class="row-between" data-s="padding:7px 16px;border-top:1px solid var(--line)">
        <span class="cell-main mono">${esc(a.provider||'—')} · ${esc(a.model||'—')}</span>
        <span class="pill ${a.status==='ok'?'green':'red'}" data-s="padding:2px 8px">${esc(a.status||'—')}</span>
        <span class="cell-mono">${esc(a.at||'')}</span></div>
        ${a.error?`<div data-s="padding:0 16px 7px;color:var(--muted);font-size:12px">${esc(a.error)}</div>`:''}`).join('')||'<div class="panel-pad">No attempts yet.</div>'}</div>
    </section>
    ${brainCardHtml()}
  </div>`
}

/* measure the map and draw curves that actually touch the nodes */
function layoutGatewayMap() {
  const el = document.getElementById('gwMap')
  const svg = document.getElementById('gwLines')
  if (!el || !svg) return
  const hub = el.querySelector('[data-map-hub]')
  if (!hub) return
  const wr = el.getBoundingClientRect()
  const hr = hub.getBoundingClientRect()
  const hubL = hr.left - wr.left
  const hubR = hr.right - wr.left
  const hubY = hr.top - wr.top + hr.height / 2
  const curve = (x1, y1, x2, y2) => {
    const mid = (x1 + x2) / 2
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${mid.toFixed(1)} ${y1.toFixed(1)}, ${mid.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
  }
  svg.setAttribute('viewBox', `0 0 ${Math.round(wr.width)} ${Math.round(wr.height)}`)
  let html = ''
  el.querySelectorAll('[data-map-side="left"]').forEach((n) => {
    const r = n.getBoundingClientRect()
    const d = curve(r.right - wr.left, r.top - wr.top + r.height / 2, hubL, hubY)
    html += `<path class="base" d="${d}"/><path class="flow" d="${d}"/>`
  })
  el.querySelectorAll('[data-map-side="right"]').forEach((n) => {
    const r = n.getBoundingClientRect()
    const id = n.dataset.mapId
    const warn = n.querySelector('.dot.warn') ? ' warn' : ''
    const d = curve(hubR, hubY, r.left - wr.left, r.top - wr.top + r.height / 2)
    html += `<path class="base" data-line-id="${id}" d="${d}"/><path class="flow${warn}" data-line-id="${id}" d="${d}"/>`
  })
  svg.innerHTML = html
}

function bindGatewayMap() {
  // hover dimming is wired once per paint
  const map = document.getElementById('gwMap')
  if (!map) return
  requestAnimationFrame(layoutGatewayMap)
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => requestAnimationFrame(layoutGatewayMap)).catch(() => {})
  map.querySelectorAll('[data-map-side="right"]').forEach((n) => {
    const id = n.dataset.mapId
    const enter = () => {
      map.querySelectorAll('[data-map-side="right"]').forEach((x) => x.classList.toggle('is-dim', x.dataset.mapId !== id))
      n.classList.add('is-active')
      map.querySelectorAll('[data-line-id]').forEach((p) => p.classList.toggle('dim', p.dataset.lineId !== id))
    }
    const leave = () => {
      map.querySelectorAll('[data-map-side="right"]').forEach((x) => x.classList.remove('is-dim', 'is-active'))
      map.querySelectorAll('[data-line-id]').forEach((p) => p.classList.remove('dim'))
    }
    n.addEventListener('mouseenter', enter)
    n.addEventListener('mouseleave', leave)
    n.addEventListener('focus', enter)
    n.addEventListener('blur', leave)
  })
}

/* -------------------------------------------------------------- providers -- */

function providerRows() {
  const q = ui.providersQuery.trim().toLowerCase()
  return state.providers.filter((p) => {
    const match = !q || providerName(p.id).toLowerCase().includes(q) || catalogOf(p.id).subtitle.toLowerCase().includes(q)
    const inFilter = ui.providersFilter === 'all' || (ui.providersFilter === 'connected' ? p.status === 'connected' : p.status !== 'connected')
    return match && inFilter
  })
}

/* One explicit control per provider row. Connected/limited offers Disconnect;
   everything else offers Connect (Retry after a failure), and an in-flight
   attempt cannot be started twice. */
function providerToggle(p) {
  const st = p.status || p.state || 'not_configured'
  const name = providerName(p.id)
  if (st === 'connected' || st === 'rate_limited')
    return `<button type="button" class="btn btn-sm btn-off prov-toggle" data-act="provider-toggle" data-id="${p.id}" aria-label="Disconnect ${esc(name)}">Disconnect</button>`
  if (st === 'connecting')
    return `<button type="button" class="btn btn-sm prov-toggle" data-act="provider-toggle" data-id="${p.id}" disabled aria-label="Connecting ${esc(name)}">Connecting…</button>`
  const label = st === 'failed' ? 'Retry' : 'Connect'
  return `<button type="button" class="btn btn-sm btn-on prov-toggle" data-act="provider-toggle" data-id="${p.id}" aria-label="${label} ${esc(name)}">${label}</button>`
}

/* One-screen re-confirmation of the owner's 2026-12-23 data-terms approval.
   Shown only when at least one of those six providers exists in this Hub and
   is still unapproved (payload: termsReconfirmation). One click approves
   exactly the listed providers; nothing is approved by showing this, and
   Groq — not in that approval — is never listed. */
function termsReconfirmHtml() {
  const r = state.termsReconfirmation
  if (!r || !r.show || !r.providers || !r.providers.length || ui.termsReconfirmDismissed) return ''
  const names = r.providers.map((x) => x.name || x.id).join(', ')
  return `<section class="panel" aria-label="Data terms re-confirmation" data-s="margin-bottom:16px">
    <div class="panel-pad">
      <div class="drawer-section-title"><span>Re-confirm your data-terms approval</span></div>
      <div class="drawer-section-sub" data-s="margin-top:6px">You approved these providers for internal material on ${esc(r.provenance_date || '2026-12-23')}, but that approval is not recorded in this Hub database, so internal requests to them are being refused: <b>${esc(names)}</b>. Groq is not included — it was not in that approval. Nothing is approved until you click.</div>
      <div class="row wrap" data-s="gap:8px;margin-top:12px">
        <button type="button" class="btn btn-sm btn-primary" data-act="terms-reconfirm"${ui.termsReconfirmBusy ? ' disabled' : ''}>${icon('checkCircle', 13)} ${ui.termsReconfirmBusy ? 'Approving…' : 'Approve listed providers for internal material'}</button>
        <button type="button" class="btn btn-sm" data-act="terms-reconfirm-dismiss"${ui.termsReconfirmBusy ? ' disabled' : ''}>Not now</button>
      </div>
      <div class="help" data-s="margin-top:8px">You can also approve or withdraw each provider individually: select it, then Configuration → Data terms.</div>
    </div>
  </section>`
}

/* rc.96: approval must not be buried. Every configured provider that is
   not yet approved for internal material is listed here, on the Providers
   page itself, with its own Approve button. Nothing is approved until the
   owner clicks that provider's button; the same control also lives in
   select provider → Configuration → Data terms. */
function termsApprovePanelHtml() {
  const pending = (state.providers || []).filter((p) => p.hasCredentials && !p.termsApproved)
  if (!pending.length) return ''
  const rows = pending.map((p) => {
    const busy = ui.termsBusy === p.id
    return `<div class="row wrap" data-s="gap:8px;align-items:center;justify-content:space-between;margin-top:10px">
      <span data-s="min-width:0"><b>${esc(providerName(p.id))}</b> <span class="help">— public material only until you approve it</span></span>
      <button type="button" class="btn btn-sm btn-primary" data-act="terms-approve" data-id="${esc(p.id)}"${busy ? ' disabled' : ''}>${icon('checkCircle', 13)} ${busy ? 'Approving…' : 'Approve ' + esc(providerName(p.id)) + ' for internal material'}</button>
    </div>`
  }).join('')
  return `<section class="panel" aria-label="Approve providers for internal material" data-s="margin-bottom:16px">
    <div class="panel-pad">
      <div class="drawer-section-title"><span>Approve providers for internal material</span></div>
      <div class="drawer-section-sub" data-s="margin-top:6px">These configured providers are not approved for data terms, so internal requests to them are refused. Approve each one here with its own button — nothing is approved until you click. (Same control: select the provider → Configuration → Data terms → Approve for internal material.)</div>
      ${rows}
    </div>
  </section>`
}

function billingPanelHtml(){
 const rows=(state.providers||[]).filter(p=>p.hasCredentials).map(p=>`<div class="row wrap" data-s="gap:8px;align-items:center;justify-content:space-between;margin-top:10px">
  <span><b>${esc(providerName(p.id))}</b> <span class="help">Billing <span class="${p.billingOn?'onoff-on':'onoff-off'}">${p.billingOn?'ON':'OFF'}</span>${p.billingConfirmedNoBilling?' · no-billing confirmed':''}</span></span>
  <span class="row" data-s="gap:8px;align-items:center"><span class="${p.billingOn?'onoff-on':'onoff-off'}">${p.billingOn?'ON':'OFF'}</span><button type="button" role="switch" aria-checked="${p.billingOn?'true':'false'}" aria-label="Billing for ${esc(providerName(p.id))}" class="switch${p.billingOn?' on':''}" data-act="billing-toggle" data-id="${esc(p.id)}" data-on="${p.billingOn?'0':'1'}"><span></span></button><button type="button" class="btn btn-sm ${p.billingOn?'btn-off':'btn-on'}" data-act="billing-toggle" data-id="${esc(p.id)}" data-on="${p.billingOn?'0':'1'}">${p.billingOn?'Turn billing OFF':'Turn billing ON'}</button>
  <button type="button" class="btn btn-sm btn-neutral" data-act="billing-confirm" data-id="${esc(p.id)}">${p.billingConfirmedNoBilling?'Withdraw no-billing confirmation':'Confirm no billing on this account'}</button></span></div>`).join('')
 if(!rows)return ''
 return `<section class="panel" aria-label="Provider billing switches" data-s="margin-bottom:16px"><div class="panel-pad">
  <div class="drawer-section-title"><span>Billing switches — you decide, never auto</span></div>
  <div class="drawer-section-sub" data-s="margin-top:6px">Default OFF. OFF blocks Paid/Limited/Unknown traffic, and blocked models are hidden from Claude/client pickers (they stay in Hub Models). <b>To unblock a Paid model:</b> 1) Turn billing ON for its provider below, 2) raise the paid ceiling above $0 in Settings, 3) reopen the client picker. <b>To unblock an Unknown model</b> (e.g. NVIDIA): either Confirm no billing after checking the provider console, or Turn billing ON + raise ceiling + confirm when asked. Confirm no-billing resets on key change.</div>${rows}</div></section>`}

function viewProviders() {
  const connected = state.providers.filter((p) => p.status === 'connected').length
  const detected = state.detectedProviders || []
  const allCount = state.providers.length + detected.length
  const attention = state.providers.filter((p) => p.status !== 'connected').length + detected.length
  const visible = providerRows()
  const rows = visible
    .map((p) => {
      const cat = catalogOf(p.id)
      const models = state.models.filter((m) => m.provider === p.id)
      return `<div class="prov-row" data-act="open-provider" data-id="${p.id}" data-ctx-kind="provider" data-ctx-id="${p.id}">
        ${pm(p.id)}
        <div data-s="min-width:0">
          <button type="button" class="row-open-btn" data-act="open-provider" data-id="${p.id}">
            <span class="pm-name" data-s="display:block">${esc(cat.name)}</span>
            <span class="pm-sub" data-s="display:block">${esc(cat.subtitle)} · ${p.quotaUsed == null ? 'quota not measured' : p.quotaUsed + '% of quota'}</span>
          </button>
          <span class="prov-status-mobile">${statusPill(p.status, true)}</span>
        </div>
        <div class="prov-status">${statusPill(p.status)}</div>
        <div class="prov-lat">${p.latency != null ? p.latency + ' ms' : '—'}<small>${esc(p.checked)}</small></div>
        <div class="prov-models">${models.length ? models.length + ' model' + (models.length === 1 ? '' : 's') : 'None added'}<div class="pm-sub">${esc(p.quotaLabel)}</div></div>
        <div class="row-actions">
          ${providerToggle(p)}
          <button type="button" class="row-icon-btn tip" data-tip="Re-check with the Hub" aria-label="Re-check ${esc(cat.name)}" data-act="recheck-provider" data-id="${p.id}">${icon('refresh', 15, ui.providerTesting === p.id ? 'spin' : '')}</button>
          <button type="button" class="row-icon-btn" aria-label="More actions for ${esc(cat.name)}" data-act="provider-menu" data-id="${p.id}">${icon('dots', 16)}</button>
        </div>
      </div>`
    })
    .join('')
  /* Catalogue entries the Hub knows but has never connected. Detection lists
     them; it never connects them, so each row offers its own Connect. */
  const dq = ui.providersQuery.trim().toLowerCase()
  const detectedVisible = (ui.providersFilter === 'connected' ? [] : detected).filter(
    (d) => !dq || catalogOf(d.id).name.toLowerCase().includes(dq) || catalogOf(d.id).subtitle.toLowerCase().includes(dq),
  )
  const detectedRows = detectedVisible
    .map((d) => {
      const cat = catalogOf(d.id)
      return `<div class="prov-row" data-ctx-kind="provider" data-ctx-id="${d.id}">
        ${pm(d.id)}
        <div data-s="min-width:0">
          <span class="pm-name" data-s="display:block">${esc(cat.name)}</span>
          <span class="pm-sub" data-s="display:block">${esc(cat.subtitle)} · ${esc(statusMeta(d.status).label)}</span>
        </div>
        <div class="prov-status">${statusPill(d.status)}</div>
        <div class="prov-lat">—<small>Never checked</small></div>
        <div class="prov-models">${d.models ? d.models + ' model' + (d.models === 1 ? '' : 's') : 'Not connected'}<div class="pm-sub">Catalogue</div></div>
        <div class="row-actions">${providerToggle(d)}</div>
      </div>`
    })
    .join('')
  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Gateway</div><h1 class="page-title">Providers</h1>
      <p class="page-sub">Connect once. Every approved model stays within reach. Select a provider to inspect, test, or configure it.</p></div>
      <div class="head-actions"><button type="button" class="btn" data-act="go" data-page="models">${icon('layers', 15)} Models</button>
      <button type="button" class="btn btn-primary" data-act="open-connect">${icon('plus', 15)} Add provider</button></div></div>
    ${termsReconfirmHtml()}
    ${termsApprovePanelHtml()}
    ${billingPanelHtml()}
    <div class="filter-bar">
      <div class="input-icon">${icon('search', 15)}<input class="input" id="providerSearch" placeholder="Search providers…" aria-label="Search providers" value="${esc(ui.providersQuery)}"></div>
      <div class="filter-chips" role="group" aria-label="Filter providers">
        <button type="button" class="filter-chip${ui.providersFilter === 'all' ? ' on' : ''}" data-act="filter-providers" data-value="all">All <span class="n">${allCount}</span></button>
        <button type="button" class="filter-chip${ui.providersFilter === 'connected' ? ' on' : ''}" data-act="filter-providers" data-value="connected">Connected <span class="n">${connected}</span></button>
        <button type="button" class="filter-chip${ui.providersFilter === 'attention' ? ' on' : ''}" data-act="filter-providers" data-value="attention">Needs attention <span class="n">${attention}</span></button>
      </div>
      <span class="result-count filter-spacer">${visible.length + detectedVisible.length} of ${allCount}</span>
    </div>
    <section class="panel" aria-label="Provider list">
      <div class="prov-head" aria-hidden="true"><span></span><span>Provider</span><span>Status</span><span>Latency</span><span>Models</span><span></span></div>
      ${rows + detectedRows || (allCount === 0
        ? emptyHtml('plug', 'No provider connected yet', 'Add a provider and the Hub starts routing through it. Nothing is connected automatically.', `<button type="button" class="btn btn-sm btn-primary" data-act="open-connect">${icon('plus', 13)} Add provider</button>`)
        : emptyHtml('plug', 'No providers match', 'Try a different name or clear the filter.', `<button type="button" class="btn btn-sm" data-act="clear-provider-filters">Clear filters</button>`))}
      <div class="panel-foot"><span>Right-click a provider for quick actions. Keys stay in the vault and are never shown here.</span><span class="sim-note">${icon('info', 11)} Live data</span></div>
    </section>
  </div>`
}

/* ----------------------------------------------------------------- models -- */

const MODEL_SORT_KEYS = { name: 'Model', provider: 'Provider', context: 'Context', priceIn: 'Price / 1M in · out', latency: 'p50', requests: 'Requests today' }

function filteredModels() {
  const q = ui.modelsQuery.trim().toLowerCase()
  const list = state.models.filter((m) => {
    const pOk = ui.modelsProvider === 'all' || m.provider === ui.modelsProvider
    const qOk = !q || m.name.toLowerCase().includes(q) || providerName(m.provider).toLowerCase().includes(q)
    return pOk && qOk
  })
  const val = (m) => {
    switch (ui.modelsSort) {
      case 'provider':
        return providerName(m.provider).toLowerCase()
      case 'context':
        return m.context
      case 'priceIn':
        return m.priceIn * 1000 + m.priceOut
      case 'latency':
        return m.latency == null ? Number.MAX_SAFE_INTEGER : m.latency
      case 'requests':
        return m.requests
      default:
        return m.name.toLowerCase()
    }
  }
  return list.sort((a, b) => {
    const av = val(a)
    const bv = val(b)
    if (av < bv) return -1 * ui.modelsDir
    if (av > bv) return 1 * ui.modelsDir
    return 0
  })
}

function thSort(label, key) {
  const on = ui.modelsSort === key
  return `<th><button type="button" class="th-sort${on ? ' on' : ''}" data-act="sort-model" data-key="${key}">${esc(label)}${on ? icon(ui.modelsDir === 1 ? 'arrowUp' : 'arrowDown', 11) : ''}</button></th>`
}

function listsSelection() {
  if (Array.isArray(ui.listsSel)) return ui.listsSel
  const saved = (state.clientModelLists || {})[ui.listsClient]
  if (Array.isArray(saved)) return saved.slice()
  return state.models.filter((m) => ((m.effectiveCapacityClass || m.capacityClass) === 'free' || (m.effectiveCapacityClass || m.capacityClass) === 'local') && (!m.modality || m.modality === 'chat')).map((m) => m.id)
}
function modelsListsHtml() {
  if (!ui.modelsShowLists) return ''
  const sel = listsSelection()
  const q = String(ui.listsQuery || '').toLowerCase()
  const usable = state.models.filter((m) => !m.modality || m.modality === 'chat')
  const list = usable.filter((m) => !q || (m.name + ' ' + providerName(m.provider) + ' ' + (m.capacityClass || '')).toLowerCase().includes(q))
    .slice().sort((a, b) => a.name.localeCompare(b.name))
  const clientOpts = [['claude-desktop', 'Claude Desktop'], ['claude-code', 'Claude Code'], ['claude', 'Claude (both)']]
    .concat((state.clients || []).filter((c) => !String(c.id).startsWith('claude')).map((c) => [c.id, c.name]))
  const rows = list.map((m) => `<label class="ml-row${sel.includes(m.id) ? ' inc' : ''}" data-s="cursor:pointer">
      <span data-s="min-width:0"><span class="ml-name">${esc(m.name)}</span><span class="ml-meta">${esc(providerName(m.provider))} \u00b7 ${esc(m.effectiveCapacityClass || m.capacityClass || 'unknown')} \u00b7 ${contextText(m.context)} \u00b7 ${priceText(m.priceIn)} / 1M in</span></span>
      <input type="checkbox" data-act="list-check" data-id="${esc(m.id)}"${sel.includes(m.id) ? ' checked' : ''} aria-label="Show ${esc(m.name)} in client select list"></label>`).join('')
  return `<section class="panel" data-s="margin-bottom:16px" aria-label="Client model select list">
    ${panelHead('Choose Claude models \u2014 you determine the list', '1) Pick client. 2) Tick models. 3) Apply list, then reopen Claude picker. Tick exactly the models this client may pick. NIKA Hub Auto always stays on top. Only selected usable models appear in the client picker; blocked/non-chat never appear. Default (no saved list) = verified free shortlist first (max 10, max 4 per provider), then other free models. Rate-limited/cooled models stay listed with their state — they no longer vanish. Nothing changes until you Apply.', `<span class="row" data-s="gap:8px"><span class="chip">${sel.length} selected \u00b7 applies to all Claude clients</span><button type="button" class="btn btn-sm" data-act="models-lists">Close</button></span>`)}
    <div class="panel-pad">
      <div class="row wrap" data-s="gap:10px;margin-bottom:12px;align-items:center">
        <select class="select" id="listsClient" data-s="width:210px" aria-label="Client">${clientOpts.map(([id, name]) => `<option value="${esc(id)}"${ui.listsClient === id ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>
        <div class="input-icon" data-s="flex:1;min-width:200px">${icon('search', 15)}<input class="input" id="listsSearch" placeholder="Search models or providers\u2026" aria-label="Search select list" value="${esc(ui.listsQuery || '')}"></div>
        <button type="button" class="btn btn-sm" data-act="lists-select-all">Select all shown</button>
        <button type="button" class="btn btn-sm" data-act="lists-clear">Clear</button>
        <button type="button" class="btn btn-sm" data-act="lists-reset">Reset to default free</button>
        <button type="button" class="btn btn-sm" data-act="free-shortlist-refresh">Refresh free tiers</button>
        <button type="button" class="btn btn-sm" data-act="coding-tool-test">Test free models for coding</button>
        <button type="button" class="btn btn-sm" data-act="coding-tool-test-cancel">Cancel test</button>
      </div>
      <div id="codingToolTestProgress" data-s="display:none;margin-bottom:12px" role="status" aria-live="polite"></div>
      <div class="ml-grid">${rows || emptyHtml('layers', 'No models match', 'Clear the search to see every usable chat model.')}</div>
    </div>
    <div class="panel-foot"><span>Apply saves to the Hub immediately; reopen/refresh the Claude model picker. NIKA Hub Auto always stays on top, showing the active model after its name.</span>
      <span class="row" data-s="gap:8px"><button type="button" class="btn btn-sm" data-act="lists-clear">Clear</button><button type="button" class="btn btn-sm btn-primary" data-act="lists-apply">Apply list</button></span></div>
  </section>`
}

function viewModels() {
  const rows = filteredModels()
  const providersWithModels = Array.from(new Set(state.models.map((m) => m.provider)))
  const pendingDisc = state.discovery.filter((d) => !d.approved).length
  const includedCount = Object.values(state.modelLists || {}).filter(Boolean).length
  const shown = rows.slice(0, ui.modelsLimit || 100)
  const body = shown
    .map((m) => {
      const p = state.providers.find((x) => x.id === m.provider)
      const meta = p ? statusMeta(p.status) : null
      /* A model the Hub has not classified shows "Not set", not a default label. */
      const priv = m.privacy && PRIVACY_META[m.privacy] ? PRIVACY_META[m.privacy] : null
      return `<tr class="clickable" data-act="open-model" data-name="${esc(m.name)}" data-ctx-kind="model" data-ctx-id="${esc(m.name)}">
        <td><div class="cell-main mono">${esc(m.name)}</div>
          ${m.aliases.length ? `<div data-s="display:flex;gap:4px;margin-top:4px;flex-wrap:wrap">${m.aliases.map((a) => `<span class="chip accent">${esc(a)}</span>`).join('')}</div>` : ''}</td>
        <td><span class="row" data-s="gap:7px">${pm(m.provider, 'sm')}<span data-s="white-space:nowrap">${esc(providerName(m.provider))}</span>${meta && meta.tone !== 'ok' ? dot(meta.tone) : ''}</span></td>
        <td>${priv ? pill(priv.tone, priv.label, false) : pill('muted', 'Not set', false)}</td>
        <td class="cell-mono">${contextText(m.context)}</td>
        <td class="cell-mono">${m.priceIn == null && m.priceOut == null ? '—' : m.priceIn === 0 && m.priceOut === 0 ? `<span data-s="color:var(--accent-ink)">Free</span>` : priceText(m.priceIn) + ' <span class="muted">·</span> ' + priceText(m.priceOut)}</td>
        <td class="cell-mono">${m.latency != null ? m.latency + ' ms' : '—'}</td>
        <td class="cell-mono">${m.requests ? fmtNumber(m.requests) : '—'}</td>
        <td><div class="row-actions always" data-s="justify-content:flex-end">
          <button type="button" class="row-icon-btn tip" data-tip="Use in a route" aria-label="Use ${esc(m.name)} in a route" data-act="use-model-route" data-name="${esc(m.name)}">${icon('branch', 15)}</button>
          <button type="button" class="row-icon-btn" aria-label="More actions for ${esc(m.name)}" data-act="model-menu" data-name="${esc(m.name)}">${icon('dots', 16)}</button>
        </div></td></tr>`
    })
    .join('')
  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Gateway</div><h1 class="page-title">Models</h1>
      <p class="page-sub">${state.models.length} models across ${providersWithModels.length} providers. Select one to see pricing, routing and usage.</p></div>
      <div class="head-actions">
      <button type="button" class="btn" data-act="models-check"${ui.modelsChecking ? ' disabled' : ''}>${icon('refresh', 15)} ${ui.modelsChecking ? 'Checking…' : 'Check for new models'}</button>
      <button type="button" class="btn" aria-pressed="${ui.modelsShowLists}" data-act="models-lists">${icon('list', 15)} Choose Claude models${includedCount ? ' · ' + includedCount : ''}</button>
      <button type="button" class="btn" data-act="open-manual-model">${icon('plus', 15)} Add model manually</button>
      <button type="button" class="btn" data-act="open-discovery">${icon('sparkles', 15)} Discover models${pendingDisc ? `<span class="nav-badge warn">${pendingDisc}</span>` : ''}</button>
      <button type="button" class="btn btn-primary" data-act="open-connect">${icon('plus', 15)} Add provider</button></div></div>
    <div class="filter-bar">
      <div class="input-icon">${icon('search', 15)}<input class="input" id="modelSearch" placeholder="Search models or providers…" aria-label="Search models" value="${esc(ui.modelsQuery)}"></div>
      <select class="select" data-s="width:190px" id="modelProvider" aria-label="Filter by provider"><option value="all">All providers</option>${providersWithModels.map((id) => `<option value="${id}"${ui.modelsProvider === id ? ' selected' : ''}>${esc(providerName(id))}</option>`).join('')}</select>
      <span class="result-count filter-spacer">Showing ${shown.length} of ${rows.length} matching (${state.models.length} total)</span>
    </div>
    ${modelsListsHtml()}
    <section class="panel" aria-label="Model list">
      <div class="table-wrap"><table class="table" data-s="min-width:960px"><thead><tr>
        ${thSort('Model', 'name')}${thSort('Provider', 'provider')}<th>Privacy</th>${thSort('Context', 'context')}${thSort('Price / 1M in · out', 'priceIn')}${thSort('p50', 'latency')}${thSort('Requests today', 'requests')}<th data-s="width:78px"></th>
      </tr></thead><tbody>${body}</tbody></table></div>
      ${rows.length === 0
        ? state.models.length === 0
          ? emptyHtml('layers', 'No models yet', 'Models enter the gateway only when you approve them from Discovery or connect a provider.', `<button type="button" class="btn btn-sm btn-primary" data-act="open-connect">${icon('plus', 13)} Add provider</button>`)
          : emptyHtml('layers', 'No models match', 'Try another name or provider.', `<button type="button" class="btn btn-sm" data-act="clear-model-filters">Clear filters</button>`)
        : ''}
      ${rows.length > shown.length ? `<div class="panel-foot"><span>Showing first ${shown.length} — search to narrow, or</span><button type="button" class="btn btn-sm" data-act="models-more">Show more models</button></div>` : ''}
      <div class="panel-foot"><span>Requested alias and answered model are always kept apart.</span><span class="sim-note">${icon('info', 11)} Live data</span></div>
    </section>
  </div>`
}

/* ------------------------------------------------------------- playground -- */

function viewPlayground() {
  const eligible = state.models.filter((m) => m.playgroundEligible)
  const excluded = state.models.length - eligible.length
  const byProvider = {}
  for (const m of eligible) (byProvider[m.provider] = byProvider[m.provider] || []).push(m)
  for (const pid of Object.keys(byProvider)) byProvider[pid].sort((a, b) => (b.playgroundRecommended ? 1 : 0) - (a.playgroundRecommended ? 1 : 0) || String(a.name).localeCompare(String(b.name)))
  const providerIds = Object.keys(byProvider).sort((a, b) => providerName(a).localeCompare(providerName(b)))
  const recommended = providerIds.map((pid) => byProvider[pid].find((m) => m.playgroundRecommended)).filter(Boolean)
  const defaultModel = recommended.find((m) => m.provider === 'cerebras') || recommended[0]
  if (!ui.playgroundModel || (ui.playgroundModel !== 'auto:free-first' && !eligible.some((m) => (m.id || m.name) === ui.playgroundModel))) ui.playgroundModel = defaultModel ? (defaultModel.id || defaultModel.name) : 'auto:free-first'
  const recommendedHtml = recommended.length
    ? '<div><div data-s="font-weight:600;margin-bottom:8px">★ Recommended test models — one per provider</div><div data-s="display:flex;flex-wrap:wrap;gap:8px">' +
      recommended.map((m) => '<button type="button" class="btn btn-sm' + (ui.playgroundModel === (m.id || m.name) ? ' btn-primary' : '') + '" aria-pressed="' + (ui.playgroundModel === (m.id || m.name)) + '" data-act="playground-pick" data-model="' + esc(m.id || m.name) + '">★ ' + esc(providerName(m.provider)) + ' — ' + esc(m.name) + '</button>').join('') +
      '</div></div>'
    : '<div class="notice-line">No recommended model is eligible right now. Connect a provider, approve its data terms, and add a free chat model.</div>'
  const opts = ['<option value="auto:free-first"' + (ui.playgroundModel === 'auto:free-first' ? ' selected' : '') + '>Auto · Free first</option>']
    .concat(providerIds.map((pid) => '<optgroup label="' + esc(providerName(pid)) + '">' + byProvider[pid].map((m) => '<option value="' + esc(m.id || m.name) + '"' + (ui.playgroundModel === (m.id || m.name) ? ' selected' : '') + '>' + (m.playgroundRecommended ? '★ Recommended test — ' : '') + esc(providerName(pid)) + ' — ' + esc(m.name) + (m.capacityClass ? ' · ' + esc(m.capacityClass) : '') + '</option>').join('') + '</optgroup>')).join('')
  const r = ui.playgroundResult
  const result = r ? '<section class="panel" aria-label="Playground result"><div class="panel-head"><h2>' + (r.ok ? 'Reply' : 'Request refused / failed') + '</h2><span class="sim-note">' + esc(r.meta || '') + '</span></div><div data-s="padding:16px;white-space:pre-wrap;word-break:break-word">' + esc(r.text) + '</div></section>' : ''
  return '<div class="page"><div class="page-head"><div><div class="page-eyebrow">Gateway</div><h1 class="page-title">Playground</h1>' +
    '<p class="page-sub">Send a real chat through Hub routing. Only chat-capable models eligible for internal material are listed — ★ is the recommended test model per provider.' + (excluded ? ' ' + excluded + ' model(s) hidden: non-chat, terms unapproved, paid over ceiling, unkeyed, or health red.' : '') + '</p></div></div>' +
    '<section class="panel" aria-label="Playground chat"><div data-s="padding:16px;display:grid;gap:12px">' +
    recommendedHtml +
    '<label>Model (all eligible)<select class="select" id="playgroundModel" aria-label="Playground model">' + opts + '</select></label>' +
    '<label>Message<textarea class="input" id="playgroundPrompt" rows="4" aria-label="Playground message">' + esc(ui.playgroundPrompt) + '</textarea></label>' +
    '<div><button type="button" class="btn btn-primary" data-act="playground-send"' + (ui.playgroundBusy ? ' disabled' : '') + '>' + (ui.playgroundBusy ? 'Sending…' : 'Send') + '</button></div>' +
    '</div></section>' + result + '</div>'
}

/* ---------------------------------------------------------------- routing -- */

function condDescription(cond) {
  return {
    Always: 'Every request without a matching earlier rule',
    'Context > 100k': 'Prompts above 100,000 tokens of context',
    'Latency first': 'Interactive, latency-sensitive traffic',
    'Cost sensitive': 'Offline jobs where cost matters more than speed',
    'On 429': 'When the first provider returns a rate limit',
    'On 5xx': 'When a provider returns a server error',
  }[cond] || 'Custom condition'
}

function testerHtml() {
  const res = ui.testerResult
  if (!res) return ''
  const steps = res.steps
    .map((s, i) => `${i > 0 ? `<span class="trace-arrow">${icon('arrowRight', 14)}</span>` : ''}<span class="trace-step${s.tone === 'hit' ? ' hit' : s.tone === 'err' ? ' err' : ''}"><span class="ts-ico">${icon(s.icon, 13)}</span><span data-s="min-width:0"><span class="ts-label">${esc(s.label)}</span><span class="ts-val">${esc(s.value)}</span></span></span>`)
    .join('')
  return `<div class="tester-out"><div class="trace" aria-live="polite">${steps}</div>
    <div class="tester-result-line">${pill(res.ok ? 'ok' : 'err', res.ok ? 'Would be answered' : 'Would be refused')}<span>${esc(res.summary)}</span></div>
    <div class="notice-line" data-s="margin-top:8px">${icon('info', 13)}<span>Resolved from this Hub's own aliases, models and rules. No request was sent to a provider.</span></div></div>`
}

function rulesHtml() {
  return state.rules
    .map((rule, index) => {
      const isOpen = ui.ruleExpanded === rule.id
      const desc = rule.cond === 'Always' ? rule.desc + '.' : condDescription(rule.cond) + '. ' + rule.desc + '.'
      const expand = isOpen
        ? `<div class="rule-expand">
            <div><div class="rx-label">When this matches</div><div class="rx-text">${esc(desc)}</div></div>
            <div><div class="rx-label">If it is unavailable</div><div class="rx-text">Falls back to <span class="chip">${esc(rule.fallback || 'nothing')}</span><br>Priority ${index + 1} of ${state.rules.length}</div></div>
            <div class="rx-actions">
              <button type="button" class="btn btn-xs" data-act="open-rule" data-id="${rule.id}">${icon('pencil', 12)} Edit rule</button>
              <button type="button" class="btn btn-xs" data-act="duplicate-rule" data-id="${rule.id}">${icon('copy', 12)} Duplicate</button>
              <button type="button" class="btn btn-xs" data-act="move-rule" data-id="${rule.id}" data-dir="-1"${index === 0 ? ' disabled' : ''}>${icon('arrowUp', 12)} Move up</button>
              <button type="button" class="btn btn-xs" data-act="move-rule" data-id="${rule.id}" data-dir="1"${index === state.rules.length - 1 ? ' disabled' : ''}>${icon('arrowDown', 12)} Move down</button>
              <button type="button" class="btn btn-xs btn-danger" data-s="margin-left:auto" data-act="delete-rule" data-id="${rule.id}">${icon('trash', 12)} Delete</button>
            </div></div>`
        : ''
      return `<div class="rule-row${rule.on ? '' : ' off'}" data-rule-id="${rule.id}">
        <div class="rule-main">
          <span class="rule-handle" draggable="true" title="Drag to reorder" aria-label="Drag ${esc(rule.name)} to reorder">${icon('grip', 15)}</span>
          <button type="button" class="rule-open" aria-expanded="${isOpen}" data-act="rule-expand" data-id="${rule.id}"><span class="rule-name">${esc(rule.name)}</span><span class="rule-cond">${esc(rule.cond)}</span></button>
          <span class="rule-target">${icon('arrowRight', 12)}<span class="chip accent">${esc(rule.target)}</span></span>
          <span class="rule-hits">${rule.hits ? fmtNumber(rule.hits) + ' today' : 'No hits'}</span>
          ${switchBtn(rule.on, 'toggle-rule', `data-id="${rule.id}"`, 'Toggle ' + rule.name)}
          <button type="button" class="row-icon-btn" aria-label="More actions for ${esc(rule.name)}" data-act="rule-menu" data-id="${rule.id}">${icon('dots', 16)}</button>
        </div>${expand}
      </div>`
    })
    .join('')
}

function queueHtml() {
  if (!ui.queue.length) return emptyHtml('checkCircle', 'Queue is clear', 'Nothing is waiting for a provider right now.')
  return ui.queue
    .map(
      (q) => `<div class="queue-row"><span class="queue-state ${q.state}" aria-hidden="true"></span>
      <div class="q-main"><div class="q-title">${esc(q.task)}${q.client ? ' · ' + esc(q.client) : ''}</div><div class="q-sub">${esc(q.requested)} → ${esc(q.actual)} · ${esc(q.reason)}${q.age == null ? '' : ' · ' + q.age + 's'}</div></div>
      <button type="button" class="btn btn-xs q-cancel" aria-label="Cancel queued ${esc(q.task)} request" data-act="queue-cancel" data-id="${q.id}">Cancel</button></div>`,
    )
    .join('')
}

function routingFeaturesNow() {
  return ui.routingStaged || state.routing.features
}

function routingPending() {
  if (!ui.routingStaged) return 0
  return ROUTING_FEATURES.filter((f) => Boolean(ui.routingStaged[f.key]) !== Boolean(state.routing.features[f.key])).length
}

function fallbackChainHtml() {
  const r = state.routing
  const locked = !(Number(r.ceiling) > 0)
  const chain = state.models.slice(0, 3)
  const rows = chain.length
    ? chain
        .map(
          (m, i) => `<div class="kv"><span class="row" data-s="gap:8px"><span class="chip" data-s="width:22px;justify-content:center;padding:0">${i + 1}</span><span class="mono" data-s="font-size:var(--fs-body)">${esc(m.name)}</span></span>${pill('muted', i === 0 ? 'primary' : 'fallback ' + (i + 1), false)}</div>`,
        )
        .join('')
    : '<div class="help">No approved models yet — add a model before a fallback chain can exist.</div>'
  return `<section class="panel" aria-label="Fallback chain">
    ${panelHead('Fallback chain', 'Ordered targets for this workspace', locked ? pill('warn', 'Paid locked') : pill('ok', 'Live'))}
    <div class="panel-pad" data-s="padding-top:6px;padding-bottom:6px">
      ${rows}
      <div class="setting-row" data-s="margin-top:6px">
        <div><div class="setting-row-label">When every route is used up</div><div class="setting-row-desc">Exhausted requests never wait forever.</div></div>
        ${segHtml(r.exhausted, [{ value: 'queue', label: 'Queue' }, { value: 'stop', label: 'Stop' }], 'rt-exhausted', 'When every route is used up')}
      </div>
    </div>
    <div class="panel-foot"><span>${r.exhausted === 'queue' ? 'Ends with “Queued — waiting for capacity”.' : 'Ends with “No eligible route” and the reason.'}</span></div>
  </section>`
}

function rtAdvancedHtml() {
  const r = state.routing
  const f = routingFeaturesNow()
  const pending = routingPending()
  const featRows = ROUTING_FEATURES.map(
    (x) => `<div class="setting-row"><div><div class="setting-row-label">${esc(x.label)}</div><div class="setting-row-desc">${esc(x.desc)}</div></div>${switchBtn(Boolean(f[x.key]), 'rt-feature', `data-key="${x.key}"`, x.label)}</div>`,
  ).join('')
  const ceilingOpts = PAID_CEILINGS.map((v) => `<option value="${v}"${Number(r.ceiling) === v ? ' selected' : ''}>${v ? '$' + v + ' / month' : 'No paid spend'}</option>`).join('')
  const profileOpts = [{ value: 'local-first', label: 'Local-first' }, { value: 'remote-first', label: 'Remote-first' }, { value: 'custom', label: 'Custom' }]
  return `<section class="panel" aria-label="Advanced routing">
    ${panelHead('Advanced routing', 'Off until you turn it on. Every feature is opt-in and only applied when you press Apply.', pill(r.master ? 'ok' : 'err', r.master ? 'On' : 'Off'))}
    <div class="panel-pad" data-s="padding-top:4px;padding-bottom:8px">
      <div class="setting-row"><div><div class="setting-row-label">Enable advanced routing</div><div class="setting-row-desc">The master switch. Off keeps every setting on this page but uses none of it.</div></div>${switchBtn(Boolean(r.master), 'rt-master', '', 'Enable advanced routing')}</div>
      <div class="rt-group-label">Features</div>
      ${featRows}
      <div class="rt-group-label" data-s="margin-top:14px">Spend and placement</div>
      <div class="setting-row"><div><div class="setting-row-label">Monthly paid ceiling</div><div class="setting-row-desc">Paid routes stay locked while this is $0.</div></div>
        <div class="setting-row-control"><select class="select" id="rtCeiling" aria-label="Monthly paid ceiling">${ceilingOpts}</select></div></div>
      <div class="setting-row"><div><div class="setting-row-label">Local model placement</div><div class="setting-row-desc">Where local models sit in the priority order.</div></div>
        <div class="setting-row-control">${segHtml(r.profile, profileOpts, 'rt-profile', 'Local model placement')}</div></div>
    </div>
    <div class="panel-foot"><span class="chip">${pending ? pending + ' change' + (pending > 1 ? 's' : '') + ' not applied' : 'All changes applied'}</span>
      <span class="row" data-s="gap:8px"><button type="button" class="btn btn-sm" data-act="rt-reset">Reset to defaults</button>
      <button type="button" class="btn btn-sm" data-act="rt-discard"${pending ? '' : ' disabled'}>Discard</button>
      <button type="button" class="btn btn-sm btn-primary" data-act="rt-apply"${pending ? '' : ' disabled'}>Apply${pending ? ' ' + pending : ''}</button></span></div>
  </section>`
}

function rtTaskRulesHtml() {
  const r = state.routing
  const d = ui.taskRuleDraft
  /* Targets are the models this Hub has approved: local ones are the models
     its own local provider serves, never a fixed list of names. */
  const localNames = state.models.filter((m) => m.provider === 'local' || /^local:/.test(m.name)).map((m) => m.name)
  const remoteNames = state.models.filter((m) => localNames.indexOf(m.name) < 0).map((m) => m.name)
  const targetOpts = (names) => names.map((n) => `<option value="${esc(n)}"${d && d.target === n ? ' selected' : ''}>${esc(n)}</option>`).join('')
  const targetSelect = !d
    ? ''
    : localNames.length || (!d.local && remoteNames.length)
      ? `<select id="rtRuleTarget" class="select">
            ${localNames.length ? `<optgroup label="Local">${targetOpts(localNames)}</optgroup>` : ''}
            ${d.local || !remoteNames.length ? '' : `<optgroup label="Remote">${targetOpts(remoteNames)}</optgroup>`}
          </select>`
      : `<span class="help">No approved model yet — add a provider and approve a model before a task rule can send work anywhere.</span>`
  const editor = d
    ? `<div class="rt-editor">
        <div class="rt-editor-grid">
          <div class="field"><label for="rtTask">Task</label><input id="rtTask" class="input" placeholder="Code" value="${esc(d.task)}"></div>
          <div class="field"><label for="rtMatch">Match</label><input id="rtMatch" class="input" placeholder="Any coding request" value="${esc(d.match)}"></div>
          <div class="field"><label for="rtRuleTarget">Send to</label>${targetSelect}</div>
        </div>
        <div class="setting-row"><div><div class="setting-row-label">Local only</div><div class="setting-row-desc">Private work never leaves this machine. Remote and paid routes are skipped.</div></div>${switchBtn(Boolean(d.local), 'rt-rule-local', '', 'Local only')}</div>
        <div class="setting-row"><div><div class="setting-row-label">Enabled</div><div class="setting-row-desc">Turn off to keep the rule without using it.</div></div>${switchBtn(Boolean(d.on), 'rt-rule-on', '', 'Enabled')}</div>
        <div class="row" data-s="justify-content:flex-end;gap:8px;margin-top:10px"><button type="button" class="btn btn-sm" data-act="rt-rule-cancel">Cancel</button><button type="button" class="btn btn-sm btn-primary" data-act="rt-rule-save">${d.id ? 'Save rule' : 'Create rule'}</button></div>
      </div>`
    : ''
  const rows = r.taskRules
    .map(
      (x) => `<div class="rt-row${x.on ? '' : ' off'}">
        <div class="rt-row-main"><div class="rt-row-title">${esc(x.task)}${x.local ? `<span class="chip plain">${icon('lock', 10)} Local only</span>` : ''}</div><div class="rt-row-desc">${esc(x.match || 'Any matching request')}</div></div>
        <span class="chip plain rt-hide-sm">${icon('filter', 11)} ${x.local ? 'Stays on this machine' : 'Task match'}</span>
        <span class="chip mono accent">${esc(x.target)}</span>
        ${switchBtn(Boolean(x.on), 'rt-rule-toggle', `data-id="${esc(x.id)}"`, 'Enable ' + x.task)}
        <button type="button" class="row-icon-btn" aria-label="Edit ${esc(x.task)}" data-act="rt-rule-edit" data-id="${esc(x.id)}">${icon('pencil', 14)}</button>
        <button type="button" class="row-icon-btn" aria-label="Delete ${esc(x.task)}" data-act="rt-rule-delete" data-id="${esc(x.id)}">${icon('trash', 14)}</button>
      </div>`,
    )
    .join('')
  return `<section class="panel" aria-label="Task rules">
    ${panelHead('Task rules', 'Each kind of work goes to the model you pick. Private work never leaves your machine.', `<span class="row" data-s="gap:10px">${pill(r.features.tasks ? 'ok' : 'err', r.features.tasks ? 'On' : 'Off')}<button type="button" class="btn btn-sm" data-act="rt-rule-new">${icon('plus', 14)} New task rule</button></span>`)}
    ${editor}
    <div>${rows || emptyHtml('filter', 'No task rules', 'Add a rule to send code, long documents or private work to a specific model.', `<button type="button" class="btn btn-sm btn-primary" data-act="rt-rule-new">${icon('plus', 14)} New task rule</button>`)}</div>
  </section>`
}

function rtAgentsHtml() {
  const r = state.routing
  const locked = !(Number(r.ceiling) > 0)
  const rows = r.agents
    .map(
      (a) => `<div class="rt-row">
        <button type="button" class="rt-check${a.on ? ' on' : ''}" role="checkbox" aria-checked="${a.on}" aria-label="Enable ${esc(a.name)}" data-act="rt-agent-check" data-id="${esc(a.id)}">${a.on ? icon('check', 11) : ''}</button>
        <div class="rt-row-main"><div class="rt-row-title">${esc(a.name)}</div><div class="rt-row-desc">${esc(a.kind)}</div></div>
        <select class="select" aria-label="Profile for ${esc(a.name)}" data-act="rt-agent-profile" data-id="${esc(a.id)}">${AGENT_PROFILES.map(([v, l]) => `<option value="${v}"${a.profile === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <select class="select" aria-label="Paid access for ${esc(a.name)}" data-act="rt-agent-paid" data-id="${esc(a.id)}">${AGENT_PAID.map(([v, l]) => `<option value="${v}"${a.paid === v ? ' selected' : ''}${v !== 'none' && locked ? ' disabled' : ''}>${l}</option>`).join('')}</select>
      </div>`,
    )
    .join('')
  return `<section class="panel" aria-label="Per-agent settings">
    ${panelHead('Per-agent settings', 'Agents are auto-detected, not auto-connected. Configure each individually; each gets its own profile and paid-route access.', pill(r.features.agents ? 'ok' : 'err', r.features.agents ? 'On' : 'Off'))}
    <div>${rows}</div>
    <div class="panel-foot"><span>${locked ? 'Set a paid ceiling above $0 to unlock paid routes for any agent.' : 'Paid access follows the monthly ceiling set above.'}</span></div>
  </section>`
}

function viewRouting() {
  const activeCount = state.rules.filter((r) => r.on).length
  const tab = ui.routingTab || 'rules'
  const pending = routingPending()
  const tabs = pageTabsHtml(
    'routing',
    'Routing sections',
    [
      { id: 'rules', label: 'Rules', icon: 'list', count: state.rules.length },
      { id: 'failover', label: 'Failover & queue', icon: 'refresh', count: ui.queue.length },
      { id: 'advanced', label: 'Advanced', icon: 'sliders', count: pending || null, tone: pending ? 'warn' : undefined },
      { id: 'tasks', label: 'Task rules', icon: 'filter', count: state.routing.taskRules.length },
      { id: 'agents', label: 'Agents', icon: 'bot', count: state.routing.agents.length },
    ],
    tab,
  )
  /* Presets are the aliases and models this Hub really serves — nothing else. */
  const testerPresets = Array.from(new Set(state.aliases.map((a) => a.alias).concat(state.models.map((m) => m.name)).filter(Boolean))).slice(0, 5)
  const tester = `<section class="panel tester" data-s="margin-bottom:16px" aria-label="Route tester">
      <div class="row-between" data-s="margin-bottom:10px"><div><div class="panel-title">Route tester</div><div class="panel-sub">See where an alias or model name would be sent before a client asks.</div></div><span class="sim-note">${icon('info', 11)} Live data</span></div>
      <form class="tester-form" id="testerForm"><div class="input-icon">${icon('command', 15)}<input class="input" id="testerInput" placeholder="${testerPresets.length ? 'Alias or model name — e.g. ' + esc(testerPresets[0]) : 'Alias or model name'}" aria-label="Alias or model name to test" value="${esc(ui.testerQuery)}"></div>
      <button type="submit" class="btn btn-primary">${icon('play', 13)} Test route</button></form>
      ${testerPresets.length ? `<div class="tester-presets"><span class="help">Try:</span>${testerPresets.map((p) => `<button type="button" class="tester-preset" data-act="tester-preset" data-value="${esc(p)}">${esc(p)}</button>`).join('')}</div>` : ''}
      <div id="testerOut">${testerHtml()}</div>
    </section>`
  const rulesPanel = `<section class="panel" aria-label="Routing rules">
        ${panelHead('Rules', 'Drag to reorder · select a rule to expand', `<span class="result-count">${activeCount} of ${state.rules.length} active</span>`)}
        <div class="rule-list" id="ruleList">${rulesHtml()}</div>
        <div class="panel-foot"><span>First active match wins. Drag rows or use the expanded controls to reorder.</span></div>
      </section>`
  const failoverPanel = `<section class="panel" aria-label="Failover policy">
        ${panelHead('Failover policy', 'What the gateway does when a route fails')}
        <div class="panel-pad" data-s="padding-top:4px;padding-bottom:8px">
          <div class="setting-row"><div><div class="setting-row-label">Retry on 429</div><div class="setting-row-desc">Rate limit from the first choice</div></div>${switchBtn(ui.policy.on429, 'toggle-policy', 'data-key="on429"', 'Retry on 429')}</div>
          <div class="setting-row"><div><div class="setting-row-label">Retry on 5xx</div><div class="setting-row-desc">Server error from a provider</div></div>${switchBtn(ui.policy.on5xx, 'toggle-policy', 'data-key="on5xx"', 'Retry on 5xx')}</div>
          <div class="setting-row"><div><div class="setting-row-label">Retry on timeout</div><div class="setting-row-desc">No response within 30 seconds</div></div>${switchBtn(ui.policy.timeout, 'toggle-policy', 'data-key="timeout"', 'Retry on timeout')}</div>
        </div>
        <div class="panel-foot"><span>Retries happen on the same provider first, then the fallback chain on the left.</span></div>
      </section>`
  const queuePanel = `<section class="panel" data-s="margin-top:16px" aria-label="Live queue">
        ${panelHead('Live queue', esc(D.autoDisplay || 'NIKA Hub Auto') + ' — active model first, then failover order', `${pill('muted', ui.queue.length + ' waiting', false)}`)}
        <div id="queueList">${queueHtml()}</div>
      </section>`

  let body = ''
  if (tab === 'failover') {
    body = `${tabPanelOpen('routing', 'failover')}<div class="two-col two-col-stretch">${failoverPanel}${fallbackChainHtml()}</div>${queuePanel}</div>`
  } else if (tab === 'advanced') {
    body = `${tabPanelOpen('routing', 'advanced')}${rtAdvancedHtml()}</div>`
  } else if (tab === 'tasks') {
    body = `${tabPanelOpen('routing', 'tasks')}${rtTaskRulesHtml()}</div>`
  } else if (tab === 'agents') {
    body = `${tabPanelOpen('routing', 'agents')}${rtAgentsHtml()}</div>`
  } else {
    body = `${tabPanelOpen('routing', 'rules')}${tester}${rulesPanel}</div>`
  }

  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Gateway</div><h1 class="page-title">Routing</h1>
      <p class="page-sub">Decide which model answers each request — and what happens when it cannot. Rules run top to bottom; the first active match wins.</p></div>
      <div class="head-actions"><button type="button" class="btn btn-primary" data-act="open-rule" data-id="new">${icon('plus', 15)} New rule</button></div></div>
    ${tabs}
    ${body}
  </div>`
}
