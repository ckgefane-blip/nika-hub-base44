/* ------------------------------------------------------------ hub calls -- */

/* hubPost (00-core) is the writer for every POST on this page. The verbs below
   repeat its console-cookie and error handling for the reads and the single
   delete this page performs; like hubPost they throw on a refusal, so a
   handler can never report a success the Hub did not record. */
function hubFetch(method, path, body) {
  return fetch(path, {
    method: method,
    credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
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
function hubGet(path) {
  return hubFetch('GET', path)
}
function hubDelete(path) {
  return hubFetch('DELETE', path)
}

/* The interface prints a language's own name; the Hub stores a code (its
   LANGUAGES list). Both spellings are accepted so a saved value round-trips. */
const SETTINGS_LANGUAGE_CODES = {
  english: 'en',
  russian: 'ru',
  русский: 'ru',
  spanish: 'es',
  español: 'es',
  french: 'fr',
  français: 'fr',
  german: 'de',
  deutsch: 'de',
  portuguese: 'pt',
  'português': 'pt',
  'português (brasil)': 'pt',
  chinese: 'zh',
  '中文': 'zh',
  '中文（简体）': 'zh',
  yoruba: 'yo',
  'yorùbá': 'yo',
}

/* ------------------------------------------------------ overlay openers -- */


/* rc.112: live coding-tool-test progress. Status endpoint existed but UI
   never polled it, so owner saw start toast then nothing. Poll every 1s,
   show x/total, pass/fail, current model, bar; toast on finish. */
let toolTestPollTimer=null, toolTestToastShown=false, toolTestSawRunning=false;
function renderToolTestProgress(job){
  const el=document.getElementById('codingToolTestProgress'); if(!el||!job)return;
  const pct=job.percent!=null?job.percent:(job.total?Math.round(job.done_count/job.total*100):100);
  const cur=job.current?('Testing '+job.current.index+'/'+job.total+': '+job.current.model_id+' ('+job.current.provider+')'):(job.done?'Finished':'Starting\u2026');
  const secs=job.elapsed_ms!=null?Math.round(job.elapsed_ms/1000):0;
  el.style.display='block';
  el.innerHTML='<div data-s="font-weight:600;margin-bottom:6px">Coding tool test '+(job.done?(job.cancelled?'cancelled':'complete'):'running')+': '+job.done_count+'/'+job.total+' done \u00b7 '+job.passed+' passed \u00b7 '+job.failed+' failed \u00b7 '+secs+'s</div>'
    +'<div data-s="height:10px;background:#e5e7eb;border-radius:999px;overflow:hidden"><div data-s="height:100%;width:'+pct+'%;background:#0f766e;transition:width .4s"></div></div>'
    +'<div data-s="margin-top:6px;color:#475569">'+cur+'</div>'
    +(job.results&&job.results.length?'<div data-s="margin-top:6px">'+job.results.map(r=>(r.passed?'\u2713 ':'\u2717 ')+r.model_id+(r.reason?' \u2014 '+String(r.reason).slice(0,120):'')).join('<br>')+'</div>':'');
}
setInterval(()=>{if(document.getElementById('codingToolTestProgress')&&!toolTestPollTimer)pollToolTest();},1500);
function pollToolTest(){
  if(toolTestPollTimer)clearInterval(toolTestPollTimer);
  const tick=()=>hubGet('/api/coding-tool-test/status').then(r=>{
    if(!r.job){clearInterval(toolTestPollTimer);toolTestPollTimer=null;return;}
    if(!r.job.done)toolTestSawRunning=true;
    renderToolTestProgress(r.job);
    if(r.job.done){clearInterval(toolTestPollTimer);toolTestPollTimer=null;
      if(!toolTestToastShown&&toolTestSawRunning){toolTestToastShown=true;
        toast(r.job.cancelled?'Coding tool test cancelled':'Coding tool test complete',
          r.job.passed+'/'+r.job.total+' passed, '+r.job.failed+' failed. Auto can now use passed models.',r.job.passed?'ok':'err');}}
  }).catch(()=>{});
  tick(); toolTestPollTimer=setInterval(tick,1000);
}

function closeTransient() {
  ui.paletteOpen = false
  ui.ctx = null
  ui.popover = null
}

function openProvider(id, tab) {
  closeTransient()
  ui.modal = null
  ui.drawer = { type: 'provider', id: id }
  ui.providerTab = tab || 'overview'
  ui.providerTesting = false
  ui.providerTestResult = null
  paint()
}

function openModel(name) {
  closeTransient()
  ui.modal = null
  ui.drawer = { type: 'model', name: name }
  paint()
}

function openRequestById(id) {
  const item = state.activity.find((a) => a.id === id)
  if (!item) return
  closeTransient()
  ui.modal = null
  ui.drawer = { type: 'request', id: id, item: item }
  paint()
}

function openClient(id) {
  closeTransient()
  ui.modal = null
  ui.drawer = { type: 'client', id: id }
  ui.clientTab = 'setup'
  ui.clientSnippet = 'curl'
  paint()
}

function openRule(id, prefillTarget) {
  closeTransient()
  ui.modal = null
  const existing = id === 'new' ? null : state.rules.find((r) => r.id === id)
  if (id !== 'new' || state.page !== 'routing') {
    state.page = 'routing'
    setHash('routing')
  }
  ui.ruleDraft = existing
    ? { id: existing.id, name: existing.name, desc: existing.desc, cond: existing.cond, target: existing.target, fallback: existing.fallback, on: existing.on }
    : { id: null, name: '', desc: '', cond: 'Always', target: prefillTarget || (state.rules[0] ? state.rules[0].target : (state.models[0] ? state.models[0].name : '')), fallback: '', on: true }
  ui.drawer = { type: 'rule', id: id }
  paint({ top: true, focus: '#ruleName' })
}

function openConnect() {
  closeTransient()
  ui.drawer = null
  ui.connect = { step: 1, query: '', providerId: null, key: '', showKey: false, busy: false, error: '', selected: [], accountId: '' }
  ui.modal = { type: 'connect' }
  paint({ focus: '#connectSearch' })
}

function openManualModel() {
  closeTransient()
  ui.drawer = null
  const connected = state.providers.find((p) => p.status === 'connected' && D.catalog.some((c) => c.id === p.id))
  ui.manualModel = { providerId: connected ? connected.id : (D.catalog[0] ? D.catalog[0].id : 'custom'), modelId: '', displayName: '', capacityClass: 'free', contextLimit: '', quotaTokens: '', apiKey: '', accountId: '', baseUrl: '', providerName: '', addAnyway: false, busy: false, error: '' }
  ui.modal = { type: 'manual-model' }
  paint({ focus: '#manualModelId' })
}

function openDiscovery(highlight) {
  closeTransient()
  ui.drawer = null
  ui.discoveryHighlight = highlight && highlight.modelId ? highlight : null
  ui.discoveryMissing = ''
  ui.discoveryChecking = false
  ui.modal = { type: 'discovery' }
  const applySel = () => {
    const pending = state.discovery.filter((d) => !d.approved)
    if (ui.discoveryHighlight) {
      const hit = pending.filter((d) => (d.modelId === ui.discoveryHighlight.modelId || d.name === ui.discoveryHighlight.modelId)
        && (!ui.discoveryHighlight.provider || d.provider === ui.discoveryHighlight.provider))
      ui.discoverySel = hit.map((d) => d.id)
      ui.discoveryMissing = hit.length ? '' : ui.discoveryHighlight.modelId
    } else ui.discoverySel = pending.map((d) => d.id)
  }
  applySel()
  paint()
  /* rc.101: boot list goes stale — proposals found after boot were missing
     from this modal while their notification already showed. Always refetch
     the exact pending list from the Hub before the owner approves. */
  hubGet('/api/proposals').then((r) => {
    state.discovery = (r.proposals || []).map((p) => ({
      id: String(p.id), provider: p.provider || '', modelId: p.model_id || '',
      capacityClass: p.capacity_class || '', name: p.display_name || p.model_id || String(p.id),
      context: p.context_limit ?? null, priceIn: p.price_in ?? null, priceOut: p.price_out ?? null,
      found: p.created_at || '', note: 'Nothing is added until you click Approve / Add.',
    }))
    applySel()
    if (ui.modal && ui.modal.type === 'discovery') paint()
  }).catch(() => {})
}

function openEval() {
  closeTransient()
  ui.drawer = null
  ui.evalRunning = false
  ui.evalDone = false
  ui.evalResult = null
  ui.evalSuite = D.evalSuites[0]
  ui.evalModel = state.models[0] ? state.models[0].name : ''
  ui.modal = { type: 'eval' }
  paint()
}

function openBudget(id) {
  closeTransient()
  const b = state.budgets.find((x) => x.id === id)
  if (!b) return
  ui.drawer = null
  ui.budgetDraft = { limit: String(b.budget), paused: b.paused, error: '' }
  ui.modal = { type: 'budget', id: id }
  paint({ focus: '#budgetLimit' })
}

function openGuide() {
  closeTransient()
  ui.drawer = null
  ui.modal = { type: 'guide' }
  paint()
}

function openAbout() {
  closeTransient()
  ui.drawer = null
  ui.modal = { type: 'about' }
  paint()
}

function openProfile() {
  closeTransient()
  ui.drawer = null
  ui.profileDraft = { name: state.profile.name, avatar: state.profile.avatar, err: '' }
  ui.modal = { type: 'profile' }
  paint({ focus: '#profileName' })
}

function openPalette() {
  ui.popover = null
  ui.ctx = null
  ui.paletteOpen = true
  ui.paletteQuery = ''
  ui.paletteIndex = 0
  paint({ focus: '#palInput' })
}

function confirmAction(opts) {
  closeTransient()
  ui.modal = { type: 'confirm', title: opts.title, body: opts.body, confirmLabel: opts.confirmLabel, danger: opts.danger, action: opts.action }
  paint()
}

/* Data-terms consent: only these explicit owner clicks write it. State is
   updated from the Hub's response, never assumed. */
function applyTermsResult(id, terms) {
  const p = state.providers.find((x) => x.id === id)
  if (p && terms) {
    p.terms = {
      approved: !!terms.approved_internal,
      approvedAt: terms.approved_at || null,
      approvedBy: terms.approved_by || null,
      notes: terms.notes || '',
      termsClass: terms.terms_class || 'unknown',
      needsReconfirm: terms.terms_class === 'needs_reconfirm',
      allowedClasses: terms.approved_internal ? ['public', 'internal'] : ['public'],
    }
    p.termsApproved = !!terms.approved_internal
  }
  if (state.termsReconfirmation && terms && terms.approved_internal) {
    state.termsReconfirmation.providers = (state.termsReconfirmation.providers || [])
      .filter((x) => x.id !== id)
    state.termsReconfirmation.show = state.termsReconfirmation.providers.length > 0
  }
}
function setProviderTerms(id, approved) {
  if (ui.termsBusy) return
  ui.termsBusy = id
  paint()
  hubPost('/api/providers/' + encodeURIComponent(id) + '/terms', { approved_internal: approved })
    .then((r) => {
      ui.termsBusy = null
      applyTermsResult(id, r.terms)
      if (r.reconfirmation) state.termsReconfirmation = r.reconfirmation
      toast(approved ? 'Data terms approved' : 'Approval withdrawn',
        providerName(id) + (approved
          ? ' may now receive internal material.'
          : ' now receives public material only.'), approved ? 'ok' : 'info')
      paint()
    })
    .catch((e) => {
      ui.termsBusy = null
      toast('Data terms not changed', e.message, 'err')
      paint()
    })
}
function withdrawProviderTerms(id) {
  confirmAction({
    title: 'Withdraw data-terms approval for ' + providerName(id) + '?',
    body: 'Internal requests will no longer use this provider; it will receive public material only until you approve it again in Configuration → Data terms.',
    confirmLabel: 'Withdraw approval',
    danger: true,
    action: () => setProviderTerms(id, false),
  })
}

function disconnectProvider(id) {
  const p = state.providers.find((x) => x.id === id)
  if (!p) return
  const name = providerName(id)
  confirmAction({
    title: 'Disconnect ' + name + '?',
    body: 'Requests that would use this provider will fail over or be refused. Its models stay listed but cannot be reached until you connect it again with its Connect control. Its stored credentials are kept, not deleted.',
    confirmLabel: 'Disconnect provider',
    danger: true,
    action: () => {
      hubPost('/api/providers/' + encodeURIComponent(id) + '/disconnect', {})
        .then(() => {
          toast(name + ' disconnected', 'The Hub removed it from active routing.', 'info')
          window.setTimeout(() => location.reload(), 800)
        })
        .catch((e) => toast('Not disconnected', e.message, 'err'))
    },
  })
}

/* The owner's explicit connect/disconnect. Nothing here connects a provider on
   its own: a stored credential is verified by the Hub, and a provider with no
   credential opens the key form so the credential is requested as part of the
   same deliberate action. */
function toggleProvider(id) {
  const rec = state.providers.find((x) => x.id === id) || (state.detectedProviders || []).find((x) => x.id === id)
  if (!rec) return
  const st = rec.status || rec.state || 'not_configured'
  if (st === 'connecting') return
  if (st === 'connected' || st === 'rate_limited') {
    disconnectProvider(id)
    return
  }
  if (!rec.hasCredentials) {
    closeTransient()
    ui.drawer = null
    ui.connect = { step: 2, query: '', providerId: id, key: '', showKey: false, busy: false, error: '', selected: [], accountId: '' }
    ui.modal = { type: 'connect' }
    paint({ focus: '#connectKey' })
    return
  }
  rec.status = 'connecting'
  rec.state = 'connecting'
  ui.providerTesting = id
  paint()
  hubPost('/api/providers/' + encodeURIComponent(id) + '/connect', {})
    .then((r) => {
      toast(r.ok ? 'Connected' : 'Connection failed', providerName(id) + ' · ' + (r.note || ''), r.ok ? 'ok' : 'err')
      window.setTimeout(() => location.reload(), 900)
    })
    .catch((e) => {
      ui.providerTesting = null
      toast('Not connected', e.message, 'err')
      window.setTimeout(() => location.reload(), 900)
    })
}

function recheckProvider(id) {
  ui.providerTesting = id
  paint()
  /* The Hub probes the provider; the measured latency it records is what the
     screens then show, so no number is invented here. */
  hubPost('/api/models/health/check', {})
    .then(() => {
      toast('Health checked', providerName(id) + ' was probed by the Hub. Reloading its measured state…', 'ok')
      window.setTimeout(() => location.reload(), 900)
    })
    .catch((e) => {
      ui.providerTesting = null
      toast('Check failed', e.message, 'err')
      paint()
    })
}

/* The Hub keeps its fallback chains in its own stored order and exposes no
   reorder endpoint, so the list is left exactly as the Hub sent it. */
function ruleOrderUnavailable(rule) {
  toast('Order not changed', (rule ? '“' + rule.name + '” · ' : '') + 'the Hub orders its fallback chains itself and this console cannot reorder them yet. Nothing was changed.', 'info')
}

function moveRule(id, dir) {
  ruleOrderUnavailable(state.rules.find((r) => r.id === id) || null)
}

function duplicateRule(id) {
  const rule = state.rules.find((r) => r.id === id)
  toast('Not duplicated', (rule ? '“' + rule.name + '” · ' : '') + 'a copy needs the Hub model ids of the chain behind this rule, which this console does not carry yet. Nothing was created.', 'info')
}

function deleteRule(id) {
  const rule = state.rules.find((r) => r.id === id)
  if (!rule) return
  if (state.rules.length <= 1) {
    toast('Cannot delete the last rule', 'A gateway needs at least one route. Add another rule first.', 'err')
    return
  }
  confirmAction({
    title: 'Delete "' + rule.name + '"?',
    body: 'The Hub stores this rule as a fallback chain and will delete it; requests that named it will no longer resolve to it. This cannot be undone.',
    confirmLabel: 'Delete rule',
    danger: true,
    action: () => {
      hubDelete('/api/chains/' + encodeURIComponent(id))
        .then(() => {
          if (ui.ruleExpanded === id) ui.ruleExpanded = null
          toast('Rule deleted', '“' + rule.name + '” was deleted by the Hub. Reloading its own rule list…', 'info')
          window.setTimeout(() => location.reload(), 800)
        })
        .catch((e) => toast('Rule not deleted', e.message, 'err'))
    },
  })
}

/* Approving discovery proposals is a Hub write: /api/proposals/bulk turns the
   selected proposals into approved models. The page is then rebuilt from the
   Hub's own model list, so the "Added" state on screen is the Hub's. */
function approveDiscovery(ids) {
  return hubPost('/api/proposals/bulk', { action: 'add', ids: ids.slice() }).then((r) => {
    ui.modal = null
    ui.discoverySel = []
    const done = Number(r.done) || 0
    const failed = Number(r.failed) || 0
    toast(
      done ? 'Models added by the Hub' : 'No model was added',
      done + ' model' + (done === 1 ? '' : 's') + ' approved' + (failed ? ' · ' + failed + ' refused' : '') + ' · ' + (Number(r.remaining) || 0) + ' proposal(s) still pending. Reloading…',
      done ? 'ok' : 'err',
    )
    window.setTimeout(() => location.reload(), 900)
  })
}

/* A budget row is one client's monthly amount plus whether it may reach paid
   models; the Hub keeps both on that client's agent profile. */
function saveAgentBudget(id, label, opts) {
  const body = {}
  if (opts && opts.monthlyUsd !== undefined) body.monthly_usd = opts.monthlyUsd
  if (opts && opts.paused !== undefined) {
    body.allowed_classes = opts.paused ? ['free', 'limited_time_paid', 'local'] : ['free', 'limited_time_paid', 'paid', 'local']
  }
  return hubPost('/api/agents/' + encodeURIComponent(id) + '/profile', body).then((r) => {
    const prof = r.profile || {}
    toast(
      'Budget saved by the Hub',
      label + (prof.monthly_usd === undefined ? '' : ' · ' + fmtUsd(prof.monthly_usd) + ' per month') + ' · paid routes ' + (opts && opts.paused ? 'off' : 'on') + '. Reloading…',
      'ok',
    )
    window.setTimeout(() => location.reload(), 900)
  })
}

function runTester(value) {
  ui.testerQuery = value
  ui.testerResult = routeForRequest(value)
  const out = document.getElementById('testerOut')
  const inp = document.getElementById('testerInput')
  if (out) out.innerHTML = testerHtml()
  if (inp && inp.value !== value) inp.value = value
}

function updateTesterFromInput() {
  const inp = document.getElementById('testerInput')
  if (!inp) return
  ui.testerQuery = inp.value
  ui.testerResult = null
  const out = document.getElementById('testerOut')
  if (out) out.innerHTML = ''
}

/* -------------------------------------------------------- delegated click -- */

document.addEventListener('click', function (e) {
  const target = e.target
  if (target.classList && (target.classList.contains('modal-layer') || target.classList.contains('palette-layer'))) {
    if (target.classList.contains('modal-layer')) ui.modal = null
    else ui.paletteOpen = false
    paint()
    return
  }
  const el = target.closest('[data-act]')
  if (!el) {
    let changed = false
    if (ui.popover) {
      ui.popover = null
      changed = true
    }
    if (ui.ctx) {
      ui.ctx = null
      changed = true
    }
    if (changed) paint()
    return
  }
  const act = el.dataset.act
  if (ui.popover && act !== 'toggle-pop' && !el.closest('.pop-anchor')) ui.popover = null

  // palette items and context-menu items close their layer first, then run the action
  if (el.closest('.ctx-menu')) {
    ui.ctx = null
    paint()
  }
  if (el.closest('.palette-layer')) {
    if (act !== 'pal-choose') return
    const idx = Number(el.dataset.idx)
    ui.paletteOpen = false
    paint()
    runPaletteIndex(idx)
    return
  }
  if (act === 'pal-choose') {
    const idx = Number(el.dataset.idx)
    ui.paletteOpen = false
    paint()
    runPaletteIndex(idx)
    return
  }

  switch (act) {
    case 'go':
      go(el.dataset.page)
      break
    case 'playground-pick': {
      const ta = document.getElementById('playgroundPrompt')
      if (ta) ui.playgroundPrompt = ta.value
      ui.playgroundModel = el.dataset.model
      paint()
      break
    }
    case 'playground-send': {
      const sel = document.getElementById('playgroundModel')
      const ta = document.getElementById('playgroundPrompt')
      ui.playgroundModel = sel ? sel.value : ui.playgroundModel
      ui.playgroundPrompt = ta ? ta.value : ui.playgroundPrompt
      ui.playgroundBusy = true
      ui.playgroundResult = null
      paint()
      const started = Date.now()
      hubFetch('POST', '/api/playground/chat', { model: ui.playgroundModel, stream: false, classification: 'internal', messages: [{ role: 'user', content: ui.playgroundPrompt }] })
        .then((j) => {
          const text = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || JSON.stringify(j)
          ui.playgroundResult = { ok: true, text: String(text), meta: (j.model || ui.playgroundModel) + ' · ' + (Date.now() - started) + ' ms' }
        })
        .catch((e) => { ui.playgroundResult = { ok: false, text: e.message, meta: ui.playgroundModel + ' · ' + (Date.now() - started) + ' ms' } })
        .finally(() => { ui.playgroundBusy = false; paint() })
      break
    }
    case 'models-lists':
      ui.modelsShowLists = !ui.modelsShowLists
      if (ui.modelsShowLists) ui.listsSel = null
      paint(); if (ui.modelsShowLists) pollToolTest()
      break
    case 'list-check': {
      const sel = listsSelection().slice()
      const id = el.dataset.id
      ui.listsSel = sel.includes(id) ? sel.filter((x) => x !== id) : sel.concat([id])
      paint()
      break
    }
    case 'lists-select-all': {
      const q = String(ui.listsQuery || '').toLowerCase()
      const shown = state.models.filter((m) => (!m.modality || m.modality === 'chat')
        && (!q || (m.name + ' ' + providerName(m.provider)).toLowerCase().includes(q))).map((m) => m.id)
      ui.listsSel = Array.from(new Set(listsSelection().concat(shown)))
      paint()
      break
    }
    case 'lists-clear':
      ui.listsSel = []
      paint()
      break
    case 'lists-reset':
      hubPost('/api/client-model-lists', { client_id: ui.listsClient, model_ids: null }).then((r) => {
        state.clientModelLists = r.lists || {}
        ui.listsSel = null
        toast('Select list reset', 'Default free usable models. Refresh the Claude model picker.', 'ok')
        paint()
      }).catch((e) => toast('Not reset', e.message, 'err'))
      break
    case 'free-shortlist-refresh':
      hubPost('/api/free-shortlist/refresh', {}).then((r) => {
        toast('Free tiers refreshed \u2713', (r.count ?? 0) + ' verified free model(s) in the Auto shortlist (max 10, max 4 per provider)' + ((r.shortlist || []).length ? ': ' + r.shortlist.map((x) => x.rank + '. ' + x.model_id).join(', ') : '. None verified yet — a model enters after a real successful request.'), 'ok')
        paint()
      }).catch((e) => toast('Refresh failed', e.message, 'err'))
      break

    case 'coding-tool-test':
      fetch('/api/coding-tool-test/preview').then((r) => r.json()).then((p) => {
        if (!window.confirm('Test ' + p.eligible + ' eligible FREE models for coding?\nEstimated: ' + p.estimated_requests + ' requests, ~' + p.estimated_tokens + ' tokens. Paid/unknown models are never tested.')) return
        hubPost('/api/coding-tool-test/start', { confirm: true }).then((r) => {
          toolTestToastShown=false;toolTestSawRunning=true;
          toast('Coding tool test started', r.total + ' free model(s), ~' + r.estimated_tokens + ' tokens. Progress shows below the buttons. Cancel anytime.', 'ok');
          pollToolTest();
        })
          .catch((err) => toast('Not started', err.message, 'err'))
      }).catch((err) => toast('Preview failed', err.message, 'err'))
      break
    case 'coding-tool-test-cancel':
      hubPost('/api/coding-tool-test/cancel', {}).then(() => toast('Cancelling', 'Coding tool test will stop after current model.', 'ok'))
      break
    case 'lists-apply': {
      const sel = listsSelection()
      hubPost('/api/client-model-lists', { client_id: ui.listsClient, model_ids: sel }).then((r) => {
        state.clientModelLists = r.lists || {}
        ui.listsSel = null
        toast('Applied to all Claude clients \u2713', (r.picker_count ?? sel.length) + ' model(s) now in Claude picker + NIKA Hub Auto on top' + (r.picker_count < sel.length ? ' (' + (sel.length - r.picker_count) + ' selected are blocked/non-chat and excluded)' : '') + '. Close and reopen the Claude model picker.', 'ok')
        paint()
      }).catch((e) => toast('Select list not applied', e.message, 'err'))
      break
    }
    case 'toggle-collapse':
      state.collapsed = !state.collapsed
      paint()
      break
    case 'open-mobile':
      state.mobileNav = true
      paint()
      break
    case 'close-mobile':
      state.mobileNav = false
      paint()
      break
    case 'toggle-group': {
      const id = el.dataset.id
      state.groups[id] = !state.groups[id]
      paint()
      break
    }
    case 'toggle-pop': {
      const which = el.dataset.pop
      ui.popover = ui.popover === which ? null : which
      paint()
      break
    }
    case 'theme-toggle':
      toggleTheme()
      break
    case 'set-theme':
      state.theme = el.dataset.value
      ui.popover = null
      persist()
      applyTheme()
      paint()
      break
    case 'open-palette':
      openPalette()
      break
    /* Read state lives in the Hub's own notification store, so it is the Hub
       that marks them read; the badge then follows its record. */
    case 'mark-all-read':
      hubPost('/api/notifications/read', {})
        .then(() => {
          state.notifications = state.notifications.map((n) => ({ ...n, read: true }))
          toast('Marked read by the Hub', 'Every notification is recorded as read.', 'info')
          paint()
        })
        .catch((e) => toast('Not marked read', e.message, 'err'))
      break
    case 'update-check': checkForUpdate(true); break
    case 'update-apply': applyHubUpdate(); break
    case 'update-dismiss': dismissHubUpdate(el.dataset.version); break
    case 'update-feed-save':
    case 'update-feed-default': {
      const useDefault = act === 'update-feed-default';
      const manifest_url = useDefault ? '' : String(document.getElementById('updateFeedUrl')?.value || '').trim();
      if (!useDefault && !manifest_url) { toast('Feed URL required', 'Enter an HTTPS update manifest URL, or choose the built-in feed.', 'err'); break; }
      hubPost('/api/update/settings', { manifest_url }).then((r) => {
        toast('Update feed saved', r.message || 'Checking the selected feed…', 'ok');
        checkForUpdate(true);
      }).catch((err) => toast('Update feed not saved', err.message, 'err'));
      break
    }
    case 'note-open': {
      const id = el.dataset.id
      hubPost('/api/notifications/read', { id: id })
        .then(() => {
          state.notifications = state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n))
          paint()
        })
        .catch((e) => toast('Not marked read', e.message, 'err'))
      ui.popover = null
      if (id === 'n3') openDiscovery()
      else if (id === 'n2') {
        state.page = 'providers'
        setHash('providers')
        ui.drawer = { type: 'provider', id: 'cloudflare' }
        ui.providerTab = 'overview'
        paint({ top: true })
      } else if (id === 'n1') go('reliability')
      else if (id === 'n4') go('access')
      else if ((state.notifications.find((n) => n.id === id) || {}).kind === 'update_available') applyHubUpdate()
      else if (['free_model_available','model_awaiting_approval'].includes((state.notifications.find((n) => n.id === id) || {}).kind)) {
        const note = state.notifications.find((n) => n.id === id) || {}
        openDiscovery({ modelId: note.model_id || '', provider: note.provider_id || '' })
      }
      else go((state.notifications.find((n) => n.id === id) || {}).page || 'overview')
      break
    }
    case 'close-drawer':
      ui.drawer = null
      ui.providerTestResult = null
      ui.providerTesting = false
      ui.ruleDraft = null
      paint()
      break
    case 'close-modal':
      ui.modal = null
      ui.budgetDraft = null
      paint()
      break
    case 'confirm-no':
      ui.modal = null
      paint()
      break
    case 'confirm-yes': {
      const m = ui.modal
      ui.modal = null
      if (m && typeof m.action === 'function') m.action()
      else paint()
      break
    }
    case 'open-provider':
      openProvider(el.dataset.id)
      break
    case 'open-model':
      openModel(el.dataset.name)
      break
    case 'open-request':
      openRequestById(el.dataset.id)
      break
    case 'open-client':
      openClient(el.dataset.id)
      break
    case 'open-rule': {
      const prefill = el.dataset.target || undefined
      openRule(el.dataset.id, prefill)
      break
    }
    case 'open-connect':
      openConnect()
      break
    case 'open-manual-model':
      openManualModel()
      break
    case 'open-discovery':
      openDiscovery()
      break
    case 'manual-model-submit': {
      const d = ui.manualModel
      if (!d || d.busy) break
      const providerId = document.getElementById('manualModelProvider')?.value || d.providerId
      const preset = D.catalog.find((p) => p.id === providerId)
      const modelId = String(document.getElementById('manualModelId')?.value || d.modelId || '').trim()
      const capacityClass = document.getElementById('manualModelCapacity')?.value || d.capacityClass || 'free'
      if (!modelId) { d.error = 'Enter the exact model ID from the provider.'; paint({ focus: '#manualModelId' }); break }
      const payload = { model_id: modelId, capacity_class: capacityClass }
      const displayName = String(document.getElementById('manualModelDisplayName')?.value || d.displayName || '').trim()
      const apiKey = String(document.getElementById('manualModelApiKey')?.value || d.apiKey || '').trim()
      const accountId = String(document.getElementById('manualModelAccountId')?.value || d.accountId || '').trim()
      const baseUrl = String(document.getElementById('manualModelBaseUrl')?.value || d.baseUrl || '').trim()
      const providerName = String(document.getElementById('manualModelProviderName')?.value || d.providerName || '').trim()
      const contextLimit = String(document.getElementById('manualModelContextLimit')?.value || d.contextLimit || '').trim()
      const quotaTokens = String(document.getElementById('manualModelQuotaTokens')?.value || d.quotaTokens || '').trim()
      const addAnyway = !!document.getElementById('manualModelAddAnyway')?.checked
      if (displayName) payload.display_name = displayName
      if (apiKey) payload.api_key = apiKey
      if (addAnyway) payload.add_anyway = true
      if (contextLimit) payload.context_limit = Number(contextLimit)
      if (quotaTokens) payload.quota_tokens = Number(quotaTokens)
      if (providerId === 'custom') {
        payload.provider_name = providerName
        payload.base_url = baseUrl
      } else {
        payload.preset_id = providerId
        if (providerId === 'cloudflare') payload.account_id = accountId
        else if (preset && preset.account_specific) payload.base_url = baseUrl
      }
      Object.assign(d, { providerId, modelId, capacityClass, displayName, apiKey, accountId, baseUrl, providerName, contextLimit, quotaTokens, addAnyway, busy: true, error: '' })
      paint()
      hubPost('/api/models/manual', payload).then((result) => {
        const addedId = result.model && result.model.id ? result.model.id : providerId + '/' + modelId
        ui.modal = null
        ui.manualModel = null
        toast('Model added', addedId + ' was added. The provider remains disconnected until you connect it.', 'ok')
        paint()
        window.setTimeout(() => window.location.reload(), 650)
      }).catch((error) => {
        d.busy = false
        d.error = error.message || 'The model could not be added.'
        paint()
      })
      break
    }
    case 'open-eval':
      openEval()
      break
    case 'open-budget':
      openBudget(el.dataset.id)
      break
    case 'open-guide':
      openGuide()
      break
    case 'open-tour':
      if (window.NikaOnboarding) window.NikaOnboarding.open()
      break
    case 'open-about':
      openAbout()
      break
    case 'open-profile':
      openProfile()
      break
    case 'profile-upload': {
      const input = document.getElementById('profileFile')
      if (input) input.click()
      break
    }
    case 'profile-remove': {
      if (!ui.profileDraft) ui.profileDraft = { name: state.profile.name, avatar: '', err: '' }
      ui.profileDraft.avatar = ''
      ui.profileDraft.err = ''
      toast('Picture removed', 'Save to keep the change', 'info')
      paint()
      break
    }
    case 'profile-save': {
      const d = ui.profileDraft || { name: state.profile.name, avatar: state.profile.avatar }
      const name = String(d.name || '').trim()
      if (!name) {
        ui.profileDraft = { name: d.name || '', avatar: d.avatar || '', err: 'A display name is required.' }
        paint()
        break
      }
      /* The Hub keeps the owner name and picture in its settings, so it is the
         one that stores them. */
      hubPost('/api/profile', { name: name, avatar: d.avatar || '' })
        .then((r) => {
          const p = r.profile || { name: name, avatar: d.avatar || '' }
          state.profile = { ...state.profile, name: p.name || name, avatar: p.avatar || '' }
          persist()
          ui.profileDraft = null
          ui.modal = null
          toast('Profile saved by the Hub', 'Your display name and picture were stored in the Hub.', 'ok')
          paint()
        })
        .catch((e) => {
          if (ui.profileDraft) ui.profileDraft.err = e.message
          toast('Profile not saved', e.message, 'err')
          paint()
        })
      break
    }
    case 'copy-text':
      copyText(el.dataset.text || '', el.dataset.label || 'Copied')
      break
    case 'copy-request-id':
      copyText(el.dataset.id || '', 'Request ID copied')
      break
    case 'copy-gateway':
      copyText('http://127.0.0.1:' + (state.settings.port || '8317'), 'Gateway address copied')
      break

    /* providers */
    case 'filter-providers':
      ui.providersFilter = el.dataset.value
      paint()
      break
    case 'clear-provider-filters':
      ui.providersQuery = ''
      ui.providersFilter = 'all'
      paint({ focus: '#providerSearch' })
      break
    case 'provider-toggle':
      toggleProvider(el.dataset.id)
      break
    case 'recheck-provider':
      recheckProvider(el.dataset.id)
      break
    case 'provider-menu': {
      const r = el.getBoundingClientRect()
      ui.ctx = { kind: 'provider', id: el.dataset.id, x: Math.max(8, r.left - 160), y: r.bottom + 4 }
      paint()
      break
    }
    case 'provider-tab':
      ui.providerTab = el.dataset.tab
      paint()
      break
    case 'test-provider': {
      if (!ui.drawer || ui.drawer.type !== 'provider') break
      const pid = ui.drawer.id
      const p = state.providers.find((x) => x.id === pid)
      ui.providerTab = 'overview'
      ui.providerTesting = true
      ui.providerTestResult = null
      paint()
      /* The Hub does the probing; the outcome shown is the Hub's, never a
         latency this page made up. */
      hubPost('/api/models/health/check', {})
        .then(() => {
          ui.providerTesting = false
          toast('Test sent', providerName(pid) + ' was probed by the Hub. Reloading its measured state…', 'ok')
          window.setTimeout(() => location.reload(), 900)
        })
        .catch((e) => {
          ui.providerTesting = false
          ui.providerTestResult = { ok: false, text: e.message }
          paint()
        })
      break
    }
    case 'disconnect-provider':
      disconnectProvider(el.dataset.id)
      break
    case 'billing-toggle': {
      const prov=(state.providers||[]).find(x=>x.id===el.dataset.id)
      hubPost('/api/providers/'+encodeURIComponent(el.dataset.id)+'/billing',{on:el.dataset.on==='1',confirmed_no_billing:!!prov?.billingConfirmedNoBilling})
        .then(()=>{if(prov)prov.billingOn=el.dataset.on==='1';toast('Billing '+(el.dataset.on==='1'?'ON':'OFF'),providerName(el.dataset.id),'ok');paint()})
        .catch(e=>toast('Billing not changed',e.message,'err'))
      break }
    case 'billing-confirm': {
      const prov=(state.providers||[]).find(x=>x.id===el.dataset.id)
      const next=!prov?.billingConfirmedNoBilling
      if(next&&!confirm('Confirm you checked this provider console and this account cannot be charged? Unknown models become manually selectable after warning.'))break
      hubPost('/api/providers/'+encodeURIComponent(el.dataset.id)+'/billing',{on:!!prov?.billingOn,confirmed_no_billing:next})
        .then(()=>{if(prov)prov.billingConfirmedNoBilling=next;paint()})
        .catch(e=>toast('Billing not changed',e.message,'err'))
      break }
    case 'terms-approve':
      setProviderTerms(el.dataset.id, true)
      break
    case 'terms-withdraw':
      withdrawProviderTerms(el.dataset.id)
      break
    case 'terms-reconfirm-dismiss':
      ui.termsReconfirmDismissed = true
      paint()
      break
    case 'terms-reconfirm': {
      const listed = ((state.termsReconfirmation && state.termsReconfirmation.providers) || [])
        .map((x) => x.id)
      if (!listed.length || ui.termsReconfirmBusy) break
      ui.termsReconfirmBusy = true
      paint()
      hubPost('/api/providers/terms/reconfirm', { provider_ids: listed, approved_internal: true })
        .then((r) => {
          ui.termsReconfirmBusy = false
          ;(r.terms || []).forEach((t) => applyTermsResult(t.provider_id, t))
          if (r.reconfirmation) state.termsReconfirmation = r.reconfirmation
          toast('Data terms re-confirmed',
            listed.length + ' provider(s) may now receive internal material.', 'ok')
          paint()
        })
        .catch((e) => {
          ui.termsReconfirmBusy = false
          toast('Not approved', e.message, 'err')
          paint()
        })
      break
    }

    /* models */
    case 'sort-model': {
      const key = el.dataset.key
      if (ui.modelsSort === key) ui.modelsDir = ui.modelsDir === 1 ? -1 : 1
      else {
        ui.modelsSort = key
        ui.modelsDir = key === 'name' || key === 'provider' ? 1 : -1
      }
      paint()
      break
    }
    case 'clear-model-filters':
      ui.modelsQuery = ''
      ui.modelsProvider = 'all'
      ui.modelsLimit = 100
      paint({ focus: '#modelSearch' })
      break
    case 'models-more':
      ui.modelsLimit = (ui.modelsLimit || 100) + 200
      paint()
      break
    case 'use-model-route': {
      const name = el.dataset.name
      ui.drawer = null
      ui.modal = null
      closeTransient()
      openRule('new', name)
      break
    }
    case 'model-menu': {
      const r = el.getBoundingClientRect()
      ui.ctx = { kind: 'model', id: el.dataset.name, x: Math.max(8, r.left - 160), y: r.bottom + 4 }
      paint()
      break
    }

    /* page sections */
    case 'page-tab': {
      const page = el.dataset.page
      const key = page === 'routing' ? 'routingTab' : page === 'usage' ? 'usageTab' : 'accessTab'
      ui[key] = el.dataset.id
      if (window.scrollY > 140) paint({ top: true })
      else paint()
      break
    }
    case 'usage-showall':
      ui.usageShowAll = !ui.usageShowAll
      paint()
      break

    /* routing */
    case 'tester-preset':
      runTester(el.dataset.value)
      break
    case 'rule-expand':
      ui.ruleExpanded = ui.ruleExpanded === el.dataset.id ? null : el.dataset.id
      paint()
      break
    /* A paused rule is a chain the Hub has in its `chain_disabled` setting; the
       new list is rebuilt from the rules the Hub just sent. */
    case 'toggle-rule': {
      const id = el.dataset.id
      const rule = state.rules.find((r) => r.id === id)
      if (!rule) break
      const on = !rule.on
      const disabled = state.rules.filter((r) => !r.on).map((r) => r.id)
      const next = on ? disabled.filter((name) => name !== id) : disabled.concat([id])
      hubPost('/api/settings', { chain_disabled: JSON.stringify(next) })
        .then(() => {
          toast(on ? 'Rule activated by the Hub' : 'Rule paused by the Hub', '“' + rule.name + '” · recorded in the Hub’s routing settings. Reloading…', on ? 'ok' : 'info')
          window.setTimeout(() => location.reload(), 800)
        })
        .catch((e) => toast('Rule not changed', e.message, 'err'))
      break
    }
    case 'rule-menu': {
      const r = el.getBoundingClientRect()
      ui.ctx = { kind: 'rule', id: el.dataset.id, x: Math.max(8, r.left - 160), y: r.bottom + 4 }
      paint()
      break
    }
    case 'duplicate-rule':
      duplicateRule(el.dataset.id)
      break
    case 'move-rule':
      moveRule(el.dataset.id, Number(el.dataset.dir))
      break
    case 'delete-rule':
      deleteRule(el.dataset.id)
      break
    case 'toggle-policy': {
      /* The switch writes the Hub's own failover setting; the state shown is
         what the Hub stored, not a local flag. */
      const key = el.dataset.key
      const setting = { on429: 'failover_on429', on5xx: 'failover_on5xx', timeout: 'failover_onTimeout' }[key]
      if (!setting) break
      const next = !ui.policy[key]
      ui.policy[key] = next
      paint()
      hubPost('/api/settings', { [setting]: next })
        .then(() => toast('Failover policy saved', (next ? 'Enabled' : 'Disabled') + ' · stored by the Hub.', 'ok'))
        .catch((e) => {
          ui.policy[key] = !next
          paint()
          toast('Not saved', e.message, 'err')
        })
      break
    }
    /* The Hub has no endpoint that cancels a queued request, so the queue on
       screen is left exactly as the Hub reported it. */
    case 'queue-cancel': {
      const queued = ui.queue.find((q) => q.id === el.dataset.id)
      toast('Cancel not available from this console yet', (queued ? queued.task + ' · ' : '') + 'the Hub has no endpoint that cancels a queued request. The queue was not changed.', 'info')
      break
    }

    /* usage + traffic */
    case 'set-range':
      state.range = el.dataset.value
      paint()
      break
    case 'toggle-pause':
      state.paused = !state.paused
      paint()
      break
    case 'export-usage': {
      const factor = D.rangeFactors[state.range]
      const sorted = state.models.filter((m) => m.requests > 0).sort((a, b) => b.cost - a.cost)
      const csv = ['model,provider,requests,tokens,cost']
        .concat(sorted.map((m) => [m.name, providerName(m.provider), Math.round(m.requests * factor), Math.round(m.tokens * factor), (m.cost * factor).toFixed(2)].join(',')))
        .join('\n')
      downloadFile('nika-usage.csv', csv, 'text/csv')
      toast('Usage exported', 'nika-usage.csv was generated locally.', 'ok')
      break
    }
    case 'export-activity': {
      const rows = filteredActivity()
      const csv = ['time,requested,model,provider,status,latency_ms,tokens,client,path']
        .concat(rows.map((r) => [r.t, r.requested, r.model, r.provider, r.status, r.latency, r.tokens, r.client, r.path].join(',')))
        .join('\n')
      downloadFile('nika-activity.csv', csv, 'text/csv')
      toast('Activity exported', rows.length + ' rows written to nika-activity.csv', 'ok')
      break
    }

    /* activity filters */
    case 'activity-filter':
      ui.activityFilter = el.dataset.value
      paint()
      break
    case 'clear-activity-filters':
      ui.activityQuery = ''
      ui.activityFilter = 'all'
      ui.activityProvider = 'all'
      paint({ focus: '#activitySearch' })
      break

    /* studio */
    case 'alias-new':
      ui.aliasAdding = true
      ui.aliasNewName = ''
      ui.aliasNewTarget = ''
      paint({ focus: '#aliasNewName' })
      break
    case 'alias-edit': {
      const a = state.aliases.find((x) => x.alias === el.dataset.alias)
      if (!a) break
      ui.aliasEditing = a.alias
      ui.aliasEditTarget = a.target
      paint()
      break
    }
    case 'alias-cancel':
      ui.aliasEditing = null
      paint()
      break
    /* An alias is a Hub fallback chain (or one of the built-in auto:* models);
       the Hub needs the chain's slug name and its approved model ids, which
       this table only knows by display name. Nothing is written. */
    case 'alias-save': {
      const aliasName = el.dataset.alias
      const sel = document.getElementById('aliasEditTarget')
      const target = sel ? sel.value : ui.aliasEditTarget
      if (!target) break
      toast(
        'Alias not saved',
        aliasName + ' → ' + target + ' · the Hub stores aliases as fallback chains keyed by Hub model ids, and this table carries display names only. Nothing was changed.',
        'err',
      )
      paint()
      break
    }
    case 'alias-add-cancel':
      ui.aliasAdding = false
      paint()
      break
    case 'alias-add-save': {
      const nameEl = document.getElementById('aliasNewName')
      const targetEl = document.getElementById('aliasNewTarget')
      const alias = nameEl ? nameEl.value.trim() : ''
      const target = targetEl ? targetEl.value : ''
      if (!/^[a-z0-9][a-z0-9._-]{1,30}$/i.test(alias)) {
        toast('Alias not added', 'Use a short name with letters, numbers, dots, dashes or underscores.', 'err')
        break
      }
      if (state.aliases.some((a) => a.alias === alias)) {
        toast('Alias already exists', alias + ' is already in the alias table.', 'err')
        break
      }
      if (!target) {
        toast('Alias not added', 'Choose a model for the alias to route to.', 'err')
        break
      }
      /* Same reason as alias-save: a new alias would be a new fallback chain,
         which needs the target's Hub model id — not available here. */
      toast(
        'Alias not created',
        alias + ' → ' + target + ' · the Hub stores aliases as fallback chains keyed by Hub model ids, and this table carries display names only. Nothing was created.',
        'err',
      )
      paint()
      break
    }

    /* access */
    case 'toggle-budget-paid': {
      const id = el.dataset.id
      const b = state.budgets.find((x) => x.id === id)
      if (!b) break
      /* Only the paid-access switch is written here — the row's amount is left
         exactly as the Hub has it. */
      saveAgentBudget(id, b.name, { paused: !b.paused }).catch((e) => toast('Budget not changed', e.message, 'err'))
      break
    }
    case 'budget-toggle-paused':
      if (ui.budgetDraft) {
        ui.budgetDraft.paused = !ui.budgetDraft.paused
        paint()
      }
      break
    case 'budget-save': {
      const b = state.budgets.find((x) => x.id === ui.modal.id)
      if (!b || !ui.budgetDraft) break
      const input = document.getElementById('budgetLimit')
      const value = Number(input ? input.value : ui.budgetDraft.limit)
      if (!isFinite(value) || value < 0) {
        ui.budgetDraft.error = 'Enter a budget of zero or more.'
        paint({ focus: '#budgetLimit' })
        break
      }
      /* The Hub decides what an amount may be; this page does not invent a
         floor for it. */
      saveAgentBudget(b.id, b.name, { monthlyUsd: value, paused: ui.budgetDraft.paused })
        .then(() => {
          ui.modal = null
          ui.budgetDraft = null
        })
        .catch((e) => {
          ui.budgetDraft.error = e.message
          toast('Budget not saved', e.message, 'err')
          paint({ focus: '#budgetLimit' })
        })
      break
    }

    /* clients */
    case 'client-filter':
      ui.clientsFilter = el.dataset.value
      paint()
      break
    case 'clear-client-filters':
      ui.clientsQuery = ''
      ui.clientsFilter = 'all'
      paint({ focus: '#clientSearch' })
      break
    case 'scan-clients':
      /* The Hub's scan is read-only: it reports what it detects and writes no
         client config, so the page is rebuilt from its answer. */
      hubPost('/api/clients/detect/scan', {})
        .then((r) => {
          const s = r.summary || {}
          toast(
            'Scan finished — read-only',
            'The Hub detected ' + (Number(s.installed) || 0) + ' installed client(s), ' + (Number(s.connected) || 0) + ' connected, ' + (Number(s.detected) || 0) + ' detected, ' + (Number(s.needs_manual) || 0) + ' needing manual setup. No config was written. Reloading…',
            'info',
          )
          window.setTimeout(() => location.reload(), 1000)
        })
        .catch((e) => toast('Scan failed', e.message, 'err'))
      break
    case 'client-tab':
      ui.clientTab = el.dataset.tab
      paint()
      break
    case 'client-snippet':
      ui.clientSnippet = el.dataset.value
      paint()
      break
    /* Connecting a detected client is the Hub's own reconnect: it writes the
       client's config (backup first) and reports the status it reached.
       The second label is the act name the clients view still emits for this
       button; it is a markup identifier, not a claim, and can be dropped here
       once that view is renamed to client-connect. */
    case 'client-connect': {
      const id = el.dataset.id
      const base = clientList().find((c) => c.id === id)
      const label = base ? base.name : id
      toast('Connecting ' + label, 'The Hub is writing this client’s config and verifying the connection…', 'info')
      hubPost('/api/clients/' + encodeURIComponent(id) + '/reconnect', {})
        .then((r) => {
          toast('Hub result: ' + (r.status || 'recorded'), label + ' · ' + (r.note || 'The Hub recorded the outcome. Reloading…'), r.status === 'connected' ? 'ok' : 'info')
          window.setTimeout(() => location.reload(), 1000)
        })
        .catch((e) => toast('Not connected', e.message, 'err'))
      break
    }
    case 'client-setup': {
      ui.modal = { type: 'client-setup', id: el.dataset.id }
      paint({ top: true })
      break
    }
    /* Token create and rotate are the same Hub call: it revokes every active
       token and issues a fresh one. The token kept in this page is the Hub's
       own, so Setup steps shows what the Hub issued. */
    case 'client-token': {
      const id = el.dataset.id
      const base = clientList().find((c) => c.id === id)
      if (!base) break
      const mode = el.dataset.mode === 'revoke' ? 'revoke' : el.dataset.mode === 'rotate' ? 'rotate' : 'create'
      hubPost('/api/clients/' + encodeURIComponent(id) + '/tokens/' + (mode === 'revoke' ? 'revoke' : 'rotate'), {})
        .then((r) => {
          if (mode === 'revoke') {
            const tokens = { ...state.clientTokens }
            delete tokens[id]
            state.clientTokens = tokens
            toast('Token revoked by the Hub', base.name + ' · ' + (Number(r.revoked) || 0) + ' active token(s) revoked. Reloading…', 'info')
            window.setTimeout(() => location.reload(), 800)
            return
          }
          state.clientTokens = { ...state.clientTokens, [id]: String(r.token || '') }
          toast(
            mode === 'rotate' ? 'Token rotated by the Hub' : 'Token created by the Hub',
            (Number(r.revoked) ? Number(r.revoked) + ' old token(s) revoked. ' : '') + (r.note || 'Store this token now.') + ' ' + String(r.token || ''),
            'ok',
          )
          paint()
        })
        .catch((e) => toast('Token not changed', e.message, 'err'))
      break
    }
    case 'client-disconnect': {
      const id = el.dataset.id
      const base = clientList().find((c) => c.id === id)
      const label = base ? base.name : id
      hubPost('/api/clients/' + encodeURIComponent(id) + '/disconnect', {})
        .then((r) => {
          const tokens = { ...state.clientTokens }
          delete tokens[id]
          state.clientTokens = tokens
          toast('Disconnected by the Hub', label + ' · ' + (r.note || 'The Hub recorded the disconnect.') + ' Reloading…', 'info')
          window.setTimeout(() => location.reload(), 900)
        })
        .catch((e) => toast('Not disconnected', e.message, 'err'))
      break
    }
    /* The Hub cannot send a request on a client's behalf, so no test is run and
       nothing on screen changes. */
    case 'client-test': {
      const id = el.dataset.id
      const base = clientList().find((c) => c.id === id)
      toast(
        'Test not available from this console yet',
        (base ? base.name : id) + ' · the Hub has no endpoint that sends a request as a client. Send one message from the app itself and its real request will appear in Activity.',
        'info',
      )
      break
    }

    /* settings */
    case 'sign-out':
      hubPost('/api/auth/logout', {}).catch(function () {}).finally(function () { location.replace('/') })
      break
    case 'biometric-toggle': {
      /* Windows Hello enable/disable, wired end to end: status -> register
         options -> platform credential -> register; remove when enabled.
         Password sign-in always remains as fallback. */
      const b64uToBuf = (s) => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b.buffer }
      const bufToB64u = (buf) => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
      hubGet('/api/auth/biometric/status').then(function (st) {
        if (st && st.available) {
          return hubPost('/api/auth/biometric/remove', {}).then(function () {
            toast('Windows Hello unlock disabled', 'Password sign-in remains available.', 'ok')
          })
        }
        if (!window.PublicKeyCredential || !navigator.credentials) throw new Error('Windows Hello / passkeys are not available in this window. Password sign-in still works.')
        return hubPost('/api/auth/biometric/register/options', {}).then(function (o) {
          o.challenge = b64uToBuf(o.challenge)
          o.user.id = b64uToBuf(o.user.id)
          o.excludeCredentials = (o.excludeCredentials || []).map(function (c) { return { type: c.type, id: b64uToBuf(c.id) } })
          return navigator.credentials.create({ publicKey: o })
        }).then(function (cred) {
          return hubPost('/api/auth/biometric/register', { response: {
            id: cred.id,
            clientDataJSON: bufToB64u(cred.response.clientDataJSON),
            attestationObject: bufToB64u(cred.response.attestationObject),
          } })
        }).then(function () {
          toast('Windows Hello unlock enabled', 'Next sign-in shows “Unlock with Windows Hello”. Your password always works too.', 'ok')
        })
      }).catch(function (e) { toast('Windows Hello unlock', e.message, 'err') })
      break
    }
    case 'settings-section':
      ui.settingsSection = el.dataset.id
      paint()
      break
    case 'settings-discard':
      ui.settingsDraft = null
      paint({ focus: '#settingsDirtyText' })
      break
    case 'settings-save': {
      const d = ensureSettingsDraft()
      /* The Hub's settings endpoint accepts only its own allowlist of keys, so
         the interface's field names are mapped onto them here and a field with
         no Hub key is not sent at all. */
      const body = {}
      const skipped = []
      const text = (v) => String(v === null || v === undefined ? '' : v)
      if (d.gatewayName !== undefined) body.gateway_name = text(d.gatewayName).trim() || 'NIKA Hub'
      if (d.defaultProvider) body.default_provider = text(d.defaultProvider)
      if (d.defaultModel) body.default_model = text(d.defaultModel)
      const timeout = Number(d.timeout)
      if (isFinite(timeout) && timeout > 0) body.request_timeout_s = Math.max(1, Math.min(300, Math.round(timeout)))
      const retries = Number(d.retries)
      if (isFinite(retries)) body.routing_retries = Math.max(0, Math.min(5, Math.round(retries)))
      body.auto_retry = d.autoRetry ? '1' : '0'
      body.stream_responses = d.streaming ? '1' : '0'
      body.body_capture = d.logPrompts ? '1' : '0'
      body.require_local_key = d.requireKey ? '1' : '0'
      const alv = Number(d.autoLockValue)
      if (isFinite(alv) && alv >= 0) body.auto_lock_seconds = String(alv === 0 ? 0 : Math.max(15, Math.min(86400, Math.round(alv * (d.autoLockUnit === 'minutes' ? 60 : 1)))))
      if (d.confidentialRouting) body.confidential_routing = text(d.confidentialRouting) === 'approved_cloud' ? 'approved_cloud' : 'local_only'
      if (d.retention) body.activity_retention = text(d.retention)
      const hubSettings = D.settings || {}
      if (text(d.language) && text(d.language) !== text(hubSettings.language)) {
        const code = SETTINGS_LANGUAGE_CODES[text(d.language).toLowerCase()]
        if (code) body.language = code
        else skipped.push('language')
      }
      /* The port belongs to the process that serves this page and has no
         settings key, so a changed port is reported, never pretended. */
      if (text(d.port) !== text(hubSettings.port)) skipped.push('local port')
      hubPost('/api/settings', body)
        .then((r) => {
          ui.settingsDraft = null
          const saved = Object.keys(r.settings || {}).length
          toast(
            'Settings saved by the Hub',
            saved + ' setting' + (saved === 1 ? '' : 's') + ' stored' +
              (skipped.length ? ' · not changed: ' + skipped.join(', ') + ' (fixed by the Hub process)' : '') +
              '. Reloading from the Hub…',
            'ok',
          )
          window.setTimeout(() => location.reload(), 900)
        })
        .catch((e) => toast('Settings not saved', e.message, 'err'))
      break
    }
    case 'settings-theme':
      state.theme = el.dataset.value
      applyTheme()
      paint()
      break
    case 'setting-toggle': {
      const d = ensureSettingsDraft()
      const key = el.dataset.key
      d[key] = !d[key]
      paint()
      break
    }
    case 'setting-seg': {
      const d = ensureSettingsDraft()
      const key = el.dataset.key
      if (key) d[key] = el.dataset.value
      paint()
      break
    }
    /* Interface preferences only: every record on screen belongs to the Hub, so
       this file carries none of them. */
    case 'diagnostics-bundle': {
      hubGet('/api/diagnostics/bundle').then((bundle) => {
        downloadFile('nika-diagnostics.json', JSON.stringify(bundle, null, 2), 'application/json')
        toast('Diagnostic bundle generated', 'nika-diagnostics.json — secrets scrubbed. Share it for support.', 'ok')
      }).catch((err) => toast('Diagnostic bundle failed', err.message, 'err'))
      break
    }
    case 'export-state': {
      const payload = {
        kind: 'nika-hub-interface-preferences',
        exportedAt: new Date().toISOString(),
        note: 'Interface preferences only. This file contains no Hub records: providers, models, routing rules, aliases, budgets, clients and usage are read from the Hub on every load.',
        preferences: {
          theme: state.theme,
          collapsed: state.collapsed,
          groups: state.groups,
          range: state.range,
        },
      }
      downloadFile('nika-hub-interface-preferences.json', JSON.stringify(payload, null, 2), 'application/json')
      toast('Interface preferences exported', 'nika-hub-interface-preferences.json — theme, navigation and range only. It contains no Hub records.', 'ok')
      break
    }
    case 'reset-demo':
      confirmAction({
        title: 'Reset interface preferences?',
        body: 'Interface preferences saved in this browser will be cleared. Records in the Hub are not touched.',
        confirmLabel: 'Reset preferences',
        danger: true,
        action: () => {
          clearPersisted()
          const fresh = initState()
          fresh.page = 'settings'
          state = fresh
          ui.settingsDraft = null
          ui.settingsSection = 'general'
          ui.drawer = null
          ui.queue = clone(D.queue)
          ui.trafficFeed = null
          ui.trafficArrivals = 0
          ui.aliasEditing = null
          ui.aliasAdding = false
          applyTheme()
          paint({ top: true })
          toast('Interface preferences reset', 'Theme and navigation preferences in this browser were cleared. Every record on screen is still the Hub’s own.', 'ok')
        },
      })
      break

    /* routing rule editor */
    case 'rule-draft-toggle':
      if (ui.ruleDraft) {
        ui.ruleDraft.on = !ui.ruleDraft.on
        paint()
      }
      break
    case 'rule-save': {
      const d = ui.ruleDraft
      if (!d) break
      const err = document.getElementById('ruleError')
      let message = ''
      if (!d.name || !d.name.trim()) message = 'Give the rule a name so it can be recognised in the list.'
      else if (!d.target) message = 'Choose the model that should answer when this rule matches.'
      /* The Hub stores a routing rule as a fallback chain: a slug name, the
         approved model ids it may answer with, and an on/off switch. It has no
         field for the condition or the description this editor collects, so
         saving would silently drop them. The editor stays open, unchanged, and
         says so instead of inventing a rule. */
      if (!message) {
        message =
          'Not saved: the Hub stores routing rules as fallback chains (a name, its approved model ids and an on/off switch) and has no field for this condition or description. Nothing was changed.'
      }
      if (err) {
        err.textContent = message
        err.style.display = 'block'
      }
      toast('Rule not saved', 'This editor cannot be expressed as a Hub fallback chain yet — nothing was changed.', 'err')
      focusSelector('#ruleName', true)
      break
    }

    /* connect flow */
    case 'connect-choose':
      ui.connect.providerId = el.dataset.id
      ui.connect.error = ''
      paint()
      break
    case 'connect-continue':
      if (!ui.connect.providerId) {
        ui.connect.error = 'Choose a provider first.'
        paint()
        break
      }
      ui.connect.error = ''
      ui.connect.step = 2
      paint({ focus: '#connectKey' })
      break
    case 'connect-toggle-key':
      ui.connect.showKey = !ui.connect.showKey
      paint({ focus: '#connectKey' })
      break
    case 'connect-back':
      ui.connect.error = ''
      ui.connect.busy = false
      if (ui.connect.step === 3) {
        ui.connect.step = 2
        paint({ focus: '#connectKey' })
      } else {
        ui.connect.step = 1
        paint({ focus: '#connectSearch' })
      }
      break
    case 'connect-check': {
      const c = ui.connect
      if (!c) break
      if (!c.key || c.key.trim().length < 8) {
        c.error = 'Paste the provider’s API key first — the Hub tests it when the provider is added.'
        paint({ focus: '#connectKey' })
        break
      }
      c.error = ''
      /* The Hub verifies the key with a real request and reads the provider's
         own model list; that answer is the catalogue the next step shows. */
      c.busy = true
      paint()
      hubPost('/api/connect/' + encodeURIComponent(c.providerId), { api_key: c.key.trim(), ...(c.providerId === 'cloudflare' ? { account_id: c.accountId.trim() } : {}) })
        .then((r) => {
          const models = Array.isArray(r.models) ? r.models : []
          ui.connect.models = models
          /* Only a pending entry can be added, and it is added by its proposal id. */
          ui.connect.selected = models.filter((m) => m.state === 'pending' && m.proposal_id).map((m) => m.proposal_id)
          ui.connect.busy = false
          ui.connect.step = 3
          paint()
        })
        .catch((e) => {
          if (!ui.connect) return
          ui.connect.busy = false
          ui.connect.error = e.message
          paint({ focus: '#connectKey' })
        })
      break
    }
    case 'connect-toggle-model': {
      const c = ui.connect
      const name = el.dataset.name
      if (c.selected.indexOf(name) > -1) c.selected = c.selected.filter((x) => x !== name)
      else c.selected = c.selected.concat([name])
      paint()
      break
    }
    case 'connect-select-new': {
      const c = ui.connect
      const pool = (c.models || []).filter((m) => m.state === 'pending' && m.proposal_id).map((m) => m.proposal_id)
      c.selected = c.selected.length === pool.length ? [] : pool
      paint()
      break
    }
    case 'connect-finish': {
      const c = ui.connect
      if (!c || !c.selected.length) break
      /* The Hub owns the write: the selected proposals become approved models
         in one call, and the page is rebuilt from the Hub's own list. */
      hubPost('/api/proposals/bulk', { action: 'add', ids: c.selected.slice() })
        .then((r) => {
          const done = Number(r.done) || 0
          ui.modal = null
          ui.connect = null
          toast('Models added', done + ' model' + (done === 1 ? '' : 's') + ' approved · reloading from the Hub…', 'ok')
          window.setTimeout(() => location.reload(), 900)
        })
        .catch((e) => toast('Models not added', e.message, 'err'))
      break
    }

    /* discovery */
    case 'disc-toggle': {
      const id = el.dataset.id
      if (ui.discoverySel.indexOf(id) > -1) ui.discoverySel = ui.discoverySel.filter((x) => x !== id)
      else ui.discoverySel = ui.discoverySel.concat([id])
      paint()
      break
    }
    /* A real discovery run asks each connected provider for its model list and
       records what it finds as proposals; the page is then rebuilt from them. */
    case 'disc-check': {
      const targets = state.providers.filter((p) => p.status === 'connected' || p.status === 'rate_limited')
      if (!targets.length) {
        toast('No provider to check', 'Discovery asks a provider for its model list, so connect at least one provider first.', 'info')
        break
      }
      ui.discoveryChecking = true
      paint()
      let found = 0
      let added = 0
      const failures = []
      targets
        .reduce(
          (chain, provider) =>
            chain.then(() =>
              hubPost('/api/discover', { provider_id: provider.id })
                .then((r) => {
                  found += Number(r.discovered) || 0
                  added += Number(r.proposals_added) || 0
                })
                .catch((e) => failures.push(providerName(provider.id) + ': ' + e.message)),
            ),
          Promise.resolve(),
        )
        .then(() => {
          ui.discoveryChecking = false
          toast(
            'Discovery finished',
            found + ' model(s) listed by ' + targets.length + ' provider(s) · ' + added + ' new proposal(s)' +
              (failures.length ? ' · ' + failures.length + ' failed (' + failures[0] + ')' : '') +
              '. Reloading the Hub’s proposal list…',
            added ? 'ok' : 'info',
          )
          window.setTimeout(() => location.reload(), 1100)
        })
      break
    }
    case 'disc-approve-one': {
      approveDiscovery([el.dataset.id]).catch((e) => toast('Not added', e.message, 'err'))
      break
    }
    case 'disc-add': {
      const ids = ui.discoverySel.slice()
      if (!ids.length) break
      approveDiscovery(ids)
        .catch((e) => toast('Not added', e.message, 'err'))
      break
    }

    /* The Hub runs a suite against Hub model ids; the dialog carries display
       names, so both are resolved from the Hub first. The score shown is the
       one the Hub measured and stored — nothing is scored in this page. */
    case 'eval-run': {
      if (ui.evalRunning || ui.evalDone) break
      const suiteName = ui.evalSuite
      const modelName = ui.evalModel
      if (!suiteName || !modelName) {
        toast('Nothing to run', 'Choose a suite and a model first.', 'err')
        break
      }
      ui.evalRunning = true
      ui.evalResult = null
      paint()
      const chosen = state.models.find((m) => m.name === modelName) || null
      Promise.all([hubGet('/api/quality'), hubGet('/api/models')])
        .then((results) => {
          const quality = results[0] || {}
          const models = results[1] || {}
          const suite = (quality.suites || []).find((s) => s.name === suiteName)
          if (!suite) throw new Error('The Hub has no suite named “' + suiteName + '”. Nothing was run.')
          const matches = (models.models || []).filter(
            (m) => (m.upstream_id === modelName || m.display_name === modelName) && (!chosen || !chosen.provider || m.provider === chosen.provider),
          )
          if (matches.length !== 1) {
            throw new Error('Could not match “' + modelName + '” to exactly one Hub model, so nothing was run.')
          }
          return hubPost('/api/quality/suites/' + encodeURIComponent(suite.id) + '/run', { model_ids: [matches[0].id] })
        })
        .then((r) => {
          const run = (r.runs || [])[0] || null
          const score = run && run.score !== null && run.score !== undefined ? run.score : null
          ui.evalRunning = false
          ui.evalDone = true
          ui.evalResult = score === null ? null : { score: score }
          toast(
            score === null ? 'Run recorded without a score' : 'Evaluation complete',
            (r.note ? r.note + ' ' : '') +
              (score === null ? 'The Hub stored the run but measured no score for ' + modelName + '.' : modelName + ' scored ' + score + '/100 — the Hub stored the run.'),
            score === null ? 'info' : 'ok',
          )
          paint()
        })
        .catch((e) => {
          ui.evalRunning = false
          ui.evalDone = false
          toast('Evaluation not run', e.message, 'err')
          paint()
        })
      break
    }
  }
})

/* ---------------------------------------------------------- input events -- */

function updateSettingField(el) {
  const d = ensureSettingsDraft()
  const key = el.dataset.setting
  let val = el.value
  if (key === 'port') {
    val = val.replace(/[^0-9]/g, '').slice(0, 5)
    if (el.value !== val) el.value = val
  }
  d[key] = val
  if (key === 'language') {
    state.settings = { ...state.settings, language: val }
    paint()
    return
  }
  const chip = document.querySelector('.setting-row-control .chip')
  if (key === 'port' && chip && chip.textContent.indexOf('http://127.0.0.1:') === 0) chip.textContent = 'http://127.0.0.1:' + (val || '8317')
  syncSettingsBar()
}

document.addEventListener('input', function (e) {
  const el = e.target
  if (!el || !el.id && !el.dataset) return
  const id = el.id
  if (id === 'providerSearch') {
    ui.providersQuery = el.value
    paint({ focus: '#providerSearch' })
  } else if (id === 'listsSearch') {
    ui.listsQuery = el.value
    paint({ focus: '#listsSearch' })
  } else if (id === 'listsClient') {
    ui.listsClient = el.value
    ui.listsSel = null
    paint()
  } else if (id === 'modelSearch') {
    ui.modelsQuery = el.value
    ui.modelsLimit = 100
    paint({ focus: '#modelSearch' })
  } else if (id === 'activitySearch') {
    ui.activityQuery = el.value
    paint({ focus: '#activitySearch' })
  } else if (id === 'clientSearch') {
    ui.clientsQuery = el.value
    paint({ focus: '#clientSearch' })
  } else if (id === 'testerInput') {
    updateTesterFromInput()
  } else if (id === 'palInput') {
    ui.paletteQuery = el.value
    ui.paletteIndex = 0
    renderPaletteList()
  } else if (id === 'connectSearch' && ui.connect) {
    ui.connect.query = el.value
    paint({ focus: '#connectSearch' })
  } else if (id === 'connectKey' && ui.connect) {
    ui.connect.key = el.value
  } else if (id === 'connectAccountId' && ui.connect) {
    ui.connect.accountId = el.value
  } else if (ui.manualModel && id === 'manualModelId') {
    ui.manualModel.modelId = el.value
  } else if (ui.manualModel && id === 'manualModelDisplayName') {
    ui.manualModel.displayName = el.value
  } else if (ui.manualModel && id === 'manualModelApiKey') {
    ui.manualModel.apiKey = el.value
  } else if (ui.manualModel && id === 'manualModelAccountId') {
    ui.manualModel.accountId = el.value
  } else if (ui.manualModel && id === 'manualModelBaseUrl') {
    ui.manualModel.baseUrl = el.value
  } else if (ui.manualModel && id === 'manualModelProviderName') {
    ui.manualModel.providerName = el.value
  } else if (ui.manualModel && id === 'manualModelContextLimit') {
    ui.manualModel.contextLimit = el.value
  } else if (ui.manualModel && id === 'manualModelQuotaTokens') {
    ui.manualModel.quotaTokens = el.value
  } else if (id === 'budgetLimit' && ui.budgetDraft) {
    ui.budgetDraft.limit = el.value
  } else if (id === 'calcIn') {
    ui.calcIn = el.value
    updateCalcResult()
  } else if (id === 'calcOut') {
    ui.calcOut = el.value
    updateCalcResult()
  } else if (id === 'calcReq') {
    ui.calcReq = el.value
    updateCalcResult()
  } else if (id === 'profileName') {
    if (!ui.profileDraft) ui.profileDraft = { name: state.profile.name, avatar: state.profile.avatar, err: '' }
    ui.profileDraft.name = el.value
    if (ui.profileDraft.err) ui.profileDraft.err = ''
  } else if (el.dataset && el.dataset.setting) {
    updateSettingField(el)
  } else if (el.dataset && el.dataset.ruleField && ui.ruleDraft) {
    const field = el.dataset.ruleField
    ui.ruleDraft[field] = el.value
    if (field === 'cond') {
      const help = document.getElementById('ruleCondHelp')
      if (help) help.textContent = condDescription(el.value)
    }
  } else if (id === 'aliasNewName') {
    ui.aliasNewName = el.value
  }
})

document.addEventListener('change', function (e) {
  const el = e.target
  if (!el) return
  if (el.id === 'modelProvider') {
    ui.modelsProvider = el.value
    paint()
  } else if (el.id === 'playgroundModel') {
    ui.playgroundModel = el.value
    paint()
  } else if (el.id === 'manualModelProvider' && ui.manualModel) {
    ui.manualModel.providerId = el.value
    paint()
  } else if (el.id === 'manualModelCapacity' && ui.manualModel) {
    ui.manualModel.capacityClass = el.value
  } else if (el.id === 'manualModelAddAnyway' && ui.manualModel) {
    ui.manualModel.addAnyway = !!el.checked
  } else if (el.id === 'activityProvider') {
    ui.activityProvider = el.value
    paint()
  } else if (el.id === 'calcModel') {
    ui.calcModel = el.value
    updateCalcResult()
  } else if (el.id === 'evalSuite') {
    ui.evalSuite = el.value
  } else if (el.id === 'evalModel') {
    ui.evalModel = el.value
  } else if (el.id === 'aliasNewTarget') {
    ui.aliasNewTarget = el.value
  } else if (el.id === 'profileFile') {
    const file = el.files && el.files[0]
    if (!file) return
    if (!ui.profileDraft) ui.profileDraft = { name: state.profile.name, avatar: '', err: '' }
    if (!file.type || file.type.indexOf('image/') !== 0) {
      ui.profileDraft.err = 'That file is not an image. Choose a PNG, JPG or SVG.'
      paint()
      return
    }
    if (file.size > 250000) {
      ui.profileDraft.err = 'That image is larger than 250 KB.'
      paint()
      return
    }
    const reader = new FileReader()
    reader.onload = function () {
      if (!ui.profileDraft) ui.profileDraft = { name: state.profile.name, avatar: '', err: '' }
      ui.profileDraft.avatar = String(reader.result)
      ui.profileDraft.err = ''
      toast('Picture loaded', 'Save to keep it')
      paint()
    }
    reader.onerror = function () {
      if (ui.profileDraft) ui.profileDraft.err = 'That file could not be read as an image.'
      toast('Upload failed', 'The browser could not read that file', 'err')
      paint()
    }
    reader.readAsDataURL(file)
  } else if (el.dataset && el.dataset.setting) {
    updateSettingField(el)
  } else if (el.dataset && el.dataset.ruleField && ui.ruleDraft) {
    ui.ruleDraft[el.dataset.ruleField] = el.value
    if (el.dataset.ruleField === 'cond') {
      const help = document.getElementById('ruleCondHelp')
      if (help) help.textContent = condDescription(el.value)
    }
  } else if (el.id === 'accessCeiling') {
    const next = Math.max(0, Math.round((Number(el.value.replace(/[^0-9.]/g, '')) || 0) * 100) / 100)
    state.routing = { ...state.routing, ceiling: next }
    paint()
  } else if (el.dataset && el.dataset.capId) {
    const next = Math.max(0, Math.round((Number(el.value.replace(/[^0-9.]/g, '')) || 0) * 100) / 100)
    state.routing = { ...state.routing, caps: { ...(state.routing.caps || {}), [el.dataset.capId]: next } }
    paint()
  }
})

document.addEventListener('submit', function (e) {
  if (e.target && e.target.id === 'testerForm') {
    e.preventDefault()
    const inp = document.getElementById('testerInput')
    runTester(inp ? inp.value : ui.testerQuery)
  }
})

/* ------------------------------------------------------------ keyboard -- */

document.addEventListener('keydown', function (e) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (ui.paletteOpen) {
      ui.paletteOpen = false
      paint()
    } else openPalette()
    return
  }
  if (ui.paletteOpen && e.target && e.target.id === 'palInput') {
    const count = paletteItems().slice(0, 48).length
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      ui.paletteIndex = count ? (ui.paletteIndex + 1) % count : 0
      renderPaletteList()
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      ui.paletteIndex = count ? (ui.paletteIndex - 1 + count) % count : 0
      renderPaletteList()
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      const idx = ui.paletteIndex
      ui.paletteOpen = false
      paint()
      runPaletteIndex(idx)
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      return
    }
  }
  if (e.key === 'Escape') {
    if (ui.ctx) {
      ui.ctx = null
      paint()
    } else if (ui.paletteOpen) {
      ui.paletteOpen = false
      paint()
    } else if (ui.modal) {
      ui.modal = null
      ui.budgetDraft = null
      paint()
    } else if (ui.popover) {
      ui.popover = null
      paint()
    } else if (ui.drawer) {
      ui.drawer = null
      ui.ruleDraft = null
      ui.providerTestResult = null
      ui.providerTesting = false
      paint()
    } else if (state.mobileNav) {
      state.mobileNav = false
      paint()
    }
  }
})

/* -------------------------------------------------------- context menus -- */

document.addEventListener('contextmenu', function (e) {
  const el = e.target.closest('[data-ctx-kind]')
  if (!el) return
  e.preventDefault()
  ui.ctx = { kind: el.dataset.ctxKind, id: el.dataset.ctxId, x: e.clientX, y: e.clientY }
  ui.popover = null
  ui.paletteOpen = false
  paint()
})

/* ----------------------------------------------------------- rule drag -- */

document.addEventListener('dragstart', function (e) {
  const handle = e.target.closest ? e.target.closest('.rule-handle') : null
  if (!handle) return
  const row = handle.closest('.rule-row')
  if (!row) return
  ui.ruleDrag = row.dataset.ruleId
  row.classList.add('dragging')
  try {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', ui.ruleDrag)
  } catch (err) {}
})

document.addEventListener('dragover', function (e) {
  if (!ui.ruleDrag) return
  const row = e.target.closest ? e.target.closest('.rule-row') : null
  if (!row) return
  e.preventDefault()
  document.querySelectorAll('.rule-row').forEach((r) => r.classList.toggle('drop-before', r === row && r.dataset.ruleId !== ui.ruleDrag))
})

document.addEventListener('drop', function (e) {
  if (!ui.ruleDrag) return
  const row = e.target.closest ? e.target.closest('.rule-row') : null
  if (!row) return
  e.preventDefault()
  const fromId = ui.ruleDrag
  const toId = row.dataset.ruleId
  ui.ruleDrag = null
  document.querySelectorAll('.rule-row').forEach((r) => r.classList.remove('dragging', 'drop-before'))
  if (fromId && toId && fromId !== toId) ruleOrderUnavailable(state.rules.find((r) => r.id === fromId) || null)
  paint()
})

document.addEventListener('dragend', function () {
  if (ui.ruleDrag) {
    ui.ruleDrag = null
    document.querySelectorAll('.rule-row').forEach((r) => r.classList.remove('dragging', 'drop-before'))
  }
})

/* --------------------------------------------------------------- resize -- */

let resizeFrame = 0
window.addEventListener('resize', function () {
  if (state.page !== 'overview') return
  cancelAnimationFrame(resizeFrame)
  resizeFrame = requestAnimationFrame(layoutGatewayMap)
})

/* ----------------------------------------------------------------- boot -- */

function syncFromLocation() {
  const p = pageFromHash()
  if (p === state.page) return
  state.page = p
  state.mobileNav = false
  ui.drawer = null
  ui.modal = null
  ui.paletteOpen = false
  ui.ctx = null
  ui.settingsDraft = null
  paint({ top: true })
}

/* ------------------------------------------------------------ update alert --
   The Hub owns the feed and notification records. The redesigned console
   retries after local sign-in, on focus, and every six hours. */
window.__nikaUpdateInfo = window.__nikaUpdateInfo || { status: 'checking', message: 'Checking for updates…', progress: null };
let updateCheckSucceeded = false;
let updateCheckTimer = null;
let updateRetryTimer = null;
let updateProgressTimer = null;
function refreshUpdateNotifications() {
  return hubGet('/api/notifications').then((list) => {
    state.notifications = (list.notifications || []).map((n) => ({ id:String(n.id), kind:n.kind||'info', model_id:n.model_id||'', provider_id:n.provider_id||'', title:n.title||'', desc:n.desc||'', page:n.page||'', read:!!n.read, action_state:n.action_state||'logged', action_detail:n.action_detail||'' }));
  });
}
function checkForUpdate(manual) {
  const info = window.__nikaUpdateInfo;
  if (info.checking) return Promise.resolve(null);
  info.checking = true;
  if (manual) { info.status='checking'; info.message='Checking the official release feed…'; paint(); }
  return hubGet('/api/update/check').then((j) => {
    updateCheckSucceeded = true; Object.assign(info,j,{checking:false});
    const statusEl=document.getElementById('updateStatusText'); if(statusEl)statusEl.textContent=info.message||info.status;
    return refreshUpdateNotifications().then(() => { if (manual || state.page==='settings' || ui.popover==='bell') paint(); });
  }).catch((e) => {
    info.checking=false; info.status='check_failed'; info.message=e.message || 'Update check unavailable until the owner session is ready.';
    const statusEl=document.getElementById('updateStatusText'); if(statusEl)statusEl.textContent=info.message;
    if (manual) { paint(); toast('Update check failed',info.message,'err'); }
    return null;
  });
}
function scheduleUpdateChecks() {
  if (updateCheckTimer) clearInterval(updateCheckTimer);
  updateCheckTimer=setInterval(() => checkForUpdate(false),21600000);
  window.addEventListener('focus',() => { if (!updateCheckSucceeded) checkForUpdate(false); });
  document.addEventListener('visibilitychange',() => { if (!document.hidden && !updateCheckSucceeded) checkForUpdate(false); });
  if (updateRetryTimer) clearInterval(updateRetryTimer);
  updateRetryTimer=setInterval(() => { if (updateCheckSucceeded) clearInterval(updateRetryTimer); else checkForUpdate(false); },30000);
}
function pollUpdateProgress() {
  if (updateProgressTimer) clearInterval(updateProgressTimer);
  updateProgressTimer=setInterval(() => hubGet('/api/update/progress').then((p) => {
    window.__nikaUpdateInfo.progress=p; const el=document.getElementById('updateProgressText');
    if (el) el.textContent=p.message || p.phase || 'Working…';
    const statusEl=document.getElementById('updateStatusText'); if(statusEl)statusEl.textContent=p.message||p.phase||'Working…';
    if (p.phase==='error' || p.phase==='idle' || p.phase==='complete') clearInterval(updateProgressTimer);
  }).catch(() => {}),900);
}
function applyHubUpdate() {
  ui.popover=null; window.__nikaUpdateInfo.progress={phase:'checking',percent:0,message:'Checking update feed…'}; paint(); pollUpdateProgress();
  hubPost('/api/update/apply',{}).then((r) => {
    window.__nikaUpdateInfo.progress={phase:r.launched?'installing':'complete',percent:100,message:r.message||'Update downloaded and verified.'};
    paint(); toast(r.launched?'Update installer launched':'Update downloaded and verified',r.message||'Your Hub data is preserved.','ok');
  }).catch((e) => { window.__nikaUpdateInfo.progress={phase:'error',percent:0,message:e.message}; paint(); toast('Update not installed',e.message,'err'); });
}
function dismissHubUpdate(version) {
  if (!version) return;
  hubPost('/api/update/dismiss',{version}).then(() => {
    state.notifications=state.notifications.filter((n) => !(n.kind==='update_available' && String(n.title).endsWith(version)));
    window.__nikaUpdateInfo.dismissed_version=version; ui.popover=null; paint();
    toast('Update dismissed','You can check again from Settings → General.','info');
  }).catch((e) => toast('Update not dismissed',e.message,'err'));
}

function boot() {
  state = loadState()
  state.page = pageFromHash()
  state.mobileNav = false
  applyTheme()
  ui.kbd = navigator.platform && /Mac/i.test(navigator.platform) ? '⌘ K' : 'Ctrl K'
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      if (state.theme === 'system') {
        applyTheme()
        paint()
      }
    }
    if (mq.addEventListener) mq.addEventListener('change', onChange)
    else if (mq.addListener) mq.addListener(onChange)
  }
  window.addEventListener('popstate', syncFromLocation)
  window.addEventListener('hashchange', syncFromLocation)
  paint({ top: true })
  checkForUpdate(false)
  scheduleUpdateChecks()
  pollToolTest()
}

/* ------------------------------------------------------------ sidebar size --
   The sidebar boundary is draggable, the handle takes the arrow keys, and a
   double-click restores the default width. The width is the owner's preference,
   so it is saved to the Hub's settings — localStorage alone would not survive a
   different browser profile — and mirrored locally for the next paint. */
function saveSidebarWidth(w) {
  state.sidebarW = clampSidebarWidth(w)
  persist()
  applyTheme()
  hubPost('/api/settings', { sidebar_width: state.sidebarW }).catch(function () {})
}

let sidebarDrag = null

document.addEventListener('pointerdown', function (e) {
  const handle = e.target && e.target.closest ? e.target.closest('.sb-resizer') : null
  if (!handle || state.collapsed) return
  e.preventDefault()
  const shell = document.querySelector('.app-shell')
  if (shell) shell.classList.add('resizing')
  sidebarDrag = { x: e.clientX, w: state.sidebarW }
  if (handle.setPointerCapture) {
    try { handle.setPointerCapture(e.pointerId) } catch (err) {}
  }
}, true)

document.addEventListener('pointermove', function (e) {
  if (!sidebarDrag) return
  const next = clampSidebarWidth(sidebarDrag.w + (e.clientX - sidebarDrag.x))
  if (next === state.sidebarW) return
  state.sidebarW = next
  document.documentElement.style.setProperty('--sb', next + 'px')
})

document.addEventListener('pointerup', function () {
  if (!sidebarDrag) return
  sidebarDrag = null
  const shell = document.querySelector('.app-shell')
  if (shell) shell.classList.remove('resizing')
  saveSidebarWidth(state.sidebarW)
})

document.addEventListener('dblclick', function (e) {
  const handle = e.target && e.target.closest ? e.target.closest('.sb-resizer') : null
  if (!handle || state.collapsed) return
  saveSidebarWidth(SIDEBAR_DEFAULT)
})

document.addEventListener('keydown', function (e) {
  if (!e.target || !e.target.classList || !e.target.classList.contains('sb-resizer')) return
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    saveSidebarWidth(state.sidebarW + (e.key === 'ArrowRight' ? 16 : -16))
  } else if (e.key === 'Home') {
    e.preventDefault()
    saveSidebarWidth(SIDEBAR_DEFAULT)
  }
})


/* rc.92 auto-lock: owner-set idle limit (Settings -> Privacy, seconds or
   minutes, persisted as auto_lock_seconds; 0 = off). Real user activity
   resets the timer and pings the Hub (throttled) so the server-side session
   idle expiry agrees. Warning toast before locking; at expiry the session
   is closed and the sign-in page returns (password or Windows Hello). */
;(function autoLockWatcher() {
  const secs = Number(state.settings && state.settings.autoLockSeconds) || 0
  if (!secs || secs < 15) return
  let lastActivity = Date.now()
  let lastPing = 0
  let warned = false
  const warnBefore = Math.min(30, Math.max(5, Math.floor(secs / 4)))
  function activity() {
    lastActivity = Date.now()
    warned = false
    if (Date.now() - lastPing > 10000) {
      lastPing = Date.now()
      hubPost('/api/auth/activity', {}).catch(function () {})
    }
  }
  ;['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (ev) {
    document.addEventListener(ev, activity, { passive: true })
  })
  activity()
  setInterval(function () {
    const idleFor = (Date.now() - lastActivity) / 1000
    if (idleFor >= secs) {
      hubPost('/api/auth/logout', {}).catch(function () {}).finally(function () { location.replace('/') })
    } else if (!warned && secs - idleFor <= warnBefore) {
      warned = true
      toast('Auto-lock soon', 'NIKA Hub locks in ' + Math.ceil(secs - idleFor) + ' seconds without activity. Move the mouse or press a key to stay signed in.', 'warn')
    }
  }, 1000)
})()

/* Realtime Auto display: NIKA Hub Auto name is preserved, active model
   appended. Poll the live queue; update in place without a full repaint. */
let autoPollBusy = false
setInterval(function () {
  if (document.hidden || autoPollBusy) return
  autoPollBusy = true
  hubGet('/api/routing/queue').then(function (q) {
    if (!q || !q.auto_display_name) return
    D.autoDisplay = q.auto_display_name
    D.activeModel = q.active_model || null
    document.querySelectorAll('[data-auto-display]').forEach(function (el) { el.textContent = q.auto_display_name })
  }).catch(function () {}).finally(function () { autoPollBusy = false })
}, 15000)

boot()
