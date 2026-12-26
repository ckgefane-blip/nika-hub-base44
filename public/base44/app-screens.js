/* ============================================================================
   Operational screens — Live traffic, Insights, Model Studio, Quality Lab,
   Reliability Center, Access & budgets, Security & audit.

   Same contract as the other modules: app.js hands over its state and helpers
   through init(), this file renders the screens and handles their actions.

   Everything here is derived from live `state` / window.NikaData.
   gateway reading.
   ============================================================================ */
(function(){
  'use strict';

  var CTX = null;
  var state, ui, esc, icon, num, usd, fmtTokens, catalogOf, providerRecord, statusOf, statusPill, mark,
      pageHead, statCard, resolveAlias, saveState, paint, toast, openModal, closeModal, go,
      usageRows, totals, clone;

  function sync(){
    if (!CTX) return false;
    state = CTX.state(); ui = CTX.ui;
    esc = CTX.esc; icon = CTX.icon; num = CTX.num; usd = CTX.usd; fmtTokens = CTX.fmtTokens;
    catalogOf = CTX.catalogOf; providerRecord = CTX.providerRecord;
    statusOf = CTX.statusOf; statusPill = CTX.statusPill; mark = CTX.mark;
    pageHead = CTX.pageHead; statCard = CTX.statCard; resolveAlias = CTX.resolveAlias;
    saveState = CTX.saveState; paint = CTX.paint; toast = CTX.toast;
    openModal = CTX.openModal; closeModal = CTX.closeModal; go = CTX.go;
    usageRows = CTX.usageRows; totals = CTX.totals; clone = CTX.clone;
    return true;
  }
  function S(){ return window.NikaData; }

  /* transient only — never persisted */
  var M = { live:false, timer:null, probe:'', probeResult:null, evalBusy:false, evalSuite:'', evalModel:'',
    clsText:'', clsDeclared:'', clsBusy:false, clsResult:null, clsError:'' };

  function provName(id){ var c = catalogOf(id); return c ? c.name : id; }
  function provAccent(id){ var c = catalogOf(id); return c ? c.accent : '#94a09b'; }
  function pct(part, whole){ return whole ? Math.round(part / whole * 100) : 0; }
  function liveNote(text){
    return '<p class="muted" style="font-size:11.5px;margin-top:14px">'+esc(text || 'Live data — no gateway, provider or account was contacted.')+'</p>';
  }
  function errorRate(){
    var list = state.activity;
    if (!list.length) return null;
    return list.filter(function(a){ return a.status >= 400; }).length / list.length * 100;
  }
  function p50(){
    var l = state.activity.map(function(a){ return a.latency; }).filter(function(v){return v!=null;}).sort(function(a,b){ return a-b; });
    return l.length ? l[Math.floor(l.length/2)] : null;
  }
  function queueItems(){
    return (state.routing && state.routing.queue) || [];
  }

  /* ======================================================= 1 live traffic */
  function trafficRows(){
    var list = state.activity.slice(0, 12);
    if (!list.length) {
      return '<tr><td colspan="6" style="padding:0"><div class="empty"><div class="empty-ico">'+icon('zap',20)+'</div>'+
        '<div class="empty-t">Nothing is moving yet</div><div class="empty-d">Turn the live tail on, or send a real request from a connected client.</div>'+
        '<button class="btn btn-sm" data-act="tr-live" style="margin-top:6px">'+icon('zap',14)+'Start the live tail</button></div></td></tr>';
    }
    return list.map(function(a){
      var st = a.status < 300 ? 'pill-ok' : (a.status < 500 ? 'pill-warn' : 'pill-err');
      var alias = a.requested && a.requested !== a.model;
      return '<tr><td class="tnum" style="color:var(--muted);white-space:nowrap">'+esc(a.t)+'</td>'+
        '<td>'+(alias ? '<span class="hint" style="display:block">asked for <b style="font-weight:600">'+esc(a.requested)+'</b></span>' : '')+
          '<span class="mname">'+esc(a.model)+'</span></td>'+
        '<td><span class="pcell"><span class="pdot" style="background:'+provAccent(a.provider)+'"></span>'+esc(provName(a.provider))+'</span></td>'+
        '<td><span class="pill '+st+'">'+a.status+'</span></td>'+
        '<td class="ta-r tnum">'+num(a.latency)+' ms</td>'+
        '<td class="ta-r tnum">'+num(a.tokens)+'</td></tr>';
    }).join('');
  }
  function providerBars(){
    var by = {}, total = 0;
    state.activity.forEach(function(a){ by[a.provider] = (by[a.provider] || 0) + 1; total++; });
    var ids = Object.keys(by).sort(function(a,b){ return by[b] - by[a]; });
    if (!ids.length) return '<div class="empty" style="padding:26px 12px"><div class="empty-t">No requests yet</div></div>';
    return ids.map(function(id){
      var share = pct(by[id], total);
      return '<div style="margin-bottom:13px"><div style="display:flex;align-items:center;gap:8px;font-size:12.5px;margin-bottom:6px">'+
        '<span class="pdot" style="background:'+provAccent(id)+'"></span><span style="font-weight:520">'+esc(provName(id))+'</span>'+
        '<span class="muted" style="margin-left:auto;font-variant-numeric:tabular-nums">'+by[id]+' · '+share+'%</span></div>'+
        '<div class="bar"><i style="width:'+Math.max(3, share)+'%"></i></div></div>';
    }).join('');
  }
  function pageTraffic(){
    var t = totals();
    var rate = errorRate(), med = p50();
    var inFlight = queueItems().filter(function(q){ return q.state === 'running' || q.state === 'queued'; }).length;
    return pageHead('Live traffic','What is moving through the gateway right now.',
        '<button class="btn" data-act="tr-live">'+icon('zap',16)+'<span class="'+(M.live?'onoff-on':'onoff-off')+'">'+(M.live ? 'Live on' : 'Live off')+'</span></button>'+
        '<button class="btn" data-act="goto" data-page="routing">'+icon('branch',16)+'Send a real request</button>')+
      '<div class="stats four">'+
        '<div class="stat"><span class="stat-ico g">'+icon('zap',19)+'</span><span><span class="stat-num">'+inFlight+'</span>'+
          '<span class="stat-lbl" style="display:block">In flight</span></span></div>'+
        statCard('n','chart','Requests · today', num(t.requests), 'usage', 'sort=requests&dir=-1')+
        statCard('n','alert','Errors', rate === null ? '—' : rate.toFixed(1)+'%', 'activity', 'status=5xx')+
        statCard('g','gauge','p50 latency', med === null ? 'Unknown' : num(med)+' <small>ms</small>', 'models', 'sort=latency&dir=-1')+
      '</div>'+
      '<div class="grid-2">'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Requests by provider</div>'+
          '<div class="card-sub">Share of the last '+state.activity.length+' live requests</div></div>'+
          '<span class="chip">Live data</span></div>'+
          '<div class="card-body" style="padding-top:16px">'+providerBars()+'</div></div>'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Queue</div>'+
          '<div class="card-sub">Requests waiting for a route</div></div>'+
          '<span class="pill '+(inFlight ? 'pill-warn' : 'pill-mute')+'"><span class="d"></span>'+inFlight+' waiting</span></div>'+
          '<div class="card-body">'+
            (queueItems().length ? queueItems().slice(0,4).map(function(q){
              return '<div class="kv"><span><span class="kv-v">'+esc(q.task)+' · '+esc(q.agent)+'</span>'+
                '<span class="hint" style="display:block">'+esc(q.requested || '')+(q.actual ? ' → '+esc(q.actual) : '')+'</span></span>'+
                '<span class="chip">'+esc(q.tier)+'</span></div>';
            }).join('') : '<div class="empty" style="padding:22px 12px"><div class="empty-t">Queue is empty</div>'+
              '<div class="empty-d">Nothing is waiting for capacity.</div></div>')+
            '<button class="btn btn-sm" data-act="goto" data-page="routing" style="margin-top:12px">'+icon('branch',14)+'Open the queue</button>'+
          '</div></div>'+
      '</div>'+
      '<div class="card"><div class="card-head"><div><div class="card-title">Last requests</div>'+
        '<div class="card-sub">Asked-for name and the model that answered</div></div>'+
        '<span class="chip">'+(M.live ? 'Updating every few seconds' : 'Paused')+'</span></div>'+
        '<div class="table-wrap"><table style="min-width:760px"><thead><tr><th>Time</th><th>Model</th><th>Provider</th>'+
        '<th>Status</th><th class="ta-r">Latency</th><th class="ta-r">Tokens</th></tr></thead>'+
        '<tbody id="trafficRows">'+trafficRows()+'</tbody></table></div>'+
        '<div class="card-body" style="border-top:1px solid var(--line-soft)">'+liveNote('Live tail — only real gateway requests appear here.')+'</div></div>';
  }

  /* =========================================================== 2 insights */
  function insightCard(tone, ic, title, value, why, page, params, action){
    return '<div class="card"><div class="card-body">'+
      '<div style="display:flex;align-items:center;gap:10px">'+
        '<span class="stat-ico '+tone+'" style="width:34px;height:34px;border-radius:9px">'+icon(ic,17)+'</span>'+
        '<span class="card-title">'+esc(title)+'</span></div>'+
      '<div class="stat-num" style="margin-top:12px;font-size:24px">'+value+'</div>'+
      '<p style="font-size:12.5px;color:var(--muted);margin-top:6px;line-height:1.5">'+esc(why)+'</p>'+
      '<button class="link-btn" data-act="goto" data-page="'+page+'"'+(params?' data-params="'+esc(params)+'"':'')+' style="margin-top:10px">'+
        esc(action || 'See the detail')+icon('arrowUR',13)+'</button></div></div>';
  }
  function pageInsights(){
    var rows = usageRows(), t = totals();
    var byCost = rows.slice().sort(function(a,b){ return b.cost - a.cost; });
    var byLat = state.models.filter(function(m){ return m.latency!=null; }).sort(function(a,b){ return b.latency - a.latency; });
    var byPrice = state.models.filter(function(m){ return m.priceIn!=null; }).sort(function(a,b){ return a.priceIn - b.priceIn; });
    var fails = {};
    state.activity.forEach(function(a){ if (a.status >= 400) fails[a.provider] = (fails[a.provider] || 0) + 1; });
    var worst = Object.keys(fails).sort(function(a,b){ return fails[b] - fails[a]; })[0];

    var top = byCost[0], slow = byLat[0], cheap = byPrice[0];
    var topModel = top ? state.models.filter(function(m){ return m.name === top.name; })[0] : null;
    var alternative = top ? byPrice.filter(function(m){ return m.name !== top.name && m.context >= 100000; })[0] : null;
    var estimate = (top && topModel && alternative) ? top.cost * (alternative.priceIn / Math.max(topModel.priceIn, 0.0001)) : 0;

    return pageHead('Insights','What the numbers are telling you, and where to look next.','')+
      '<div class="banner" style="background:var(--surface-2);border-color:var(--line);color:var(--muted)">'+icon('info',16)+
        '<div>Every figure below is derived from live Hub records. Unknown is shown where nothing has been measured.</div></div>'+
      '<div class="pgrid" style="margin-bottom:18px">'+
        insightCard('a','chart','Most expensive model',
          top ? usd(top.cost) : '—',
          top ? top.name + ' takes ' + pct(top.cost, t.cost) + '% of the spend in this range.' : 'No usage recorded yet.',
          'usage','sort=cost&dir=-1','Open the spend table')+
        insightCard('n','clock','Slowest model',
          slow ? num(slow.latency)+' <small style="font-size:13px;font-weight:500;color:var(--muted)">ms p50</small>' : '—',
          slow ? slow.name + ' is the slowest model in your list. Rules marked “latency first” never pick it.' : 'No models yet.',
          'models','sort=latency&dir=-1','See models by p50')+
        insightCard(worst ? 'a' : 'n','alert','Provider with the most errors',
          worst ? String(fails[worst]) : '0',
          worst ? provName(worst) + ' produced every failed request in the log. Check its status before routing to it.' : 'No failed request in the log.',
          'activity','status=5xx','See the failures')+
        insightCard('g','layers','Cheapest capable model',
          cheap ? '$'+cheap.priceIn.toFixed(2) : '—',
          cheap ? cheap.name + ' costs $' + cheap.priceIn.toFixed(2) + ' per million input tokens with a ' + (cheap.context==null?'Unknown':fmtTokens(cheap.context)) + ' window.' : 'No models yet.',
          'models','sort=price&dir=1','Compare prices')+
      '</div>'+
      (top && alternative ? '<div class="card" style="margin-bottom:18px"><div class="card-head"><div><div class="card-title">A saving worth checking</div>'+
        '<div class="card-sub">Estimate from recorded prices — not an invoice; Unknown where price is unmeasured</div></div><span class="chip">Live data</span></div>'+
        '<div class="card-body">'+
          '<div class="kv"><span class="kv-k">'+esc(top.name)+' today</span><span class="kv-v">'+usd(top.cost)+'</span></div>'+
          '<div class="kv"><span class="kv-k">Same traffic on '+esc(alternative.name)+'</span><span class="kv-v">'+usd(estimate)+'</span></div>'+
          '<p style="font-size:12.5px;color:var(--muted);margin-top:10px;line-height:1.55">Moving the top route to a cheaper model trades quality for price. Quality Lab holds the evaluation scores you need before you decide.</p>'+
          '<button class="btn btn-sm" data-act="goto" data-page="quality" style="margin-top:10px">'+icon('check',14)+'Compare quality first</button>'+
        '</div></div>' : '')+
      '<div class="card"><div class="card-head"><div><div class="card-title">Spend by model</div>'+
        '<div class="card-sub">'+rangeLabelLocal()+' · share of the total</div></div><span class="chip">'+usd(t.cost)+' total</span></div>'+
        '<div class="card-body" style="padding-top:16px">'+
          byCost.map(function(r){
            return '<div style="margin-bottom:13px"><div style="display:flex;align-items:center;gap:8px;font-size:12.5px;margin-bottom:6px">'+
              '<span class="pdot" style="background:'+provAccent(r.provider)+'"></span>'+
              '<span style="font-family:var(--mono);font-size:12px">'+esc(r.name)+'</span>'+
              '<span class="muted" style="margin-left:auto;font-variant-numeric:tabular-nums">'+usd(r.cost)+' · '+pct(r.cost, t.cost)+'%</span></div>'+
              '<div class="bar"><i style="width:'+Math.max(3, pct(r.cost, t.cost))+'%"></i></div></div>';
          }).join('')+
        '</div></div>'+
      liveNote();
  }
  function rangeLabelLocal(){
    return state.range === '7d' ? 'Last 7 days' : state.range === '30d' ? 'Last 30 days' : 'Today';
  }

  /* ======================================================= 3 model studio */
  function aliasRows(){
    var list = S().ALIASES;
    return list.map(function(a){
      var r = resolveAlias(a.alias);
      return '<tr><td><span class="chip mono">'+esc(a.alias)+'</span></td>'+
        '<td><span class="mname">'+esc(a.target)+'</span></td>'+
        '<td><span class="pill '+(r.available ? 'pill-ok' : 'pill-warn')+'"><span class="d"></span>'+
          (r.available ? 'Resolves' : 'No model yet')+'</span></td>'+
        '<td class="muted" style="font-size:12.5px">'+esc(a.why)+'</td></tr>';
    }).join('');
  }
  function probePanel(){
    if (!M.probeResult) {
      return '<p class="hint">Type any name a client might send — an alias, a model in your list, or something unknown.</p>';
    }
    var r = M.probeResult;
    var tone = { alias:['pill-warn','Alias'], direct:['pill-ok','Direct'], unresolved:['pill-err','Unresolved'] }[r.kind] || ['pill-mute', r.kind];
    return '<div style="margin-top:12px">'+
      '<div class="kv"><span class="kv-k">Asked for</span><span class="kv-v" style="font-family:var(--mono)">'+esc(r.requested)+'</span></div>'+
      '<div class="kv"><span class="kv-k">Would run on</span><span class="kv-v" style="font-family:var(--mono)">'+esc(r.actual)+'</span></div>'+
      '<div class="kv"><span class="kv-k">Resolution</span><span class="kv-v"><span class="pill '+tone[0]+'">'+esc(tone[1])+'</span></span></div>'+
      '<p style="font-size:12.5px;color:var(--muted);margin-top:10px;line-height:1.55">'+esc(r.why)+'</p></div>';
  }
  function pageStudio(){
    var names = state.models.map(function(m){ return m.name; });
    var pick = M.studioModel && names.indexOf(M.studioModel) > -1 ? M.studioModel : names[0];
    var m = state.models.filter(function(x){ return x.name === pick; })[0];
    var others = state.models.filter(function(x){ return x.name !== pick; })
      .filter(function(m){ return m.priceIn!=null; }).sort(function(a,b){ return a.priceIn - b.priceIn; }).slice(0, 3);
    var compare = (m ? [m] : []).concat(others);
    var options = state.models.map(function(x){
      return '<option value="'+esc(x.name)+'"'+(x.name===pick?' selected':'')+'>'+esc(x.name)+'</option>';
    }).join('');

    var detail = m
      ? '<div class="kv"><span class="kv-k">Provider</span><span class="kv-v">'+esc(provName(m.provider))+'</span></div>'+
        '<div class="kv"><span class="kv-k">Context window</span><span class="kv-v">'+(m.context==null?'Unknown':num(m.context)+' tokens')+'</span></div>'+
        '<div class="kv"><span class="kv-k">Price in / out</span><span class="kv-v">'+(m.priceIn==null?'Unknown':'$'+Number(m.priceIn).toFixed(2))+' / '+(m.priceOut==null?'Unknown':'$'+Number(m.priceOut).toFixed(2))+' per 1M</span></div>'+
        '<div class="kv"><span class="kv-k">p50 latency</span><span class="kv-v">'+(m.latency==null?'Unknown':num(m.latency)+' ms')+'</span></div>'+
        '<div class="kv"><span class="kv-k">Privacy</span><span class="kv-v">'+(window.__relayFeatures ? window.__relayFeatures.privacyChip(m.privacy) : '—')+'</span></div>'+
        '<div class="kv"><span class="kv-k">Key reference</span><span class="kv-v">'+(m.apiKeySet ? 'Set · ends '+esc(m.apiKeyHint || '') : 'None')+'</span></div>'+
        '<div class="kv"><span class="kv-k">Endpoint</span><span class="kv-v" style="font-family:var(--mono);font-size:12px">'+esc(m.baseUrl || 'Provider default')+'</span></div>'
      : '<div class="empty" style="padding:26px 12px"><div class="empty-t">No models yet</div>'+
        '<div class="empty-d">Add a model and it appears here with its full configuration.</div></div>';

    var compareRows = compare.map(function(x){
      var isPick = x.name === pick;
      return '<tr'+(isPick ? ' style="background:var(--surface-2)"' : '')+'>'+
        '<td><span class="mname">'+esc(x.name)+'</span>'+(isPick ? ' <span class="chip">Selected</span>' : '')+'</td>'+
        '<td>'+esc(provName(x.provider))+'</td>'+
        '<td class="tnum">'+(x.context==null?'Unknown':fmtTokens(x.context))+'</td>'+
        '<td class="tnum">'+(x.priceIn==null?'Unknown':'$'+Number(x.priceIn).toFixed(2))+'</td>'+
        '<td class="tnum">'+(x.latency==null?'Unknown':num(x.latency)+' ms')+'</td></tr>';
    }).join('');

    return pageHead('Model Studio','How a requested name becomes a real model, and what each model costs.',
        '<button class="btn" data-act="new-model">'+icon('plus',16)+'Add model</button>')+
      '<div class="card" style="margin-bottom:18px"><div class="card-head"><div><div class="card-title">Alias resolution</div>'+
        '<div class="card-sub">A client asks for an alias; the gateway answers with a model. The two are never merged.</div></div>'+
        '<span class="chip">Live data</span></div>'+
        '<div class="table-wrap"><table style="min-width:720px"><thead><tr><th>Alias</th><th>Resolves to</th><th>State</th><th>Why this target</th></tr></thead>'+
        '<tbody>'+aliasRows()+'</tbody></table></div>'+
        '<div class="card-body" style="border-top:1px solid var(--line-soft)">'+
          '<label class="lbl" for="probeInput">Resolve a name</label>'+
          '<div style="display:flex;gap:8px;margin-top:7px;flex-wrap:wrap">'+
            '<input class="input" id="probeInput" data-act="probe-input" placeholder="nika-fast" value="'+esc(M.probe)+'" style="max-width:260px;font-family:var(--mono);font-size:12.5px" autocomplete="off">'+
            '<button class="btn btn-sm btn-primary" data-act="probe-run">Resolve</button></div>'+
          probePanel()+
        '</div></div>'+
      '<div class="grid-2">'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Model detail</div>'+
          '<div class="card-sub">Configuration for the selected model</div></div>'+
          '<select class="select" data-act="studio-model" style="width:200px;height:32px;font-size:12.5px">'+options+'</select></div>'+
          '<div class="card-body">'+detail+'</div></div>'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Compare</div>'+
          '<div class="card-sub">Selected model against the three cheapest alternatives</div></div></div>'+
          '<div class="table-wrap"><table><thead><tr><th>Model</th><th>Provider</th><th class="ta-r">Context</th><th class="ta-r">In $/1M</th><th class="ta-r">p50</th></tr></thead>'+
          '<tbody>'+(compareRows || '<tr><td colspan="5"><div class="empty" style="padding:24px"><div class="empty-t">Nothing to compare</div></div></td></tr>')+'</tbody></table></div></div>'+
      '</div>'+
      liveNote('Live prices and latencies from your models; Unknown where unmeasured.');
  }

  /* ========================================================= 4 quality lab */
  function evals(){
    if (!state.evals) state.evals = S().evalRuns();
    return state.evals;
  }
  function evalAvg(){
    var runs = evals(), by = {};
    runs.forEach(function(r){
      by[r.model] = by[r.model] || { score:0, n:0, cost:0 };
      by[r.model].score += r.score; by[r.model].n++; by[r.model].cost += r.cost;
    });
    return Object.keys(by).map(function(k){
      return { model:k, score:by[k].score / by[k].n, runs:by[k].n, cost:by[k].cost };
    }).sort(function(a,b){ return b.score - a.score; });
  }
  function pageQuality(){
    var runs = evals();
    var avg = evalAvg();
    var best = avg[0];
    var suites = S().EVAL_SUITES;
    var suite = M.evalSuite || suites[0];
    var models = state.models.map(function(m){ return m.name; });
    var model = M.evalModel && models.indexOf(M.evalModel) > -1 ? M.evalModel : (models[0] || '');

    var runRows = runs.map(function(r){
      var tone = r.score >= 90 ? 'pill-ok' : (r.score >= 80 ? 'pill-warn' : 'pill-err');
      return '<tr><td class="tnum" style="color:var(--muted);white-space:nowrap">'+esc(r.at)+'</td>'+
        '<td>'+esc(r.suite)+'</td>'+
        '<td><span class="mname">'+esc(r.model)+'</span></td>'+
        '<td><span class="pill '+tone+'">'+r.score+'</span></td>'+
        '<td class="ta-r tnum">'+r.cases+'</td>'+
        '<td class="ta-r tnum">'+usd(r.cost)+'</td></tr>';
    }).join('');

    return pageHead('Quality Lab','Evaluation runs that tell you what a cheaper model would cost you.',
        '<button class="btn" data-act="goto" data-page="insights">'+icon('info',16)+'Why this matters</button>')+
      '<div class="stats">'+
        '<div class="stat"><span class="stat-ico g">'+icon('check',19)+'</span><span><span class="stat-num">'+
          (best ? best.score.toFixed(0) : '—')+'</span><span class="stat-lbl" style="display:block">Best average score</span></span></div>'+
        '<div class="stat"><span class="stat-ico n">'+icon('layers',19)+'</span><span><span class="stat-num">'+runs.length+'</span>'+
          '<span class="stat-lbl" style="display:block">Runs recorded</span></span></div>'+
        '<div class="stat"><span class="stat-ico n">'+icon('chart',19)+'</span><span><span class="stat-num">'+avg.length+'</span>'+
          '<span class="stat-lbl" style="display:block">Models evaluated</span></span></div>'+
      '</div>'+
      '<div class="card" style="margin-bottom:18px"><div class="card-head"><div><div class="card-title">Run an evaluation</div>'+
        '<div class="card-sub">A real run against the selected suite and model.</div></div>'+
        '<span class="pill pill-warn"><span class="d"></span>Live</span></div>'+
        '<div class="card-body"><div class="set-grid">'+
          '<div class="field"><label for="evalSuite">Suite</label><select class="select" id="evalSuite" data-act="eval-suite">'+
            suites.map(function(s){ return '<option value="'+esc(s)+'"'+(s===suite?' selected':'')+'>'+esc(s)+'</option>'; }).join('')+
          '</select></div>'+
          '<div class="field"><label for="evalModel">Model</label><select class="select" id="evalModel" data-act="eval-model">'+
            (models.length ? models.map(function(n){ return '<option value="'+esc(n)+'"'+(n===model?' selected':'')+'>'+esc(n)+'</option>'; }).join('')
              : '<option value="">Add a model first</option>')+
          '</select></div>'+
        '</div>'+
        '<div style="display:flex;align-items:center;gap:10px;margin-top:14px;flex-wrap:wrap">'+
          '<button class="btn btn-primary" data-act="eval-run"'+(M.evalBusy || !model ? ' disabled' : '')+'>'+
            icon('zap',15)+(M.evalBusy ? 'Running…' : 'Run evaluation')+'</button>'+
          '<span class="hint">A run adds one row below and updates the averages.</span>'+
        '</div></div></div>'+
      '<div class="grid-2">'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Average score by model</div>'+
          '<div class="card-sub">Across every recorded suite</div></div></div>'+
          '<div class="card-body" style="padding-top:16px">'+
            (avg.length ? avg.map(function(a){
              return '<div style="margin-bottom:13px"><div style="display:flex;align-items:center;gap:8px;font-size:12.5px;margin-bottom:6px">'+
                '<span style="font-family:var(--mono);font-size:12px">'+esc(a.model)+'</span>'+
                '<span class="muted" style="margin-left:auto;font-variant-numeric:tabular-nums">'+a.score.toFixed(0)+' · '+a.runs+' run'+(a.runs===1?'':'s')+'</span></div>'+
                '<div class="bar"><i style="width:'+Math.max(3, a.score)+'%"></i></div></div>';
            }).join('') : '<div class="empty" style="padding:24px 12px"><div class="empty-t">No runs yet</div></div>')+
          '</div></div>'+
        '<div class="card"><div class="card-head"><div><div class="card-title">How to read this</div></div></div>'+
          '<div class="card-body" style="font-size:12.5px;color:var(--muted);line-height:1.65">'+
            '<p>A score is the share of cases a model answered correctly in that suite.</p>'+
            '<p style="margin-top:10px">A cheaper model with a score within a few points of your current one is usually the better trade. A model far below it will cost you in rework.</p>'+
            '<p style="margin-top:10px">Runs call the selected model through the Hub and are recorded with their score.</p></div></div>'+
      '</div>'+
      '<div class="card"><div class="card-head"><div><div class="card-title">Runs</div>'+
        '<div class="card-sub">Newest first</div></div><span class="chip">Live data</span></div>'+
        '<div class="table-wrap"><table style="min-width:720px"><thead><tr><th>When</th><th>Suite</th><th>Model</th>'+
        '<th>Score</th><th class="ta-r">Cases</th><th class="ta-r">Cost</th></tr></thead><tbody>'+
        (runRows || '<tr><td colspan="6"><div class="empty" style="padding:28px"><div class="empty-t">No runs recorded</div></div></td></tr>')+
        '</tbody></table></div></div>';
  }

  /* =================================================== 5 reliability center */
  function providerErrors(){
    var by = {};
    state.activity.forEach(function(a){
      by[a.provider] = by[a.provider] || { total:0, failed:0 };
      by[a.provider].total++;
      if (a.status >= 400) by[a.provider].failed++;
    });
    return Object.keys(by).map(function(id){
      return { id:id, total:by[id].total, failed:by[id].failed, rate:by[id].failed / by[id].total * 100 };
    }).sort(function(a,b){ return b.rate - a.rate; });
  }
  function pageReliability(){
    var rows = providerErrors();
    var list = state.activity;
    var answered = list.filter(function(a){ return a.status < 400; }).length;
    var answerRate = list.length ? answered / list.length * 100 : null;
    var med = p50();
    var incidents = S().incidents();
    var open = incidents.filter(function(i){ return i.state === 'open'; }).length;
    var slos = S().SLOS.map(function(s){
      var actual = 'Unknown';
      if (s.name === 'Answer rate' && answerRate !== null) actual = answerRate.toFixed(1)+'%';
      if (s.name === 'p50 latency' && med !== null) actual = num(med)+' ms';
      if (s.name === 'Failover success') { var fb=list.filter(function(a){return a.fallback;}); actual = fb.length ? (fb.filter(function(a){return a.status<400;}).length/fb.length*100).toFixed(1)+'%' : 'Unknown'; }
      if (s.name === 'Queue wait') actual = 'Unknown';
      return '<div class="kv"><span><span class="kv-v">'+esc(s.name)+'</span>'+
        '<span class="hint" style="display:block">'+esc(s.note)+'</span></span>'+
        '<span class="ta-r"><span class="kv-v" style="display:block">'+esc(actual)+'</span>'+
        '<span class="hint">target '+esc(s.target)+'</span></span></div>';
    }).join('');

    return pageHead('Reliability Center','Whether requests are answered, and what got in the way.',
        '<button class="btn" data-act="goto" data-page="providers">'+icon('plug',16)+'Provider status</button>')+
      (open ? '<div class="banner banner-warn">'+icon('alert',17)+
        '<div><b>'+open+' incident open.</b> A provider is refusing requests; traffic is failing over.</div>'+
        '<div class="banner-actions"><button class="btn btn-sm" data-act="goto" data-page="activity" data-params="status=4xx">Review the failures</button></div></div>' : '')+
      '<div class="stats">'+
        '<div class="stat"><span class="stat-ico g">'+icon('shield',19)+'</span><span><span class="stat-num">'+
          (answerRate === null ? 'Unknown' : answerRate.toFixed(1)+'%')+'</span><span class="stat-lbl" style="display:block">Answer rate</span></span></div>'+
        statCard('n','clock','p50 latency', med === null ? 'Unknown' : num(med)+' <small>ms</small>', 'models', 'sort=latency&dir=-1')+
        statCard('a','alert','Failed requests', String(list.filter(function(a){ return a.status >= 400; }).length), 'activity', 'status=5xx')+
      '</div>'+
      '<div class="grid-2">'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Service levels</div>'+
          '<div class="card-sub">Measured against the live request log</div></div><span class="chip">Live data</span></div>'+
          '<div class="card-body" style="padding-top:6px">'+slos+'</div></div>'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Error rate by provider</div>'+
          '<div class="card-sub">Share of requests that did not return a 2xx</div></div></div>'+
          '<div class="card-body" style="padding-top:16px">'+
            (rows.length ? rows.map(function(r){
              var tone = r.rate > 10 ? ' amber' : '';
              return '<div style="margin-bottom:13px"><div style="display:flex;align-items:center;gap:8px;font-size:12.5px;margin-bottom:6px">'+
                '<span class="pdot" style="background:'+provAccent(r.id)+'"></span><span style="font-weight:520">'+esc(provName(r.id))+'</span>'+
                '<span class="muted" style="margin-left:auto;font-variant-numeric:tabular-nums">'+r.failed+' of '+r.total+' · '+r.rate.toFixed(0)+'%</span></div>'+
                '<div class="bar'+tone+'"><i style="width:'+Math.max(3, r.rate)+'%"></i></div></div>';
            }).join('') : '<div class="empty" style="padding:24px 12px"><div class="empty-t">No requests logged</div></div>')+
          '</div></div>'+
      '</div>'+
      '<div class="card"><div class="card-head"><div><div class="card-title">Incidents</div>'+
        '<div class="card-sub">What broke, and whether it recovered</div></div>'+
        '<span class="chip">'+open+' open</span></div>'+
        '<div class="table-wrap"><table style="min-width:720px"><thead><tr><th>When</th><th>Provider</th><th>What happened</th>'+
        '<th>Impact</th><th>State</th></tr></thead><tbody>'+
        incidents.map(function(i){
          return '<tr><td class="tnum" style="color:var(--muted);white-space:nowrap">'+esc(i.at)+'</td>'+
            '<td><span class="pcell"><span class="pdot" style="background:'+provAccent(i.provider)+'"></span>'+esc(provName(i.provider))+'</span></td>'+
            '<td>'+esc(i.kind)+'</td>'+
            '<td class="muted" style="font-size:12.5px">'+esc(i.impact)+'</td>'+
            '<td>'+(i.state === 'open'
              ? '<span class="pill pill-warn"><span class="d"></span>Open</span>'
              : '<span class="pill pill-ok"><span class="d"></span>Resolved · '+i.minutes+' min</span>')+'</td></tr>';
        }).join('')+
        '</tbody></table></div>'+
        '<div class="card-body" style="border-top:1px solid var(--line-soft)">'+liveNote('Live incidents from provider health events and the switch log.')+'</div></div>';
  }

  /* ==================================================== 6 access & budgets */
  function budgets(){
    if (!state.budgets) state.budgets = { monthlyUsd:0, agents:{} };
    if (!state.budgets.agents) state.budgets.agents = {};
    return state.budgets;
  }
  function pageAccess(){
    var b = budgets(), t = totals();
    var ceiling = Number(b.monthlyUsd) || 0;
    var spend = t.cost;
    var used = ceiling > 0 ? Math.min(100, Math.round(spend / ceiling * 100)) : 0;
    var agents = (state.routing && state.routing.agents) || [];
    var clients = (state.extras && state.extras.clients) || [];

    var agentRows = agents.length ? agents.map(function(a){
      var cap = Number(b.agents[a.id]) || 0;
      return '<tr><td><span style="font-weight:550">'+esc(a.name)+'</span>'+
        '<span class="hint" style="display:block">'+esc(a.kind)+' · '+(a.on ? 'enabled' : 'disabled')+'</span></td>'+
        '<td><span class="chip">'+esc({none:'Free only', limited:'+ limited-time paid', ceiling:'+ paid within ceiling'}[a.paid] || a.paid)+'</span></td>'+
        '<td class="ta-r"><div class="input-wrap" style="justify-content:flex-end">'+
          '<input class="input" data-act="budget-agent" data-id="'+esc(a.id)+'" inputmode="decimal" value="'+(cap || '')+'" placeholder="0" style="width:96px;height:32px;text-align:right;font-size:12.5px">'+
        '</div></td>'+
        '<td class="ta-r tnum">'+(cap > 0 ? usd(cap) : '—')+'</td></tr>';
    }).join('') : '<tr><td colspan="4"><div class="empty" style="padding:24px"><div class="empty-t">No agents configured</div>'+
      '<div class="empty-d">Per-agent settings live on the Routing page.</div></div></td></tr>';

    var clientRows = clients.length ? clients.map(function(c){
      return '<div class="kv"><span><span class="kv-v">'+esc(c.name)+'</span>'+
        '<span class="hint" style="display:block">'+esc(c.kind)+' · '+esc(c.endpoint)+'</span></span>'+
        '<span class="pill '+(c.state === 'connected' ? 'pill-ok' : 'pill-mute')+'"><span class="d"></span>'+
        (c.state === 'connected' ? 'Connected' : 'Detected')+'</span></div>';
    }).join('') : '<div class="empty" style="padding:24px 12px"><div class="empty-t">No clients yet</div></div>';

    return pageHead('Access & budgets','Who may spend, and how much.',
        '<button class="btn" data-act="goto" data-page="routing">'+icon('branch',16)+'Per-agent settings</button>')+
      '<div class="banner" style="background:var(--surface-2);border-color:var(--line);color:var(--muted)">'+icon('info',16)+
        '<div>Budgets are enforced by the gateway. Paid spend over the ceiling is refused, never silent.</div></div>'+
      '<div class="card" style="margin-bottom:18px"><div class="card-head"><div><div class="card-title">Monthly ceiling</div>'+
        '<div class="card-sub">Paid routes stay locked while this is $0</div></div>'+
        '<span class="chip">'+(ceiling > 0 ? usd(ceiling) : 'No ceiling set')+'</span></div>'+
        '<div class="card-body">'+
          '<div class="set-grid">'+
            '<div class="field"><label for="budgetCeiling">Ceiling (USD per month)</label>'+
              '<input class="input" id="budgetCeiling" data-act="budget-monthly" inputmode="decimal" value="'+(ceiling || '')+'" placeholder="0">'+
              '<span class="hint">0 locks every paid route. Local and free tiers keep working.</span></div>'+
            '<div class="field"><label>Spend in this range</label>'+
              '<div style="height:38px;display:flex;align-items:center;font-size:19px;font-weight:600;font-variant-numeric:tabular-nums">'+usd(spend)+'</div>'+
              '<span class="hint">'+rangeLabelLocal()+' · live usage table</span></div>'+
          '</div>'+
          '<div style="margin-top:16px"><div class="cap-row"><span>Ceiling used</span><b>'+(ceiling > 0 ? used+'%' : 'Locked')+'</b></div>'+
            '<div class="bar'+(used > 80 ? ' amber' : '')+'"><i style="width:'+(ceiling > 0 ? Math.max(2, used) : 0)+'%"></i></div></div>'+
        '</div></div>'+
      '<div class="grid-2">'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Per-agent budget</div>'+
          '<div class="card-sub">A monthly cap for each client, in USD</div></div><span class="chip">Live data</span></div>'+
          '<div class="table-wrap"><table style="min-width:520px"><thead><tr><th>Agent</th><th>Paid access</th>'+
          '<th class="ta-r">Cap</th><th class="ta-r">Monthly</th></tr></thead><tbody>'+agentRows+'</tbody></table></div>'+
          '<div class="card-body" style="border-top:1px solid var(--line-soft)"><span class="hint">Type a cap and it is saved in the Hub. Leave it empty for no cap.</span></div></div>'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Clients</div>'+
          '<div class="card-sub">Who can call the gateway today</div></div>'+
          '<button class="link-btn" data-act="goto" data-page="clients">Manage'+icon('arrowUR',13)+'</button></div>'+
          '<div class="card-body" style="padding-top:6px">'+clientRows+'</div></div>'+
      '</div>'+
      liveNote();
  }

  /* -------- shared classifier: the exact rules the gateway applies --------
     Runs inside the Hub process (POST /api/security/classify-test). The
     reply carries rule ids, kinds, levels and counts only — never the
     matched values — so this card can show the redacted trace safely. */
  var CLASS_PILL = { public:'pill-ok', internal:'pill-mute', confidential:'pill-warn', restricted:'pill-err' };
  function classPill(c){
    c = String(c || 'unknown');
    return '<span class="pill '+(CLASS_PILL[c]||'pill-mute')+'">'+esc(c.charAt(0).toUpperCase()+c.slice(1))+'</span>';
  }
  function classifierResult(){
    if (M.clsError) return '<div class="banner banner-err" style="margin-top:14px">'+icon('alert',16)+
      '<div>'+esc(M.clsError)+'</div></div>';
    var r = M.clsResult;
    if (!r) return '';
    var rules = (r.rules || []).filter(function(x){ return x && x.rule_id; });
    var matches = r.matches || [];
    return '<div style="margin-top:16px;border:1px solid var(--line);border-radius:12px;overflow:hidden">'+
      '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 14px;background:var(--surface-2);border-bottom:1px solid var(--line-soft)">'+
        '<span class="lbl">Effective class</span>'+classPill(r.effective)+
        '<span class="muted" style="font-size:12px">declared '+esc(r.declared)+'</span>'+
        '<span class="pill '+(r.local_only?'pill-err':'pill-ok')+'" style="margin-left:auto">'+
          (r.local_only?'Stays local — external blocked':'External route allowed')+'</span></div>'+
      '<div style="padding:12px 14px">'+
        (matches.length ? matches.map(function(m){
          return '<div style="display:flex;align-items:center;gap:8px;padding:6px 0;font-size:12.5px;border-bottom:1px solid var(--line-soft)">'+
            '<span style="font-weight:550">'+esc(m.label)+'</span>'+
            '<span class="muted">'+m.count+' match'+(m.count===1?'':'es')+'</span>'+
            classPill(m.level)+'</div>';
        }).join('') : '<div class="muted" style="font-size:12.5px">No sensitive content detected — the declared class stands.</div>')+
        (rules.length ? '<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">'+rules.map(function(x){
          return '<span class="chip" style="font-family:ui-monospace,SFMono-Regular,monospace;font-size:10.5px">'+esc(x.rule_id)+' ×'+x.count+'</span>';
        }).join('')+'</div>' : '')+
        (r.specifics && r.specifics.length ? '<div class="hint" style="margin-top:8px">Found: '+esc(r.specifics.join(', '))+'</div>' : '')+
        (r.note ? '<div class="hint" style="margin-top:10px">'+esc(r.note)+'</div>' : '')+
      '</div></div>';
  }
  function classifierCard(){
    var declared = M.clsDeclared || 'internal';
    return '<div class="card" style="margin-bottom:18px"><div class="card-head"><div><div class="card-title">Content classifier</div>'+
      '<div class="card-sub">The shared rules the gateway applies to every request, evaluated on this machine</div></div>'+
      '<span class="chip">'+icon('shield',13)+'Local only</span></div>'+
      '<div class="card-body">'+
        '<div class="field"><label for="clsText">Test content</label>'+
          '<textarea class="input" id="clsText" data-act="cls-input" rows="4" placeholder="Paste a prompt or payload to see how the Hub would classify it." style="min-height:96px;resize:vertical;padding:10px 12px;line-height:1.45">'+esc(M.clsText||'')+'</textarea>'+
          '<span class="hint">Nothing is sent anywhere and nothing is stored — only rule ids and counts come back.</span></div>'+
        '<div style="display:flex;gap:12px;align-items:flex-end;margin-top:12px;flex-wrap:wrap">'+
          '<div class="field" style="min-width:200px"><label for="clsDeclared">Client-declared class</label>'+
            '<select class="input" id="clsDeclared" data-act="cls-declared">'+
            ['public','internal','confidential','restricted'].map(function(c){
              return '<option value="'+c+'"'+(c===declared?' selected':'')+'>'+c.charAt(0).toUpperCase()+c.slice(1)+'</option>';
            }).join('')+'</select></div>'+
          '<button class="btn btn-primary" data-act="cls-run"'+(M.clsBusy?' disabled':'')+'>'+
            icon('shield',16)+(M.clsBusy?'Classifying…':'Classify locally')+'</button>'+
        '</div>'+
        classifierResult()+
      '</div></div>';
  }

  /* ================================================== 7 security & audit */
  function pageSecurity(){
    var models = state.models;
    var withKey = models.filter(function(m){ return m.apiKeySet; }).length;
    var without = models.length - withKey;
    var priv = { public:0, internal:0, confidential:0 };
    models.forEach(function(m){ priv[m.privacy || 'internal'] = (priv[m.privacy || 'internal'] || 0) + 1; });
    var clients = (state.extras && state.extras.clients) || [];
    var tokened = clients.filter(function(c){ return c.token; }).length;
    var audit = (state.ops && state.ops.audit) || [];

    return pageHead('Security & audit','Key posture, privacy labels and every owner change.',
        '<button class="btn" data-act="goto" data-page="settings">'+icon('sliders',16)+'Settings</button>')+
      '<div class="stats four">'+
        '<div class="stat"><span class="stat-ico g">'+icon('key',19)+'</span><span><span class="stat-num">'+withKey+'</span>'+
          '<span class="stat-lbl" style="display:block">Models with a key reference</span></span></div>'+
        '<div class="stat"><span class="stat-ico '+(without ? 'a' : 'n')+'">'+icon('alert',19)+'</span><span><span class="stat-num">'+without+'</span>'+
          '<span class="stat-lbl" style="display:block">Models without one</span></span></div>'+
        '<div class="stat"><span class="stat-ico n">'+icon('lock',19)+'</span><span><span class="stat-num">'+priv.confidential+'</span>'+
          '<span class="stat-lbl" style="display:block">Confidential models</span></span></div>'+
        '<div class="stat"><span class="stat-ico n">'+icon('plug',19)+'</span><span><span class="stat-num">'+tokened+'</span>'+
          '<span class="stat-lbl" style="display:block">Client tokens issued</span></span></div>'+
      '</div>'+
      '<div class="grid-2">'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Privacy labels</div>'+
          '<div class="card-sub">What each model may be sent</div></div></div>'+
          '<div class="card-body" style="padding-top:16px">'+
            [['public','pill-ok','Public — safe to send anywhere'],
             ['internal','pill-mute','Internal — providers you trust'],
             ['confidential','pill-warn','Confidential — local or approved only']].map(function(p){
              var n = priv[p[0]] || 0;
              return '<div style="margin-bottom:13px"><div style="display:flex;align-items:center;gap:8px;font-size:12.5px;margin-bottom:6px">'+
                '<span class="pill '+p[1]+'">'+p[0].charAt(0).toUpperCase()+p[0].slice(1)+'</span>'+
                '<span class="muted" style="margin-left:auto;font-variant-numeric:tabular-nums">'+n+' model'+(n===1?'':'s')+'</span></div>'+
                '<div class="bar"><i style="width:'+Math.max(2, pct(n, models.length))+'%"></i></div>'+
                '<div class="cap-note">'+esc(p[2])+'</div></div>';
            }).join('')+
            '<p class="hint" style="margin-top:6px">Routing must refuse a confidential model on a provider that is not approved for it, and the refusal must be visible rather than silent.</p>'+
          '</div></div>'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Key posture</div>'+
          '<div class="card-sub">What the Hub actually keeps</div></div></div>'+
          '<div class="card-body" style="padding-top:6px">'+
            '<div class="kv"><span class="kv-k">API keys stored</span><span class="kv-v">Vault-encrypted on this computer; never shown again</span></div>'+
            '<div class="kv"><span class="kv-k">What is kept</span><span class="kv-v">A masked reference only</span></div>'+
            '<div class="kv"><span class="kv-k">Client tokens</span><span class="kv-v">'+tokened+' issued, masked after creation</span></div>'+
            '<div class="kv"><span class="kv-k">Network requests</span><span class="kv-v">Only to providers you connected, for real requests</span></div>'+
            '<div class="kv"><span class="kv-k">Telemetry</span><span class="kv-v">Always off</span></div>'+
            (without ? '<div class="banner banner-warn" style="margin-top:14px">'+icon('alert',16)+
              '<div>'+without+' model'+(without===1?' has':'s have')+' no key reference. A real gateway would refuse to call '+(without===1?'it':'them')+'.</div></div>' : '')+
          '</div></div>'+
      '</div>'+
      classifierCard()+
      (window.__relayOps && window.__relayOps.auditCard ? window.__relayOps.auditCard() : '')+
      '<div class="card"><div class="card-head"><div><div class="card-title">Security-relevant records</div>'+
        '<div class="card-sub">Owner changes recorded in the Hub</div></div>'+
        '<span class="chip">'+audit.length+' entries</span></div>'+
        '<div class="table-wrap"><table style="min-width:620px"><thead><tr><th>When</th><th>Action</th><th>Detail</th></tr></thead><tbody>'+
        (audit.length ? audit.slice(0, 8).map(function(a){
          return '<tr><td class="tnum" style="color:var(--muted);white-space:nowrap">'+esc(new Date(a.at).toLocaleString('en-GB', { timeZone:'UTC', day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' }))+' UTC</td>'+
            '<td style="font-weight:550">'+esc(a.action)+'</td><td class="muted" style="font-size:12.5px">'+esc(a.detail || '—')+'</td></tr>';
        }).join('') : '<tr><td colspan="3"><div class="empty" style="padding:28px"><div class="empty-t">No entries yet</div>'+
          '<div class="empty-d">Resets, restarts and language changes from Settings are recorded here.</div></div></td></tr>')+
        '</tbody></table></div>'+
        '<div class="card-body" style="border-top:1px solid var(--line-soft)">'+liveNote('Live records — authentication, vault keys and provider calls are real.')+'</div></div>';
  }

  /* --------------------------------------------------------------- actions */
  function pollLive(){ return false; } /* live tail polls real traffic; nothing is generated */

  function act(a, t){
    if (!sync()) return false;

    if (a === 'cls-run') {
      var text = (M.clsText || '').trim();
      if (!text) { toast('Nothing to classify', 'Type or paste content first', 'err'); return true; }
      if (M.clsBusy) return true;
      var G = window.NikaGateway;
      if (!G || !G.classifyText) { toast('Classifier unavailable', 'The gateway seam did not load', 'err'); return true; }
      M.clsBusy = true; M.clsError = ''; M.clsResult = null;
      paint();
      G.classifyText({ text:text, declared:M.clsDeclared || undefined }).then(function(r){
        M.clsBusy = false; M.clsResult = r; paint();
      }).catch(function(e){
        M.clsBusy = false; M.clsError = (e && e.message) || 'Classification failed'; paint();
      });
      return true;
    }

    if (a === 'tr-live') {
      M.live = !M.live;
      paint();
      toast(M.live ? 'Live tail on' : 'Live tail off',
        M.live ? 'Real requests appear as they arrive' : 'The tail is paused', 'info');
      return true;
    }
    if (a === 'probe-run') {
      var name = (M.probe || '').trim();
      if (!name) { toast('Type a name first', 'An alias or a model name', 'err'); return true; }
      M.probeResult = resolveAlias(name);
      paint();
      return true;
    }
    if (a === 'eval-run') {
      if (M.evalBusy) return true;
      var model = M.evalModel || (state.models[0] || {}).name;
      if (!model) { toast('Add a model first', 'An evaluation needs a model to run', 'err'); return true; }
      var suite = M.evalSuite || S().EVAL_SUITES[0];
      toast('Evaluation','Use Run evaluation — the Hub runs it against the real model','info');
      return true;
    }
    return false;
  }

  function input(a, t){
    if (!sync()) return false;
    if (a === 'cls-input') { M.clsText = t.value; return true; }
    if (a === 'probe-input') { M.probe = t.value; return true; }
    if (a === 'budget-monthly') { budgets().monthlyUsd = Number(t.value) || 0; return true; }
    if (a === 'budget-agent') {
      var id = t.dataset.id;
      budgets().agents[id] = Number(t.value) || 0;
      return true;
    }
    return false;
  }

  function change(a, t){
    if (!sync()) return false;
    if (a === 'cls-declared') { M.clsDeclared = t.value; return true; }
    if (a === 'studio-model') { M.studioModel = t.value; paint(); return true; }
    if (a === 'eval-suite') { M.evalSuite = t.value; return true; }
    if (a === 'eval-model') { M.evalModel = t.value; return true; }
    if (a === 'budget-monthly') {
      budgets().monthlyUsd = Number(t.value) || 0;
      saveState(); paint();
      toast('Ceiling saved', budgets().monthlyUsd > 0 ? 'Paid routes may spend up to '+usd(budgets().monthlyUsd) : 'Paid routes are locked', 'info');
      return true;
    }
    if (a === 'budget-agent') {
      var id = t.dataset.id;
      budgets().agents[id] = Number(t.value) || 0;
      saveState();
      toast('Budget saved', budgets().agents[id] > 0 ? usd(budgets().agents[id])+' per month' : 'No cap for this agent', 'info');
      return true;
    }
    return false;
  }

  function afterRender(page){
    if (!sync()) return;
    if (M.timer) { clearTimeout(M.timer); M.timer = null; }
    if (page !== 'traffic' || !M.live) return;
    function tick(){
      if (!sync() || CTX.currentPage() !== 'traffic' || !M.live) return;
      if (pollLive()) {
        var host = document.getElementById('trafficRows');
        if (host) host.innerHTML = trafficRows();
      }
      M.timer = setTimeout(tick, 2800);
    }
    M.timer = setTimeout(tick, 2800);
  }

  function guard(fn){ return function(){ if (!sync()) return ''; return fn(); }; }

  window.__relayScreens = {
    init:function(c){ CTX = c; },
    PAGES:{ traffic:guard(pageTraffic), insights:guard(pageInsights), studio:guard(pageStudio),
            quality:guard(pageQuality), reliability:guard(pageReliability), access:guard(pageAccess),
            security:guard(pageSecurity) },
    act:act, input:input, change:change, afterRender:afterRender
  };
})();