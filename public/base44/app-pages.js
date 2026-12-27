/* ============================================================================
   State-driven pages — Overview, Models, Providers, Usage & costs, Activity log
   and Settings.

   Extracted from app.js so each screen has its own file. This module renders
   and handles its own row-level actions; app.js owns the shell, the router,
   the modals and the shared blocks it passes in through init().

   Every number here is derived from live gateway state; Unknown where unmeasured.
   ============================================================================ */
(function(){
  'use strict';

  var CTX = null;
  var state, ui, esc, icon, num, usd, fmtTokens, catalogOf, providerRecord, statusOf, statusPill,
      pageHead, statCard, rangeSeg, healthBanner, connectedCount, limitedCount, resolveAlias,
      saveState, paint, toast, openModal, closeModal, downloadFile;

  function sync(){
    if (!CTX) return false;
    state = CTX.state(); ui = CTX.ui;
    esc = CTX.esc; icon = CTX.icon; num = CTX.num; usd = CTX.usd; fmtTokens = CTX.fmtTokens;
    catalogOf = CTX.catalogOf; providerRecord = CTX.providerRecord;
    statusOf = CTX.statusOf; statusPill = CTX.statusPill;
    pageHead = CTX.pageHead; statCard = CTX.statCard; rangeSeg = CTX.rangeSeg; healthBanner = CTX.healthBanner;
    connectedCount = CTX.connectedCount; limitedCount = CTX.limitedCount; resolveAlias = CTX.resolveAlias;
    saveState = CTX.saveState; paint = CTX.paint; toast = CTX.toast;
    openModal = CTX.openModal; closeModal = CTX.closeModal; downloadFile = CTX.downloadFile;
    return true;
  }

  /* ------------------------------------------------------------ derived */
  function rangeMult(){ return state.range === '7d' ? 6.7 : state.range === '30d' ? 27.4 : 1; }
  function rangeLabel(){ return state.range === '7d' ? 'Last 7 days' : state.range === '30d' ? 'Last 30 days' : 'Today'; }
  function usageRows(){
    var m = rangeMult();
    return state.usage.map(function(r){
      return { name:r.name, provider:r.provider, requests:Math.round(r.requests*m), tokens:Math.round(r.tokens*m), cost:r.cost*m };
    });
  }
  function totals(){
    var rows = usageRows(), t = { requests:0, tokens:0, cost:0 };
    rows.forEach(function(r){ t.requests += r.requests; t.tokens += r.tokens; t.cost += r.cost; });
    t.avg = t.cost / Math.max(t.requests,1);
    return t;
  }
  /* Both KPI figures come from the activity log, so the filter a KPI opens
     explains the number instead of pointing at an unrelated list. */
  function ovStats(){ var L=window.__nikaLive||{}; return (L.overviewStats||{})[state.range]||null; }
  function successRate(){ var o=ovStats(); return o?o.successRate:null; }
  function p50Latency(){ var o=ovStats(); return o?o.p50:null; }

  /* ----------------------------------------------------------- overview */
  function pageOverview(){
    var t = totals(); var ov = ovStats(); if (ov) { t.requests = ov.requests; t.cost = ov.spend; }
    var limited = limitedCount();
    var up = state.health === 'offline';
    var rate = successRate(), p50 = p50Latency();
    var chartMax = Math.max.apply(null, state.series);
    var bars = state.series.map(function(v, i){
      var h = Math.max(4, Math.round(v/chartMax*100));
      return '<div class="bar-col"><span class="bar-tip">'+i+':00 · '+num(v)+' requests</span><i style="height:'+h+'%"></i></div>';
    }).join('');
    var xlabels = state.series.map(function(v,i){ return '<span>'+(i%4===0 ? (i<10?'0'+i:i)+':00' : '')+'</span>'; }).join('');
    var healthRows = state.providers.map(function(p){
      var st = statusOf(p), c = catalogOf(p.id);
      var pill = st==='connected' ? '<span class="pill pill-ok"><span class="d"></span>OK</span>'
        : st==='rate_limited' ? '<span class="pill pill-warn"><span class="d"></span>429</span>'
        : st==='not_verified' ? '<span class="pill pill-mute"><span class="d"></span>Not verified</span>'
        : '<span class="pill pill-err"><span class="d"></span>Failed</span>';
      return '<div class="hrow"><span class="pdot" style="background:'+c.accent+'"></span>'+
        '<span class="hrow-name">'+esc(c.name)+'</span>'+
        '<span class="hrow-lat">'+(p.latency==null?'Unknown':num(p.latency)+' ms')+'</span>'+pill+'</div>';
    }).join('');
    var recent = state.activity.slice(0,5).map(function(a){
      var st = a.status < 300 ? 'pill-ok' : (a.status < 500 ? 'pill-warn' : 'pill-err');
      var alias = a.requested && a.requested !== a.model;
      return '<tr><td class="tnum" style="color:var(--muted)">'+esc(a.t)+'</td>'+
        '<td><span class="mname">'+esc(a.model||'— no model answered')+'</span>'+
          (alias ? '<span class="hint" style="display:block">asked for <b style="font-weight:600">'+esc(a.requested)+'</b></span>' : '')+'</td>'+
        '<td><span class="pcell"><span class="pdot" style="background:'+catalogOf(a.provider).accent+'"></span>'+esc(a.provider?catalogOf(a.provider).name:'Hub (blocked)')+'</span></td>'+
        '<td><span class="pill '+st+'">'+a.status+'</span></td>'+
        '<td class="ta-r tnum">'+(a.latency==null?'Unknown':(a.latency==null?'Unknown':num(a.latency)+' ms'))+'</td></tr>';
    }).join('');

    return pageHead('Overview','Every model, one gateway. Here is how today is going.',
        '<div class="seg">'+rangeSeg()+'</div>'+
        '<button class="btn" data-act="refresh-providers">'+icon('refresh',16, ui.refreshing?'spin':'')+(ui.refreshing?'Refreshing…':'Refresh')+'</button>')+
      healthBanner()+
      '<div class="stats four">'+
        statCard('g','zap','Requests', up?'Unknown':num(t.requests), 'usage', 'sort=requests&dir=-1&range='+state.range)+
        statCard('n','shield','Success rate', up || rate === null ? 'Unknown' : rate.toFixed(1)+'%', 'activity', 'status=5xx')+
        statCard('n','gauge','p50 latency', up || p50 === null ? 'Unknown' : num(p50)+' <small>ms</small>', 'models', 'sort=latency&dir=-1')+
        statCard('g','chart','Spend', up?'Unknown':usd(t.cost), 'usage', 'sort=cost&dir=-1&range='+state.range)+
      '</div>'+
      '<div class="grid-2">'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Requests</div><div class="card-sub">'+rangeLabel()+' · hourly</div></div>'+
          '<span class="chip">'+icon('clock',13)+'Live data</span></div>'+
          '<div class="card-body"><div class="chart"><div class="chart-grid"><i></i><i></i><i></i><i></i></div>'+bars+'</div><div class="xaxis">'+xlabels+'</div></div></div>'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Provider health</div><div class="card-sub">'+connectedCount()+' of '+state.providers.length+' connected · '+state.providers.filter(function(p){return p.status==='connected';}).length+' healthy</div></div>'+
          (limited ? '<span class="pill pill-warn"><span class="d"></span>'+limited+' limited</span>' : '')+'</div>'+
          '<div class="card-body" style="padding-top:6px">'+healthRows+'</div></div>'+
      '</div>'+
      '<div class="card"><div class="card-head"><div><div class="card-title">Recent activity</div><div class="card-sub">Live gateway requests, newest first</div></div>'+
        '<button class="link-btn" data-act="goto" data-page="activity">View all '+icon('arrowUR',14)+'</button></div>'+
        '<div class="table-wrap"><table><thead><tr><th>Time</th><th>Model answered</th><th>Provider</th><th>Status</th><th class="ta-r">Latency</th></tr></thead><tbody>'+recent+'</tbody></table></div></div>';
  }

  /* ------------------------------------------------------------- models */
  function filteredModels(){
    var f = state.filters.models;
    var list = state.models.slice();
    if (f.provider !== 'all') list = list.filter(function(m){ return m.provider === f.provider; });
    if (f.status !== 'all') {
      list = list.filter(function(m){
        var rec = providerRecord(m.provider) || { status:'connected' };
        var st = statusOf(rec);
        return f.status === 'limited' ? st === 'rate_limited' : st !== 'rate_limited';
      });
    }
    if (f.q) {
      var q = f.q.toLowerCase();
      list = list.filter(function(m){
        return m.name.toLowerCase().indexOf(q) > -1 || catalogOf(m.provider).name.toLowerCase().indexOf(q) > -1;
      });
    }
    list.sort(function(a,b){
      var k = f.sort, d = f.dir, av, bv;
      if (k === 'name') { av = a.name; bv = b.name; return av < bv ? -d : av > bv ? d : 0; }
      if (k === 'context') { av = a.context; bv = b.context; }
      else if (k === 'price') { av = a.priceIn; bv = b.priceIn; }
      else { av = a.latency; bv = b.latency; }
      /* Unknown (null) always sorts last, either direction */
      if (av === null || av === undefined) return (bv === null || bv === undefined) ? 0 : 1;
      if (bv === null || bv === undefined) return -1;
      return (av - bv) * d;
    });
    return list;
  }
  var modelShow = 200;
  function modelRows(){
    var list = filteredModels();
    if (!state.models.length) {
      return '<tr><td colspan="8" style="padding:0"><div class="empty"><div class="empty-ico">'+icon('plug',20)+'</div>'+
        '<div class="empty-t">No models approved yet — open NIKA Hub - Gateway and add a model.</div>'+
        '<div class="empty-d">Models appear here after you connect a provider and add them yourself. Nothing is added automatically.</div>'+
        '<button class="btn btn-sm btn-primary" data-act="open-connect" style="margin-top:6px">'+icon('plus',14)+'Connect provider</button></div></td></tr>';
    }
    if (!list.length) {
      return '<tr><td colspan="8" style="padding:0"><div class="empty"><div class="empty-ico">'+icon('search',20)+'</div>'+
        '<div class="empty-t">No models match your filters</div>'+
        '<div class="empty-d">Try another provider, or clear the search to see all '+state.models.length+' models.</div>'+
        '<button class="btn btn-sm" data-act="clear-model-filters" style="margin-top:6px">Clear filters</button></div></td></tr>';
    }
    var shown = list.slice(0, modelShow);
    return shown.map(function(m){
      var rec = providerRecord(m.provider) || { status:'connected' };
      var st = statusOf(rec);
      var pill = st === 'rate_limited' ? '<span class="pill pill-warn"><span class="d"></span>Rate limited</span>'
        : st === 'unreachable' ? '<span class="pill pill-err"><span class="d"></span>Unavailable</span>'
        : '<span class="pill pill-ok"><span class="d"></span>Available</span>';
      return '<tr><td><span class="mname">'+esc(m.name)+'</span></td>'+
        '<td><span class="pcell"><span class="pdot" style="background:'+catalogOf(m.provider).accent+'"></span>'+esc(catalogOf(m.provider).name)+'</span></td>'+
        '<td>'+(window.__relayFeatures ? window.__relayFeatures.privacyChip(m.privacy) : '')+'</td>'+
        '<td class="tnum">'+(m.context==null?'Unknown':num(m.context))+'</td>'+
        '<td class="tnum">'+(m.priceIn==null?'Unknown':'$'+Number(m.priceIn).toFixed(2))+' <span class="muted">/ '+(m.priceOut==null?'Unknown':'$'+Number(m.priceOut).toFixed(2))+'</span></td>'+
        '<td class="tnum">'+(m.latency==null?'Unknown':num(m.latency)+' ms')+'</td>'+
        '<td>'+pill+'</td>'+
        '<td class="ta-r"><button class="btn btn-xs row-act" data-act="use-model" data-id="'+esc(m.name)+'">Route</button></td></tr>';
    }).join('') + (list.length > shown.length
      ? '<tr><td colspan="8" style="text-align:center;padding:14px"><span class="muted" style="font-size:12.5px">Showing '+shown.length+' of '+list.length+' models</span> '+
        '<button class="btn btn-sm" data-act="models-more">Show more</button></td></tr>' : '');
  }
  function sortTh(key, label){
    var f = state.filters.models, on = f.sort === key;
    return '<th class="sortable'+(on?' sorted':'')+'" data-act="sort" data-key="'+key+'">'+label+
      '<span class="sort-ind">'+(on && f.dir === -1 ? '↑' : '↓')+'</span></th>';
  }
  function sortChip(){
    var f = state.filters.models;
    if (f.sort === 'name') return '';
    var label = { context:'context window', price:'input price', latency:'p50 latency' }[f.sort] || f.sort;
    return '<span class="chip">Sorted by '+esc(label)+', '+(f.dir === -1 ? 'highest first' : 'lowest first')+
      ' <button class="link-btn" data-act="clear-model-filters" style="margin-left:4px">Reset</button></span>';
  }
  function pageModels(){
    var providers = state.providers.map(function(p){
      return '<option value="'+p.id+'"'+(state.filters.models.provider===p.id?' selected':'')+'>'+esc(catalogOf(p.id).name)+'</option>';
    }).join('');
    var limited = limitedCount();
    return pageHead('Models','Search every model reachable through the hub.',
        '<div class="input-wrap"><span class="ic">'+icon('search',15)+'</span><input class="input search-input" data-act="msearch" placeholder="Search models" value="'+esc(state.filters.models.q)+'"></div>'+
        '<button class="btn" data-act="open-lists">'+icon('list',16)+'Model lists</button>'+
        '<button class="btn btn-primary" data-act="new-model">'+icon('plus',16)+'Add model</button>')+
      (limited ? '<div class="banner banner-warn">'+icon('alert',17)+'<div><b>'+limited+' provider'+(limited===1?' is':'s are')+' rate limited.</b> Those models cool until reset; Auto uses another eligible route.</div>'+
        '<div class="banner-actions"><button class="btn btn-sm" data-act="only-limited">Show paused</button></div></div>' : '')+
      '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">'+
        '<div class="seg">'+
          '<button class="'+(state.filters.models.status==='all'?'on':'')+'" data-act="mstatus" data-v="all">All models</button>'+
          '<button class="'+(state.filters.models.status==='available'?'on':'')+'" data-act="mstatus" data-v="available">Available</button>'+
          '<button class="'+(state.filters.models.status==='limited'?'on':'')+'" data-act="mstatus" data-v="limited">Rate limited</button>'+
        '</div>'+
        '<select class="select" data-act="mprovider" style="width:190px"><option value="all">All providers</option>'+providers+'</select>'+
        sortChip()+
        '<span class="muted" style="margin-left:auto;font-size:12.5px" id="modelCount">'+filteredModels().length+' of '+state.models.length+' models</span>'+
      '</div>'+
      (window.__relayFeatures ? window.__relayFeatures.discoveryCard() : '')+
      '<div class="card"><div class="table-wrap"><table style="min-width:840px"><thead><tr>'+
        sortTh('name','Model')+'<th>Provider</th><th>Privacy</th>'+sortTh('context','Context')+sortTh('price','Price in / out')+sortTh('latency','p50')+
        '<th>Status</th><th class="ta-r"></th></tr></thead><tbody id="modelRows">'+modelRows()+'</tbody></table></div></div>';
  }

  /* ---------------------------------------------------------- providers */
  function providerCard(p){
    var st = statusOf(p), c = catalogOf(p.id);
    var models = state.models.filter(function(m){ return m.provider === p.id; });
    var limited = st === 'rate_limited';
    var foot;
    if (st === 'unreachable' || st === 'failed') {
      foot = '<div class="pfoot-l"><span class="d" style="background:#c9503c"></span>'+esc(p.statusReason||'Failed')+'</div>'+
        '<button class="link-btn" data-act="manage" data-id="'+p.id+'">Manage '+icon('arrowUR',13)+'</button>';
    } else if (limited) {
      foot = '<div class="pfoot-l"><span class="d" style="background:#d79a2b"></span>'+esc(p.statusReason||'Rate limited')+'</div>'+
        '<button class="btn btn-xs" data-act="retry-provider" data-id="'+p.id+'">Retry</button>';
    } else if (st === 'not_verified') {
      foot = '<div class="pfoot-l"><span class="d" style="background:#9aa3a0"></span>Never checked</div>'+
        '<button class="link-btn" data-act="manage" data-id="'+p.id+'">Manage '+icon('arrowUR',13)+'</button>';
    } else {
      foot = '<div class="pfoot-l"><span class="d"></span>Last checked '+esc(p.checked)+'</div>'+
        '<button class="link-btn" data-act="manage" data-id="'+p.id+'">Manage '+icon('arrowUR',13)+'</button>';
    }
    return '<article class="pcard">'+
      '<div class="pcard-top">'+CTX.mark(p.id)+statusPill(st)+'</div>'+
      '<div class="pname">'+esc(c.name)+'</div>'+
      '<div class="psub">'+esc(c.subtitle)+'</div>'+
      '<div class="pmeta">'+
        '<div><div class="pmeta-lbl">Available models</div><div class="pmeta-val">'+models.length+'</div></div>'+
        '<div><div class="pmeta-lbl">Median latency</div><div class="pmeta-val">'+(p.latency==null?'—':num(p.latency)+' <small>ms</small>')+'</div></div>'+
      '</div>'+
      '<div class="cap"><div class="cap-row"><span>Capacity remaining</span><b>'+(p.capacity==null?'Unknown':p.capacity+'%')+'</b></div>'+
        '<div class="bar'+(limited?' amber':'')+'"><i style="width:'+(p.capacity==null?0:p.capacity)+'%"></i></div>'+
        '<div class="cap-note">'+esc(p.capacityNote||'Capacity not measured')+'</div></div>'+
      '<div class="pfoot">'+foot+'</div></article>';
  }
  function pageProviders(){
    var list = ui.providerFilter === 'limited'
      ? state.providers.filter(function(p){ return statusOf(p) === 'rate_limited'; })
      : state.providers;
    var limited = limitedCount();
    return pageHead('Providers','Connect once. Put every model within reach.',
        '<button class="btn" data-act="refresh-providers"'+(ui.refreshing?' disabled':'')+'>'+icon('refresh',16, ui.refreshing?'spin':'')+(ui.refreshing?'Refreshing…':'Refresh status')+'</button>'+
        '<button class="btn btn-primary" data-act="open-connect">'+icon('plus',16)+'Connect provider</button>')+
      healthBanner()+
      '<div class="stats">'+
        '<button class="stat" data-act="clear-provider-filter"><span class="stat-ico g">'+icon('plug',19)+'</span>'+
          '<span><span class="stat-num">'+connectedCount()+'</span><span class="stat-lbl" style="display:block">Connected providers</span></span>'+
          '<span class="stat-arrow">'+icon('arrowUR',15)+'</span></button>'+
        '<button class="stat" data-act="goto" data-page="models" data-params="status=all"><span class="stat-ico n">'+icon('check',19)+'</span>'+
          '<span><span class="stat-num">'+state.models.length+'</span><span class="stat-lbl" style="display:block">Models available</span></span>'+
          '<span class="stat-arrow">'+icon('arrowUR',15)+'</span></button>'+
        '<button class="stat" data-act="only-limited"><span class="stat-ico a">'+icon('alert',19)+'</span>'+
          '<span><span class="stat-num">'+limited+'</span><span class="stat-lbl" style="display:block">Provider rate limited</span></span>'+
          '<span class="stat-arrow">'+icon('arrowUR',15)+'</span></button>'+
      '</div>'+
      (ui.providerFilter === 'limited' ? '<div style="display:flex;align-items:center;gap:10px;margin-bottom:12px"><span class="chip">Filtered: rate limited</span><button class="link-btn" data-act="clear-provider-filter">Show all providers</button></div>' : '')+
      '<div class="pgrid">'+list.map(providerCard).join('')+'</div>'+
      (!state.providers.length ? '<div class="card"><div class="empty"><div class="empty-ico">'+icon('plug',20)+'</div><div class="empty-t">No providers connected</div><div class="empty-d">Connect a provider to start. Your key is tested with the provider and stored vault-encrypted in the Hub only.</div><button class="btn btn-sm btn-primary" data-act="open-connect">'+icon('plus',14)+'Connect provider</button></div></div>' : '')+
      (list.length || !state.providers.length ? '' : '<div class="card"><div class="empty"><div class="empty-ico">'+icon('shield',20)+'</div><div class="empty-t">Nothing is rate limited</div><div class="empty-d">Every connected provider is answering normally.</div><button class="btn btn-sm" data-act="clear-provider-filter">Show all providers</button></div></div>')+
      '<p class="muted" style="font-size:11.5px;margin-top:16px">Live data from the Hub database. Unknown is shown where nothing has been measured.</p>';
  }

  /* ------------------------------------------------------------- usage */
  function usageFilter(){
    if (!state.filters.usage) state.filters.usage = { sort:'cost', dir:-1 };
    return state.filters.usage;
  }
  function sortedUsage(){
    var f = usageFilter(), rows = usageRows().slice();
    rows.sort(function(a,b){
      var av, bv;
      if (f.sort === 'name') { av = a.name; bv = b.name; return av < bv ? -f.dir : av > bv ? f.dir : 0; }
      if (f.sort === 'requests') { av = a.requests; bv = b.requests; }
      else if (f.sort === 'tokens') { av = a.tokens; bv = b.tokens; }
      else { av = a.cost; bv = b.cost; }
      return (av - bv) * f.dir;
    });
    return rows;
  }
  function usortTh(key, label){
    var f = usageFilter(), on = f.sort === key;
    return '<th class="sortable'+(on?' sorted':'')+'" data-act="usort" data-key="'+key+'">'+label+
      '<span class="sort-ind">'+(on && f.dir === -1 ? '↑' : '↓')+'</span></th>';
  }
  function usageSortChip(){
    var f = usageFilter();
    if (f.sort === 'cost' && f.dir === -1) return '';
    var label = { requests:'requests', tokens:'tokens', cost:'cost', name:'model name' }[f.sort] || f.sort;
    return '<span class="chip">Sorted by '+esc(label)+', '+(f.dir === -1 ? 'most first' : 'least first')+
      ' <button class="link-btn" data-act="usort-reset" style="margin-left:4px">Reset</button></span>';
  }
  function pageUsage(){
    var t = totals();
    var rows = usageRows();
    var byProvider = {};
    rows.forEach(function(r){
      byProvider[r.provider] = byProvider[r.provider] || { cost:0, requests:0 };
      byProvider[r.provider].cost += r.cost;
      byProvider[r.provider].requests += r.requests;
    });
    var provRows = Object.keys(byProvider).sort(function(a,b){ return byProvider[b].cost - byProvider[a].cost; }).map(function(id){
      var c = catalogOf(id), d = byProvider[id];
      var pct = Math.round(d.cost / t.cost * 100);
      return '<div style="margin-bottom:14px"><div style="display:flex;align-items:center;gap:8px;font-size:12.5px;margin-bottom:6px">'+
        '<span class="pdot" style="background:'+c.accent+'"></span><span style="font-weight:520">'+esc(c.name)+'</span>'+
        '<span class="muted" style="margin-left:auto;font-variant-numeric:tabular-nums">'+usd(d.cost)+' · '+pct+'%</span></div>'+
        '<div class="bar"><i style="width:'+Math.max(3,pct)+'%"></i></div></div>';
    }).join('');

    var liveDays = (window.__nikaLive && window.__nikaLive.seriesByDay) || [];
    var hourly = (window.__nikaLive && window.__nikaLive.seriesHourlyCost) || [];
    var labels, days;
    if (state.range === 'today') {
      labels = ['00','02','04','06','08','10','12','14','16','18','20','22'];
      days = labels.map(function(_, i){ return (hourly[i*2]||0) + (hourly[i*2+1]||0); });
    } else if (state.range === '7d') {
      var s7 = liveDays.slice(-7);
      labels = s7.map(function(r){ return r.day.slice(5); });
      days = s7.map(function(r){ return r.cost||0; });
    } else {
      labels = []; days = [];
      for (var w = 0; w < 5; w++) {
        var chunk = liveDays.slice(w*6, w*6+6);
        if (!chunk.length) break;
        labels.push(chunk[0].day.slice(5));
        days.push(chunk.reduce(function(a,r){ return a+(r.cost||0); },0));
      }
    }
    var dmax = Math.max.apply(null, days.concat([0.000001]));
    var dayBars = days.map(function(v,i){
      var h = Math.max(5, Math.round(v/dmax*100));
      return '<div class="bar-col"><span class="bar-tip">'+labels[i]+' · '+usd(v)+'</span><i style="height:'+h+'%"></i></div>';
    }).join('');
    var dayLabels = days.map(function(v,i){
      return '<span>'+((days.length > 9 && i%2) ? '' : (labels[i]||''))+'</span>';
    }).join('');

    var tableRows = sortedUsage().map(function(r){
      return '<tr><td><span class="mname">'+esc(r.name)+'</span></td>'+
        '<td><span class="pcell"><span class="pdot" style="background:'+catalogOf(r.provider).accent+'"></span>'+esc(catalogOf(r.provider).name)+'</span></td>'+
        '<td class="ta-r tnum">'+num(r.requests)+'</td>'+
        '<td class="ta-r tnum">'+fmtTokens(r.tokens)+'</td>'+
        '<td class="ta-r tnum" style="font-weight:550">'+usd(r.cost)+'</td></tr>';
    }).join('');

    return pageHead('Usage & costs','What the gateway spent, and on which models.',
        '<div class="seg">'+rangeSeg()+'</div>'+
        '<button class="btn" data-act="export">'+icon('download',16)+'Export CSV</button>')+
      '<div class="stats four">'+
        '<button class="stat" data-act="goto" data-page="activity"><span class="stat-ico g">'+icon('zap',19)+'</span><span><span class="stat-num">'+num(t.requests)+'</span><span class="stat-lbl" style="display:block">Requests</span></span><span class="stat-arrow">'+icon('arrowUR',15)+'</span></button>'+
        '<button class="stat" data-act="goto" data-page="usage" data-params="sort=tokens&amp;dir=-1"><span class="stat-ico n">'+icon('layers',19)+'</span><span><span class="stat-num">'+fmtTokens(t.tokens)+'</span><span class="stat-lbl" style="display:block">Tokens</span></span><span class="stat-arrow">'+icon('arrowUR',15)+'</span></button>'+
        '<button class="stat" data-act="goto" data-page="usage" data-params="sort=cost&amp;dir=-1"><span class="stat-ico g">'+icon('chart',19)+'</span><span><span class="stat-num">'+usd(t.cost)+'</span><span class="stat-lbl" style="display:block">Spend</span></span><span class="stat-arrow">'+icon('arrowUR',15)+'</span></button>'+
        '<div class="stat"><span class="stat-ico n">'+icon('gauge',19)+'</span><span><span class="stat-num">$'+t.avg.toFixed(4)+'</span><span class="stat-lbl" style="display:block">Avg cost / request</span></span></div>'+
      '</div>'+
      '<div class="grid-2">'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Spend</div><div class="card-sub">'+rangeLabel()+'</div></div><span class="chip">'+usd(t.cost)+' total</span></div>'+
          '<div class="card-body"><div class="chart">'+dayBars+'</div><div class="xaxis">'+dayLabels+'</div></div></div>'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Cost by provider</div><div class="card-sub">Share of total spend</div></div></div>'+
          '<div class="card-body" style="padding-top:16px">'+provRows+'</div></div>'+
      '</div>'+
      '<div class="card"><div class="card-head"><div><div class="card-title">Top models</div><div class="card-sub">Click a column to sort</div></div>'+
        '<div style="display:flex;align-items:center;gap:8px">'+usageSortChip()+'<span class="chip">Live data</span></div></div>'+
        '<div class="table-wrap"><table><thead><tr>'+usortTh('name','Model')+'<th>Provider</th>'+
          usortTh('requests','Requests')+usortTh('tokens','Tokens')+usortTh('cost','Cost')+'</tr></thead><tbody>'+tableRows+'</tbody></table></div></div>'+
      (window.__relayFeatures ? window.__relayFeatures.ledgerCard() : '');
  }

  /* ---------------------------------------------------------- activity */
  function filteredActivity(){
    var f = state.filters.activity;
    var list = state.activity.slice();
    if (f.provider !== 'all') list = list.filter(function(a){ return a.provider === f.provider; });
    if (f.status !== 'all') {
      list = list.filter(function(a){
        if (f.status === '2xx') return a.status < 300;
        if (f.status === '4xx') return a.status >= 400 && a.status < 500;
        return a.status >= 500;
      });
    }
    if (f.q) {
      var q = f.q.toLowerCase();
      list = list.filter(function(a){
        return a.model.toLowerCase().indexOf(q) > -1 || a.path.toLowerCase().indexOf(q) > -1 ||
          (a.requested || '').toLowerCase().indexOf(q) > -1;
      });
    }
    return list;
  }
  function activityRows(){
    var list = filteredActivity();
    if (!list.length) {
      return '<tr><td colspan="8" style="padding:0"><div class="empty"><div class="empty-ico">'+icon('list',20)+'</div>'+
        '<div class="empty-t">No requests match these filters</div><div class="empty-d">Widen the status filter, pick another provider, or clear the search.</div>'+
        '<button class="btn btn-sm" data-act="clear-activity-filters" style="margin-top:6px">Clear filters</button></div></td></tr>';
    }
    return list.map(function(a, i){
      var st = a.status < 300 ? 'pill-ok' : (a.status < 500 ? 'pill-warn' : 'pill-err');
      var alias = a.requested && a.requested !== a.model;
      return '<tr><td class="tnum" style="color:var(--muted);white-space:nowrap">'+esc(a.t)+'</td>'+
        '<td><span class="chip mono">POST</span></td>'+
        '<td><span style="font-family:var(--mono);font-size:12px;color:var(--ink-2)">'+esc(a.path)+'</span></td>'+
        '<td>'+(alias
          ? '<span class="hint" style="display:block">asked for <b style="font-weight:600">'+esc(a.requested)+'</b></span>'+
            '<span class="mname">'+esc(a.model)+'</span>'
          : '<span class="mname">'+esc(a.model)+'</span>')+'</td>'+
        '<td><span class="pill '+st+'">'+a.status+'</span></td>'+
        '<td class="ta-r tnum">'+num(a.latency)+' ms</td>'+
        '<td class="ta-r tnum">'+num(a.tokens)+'</td>'+
        '<td class="ta-r"><button class="btn btn-xs row-act" data-act="why-model" data-idx="'+i+'">Why?</button></td></tr>';
    }).join('');
  }
  function activityChip(){
    var f = state.filters.activity, bits = [];
    if (f.status !== 'all') bits.push(f.status === '5xx' ? 'server errors only' : (f.status === '4xx' ? 'client errors only' : 'successful only'));
    if (f.provider !== 'all') bits.push('provider '+catalogOf(f.provider).name);
    if (f.q) bits.push('search “'+f.q+'”');
    if (!bits.length) return '';
    return '<span class="chip">Filtered: '+esc(bits.join(' · '))+
      ' <button class="link-btn" data-act="clear-activity-filters" style="margin-left:4px">Clear</button></span>';
  }
  function pageActivity(){
    var providers = state.providers.map(function(p){
      return '<option value="'+p.id+'"'+(state.filters.activity.provider===p.id?' selected':'')+'>'+esc(catalogOf(p.id).name)+'</option>';
    }).join('');
    return pageHead('Activity log','Every request the gateway handled, newest first.',
        '<div class="input-wrap"><span class="ic">'+icon('search',15)+'</span><input class="input search-input" data-act="asearch" placeholder="Search model or path" value="'+esc(state.filters.activity.q)+'"></div>'+
        '<button class="btn" data-act="toggle-live">'+icon('zap',16)+'<span class="'+(ui.live?'onoff-on':'onoff-off')+'">'+(ui.live?'Live on':'Live off')+'</span></button>')+
      '<div class="banner" style="background:var(--surface-2);border-color:var(--line);color:var(--muted)">'+icon('info',16)+
        '<div><b>Asked for</b> is the name the client sent; <b>the model under it</b> is what actually answered. Press <b>Why?</b> on a row to see how a name was resolved.</div></div>'+
      '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">'+
        '<div class="seg">'+['all','2xx','4xx','5xx'].map(function(v){
          return '<button class="'+(state.filters.activity.status===v?'on':'')+'" data-act="astatus" data-v="'+v+'">'+(v==='all'?'All':v)+'</button>';
        }).join('')+'</div>'+
        '<select class="select" data-act="aprovider" style="width:190px"><option value="all">All providers</option>'+providers+'</select>'+
        activityChip()+
        '<span class="muted" style="margin-left:auto;font-size:12.5px">'+filteredActivity().length+' of '+state.activity.length+' requests</span>'+
        '<button class="btn btn-sm btn-danger" data-act="clear-activity">'+icon('trash',14)+'Clear log</button>'+
      '</div>'+
      '<div class="card"><div class="table-wrap"><table style="min-width:900px"><thead><tr><th>Time</th><th>Method</th><th>Path</th><th>Asked for → model</th><th>Status</th><th class="ta-r">Latency</th><th class="ta-r">Tokens</th><th class="ta-r"></th></tr></thead>'+
        '<tbody id="activityRows">'+activityRows()+'</tbody></table></div>'+
        '<div class="card-body" style="border-top:1px solid var(--line-soft)"><span class="chip">Live data</span>'+
        ' <span class="muted" style="font-size:12px">Requests are routed only to providers you connected and models you added.</span></div></div>';
  }

  /* ---------------------------------------------------------- settings */
  function switchRow(t, d, key){
    return '<div class="sw-row"><div><div class="sw-t">'+t+'</div><div class="sw-d">'+d+'</div></div>'+
      '<button class="sw'+(state.settings[key]?' on':'')+'" data-act="toggle-setting" data-key="'+key+'" aria-label="Toggle '+esc(t)+'"></button></div>';
  }
  function themeCard(v, name){
    var on = (state.settings.theme || 'system') === v;
    var bars = '<i style="top:8px;width:26px"></i><i style="top:15px;width:34px"></i><i style="top:22px;width:18px"></i>'+
      '<b style="top:29px;width:15px"></b>';
    return '<button class="theme-card'+(on?' on':'')+'" data-act="set-theme" data-v="'+v+'" aria-pressed="'+on+'">'+
      '<span class="theme-thumb theme-thumb-'+v+'">'+bars+'</span>'+
      '<span class="theme-name">'+name+'</span></button>';
  }
  function pageSettings(){
    var s = state.settings;
    var provOpts = state.providers.map(function(p){
      return '<option value="'+p.id+'"'+(s.defaultProvider===p.id?' selected':'')+'>'+esc(catalogOf(p.id).name)+'</option>';
    }).join('');
    var modelOpts = state.models.map(function(m){
      return '<option value="'+esc(m.name)+'"'+(s.defaultModel===m.name?' selected':'')+'>'+esc(m.name)+'</option>';
    }).join('');
    return pageHead('Settings','Gateway behaviour, defaults and local data.',
        '<button class="btn" data-act="goto" data-page="providers">'+icon('plug',16)+'Providers</button>')+
      '<div class="set-section">'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Appearance</div><div class="card-sub">Choose the colours you see in the app</div></div>'+
          '<span class="chip">'+esc(s.theme || 'system')+'</span></div>'+
          '<div class="card-body">'+
            '<div class="field"><label>Color mode</label>'+
              '<div class="theme-pick">'+
                themeCard('system','System')+
                themeCard('light','Light')+
                themeCard('dark','Dark')+
              '</div>'+
              '<span style="font-size:11.5px;color:var(--muted)">System follows your device. The logo switches with the mode, and your choice is saved in the Hub.</span>'+
            '</div>'+
          '</div></div>'+

        '<div class="card"><div class="card-head"><div><div class="card-title">Gateway</div><div class="card-sub">How this gateway identifies itself</div></div>'+
          '<span class="pill '+(state.health==='offline'?'pill-err':'pill-ok')+'"><span class="d"></span>'+(state.health==='offline'?'Offline':'Online')+'</span></div>'+
          '<div class="card-body"><div class="set-grid">'+
            '<div class="field"><label for="setName">Gateway name</label><input class="input" id="setName" data-act="set" data-key="gatewayName" value="'+esc(s.gatewayName)+'"></div>'+
            '<div class="field"><label for="setPort">Port</label><input class="input" id="setPort" data-act="set" data-key="port" readonly title="Set at launch — restart the Hub to change" inputmode="numeric" value="'+esc((window.location&&window.location.port)||(window.__nikaLive&&window.__nikaLive.port)||'')+'"></div>'+
          '</div>'+
          '<div style="display:flex;align-items:center;gap:10px;margin-top:14px;padding:11px 12px;border:1px dashed var(--line);border-radius:10px;background:var(--surface-2)">'+
            '<span style="font-family:var(--mono);font-size:12.5px;color:var(--muted)">'+esc((window.__nikaLive&&window.__nikaLive.rootEndpoint)||(window.location&&window.location.origin)||'Unknown')+'</span>'+
            '<button class="btn btn-xs" data-act="copy-url" style="margin-left:auto">'+icon('copy',13)+'Copy</button>'+
          '</div></div></div>'+

        '<div class="card"><div class="card-head"><div><div class="card-title">Defaults</div><div class="card-sub">Applied when a request names no model</div></div></div>'+
          '<div class="card-body"><div class="set-grid">'+
            '<div class="field"><label>Default provider</label><select class="select" data-act="set" data-key="defaultProvider">'+provOpts+'</select></div>'+
            '<div class="field"><label>Default model</label><select class="select" data-act="set" data-key="defaultModel">'+modelOpts+'</select></div>'+
            '<div class="field"><label>Request timeout</label><select class="select" data-act="set" data-key="timeout">'+
              [10,20,30,60,120].map(function(n){ return '<option value="'+n+'"'+(Number(s.timeout)===n?' selected':'')+'>'+n+' seconds</option>'; }).join('')+
            '</select></div>'+
            '<div class="field"><label>Log level</label><select class="select" data-act="set" data-key="logLevel">'+
              ['error','warn','info','debug'].map(function(v){ return '<option value="'+v+'"'+(s.logLevel===v?' selected':'')+'>'+v+'</option>'; }).join('')+
            '</select></div>'+
          '</div></div></div>'+

        '<div class="card"><div class="card-head"><div><div class="card-title">Behaviour</div><div class="card-sub">Small switches, visible everywhere</div></div></div>'+
          '<div class="card-body" style="padding-top:4px">'+
            switchRow('Auto-retry on 429','Retry the next provider in the chain before returning an error.','autoRetry')+
            switchRow('Stream responses','Send tokens as they arrive instead of buffering the full answer.','stream')+
            switchRow('Log prompts','Store prompt text with each request. Off keeps the log metadata only.','logPrompts')+
            switchRow('Require an API key locally','Reject requests to this gateway that carry no key.','requireKey')+
          '</div></div>'+

        '<div class="card"><div class="card-head"><div><div class="card-title">Data & privacy</div><div class="card-sub">Data stays on this computer</div></div></div>'+
          '<div class="card-body"><div class="set-grid">'+
            '<div class="field"><label>Activity retention</label><select class="select" data-act="set" data-key="retention">'+
              ['7 days','30 days','90 days','Forever'].map(function(v){ return '<option value="'+v+'"'+(s.retention===v?' selected':'')+'>'+v+'</option>'; }).join('')+
            '</select></div>'+
            '<div class="field"><label>Gateway health (measured)</label><select class="select" data-act="health" disabled title="Measured by the Hub — read only">'+
              '<option value="healthy"'+(s.healthState==='healthy'?' selected':'')+'>Healthy</option>'+
              '<option value="degraded"'+(s.healthState==='degraded'?' selected':'')+'>Degraded — one provider rate limited</option>'+
              '<option value="offline"'+(s.healthState==='offline'?' selected':'')+'>Offline — health check failing</option>'+
            '</select></div>'+
          '</div>'+
          '<div class="sw-row" style="margin-top:6px"><div><div class="sw-t">Anonymous telemetry</div><div class="sw-d">Always off. No telemetry is sent.</div></div>'+
            '<button class="sw" data-act="noop" disabled aria-disabled="true" title="Telemetry is always off" aria-label="Telemetry is always off"></button></div>'+
          '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;padding-top:16px;border-top:1px solid var(--line-soft)">'+
            '<button class="btn btn-sm btn-danger" data-act="clear-activity">'+icon('trash',14)+'Clear activity log</button>'+
          '</div></div></div>'+

        '<div class="savebar'+(ui.dirty?' dirty':'')+'" id="savebar">'+
          '<span class="dot-dirty"></span>'+
          '<span class="savebar-t" id="savebarText">'+(ui.dirty?'Unsaved changes':'All changes saved')+'</span>'+
          '<span style="margin-left:auto;display:flex;gap:10px">'+
            '<button class="btn btn-sm" data-act="discard" title="Reverts unsaved fields; toggles save immediately">Discard fields</button>'+
            '<button class="btn btn-sm btn-primary" data-act="save-settings">Save changes</button>'+
          '</span></div>'+
        (window.__relayOps ? window.__relayOps.settingsCards() : '')+
        (window.__relayFeatures ? window.__relayFeatures.settingsCard() : '')+
        '<p class="muted" style="font-size:11.5px">Live data only. Unknown is shown where nothing has been measured yet.</p>'+
      '</div>';
  }

  /* --------------------------------------------------------- row actions */
  function whyModal(idx){
    var a = filteredActivity()[Number(idx)];
    if (!a) return;
    var r = resolveAlias(a.requested || a.model);
    var kind = { alias:['pill-warn','Alias'], direct:['pill-mute','Direct'], unresolved:['pill-err','Unresolved'] }[r.kind] || ['pill-mute', r.kind];
    openModal('<div class="modal" style="max-width:520px">'+
      '<div class="modal-head"><div><div class="modal-title">How this request was resolved</div>'+
        '<div class="modal-sub">The client name and the model that ran are kept apart on purpose.</div></div>'+
        '<button class="modal-x" data-act="close-modal" aria-label="Close">'+icon('x',17)+'</button></div>'+
      '<div class="modal-body">'+
        '<div class="kv"><span class="kv-k">Asked for</span><span class="kv-v" style="font-family:var(--mono)">'+esc(a.requested || a.model)+'</span></div>'+
        '<div class="kv"><span class="kv-k">Model that answered</span><span class="kv-v" style="font-family:var(--mono)">'+esc(a.model)+'</span></div>'+
        '<div class="kv"><span class="kv-k">Resolution</span><span class="kv-v"><span class="pill '+kind[0]+'">'+esc(kind[1])+'</span></span></div>'+
        '<div class="kv"><span class="kv-k">Provider</span><span class="kv-v">'+esc(catalogOf(a.provider).name)+'</span></div>'+
        '<div class="kv"><span class="kv-k">Status</span><span class="kv-v">'+a.status+' · '+num(a.latency)+' ms</span></div>'+
        '<p style="font-size:12.5px;color:var(--muted);margin-top:12px;line-height:1.55">'+esc(r.why)+'</p>'+
        (r.kind === 'alias' ? '<button class="link-btn" data-act="goto" data-page="studio" style="margin-top:10px">'+icon('arrowUR',13)+'See the alias table in Model Studio</button>' : '')+
        '<p style="font-size:11.5px;color:var(--muted-2);margin-top:12px">Live resolution against your approved models and aliases.</p>'+
      '</div>'+
      '<div class="modal-foot"><button class="btn" data-act="close-modal">Close</button></div></div>');
  }

  function act(a, t){
    if (!sync()) return false;
    if (a === 'usort') {
      var f = usageFilter();
      if (f.sort === t.dataset.key) f.dir = -f.dir;
      else { f.sort = t.dataset.key; f.dir = t.dataset.key === 'name' ? 1 : -1; }
      saveState(); paint();
      return true;
    }
    if (a === 'usort-reset') {
      state.filters.usage = { sort:'cost', dir:-1 };
      saveState(); paint();
      toast('Sort reset', 'Costliest models first', 'info');
      return true;
    }
    if (a === 'why-model') { whyModal(t.dataset.idx); return true; }
    if (a === 'models-more') { modelShow += 200; paint(); return true; }
    return false;
  }

  /* Every page resolves the shared context first, so a page is never rendered
     against a stale or missing state object. */
  function guard(fn){ return function(){ if (!sync()) return ''; return fn(); }; }

  window.__relayPages = {
    init:function(c){ CTX = c; },
    PAGES:{ overview:guard(pageOverview), models:guard(pageModels), providers:guard(pageProviders),
            usage:guard(pageUsage), activity:guard(pageActivity), settings:guard(pageSettings) },
    /* Other modules read these rows and totals, and such a page can be the very
       first paint of a session (a direct /#/traffic load) — before this module's
       afterRender() has run sync(). Resolve the context first, and hand back the
       empty shape each caller expects when there is no state yet. */
    modelRows:function(){ return sync() ? modelRows() : ''; },
    filteredModels:function(){ return sync() ? filteredModels() : []; },
    activityRows:function(){ return sync() ? activityRows() : ''; },
    filteredActivity:function(){ return sync() ? filteredActivity() : []; },
    usageRows:function(){ return sync() ? usageRows() : []; },
    totals:function(){ return sync() ? totals() : { requests:0, tokens:0, cost:0, avg:0 }; },
    act:act
  };
})();