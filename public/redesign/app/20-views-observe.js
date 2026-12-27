/* ------------------------------------------------------- observe views -- */

function viewInsights() {
  const insights = D.insights
    .map(
      (ins) => `<div class="insight">
      <div class="insight-metric"><b>${esc(ins.metric)}</b><span>${esc(ins.metricLabel)}</span></div>
      <div data-s="min-width:0"><div class="insight-title">${dot(ins.tone === 'warn' ? 'warn' : ins.tone === 'ok' ? 'ok' : 'muted')}${esc(ins.title)}</div><div class="insight-body">${esc(ins.body)}</div></div>
      <button type="button" class="btn btn-sm" data-act="go" data-page="${ins.page}">${esc(ins.action)} ${icon('arrowRight', 13)}</button></div>`,
    )
    .join('')
  const stat = D.stats || {}
  const unitCost = stat.spend != null && stat.requests ? (stat.spend / stat.requests) * 1000 : null
  const mini = [
    { icon: 'zap', title: 'Latency', value: stat.p50 == null ? '—' : fmtNumber(stat.p50) + ' ms', sub: 'Median measured by the Hub today.', page: 'traffic' },
    { icon: 'coins', title: 'Unit cost', value: unitCost == null ? '—' : fmtUsd(unitCost), sub: 'Average per 1,000 requests today.', page: 'usage' },
    { icon: 'shieldCheck', title: 'Failed requests', value: stat.failed == null ? '—' : fmtNumber(stat.failed), sub: 'Recorded by the Hub today.', page: 'reliability' },
  ]
    .map(
      (c) => `<button type="button" class="panel" data-s="text-align:left;padding:14px 16px" data-act="go" data-page="${c.page}">
      <div class="row" data-s="gap:7px"><span class="attention-ico info">${icon(c.icon, 13)}</span><span class="panel-title">${c.title}</span><span class="attention-arrow" data-s="opacity:1">${icon('arrowUpRight', 13)}</span></div>
      <div class="kpi-value" data-s="margin-top:10px">${c.value}</div><div class="help" data-s="margin-top:4px">${c.sub}</div></button>`,
    )
    .join('')
  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Observe</div><h1 class="page-title">Insights</h1>
      <p class="page-sub">What the numbers are telling you, and where to look next. Each observation links to the screen that can act on it.</p></div>
      <div class="head-actions"><button type="button" class="btn" data-act="go" data-page="activity">${icon('list', 15)} Open activity log</button></div></div>
    <section class="panel" aria-label="Insights">${insights}
      <div class="panel-foot"><span>Observations are computed from this workspace's recorded traffic.</span><span class="sim-note">${icon('info', 11)} Live data</span></div>
    </section>
    <div class="cols-3" data-s="margin-top:16px">${mini}</div>
    ${insightsSpendHtml()}
  </div>`
}

function insightsSpendHtml() {
  const factor = D.rangeFactors[state.range]
  const list = state.models
    .filter((m) => m.cost > 0)
    .map((m) => ({ ...m, scaled: m.cost * factor }))
    .sort((a, b) => b.scaled - a.scaled)
  const total = list.reduce((s, m) => s + m.scaled, 0) || 1
  const rows = list
    .map((m) => {
      const share = Math.round((m.scaled / total) * 100)
      return `<div><div class="row" data-s="gap:8px;margin-bottom:6px">${pm(m.provider, 'sm')}<span class="mono" data-s="font-size:var(--fs-body)">${esc(m.name)}</span><span class="cell-mono" data-s="margin-left:auto">${fmtUsd(m.scaled)} · ${share}%</span></div><div class="meter"><i data-s="width:${Math.max(3, share)}%"></i></div></div>`
    })
    .join('')
  const rangeLabel = state.range === 'today' ? 'Today' : state.range === '7d' ? 'Last 7 days' : 'Last 30 days'
  return `<section class="panel" data-s="margin-top:16px" aria-label="Spend by model">
    ${panelHead('Spend by model', rangeLabel + ' · share of the total', `<span class="chip">${fmtUsd(total)} total</span>`)}
    <div class="panel-pad cols-2" data-s="gap:14px 28px">${rows || emptyHtml('chart', 'No spend recorded', 'Usage appears here once models answer requests.')}</div>
    <div class="panel-foot"><span>List prices applied to the tokens this Hub recorded.</span><button type="button" class="link-btn" data-act="go" data-page="usage">Open usage ${icon('arrowRight', 12)}</button></div>
  </section>`
}

/* --------------------------------------------------------------- traffic -- */

function feedRowHtml(r) {
  const route =
    r.requested !== r.model
      ? `<span class="alias">${esc(r.requested)}</span>${icon('arrowRight', 12, 'arrow')}<span class="actual">${esc(r.model)}</span>`
      : `<span class="actual">${esc(r.model)}</span>`
  return `<div class="feed-row"><span class="req-time">${esc(r.t)}</span>
    <span class="req-route">${route}<span class="chip plain" data-s="margin-left:4px">${esc(r.client)}</span></span>
    <span class="req-status ${r.status < 400 ? 'ok' : 'err'}">${dot(r.status < 400 ? 'ok' : 'err')} ${r.status}${r.failover ? ' · failover' : ''}</span>
    <span class="req-lat">${r.latency == null ? '—' : fmtNumber(r.latency) + ' ms'}</span></div>`
}

/* The stream is only ever the Hub's recorded activity, newest first. Nothing is
   generated in the page, so the list is re-read from the records on every paint. */
function syncTrafficFeed() {
  ui.trafficFeed = state.activity.slice(0, 9)
  return ui.trafficFeed
}

/* Kept under the name the shell's afterPaint hook calls: it keeps the rendered
   list in step with the records, and starts no timer of its own. */
let trafficFetchAt=0;
setInterval(()=>{if(state.page==='traffic')syncTrafficTimer();},5000);
function syncTrafficTimer() {
  if (state.page !== 'traffic') return
  const list = document.getElementById('feedList')
  if (list) list.innerHTML = syncTrafficFeed().map(feedRowHtml).join('')
  /* rc.113: boot payload activity was stale forever (no refetch), so new
     rows incl. coding-tool-test never appeared. Refetch /api/traffic. */
  if (Date.now()-trafficFetchAt<4000) return; trafficFetchAt=Date.now();
  hubGet('/api/traffic').then(r=>{
    if(!r||!Array.isArray(r.requests))return;
    state.activity=r.requests.slice(0,100).map(x=>({id:x.id,
      t:x.created_at?new Date(x.created_at).toLocaleTimeString('en-GB'):'',
      requested:x.requested_model||'',model:x.upstream_model||x.requested_model||'',
      provider:x.provider||'',client:x.client_name||x.client_id||'',
      status:x.status==='ok'||x.status==='cached'?200:(String(x.error||'').match(/\b(4\d\d|5\d\d)\b/)?.[1]?+String(x.error).match(/\b(4\d\d|5\d\d)\b/)[1]:x.status==='blocked'?403:500),
      latency:x.latency_ms,tokens:(x.tokens_in||0)+(x.tokens_out||0),cost:x.cost_usd||0,failover:!!x.fallback}));
    const l=document.getElementById('feedList');
    if(l&&state.page==='traffic')l.innerHTML=syncTrafficFeed().map(feedRowHtml).join('');
  }).catch(()=>{});
}

function viewTraffic() {
  const feed = syncTrafficFeed()
  const stat = D.stats || {}
  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Observe</div><h1 class="page-title">Live traffic</h1>
      <p class="page-sub">Requests this Hub has recorded, newest first.</p></div>
      <div class="head-actions"><button type="button" class="btn" data-act="go" data-page="routing">${icon('branch', 15)} Send a real request</button></div></div>
    <section class="panel" aria-label="Recorded request stream">
      <div class="traffic-stats">
        <div class="traffic-stat"><label>Requests today</label><b>${stat.requests != null ? fmtNumber(stat.requests) : '—'}</b></div>
        <div class="traffic-stat"><label>Success rate</label><b>${stat.successRate != null ? (Math.round(stat.successRate * 10) / 10).toFixed(1) + '%' : '—'}</b></div>
        <div class="traffic-stat"><label>p50 latency</label><b>${stat.p50 != null ? fmtNumber(stat.p50) + ' ms' : '—'}</b></div>
        <div class="traffic-stat"><label>Failed requests</label><b>${stat.failed != null ? fmtNumber(stat.failed) : '—'}</b></div>
      </div>
      <div id="feedList" aria-live="polite" aria-label="Recorded requests">${feed.map(feedRowHtml).join('')}</div>
      ${feed.length === 0 ? emptyHtml('activity', 'No requests recorded yet', 'Rows appear here once this Hub answers a request through the gateway.') : ''}
      <div class="panel-foot"><span>${icon('info', 12, 'inline-ic')}Requests recorded by this Hub, newest first.</span>
        <button type="button" class="link-btn" data-act="go" data-page="activity">Full activity log ${icon('arrowRight', 12)}</button></div>
    </section>
  </div>`
}

/* ----------------------------------------------------------------- usage -- */

function chartModel(values, factor) {
  const W = 720
  const H = 210
  const left = 38
  const right = 12
  const top = 12
  const bottom = 26
  const plotW = W - left - right
  const plotH = H - top - bottom
  const scaled = values.map((v) => v * factor)
  const max = Math.max.apply(null, scaled) * 1.12 || 1
  const x = (i) => left + (i / (values.length - 1)) * plotW
  const y = (v) => top + plotH - (v / max) * plotH
  return { W, H, left, right, top, bottom, plotW, plotH, scaled, max, x, y }
}

function bindUsageChart() {
  const holder = document.getElementById('usageChart')
  if (!holder) return
  const svg = holder.querySelector('svg')
  const tip = document.getElementById('chartTip')
  const hline = document.getElementById('chartHoverLine')
  const hdot = document.getElementById('chartHoverDot')
  if (!svg || !tip || !hline || !hdot) return
  const m = chartModel(D.usageSeries, state.range === 'today' ? 1 : D.rangeFactors[state.range])
  const move = (e) => {
    const rect = svg.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * m.W
    let idx = Math.round(((px - m.left) / m.plotW) * (D.usageSeries.length - 1))
    idx = Math.max(0, Math.min(D.usageSeries.length - 1, idx))
    const hx = m.x(idx)
    const hy = m.y(m.scaled[idx])
    hline.setAttribute('x1', hx)
    hline.setAttribute('x2', hx)
    hdot.setAttribute('cx', hx)
    hdot.setAttribute('cy', hy)
    hline.style.display = ''
    hdot.style.display = ''
    tip.textContent = String(idx).padStart(2, '0') + ':00 · ' + fmtUsd(m.scaled[idx], 3)
    tip.style.left = (hx / m.W) * 100 + '%'
    tip.style.top = (hy / m.H) * 100 + '%'
    tip.classList.add('on')
  }
  const leave = () => {
    tip.classList.remove('on')
    hline.style.display = 'none'
    hdot.style.display = 'none'
  }
  svg.addEventListener('mousemove', move)
  svg.addEventListener('mouseleave', leave)
}

function viewUsage() {
  const factor = D.rangeFactors[state.range]
  const activeModels = state.models.filter((m) => m.requests > 0)
  const baseRequests = activeModels.reduce((s, m) => s + m.requests, 0)
  const baseTokens = activeModels.reduce((s, m) => s + m.tokens, 0)
  const baseCost = activeModels.reduce((s, m) => s + m.cost, 0)
  const requests = Math.round(baseRequests * factor)
  const tokens = baseTokens * factor
  const spend = baseCost * factor
  const sorted = activeModels.slice().sort((a, b) => b.cost - a.cost)
  const maxCost = sorted[0] ? sorted[0].cost : 1
  const m = chartModel(D.usageSeries, state.range === 'today' ? 1 : factor)
  const ticks = [0, 1, 2, 3].map((n) => (m.max / 3) * n)
  const line = m.scaled.map((v, i) => (i === 0 ? 'M' : 'L') + m.x(i).toFixed(1) + ',' + m.y(v).toFixed(1)).join(' ')
  const area = line + ' L' + m.x(m.scaled.length - 1).toFixed(1) + ',' + (m.top + m.plotH) + ' L' + m.x(0).toFixed(1) + ',' + (m.top + m.plotH) + ' Z'
  const labels = ['00:00', '06:00', '12:00', '18:00', '23:00']
  const labelIdx = [0, 6, 12, 18, 23]
  const grid = ticks.map((t) => `<line class="grid" x1="${m.left}" x2="${m.W - m.right}" y1="${m.y(t)}" y2="${m.y(t)}"/><text x="${m.left - 7}" y="${m.y(t) + 3}" text-anchor="end">${t < 1 ? '$' + t.toFixed(2) : '$' + t.toFixed(1)}</text>`).join('')
  const xlabels = labelIdx.map((idx, n) => `<text x="${m.x(idx)}" y="${m.H - 6}" text-anchor="${n === 0 ? 'start' : n === labelIdx.length - 1 ? 'end' : 'middle'}">${labels[n]}</text>`).join('')
  const tab = ui.usageTab || 'spend'
  const shown = ui.usageShowAll ? sorted : sorted.slice(0, 8)
  const rows = shown
    .map(
      (mod) => `<tr class="clickable" data-act="open-model" data-name="${esc(mod.name)}">
      <td><div class="cell-main mono">${esc(mod.name)}</div>${mod.aliases.length ? `<div data-s="display:flex;gap:4px;margin-top:4px">${mod.aliases.map((a) => `<span class="chip accent">${esc(a)}</span>`).join('')}</div>` : ''}</td>
      <td><span class="row" data-s="gap:7px">${pm(mod.provider, 'sm')} ${esc(providerName(mod.provider))}</span></td>
      <td class="cell-mono" data-s="text-align:right">${fmtNumber(Math.round(mod.requests * factor))}</td>
      <td class="cell-mono" data-s="text-align:right">${fmtTokens(mod.tokens * factor)}</td>
      <td class="cell-mono" data-s="text-align:right;color:var(--ink);font-weight:600">${fmtUsd(mod.cost * factor)}</td>
      <td><div class="row" data-s="gap:8px"><div data-s="flex:1"><div class="meter"><i data-s="width:${(mod.cost / maxCost) * 100}%"></i></div></div><span class="cell-mono" data-s="min-width:38px;text-align:right">${Math.round((mod.cost / baseCost) * 100)}%</span></div></td></tr>`,
    )
    .join('')
  const tabs = pageTabsHtml(
    'usage',
    'Usage sections',
    [
      { id: 'spend', label: 'Spend', icon: 'chart' },
      { id: 'models', label: 'Cost by model', icon: 'layers', count: sorted.length },
      { id: 'capacity', label: 'Capacity ledger', icon: 'gauge' },
    ],
    tab,
  )
  const spendPanel = `<section class="panel" aria-label="Spend over time">
      <div class="panel-head no-rule" data-s="padding-bottom:0"><div><div class="panel-title">Spend over time</div>
        <div class="panel-sub">Hourly spend · ${state.range === 'today' ? 'today' : state.range === '7d' ? 'last 7 days, scaled hourly' : 'last 30 days, scaled hourly'}</div></div>
        <span class="sim-note">${icon('info', 11)} Live data</span></div>
      <div class="usage-hero">
        <div><div class="usage-total-label">Total spend</div><div class="usage-total">${fmtUsd(spend)}</div>
          <div class="usage-total-sub">${fmtNumber(requests)} requests · ${fmtTokens(tokens)} tokens<br>${fmtUsd(spend / Math.max(requests, 1), 4)} average per request</div>
          <div class="usage-legend"><span>${dot('ok')} Answering routes</span></div></div>
        <div class="chart-holder chart-wrap" id="usageChart">
          <svg class="chart-svg" viewBox="0 0 ${m.W} ${m.H}" role="img" aria-label="Spend over the last 24 hours">
            ${grid}${xlabels}<path class="area" d="${area}"/><path class="line" d="${line}"/>
            <line class="hover-line" id="chartHoverLine" x1="0" x2="0" y1="${m.top}" y2="${m.top + m.plotH}" data-s="display:none"/>
            <circle class="hover-dot" id="chartHoverDot" cx="0" cy="0" r="4" data-s="display:none"/>
          </svg>
          <div class="chart-tip" id="chartTip" aria-hidden="true"></div>
        </div>
      </div>
      <div class="panel-foot"><span>Hover the chart to inspect an hour.</span><span>Totals measured from this Hub's recorded traffic.</span></div>
    </section>`
  const showAllBtn =
    sorted.length > 8 ? `<button type="button" class="btn btn-sm" data-act="usage-showall">${ui.usageShowAll ? 'Show top 8' : 'Show all ' + sorted.length}</button>` : ''
  const modelsPanel = `<section class="panel" aria-label="Cost by model">
      ${panelHead('Cost by model', `${sorted.length} models with traffic in this range${ui.usageShowAll || sorted.length <= 8 ? '' : ' · top 8 by cost shown'}`, `<span class="result-count">${fmtNumber(requests)} requests</span>`)}
      <div class="table-wrap"><table class="table" data-s="min-width:700px"><thead><tr><th>Model</th><th>Provider</th><th data-s="text-align:right">Requests</th><th data-s="text-align:right">Tokens</th><th data-s="text-align:right">Cost</th><th data-s="width:160px">Share</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="panel-foot"><span>Prices are list prices; free-tier usage shows as $0.00.</span><span class="row wrap" data-s="gap:10px">${showAllBtn}<button type="button" class="link-btn" data-act="go" data-page="access">Budgets ${icon('arrowRight', 12)}</button></span></div>
    </section>`

  let body
  if (tab === 'models') body = `${tabPanelOpen('usage', 'models')}${modelsPanel}</div>`
  else if (tab === 'capacity') body = `${tabPanelOpen('usage', 'capacity')}${capacityLedgerHtml()}</div>`
  else body = `${tabPanelOpen('usage', 'spend')}${spendPanel}</div>`

  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Observe</div><h1 class="page-title">Usage &amp; costs</h1>
      <p class="page-sub">What the gateway spent, and on which models. Costs here are list prices applied to the tokens this Hub recorded.</p></div>
      <div class="head-actions">${segHtml(state.range, [{ value: 'today', label: 'Today' }, { value: '7d', label: '7 days' }, { value: '30d', label: '30 days' }], 'set-range', 'Time range')}
      <button type="button" class="btn" data-act="export-usage">${icon('download', 14)} Export CSV</button></div></div>
    ${tabs}
    ${body}
  </div>`
}

/* Delivered tokens and paid spend come from the Hub's recorded usage. Remaining,
   expiring and wasted pools are not part of the data this Hub serves, so they
   stay null and the screen shows a dash instead of a guess. */
function capacityLedgerData() {
  const factor = D.rangeFactors[ui.ledgerRange] || 1
  const by = {}
  state.models.forEach((m) => {
    if (m.tokens <= 0) return
    const cur = by[m.provider] || (by[m.provider] = { provider: m.provider, delivered: 0, remaining: null, expiring: null, wasted: null, paid: 0 })
    cur.delivered += m.tokens * factor
    cur.paid += m.cost * factor
  })
  const rows = Object.keys(by)
    .map((k) => by[k])
    .sort((a, b) => b.delivered - a.delivered)
  const totals = rows.reduce(
    (t, r) => ({ delivered: t.delivered + r.delivered, remaining: null, expiring: null, wasted: null, paid: t.paid + r.paid }),
    { delivered: 0, remaining: null, expiring: null, wasted: null, paid: 0 },
  )
  return { rows, totals }
}

function capacityLedgerHtml() {
  const { rows, totals } = capacityLedgerData()
  const cell = (v) => (v == null ? '—' : fmtTokens(v))
  const statCells = [
    ['Delivered', totals.delivered, 'zap'],
    ['Remaining', totals.remaining, 'gauge'],
    ['Expiring', totals.expiring, 'clock'],
    ['Wasted', totals.wasted, 'alert'],
  ]
    .map(([label, value, ic]) => `<div class="ledger-stat"><span class="ledger-stat-ico">${icon(ic, 15)}</span><div><div class="ledger-stat-val">${cell(value)}</div><div class="ledger-stat-lbl">${label}</div></div></div>`)
    .join('')
  const body = rows
    .map(
      (r) => `<tr><td><span class="row" data-s="gap:8px">${pm(r.provider, 'sm')} ${esc(providerName(r.provider))}</span><div class="cell-sub">${classBadgeHtml(catalogOf(r.provider).capacityClass)}</div></td>
      <td class="cell-mono" data-s="text-align:right">${cell(r.delivered)}</td><td class="cell-mono" data-s="text-align:right">${cell(r.remaining)}</td>
      <td class="cell-mono" data-s="text-align:right">${cell(r.expiring)}</td><td class="cell-mono" data-s="text-align:right">${cell(r.wasted)}</td>
      <td class="cell-mono" data-s="text-align:right;font-weight:600">${fmtUsd(r.paid)}</td></tr>`,
    )
    .join('')
  const totalRow = rows.length
    ? `<tr class="ledger-total"><td>Total · ${ui.ledgerRange === 'today' ? 'today' : ui.ledgerRange === '7d' ? 'last 7 days' : 'last 30 days'}</td>
      <td class="cell-mono" data-s="text-align:right">${cell(totals.delivered)}</td><td class="cell-mono" data-s="text-align:right">${cell(totals.remaining)}</td>
      <td class="cell-mono" data-s="text-align:right">${cell(totals.expiring)}</td><td class="cell-mono" data-s="text-align:right">${cell(totals.wasted)}</td>
      <td class="cell-mono" data-s="text-align:right;font-weight:600">${fmtUsd(totals.paid)}</td></tr>`
    : ''
  return `<section class="panel" aria-label="Capacity ledger">
    ${panelHead('Capacity ledger', 'Delivered tokens and paid spend recorded by the Hub', `<span class="row wrap" data-s="gap:8px"><span class="sim-note">${icon('info', 11)} Live data</span><select class="select" data-s="width:150px" id="ledgerRange" aria-label="Capacity ledger range"><option value="today"${ui.ledgerRange === 'today' ? ' selected' : ''}>Today</option><option value="7d"${ui.ledgerRange === '7d' ? ' selected' : ''}>Last 7 days</option><option value="30d"${ui.ledgerRange === '30d' ? ' selected' : ''}>Last 30 days</option></select><button type="button" class="btn btn-sm" data-act="ledger-export">${icon('download', 13)} Export</button></span>`)}
    <div class="ledger-stats">${statCells}</div>
    <div class="table-wrap"><table class="table" data-s="min-width:700px"><thead><tr><th>Provider</th><th data-s="text-align:right">Delivered</th><th data-s="text-align:right">Remaining</th><th data-s="text-align:right">Expiring</th><th data-s="text-align:right">Wasted</th><th data-s="text-align:right">Paid</th></tr></thead>
    <tbody>${body}${totalRow}</tbody></table></div>
    ${rows.length === 0 ? emptyHtml('chart', 'No capacity in this period', 'Pick a wider date range to see what providers delivered.') : ''}
    <div class="panel-foot"><span class="class-legend">${classBadgeHtml('free')}${classBadgeHtml('limited')}${classBadgeHtml('paid')}${classBadgeHtml('local')}</span><span>Paid spend for this period: ${fmtUsd(totals.paid)}. Delivered tokens and paid spend come from recorded usage; remaining, expiring and wasted pools are not measured here, so they show a dash.</span></div>
  </section>`
}

/* -------------------------------------------------------------- activity -- */

function filteredActivity() {
  const q = ui.activityQuery.trim().toLowerCase()
  return state.activity.filter((a) => {
    const queryOk = !q || a.requested.toLowerCase().includes(q) || a.model.toLowerCase().includes(q) || providerName(a.provider).toLowerCase().includes(q) || a.client.toLowerCase().includes(q) || a.path.toLowerCase().includes(q)
    const filterOk =
      ui.activityFilter === 'all' ||
      (ui.activityFilter === 'ok' && a.status < 400 && !a.failover) ||
      (ui.activityFilter === 'error' && a.status >= 400) ||
      (ui.activityFilter === 'failover' && Boolean(a.failover))
    const providerOk = ui.activityProvider === 'all' || a.provider === ui.activityProvider
    return queryOk && filterOk && providerOk
  })
}

function viewActivity() {
  const rows = filteredActivity()
  const providersInLog = Array.from(new Set(state.activity.map((a) => a.provider)))
  const body = rows
    .map((r) => {
      const ok = r.status < 400
      const outcome = `<span class="pill ${ok ? 'ok' : 'err'}"><i aria-hidden="true"></i>${r.status}${r.failover ? ' · failover' : ''}</span>`
      return `<tr class="clickable" data-act="open-request" data-id="${esc(r.id)}" data-ctx-kind="activity" data-ctx-id="${esc(r.id)}">
        <td class="cell-mono">${esc(r.t)}</td>
        <td><span class="chip mono plain">POST</span></td>
        <td><span class="mono" data-s="font-size:var(--fs-caption);color:var(--ink-2)">${esc(r.path)}</span></td>
        <td><span class="mono" data-s="font-size:var(--fs-caption)">${r.requested !== r.model ? esc(r.requested) : '<span class="muted">direct</span>'}</span></td>
        <td><div class="cell-main mono">${esc(r.model)}</div></td>
        <td>${outcome}</td><td class="cell-mono" data-s="text-align:right">${r.latency == null ? '—' : fmtNumber(r.latency) + ' ms'}</td>
        <td class="cell-mono" data-s="text-align:right">${r.tokens ? fmtNumber(r.tokens) : '—'}</td><td>${esc(r.client)}</td>
        <td data-s="text-align:right"><button type="button" class="btn btn-xs" data-act="open-request" data-id="${esc(r.id)}" aria-label="Why ${esc(r.requested)} went to ${esc(r.model)}">Why?</button></td></tr>`
    })
    .join('')
  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Observe</div><h1 class="page-title">Activity log</h1>
      <p class="page-sub">Every request the gateway handled, newest first. Select a row to see how it was routed.</p></div>
      <div class="head-actions"><button type="button" class="btn" data-act="export-activity">${icon('download', 14)} Export CSV</button>
      <button type="button" class="btn btn-danger" data-act="clear-activity"${state.activity.length ? '' : ' disabled'}>${icon('trash', 14)} Clear log</button></div></div>
    <div class="filter-bar">
      <div class="input-icon">${icon('search', 15)}<input class="input" id="activitySearch" placeholder="Search request, model, provider, path or client…" aria-label="Search activity" value="${esc(ui.activityQuery)}"></div>
      <div class="filter-chips" role="group" aria-label="Filter by outcome">
        ${[['all', 'All'], ['ok', 'Answered'], ['failover', 'Failover'], ['error', 'Errors']].map((o) => `<button type="button" class="filter-chip${ui.activityFilter === o[0] ? ' on' : ''}" data-act="activity-filter" data-value="${o[0]}">${o[1]}</button>`).join('')}
      </div>
      <select class="select" data-s="width:168px" id="activityProvider" aria-label="Filter by provider"><option value="all">All providers</option>${providersInLog.map((id) => `<option value="${id}"${ui.activityProvider === id ? ' selected' : ''}>${esc(providerName(id))}</option>`).join('')}</select>
      <span class="result-count filter-spacer">${rows.length} of ${state.activity.length}</span>
    </div>
    <section class="panel" aria-label="Request log">
      <div class="table-wrap"><table class="table" data-s="min-width:1080px"><thead><tr><th>Time</th><th>Method</th><th>Path</th><th>Requested</th><th>Answered by</th><th>Outcome</th><th data-s="text-align:right">Latency</th><th data-s="text-align:right">Tokens</th><th>Client</th><th></th></tr></thead><tbody>${body}</tbody></table></div>
      ${rows.length === 0 ? emptyHtml('list', 'No requests match', 'Try a different search, outcome or provider filter.', `<button type="button" class="btn btn-sm" data-act="clear-activity-filters">Clear filters</button>`) : ''}
      <div class="panel-foot"><span>Newest first · ${rows.length} shown</span><span class="sim-note">${icon('info', 11)} Live data</span></div>
    </section>
  </div>`
}

/* ----------------------------------------------------------- reliability -- */

function viewReliability() {
  const openIncidents = D.incidents.filter((i) => i.state === 'open').length
  const slos = D.slos
    .map(
      (slo) => `<div class="slo-row"><div><div class="slo-name">${esc(slo.name)}</div><div class="slo-note">${esc(slo.note)}</div></div>
      <div class="slo-val">${esc(slo.value)}<small>target ${esc(slo.target)}</small></div>${pill(slo.ok ? 'ok' : 'warn', slo.ok ? 'Met' : 'Watch')}</div>`,
    )
    .join('')
  const stat = D.stats || {}
  const share = (n) => (stat.requests ? Math.round((n / stat.requests) * 1000) / 10 : null)
  const composition = [
    { label: 'Answered', value: stat.successRate == null ? null : Math.round(stat.successRate * 10) / 10, count: stat.ok == null ? null : fmtNumber(stat.ok), tone: 'ok' },
    { label: 'Refused or failed', value: stat.failed == null ? null : share(stat.failed), count: stat.failed == null ? null : fmtNumber(stat.failed), tone: 'err' },
  ]
    .map(
      (row) => `<div><div class="row-between" data-s="margin-bottom:6px"><span class="cell-main">${row.label}</span><span class="cell-mono">${row.count == null ? '—' : row.count} · ${row.value == null ? '—' : row.value.toFixed(1) + '%'}</span></div><div class="meter${row.tone === 'ok' ? '' : ' ' + row.tone}"><i data-s="width:${row.value == null ? 0 : Math.min(100, row.value)}%"></i></div></div>`,
    )
    .join('')
  const incidents = D.incidents
    .map(
      (inc) => `<div class="incident-row"><span class="incident-at">${esc(inc.at)}</span>${pm(inc.provider, 'sm')}
      <div data-s="min-width:0"><div class="incident-title">${esc(inc.kind)} · ${esc(providerName(inc.provider))}</div><div class="incident-sub">${esc(inc.impact)}</div></div>
      <span class="row" data-s="gap:6px">${pill(inc.state === 'open' ? 'warn' : 'muted', inc.state === 'open' ? 'Open' : 'Resolved · ' + inc.minutes + ' min')}
      <button type="button" class="row-icon-btn" aria-label="Open ${esc(providerName(inc.provider))}" data-act="open-provider" data-id="${inc.provider}">${icon('chevronRight', 15)}</button></span></div>`,
    )
    .join('')
  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Observe</div><h1 class="page-title">Reliability</h1>
      <p class="page-sub">Whether requests are answered, and what got in the way. Targets are measured against this Hub's recorded traffic.</p></div>
      <div class="head-actions"><button type="button" class="btn" data-act="go" data-page="routing">${icon('branch', 15)} Review failover</button></div></div>
    <div class="two-col" data-s="margin-bottom:16px">
      <section class="panel" aria-label="Service levels">
        ${panelHead('Service levels', 'Last 24 hours', pill(openIncidents ? 'warn' : 'ok', openIncidents ? openIncidents + ' open incident' : 'All targets met'))}
        <div>${slos}</div><div class="panel-foot"><span>Values measured by the Hub.</span></div>
      </section>
      <section class="panel" aria-label="How requests finished">
        ${panelHead('How requests finished', 'Share of ' + (stat.requests != null ? fmtNumber(stat.requests) : '—') + ' requests recorded today')}
        <div class="panel-body stack">${composition}
          <div class="callout accent" data-s="margin-top:4px">${icon('shieldCheck', 15)}<span><b>What the Hub recorded.</b> ${(D.stats && D.stats.failed) ? fmtNumber(D.stats.failed) + ' request' + (D.stats.failed === 1 ? '' : 's') + ' did not succeed today. Auto fails over when a provider refuses.' : 'No failed request was recorded today.'}</span></div>
        </div>
      </section>
    </div>
    <section class="panel" aria-label="Incidents">
      ${panelHead('Incidents', 'What interrupted traffic, and how it ended')}
      <div>${incidents}</div>
      <div class="panel-foot"><span>Incidents are derived from this Hub's 429, 5xx and timeout events.</span><span class="sim-note">${icon('info', 11)} Live data</span></div>
    </section>
  </div>`
}
