/* ============================================================================
   Operations module — gateway operations, provider health (with Unknown),
   language and density, the three distinct reset operations, the audit log and
   the backend integration-points table.

   Same contract as app-routing.js / app-features.js. Data comes from
   window.NikaData, backend actions go through window.NikaGateway. Nothing in
   this file contains a hardcoded provider, model or status.
   ============================================================================ */
(function(){
  'use strict';

  var CTX = null, state, ui, esc, icon, toast, saveState, paint, openModal, closeModal, copyText;
  var S = window.NikaData, G = window.NikaGateway;

  function sync(){
    if (!CTX) return false;
    state = CTX.state(); ui = CTX.ui;
    esc = CTX.esc; icon = CTX.icon; toast = CTX.toast; saveState = CTX.saveState; paint = CTX.paint;
    openModal = CTX.openModal; closeModal = CTX.closeModal; copyText = CTX.copyText;
    return true;
  }

  /* transient, never persisted */
  var M = { healthBusy:false, healthErr:'', validating:false, valErr:'', restarting:false,
            auditQ:'', reset:null };

  function ops(){
    if (!state.ops) state.ops = {};
    var o = state.ops;
    if (!o.density) o.density = 'comfortable';
    if (!o.health) o.health = {};
    if (!o.audit) o.audit = [];
    if (!o.language) o.language = S.FALLBACK_LANGUAGE;
    return o;
  }
  function stamp(iso){
    return new Date(iso || Date.now()).toLocaleString('en-GB', { timeZone:'UTC', day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' }) + ' UTC';
  }
  function audit(action, detail){
    var o = ops();
    o.audit.unshift({ at:new Date().toISOString(), actor:'Local owner', action:action, detail:detail || '' });
    if (o.audit.length > 200) o.audit.length = 200;
  }
  function summary(){
    var e = state.extras || {};
    return {
      providers:state.providers.length,
      models:state.models.length,
      modelsWithoutKey:state.models.filter(function(m){ return !m.apiKeySet; }).length,
      clients:(e.clients || []).length,
      rules:(state.rules || []).length,
      port:(window.location&&window.location.port)||(window.__nikaLive&&window.__nikaLive.port)
    };
  }
  function provName(id){ var c = CTX.catalogOf(id); return c ? c.name : id; }
  function langLabel(code){
    for (var i = 0; i < S.LANGUAGES.length; i++) if (S.LANGUAGES[i].code === code) return S.LANGUAGES[i].label;
    return 'English';
  }

  /* ------------------------------------------------------ gateway operations */
  function endpointUrl(){
    return (window.__nikaLive&&window.__nikaLive.rootEndpoint)||(window.location&&window.location.origin)||'Unknown';
  }
  function levelPill(l){
    var map = { pass:['pill-ok','Pass'], warn:['pill-warn','Warning'], fail:['pill-err','Fail'], unknown:['pill-mute','Unknown'] };
    var m = map[l] || map.unknown;
    return '<span class="pill '+m[0]+'">'+m[1]+'</span>';
  }
  function gatewayCard(){
    var o = ops(), v = o.validation;
    var res = '';
    if (M.validating) res = '<div class="busy" style="padding:22px"><span class="spinner"></span><span class="muted">Validating configuration…</span></div>';
    else if (M.valErr) res = '<span class="err" role="alert" style="margin-top:12px">'+icon('alert',13)+esc(M.valErr)+'</span>';
    else if (v) res = '<div style="margin-top:14px">'+
        '<div class="muted" style="font-size:11.5px;margin-bottom:6px">Checked '+esc(stamp(v.at))+' · live result</div>'+
        v.checks.map(function(c){
          return '<div class="kv"><span><span class="kv-v">'+esc(c.label)+'</span>'+
            '<span class="hint" style="display:block">'+esc(c.detail)+'</span></span>'+levelPill(c.level)+'</div>';
        }).join('')+'</div>';
    return '<div class="card"><div class="card-head"><div><div class="card-title">Gateway operations</div>'+
        '<div class="card-sub">Endpoint, configuration check and restart</div></div>'+
        '<span class="chip">Live data</span></div><div class="card-body">'+
        '<div class="field"><label>Endpoint for clients</label>'+
          '<div style="display:flex;gap:8px"><input class="input" readonly value="'+esc(endpointUrl())+'" style="font-family:var(--mono);font-size:12px">'+
          '<button class="btn btn-sm" data-act="ops-copy-endpoint">'+icon('copy',14)+'Copy</button></div>'+
          '<span class="hint">Clients use this address to reach the Hub gateway on this computer.</span></div>'+
        '<div class="kv"><span class="kv-k">Last restart</span><span class="kv-v">'+(o.restartedAt ? esc(stamp(o.restartedAt)) : 'Not restarted from this screen')+'</span></div>'+
        '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">'+
          '<button class="btn btn-sm" data-act="ops-validate"'+(M.validating?' disabled':'')+'>'+icon('shield',14)+(M.validating?'Validating…':'Validate configuration')+'</button>'+
          '<button class="btn btn-sm" data-act="ops-restart"'+(M.restarting?' disabled':'')+'>'+icon('refresh',14)+(M.restarting?'Restarting…':'Restart gateway')+'</button>'+
        '</div>'+res+'</div></div>';
  }

  /* -------------------------------------------------------- provider health */
  function healthState(p){
    var src = S.HEALTH_SOURCES[p.id];
    var r = ops().health[p.id];
    if (!r) return { state:'unknown', source:src && src.zeroToken ? 'Not checked yet' : 'No documented zero-token status endpoint', at:'' };
    return { state:r.state, source:r.source, at:r.checkedAt };
  }
  function healthPill(st){
    var map = { available:['pill-ok','Available'], degraded:['pill-warn','Degraded'], unavailable:['pill-err','Unavailable'], unknown:['pill-mute','Unknown'] };
    var m = map[st] || map.unknown;
    return '<span class="pill '+m[0]+'"><span class="d"></span>'+m[1]+'</span>';
  }
  function healthCard(){
    var interval = (state.extras && state.extras.tools && state.extras.tools.healthInterval) || S.HEALTH_INTERVAL_DEFAULT;
    var rows = state.providers.map(function(p){
      var h = healthState(p);
      return '<tr><td><span class="pcell"><span class="pdot" style="background:'+esc((CTX.catalogOf(p.id)||{}).accent || '#94a09b')+'"></span>'+esc(provName(p.id))+'</span></td>'+
        '<td>'+healthPill(h.state)+'</td><td class="muted">'+esc(h.source)+'</td>'+
        '<td class="tnum muted">'+(h.at ? esc(stamp(h.at)) : 'Never')+'</td></tr>';
    }).join('');
    var body;
    if (!state.providers.length) body = '<div class="empty"><span class="empty-ico">'+icon('shield',20)+'</span>'+
      '<span class="empty-t">No providers connected</span><span class="empty-d">Health appears here once you connect a provider.</span></div>';
    else body = '<div class="table-wrap"><table style="min-width:560px"><thead><tr><th>Provider</th><th>State</th><th>Source</th><th>Last checked</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
    return '<div class="card"><div class="card-head"><div><div class="card-title">Provider health</div>'+
        '<div class="card-sub">Status endpoints only. A check never spends inference tokens, and signing in never counts as healthy.</div></div>'+
        '<div style="display:flex;gap:8px;align-items:center"><span class="chip">Every '+esc(interval)+' min</span>'+
        '<button class="btn btn-sm" data-act="ops-health"'+(M.healthBusy||!state.providers.length?' disabled':'')+'>'+icon('refresh',14,M.healthBusy?'spin':'')+(M.healthBusy?'Checking…':'Check now')+'</button></div></div>'+
        (M.healthErr?'<div class="card-body" style="padding-bottom:0"><span class="err" role="alert">'+icon('alert',13)+esc(M.healthErr)+'</span></div>':'')+
        body+'</div>';
  }

  /* ----------------------------------------------- language and appearance */
  function lookCard(){
    var o = ops();
    return '<div class="card"><div class="card-head"><div><div class="card-title">Language & density</div>'+
        '<div class="card-sub">Saved on this device and restored on reload</div></div></div>'+
      '<div class="card-body"><div class="set-grid">'+
        '<div class="field"><label for="opsLang">Language</label>'+
          '<select class="select" id="opsLang" data-act="ops-lang">'+S.LANGUAGES.map(function(l){
            return '<option value="'+esc(l.code)+'"'+(o.language===l.code?' selected':'')+'>'+esc(l.label)+'</option>';
          }).join('')+'</select>'+
          '<span class="hint">Ten languages. English is shown where a translation is not available yet.</span></div>'+
        '<div class="field"><label>Density</label>'+
          '<div class="seg" role="group" aria-label="Density">'+S.DENSITIES.map(function(d){
            return '<button class="'+(o.density===d.v?'on':'')+'" data-act="ops-density" data-v="'+d.v+'" aria-pressed="'+(o.density===d.v)+'">'+d.label+'</button>';
          }).join('')+'</div>'+
          '<span class="hint">Compact tightens spacing in tables and lists.</span></div>'+
      '</div></div></div>';
  }

  /* ------------------------------------------------------ reset and removal */
  function resetCard(){
    var rows = ['config','connections','full'].map(function(k){
      var sc = S.RESET_SCOPES[k];
      return '<div class="sw-row"><div><div class="sw-t">'+esc(sc.title)+'</div><div class="sw-d">'+esc(sc.short)+'</div></div>'+
        '<button class="btn btn-sm'+(sc.tone==='danger'?' btn-danger':'')+'" data-act="ops-reset" data-scope="'+k+'">'+esc(sc.button)+'</button></div>';
    }).join('');
    return '<div class="card"><div class="card-head"><div><div class="card-title">Reset and removal</div>'+
        '<div class="card-sub">Three different operations. Each shows what it will change before you confirm.</div></div></div>'+
      '<div class="card-body">'+rows+'</div></div>';
  }
  function listItems(a){ return '<ul style="margin:6px 0 0;padding-left:18px;font-size:12.5px;line-height:1.7;color:var(--ink-2)">'+a.map(function(x){ return '<li>'+esc(x)+'</li>'; }).join('')+'</ul>'; }
  function resetModal(){
    var r = M.reset; if (!r) return;
    var sc = S.RESET_SCOPES[r.scope];
    var body;
    if (r.loading) body = '<div class="busy"><span class="spinner"></span><span class="muted">Working out what will change…</span></div>';
    else if (r.err) body = '<span class="err" role="alert">'+icon('alert',13)+esc(r.err)+'</span>';
    else {
      var c = r.counts || {};
      body = '<div class="banner banner-warn" style="margin:0 0 14px">'+icon('alert',17)+'<div>Currently in this workspace: <b>'+
          (c.providers||0)+'</b> providers, <b>'+(c.models||0)+'</b> models, <b>'+(c.clients||0)+'</b> clients, <b>'+(c.rules||0)+'</b> rules.</div></div>'+
        '<div class="lbl">Will be removed</div>'+listItems(sc.removes)+
        '<div class="lbl" style="margin-top:14px">Will be kept</div>'+listItems(sc.keeps)+
        (sc.confirmWord ? '<div class="field" style="margin-top:16px"><label for="opsConfirm">Type '+esc(sc.confirmWord)+' to confirm</label>'+
          '<input class="input" id="opsConfirm" data-act="ops-confirm-field" autocomplete="off" value="'+esc(r.typed)+'"></div>' : '')+
        (r.runErr ? '<span class="err" role="alert" style="margin-top:12px">'+icon('alert',13)+esc(r.runErr)+'</span>' : '');
    }
    var ready = !r.loading && !r.err && !r.busy && (!sc.confirmWord || r.typed === sc.confirmWord);
    openModal('<div class="modal" style="max-width:500px" role="dialog" aria-modal="true" aria-label="'+esc(sc.title)+'">'+
      '<div class="modal-head"><div><div class="modal-title">'+esc(sc.title)+'?</div>'+
        '<div class="modal-sub">'+esc(sc.short)+' This cannot be undone.</div></div>'+
        '<button class="modal-x" data-act="ops-reset-cancel" aria-label="Close">'+icon('x',17)+'</button></div>'+
      '<div class="modal-body">'+body+'</div>'+
      '<div class="modal-foot"><button class="btn" data-act="ops-reset-cancel">Cancel</button><span class="spacer"></span>'+
        '<button class="btn btn-danger" id="opsResetGo" data-act="ops-reset-go"'+(ready?'':' disabled')+'>'+icon('trash',14)+(r.busy?'Working…':esc(sc.button))+'</button></div></div>');
  }
  function applyReset(scope){
    var fresh = CTX.seedCopy(), e = state.extras || {};
    if (scope === 'config') {
      state.settings = fresh.settings; state.rules = fresh.rules; state.filters = fresh.filters;
      delete state.routing;
      if (e.tools) { e.tools.healthInterval = S.HEALTH_INTERVAL_DEFAULT; }
      ops().density = 'comfortable'; ops().language = S.FALLBACK_LANGUAGE;
      CTX.settingsChanged();
    } else if (scope === 'connections') {
      state.providers = []; state.models = [];
      (e.clients || []).forEach(function(c){ c.state = 'detected'; c.token = ''; c.last = 'Not connected'; });
      if (e.lists) { e.lists.include = {}; e.lists.applied = []; e.lists.savedAt = ''; }
      ops().health = {};
    }
  }
  function runReset(){
    var r = M.reset, sc = S.RESET_SCOPES[r.scope];
    r.busy = true; r.runErr = ''; resetModal();
    var call = r.scope === 'config' ? G.resetConfiguration() : (r.scope === 'connections' ? G.removeAllConnections() : G.fullReset({ confirmation:r.typed }));
    call.then(function(){
      sync();
      if (r.scope === 'full') { CTX.resetLive(); sync(); state.ops = null; }
      else applyReset(r.scope);
      audit(sc.title, 'Confirmed by the owner');
      saveState(); M.reset = null; closeModal(); paint();
      toast(sc.title+' done', r.scope === 'full' ? 'The Hub is back to its first-run state' : 'Only the items listed were changed', 'info');
    }, function(err){
      sync(); r.busy = false; r.runErr = (err && err.message) || 'The operation failed. Nothing was changed.';
      resetModal();
    });
  }

  /* ------------------------------------------------------------- audit log */
  function auditRows(){
    var q = M.auditQ.trim().toLowerCase();
    return ops().audit.filter(function(a){ return !q || (a.action+' '+a.detail).toLowerCase().indexOf(q) > -1; });
  }
  function auditListHtml(){
    var all = ops().audit, rows = auditRows();
    if (!all.length) return '<div class="empty"><span class="empty-ico">'+icon('clock',20)+'</span><span class="empty-t">No events yet</span>'+
      '<span class="empty-d">Resets and restarts from this screen are recorded here. Entries are append-only and never include secrets.</span></div>';
    if (!rows.length) return '<div class="empty"><span class="empty-t">No events match “'+esc(M.auditQ)+'”</span></div>';
    return rows.map(function(a){
      return '<div class="logline"><span class="log-t">'+esc(stamp(a.at))+'</span><span><b style="font-weight:560">'+esc(a.action)+'</b> · '+esc(a.actor)+
        (a.detail?' · <span class="muted">'+esc(a.detail)+'</span>':'')+'</span></div>';
    }).join('');
  }
  function auditCard(){
    return '<div class="card"><div class="card-head"><div><div class="card-title">Audit log</div>'+
        '<div class="card-sub">Owner changes made from this screen. Append-only, local to this file.</div></div>'+
        '<div class="input-wrap"><span class="ic">'+icon('search',15)+'</span>'+
        '<input class="input search-input" id="opsAuditQ" data-act="ops-audit-q" placeholder="Search the log" aria-label="Search the audit log" value="'+esc(M.auditQ)+'"></div></div>'+
      '<div class="card-body" id="opsAuditList" style="max-height:260px;overflow-y:auto">'+auditListHtml()+'</div></div>';
  }

  /* -------------------------------------------- backend integration points */
  function contractCard(){
    return '<div class="card"><div class="card-head"><div><div class="card-title">Backend integration points</div>'+
        '<div class="card-sub">Every action the interface will call. Each is a named function in the gateway actions file.</div></div>'+
        '<span class="chip mono">'+G.CONTRACT.length+' actions</span></div>'+
      '<details><summary class="link-btn" style="padding:12px 20px;cursor:pointer">Show the contract</summary>'+
      '<div class="table-wrap"><table style="min-width:760px"><thead><tr><th>Function</th><th>Used by</th><th>Inputs</th><th>Errors</th></tr></thead><tbody>'+
      G.CONTRACT.map(function(c){
        return '<tr><td class="mname">'+esc(c.name)+'</td><td>'+esc(c.wired)+'</td>'+
          '<td class="muted" style="font-family:var(--mono);font-size:11px">'+esc(c.inputs)+'</td><td class="muted">'+esc(c.errors)+'</td></tr>';
      }).join('')+'</tbody></table></div></details></div>';
  }

  function settingsCards(){
    if (!sync()) return '';
    return gatewayCard() + healthCard() + lookCard() + resetCard() + auditCard() + contractCard();
  }

  /* ------------------------------------------------------------ actions */
  function act(a, t){
    if (!sync()) return false;
    if (a === 'ops-copy-endpoint') { copyText(endpointUrl()); return true; }
    if (a === 'ops-density') {
      ops().density = t.dataset.v; saveState(); applyDensity(); paint();
      toast('Density set', ops().density === 'compact' ? 'Compact spacing' : 'Comfortable spacing', 'info');
      return true;
    }
    if (a === 'ops-health') {
      if (M.healthBusy) return true;
      M.healthBusy = true; M.healthErr = ''; paint();
      G.checkProviderHealth({ providers:state.providers.map(function(p){
        var src = S.HEALTH_SOURCES[p.id];
        return { id:p.id, hasStatusEndpoint:!!(src && src.zeroToken), reportedStatus:p.status };
      }) }).then(function(res){
        sync(); M.healthBusy = false;
        res.results.forEach(function(r){ ops().health[r.providerId] = r; });
        saveState(); paint();
        var unk = res.results.filter(function(r){ return r.state === 'unknown'; }).length;
        toast('Health checked', unk ? unk+' provider'+(unk>1?'s':'')+' report Unknown — no documented status endpoint' : 'Every provider reported a state', unk ? 'info' : 'ok');
      }, function(err){
        sync(); M.healthBusy = false; M.healthErr = (err && err.message) || 'The check failed.'; paint();
        toast('Health check failed', M.healthErr, 'err');
      });
      return true;
    }
    if (a === 'ops-validate') {
      if (M.validating) return true;
      M.validating = true; M.valErr = ''; paint();
      G.validateConfiguration({ summary:summary() }).then(function(res){
        sync(); M.validating = false;
        ops().validation = { at:new Date().toISOString(), checks:res.checks };
        saveState(); paint();
        var bad = res.checks.filter(function(c){ return c.level === 'fail'; }).length;
        toast(bad ? bad+' check'+(bad>1?'s':'')+' failed' : 'Configuration looks valid', bad ? 'See the list below' : 'Live reachability is still Unknown', bad ? 'err' : 'ok');
      }, function(err){
        sync(); M.validating = false; M.valErr = (err && err.message) || 'Validation failed.'; paint();
      });
      return true;
    }
    if (a === 'ops-restart') {
      openModal('<div class="modal" style="max-width:440px" role="dialog" aria-modal="true"><div class="modal-head"><div><div class="modal-title">Restart the gateway?</div>'+
        '<div class="modal-sub">Requests in flight get a short grace period, then end. Queued requests stay queued.</div></div>'+
        '<button class="modal-x" data-act="close-modal" aria-label="Close">'+icon('x',17)+'</button></div>'+
        '<div class="modal-foot"><button class="btn" data-act="close-modal">Cancel</button><span class="spacer"></span>'+
        '<button class="btn btn-primary" data-act="ops-restart-go">'+icon('refresh',14)+'Restart</button></div></div>');
      return true;
    }
    if (a === 'ops-restart-go') {
      closeModal(); M.restarting = true; paint();
      G.restartGateway().then(function(res){
        sync(); M.restarting = false; ops().restartedAt = res.restartedAt;
        audit('Gateway restart', 'Requested from Settings'); saveState(); paint();
        toast('Restart requested', 'Restart is handled by the desktop app', 'info');
      }, function(err){
        sync(); M.restarting = false; paint(); toast('Restart failed', (err && err.message) || 'The gateway did not restart', 'err');
      });
      return true;
    }
    if (a === 'ops-reset') {
      M.reset = { scope:t.dataset.scope, loading:true, err:'', counts:null, typed:'', busy:false, runErr:'' };
      resetModal();
      G.previewReset({ scope:M.reset.scope, summary:summary() }).then(function(res){
        sync(); if (!M.reset) return; M.reset.loading = false; M.reset.counts = res.counts; resetModal();
      }, function(err){
        sync(); if (!M.reset) return; M.reset.loading = false; M.reset.err = (err && err.message) || 'Could not preview this operation.'; resetModal();
      });
      return true;
    }
    if (a === 'ops-reset-cancel') { M.reset = null; closeModal(); return true; }
    if (a === 'ops-reset-go') { if (M.reset && !M.reset.busy) runReset(); return true; }
    return false;
  }

  function input(a, t){
    if (!sync()) return false;
    if (a === 'ops-confirm-field' && M.reset) {
      M.reset.typed = t.value;
      var sc = S.RESET_SCOPES[M.reset.scope], go = document.getElementById('opsResetGo');
      if (go) go.disabled = !(sc.confirmWord && t.value === sc.confirmWord);
      return true;
    }
    if (a === 'ops-audit-q') {
      M.auditQ = t.value;
      var el = document.getElementById('opsAuditList'); if (el) el.innerHTML = auditListHtml();
      return true;
    }
    return false;
  }

  function change(a, t){
    if (!sync()) return false;
    if (a === 'ops-lang') {
      var code = t.value;
      G.setLanguage({ code:code }).then(function(res){
        sync(); ops().language = res.code; audit('Language', langLabel(res.code)); saveState(); paint();
        toast('Language set to '+langLabel(res.code), res.fallbackUsed ? 'English is shown where a translation is not available yet' : 'English', 'info');
      }, function(err){
        sync(); paint(); toast('Language not set', (err && err.message) || 'Unsupported language', 'err');
      });
      return true;
    }
    return false;
  }

  function applyDensity(){
    var on = state && state.ops && state.ops.density === 'compact';
    document.documentElement.classList.toggle('density-compact', !!on);
    document.documentElement.setAttribute('lang', (state && state.ops && state.ops.language) || 'en');
  }
  function afterRender(){ if (sync()) applyDensity(); }

  window.__relayOps = {
    init:function(c){ CTX = c; },
    settingsCards:settingsCards,
    /* The security page renders this card, and a direct /#/security load makes
       that page the very first paint — before this module's afterRender() has
       run sync(). Sync here so the module's helpers exist on that first paint. */
    auditCard:function(){ if (!sync()) return ''; return auditCard(); },
    act:act, input:input, change:change, afterRender:afterRender
  };
})();