/* --------------------------------------------------------------- drawers -- */

function drawerScrim() {
  return `<div class="drawer-scrim" data-act="close-drawer"></div>`
}

function closeBtn(act, label) {
  return `<button type="button" class="icon-btn" aria-label="${esc(label)}" data-act="${act}">${icon('x', 18)}</button>`
}

function providerDrawerHtml() {
  const d = ui.drawer
  const p = state.providers.find((x) => x.id === d.id)
  if (!p) return `<div class="drawer-scrim" data-act="close-drawer"></div><aside class="drawer" role="dialog" aria-modal="true" aria-label="Provider details"><div class="drawer-head"><div class="drawer-title">Provider not found</div>${closeBtn('close-drawer', 'Close')}</div><div class="drawer-body"><div class="empty-d">This provider is no longer in the active list.</div></div></aside>`
  const cat = catalogOf(p.id)
  const models = state.models.filter((m) => m.provider === p.id)
  const activeModels = models.filter((m) => m.requests > 0).slice().sort((a, b) => b.requests - a.requests)
  const aliases = state.aliases.filter((a) => models.some((m) => m.name === a.target))
  const tab = ui.providerTab || 'overview'
  let body = ''

  if (tab === 'overview') {
    let callout
    if (p.status === 'rate_limited') callout = `<div class="callout warn">${icon('alert', 15)}<span><b>Limited right now.</b> ${esc(p.note)}</span></div>`
    else if (p.status === 'connection_pending') callout = `<div class="callout" data-s="background:var(--surface-2)">${icon('clock', 15)}<span><b>Waiting for verification.</b> ${esc(p.note)}</span></div>`
    else if (p.status === 'connected') callout = `<div class="callout accent">${icon('checkCircle', 15)}<span><b>Connected.</b> ${esc(p.note)}</span></div>`
    else callout = `<div class="callout">${icon('info', 15)}<span><b>Not connected.</b> ${esc(p.note || 'Connect this provider to make its models reachable.')}</span></div>`
    const result = ui.providerTestResult
      ? `<div class="test-result ${ui.providerTestResult.ok ? 'ok' : 'err'}">${icon(ui.providerTestResult.ok ? 'checkCircle' : 'alertCircle', 14)}${esc(ui.providerTestResult.text)}</div>`
      : ''
    const traffic = activeModels.length
      ? `<div data-s="border:1px solid var(--line);border-radius:10px;overflow:hidden;margin-top:9px">${activeModels
          .map(
            (m) => `<button type="button" data-s="display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:9px 11px;border-top:1px solid var(--line);text-align:left" data-act="open-model" data-name="${esc(m.name)}">
            <span data-s="min-width:0"><span class="cell-main mono" data-s="display:block">${esc(m.name)}</span><span class="cell-sub">${fmtNumber(m.requests)} requests · ${fmtTokens(m.tokens)} tokens</span></span><span class="cell-mono">${fmtUsd(m.cost)}</span></button>`,
          )
          .join('')}</div>`
      : `<div class="help" data-s="margin-top:6px">No requests routed through this provider today.</div>`
    body = `${callout}
      <div class="kv-grid">
        <div class="kv"><label>Status</label><b>${statusPill(p.status, true)}</b><span>Last checked ${esc(p.checked)}</span></div>
        <div class="kv"><label>p50 latency</label><b>${p.latency != null ? p.latency + ' ms' : '—'}</b><span>Last successful response</span></div>
        <div class="kv"><label>Quota used</label><b>${p.quotaUsed == null ? '—' : (Math.round(p.quotaUsed * 10) / 10).toFixed(1) + '%'}</b><span>${esc(p.quotaLabel)}</span></div>
        <div class="kv"><label>Models reachable</label><b>${models.length}</b><span>${activeModels.length} with traffic today</span></div>
      </div>
      <div><div class="drawer-section-title"><span>Connection check</span><span class="sim-note">${icon('info', 11)} Live data</span></div>
        <div class="drawer-section-sub">The Hub probes this provider with a short request and records the measured result.</div>
        <button type="button" class="btn btn-sm" data-s="margin-top:10px" data-act="test-provider"${ui.providerTesting ? ' disabled' : ''}>${icon('refresh', 13, ui.providerTesting ? 'spin' : '')} ${ui.providerTesting ? 'Testing…' : 'Test connection'}</button>${result}</div>
      <div><div class="drawer-section-title"><span>Recent traffic</span><button type="button" class="link-btn" data-act="go" data-page="activity">Activity ${icon('arrowUpRight', 12)}</button></div>${traffic}</div>
      ${aliases.length ? `<div><div class="drawer-section-title"><span>Aliases pointing here</span></div><div class="row wrap" data-s="gap:5px;margin-top:8px">${aliases.map((a) => `<span class="chip accent">${esc(a.alias)} → ${esc(a.target)}</span>`).join('')}</div></div>` : ''}`
  } else if (tab === 'models') {
    body = `<div class="drawer-section-sub">Models the gateway can route to through ${esc(cat.name)}. Select one to inspect its pricing and usage.</div>
      ${models.length
        ? `<div data-s="border:1px solid var(--line);border-radius:10px;overflow:hidden">${models
            .map(
              (m) => `<button type="button" data-s="display:flex;align-items:center;gap:10px;width:100%;padding:10px 11px;border-top:1px solid var(--line);text-align:left" data-act="open-model" data-name="${esc(m.name)}">
              <span data-s="min-width:0;flex:1"><span class="cell-main mono" data-s="display:block">${esc(m.name)}</span><span class="cell-sub">${contextText(m.context)} context · ${priceText(m.priceIn)} / ${priceText(m.priceOut)} per 1M · ${m.latency != null ? m.latency + ' ms' : '—'}</span>
              ${m.aliases.length ? `<span data-s="display:flex;gap:4px;margin-top:5px;flex-wrap:wrap">${m.aliases.map((a) => `<span class="chip accent">${esc(a)}</span>`).join('')}</span>` : ''}</span>${icon('chevronRight', 15)}</button>`,
            )
            .join('')}</div>`
        : emptyHtml('layers', 'No models added yet', 'This provider has no models in the gateway yet. Reconnect it and choose models from its catalogue.', `<button type="button" class="btn btn-sm btn-primary" data-act="open-connect">${icon('plus', 13)} Add models</button>`)}
      <div class="callout">${icon('info', 15)}<span>Nothing is added to your list automatically. Models enter the gateway only when you approve them.</span></div>`
  } else {
    body = `<div class="callout" data-s="background:var(--surface-2)">${icon('info', 15)}<span><b>Key handling.</b> The key is stored masked in the Hub vault and is never shown again by this page.</span></div>
      <div class="kv-grid">
        <div class="kv"><label>Key reference</label><b class="small">•••• masked</b><span>Stored in the Hub vault</span></div>
        <div class="kv"><label>Base URL</label><b class="small">—</b><span>The Hub does not store this provider's base URL</span></div>
        <div class="kv"><label>Plan</label><b data-s="font-size:var(--fs-body)">${esc(p.quotaLabel)}</b><span>${p.quotaUsed == null ? 'allowance not measured' : p.quotaUsed + '% of allowance used'}</span></div>
        <div class="kv"><label>Key page</label><b class="small">${cat.keyUrl ? esc(cat.keyUrl) : '—'}</b><span>${cat.keyUrl ? 'Where this provider issues keys' : 'No key page recorded'}</span></div>
      </div>
      ${(() => {
        const t = p.terms || { approved: !!p.termsApproved }
        const approvedCloud = state.settings && state.settings.confidentialRouting === 'approved_cloud'
        const termsPill = t.approved
          ? pill('ok', 'Data terms approved for internal material')
          : t.needsReconfirm
            ? pill('warn', 'Data terms · re-confirm needed — endpoint changed')
            : pill('warn', 'Data terms not approved · public material only')
        const confPill = approvedCloud && t.approved
          ? pill('muted', 'Confidential · approved cloud allowed', false)
          : pill('muted', 'Confidential · local only', false)
        const busy = ui.termsBusy === p.id
        return `<div><div class="drawer-section-title"><span>Allowed uses</span></div><div class="row wrap" data-s="gap:6px;margin-top:8px">${termsPill}${p.status === 'connected' ? pill('muted', 'Failover approved', false) : ''}${confPill}</div>
        <div class="drawer-section-sub" data-s="margin-top:8px">${approvedCloud
          ? 'Confidential material may use a local model or a provider you approved for data terms; restricted material is always local only.'
          : 'Confidential and restricted material is never sent to a hosted provider. Routing refuses it unless a local route is available.'}</div></div>
      <div><div class="drawer-section-title"><span>Data terms</span></div>
        <div class="drawer-section-sub" data-s="margin-top:6px">${t.approved
          ? 'You approved this provider for internal material' + (t.approvedAt ? ' on ' + esc(String(t.approvedAt).slice(0, 10)) : '') + '. Internal requests may use it; public requests always may.'
          : t.needsReconfirm
            ? 'This provider\'s endpoint (base URL) changed, so its earlier approval was suspended. It receives public material only until you re-confirm.'
            : 'Not approved. This provider receives public material only; internal requests are refused until you approve it.'}${t.notes ? ' ' + esc(t.notes) : ''}</div>
        <div class="row wrap" data-s="gap:8px;margin-top:10px">${t.approved
          ? `<button type="button" class="btn btn-sm btn-danger" data-act="terms-withdraw" data-id="${p.id}"${busy ? ' disabled' : ''}>${icon('shield', 13)} ${busy ? 'Withdrawing…' : 'Withdraw approval'}</button>`
          : `<button type="button" class="btn btn-sm btn-primary" data-act="terms-approve" data-id="${p.id}"${busy ? ' disabled' : ''}>${icon('checkCircle', 13)} ${busy ? 'Approving…' : 'Approve for internal material'}</button>`}</div></div>`
      })()}
      <hr class="divider">
      <div><div class="drawer-section-title" data-s="color:var(--danger)"><span>Disconnect</span></div>
        <div class="drawer-section-sub">Removes this provider from active routing. Its models stay in the list but cannot be reached until you reconnect.</div>
        <button type="button" class="btn btn-sm btn-danger" data-s="margin-top:10px" data-act="disconnect-provider" data-id="${p.id}"${p.status === 'disconnected' ? ' disabled' : ''}>${icon('power', 13)} ${p.status === 'disconnected' ? 'Disconnected' : 'Disconnect provider'}</button></div>`
  }

  return `${drawerScrim()}<aside class="drawer" role="dialog" aria-modal="true" aria-label="${esc(cat.name)} details">
    <div class="drawer-head">${pm(p.id, 'lg')}
      <div data-s="min-width:0;flex:1"><div class="drawer-title">${esc(cat.name)}</div><div class="drawer-sub">${esc(cat.subtitle)} · ${models.length} model${models.length === 1 ? '' : 's'}</div><div data-s="margin-top:7px">${statusPill(p.status)}</div></div>
      ${closeBtn('close-drawer', 'Close provider details')}
    </div>
    <div class="drawer-tabs" role="tablist" aria-label="Provider sections">
      <button type="button" role="tab" aria-selected="${tab === 'overview'}" class="drawer-tab${tab === 'overview' ? ' on' : ''}" data-act="provider-tab" data-tab="overview">Overview</button>
      <button type="button" role="tab" aria-selected="${tab === 'models'}" class="drawer-tab${tab === 'models' ? ' on' : ''}" data-act="provider-tab" data-tab="models">Models <span data-s="color:var(--muted-2)">${models.length}</span></button>
      <button type="button" role="tab" aria-selected="${tab === 'configuration'}" class="drawer-tab${tab === 'configuration' ? ' on' : ''}" data-act="provider-tab" data-tab="configuration">Configuration</button>
    </div>
    <div class="drawer-body">${body}</div>
    <div class="drawer-foot"><span class="sim-note">${icon('info', 11)} Live data</span><span class="spacer"></span>
      <button type="button" class="btn btn-sm" data-act="close-drawer">Close</button>
      <button type="button" class="btn btn-sm btn-primary" data-act="test-provider"${ui.providerTesting ? ' disabled' : ''}>${icon('refresh', 13, ui.providerTesting ? 'spin' : '')} ${ui.providerTesting ? 'Testing…' : 'Test connection'}</button></div>
  </aside>`
}

/* A model is verified only when a real request through it was answered. A
   stored key, a provider listing or a successful health probe is not a
   connection: those leave the model Connection pending. */
function modelVerify(m) {
  const health = m.health || 'unknown'
  if (health === 'green' && m.healthProof === 'inference')
    return { label: 'Verified', note: 'A real request was answered by this model' }
  if (health === 'red') return { label: 'Failing', note: 'The last request through it failed' }
  if (health === 'yellow') return { label: 'Connection pending', note: 'Listed by the provider — no request has answered yet' }
  return { label: 'Connection pending', note: 'No request has answered through it yet' }
}

function modelDrawerHtml() {
  const m = state.models.find((x) => x.name === ui.drawer.name)
  if (!m) return `${drawerScrim()}<aside class="drawer" role="dialog" aria-modal="true" aria-label="Model details"><div class="drawer-head"><div class="drawer-title">Model not found</div>${closeBtn('close-drawer', 'Close')}</div><div class="drawer-body"><div class="empty-d">This model is not in the gateway list.</div></div></aside>`
  const provider = state.providers.find((p) => p.id === m.provider)
  const rules = state.rules.filter((r) => r.target === m.name || r.fallback === m.name)
  const totalRequests = state.models.reduce((s, x) => s + x.requests, 0) || 1
  const routing = rules.length
    ? `<div data-s="border:1px solid var(--line);border-radius:10px;overflow:hidden;margin-top:9px">${rules
        .map(
          (r) => `<button type="button" data-s="display:flex;align-items:center;gap:9px;width:100%;padding:9px 11px;border-top:1px solid var(--line);text-align:left" data-act="open-rule" data-id="${r.id}">${icon('branch', 14)}<span data-s="min-width:0;flex:1"><span class="cell-main" data-s="display:block">${esc(r.name)}</span><span class="cell-sub">${r.target === m.name ? 'Primary target' : 'Failover target'} · ${esc(r.cond)}</span></span>${pill(r.on ? 'ok' : 'err', r.on ? 'Active' : 'Paused')}</button>`,
        )
        .join('')}</div>`
    : `<div class="drawer-section-sub" data-s="margin-top:6px">No rule targets this model yet. Use “Use in a route” to create one.</div>`
  return `${drawerScrim()}<aside class="drawer" role="dialog" aria-modal="true" aria-label="${esc(m.name)} details">
    <div class="drawer-head">${pm(m.provider, 'lg')}
      <div data-s="min-width:0;flex:1"><div class="drawer-title mono">${esc(m.name)}</div><div class="drawer-sub">${esc(providerName(m.provider))} · ${contextText(m.context)} context</div>
      <div class="row wrap" data-s="gap:5px;margin-top:7px">${m.aliases.map((a) => `<span class="chip accent">${esc(a)}</span>`).join('')}${provider ? statusPill(provider.status, true) : ''}</div></div>
      ${closeBtn('close-drawer', 'Close model details')}
    </div>
    <div class="drawer-body">
      <div class="kv-grid">
        <div class="kv"><label>Requests today</label><b>${m.requests ? fmtNumber(m.requests) : '0'}</b><span>${Math.round((m.requests / totalRequests) * 100)}% of gateway traffic</span></div>
        <div class="kv"><label>Spend today</label><b>${fmtUsd(m.cost)}</b><span>${fmtTokens(m.tokens)} tokens</span></div>
        <div class="kv"><label>Input price</label><b>${priceText(m.priceIn)}</b><span>per million tokens</span></div>
        <div class="kv"><label>Output price</label><b>${priceText(m.priceOut)}</b><span>per million tokens</span></div>
        <div class="kv"><label>p50 latency</label><b>${m.latency != null ? m.latency + ' ms' : '—'}</b><span>${provider && provider.status === 'rate_limited' ? 'Provider is rate limiting' : 'Last measured'}</span></div>
        <div class="kv"><label>Context window</label><b>${contextText(m.context)}</b><span>${m.context == null ? 'not recorded' : fmtNumber(m.context) + ' tokens'}</span></div>
        <div class="kv"><label>Verification</label><b data-s="font-size:var(--fs-body)">${modelVerify(m).label}</b><span>${modelVerify(m).note}</span></div>
      </div>
      <div><div class="drawer-section-title"><span>Routing</span><button type="button" class="link-btn" data-act="go" data-page="routing">All rules ${icon('arrowUpRight', 12)}</button></div>${routing}</div>
      <div><div class="drawer-section-title"><span>Reachable through</span></div><div class="row wrap" data-s="gap:6px;margin-top:8px"><button type="button" class="btn btn-sm" data-act="open-provider" data-id="${m.provider}">${pm(m.provider, 'sm')} ${esc(providerName(m.provider))}</button>${provider ? statusPill(provider.status) : ''}</div>
        ${provider && provider.status !== 'connected' ? `<div class="callout warn" data-s="margin-top:10px">${icon('alert', 15)}<span>This provider is ${esc(statusMeta(provider.status).label.toLowerCase())}. Requests targeting this model may fail over or be refused.</span></div>` : ''}</div>
      <div class="callout">${icon('info', 15)}<span>Prices come from this model's record; latency and usage are measured by the Hub.</span></div>
    </div>
    <div class="drawer-foot"><button type="button" class="btn btn-sm" data-act="close-drawer">Close</button><span class="spacer"></span>
      <button type="button" class="btn btn-sm" data-act="go" data-page="quality">${icon('flask', 13)} Quality Lab</button>
      <button type="button" class="btn btn-sm btn-primary" data-act="use-model-route" data-name="${esc(m.name)}">${icon('branch', 13)} Use in a route</button></div>
  </aside>`
}

function requestDrawerHtml() {
  const item = state.activity.find((a) => a.id === ui.drawer.id) || ui.drawer.item
  if (!item) return ''
  const alias = state.aliases.find((a) => a.alias === item.requested)
  const rule = state.rules.find((r) => r.on && (item.failover ? r.cond === 'On 429' : r.target === item.model))
  const ok = item.status != null && item.status < 400
  const payload = `{\n  "id": "req_${item.id}",\n  "path": "${item.path}",\n  "requested_model": "${item.requested}",\n  "resolved_model": "${item.model}",\n  "client": "${item.client}",\n  "stream": true\n}`
  const prov = state.providers.find((p) => p.id === item.provider)
  const steps = [
    ['message', 'Received', item.client + ' → POST ' + item.path],
    ['sparkles', 'Name resolved', alias ? item.requested + ' → ' + item.model : item.requested === item.model ? 'Named directly' : item.requested + ' → ' + item.model],
    ['branch', 'Rule matched', item.failover ? 'Failover on 429' : rule ? rule.name + ' · ' + rule.cond : 'No active rule recorded'],
    ['plug', 'Provider', providerName(item.provider) + (item.failover ? ' · recovered after a 429 on the first choice' : ' · ' + statusMeta(prov ? prov.status : 'connected').label.toLowerCase())],
    [ok ? 'checkCircle' : 'alertCircle', 'Response', (item.status == null ? '—' : item.status) + ' in ' + (item.latency == null ? '—' : item.latency + ' ms') + ' · ' + (item.tokens ? fmtNumber(item.tokens) + ' tokens' : 'no tokens billed')],
  ]
    .map((s, i) => `<span class="trace-step${ok ? ' hit' : i === 4 ? ' err' : ''}" data-s="width:100%"><span class="ts-ico">${icon(s[0], 13)}</span><span data-s="min-width:0"><span class="ts-label">${esc(s[1])}</span><span class="ts-val" data-s="white-space:normal;max-width:none">${esc(s[2])}</span></span></span>`)
    .join('')
  return `${drawerScrim()}<aside class="drawer" role="dialog" aria-modal="true" aria-label="Request details">
    <div class="drawer-head"><span class="pm lg" aria-hidden="true">${icon(ok ? 'check' : 'alert', 18)}</span>
      <div data-s="min-width:0;flex:1"><div class="drawer-title mono">${esc(item.requested)}${item.requested !== item.model ? `<span data-s="color:var(--muted-2);margin:0 6px">→</span>${esc(item.model)}` : ''}</div>
        <div class="drawer-sub">${esc(item.t)} · ${esc(item.client)} · <span class="mono">${esc(item.path)}</span></div>
        <div class="row wrap" data-s="gap:5px;margin-top:7px">${ok ? pill('ok', item.failover ? item.status + ' · recovered by failover' : item.status + ' OK') : pill('err', (item.status == null ? '—' : item.status) + ' error')}<span class="sim-note">${icon('info', 11)} Live data</span></div></div>
      ${closeBtn('close-drawer', 'Close request details')}
    </div>
    <div class="drawer-body">
      ${item.failover ? `<div class="callout warn">${icon('swap', 15)}<span><b>Recovered by failover.</b> The first provider answered 429; the same request was retried on ${esc(providerName(item.provider))}${item.latency == null ? '' : ' and finished in ' + item.latency + ' ms'}.</span></div>` : ''}
      <div class="kv-grid">
        <div class="kv"><label>Outcome</label><b>${item.status == null ? '—' : item.status}</b><span>${ok ? 'Answered' : 'Refused or failed'}</span></div>
        <div class="kv"><label>Latency</label><b>${item.latency == null ? '—' : item.latency + ' ms'}</b><span>End-to-end</span></div>
        <div class="kv"><label>Tokens</label><b>${item.tokens ? fmtNumber(item.tokens) : '0'}</b><span>${item.tokens ? 'Prompt + completion' : 'Not billed'}</span></div>
        <div class="kv"><label>Cost</label><b>${item.cost == null ? '—' : fmtUsd(item.cost, 4)}</b><span>List price estimate</span></div>
      </div>
      <div><div class="drawer-section-title"><span>How it was routed</span></div><div class="trace" data-s="flex-direction:column;align-items:stretch;gap:6px;margin-top:9px">${steps}</div></div>
      <div><div class="drawer-section-title"><span>Request metadata</span><span class="sim-note">${state.settings.logPrompts ? 'Prompt logging is on' : 'No prompt content logged'}</span></div>
        <div class="code-block" data-s="margin-top:9px"><button type="button" class="copy-float" data-act="copy-text" data-text="${esc(payload)}" data-label="Request metadata copied" aria-label="Copy request metadata">${icon('copy', 11)} Copy</button>${esc(payload)}</div></div>
    </div>
    <div class="drawer-foot"><button type="button" class="btn btn-sm" data-act="copy-request-id" data-id="${esc(item.id)}">${icon('copy', 13)} Copy request ID</button><span class="spacer"></span>
      <button type="button" class="btn btn-sm" data-act="open-provider" data-id="${item.provider}">${pm(item.provider, 'sm')} Open provider</button>
      <button type="button" class="btn btn-sm btn-primary" data-act="close-drawer">Done</button></div>
  </aside>`
}

function clientDrawerHtml() {
  const id = ui.drawer.id
  const base = clientList().find((c) => c.id === id)
  if (!base) return ''
  const connected = base.connected
  /* The snippet carries a real token once one exists and the Hub's own default
     model or first alias — never a name that is not in this workspace. */
  const apiKey = base.token || 'YOUR_HUB_TOKEN'
  const endpoint = GATEWAY_URL + '/v1'
  const model = state.settings.defaultModel || (state.aliases[0] && state.aliases[0].alias) || (state.models[0] && state.models[0].name) || '<model or alias>'
  const curl = `curl ${endpoint}/chat/completions \\\n  -H "Authorization: Bearer ${apiKey}" \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "model": "${model}",\n    "messages": [\n      { "role": "user", "content": "Hello" }\n    ]\n  }'`
  const envSnippet = `export OPENAI_BASE_URL=${endpoint}\nexport OPENAI_API_KEY=${apiKey}\n\n# Point your client at NIKA Hub, then restart it.${base.token ? '' : '\n# Replace YOUR_HUB_TOKEN with the token you create for this client.'}`
  const snippet = ui.clientSnippet === 'curl' ? curl : envSnippet
  let body = ''
  if (ui.clientTab === 'setup') {
    body = `${connected
      ? `<div class="callout accent">${icon('checkCircle', 15)}<span><b>Connected.</b> ${esc(base.note)}</span></div>`
      : `<div class="callout">${icon('info', 15)}<span><b>Detected, not configured.</b> Being installed does not connect a client. Point it at the endpoint below, then send a request to verify it.</span></div>`}
      <div><div class="drawer-section-title"><span>Gateway endpoint</span></div>
        <div class="row" data-s="gap:6px;margin-top:8px"><span class="chip" data-s="flex:1;height:34px;justify-content:flex-start;padding:0 10px">${endpoint}</span><button type="button" class="btn btn-sm" data-act="copy-text" data-text="${endpoint}" data-label="Endpoint copied">${icon('copy', 13)} Copy</button></div>
        <div class="drawer-section-sub" data-s="margin-top:6px">Any OpenAI-compatible client can use this base URL. Requests are routed by model name or alias.</div></div>
      <div><div class="row-between" data-s="margin-bottom:8px"><div class="drawer-section-title"><span>Configuration snippet</span></div>${segHtml(ui.clientSnippet, [{ value: 'curl', label: 'cURL' }, { value: 'env', label: 'Env' }], 'client-snippet', 'Snippet type')}</div>
        <div class="code-block"><button type="button" class="copy-float" data-act="copy-text" data-text="${esc(snippet)}" data-label="Snippet copied" aria-label="Copy configuration snippet">${icon('copy', 11)} Copy</button>${esc(snippet)}</div>
        <div class="help" data-s="margin-top:7px">${base.token ? 'This token comes from Create token and is stored only in this browser. The Hub never modifies any client configuration.' : 'No token yet — create one under Setup steps and paste it where YOUR_HUB_TOKEN appears. The Hub never modifies any client configuration.'}</div></div>
      ${connected
        ? `<div class="callout">${icon('link', 15)}<span><b>${base.verified ? 'Verified by traffic.' : 'Marked in this console.'}</b> ${esc(base.last)}. Connectivity is shown only after a successful request.</span></div>`
        : `<div class="callout">${icon('info', 15)}<span>Detected clients stay disconnected until you configure them and a request succeeds.</span></div>`}`
  } else {
    body = `<div class="kv-grid">
        <div class="kv"><label>State</label><b data-s="font-size:var(--fs-body)">${connected ? 'Connected' : 'Detected'}</b><span>${connected ? (base.verified ? 'Verified by request' : 'Marked in this console') : 'Installed, not configured'}</span></div>
        <div class="kv"><label>Requests today</label><b>${base.requests ? fmtNumber(base.requests) : '0'}</b><span>${connected ? 'Routed through the hub' : 'No traffic yet'}</span></div>
        <div class="kv"><label>Kind</label><b data-s="font-size:var(--fs-body)">${esc(base.kind)}</b><span>OpenAI-compatible client</span></div>
        <div class="kv"><label>Last real request</label><b data-s="font-size:var(--fs-body)">${esc(base.lastRequest || 'none yet')}</b><span>${base.token ? `Token ${esc(maskToken(base.token))}` : 'No token yet'}</span></div>
      </div><div class="callout">${icon('info', 15)}<span>${esc(base.note)}</span></div>`
  }
  return `${drawerScrim()}<aside class="drawer" role="dialog" aria-modal="true" aria-label="${esc(base.name)} connection">
    <div class="drawer-head">${clientMarkHtml(base.name, connected, 'lg')}
      <div data-s="min-width:0;flex:1"><div class="drawer-title">${esc(base.name)}</div><div class="drawer-sub">${esc(base.kind)}</div><div data-s="margin-top:7px">${connected ? pill('ok', 'Connected') : pill('muted', 'Detected — not configured')}</div></div>
      ${closeBtn('close-drawer', 'Close client connection')}
    </div>
    <div class="drawer-tabs" role="tablist" aria-label="Client sections">
      <button type="button" role="tab" aria-selected="${ui.clientTab === 'setup'}" class="drawer-tab${ui.clientTab === 'setup' ? ' on' : ''}" data-act="client-tab" data-tab="setup">Setup</button>
      <button type="button" role="tab" aria-selected="${ui.clientTab === 'details'}" class="drawer-tab${ui.clientTab === 'details' ? ' on' : ''}" data-act="client-tab" data-tab="details">Details</button>
    </div>
    <div class="drawer-body">${body}</div>
    <div class="drawer-foot"><button type="button" class="btn btn-sm" data-act="copy-text" data-text="${endpoint}" data-label="Endpoint copied">${icon('copy', 13)} Copy endpoint</button><span class="spacer"></span>
      <button type="button" class="btn btn-sm" data-act="close-drawer">Close</button>
      ${connected
        ? `<button type="button" class="btn btn-sm btn-danger" data-act="client-disconnect" data-id="${base.id}">Disconnect</button><button type="button" class="btn btn-sm btn-primary" data-act="client-test" data-id="${base.id}">${icon('play', 13)} Send test request</button>`
        : `<button type="button" class="btn btn-sm btn-primary" data-act="client-setup" data-id="${base.id}">${icon('key', 13)} Setup steps</button>`}
    </div>
  </aside>`
}

function clientSetupModalHtml() {
  const base = clientList().find((c) => c.id === ui.modal.id)
  if (!base) return ''
  const steps = [
    `In ${esc(base.name)}, add a custom OpenAI-compatible provider. Keep the gateway running so the local port answers.`,
    `Base URL: <code>${GATEWAY_URL}</code> — exactly this, with no <code>/v1</code> at the end unless the app explicitly asks for an OpenAI-compatible path.`,
    'Create a token below, copy it once, and paste it as the API key. Never paste a provider key here.',
    `Save and restart ${esc(base.name)}, send a message, then send a test request. Only a successful request marks it Connected.`,
  ]
  const body = `<ol class="client-steps-list">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
    <div class="client-endpoint">${GATEWAY_URL}</div>
    <div class="field" data-s="margin-top:14px"><label for="clientSetupToken">Hub token for ${esc(base.name)} (shown once)</label>
      <input id="clientSetupToken" class="input mono" readonly value="${esc(base.token)}" placeholder="No token created yet — press Create token" autocomplete="off">
      <span class="hint">Create the token here, copy it once, and paste it as the API key in ${esc(base.name)}. It is masked after this dialog closes.</span></div>
    <div class="client-steps-actions">
      <button type="button" class="btn btn-primary" data-act="client-token" data-mode="create" data-id="${base.id}">${icon('key', 14)} Create token</button>
      <button type="button" class="btn" data-act="copy-text" data-text="${esc(base.token)}" data-label="Token copied"${base.token ? '' : ' disabled'}>${icon('copy', 14)} Copy token</button>
    </div>
    <p class="client-steps-note">Detected clients are never connected automatically. Each step is performed by you; the Hub writes no client configuration.</p>`
  const footer = `<button type="button" class="btn btn-sm" data-act="close-modal">Close</button><span class="spacer"></span><button type="button" class="btn btn-sm" data-act="copy-text" data-text="${GATEWAY_URL}" data-label="Endpoint copied">Copy endpoint</button><button type="button" class="btn btn-sm btn-primary" data-act="client-test" data-id="${base.id}">Test connection</button>`
  return modalFrame('Setup steps for ' + base.name, 'Follow these steps once — nothing is written into the app for you.', body, footer)
}

function ruleDrawerHtml() {
  const d = ui.ruleDraft
  if (!d) return ''
  const modelNames = state.models.map((m) => m.name)
  return `${drawerScrim()}<aside class="drawer" role="dialog" aria-modal="true" aria-label="${d.id ? 'Edit routing rule' : 'New routing rule'}">
    <div class="drawer-head"><span class="pm lg" aria-hidden="true">${icon('branch', 18)}</span>
      <div data-s="min-width:0;flex:1"><div class="drawer-title">${d.id ? 'Edit routing rule' : 'New routing rule'}</div><div class="drawer-sub">Rules run top to bottom. The first active match decides where a request goes.</div></div>
      ${closeBtn('close-drawer', 'Close rule editor')}
    </div>
    <div class="drawer-body">
      <div class="field"><label for="ruleName">Rule name</label><input id="ruleName" class="input" placeholder="e.g. Research reports" value="${esc(d.name)}" data-rule-field="name"></div>
      <div class="form-grid">
        <div class="field"><label for="ruleCond">When this matches</label>${D.conditions.length
          ? `<select id="ruleCond" class="select" data-rule-field="cond">${D.conditions.map((c) => `<option value="${esc(c)}"${d.cond === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>`
          : `<span class="help">The Hub records no rule condition yet.</span>`}</div>
        <div class="field"><label for="ruleTarget">Send to model</label>${modelNames.length
          ? `<select id="ruleTarget" class="select" data-rule-field="target">${modelNames.map((n) => `<option value="${esc(n)}"${d.target === n ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`
          : `<span class="help">No model is approved for routing yet.</span>`}</div>
      </div>
      <div class="callout" data-s="background:var(--surface-2)">${icon('info', 15)}<span id="ruleCondHelp">${esc(condDescription(d.cond))}</span></div>
      <div class="field"><label for="ruleFallback">If the target is unavailable</label><select id="ruleFallback" class="select" data-rule-field="fallback"><option value="">No fallback — refuse the request</option>${modelNames.filter((n) => n !== d.target).map((n) => `<option value="${esc(n)}"${d.fallback === n ? ' selected' : ''}>Fail over to ${esc(n)}</option>`).join('')}</select>
        <div class="help">Used when the provider is rate limited or returns a server error.</div></div>
      <div class="field"><label for="ruleDesc">Description</label><textarea id="ruleDesc" class="textarea" placeholder="What is this rule for? Shown when the rule is expanded." data-rule-field="desc">${esc(d.desc)}</textarea></div>
      <div class="setting-row" data-s="border-top:1px solid var(--line);padding-top:12px"><div><div class="setting-row-label">Rule is active</div><div class="setting-row-desc">Paused rules stay in the list but are skipped when routing.</div></div>${switchBtn(d.on, 'rule-draft-toggle', '', 'Rule is active')}</div>
      <div class="error-text" id="ruleError" role="alert" data-s="display:none"></div>
      <div class="callout">${icon('info', 15)}<span>Rules run top to bottom; the first active match decides where a request goes.</span></div>
    </div>
    <div class="drawer-foot"><span class="spacer"></span>
      <button type="button" class="btn btn-sm" data-act="close-drawer">Cancel</button>
      <button type="button" class="btn btn-sm btn-primary" data-act="rule-save">${icon('check', 13)} ${d.id ? 'Save rule' : 'Add rule'}</button></div>
  </aside>`
}

function drawerHtml() {
  if (!ui.drawer) return ''
  switch (ui.drawer.type) {
    case 'provider':
      return providerDrawerHtml()
    case 'model':
      return modelDrawerHtml()
    case 'request':
      return requestDrawerHtml()
    case 'client':
      return clientDrawerHtml()
    case 'rule':
      return ruleDrawerHtml()
    default:
      return ''
  }
}

/* ---------------------------------------------------------------- modals -- */

function modalFrame(title, sub, body, footer, opts) {
  const o = opts || {}
  return `<div class="modal-layer"><div class="modal${o.wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="modal-head"><div data-s="min-width:0;flex:1"><div class="modal-title">${esc(title)}</div>${sub ? `<div class="modal-sub">${sub}</div>` : ''}</div>${o.headExtra || ''}<button type="button" class="icon-btn" aria-label="Close dialog" data-act="close-modal">${icon('x', 18)}</button></div>
    <div class="modal-body">${body}</div>${footer ? `<div class="modal-foot">${footer}</div>` : ''}
  </div></div>`
}

function connectStepDots(step) {
  return `<div class="step-dots" aria-hidden="true">${[1, 2, 3].map((n) => `<span class="step-dot${step === n ? ' on' : step > n ? ' done' : ''}"></span>`).join('')}</div>`
}

function connectModalHtml() {
  const c = ui.connect
  const headExtra = connectStepDots(c.step)
  if (c.step === 1) {
    const q = (c.query || '').trim().toLowerCase()
    const catalog = D.catalog.filter((x) => !q || x.name.toLowerCase().includes(q) || x.subtitle.toLowerCase().includes(q))
    const options = catalog
      .map((x) => {
        const active = state.providers.find((p) => p.id === x.id)
        return `<button type="button" class="catalog-opt${c.providerId === x.id ? ' sel' : ''}" aria-pressed="${c.providerId === x.id}" data-act="connect-choose" data-id="${x.id}">${pm(x.id)}<span data-s="min-width:0;flex:1"><span class="catalog-opt-name">${esc(x.name)}</span><span class="catalog-opt-sub">${esc(x.subtitle)}</span></span>${active ? `<span class="pill muted" data-s="padding:2px 8px">${esc(statusMeta(active.status).short)}</span>` : ''}</button>`
      })
      .join('')
    const body = `<div class="input-icon" data-s="margin-bottom:10px">${icon('search', 15)}<input class="input" id="connectSearch" placeholder="Search the provider directory…" aria-label="Search providers" value="${esc(c.query)}"></div>
      <div class="catalog-grid">${options}</div>${catalog.length === 0 ? `<div class="empty-d" data-s="padding:18px 4px">No providers match “${esc(c.query)}”.</div>` : ''}
      ${c.error ? `<div class="error-text" role="alert" data-s="margin-top:8px">${esc(c.error)}</div>` : ''}
      <div class="notice-line" data-s="margin-top:12px">${icon('info', 13)} ${D.catalog.length} providers in the directory. Connected providers can be re-opened to add more models.</div>`
    const footer = `<span class="left">Step 1 of 3 · choose a provider</span><button type="button" class="btn btn-sm" data-act="close-modal">Cancel</button><button type="button" class="btn btn-sm btn-primary" data-act="connect-continue"${c.providerId ? '' : ' disabled'}>Continue ${icon('arrowRight', 13)}</button>`
    return modalFrame('Add a provider', 'Choose a provider to connect. The Hub verifies the key and stores it vault-encrypted.', body, footer, { wide: true, headExtra })
  }
  if (c.step === 2) {
    const provider = catalogOf(c.providerId)
    const active = state.providers.find((p) => p.id === c.providerId)
    const body = `<div class="detail-hero" data-s="margin-bottom:14px">${pm(provider.id, 'lg')}<div data-s="min-width:0;flex:1"><div class="detail-title">${esc(provider.name)}</div><div class="detail-sub">${esc(provider.description)}</div></div>${active ? statusPill(active.status) : ''}</div>
      <div class="form-stack">
        <div class="field"><label for="connectKey">API key</label>
          <div class="input-icon" data-s="position:relative">${icon('key', 15)}<input id="connectKey" class="input" type="${c.showKey ? 'text' : 'password'}" placeholder="Paste your key (8+ characters)" autocomplete="off" spellcheck="false" value="${esc(c.key)}" data-s="padding-right:38px"><button type="button" class="icon-btn" data-s="position:absolute;right:2px;width:30px;height:30px" aria-label="${c.showKey ? 'Hide key' : 'Show key'}" data-act="connect-toggle-key">${icon(c.showKey ? 'eyeOff' : 'eye', 15)}</button></div>
          <div class="help">${provider.keyUrl ? `Create a key at <span class="chip">${esc(provider.keyUrl)}</span>, then paste it here.` : 'Paste the key this provider issued for you.'}</div></div>
        ${provider.id === 'cloudflare' ? `<div class="field"><label for="connectAccountId">Cloudflare Account ID</label><input id="connectAccountId" class="input mono" value="${esc(c.accountId || '')}" placeholder="Paste the Account ID from your Cloudflare dashboard" autocomplete="off" spellcheck="false"><div class="help">This is separate from your API token. If Cloudflare is already connected, leave it blank to reuse the saved Account ID.</div></div>` : ''}
        <div class="callout">${icon('info', 15)}<span><b>The key goes straight to the vault.</b> The Hub verifies it, stores it encrypted and never shows it again. A provider is marked <b>Connected</b> only after a successful request.</span></div>
        ${c.error ? `<div class="error-text" role="alert">${esc(c.error)}</div>` : ''}
      </div>`
    const footer = `<span class="left"></span><button type="button" class="btn btn-sm" data-act="connect-back"${c.busy ? ' disabled' : ''}>Back</button><button type="button" class="btn btn-sm btn-primary" data-act="connect-check"${c.busy ? ' disabled' : ''}>${c.busy ? icon('refresh', 13, 'spin') + ' Checking…' : 'Check &amp; continue ' + icon('arrowRight', 13)}</button>`
    return modalFrame('Connect ' + provider.name, 'Paste an API key. The Hub verifies it before saving it to the vault.', body, footer, { headExtra })
  }
  const provider = catalogOf(c.providerId)
  const active = state.providers.find((p) => p.id === c.providerId)
  /* The Hub's answer is the catalogue: the real list the provider returned for
     this key, with what is already in the model list marked. Nothing here is
     guessed from the Hub's own approved models. */
  const catalogue = Array.isArray(c.models) ? c.models : []
  const pending = catalogue.filter((m) => m.state === 'pending' && m.proposal_id)
  /* A pending entry is added by its proposal id — that is what the Hub's bulk
     add takes; an approved one has no proposal and cannot be selected again. */
  const list = catalogue
    .map((m) => {
      const has = m.state !== 'pending'
      const key = m.proposal_id || m.model_id
      const checked = c.selected.indexOf(key) > -1
      const price = m.price_in == null && m.price_out == null
        ? 'price unknown'
        : `${m.price_in == null ? '—' : priceText(m.price_in)} / ${m.price_out == null ? '—' : priceText(m.price_out)} per 1M`
      return `<label class="choose-row" data-s="cursor:${has ? 'default' : 'pointer'}"><input type="checkbox" data-act="connect-toggle-model" data-name="${esc(key)}"${checked ? ' checked' : ''}${has ? ' disabled' : ''}>
        <span data-s="min-width:0;flex:1"><span class="cr-name">${esc(m.model_id)}</span><span class="cr-meta">${esc(m.capacity_class || 'capacity unknown')} · ${price}</span></span>
        ${has ? pill('ok', 'In list') : pill('muted', 'Awaiting approval')}</label>`
    })
    .join('')
  const body = `<div class="row-between" data-s="margin-bottom:10px"><div class="row" data-s="gap:8px">${pm(c.providerId)}<div><div class="cell-main">${esc(provider.name)}</div><div class="cell-sub">${catalogue.length} model${catalogue.length === 1 ? '' : 's'} listed by the provider · ${pending.length} not in your list yet</div></div></div>
      <button type="button" class="btn btn-xs" data-act="connect-select-new"${pending.length ? '' : ' disabled'}>${icon('minus', 12)} Select new</button></div>
    <div class="choose-list">${list}</div>
    ${catalogue.length === 0 ? `<div class="callout" data-s="margin-top:10px">${icon('alert', 15)}<span><b>This provider listed no models for the key.</b> The key was accepted and stored; check that the account behind it has model access, or add models from Discovery.</span></div>` : pending.length === 0 ? `<div class="callout" data-s="margin-top:10px">${icon('checkCircle', 15)}<span>Every model this provider listed is already in your list.</span></div>` : ''}
    <div class="help" data-s="margin-top:10px">The Hub verified the key with a real request and stored it vault-encrypted. Selected models join your list; they stay <b>Connection pending</b> until a real request succeeds.</div>`
  const footer = `<span class="left"></span><button type="button" class="btn btn-sm" data-act="close-modal">Close</button><button type="button" class="btn btn-sm btn-primary" data-act="connect-finish"${c.selected.length ? '' : ' disabled'}>${icon('plus', 13)} Add ${c.selected.length} model${c.selected.length === 1 ? '' : 's'}</button>`
  return modalFrame((active ? 'Add models from ' : 'Choose models from ') + provider.name, 'Nothing is added automatically. Select the models you want the gateway to reach.', body, footer, { wide: true, headExtra })
}


function manualModelModalHtml() {
  const d = ui.manualModel || {}
  const providerId = d.providerId || (D.catalog[0] && D.catalog[0].id) || 'custom'
  const preset = D.catalog.find((p) => p.id === providerId)
  const active = state.providers.find((p) => p.id === providerId)
  const isCustom = providerId === 'custom'
  const isCloudflare = providerId === 'cloudflare'
  const needsBaseUrl = isCustom || (!!preset && preset.account_specific && !isCloudflare)
  const options = D.catalog.map((p) => '<option value="' + esc(p.id) + '"' + (providerId === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('')
  let body = '<div class="form-stack">'
  body += '<div class="field"><label for="manualModelProvider">Provider</label><select id="manualModelProvider" class="select">' + options + '<option value="custom"' + (isCustom ? ' selected' : '') + '>Custom endpoint</option></select><div class="help">Choose a catalogue provider or add a model from your own compatible endpoint.</div></div>'
  if (isCustom) body += '<div class="field"><label for="manualModelProviderName">Provider name</label><input id="manualModelProviderName" class="input" value="' + esc(d.providerName || '') + '" placeholder="e.g. My local model server"></div>'
  if (needsBaseUrl) body += '<div class="field"><label for="manualModelBaseUrl">' + (isCustom ? 'Base URL' : 'Account base URL') + '</label><input id="manualModelBaseUrl" class="input mono" value="' + esc(d.baseUrl || '') + '" placeholder="https://…/v1 or http://127.0.0.1:1234/v1"><div class="help">Use the exact OpenAI-compatible endpoint base URL. Localhost is allowed for local models.</div></div>'
  if (isCloudflare) body += '<div class="field"><label for="manualModelAccountId">Cloudflare Account ID</label><input id="manualModelAccountId" class="input mono" value="' + esc(d.accountId || '') + '" placeholder="Paste the Account ID from your Cloudflare dashboard" autocomplete="off" spellcheck="false"><div class="help">This is separate from your API token. If Cloudflare is already connected, leave it blank to reuse the saved Account ID.</div></div>'
  body += '<div class="field"><label for="manualModelId">Model ID</label><input id="manualModelId" class="input mono" value="' + esc(d.modelId || '') + '" placeholder="Exact model ID from the provider"><div class="help">Enter the exact upstream model ID. The Hub tests it against the provider before adding it.</div></div>'
  body += '<div class="field"><label for="manualModelDisplayName">Display name <span class="muted">(optional)</span></label><input id="manualModelDisplayName" class="input" value="' + esc(d.displayName || '') + '" placeholder="Friendly name shown in the model list"></div>'
  body += '<div class="row wrap" data-s="gap:10px"><div class="field" data-s="flex:1;min-width:180px"><label for="manualModelCapacity">Capacity class</label><select id="manualModelCapacity" class="select"><option value="free"' + ((d.capacityClass || 'free') === 'free' ? ' selected' : '') + '>Free</option><option value="limited_time_paid"' + (d.capacityClass === 'limited_time_paid' ? ' selected' : '') + '>Limited-time paid</option><option value="paid"' + (d.capacityClass === 'paid' ? ' selected' : '') + '>Paid</option><option value="local"' + (d.capacityClass === 'local' ? ' selected' : '') + '>Local</option></select></div>'
  body += '<div class="field" data-s="flex:1;min-width:180px"><label for="manualModelContextLimit">Context limit <span class="muted">(optional)</span></label><input id="manualModelContextLimit" class="input mono" type="number" min="1" value="' + esc(d.contextLimit || '') + '" placeholder="e.g. 128000"></div></div>'
  body += '<div class="field"><label for="manualModelApiKey">API key <span class="muted">(optional if already connected)</span></label><input id="manualModelApiKey" class="input" type="password" value="' + esc(d.apiKey || '') + '" placeholder="' + (active && active.status === 'connected' ? 'Leave blank to use the existing vault key' : 'Paste the provider API key') + '" autocomplete="off" spellcheck="false"><div class="help">' + (active && active.status === 'connected' ? 'The Hub uses the existing encrypted key when this is blank.' : 'If the provider has no enabled vault key, enter one here. It is stored encrypted.') + '</div></div>'
  body += '<div class="field"><label for="manualModelQuotaTokens">Token quota <span class="muted">(optional)</span></label><input id="manualModelQuotaTokens" class="input mono" type="number" min="0" value="' + esc(d.quotaTokens || '') + '" placeholder="Owner-stated token capacity"></div>'
  body += '<label class="row" data-s="gap:8px"><input type="checkbox" id="manualModelAddAnyway"' + (d.addAnyway ? ' checked' : '') + '><span>Add anyway if the provider does not list or answer this model</span></label>'
  body += '<div class="callout">' + icon('info', 15) + '<span>Adding a model does <b>not</b> connect its provider. A new provider and any unverified key remain disconnected until you explicitly connect them.</span></div>'
  if (d.error) body += '<div class="error-text" role="alert">' + esc(d.error) + '</div>'
  body += '</div>'
  const footer = '<span class="left">The Hub tests the model before adding it.</span><button type="button" class="btn btn-sm" data-act="close-modal"' + (d.busy ? ' disabled' : '') + '>Cancel</button><button type="button" class="btn btn-sm btn-primary" data-act="manual-model-submit"' + (d.busy ? ' disabled' : '') + '>' + (d.busy ? icon('refresh', 13, 'spin') + ' Testing…' : icon('plus', 13) + ' Test & add model') + '</button>'
  return modalFrame('Add model manually', 'Add a model that is not available in the provider catalogue. The provider connection state is not changed.', body, footer, { wide: true })
}

function discoveryModalHtml() {
  const hl = ui.discoveryHighlight || null
  const isHl = (d) => hl && ((hl.modelId && (d.modelId === hl.modelId || d.name === hl.modelId)) && (!hl.provider || d.provider === hl.provider))
  const pending = state.discovery.filter((d) => !d.approved)
  const ordered = hl ? pending.slice().sort((a, b) => (isHl(b) ? 1 : 0) - (isHl(a) ? 1 : 0)) : pending
  const list = ordered
    .map((d) => {
      const checked = ui.discoverySel.indexOf(d.id) > -1
      const hot = isHl(d)
      return `<div class="choose-row${hot ? ' disc-highlight' : ''}"${hot ? ' id="discHighlightRow"' : ''} data-s="align-items:center">
        <input type="checkbox" data-act="disc-toggle" data-id="${d.id}"${checked ? ' checked' : ''} aria-label="Select ${esc(d.name)}">
        ${pm(d.provider)}<span data-s="min-width:0;flex:1"><span class="cr-name">${esc(d.name)}${hot ? ' ' + pill('warn', 'From your notification') : ''}</span><span class="cr-meta">${esc(providerName(d.provider))} \u00b7 ${esc(d.modelId || d.name)} \u00b7 ${d.capacityClass ? esc(d.capacityClass) + ' \u00b7 ' : ''}${contextText(d.context)} context \u00b7 ${priceText(d.priceIn)} / ${priceText(d.priceOut)} per 1M \u00b7 found ${esc(d.found)}</span><span class="cr-meta" data-s="margin-top:3px">${esc(d.note)}</span></span>${pill('muted', 'Awaiting approval')}<button type="button" class="btn btn-sm btn-primary" data-act="disc-approve-one" data-id="${d.id}">Approve / Add</button></div>`
    })
    .join('')
  const banner = ui.discoveryMissing
    ? `<div class="callout" data-s="margin-bottom:12px">${icon('info', 15)}<span><b>${esc(ui.discoveryMissing)}</b> is no longer pending \u2014 it was already added or dismissed. The models still waiting are below.</span></div>`
    : hl
      ? `<div class="callout accent" data-s="margin-bottom:12px">${icon('sparkles', 15)}<span>This is the model from your notification, highlighted at the top. Click <b>Approve / Add</b> on its row to approve it \u2014 nothing is added until you click.</span></div>`
      : ''
  const body = `${banner}<div class="choose-list">${list}</div>${pending.length === 0 ? `<div class="empty-d" data-s="padding:22px 4px">No discovered models are waiting. Use \u201cCheck again\u201d to ask the Hub for a fresh catalogue check.</div>` : ''}
    <div class="callout" data-s="margin-top:12px">${icon('info', 15)}<span>Approval adds the model to your local list. It does not send a request or charge anything \u2014 it simply makes the model available to routing.</span></div>`
  const footer = `<span class="left"><button type="button" class="btn btn-sm" data-act="disc-check"${ui.discoveryChecking ? ' disabled' : ''}>${icon('refresh', 13, ui.discoveryChecking ? 'spin' : '')} ${ui.discoveryChecking ? 'Checking\u2026' : 'Check again'}</button></span><button type="button" class="btn btn-sm" data-act="close-modal">Cancel</button><button type="button" class="btn btn-sm btn-primary" data-act="disc-add"${ui.discoverySel.length ? '' : ' disabled'}>${icon('plus', 13)} Add ${ui.discoverySel.length || ''} selected</button>`
  return modalFrame('Discovered models \u2014 waiting approval (' + pending.length + ')', 'Approve the ones you want in your list \u2014 nothing is added automatically.', body, footer, { wide: true })
}

function evalModalHtml() {
  const running = ui.evalRunning
  const done = ui.evalDone
  const body = `<div class="form-stack">
    <div class="field"><label for="evalSuite">Suite</label><select id="evalSuite" class="select"${running || done ? ' disabled' : ''}>${D.evalSuites.map((s) => `<option value="${esc(s)}"${ui.evalSuite === s ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
    <div class="field"><label for="evalModel">Model</label><select id="evalModel" class="select"${running || done ? ' disabled' : ''}>${state.models.map((m) => `<option value="${esc(m.name)}"${ui.evalModel === m.name ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select><div class="help">Choose the model you want to compare against your current route.</div></div>
    <div class="kv-grid"><div class="kv"><label>Cases</label><b>—</b><span>The Hub stores no case count per suite</span></div><div class="kv"><label>Estimated cost</label><b>—</b><span>No token count is recorded for a suite</span></div></div>
    ${running ? `<div class="callout accent">${icon('refresh', 15, 'spin')}<span>Running ${esc(ui.evalSuite)} against ${esc(ui.evalModel)}. This takes a moment.</span></div>` : ''}
    ${done && ui.evalResult ? `<div class="callout accent">${icon('checkCircle', 15)}<span>${esc(ui.evalSuite)} scored <b>${ui.evalResult.score}/100</b> for ${esc(ui.evalModel)}. The run is at the top of Quality Lab.</span></div>` : ''}
  </div>`
  const footer = `<span class="left"></span><button type="button" class="btn btn-sm" data-act="close-modal">${done ? 'Close' : 'Cancel'}</button><button type="button" class="btn btn-sm btn-primary" data-act="eval-run"${running || done ? ' disabled' : ''}>${running ? icon('refresh', 13, 'spin') + ' Scoring…' : done ? icon('check', 13) + ' Added to results' : icon('flask', 13) + ' Run evaluation'}</button>`
  return modalFrame('Run an evaluation', 'Score a model against a suite the Hub stores. The run is recorded in Quality Lab.', body, footer)
}

function budgetModalHtml() {
  const b = state.budgets.find((x) => x.id === ui.modal.id)
  if (!b) return ''
  const draft = ui.budgetDraft || { limit: String(b.budget), paused: b.paused, error: '' }
  const used = b.budget && b.spent != null ? (b.spent / b.budget) * 100 : 0
  const body = `<div class="form-stack">
    <div class="kv-grid" data-s="grid-template-columns:repeat(3,1fr)">
      <div class="kv"><label>Spent</label><b>${b.spent == null ? '—' : fmtUsd(b.spent)}</b><span>${fmtNumber(b.requests)} requests · the Hub records no per-agent spend</span></div>
      <div class="kv"><label>Remaining</label><b>${b.spent == null ? '—' : fmtUsd(Math.max(b.budget - b.spent, 0))}</b><span>at the current limit</span></div>
      <div class="kv"><label>Used</label><b>${Math.round(used)}%</b><span>this month</span></div>
    </div>
    <div class="meter"><i data-s="width:${Math.min(used, 100)}%;background:${used > 90 ? 'var(--danger)' : used > 75 ? 'var(--warn)' : 'var(--accent)'}"></i></div>
    <div class="field"><label for="budgetLimit">Monthly limit (USD)</label><div class="input-icon"><span data-s="position:absolute;left:11px;color:var(--muted)">$</span><input id="budgetLimit" class="input mono" data-s="padding-left:24px" type="number" min="0" step="5" value="${esc(draft.limit)}"></div>${draft.error ? `<div class="error-text" role="alert">${esc(draft.error)}</div>` : ''}</div>
    <div class="setting-row" data-s="border-top:1px solid var(--line);padding-top:12px"><div><div class="setting-row-label">Pause paid routes</div><div class="setting-row-desc">Free and local routes keep working for this group.</div></div>${switchBtn(draft.paused, 'budget-toggle-paused', '', 'Pause paid routes')}</div>
  </div>`
  const footer = `<span class="left">A paused budget stops paid routes for this group.</span><button type="button" class="btn btn-sm" data-act="close-modal">Cancel</button><button type="button" class="btn btn-sm btn-primary" data-act="budget-save">${icon('check', 13)} Save budget</button>`
  return modalFrame(b.name, b.detail, body, footer)
}

function guideModalHtml() {
  const sections = [
    ['Move anywhere with the command palette', 'Press ⌘K (or Ctrl K) anywhere to search pages, providers, models and actions. Arrow keys move, Enter opens, Esc closes. If you are in a text field, click outside it first or use the search button in the top bar.'],
    ['Discover depth by selecting, not by scanning', 'Pages stay quiet on purpose. Select a provider, model, request, rule or client to open a slide-over with the detail and actions that apply to it. Right-click rows (or use the ••• button) for quick actions. Hover actions are shortcuts; everything they do is also available by selecting the row.'],
    ['Providers and models', 'Providers shows connection state, measured latency and quota. Add provider walks through choosing a provider, checking a key and approving models. Models lists what the gateway can reach; use the branch button on a row to start a routing rule for that model.'],
    ['Routing', 'Routing holds the rules that decide which model answers each request. Try an alias in the route tester first. Drag rules by the handle, or expand a rule for move, duplicate, edit and delete controls. Rules run top to bottom; the first active match wins.'],
    ['Watch, learn and govern', 'Live traffic streams the requests this Hub has served. Insights explains what changed. Usage & costs breaks spend down by model. Activity log stores every request; select one to see how it was routed. Reliability tracks targets and incidents. Access & budgets sets monthly limits per group. Client connections configures apps. Security & audit holds privacy labels and owner changes.'],
    ['Shortcuts and preferences', 'Use the moon/sun button in the top bar to switch theme. Settings → Appearance also offers System. Sidebar groups can be collapsed; the sidebar itself collapses to a rail for more workspace. Esc closes any panel, dialog or menu.'],
  ]
  const body = `<div class="form-stack" data-s="gap:16px">${sections.map((s) => `<div><div class="drawer-section-title" data-s="font-size:var(--fs-body)">${esc(s[0])}</div><div class="drawer-section-sub" data-s="margin-top:4px">${esc(s[1])}</div></div>`).join('')}
    <div class="callout accent">${icon('info', 15)}<span><b>This console is the Hub itself.</b> Every provider, model, request, cost and evaluation is read from this Hub's database, and provider keys stay vault-encrypted on this machine.</span></div></div>`
  return modalFrame('Using NIKA Hub', 'A short guide to moving around the workspace.', body, `<span class="left">NIKA Hub · guide</span><button type="button" class="btn btn-sm btn-primary" data-act="close-modal">Close guide</button>`, { wide: true })
}

function aboutModalHtml() {
  const body = `<div class="detail-hero" data-s="margin-bottom:14px"><span class="brand-mark">${brandMark(26)}</span><div><div class="detail-title">NIKA Hub</div><div class="detail-sub">Local AI gateway &amp; model control plane</div></div></div>
    <div class="form-stack">
      <p class="drawer-section-sub" data-s="margin-top:0">NIKA Hub sits between your apps and the model providers you use. It keeps names stable, routes each request to a model that fits, fails over when a provider cannot answer, and shows what was spent without exposing every control at once.</p>
      <div class="callout accent">${icon('checkCircle', 15)}<span><b>Served by this Hub:</b> providers, models, aliases, requests, costs, evaluations, budgets and the audit log are read from the Hub's own database on every load.</span></div>
      <div class="callout">${icon('info', 15)}<span><b>Kept on this machine:</b> keys are stored vault-encrypted and never leave the Hub; the page fetches only from the Hub it was served by.</span></div>
      <div class="kv-grid">
        <div class="kv"><label>Build</label><b class="small">Single document</b><span>Inline CSS · JS · fonts · icons</span></div>
        <div class="kv"><label>Dependencies</label><b class="small">None</b><span>No CDN, fonts or scripts fetched</span></div>
        <div class="kv"><label>Storage</label><b class="small">localStorage</b><span>Interface preferences only</span></div>
        <div class="kv"><label>Theme</label><b class="small">Light · dark · system</b><span>Follows prefers-color-scheme</span></div>
      </div>
    </div>`
  return modalFrame('About NIKA Hub', 'One gateway for every model, with the complexity kept under the surface.', body, `<span class="left">${esc(window.__HUB_VERSION__ || 'Version not reported')} · served by this Hub</span><button type="button" class="btn btn-sm btn-primary" data-act="close-modal">Close</button>`)
}

function profileModalHtml() {
  const d = ui.profileDraft || { name: state.profile.name, avatar: state.profile.avatar, err: '' }
  const face = d.avatar ? `<img src="${esc(d.avatar)}" alt="">` : esc(initialsOf(d.name))
  const body = `<div class="profile-edit">
      <span class="av-preview">${face}</span>
      <div class="profile-edit-actions">
        <div class="profile-edit-buttons">
          <button type="button" class="btn btn-xs" data-act="profile-upload">${icon('upload', 13)} ${d.avatar ? 'Change' : 'Upload'}</button>
          ${d.avatar ? `<button type="button" class="btn btn-xs btn-danger" data-act="profile-remove">${icon('trash', 13)} Remove</button>` : ''}
        </div>
        <span class="hint">PNG, JPG or SVG up to 250 KB. Stored in this browser only.</span>
      </div>
    </div>
    ${d.err ? `<div class="error-text" role="alert" data-s="margin-top:10px">${esc(d.err)}</div>` : ''}
    <input type="file" id="profileFile" accept="image/png,image/jpeg,image/svg+xml" data-s="display:none">
    <div class="field" data-s="margin-top:16px"><label for="profileName">Display name</label>
      <input class="input" id="profileName" value="${esc(d.name)}" autocomplete="off"></div>`
  const footer = `<span class="left"></span><button type="button" class="btn btn-sm" data-act="close-modal">Cancel</button><button type="button" class="btn btn-sm btn-primary" data-act="profile-save">${icon('save', 13)} Save</button>`
  return modalFrame('Profile', 'Your name and picture stay on this computer.', body, footer)
}

function confirmModalHtml() {
  const m = ui.modal
  const body = `<div class="drawer-section-sub" data-s="margin-top:0">${esc(m.body)}</div>`
  const footer = `<span class="left"></span><button type="button" class="btn btn-sm" data-act="confirm-no">Cancel</button><button type="button" class="btn btn-sm ${m.danger ? 'btn-danger-solid' : 'btn-primary'}" data-act="confirm-yes">${esc(m.confirmLabel || 'Confirm')}</button>`
  return modalFrame(m.title, '', body, footer)
}

function modalHtml() {
  if (!ui.modal) return ''
  switch (ui.modal.type) {
    case 'connect':
      return connectModalHtml()
    case 'discovery':
      return discoveryModalHtml()
    case 'manual-model':
      return manualModelModalHtml()
    case 'eval':
      return evalModalHtml()
    case 'budget':
      return budgetModalHtml()
    case 'client-setup':
      return clientSetupModalHtml()
    case 'profile':
      return profileModalHtml()
    case 'guide':
      return guideModalHtml()
    case 'about':
      return aboutModalHtml()
    case 'confirm':
      return confirmModalHtml()
    default:
      return ''
  }
}

/* --------------------------------------------------------------- palette -- */

function paletteItems() {
  const pages = [{ label: 'Overview', kind: 'Page', icon: 'grid', run: () => go('overview') }]
  NAV_GROUPS.forEach((g) => g.items.forEach((n) => pages.push({ label: n.label, kind: 'Page', icon: n.icon, run: () => go(n.page) })))
  pages.push({ label: 'Settings', kind: 'Page', icon: 'gear', run: () => go('settings') })
  const actions = [
    { label: 'Add provider', kind: 'Action', icon: 'plus', run: () => openConnect() },
    { label: 'Add model manually', kind: 'Action', icon: 'plus', run: () => openManualModel() },
    { label: 'Discover models', kind: 'Action', icon: 'sparkles', run: () => openDiscovery() },
    { label: 'New routing rule', kind: 'Action', icon: 'branch', run: () => openRule('new') },
    { label: 'Open route tester', kind: 'Action', icon: 'zap', run: () => go('routing') },
    { label: 'Run evaluation', kind: 'Action', icon: 'flask', run: () => openEval() },
    { label: 'Open user guide', kind: 'Action', icon: 'book', run: () => openGuide() },
    { label: 'Toggle light / dark theme', kind: 'Action', icon: 'sun', run: () => { toggleTheme(); toast(activeTheme() === 'dark' ? 'Dark theme on' : 'Light theme on', 'Theme preference saved in this browser.', 'info') } },
    { label: 'Copy gateway address', kind: 'Action', icon: 'copy', run: () => copyText('http://127.0.0.1:' + (state.settings.port || '8317'), 'Gateway address copied') },
    { label: 'About NIKA Hub', kind: 'Action', icon: 'info', run: () => openAbout() },
  ]
  const providers = state.providers.map((p) => ({ label: providerName(p.id), kind: 'Provider', icon: 'plug', run: () => openProvider(p.id) }))
  const models = state.models.map((m) => ({ label: m.name, kind: 'Model', icon: 'layers', run: () => openModel(m.name) }))
  const q = ui.paletteQuery.trim().toLowerCase()
  if (!q) return pages.concat(actions, providers, models.slice(0, 8))
  const qStem = q.length > 3 ? q.replace(/s$/, '') : q
  return pages.concat(actions, providers, models).filter((i) => {
    const label = i.label.toLowerCase()
    const kind = i.kind.toLowerCase()
    return label.includes(q) || kind.includes(q) || label.includes(qStem) || kind.includes(qStem)
  })
}

function paletteListInner() {
  const items = paletteItems().slice(0, 48)
  if (!items.length) return emptyHtml('search', 'Nothing found', 'Try a page name, provider, model or action.')
  if (ui.paletteIndex >= items.length) ui.paletteIndex = 0
  return items
    .map(
      (it, i) => `<button type="button" id="pal-${i}" role="option" aria-selected="${i === ui.paletteIndex}" class="pal-item${i === ui.paletteIndex ? ' sel' : ''}" data-act="pal-choose" data-idx="${i}" data-hover="${i}">${icon(it.icon, 15)}<span>${esc(it.label)}</span><span class="pal-kind">${esc(it.kind)}</span></button>`,
    )
    .join('')
}

function renderPaletteList() {
  const list = document.getElementById('palList')
  if (list) list.innerHTML = paletteListInner()
  const sel = document.querySelector('#palList .pal-item.sel')
  if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' })
}

function paletteHtml() {
  return `<div class="palette-layer"><div class="palette" role="dialog" aria-modal="true" aria-label="Command palette">
    <div class="pal-input">${icon('search', 17)}<input id="palInput" placeholder="Search pages, providers, models and actions…" aria-label="Search commands" role="combobox" aria-expanded="true" aria-controls="palList" autocomplete="off" spellcheck="false" value="${esc(ui.paletteQuery)}"><span class="kbd">Esc</span></div>
    <div class="pal-list" id="palList" role="listbox" aria-label="Commands">${paletteListInner()}</div>
    <div class="pal-foot"><span><span class="kbd">↑</span> <span class="kbd">↓</span> to move</span><span><span class="kbd">↵</span> to open</span><span><span class="kbd">Esc</span> to close</span><span data-s="margin-left:auto">Pages, records and actions</span></div>
  </div></div>`
}

function runPaletteIndex(index) {
  const item = paletteItems().slice(0, 48)[index]
  if (!item) return
  ui.paletteOpen = false
  item.run()
}

/* ----------------------------------------------------------- context menu -- */

function ctxItems(kind, id) {
  const items = []
  if (kind === 'provider') {
    const p = state.providers.find((x) => x.id === id)
    if (!p) return []
    items.push({ label: 'Open details', icon: 'arrowUpRight', act: 'open-provider', attrs: `data-id="${id}"` })
    items.push({ label: 'Re-check provider', icon: 'refresh', act: 'recheck-provider', attrs: `data-id="${id}"` })
    items.push({ sep: true })
    if (p.status === 'disconnected') items.push({ label: 'Reconnect provider', icon: 'plus', act: 'open-connect', attrs: '' })
    else items.push({ label: 'Disconnect provider', icon: 'power', act: 'disconnect-provider', attrs: `data-id="${id}"`, danger: true })
  } else if (kind === 'model') {
    items.push({ label: 'Open details', icon: 'arrowUpRight', act: 'open-model', attrs: `data-name="${esc(id)}"` })
    items.push({ label: 'Use in a route', icon: 'branch', act: 'use-model-route', attrs: `data-name="${esc(id)}"` })
    items.push({ sep: true })
    items.push({ label: 'Copy model ID', icon: 'copy', act: 'copy-text', attrs: `data-text="${esc(id)}" data-label="Model ID copied"` })
  } else if (kind === 'activity') {
    const item = state.activity.find((a) => a.id === id)
    if (!item) return []
    items.push({ label: 'Open request', icon: 'arrowUpRight', act: 'open-request', attrs: `data-id="${esc(item.id)}"` })
    items.push({ label: 'Copy request ID', icon: 'copy', act: 'copy-request-id', attrs: `data-id="${esc(item.id)}"` })
    items.push({ label: 'Open provider', icon: 'plug', act: 'open-provider', attrs: `data-id="${item.provider}"` })
    items.push({ sep: true })
    items.push({ label: 'Open activity log', icon: 'list', act: 'go', attrs: 'data-page="activity"' })
  } else if (kind === 'rule') {
    const rule = state.rules.find((r) => r.id === id)
    if (!rule) return []
    const idx = state.rules.findIndex((r) => r.id === id)
    items.push({ label: 'Edit rule', icon: 'pencil', act: 'open-rule', attrs: `data-id="${id}"` })
    items.push({ label: rule.on ? 'Pause rule' : 'Activate rule', icon: rule.on ? 'pause' : 'play', act: 'toggle-rule', attrs: `data-id="${id}"` })
    items.push({ label: 'Duplicate rule', icon: 'copy', act: 'duplicate-rule', attrs: `data-id="${id}"` })
    items.push({ label: 'Move up', icon: 'arrowUp', act: 'move-rule', attrs: `data-id="${id}" data-dir="-1"`, disabled: idx === 0 })
    items.push({ label: 'Move down', icon: 'arrowDown', act: 'move-rule', attrs: `data-id="${id}" data-dir="1"`, disabled: idx === state.rules.length - 1 })
    items.push({ sep: true })
    items.push({ label: 'Delete rule', icon: 'trash', act: 'delete-rule', attrs: `data-id="${id}"`, danger: true, disabled: state.rules.length <= 1 })
  } else if (kind === 'client') {
    items.push({ label: 'Configure client', icon: 'arrowUpRight', act: 'open-client', attrs: `data-id="${id}"` })
    items.push({ label: 'Setup steps', icon: 'key', act: 'client-setup', attrs: `data-id="${id}"` })
    items.push({ label: 'Copy endpoint', icon: 'copy', act: 'copy-text', attrs: `data-text="${GATEWAY_URL}" data-label="Endpoint copied"` })
  }
  return items
}

function contextHtml() {
  const c = ui.ctx
  if (!c) return ''
  const items = ctxItems(c.kind, c.id)
  if (!items.length) return ''
  const estH = items.reduce((h, it) => h + (it.sep ? 9 : 31), 40)
  const left = Math.max(8, Math.min(c.x, window.innerWidth - 216))
  const top = Math.max(8, Math.min(c.y, window.innerHeight - estH - 8))
  const inner = items
    .map((it) =>
      it.sep
        ? `<div class="ctx-sep" role="separator"></div>`
        : `<button type="button" role="menuitem" class="ctx-item${it.danger ? ' danger' : ''}" data-act="${it.act}" ${it.attrs || ''}${it.disabled ? ' disabled' : ''}>${it.icon ? icon(it.icon, 14) : ''}${esc(it.label)}</button>`,
    )
    .join('')
  return `<div class="ctx-menu" role="menu" aria-label="${c.kind} actions" data-s="left:${left}px;top:${top}px"><div class="ctx-cap">${esc(c.kind)}</div>${inner}</div>`
}

function renderOverlay() {
  const root = document.getElementById('overlay-root')
  if (!root) return
  root.innerHTML = drawerHtml() + modalHtml() + (ui.paletteOpen ? paletteHtml() : '') + contextHtml()
}
