/* --------------------------------------------------------- studio view -- */

function calcValues() {
  const mod = state.models.find((m) => m.name === ui.calcModel) || state.models[0]
  const inN = Math.max(0, Number(ui.calcIn) || 0)
  const outN = Math.max(0, Number(ui.calcOut) || 0)
  const reqN = Math.max(0, Number(ui.calcReq) || 0)
  const per = mod ? (inN * mod.priceIn + outN * mod.priceOut) / 1000000 : 0
  return { mod, per, total: per * reqN }
}

function calcBasisText(mod) {
  if (!mod) return 'No model with a recorded price yet.'
  return 'Based on ' + mod.name + ': ' + (mod.priceIn == null ? '—' : fmtUsd(mod.priceIn)) + ' in · ' + (mod.priceOut == null ? '—' : fmtUsd(mod.priceOut)) + ' out per million tokens.'
}

function updateCalcResult() {
  const total = document.getElementById('calcTotal')
  const per = document.getElementById('calcPer')
  const basis = document.getElementById('calcBasis')
  if (!total) return
  const v = calcValues()
  /* Without a priced model there is no estimate to print — a dash, not $0. */
  total.textContent = v.mod ? fmtUsd(v.total, v.total < 1 ? 3 : 2) : '—'
  per.textContent = v.mod ? fmtUsd(v.per, 5) + ' per request' : 'no price recorded'
  if (basis) basis.textContent = calcBasisText(v.mod)
}

function viewStudio() {
  const c = calcValues()
  const modelOptions = state.models.map((m) => m.name)
  /* Only models whose price the Hub actually records can be costed. */
  const priced = state.models.filter((m) => m.priceIn > 0 || m.priceOut > 0)
  const rows = state.aliases
    .map((a) => {
      const editing = ui.aliasEditing === a.alias
      return `<div class="alias-row">
        <span class="alias-name">${esc(a.alias)}</span>
        <span class="alias-arrow" data-s="color:var(--muted-2)">${icon('arrowRight', 14)}</span>
        <span class="alias-target" data-s="min-width:0">${editing
          ? `<select class="select" id="aliasEditTarget" data-s="height:30px" aria-label="Target for ${esc(a.alias)}">${modelOptions.map((n) => `<option value="${esc(n)}"${n === ui.aliasEditTarget ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`
          : `<span class="chip accent">${esc(a.target)}</span>`}</span>
        <span class="alias-why">${esc(a.why)}</span>
        <span class="row" data-s="gap:2px;justify-content:flex-end">${editing
          ? `<button type="button" class="row-icon-btn" aria-label="Save alias" data-act="alias-save" data-alias="${esc(a.alias)}">${icon('check', 15)}</button><button type="button" class="row-icon-btn" aria-label="Cancel editing" data-act="alias-cancel">${icon('x', 15)}</button>`
          : `<button type="button" class="row-icon-btn tip" data-tip="Edit target" aria-label="Edit ${esc(a.alias)}" data-act="alias-edit" data-alias="${esc(a.alias)}">${icon('pencil', 14)}</button>`}</span>
      </div>`
    })
    .join('')
  const addingRow = ui.aliasAdding
    ? `<div class="alias-row" data-s="background:var(--surface-2)">
        <span class="alias-target" data-s="grid-column:1"><input class="input" id="aliasNewName" placeholder="Alias name" aria-label="New alias name" value="${esc(ui.aliasNewName)}" data-s="height:30px"></span>
        <span class="alias-arrow" data-s="color:var(--muted-2)">${icon('arrowRight', 14)}</span>
        <span class="alias-target" data-s="min-width:0"><select class="select" id="aliasNewTarget" data-s="height:30px" aria-label="New alias target"><option value="">Choose a model…</option>${modelOptions.map((n) => `<option value="${esc(n)}"${n === ui.aliasNewTarget ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></span>
        <span class="alias-why">Custom aliases route to the chosen model; the alias table always shows both names.</span>
        <span class="row" data-s="gap:2px;justify-content:flex-end"><button type="button" class="row-icon-btn" aria-label="Save new alias" data-act="alias-add-save">${icon('check', 15)}</button><button type="button" class="row-icon-btn" aria-label="Cancel new alias" data-act="alias-add-cancel">${icon('x', 15)}</button></span>
      </div>`
    : ''
  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Improve</div><h1 class="page-title">Model Studio</h1>
      <p class="page-sub">How a requested name becomes a real model, and what each model costs. Aliases keep clients stable while targets change.</p></div>
      <div class="head-actions"><button type="button" class="btn" data-act="go" data-page="routing">${icon('branch', 15)} Route tester</button>
      <button type="button" class="btn btn-primary" data-act="alias-new">${icon('plus', 15)} New alias</button></div></div>
    <div class="two-col">
      <section class="panel" aria-label="Alias table">
        ${panelHead('Aliases', 'The name a client sends is kept apart from the model that answers.')}
        <div>${rows}${addingRow}</div>
        <div class="panel-foot"><span>${state.aliases.length} alias${state.aliases.length === 1 ? '' : 'es'} · each alias resolves before a request is routed</span><span class="sim-note">${icon('info', 11)} Live data</span></div>
      </section>
      <div class="stack">
        <section class="panel" aria-label="Cost calculator">
          ${panelHead('Cost calculator', 'Estimate a request bill from list prices')}
          <div class="panel-body">
            <div class="form-stack">
              <div class="field"><label for="calcModel">Model</label>${priced.length
                ? `<select id="calcModel" class="select">${priced.map((m) => `<option value="${esc(m.name)}"${ui.calcModel === m.name ? ' selected' : ''}>${esc(m.name)} — ${m.priceIn == null ? '—' : fmtUsd(m.priceIn)} / ${m.priceOut == null ? '—' : fmtUsd(m.priceOut)}</option>`).join('')}</select>`
                : `<span class="help">No model has a recorded price yet — add a provider and approve a model first.</span>`}</div>
              <div class="calc-grid">
                <div class="field"><label for="calcIn">Input tokens / request</label><input id="calcIn" class="input" type="number" min="0" value="${esc(ui.calcIn)}"></div>
                <div class="field"><label for="calcOut">Output tokens</label><input id="calcOut" class="input" type="number" min="0" value="${esc(ui.calcOut)}"></div>
              </div>
              <div class="field"><label for="calcReq">Requests</label><input id="calcReq" class="input" type="number" min="0" value="${esc(ui.calcReq)}"></div>
            </div>
            <div class="calc-result"><b id="calcTotal">${c.mod ? fmtUsd(c.total, c.total < 1 ? 3 : 2) : '—'}</b><span class="help">estimated total<br><span id="calcPer">${c.mod ? fmtUsd(c.per, 5) + ' per request' : 'no price recorded'}</span></span></div>
            <div class="help" id="calcBasis" data-s="margin-top:8px">${esc(calcBasisText(c.mod))}</div>
          </div>
        </section>
      </div>
    </div>
    <section class="panel" data-s="margin-top:16px" aria-label="About aliases">
      <div class="panel-body row-between wrap" data-s="gap:16px">
        <div data-s="min-width:0;flex:1 1 340px"><div class="drawer-section-title"><span>Requested vs answered</span>${icon('layers', 15)}</div>
          <div class="drawer-section-sub" data-s="margin-top:6px">${state.aliases.length ? `A client can ask for <span class="chip">${esc(state.aliases[0].alias)}</span>.` : 'A client asks for a model name or an alias.'} The activity log records what was requested and the model that actually ran as separate columns, so a request is never mistaken for the model that answered it.</div></div>
        <button type="button" class="btn btn-sm" data-act="go" data-page="activity">See it in the activity log ${icon('arrowRight', 13)}</button>
      </div>
    </section>
  </div>`
}

/* -------------------------------------------------------- quality view -- */

function viewQuality() {
  const runs = state.evals
  /* Only runs the Hub actually scored take part in the averages; a run with no
     score stays a dash instead of pulling the number to zero. */
  const scored = runs.filter((r) => r.score != null)
  const avg = scored.length ? scored.reduce((s, r) => s + r.score, 0) / scored.length : null
  const best = scored.length ? scored.slice().sort((a, b) => b.score - a.score)[0] : null
  const rows = runs
    .map(
      (r) => `<tr class="clickable" data-act="open-model" data-name="${esc(r.model)}"><td class="cell-mono">${esc(r.at)}</td><td>${esc(r.suite)}</td>
      <td><span class="mono" data-s="font-size:var(--fs-caption)">${esc(r.model)}</span></td>
      <td><span class="score">${r.score == null ? '—' : r.score}<span class="score-bar"><i data-s="width:${r.score == null ? 0 : r.score}%"></i></span></span></td>
      <td class="cell-mono" data-s="text-align:right">${r.cases == null ? '—' : r.cases}</td><td class="cell-mono" data-s="text-align:right">${r.cost == null ? '—' : fmtUsd(r.cost)}</td>
      <td>${r.state === 'running' ? `<span class="pill muted">${icon('refresh', 11, 'spin')} Running</span>` : pill(r.state === 'done' ? 'ok' : 'muted', esc(r.state === 'done' ? 'Done' : r.state || 'Unknown'))}</td></tr>`,
    )
    .join('')
  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Improve</div><h1 class="page-title">Quality Lab</h1>
      <p class="page-sub">Evaluation runs that tell you what a cheaper model would cost you. Scores come from the runs this Hub recorded.</p></div>
      <div class="head-actions"><button type="button" class="btn btn-primary" data-act="open-eval">${icon('flask', 15)} Run evaluation</button></div></div>
    <div class="panel kpi-strip">
      <div class="kpi"><span class="kpi-label">Evaluation runs</span><div class="kpi-value">${runs.length}</div><div class="kpi-meta">across ${D.evalSuites.length} suites</div></div>
      <div class="kpi"><span class="kpi-label">Average score</span><div class="kpi-value">${avg == null ? '—' : avg.toFixed(1)}</div><div class="kpi-meta">${scored.length ? 'average of ' + scored.length + ' scored run' + (scored.length === 1 ? '' : 's') : 'nothing scored yet'}</div></div>
      <div class="kpi"><span class="kpi-label">Best run</span><div class="kpi-value">${best ? best.score : '—'}<small>/100</small></div><div class="kpi-meta">${best ? esc(best.model) : '—'}</div></div>
      <div class="kpi"><span class="kpi-label">Models compared</span><div class="kpi-value">${new Set(runs.map((r) => r.model)).size}</div><div class="kpi-meta">across the runs listed</div></div>
    </div>
    <section class="panel" aria-label="Evaluation runs">
      ${panelHead('Evaluation runs', 'Newest first · select a row to inspect the model')}
      <div class="table-wrap"><table class="table" data-s="min-width:720px"><thead><tr><th>When</th><th>Suite</th><th>Model</th><th data-s="width:170px">Score</th><th data-s="text-align:right">Cases</th><th data-s="text-align:right">Cost</th><th>State</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${runs.length === 0 ? emptyHtml('flask', 'No evaluation runs yet', 'Run a suite to compare a cheaper model against the one you use today.', `<button type="button" class="btn btn-sm btn-primary" data-act="open-eval">Run evaluation</button>`) : ''}
      <div class="panel-foot"><span>Scores are percentages of passed cases, as recorded by this Hub.</span><span class="sim-note">${icon('info', 11)} Live data</span></div>
    </section>
  </div>`
}

/* --------------------------------------------------------- access view -- */

function rtCeilingHtml(spend, rangeLabel) {
  const r = state.routing
  const ceiling = Number(r.ceiling) || 0
  const ceilingPct = ceiling > 0 ? Math.min(100, Math.round((spend / ceiling) * 100)) : 0
  return `<section class="panel" data-s="margin-bottom:16px" aria-label="Monthly paid ceiling">
    ${panelHead('Monthly paid ceiling', 'Paid routes stay locked while this is $0', `<span class="chip">${ceiling > 0 ? fmtUsd(ceiling) + ' / month' : 'No ceiling set'}</span>`)}
    <div class="panel-pad">
      <div class="rt-editor-grid" data-s="margin-bottom:14px">
        <div class="field"><label for="accessCeiling">Ceiling (USD per month)</label>
          <input id="accessCeiling" class="input num mono" inputmode="decimal" placeholder="0" value="${ceiling || ''}">
          <span class="help">0 locks every paid route. Local and free tiers keep working.</span></div>
        <div class="field"><label>Spend in this range</label>
          <div data-s="height:40px;display:flex;align-items:center;font-size:var(--fs-subhead);font-weight:800">${fmtUsd(spend)}</div>
          <span class="help">${esc(rangeLabel)} · live usage table</span></div>
      </div>
      <div class="row-between" data-s="margin-bottom:6px"><span class="usage-total-label">Ceiling used</span><span class="cell-mono">${ceiling > 0 ? ceilingPct + '%' : 'Locked'}</span></div>
      <div class="meter${ceilingPct > 80 ? ' warn' : ''}"><i data-s="width:${ceiling > 0 ? Math.max(2, ceilingPct) : 0}%"></i></div>
    </div>
    <div class="panel-foot"><span>Budgets are enforced by the gateway. Paid spend over the ceiling is refused, never silent.</span></div>
  </section>`
}

function rtAgentCapsHtml() {
  const r = state.routing
  const caps = r.caps || {}
  const labels = { none: 'Free only', limited: '+ limited-time paid', ceiling: '+ paid within ceiling' }
  const rows = r.agents
    .map((a) => {
      const cap = Number(caps[a.id]) || 0
      return `<tr>
        <td><div class="cell-main">${esc(a.name)}</div><div class="cell-sub">${esc(a.kind)} · ${a.on ? 'enabled' : 'disabled'}</div></td>
        <td><span class="chip">${esc(labels[a.paid] || 'Free only')}</span></td>
        <td data-s="text-align:right"><input class="input num mono" data-s="width:96px;text-align:right;height:32px" inputmode="decimal" placeholder="0" aria-label="Monthly cap for ${esc(a.name)}" data-cap-id="${esc(a.id)}" value="${cap || ''}"></td>
        <td class="cell-mono" data-s="text-align:right">${cap > 0 ? fmtUsd(cap) : '—'}</td>
      </tr>`
    })
    .join('')
  const clients = clientList()
  const clientRows = clients
    .slice(0, 4)
    .map(
      (c) => `<div class="setting-row"><div data-s="min-width:0"><div class="setting-row-label">${esc(c.name)}</div><div class="help">${esc(c.kind)}</div></div>${pill(c.connected ? 'ok' : 'muted', c.connected ? 'Connected' : 'Detected — not configured')}</div>`,
    )
    .join('')
  return `<div class="two-col two-col-stretch">
    <section class="panel" aria-label="Per-agent budget">
      ${panelHead('Per-agent budget', 'A monthly cap for each client, in USD')}
      <div class="table-wrap"><table class="table" data-s="min-width:480px"><thead><tr><th>Agent</th><th>Paid access</th><th data-s="text-align:right">Cap</th><th data-s="text-align:right">Monthly</th></tr></thead><tbody>${rows || `<tr><td colspan="4"><div class="help">The Hub describes no agent yet, so there is no per-agent cap to show.</div></td></tr>`}</tbody></table></div>
      <div class="panel-foot"><span>Type a cap and it is saved in the Hub. Leave it empty for no cap.</span></div>
    </section>
    <section class="panel" aria-label="Clients">
      ${panelHead('Clients', 'Who can call the gateway today', `<button type="button" class="btn btn-sm" data-act="go" data-page="clients">${icon('plus', 13)} Add client</button>`)}
      <div class="panel-pad" data-s="padding-top:6px;padding-bottom:8px">${clientRows}</div>
      <div class="panel-foot"><span>${clients.length} clients in this workspace</span><button type="button" class="link-btn" data-act="go" data-page="clients">All clients ${icon('arrowRight', 12)}</button></div>
    </section>
  </div>`
}

function viewAccess() {
  const totalBudget = state.budgets.reduce((s, b) => s + b.budget, 0)
  /* The Hub records no per-agent spend, so the workspace figure is the spend it
     measured today; a row shows its own cap and a dash for spend. */
  const totalSpent = (D.stats && D.stats.spend != null) ? D.stats.spend : null
  /* No monthly limit recorded means no percentage to show — not 0%. */
  const pct = totalBudget && totalSpent != null ? (totalSpent / totalBudget) * 100 : null
  const totalReq = state.budgets.reduce((s, b) => s + b.requests, 0)
  const rangeLabel = state.range === 'today' ? 'Today' : state.range === '7d' ? 'Last 7 days' : 'Last 30 days'
  const spend = state.models.reduce((s, m) => s + m.cost, 0) * D.rangeFactors[state.range]
  const tab = ui.accessTab || 'ceiling'
  const tabs = pageTabsHtml(
    'access',
    'Access sections',
    [
      { id: 'ceiling', label: 'Ceiling & spend', icon: 'wallet' },
      { id: 'agents', label: 'Per-agent caps', icon: 'users', count: state.routing.agents.length },
      { id: 'budgets', label: 'Budgets', icon: 'coins', count: state.budgets.length },
    ],
    tab,
  )
  const rows = state.budgets
    .map((b) => {
      const used = b.budget && b.spent != null ? (b.spent / b.budget) * 100 : 0
      const tone = used > 90 ? 'err' : used > 75 ? 'warn' : 'ok'
      return `<tr class="clickable" data-act="open-budget" data-id="${b.id}">
        <td><div class="cell-main">${esc(b.name)}</div><div class="cell-sub">${esc(b.detail)}</div></td>
        <td class="cell-mono" data-s="text-align:right">${fmtNumber(b.requests)}</td>
        <td class="cell-mono" data-s="text-align:right;color:var(--ink);font-weight:600">${b.spent == null ? '—' : fmtUsd(b.spent)}</td>
        <td class="cell-mono" data-s="text-align:right">${fmtUsd(b.budget)}</td>
        <td><div class="row" data-s="gap:8px"><div data-s="flex:1"><div class="meter${tone === 'ok' ? '' : ' ' + tone}"><i data-s="width:${used}%"></i></div></div><span class="cell-mono" data-s="min-width:34px;text-align:right">${b.spent == null ? '—' : Math.round(used) + '%'}</span></div></td>
        <td><span class="row" data-s="gap:7px">${switchBtn(b.paused === false, 'toggle-budget-paid', `data-id="${b.id}"`, (b.paused ? 'Enable' : 'Pause') + ' paid routes for ' + b.name)}<span class="cell-sub ${b.paused ? 'onoff-off' : b.paused === false ? 'onoff-on' : ''}" data-s="margin-top:0">${b.paused ? 'Paused' : b.paused === false ? 'Active' : 'Not set'}</span></span></td></tr>`
    })
    .join('')
  const summary = `<section class="panel" aria-label="Monthly budget summary">
      <div class="panel-body">
        <div class="row-between wrap" data-s="align-items:flex-end;margin-bottom:12px">
          <div><div class="usage-total-label">Spent today</div><div class="usage-total">${totalSpent == null ? '—' : fmtUsd(totalSpent)} <span data-s="font-size:var(--fs-body);color:var(--muted);font-weight:400">${totalBudget ? 'of ' + fmtUsd(totalBudget) + ' in agent caps' : '· no agent cap set'}</span></div></div>
          <div class="row" data-s="gap:22px"><div><div class="usage-total-label">Remaining</div><div class="cell-main mono" data-s="font-size:var(--fs-body)">${totalBudget ? fmtUsd(totalBudget - totalSpent) : '—'}</div></div>
          <div><div class="usage-total-label">Requests</div><div class="cell-main mono" data-s="font-size:var(--fs-body)">${fmtNumber(totalReq)}</div></div>
          ${pct == null ? pill('muted', 'No limit set') : pill(pct > 90 ? 'warn' : 'ok', Math.round(pct) + '% used')}</div>
        </div>
        <div class="meter${pct != null && pct > 85 ? ' warn' : ''}"><i data-s="width:${pct == null ? 0 : pct}%"></i></div>
        <div class="help" data-s="margin-top:8px">A paused budget stops paid routes for its clients, while free routes keep working.</div>
      </div>
    </section>`
  const budgetsPanel = `<section class="panel" aria-label="Budgets">
      ${panelHead('Budgets', 'Select a budget to change its limit or pause it')}
      <div class="table-wrap"><table class="table" data-s="min-width:760px"><thead><tr><th>Budget</th><th data-s="text-align:right">Requests</th><th data-s="text-align:right">Spent</th><th data-s="text-align:right">Limit</th><th data-s="width:160px">Usage</th><th data-s="width:96px">Paid routes</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="panel-foot"><span>Budgets are the monthly limits this Hub enforces for its clients.</span><span class="sim-note">${icon('info', 11)} Live data</span></div>
    </section>`
  let body = ''
  if (tab === 'agents') body = `${tabPanelOpen('access', 'agents')}${rtAgentCapsHtml()}</div>`
  else if (tab === 'budgets') body = `${tabPanelOpen('access', 'budgets')}${budgetsPanel}</div>`
  else body = `${tabPanelOpen('access', 'ceiling')}${rtCeilingHtml(spend, rangeLabel)}${summary}</div>`
  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Govern</div><h1 class="page-title">Access &amp; budgets</h1>
      <p class="page-sub">Who may spend, and how much. Budgets are monthly limits grouped by the clients they cover.</p></div>
      <div class="head-actions"><button type="button" class="btn" data-act="go" data-page="routing">${icon('branch', 15)} Per-agent settings</button></div></div>
    ${tabs}
    ${body}
  </div>`
}

/* --------------------------------------------------------- clients view -- */

function newClientToken() {
  const bytes = new Uint8Array(12)
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  return 'nika_ct_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function maskToken(token) {
  return token ? token.slice(0, 12) + '••••' + token.slice(-4) : ''
}

function clientList() {
  return D.clients.map((c) => {
    const override = state.connectedClients[c.id]
    const connected = override === undefined ? c.state === 'connected' : Boolean(override)
    return {
      ...c,
      state: connected ? 'connected' : 'detected',
      connected,
      token: (state.clientTokens && state.clientTokens[c.id]) || '',
      lastRequest: (state.clientLastRequest && state.clientLastRequest[c.id]) || '',
      /* Only the Hub's own record proves a client answered; a mark made in this
         console is shown as exactly that. */
      verified: override === undefined && c.state === 'connected',
      last: connected ? (override === undefined ? 'Connected — verified by a successful request' : 'Marked connected in this console') : 'Detected — not configured',
      note:
        override === true
          ? 'Marked connected in this console. A connection is verified only by a successful request.'
          : override === false
            ? 'Marked disconnected in this console. No client configuration was changed.'
            : c.note,
    }
  })
}
function clientTokenActions(c) {
  if (c.token) {
    return `<button type="button" class="btn btn-sm" data-act="client-token" data-mode="revoke" data-id="${c.id}">Revoke token</button>` +
      `<button type="button" class="btn btn-sm" data-act="client-token" data-mode="rotate" data-id="${c.id}">Rotate token</button>`
  }
  return `<button type="button" class="btn btn-sm" data-act="client-token" data-mode="create" data-id="${c.id}">Create token</button>`
}

/* Detection, registration, configuration and a verified connection are four
   different facts, so each is shown on its own instead of being folded into a
   single "connected" word. */
const LIFECYCLE_STEPS = [
  ['detected', 'Detected on this PC'],
  ['registered', 'Registered in Hub'],
  ['configured', 'Configured to this Hub'],
  ['verified', 'Verified by a request'],
]

function lifecycleChips(c) {
  const life = c.lifecycle || {}
  return LIFECYCLE_STEPS.map(
    ([key, label]) =>
      `<span class="life-step${life[key] ? ' on' : ''}" title="${esc(label)}">${esc(label.split(' ')[0])}</span>`
  ).join('')
}

function lifecycleLabel(c) {
  const life = c.lifecycle || {}
  return LIFECYCLE_STEPS.filter(([key]) => life[key])
    .map(([, label]) => label)
    .join(', ') || 'Nothing yet'
}

function clientRowHtml(c) {
  const acts = []
  if (!c.connected) acts.push(`<button type="button" class="btn btn-sm btn-primary" data-act="open-client" data-id="${c.id}">Configure</button>`)
  acts.push(`<button type="button" class="btn btn-sm" data-act="client-test" data-id="${c.id}">Test</button>`)
  acts.push(`<button type="button" class="btn btn-sm" data-act="copy-text" data-text="${GATEWAY_URL}" data-label="Endpoint copied">Copy endpoint</button>`)
  acts.push(clientTokenActions(c))
  acts.push(`<button type="button" class="btn btn-sm" data-act="client-setup" data-id="${c.id}">Setup steps</button>`)
  if (c.connected) acts.push(`<button type="button" class="btn btn-sm btn-danger" data-act="client-disconnect" data-id="${c.id}">Disconnect</button>`)
  return `<div class="client-item"><div class="client-row" data-ctx-kind="client" data-ctx-id="${c.id}">
    ${clientMarkHtml(c.name, c.connected)}
    <div class="client-main">
      <div class="client-title-line">
        <button type="button" class="client-name-btn" data-act="open-client" data-id="${c.id}">${esc(c.name)}</button>
        ${pill(c.connected ? 'ok' : 'muted', c.connected ? (c.verified ? 'Connected — verified' : 'Connected — not verified') : 'Detected — not configured')}
        <span class="client-tag">Manual setup</span>
      </div>
      <div class="client-sub">${esc(c.kind)} · ${GATEWAY_URL}</div>
      <div class="client-sub">${c.token ? `Token ${esc(maskToken(c.token))}` : 'No token yet'} · ${esc(c.last)}</div>
      <div class="client-life" aria-label="Lifecycle: ${lifecycleLabel(c)}">${lifecycleChips(c)}</div>
      <div class="client-sub">Last real request: ${esc(c.lastRequest || 'none yet')}</div>
      ${c.note ? `<div class="client-note">${esc(c.note)}</div>` : ''}
    </div>
    <div class="client-actions">${acts.join('')}</div>
  </div></div>`
}

function viewClients() {
  const clients = clientList()
  const connected = clients.filter((c) => c.connected).length
  const q = ui.clientsQuery.trim().toLowerCase()
  const rows = clients
    .filter((c) => {
      const qOk = !q || c.name.toLowerCase().includes(q) || c.kind.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)
      const fOk = ui.clientsFilter === 'all' || (ui.clientsFilter === 'connected' ? c.connected : !c.connected)
      return qOk && fOk
    })
    .sort((a, b) => {
      if (a.connected !== b.connected) return a.connected ? -1 : 1
      return a.name.localeCompare(b.name)
    })
  const body = rows.map(clientRowHtml).join('')
  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Govern</div><h1 class="page-title">Client connections</h1>
      <p class="page-sub">Apps and tools that point at this gateway. Detected clients are never connected automatically.</p></div>
      <div class="head-actions"><button type="button" class="btn" data-act="scan-clients">${icon('search', 15)} Scan for clients</button></div></div>
    <div class="filter-bar">
      <div class="input-icon">${icon('search', 15)}<input class="input" id="clientSearch" placeholder="Search clients…" aria-label="Search clients" value="${esc(ui.clientsQuery)}"></div>
      <div class="filter-chips" role="group" aria-label="Filter clients">
        <button type="button" class="filter-chip${ui.clientsFilter === 'all' ? ' on' : ''}" data-act="client-filter" data-value="all">All <span class="n">${clients.length}</span></button>
        <button type="button" class="filter-chip${ui.clientsFilter === 'connected' ? ' on' : ''}" data-act="client-filter" data-value="connected">Connected <span class="n">${connected}</span></button>
        <button type="button" class="filter-chip${ui.clientsFilter === 'detected' ? ' on' : ''}" data-act="client-filter" data-value="detected">Detected <span class="n">${clients.length - connected}</span></button>
      </div>
      <span class="result-count filter-spacer">${rows.length} of ${clients.length}</span>
    </div>
    <section class="panel" aria-label="Client connections">
      ${body}
      ${rows.length === 0 ? emptyHtml('monitor', 'No clients match', 'Try another name or clear the filter.', `<button type="button" class="btn btn-sm" data-act="clear-client-filters">Clear filters</button>`) : ''}
      <div class="panel-foot"><span>Connected means verified by a successful request. Detected means installed, not configured.</span><span class="sim-note">${icon('info', 11)} Live data</span></div>
    </section>
  </div>`
}

/* -------------------------------------------------------- security view -- */

function viewSecurity() {
  const connectedProviders = state.providers.filter((p) => p.status === 'connected').length
  const keyedModels = state.models.filter((m) => m.provider !== 'local').length
  /* Models whose provider is missing or disconnected: the only real source for
     "models without a key reference". */
  const unkeyedModels = state.models.filter((m) => {
    const p = state.providers.find((x) => x.id === m.provider)
    return !p || p.status === 'disconnected'
  }).length
  /* The label is the target model's own recorded privacy; when the Hub has not
     classified it, the row says so instead of assuming "internal". */
  const privacy = state.aliases
    .map((a) => {
      const target = state.models.find((m) => m.name === a.target)
      const local = target ? target.provider === 'local' : a.target.indexOf('local:') === 0
      const meta = target && target.privacy && PRIVACY_META[target.privacy] ? PRIVACY_META[target.privacy] : null
      return `<tr><td class="cell-mono">${esc(a.alias)}</td><td class="cell-mono">${esc(a.target)}</td><td>${meta ? pill(meta.tone, meta.label, false) : pill('muted', 'Not set', false)}</td><td>${local ? 'Stays on this machine' : target ? 'Hosted provider' : 'Not set'}</td></tr>`
    })
    .join('')
  const audit = state.audit
    .map(
      (a) => `<tr><td class="cell-mono">${esc(a.t)}</td><td>${pill(a.actor === 'Gateway' ? 'muted' : 'ok', esc(a.actor), false)}</td><td class="cell-main">${esc(a.action)}</td><td class="mono" data-s="font-size:var(--fs-caption)">${esc(a.target)}</td></tr>`,
    )
    .join('')
  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Govern</div><h1 class="page-title">Security &amp; audit</h1>
      <p class="page-sub">Key posture, privacy labels and owner changes. Keys stay in the vault and are never shown here.</p></div>
      <div class="head-actions"><button type="button" class="btn" data-act="go" data-page="settings">${icon('sliders', 15)} Settings</button></div></div>
    <div class="panel kpi-strip" data-s="margin-bottom:16px">
      <div class="kpi"><span class="kpi-label">Provider key references</span><div class="kpi-value">${connectedProviders}</div><div class="kpi-meta">all masked · none copied out</div></div>
      <div class="kpi"><span class="kpi-label">Models with a reference</span><div class="kpi-value">${keyedModels}</div><div class="kpi-meta">resolved through a connected provider</div></div>
      <div class="kpi"><span class="kpi-label">Models without one</span><div class="kpi-value">${unkeyedModels}</div><div class="kpi-meta">${unkeyedModels ? 'their provider is not connected' : 'every model resolves through a connected provider'}</div></div>
      <div class="kpi"><span class="kpi-label">Prompt logging</span><div class="kpi-value ${state.settings.logPrompts ? 'onoff-on' : 'onoff-off'}">${state.settings.logPrompts ? 'On' : 'Off'}</div><div class="kpi-meta">configured in Settings → Privacy</div></div>
    </div>
    <div class="two-col" data-s="margin-bottom:16px">
      <section class="panel" aria-label="Privacy labels">
        ${panelHead('Privacy labels', 'Which routes may carry confidential material')}
        <div class="table-wrap"><table class="table" data-s="min-width:480px"><thead><tr><th>Alias</th><th>Resolved target</th><th>Label</th><th>Provider approval</th></tr></thead><tbody>${privacy}</tbody></table></div>
        <div class="panel-foot"><span>Routing must refuse a confidential model on a provider that is not approved for it, and surface that refusal.</span></div>
      </section>
      <section class="panel" aria-label="Key handling">
        ${panelHead('Key handling', 'How credentials are treated')}
        <div class="panel-body stack">
          <div class="callout accent">${icon('shieldCheck', 16)}<span><b>Keys stay in the vault.</b> Provider keys are shown only as a masked reference and are never copied into the activity log, exports or notifications.</span></div>
          <div class="setting-row" data-s="padding-top:2px"><div><div class="setting-row-label">Require a client token</div><div class="setting-row-desc">Clients must present a token before the gateway accepts requests.</div></div>${pill(state.settings.requireKey ? 'ok' : 'warn', state.settings.requireKey ? 'Required' : 'Not required')}</div>
          <div class="setting-row"><div><div class="setting-row-label">Confidential traffic</div><div class="setting-row-desc">${state.settings.confidentialRouting === 'approved_cloud' ? 'Confidential material may use the providers you approved. Credentials still stay local-only.' : 'Confidential material stays local-only and fails closed when no local model can answer.'}</div></div>${pill(state.settings.confidentialRouting === 'approved_cloud' ? 'warn' : 'ok', state.settings.confidentialRouting === 'approved_cloud' ? 'Approved providers' : 'Local only')}</div>
          <div class="setting-row"><div><div class="setting-row-label">Telemetry</div><div class="setting-row-desc">The Hub sends no usage anywhere. Telemetry stays off and cannot be enabled.</div></div>${pill('err', 'Always off')}</div>
        </div>
      </section>
    </div>
    <section class="panel" aria-label="Audit log">
      ${panelHead('Audit log', 'Owner and gateway changes, newest first', `<span class="result-count">${state.audit.length} recorded</span>`)}
      <div class="table-wrap"><table class="table" data-s="min-width:620px"><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th></tr></thead><tbody>${audit}</tbody></table></div>
      <div class="panel-foot"><span>Resets, restarts and security-relevant changes are recorded here by the Hub.</span><span class="sim-note">${icon('info', 11)} Live data</span></div>
    </section>
  </div>`
}

/* -------------------------------------------------------- settings view -- */

const SETTINGS_NAV = [
  { id: 'general', label: 'General', icon: 'sliders' },
  { id: 'routing', label: 'Routing defaults', icon: 'branch' },
  { id: 'privacy', label: 'Privacy', icon: 'shield' },
  { id: 'appearance', label: 'Appearance', icon: 'sun' },
  { id: 'data', label: 'Data & reset', icon: 'server' },
]

function ensureSettingsDraft() {
  if (!ui.settingsDraft) {
    ui.settingsDraft = clone(state.settings)
    const secs = Number(state.settings.autoLockSeconds) || 0
    ui.settingsDraft.autoLockUnit = secs >= 60 && secs % 60 === 0 ? 'minutes' : 'seconds'
    ui.settingsDraft.autoLockValue = ui.settingsDraft.autoLockUnit === 'minutes' ? secs / 60 : secs
  }
  return ui.settingsDraft
}
function settingsDirty() {
  return Boolean(ui.settingsDraft) && JSON.stringify(ui.settingsDraft) !== JSON.stringify(state.settings)
}
function syncSettingsBar() {
  const text = document.getElementById('settingsDirtyText')
  const discard = document.getElementById('settingsDiscard')
  const save = document.getElementById('settingsSave')
  const dirty = settingsDirty()
  if (text) text.textContent = dirty ? 'Unsaved changes' : 'All changes saved'
  if (discard) discard.disabled = !dirty
  if (save) save.disabled = !dirty
}

function settingRow(label, desc, controlHtml) {
  return `<div class="setting-row"><div><div class="setting-row-label">${label}</div><div class="setting-row-desc">${desc}</div></div><div class="setting-row-control">${controlHtml}</div></div>`
}

function viewSettings() {
  const draft = ensureSettingsDraft()
  const dirty = settingsDirty()
  const connectedProviders = state.providers.filter((p) => p.status === 'connected' || p.status === 'rate_limited')
  const nav = SETTINGS_NAV.map((s) => `<button type="button" class="${ui.settingsSection === s.id ? 'on' : ''}" data-act="settings-section" data-id="${s.id}">${icon(s.icon, 15)} ${s.label}</button>`).join('')
  /* Defaults are offered from the Hub's own providers, aliases and models. A
     stored value the current list does not hold is still shown, never swapped
     for an invented one; an unset default says so. */
  const providerKnown = connectedProviders.some((p) => p.id === draft.defaultProvider)
  const providerOpts =
    (draft.defaultProvider && !providerKnown ? `<option value="${esc(draft.defaultProvider)}" selected>${esc(providerName(draft.defaultProvider))}</option>` : '') +
    (connectedProviders.map((p) => `<option value="${p.id}"${draft.defaultProvider === p.id ? ' selected' : ''}>${esc(providerName(p.id))}</option>`).join('') ||
      (draft.defaultProvider ? '' : '<option value="">No connected provider</option>'))
  const aliasOpts = state.aliases.map((a) => `<option value="${esc(a.alias)}"${draft.defaultModel === a.alias ? ' selected' : ''}>${esc(a.alias)} → ${esc(a.target)}</option>`).join('')
  const modelOpts = state.models.map((m) => `<option value="${esc(m.name)}"${draft.defaultModel === m.name ? ' selected' : ''}>${esc(m.name)}</option>`).join('')
  const defaultKnown = state.aliases.some((a) => a.alias === draft.defaultModel) || state.models.some((m) => m.name === draft.defaultModel)
  const defaultModelOpts = [
    draft.defaultModel ? (defaultKnown ? '' : `<option value="${esc(draft.defaultModel)}" selected>${esc(draft.defaultModel)}</option>`) : '<option value="">Not set</option>',
    aliasOpts ? `<optgroup label="Aliases">${aliasOpts}</optgroup>` : '',
    modelOpts ? `<optgroup label="Models">${modelOpts}</optgroup>` : '',
  ].join('')
  let body = ''

  if (ui.settingsSection === 'general') {
    body = `
      <div class="setting-section"><div class="setting-head"><div class="setting-title">Diagnostics</div><div class="setting-desc">Generate a support bundle with scrubbed secrets: provider and data-terms state, model counts, defaults and recent blocked-request eligibility. No keys, tokens or request bodies.</div></div>
        <div class="setting-row"><div><div class="setting-row-label">Diagnostic bundle</div><div class="setting-row-desc">Download nika-diagnostics.json to share for support. Build marker: rc84-diagnostics-2.</div></div><div class="setting-row-control"><button type="button" class="btn btn-sm btn-primary" data-act="diagnostics-bundle">${icon('download',13)} Generate diagnostic bundle</button></div></div>
      </div>
      <div class="setting-section"><div class="setting-head"><div class="setting-title">Gateway identity</div><div class="setting-desc">How this gateway is named on this machine.</div></div>
        ${settingRow('Gateway name', 'Shown in the workspace switcher and logs.', `<input class="input" aria-label="Gateway name" data-setting="gatewayName" value="${esc(draft.gatewayName)}">`)}
        ${settingRow('Local port', 'Clients send requests to the gateway on this port.', `<input class="input num mono" aria-label="Local port" inputmode="numeric" data-setting="port" value="${esc(draft.port)}">`)}
        ${settingRow('Gateway address', 'Base URL for clients. Copy it from the sidebar at any time.', `<span class="chip">http://127.0.0.1:${esc(draft.port || '8317')}</span><button type="button" class="btn btn-sm" data-act="copy-gateway">${icon('copy', 13)} Copy</button>`)}
      </div>
      <div class="setting-section"><div class="setting-head"><div class="setting-title">Defaults</div><div class="setting-desc">Used when a client does not name a model.</div></div>
        ${settingRow('Default provider', 'Preferred provider for unmatched traffic.', `<select class="select" aria-label="Default provider" data-setting="defaultProvider">${providerOpts}</select>`)}
        ${settingRow('Default model', 'Aliases are resolved before the request is routed.', `<select class="select" data-s="width:280px" aria-label="Default model" data-setting="defaultModel">${defaultModelOpts}</select>`)}
      </div>
      <div class="setting-section"><div class="setting-head"><div class="setting-title">Update feed</div><div class="setting-desc">Use the built-in official feed or set a custom HTTPS manifest URL.</div></div>
        <div class="setting-row"><div><div class="setting-row-label">Manifest URL</div><div class="setting-row-desc">The Hub downloads the installer only after its size and SHA-256 match the manifest.</div></div><div class="setting-row-control" data-s="min-width:min(420px,100%)"><input class="input mono" id="updateFeedUrl" aria-label="Update manifest URL" value="${esc((window.__nikaUpdateInfo && window.__nikaUpdateInfo.feed_url) || 'https://github.com/ckgefane-blip/nika-hub-base44/releases/latest/download/update-manifest.json')}" data-s="width:100%"></div></div>
        <div class="row wrap" data-s="justify-content:flex-end;margin-top:8px"><button type="button" class="btn btn-sm" data-act="update-feed-default">Use built-in feed</button><button type="button" class="btn btn-sm btn-primary" data-act="update-feed-save">Save feed URL</button></div>
      </div>
      <div class="setting-section"><div class="setting-head"><div class="setting-title">Application updates</div><div class="setting-desc">Check the official release feed and install a verified update without removing your Hub data.</div></div>
        <div class="setting-row"><div><div class="setting-row-label">Installed version</div><div class="setting-row-desc">${esc((window.__nikaUpdateInfo && window.__nikaUpdateInfo.current) || 'Checking…')}</div></div><div class="setting-row-control"><span class="chip">${esc((window.__nikaUpdateInfo && window.__nikaUpdateInfo.latest) || '—')}</span></div></div>
        <div class="setting-row"><div><div class="setting-row-label">Update status</div><div class="setting-row-desc" id="updateStatusText">${esc((window.__nikaUpdateInfo && window.__nikaUpdateInfo.message) || 'Not checked yet.')}</div></div><div class="setting-row-control"><button type="button" class="btn btn-sm" data-act="update-check">${icon('refresh',13)} Check for updates</button></div></div>
        <div class="setting-row"><div><div class="setting-row-label">Install available update</div><div class="setting-row-desc" id="updateProgressText">${esc((window.__nikaUpdateInfo && window.__nikaUpdateInfo.progress && window.__nikaUpdateInfo.progress.message) || 'No update installation in progress.')}</div></div><div class="setting-row-control"><button type="button" class="btn btn-sm btn-primary" data-act="update-apply"${window.__nikaUpdateInfo && window.__nikaUpdateInfo.status === 'update_available' ? '' : ' disabled'}>Update now</button></div></div>
      </div>
`
  } else if (ui.settingsSection === 'routing') {
    body = `<div class="setting-section"><div class="setting-head"><div class="setting-title">Request handling</div><div class="setting-desc">Timeouts, retries and streaming for every route.</div></div>
      ${settingRow('Request timeout', 'Seconds before a provider attempt is abandoned.', `<input class="input num mono" type="number" min="5" max="300" aria-label="Request timeout in seconds" data-setting="timeout" value="${draft.timeout}"><span class="help">sec</span>`)}
      ${settingRow('Retries per request', 'Extra attempts on the same provider before failover.', `<input class="input num mono" type="number" min="0" max="5" aria-label="Retries per request" data-setting="retries" value="${draft.retries}">`)}
      ${settingRow('Automatic retry', 'Retry a failed attempt on the same provider once.', switchBtn(draft.autoRetry, 'setting-toggle', 'data-key="autoRetry"', 'Automatic retry'))}
      ${settingRow('Stream responses', 'Stream tokens to the client as they arrive, when the client asks for it.', switchBtn(draft.streaming, 'setting-toggle', 'data-key="streaming"', 'Stream responses'))}
      <div class="callout" data-s="margin-top:10px">${icon('info', 15)}<span>Failover behaviour lives on the <button type="button" class="link-accent" data-act="go" data-page="routing">Routing</button> page.</span></div>
    </div>`
  } else if (ui.settingsSection === 'privacy') {
    body = `<div class="setting-section"><div class="setting-head"><div class="setting-title">Privacy</div><div class="setting-desc">What the gateway keeps, and what it never does.</div></div>
      ${settingRow('Log prompt content', 'Off by default. While it is off, prompt text is never written to the activity log.', switchBtn(draft.logPrompts, 'setting-toggle', 'data-key="logPrompts"', 'Log prompt content'))}
      ${settingRow('Require a client token', 'Reject requests that do not present a valid client token.', switchBtn(draft.requireKey, 'setting-toggle', 'data-key="requireKey"', 'Require a client token'))}
      ${settingRow('Confidential traffic', 'Confidential material (personal, financial, health) is local-only and fails closed without a local model. Allowing it sends that material to the providers you approved; credentials (restricted) always stay local.', segHtml(draft.confidentialRouting === 'approved_cloud' ? 'approved_cloud' : 'local_only', [{ value: 'local_only', label: 'Local only' }, { value: 'approved_cloud', label: 'Approved providers' }], 'setting-seg', 'Confidential traffic', 'confidentialRouting'))}
      ${settingRow('Activity retention', 'How long request records are kept on this machine.', `<select class="select" aria-label="Activity retention" data-setting="retention">${['7 days', '30 days', '90 days', 'Until deleted'].map((o) => `<option value="${o}"${draft.retention === o ? ' selected' : ''}>${o}</option>`).join('')}</select>`)}
      ${settingRow('Auto-lock after inactivity', 'Close the owner account session when there is no activity for this long. 0 = off. You get a warning before it locks; password or Windows Hello unlocks.', `<input class="input num mono" type="number" min="0" aria-label="Auto-lock value" data-setting="autoLockValue" value="${draft.autoLockValue}"><select class="select" aria-label="Auto-lock unit" data-setting="autoLockUnit">${[['seconds','seconds'],['minutes','minutes']].map(([v,l])=>`<option value="${v}"${draft.autoLockUnit===v?' selected':''}>${l}</option>`).join('')}</select>`)}
      ${settingRow('Telemetry', 'This build never contacts a network. Telemetry stays off and cannot be enabled.', pill('err', 'Always off'))}
    </div>`
  } else if (ui.settingsSection === 'appearance') {
    body = `<div class="setting-section"><div class="setting-head"><div class="setting-title">Appearance</div><div class="setting-desc">Theme preference applies immediately and is remembered in this browser.</div></div>
      ${settingRow('Theme', 'System follows your operating system setting.', segHtml(state.theme, [{ value: 'light', label: 'Light', icon: 'sun' }, { value: 'dark', label: 'Dark', icon: 'moon' }, { value: 'system', label: 'System', icon: 'monitor' }], 'settings-theme', 'Theme'))}
      ${settingRow('Language', 'Interface language. Russian is fully translated; other languages fall back to English.', `<select class=\"select\" aria-label=\"Language\" data-setting=\"language\">${['English', 'Русский', 'Español', 'Français', 'Deutsch', 'Português (Brasil)', '中文（简体）', 'Yorùbá'].map((l) => `<option value=\"${l}\"${draft.language === l ? ' selected' : ''}>${l}</option>`).join('')}</select>`)}
    </div>
    <div class="setting-section"><div class="setting-head"><div class="setting-title">Preview</div><div class="setting-desc">A quick look at how semantic colours resolve in the current theme.</div></div>
      <div class="row wrap" data-s="gap:8px">${pill('ok', 'Connected')}${pill('warn', 'Rate limited')}${pill('err', 'Failed')}${pill('muted', 'Not connected')}<button type="button" class="btn btn-sm btn-primary">Primary action</button><button type="button" class="btn btn-sm">Secondary</button></div>
    </div>`
  } else {
    body = `<div class="setting-section"><div class="setting-head"><div class="setting-title">Data source</div><div class="setting-desc">Every record on screen is read from this Hub's own database. Only interface preferences are kept in this browser.</div></div>
      ${settingRow('Export interface preferences', 'Download the preferences this browser remembers. The file contains no Hub records.', `<button type="button" class="btn btn-sm" data-act="export-state">${icon('download', 13)} Export JSON</button>`)}
      ${settingRow('Stored in this browser', 'Theme, navigation groups and the profile picture. Records stay in the Hub.', pill('muted', 'Local storage'))}
    </div>
    <div class="setting-section"><div class="setting-head"><div class="setting-title" data-s="color:var(--danger)">Reset and removal</div><div class="setting-desc">Resetting clears this browser's interface preferences. Records in the Hub are untouched.</div></div>
      ${settingRow('Reset preferences', 'Theme, navigation groups and the profile picture return to their defaults. Records in the Hub are untouched.', `<button type="button" class="btn btn-sm btn-danger" data-act="reset-demo">${icon('undo', 13)} Reset preferences</button>`)}
    </div>`
  }

  return `<div class="page">
    <div class="page-head"><div><div class="page-eyebrow">Workspace</div><h1 class="page-title">Settings</h1>
      <p class="page-sub">Gateway behaviour, defaults and the preferences this browser remembers.</p></div>
      <div class="head-actions"><div class="savebar"><span class="help" id="settingsDirtyText" data-s="margin-right:4px">${dirty ? 'Unsaved changes' : 'All changes saved'}</span>
        <button type="button" class="btn btn-sm" id="settingsDiscard" data-act="settings-discard"${dirty ? '' : ' disabled'}>Discard</button>
        <button type="button" class="btn btn-sm btn-primary" id="settingsSave" data-act="settings-save"${dirty ? '' : ' disabled'}>${icon('save', 13)} Save changes</button></div></div></div>
    <div class="settings-layout">
      <nav class="settings-nav" aria-label="Settings sections">${nav}</nav>
      <section class="panel settings-panel" aria-label="${ui.settingsSection} settings">${body}</section>
    </div>
  </div>`
}
