/* ============================================================================
   Advanced routing — live, user-controlled.

   This module is a script. It receives the app's state and
   helpers through init() from app.js, so it never duplicates them. Every
   control is stored in localStorage and changes nothing outside the file.
   Live routing state comes from defaultRouting()/backend
   without touching the interface.
   ============================================================================ */
(function(){
  var CTX = null, rqTimer;
  var state, ui, esc, icon, saveState, paint, toast, clone,
      openModal, closeModal, pageHead, currentPage;

  function sync(){
    if (!CTX) return false;
    state = CTX.state();
    ui = CTX.ui;
    esc = CTX.esc; icon = CTX.icon; saveState = CTX.saveState; paint = CTX.paint;
    toast = CTX.toast; clone = CTX.clone; openModal = CTX.openModal;
    closeModal = CTX.closeModal; pageHead = CTX.pageHead; currentPage = CTX.currentPage;
    return true;
  }

  var RT_FEATURES = [
    { key:'tasks', label:'Task rules', desc:'Send each kind of work to the model you choose.' },
    { key:'agents', label:'Per-agent settings', desc:'Give each client its own profile and paid access.' },
    { key:'priority', label:'Priority order', desc:'Free, then limited-time paid, then paid within your limit.' },
    { key:'failover', label:'Failover', desc:'Attempts, time budget and which errors switch provider.' },
    { key:'queue', label:'Live queue', desc:'Ordering, waiting limits and the switch log.' }
  ];

  function defaultRouting(){
    return {
      master:false,
      features:{ tasks:true, agents:true, priority:true, failover:true, queue:true },
      profile:'local-first',
      ceiling:0,
      exhausted:'queue',
      taskRules:[
        { id:'t1', task:'Code', match:'Any coding request', target:'codestral', local:false, on:true },
        { id:'t2', task:'Long documents', match:'Context above 100k', target:'gemini-2.5-pro', local:false, on:true },
        { id:'t3', task:'Quick chat', match:'Under 2k tokens, interactive', target:'llama-3.1-8b-instant', local:false, on:true },
        { id:'t4', task:'Private content', match:'Marked private', target:'local:qwen2.5-14b', local:true, on:true },
        { id:'t5', task:'Batch jobs', match:'Offline, cost first', target:'mistral-small-3', local:false, on:false }
      ],
      agents:[
        { id:'jael', name:'Jael', kind:'Client', on:true, profile:'local-first', paid:'none' },
        { id:'n8n', name:'n8n', kind:'Client', on:true, profile:'local-first', paid:'limited' },
        { id:'cli', name:'nika-cli', kind:'Client', on:false, profile:'remote-first', paid:'ceiling' },
        { id:'claude', name:'Claude Desktop', kind:'Manual setup', on:false, profile:'remote-first', paid:'none' }
      ],
      tiers:[
        { id:'free', label:'Free', hint:'Local models and free tiers', items:[
          { id:'l1', label:'ollama · qwen2.5-14b', kind:'local' },
          { id:'l2', label:'lmstudio · llama-3.2-8b', kind:'local' },
          { id:'f1', label:'gemini-2.0-flash', kind:'free' },
          { id:'f2', label:'llama-3.1-8b-instant', kind:'free' }
        ]},
        { id:'limited', label:'Limited-time paid', hint:'Trials and promotional credit', items:[
          { id:'p1', label:'claude-sonnet-4.6', kind:'trial' },
          { id:'p2', label:'gpt-5-mini', kind:'trial' }
        ]},
        { id:'paid', label:'Paid within limit', hint:'Only up to your ceiling', items:[
          { id:'c1', label:'gpt-5.2', kind:'paid' },
          { id:'c2', label:'claude-opus-4.6', kind:'paid' }
        ]}
      ],
      failover:{ attempts:3, budget:20, retries:1, on429:true, on5xx:true, onTimeout:false },
      queue:[
        { id:'q1', task:'Chat', agent:'Jael', tier:'Free', state:'running', age:2, reason:'Interactive first' },
        { id:'q2', task:'Code', agent:'Jael', tier:'Free', state:'queued', age:4, reason:'Next in line' },
        { id:'q3', task:'Long document', agent:'n8n', tier:'Limited-time paid', state:'queued', age:18, reason:'Waiting on a rate limit' },
        { id:'q4', task:'Batch', agent:'nika-cli', tier:'Paid', state:'blocked', age:64, reason:'Paid tier locked — ceiling is $0' }
      ],
      log:[
        { t:'14:32:08', text:'gemini-2.5-flash answered · free tier' },
        { t:'14:31:44', text:'mistral-large-2 returned 429 · switched to llama-3.3-70b' },
        { t:'14:30:57', text:'gpt-5.2 skipped · paid ceiling reached' }
      ]
    };
  }

  function ensureRouting(){
    if (!sync()) return;
    var d = defaultRouting(), k;
    if (!state.routing) { state.routing = d; return; }
    var r = state.routing;
    for (k in d) if (r[k] === undefined) r[k] = d[k];
    for (k in d.features) if (r.features[k] === undefined) r.features[k] = d.features[k];
    for (k in d.failover) if (r.failover[k] === undefined) r.failover[k] = d.failover[k];
  }
  function paidLocked(){ return !(Number(state.routing.ceiling) > 0); }
  function rtStaged(){
    if (!ui.rFeatures) ui.rFeatures = clone(state.routing.features);
    return ui.rFeatures;
  }
  function rtPending(){
    var f = ui.rFeatures, n = 0, k;
    if (!f) return 0;
    for (k in f) if (!!f[k] !== !!state.routing.features[k]) n++;
    return n;
  }
  function agentById(id){
    var a = state.routing.agents.filter(function(x){ return x.id === id; });
    return a[0] || null;
  }
  function rtLog(text){
    var d = new Date();
    state.routing.log.unshift({ t:d.toTimeString().slice(0,8), text:text });
    if (state.routing.log.length > 12) state.routing.log.length = 12;
  }

  /* ---------------- blocks ---------------- */
  function rtCard(title, sub, right, body){
    return '<div class="card" style="margin-bottom:18px"><div class="card-head"><div><div class="card-title">'+title+'</div>'+
      '<div class="card-sub">'+sub+'</div></div>'+(right||'')+'</div>'+body+'</div>';
  }
  function rtOnPill(on){
    return '<span class="pill '+(on?'pill-ok':'pill-err')+'"><span class="d"></span>'+(on?'On':'Off')+'</span>';
  }
  function rtSwRow(title, desc, on, act, extra){
    return '<div class="sw-row"><div><div class="sw-t">'+title+'</div><div class="sw-d">'+desc+'</div></div>'+
      '<button class="sw'+(on?' on':'')+'" data-act="'+act+'" '+(extra||'')+' aria-pressed="'+!!on+'"></button></div>';
  }
  function rtSelect(act, val, list, fmt){
    return '<select class="select" data-act="'+act+'" style="width:138px">'+list.map(function(n){
      return '<option value="'+n+'"'+(Number(val)===Number(n)?' selected':'')+'>'+fmt(n)+'</option>';
    }).join('')+'</select>';
  }

  function rtMasterCard(){
    if (!sync()) return '';
    var r = state.routing, f = rtStaged(), pending = rtPending();
    var featRows = RT_FEATURES.map(function(x){
      return rtSwRow(esc(x.label), esc(x.desc), !!f[x.key], 'rt-feature', 'data-key="'+x.key+'"');
    }).join('');
    var ceilingOpts = [0,5,20,50,100].map(function(v){
      return '<option value="'+v+'"'+(Number(r.ceiling)===v?' selected':'')+'>'+(v ? '$'+v+' / month' : 'No paid spend')+'</option>';
    }).join('');
    var profs = [['local-first','Local-first'],['remote-first','Remote-first'],['custom','Custom']].map(function(p){
      return '<button data-act="rt-profile" data-v="'+p[0]+'"'+(r.profile===p[0]?' class="on"':'')+'>'+p[1]+'</button>';
    }).join('');
    return rtCard('Advanced routing','Off until you turn it on. Every feature is opt-in and only applied when you press Apply.',
      rtOnPill(r.master),
      '<div class="card-body" style="padding-top:4px">'+
        rtSwRow('Enable advanced routing','The master switch. Off keeps every setting on this page but uses none of it.', !!r.master, 'rt-master')+
        '<div class="lbl" style="margin:14px 0 2px">Features</div>'+
        featRows+
        '<div class="set-grid" style="margin-top:18px">'+
          '<div class="field"><label>Monthly paid ceiling</label><select class="select" data-act="rt-ceiling">'+ceilingOpts+'</select>'+
            '<span style="font-size:11.5px;color:var(--muted)">Paid routes stay locked while this is $0.</span></div>'+
          '<div class="field"><label>Local model placement</label><div class="seg">'+profs+'</div>'+
            '<span style="font-size:11.5px;color:var(--muted)">Where local models sit in the priority order.</span></div>'+
        '</div>'+
      '</div>'+
      '<div class="rt-foot"><span class="chip">'+(pending ? pending+' change'+(pending>1?'s':'')+' not applied' : 'All changes applied')+'</span>'+
        '<span class="spacer"></span>'+
        '<button class="btn btn-sm" data-act="rt-reset">Reset to defaults</button>'+
        '<button class="btn btn-sm" data-act="rt-discard"'+(pending?'':' disabled')+'>Discard</button>'+
        '<button class="btn btn-sm btn-primary" data-act="rt-apply"'+(pending?'':' disabled')+'>Apply'+(pending?' '+pending:'')+'</button></div>');
  }

  function rtTaskRules(){
    if (!sync()) return '';
    var r = state.routing, on = r.features.tasks;
    var rows = r.taskRules.map(function(x){
      return '<div class="rule'+(x.on?'':' off')+'">'+
        '<div><div class="rule-name">'+esc(x.task)+(x.local?' <span class="chip" style="height:19px;font-size:10.5px">'+icon('shield',10)+'Local only</span>':'')+'</div>'+
          '<div class="rule-desc">'+esc(x.match||'Any matching request')+'</div></div>'+
        '<div class="rule-cond"><span class="chip">'+icon('filter',12)+esc(x.local?'Stays on this machine':'Task match')+'</span></div>'+
        '<div class="rule-target"><span class="chip mono">'+esc(x.target)+'</span></div>'+
        '<button class="sw'+(x.on?' on':'')+'" data-act="rt-rule-toggle" data-id="'+x.id+'" aria-label="Toggle task rule" aria-pressed="'+!!x.on+'"></button>'+
        '<div class="menu-wrap"><button class="icon-btn" data-act="menu-toggle" aria-label="Task rule menu">'+icon('more',16)+'</button>'+
          '<div class="menu"><button data-act="rt-rule-edit" data-id="'+x.id+'">'+icon('edit',14)+'Edit rule</button>'+
          '<button class="danger" data-act="rt-rule-delete" data-id="'+x.id+'">'+icon('trash',14)+'Delete</button></div></div></div>';
    }).join('');
    if (!r.taskRules.length) {
      rows = '<div class="empty" style="padding:34px 20px"><div class="empty-ico">'+icon('filter',18)+'</div>'+
        '<div class="empty-t">No task rules</div><div class="empty-d">Add a rule to send code, long documents or private work to a specific model.</div></div>';
    }
    return rtCard('Task rules','Each kind of work goes to the model you pick. Private work never leaves your machine.',
      '<span style="display:flex;align-items:center;gap:10px">'+rtOnPill(on)+
      '<button class="btn btn-sm" data-act="rt-rule-new">'+icon('plus',14)+'New task rule</button></span>', rows);
  }

  function rtAgents(){
    if (!sync()) return '';
    var r = state.routing, on = r.features.agents;
    var allOn = r.agents.every(function(a){ return a.on; });
    var rows = r.agents.map(function(a){
      var profs = [['local-first','Local-first'],['remote-first','Remote-first'],['custom','Custom']].map(function(p){
        return '<option value="'+p[0]+'"'+(a.profile===p[0]?' selected':'')+'>'+p[1]+'</option>';
      }).join('');
      var paid = [['none','Free only'],['limited','+ limited-time'],['ceiling','+ paid (within ceiling)']].map(function(p){
        return '<option value="'+p[0]+'"'+(a.paid===p[0]?' selected':'')+'>'+p[1]+'</option>';
      }).join('');
      return '<div class="arow">'+
        '<button class="cb'+(a.on?' on':'')+'" data-act="rt-agent-check" data-id="'+a.id+'" aria-label="Enable '+esc(a.name)+'" aria-pressed="'+!!a.on+'">'+(a.on?icon('check',11):'')+'</button>'+
        '<div style="min-width:0"><div class="rule-name">'+esc(a.name)+'</div><div class="rule-desc">'+esc(a.kind)+'</div></div>'+
        '<select class="select" data-act="rt-agent-profile" data-id="'+a.id+'" aria-label="Profile for '+esc(a.name)+'">'+profs+'</select>'+
        '<select class="select" data-act="rt-agent-paid" data-id="'+a.id+'" aria-label="Paid access for '+esc(a.name)+'">'+paid+'</select>'+
      '</div>';
    }).join('');
    return rtCard('Per-agent settings','Each client gets its own profile and its own access to paid routes.',
      '<span style="display:flex;align-items:center;gap:10px">'+rtOnPill(on)+
      '<button class="btn btn-sm" data-act="rt-agents-all">'+(allOn?'Clear all':'Select all')+'</button></span>', rows);
  }

  function rtPriority(){
    if (!sync()) return '';
    var r = state.routing, on = r.features.priority, lock = paidLocked();
    var tiers = r.tiers.map(function(t, ti){
      var locked = t.id === 'paid' && lock;
      var items = t.items.map(function(it){
        return '<div class="titem" draggable="true" data-drag="item" data-tier="'+t.id+'" data-id="'+it.id+'">'+
          '<span class="grip">'+icon('grip',14)+'</span><span class="titem-n">'+esc(it.label)+'</span>'+
          '<span class="chip" style="margin-left:auto">'+esc(it.kind)+'</span></div>';
      }).join('');
      return '<div class="tier'+(locked?' locked':'')+'" data-drag="tier" data-id="'+t.id+'" draggable="'+(locked?'false':'true')+'">'+
        '<div class="tier-head"><span class="grip">'+icon('grip',14)+'</span><span class="tier-name">'+esc(t.label)+'</span>'+
          '<span class="chip">'+t.items.length+' route'+(t.items.length===1?'':'s')+'</span>'+
          (locked?'<span class="pill pill-warn"><span class="d"></span>Locked</span>':'')+
          '<span style="margin-left:auto;display:flex;gap:2px">'+
            '<button class="icon-btn" data-act="rt-tier-up" data-id="'+t.id+'" aria-label="Move '+esc(t.label)+' up"'+(ti===0?' disabled':'')+'>'+icon('up',15)+'</button>'+
            '<button class="icon-btn" data-act="rt-tier-down" data-id="'+t.id+'" aria-label="Move '+esc(t.label)+' down"'+(ti===r.tiers.length-1?' disabled':'')+'>'+icon('down',15)+'</button>'+
          '</span></div>'+
        '<div class="tier-body">'+(items||'<div class="sres-hint" style="padding:2px 4px">No routes in this tier.</div>')+'</div>'+
        (locked?'<div class="tier-note">'+icon('lock',12)+' Set a paid ceiling above $0 to unlock these routes.</div>':'')+
        '</div>';
    }).join('');
    var profLabel = { 'local-first':'Local-first', 'remote-first':'Remote-first', 'custom':'Custom' }[r.profile] || 'Custom';
    return rtCard('Priority order','Drag to reorder. Requests try the top tier first, then work down.', rtOnPill(on),
      '<div class="card-body" style="padding:16px 20px 4px">'+
        '<div class="sres-hint">Local models are placed <b>'+esc(profLabel.toLowerCase())+'</b> in this order — change that above.</div>'+
      '</div>'+tiers+
      '<div class="rt-foot" style="justify-content:flex-start">'+icon('info',13)+'<span>Live order — reordering is saved in the Hub and used by routing.</span></div>');
  }

  function rtFailover(){
    if (!sync()) return '';
    var r = state.routing, f = r.failover, on = r.features.failover;
    var trig = [['on429','429 rate limit'],['on5xx','5xx error'],['onTimeout','Timeout']].map(function(x){
      return '<button class="chip'+(f[x[0]]?' trig-on':'')+'" data-act="rt-trigger" data-key="'+x[0]+'" aria-pressed="'+!!f[x[0]]+'">'+
        (f[x[0]]?icon('check',11):'')+esc(x[1])+'</button>';
    }).join('');
    var chain = r.tiers.filter(function(t){ return !(t.id === 'paid' && paidLocked()); }).map(function(t){ return t.label; }).join(' → ');
    return rtCard('Failover policy','How far a request travels before it is queued or stopped.', rtOnPill(on),
      '<div class="card-body" style="padding-top:4px">'+
        '<div class="sw-row"><div><div class="sw-t">Attempt cap</div><div class="sw-d">Providers tried before the request leaves the chain.</div></div>'+
          rtSelect('rt-attempts', f.attempts, [1,2,3,4,5], function(n){ return n+(n===1?' try':' tries'); })+'</div>'+
        '<div class="sw-row"><div><div class="sw-t">Total time budget</div><div class="sw-d">No request waits longer than this across every attempt.</div></div>'+
          rtSelect('rt-budget', f.budget, [5,10,20,30,60], function(n){ return n+'s'; })+'</div>'+
        '<div class="sw-row"><div><div class="sw-t">Retries per provider</div><div class="sw-d">Extra tries on the same provider before switching.</div></div>'+
          rtSelect('rt-retries', f.retries, [0,1,2,3], function(n){ return n+(n===1?' retry':' retries'); })+'</div>'+
        '<div class="sw-row"><div><div class="sw-t">Switch on</div><div class="sw-d">Only these outcomes move the request to the next route.</div></div>'+
          '<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;max-width:270px">'+trig+'</div></div>'+
        '<div class="sw-row"><div><div class="sw-t">When every route is used up</div><div class="sw-d">Exhausted requests never wait forever.</div></div>'+
          '<div class="seg"><button data-act="rt-exhausted" data-v="queue"'+(r.exhausted==='queue'?' class="on"':'')+'>Queue</button>'+
          '<button data-act="rt-exhausted" data-v="stop"'+(r.exhausted==='stop'?' class="on"':'')+'>Stop</button></div></div>'+
        '<div class="kv" style="margin-top:4px"><span class="kv-k">Order used</span><span class="kv-v">'+esc(chain)+'</span></div>'+
        '<div class="kv"><span class="kv-k">Ends with</span><span class="kv-v">'+
          (r.exhausted==='queue'?'“Queued — waiting for capacity”':'“No eligible route” and the reason')+'</span></div>'+
      '</div>');
  }

  function rqRank(tier){ return tier === 'Free' ? 0 : (tier === 'Limited-time paid' ? 1 : 2); }
  function rqRows(){
    var q = state.routing.queue;
    if (!q.length) {
      return '<tr><td colspan="7"><div class="empty" style="padding:32px 16px"><div class="empty-ico">'+icon('list',18)+'</div>'+
        '<div class="empty-t">Queue is empty</div><div class="empty-d">Send a real request from a connected client or the Playground.</div></div></td></tr>';
    }
    return q.map(function(x){
      var tone = x.state==='running' ? 'pill-ok' : (x.state==='blocked' ? 'pill-err' : (x.state==='done' ? 'pill-mute' : 'pill-warn'));
      return '<tr><td class="mname">'+esc(x.task)+'</td><td>'+esc(x.agent)+'</td><td><span class="chip">'+esc(x.tier)+'</span></td>'+
        '<td><span class="pill '+tone+'"><span class="d"></span>'+esc(x.state)+'</span></td>'+
        '<td class="ta-r tnum">'+x.age+'s</td>'+
        '<td style="font-size:12.5px;color:var(--muted)">'+esc(x.reason)+'</td>'+
        '<td class="ta-r">'+(x.state==='done' ? '<span class="muted" style="font-size:11.5px">finished</span>' :
          '<span class="muted" style="font-size:11px">Auto order</span>')+'</td></tr>';
    }).join('');
  }
  function rqLogHtml(){
    return state.routing.log.map(function(l){
      return '<div class="logline"><span class="log-t">'+esc(l.t)+'</span><span>'+esc(l.text)+'</span></div>';
    }).join('');
  }
  function rtQueue(){
    if (!sync()) return '';
    return rtCard('Live queue','Ordering, waiting limits and the switch log.',
      '<span style="display:flex;align-items:center;gap:10px"><span class="pill pill-warn"><span class="d"></span>Live</span>'+
      '<button class="btn btn-sm" data-act="goto" data-page="clients">'+icon('zap',14)+'Send from a client</button></span>',
      '<div class="table-wrap"><table><thead><tr><th>Task</th><th>Agent</th><th>Priority</th><th>State</th>'+
        '<th class="ta-r">Age</th><th>Reason</th><th></th></tr></thead><tbody id="queueBody">'+rqRows()+'</tbody></table></div>'+
      '<div class="card-body" style="border-top:1px solid var(--line-soft)">'+
        '<div class="lbl" style="margin-bottom:4px">Switch log</div><div id="rqLog">'+rqLogHtml()+'</div>'+
        '<p class="muted" style="font-size:11.5px;margin-top:10px">Live queue — models are contacted only for real requests.</p></div>');
  }

  function refreshQueue(){
    var b = document.getElementById('queueBody');
    if (b) b.innerHTML = rqRows();
    var l = document.getElementById('rqLog');
    if (l) l.innerHTML = rqLogHtml();
  }
  function queueTick(){ refreshQueue(); } /* live queue order; no generated progress */
  function afterRenderRouting(page){
    if (!sync()) return;
    if (rqTimer) { clearInterval(rqTimer); rqTimer = null; }
    if (page !== 'routing') return;
    if (!state.routing || !state.routing.master || !state.routing.features.queue) return;
    rqTimer = setInterval(function(){
      if (currentPage() !== 'routing') return;
      queueTick();
    }, 3200);
  }

  /* ---------------- the page ---------------- */
  function pageRouting(){
    if (!sync()) return '';
    ensureRouting();
    var r = state.routing;
    var head = pageHead('Routing','Decide which model answers each request.',
        '<button class="btn" data-act="goto" data-page="models">'+icon('layers',16)+'Browse models</button>'+
        '<button class="btn btn-primary" data-act="new-rule">'+icon('plus',16)+'New rule</button>');

    var rulesBlock;
    if (!state.rules.length) {
      rulesBlock = '<div class="card" style="margin-bottom:18px"><div class="empty"><div class="empty-ico">'+icon('branch',20)+'</div>'+
        '<div class="empty-t">No routing rules yet</div>'+
        '<div class="empty-d">Without rules every request goes to the default model. Add a rule to send long prompts, cheap jobs or failover traffic somewhere else.</div>'+
        '<button class="btn btn-sm btn-primary" data-act="new-rule" style="margin-top:6px">'+icon('plus',14)+'Create the first rule</button></div></div>';
    } else {
      var rows = state.rules.map(function(x){
        return '<div class="rule'+(x.on?'':' off')+'">'+
          '<div><div class="rule-name">'+esc(x.name)+'</div><div class="rule-desc">'+esc(x.desc)+'</div></div>'+
          '<div class="rule-cond"><span class="chip">'+icon('filter',12)+esc(x.cond)+'</span></div>'+
          '<div class="rule-target"><span class="chip mono">'+esc(x.target)+'</span></div>'+
          '<button class="sw'+(x.on?' on':'')+'" data-act="toggle-rule" data-id="'+x.id+'" aria-label="Toggle rule" aria-pressed="'+x.on+'"></button>'+
          '<div class="menu-wrap"><button class="icon-btn" data-act="menu-toggle" aria-label="Rule menu">'+icon('more',16)+'</button>'+
            '<div class="menu">'+
              '<button data-act="edit-rule" data-id="'+x.id+'">'+icon('edit',14)+'Edit rule</button>'+
              '<button data-act="dupe-rule" data-id="'+x.id+'">'+icon('copy',14)+'Duplicate</button>'+
              '<button class="danger" data-act="delete-rule" data-id="'+x.id+'">'+icon('trash',14)+'Delete</button>'+
            '</div></div></div>';
      }).join('');
      rulesBlock = '<div class="card" style="margin-bottom:18px"><div class="card-head"><div><div class="card-title">Rules</div>'+
        '<div class="card-sub">Evaluated top to bottom · first match wins</div></div>'+
        '<span class="chip">'+state.rules.filter(function(x){ return x.on; }).length+' active</span></div><div>'+rows+'</div></div>';
    }

    return head + rulesBlock +
      '<div class="grid-2">'+
        '<div class="card"><div class="card-head"><div><div class="card-title">On rate limit</div><div class="card-sub">What happens when a provider returns 429</div></div></div>'+
          '<div class="card-body" style="padding-top:6px">'+
            '<div class="sw-row"><div><div class="sw-t">Fail over to the next provider</div><div class="sw-d">Requests retry down the chain instead of failing.</div></div>'+
              '<button class="sw'+(state.settings.autoRetry?' on':'')+'" data-act="toggle-setting" data-key="autoRetry" aria-label="Toggle failover"></button></div>'+
            '<div class="sw-row"><div><div class="sw-t">Retry budget</div><div class="sw-d">Extra attempts before the request is rejected.</div></div>'+
              '<select class="select" data-act="set" data-key="retries" style="width:118px">'+
                [0,1,2,3,4].map(function(n){ return '<option value="'+n+'"'+(Number(state.settings.retries)===n?' selected':'')+'>'+n+' retries</option>'; }).join('')+
              '</select></div></div></div>'+
        '<div class="card"><div class="card-head"><div><div class="card-title">Fallback chain</div><div class="card-sub">Ordered targets for this workspace</div></div></div>'+
          '<div class="card-body" style="padding-top:14px">'+
            ['llama-3.3-70b-versatile','gpt-5-mini','gemini-2.5-flash'].map(function(m,i){
              return '<div class="kv"><span class="kv-k" style="display:flex;align-items:center;gap:8px">'+
                '<span class="chip" style="width:22px;justify-content:center;padding:0">'+(i+1)+'</span><span class="mname">'+m+'</span></span>'+
                '<span class="pill pill-mute">'+(i===0?'primary':'fallback '+(i+1))+'</span></div>';
            }).join('')+
            '<p class="muted" style="font-size:11.5px;margin-top:12px">Live fallbacks — chains you saved are used when a model fails.</p>'+
          '</div></div></div>'+
      '<div class="section-label">Advanced routing <span class="chip" style="text-transform:none;letter-spacing:0">Live</span></div>'+
      '<div class="rt-banner">'+icon('info',15)+'<span><b>Live controls.</b> These settings are saved in the Hub and used for real routing.</span></div>'+
      rtMasterCard()+
      rtTaskRules()+
      rtAgents()+
      rtPriority()+
      rtFailover()+
      rtQueue();
  }

  /* ---------------- task rule modal ---------------- */
  function renderRtRule(){
    if (!sync()) return;
    var d = ui.rTaskDraft;
    var locals = ['local:qwen2.5-14b','local:llama-3.2-8b','local:mistral-7b'];
    var remote = state.models.map(function(m){ return m.name; });
    var opts = function(list){
      return list.map(function(n){ return '<option value="'+esc(n)+'"'+(d.target===n?' selected':'')+'>'+esc(n)+'</option>'; }).join('');
    };
    var group = '<optgroup label="Local">'+opts(locals)+'</optgroup>'+
      (d.local ? '' : '<optgroup label="Remote">'+opts(remote)+'</optgroup>');
    openModal('<div class="modal">'+
      '<div class="modal-head"><div><div class="modal-title">'+(d.id?'Edit task rule':'New task rule')+'</div>'+
        '<div class="modal-sub">The task decides which model answers. Private work can stay on this machine.</div></div>'+
        '<button class="modal-x" data-act="close-modal" aria-label="Close">'+icon('x',17)+'</button></div>'+
      '<div class="modal-body">'+
        '<div class="field"><label>Task</label><input class="input" data-act="rt-rule-field" data-key="task" value="'+esc(d.task)+'" placeholder="Code"></div>'+
        '<div class="field" style="margin-top:14px"><label>Match</label><input class="input" data-act="rt-rule-field" data-key="match" value="'+esc(d.match)+'" placeholder="Any coding request"></div>'+
        '<div class="field" style="margin-top:14px"><label>Send to</label><select class="select" data-act="rt-rule-target">'+group+'</select></div>'+
        '<div class="sw-row" style="margin-top:8px"><div><div class="sw-t">Local only</div><div class="sw-d">Private work never leaves this machine. Remote and paid routes are skipped.</div></div>'+
          '<button class="sw'+(d.local?' on':'')+'" data-act="rt-rule-local" aria-label="Local only"></button></div>'+
        '<div class="sw-row"><div><div class="sw-t">Enabled</div><div class="sw-d">Turn off to keep the rule without using it.</div></div>'+
          '<button class="sw'+(d.on?' on':'')+'" data-act="rt-rule-draft-toggle" aria-label="Enabled"></button></div>'+
      '</div>'+
      '<div class="modal-foot"><button class="btn" data-act="close-modal">Cancel</button><span class="spacer"></span>'+
        '<button class="btn btn-primary" data-act="rt-rule-save" data-id="'+esc(d.id||'')+'">'+(d.id?'Save rule':'Create rule')+'</button></div></div>');
  }

  /* ---------------- actions ---------------- */
  function handleRoutingAct(act, t){
    if (act.indexOf('rt-') !== 0 && act.indexOf('rq-') !== 0) return false;
    if (!sync()) return false;
    ensureRouting();
    var r = state.routing, id = t.dataset.id;
    switch (act) {
      case 'rt-master':
        r.master = !r.master; saveState(); paint();
        toast(r.master ? 'Advanced routing on' : 'Advanced routing off',
          r.master ? 'Your applied settings are now in effect' : 'Settings are kept, nothing is in effect', 'info');
        break;
      case 'rt-feature': {
        var f = rtStaged();
        f[t.dataset.key] = !f[t.dataset.key];
        paint();
        break;
      }
      case 'rt-apply':
        r.features = clone(rtStaged()); saveState(); paint();
        toast('Applied', 'Your selected features are now in effect');
        break;
      case 'rt-discard':
        ui.rFeatures = null; paint(); toast('Discarded', 'Back to the applied features', 'info');
        break;
      case 'rt-reset':
        state.routing = defaultRouting(); ui.rFeatures = null; saveState(); paint();
        toast('Routing reset', 'Back to the saved defaults', 'info');
        break;
      case 'rt-profile':
        r.profile = t.dataset.v; saveState(); paint();
        break;
      case 'rt-trigger':
        r.failover[t.dataset.key] = !r.failover[t.dataset.key]; saveState(); paint();
        break;
      case 'rt-exhausted':
        r.exhausted = t.dataset.v; saveState(); paint();
        break;
      case 'rt-tier-up':
      case 'rt-tier-down': {
        var from = -1, to, i;
        for (i = 0; i < r.tiers.length; i++) if (r.tiers[i].id === id) from = i;
        to = act === 'rt-tier-up' ? from - 1 : from + 1;
        if (from < 0 || to < 0 || to > r.tiers.length - 1) break;
        var moved = r.tiers.splice(from, 1)[0];
        r.tiers.splice(to, 0, moved);
        saveState(); paint();
        break;
      }
      case 'rt-agent-check': {
        var a = agentById(id);
        if (!a) break;
        a.on = !a.on; saveState(); paint();
        break;
      }
      case 'rt-agents-all': {
        var allOn = r.agents.every(function(x){ return x.on; });
        r.agents.forEach(function(x){ x.on = !allOn; });
        saveState(); paint();
        break;
      }
      case 'rt-rule-toggle': {
        var tr = r.taskRules.filter(function(x){ return x.id === id; })[0];
        if (!tr) break;
        tr.on = !tr.on; saveState(); paint();
        break;
      }
      case 'rt-rule-new':
        ui.rTaskDraft = { id:null, task:'', match:'', target:'local:qwen2.5-14b', local:false, on:true };
        renderRtRule();
        break;
      case 'rt-rule-edit': {
        var er = r.taskRules.filter(function(x){ return x.id === id; })[0];
        if (!er) break;
        ui.rTaskDraft = clone(er); renderRtRule();
        break;
      }
      case 'rt-rule-delete':
        r.taskRules = r.taskRules.filter(function(x){ return x.id !== id; });
        saveState(); paint(); toast('Task rule deleted');
        break;
      case 'rt-rule-draft-toggle':
        if (ui.rTaskDraft) { ui.rTaskDraft.on = !ui.rTaskDraft.on; renderRtRule(); }
        break;
      case 'rt-rule-local':
        if (ui.rTaskDraft) {
          ui.rTaskDraft.local = !ui.rTaskDraft.local;
          if (ui.rTaskDraft.local && ui.rTaskDraft.target.indexOf('local:') !== 0) ui.rTaskDraft.target = 'local:qwen2.5-14b';
          renderRtRule();
        }
        break;
      case 'rt-rule-save': {
        var d = ui.rTaskDraft;
        if (!d) break;
        var task = (d.task || '').trim();
        if (!task) { toast('Give the task a name', 'A short label like “Code”', 'err'); break; }
        var tgt = d.target;
        if (d.local && tgt.indexOf('local:') !== 0) tgt = 'auto:private';
        if (d.id) {
          var ex = r.taskRules.filter(function(x){ return x.id === d.id; })[0];
          if (ex) { ex.task = task; ex.match = (d.match||'').trim(); ex.target = tgt; ex.local = !!d.local; ex.on = !!d.on; }
        } else {
          r.taskRules.push({ id:'t' + Date.now() + '-' + (r.taskRules.length + 1), task:task, match:(d.match||'').trim(), target:tgt, local:!!d.local, on:!!d.on });
        }
        saveState(); closeModal(); paint();
        toast('Task rule saved', task + ' → ' + tgt);
        break;
      }
      case 'rq-add': toast('Queue','Send a real request from a connected client','info'); break;
      case 'rq-cancel': {
        var gone = r.queue.filter(function(x){ return x.id === id; })[0];
        r.queue = r.queue.filter(function(x){ return x.id !== id; });
        rtLog((gone ? gone.task : 'Request') + ' cancelled by you');
        saveState(); paint();
        toast('Request cancelled', 'Removed from the queue', 'info');
        break;
      }
      default:
        return false;
    }
    return true;
  }

  function handleRoutingInput(act, t){
    if (act !== 'rt-rule-field') return false;
    if (!sync()) return false;
    if (ui.rTaskDraft) ui.rTaskDraft[t.dataset.key] = t.value;
    return true;
  }

  function handleRoutingChange(act, t){
    if (act.indexOf('rt-') !== 0) return false;
    if (!sync()) return false;
    ensureRouting();
    var r = state.routing;
    if (act === 'rt-ceiling') {
      r.ceiling = Number(t.value);
      r.queue.forEach(function(x){
        if (x.tier !== 'Paid' || x.state !== 'blocked') return;
        if (paidLocked()) { x.state = 'blocked'; x.reason = 'Paid tier locked — ceiling is $0'; }
        else { x.state = 'queued'; x.reason = 'Waiting for free capacity'; }
      });
      saveState(); paint();
      toast(r.ceiling ? 'Paid ceiling set to $' + r.ceiling : 'Paid spend disabled',
        r.ceiling ? 'Paid routes are unlocked within the ceiling' : 'Paid routes are locked again',
        r.ceiling ? 'ok' : 'info');
      return true;
    }
    if (act === 'rt-agent-profile') {
      var a = agentById(t.dataset.id); if (a) a.profile = t.value;
      saveState(); paint(); return true;
    }
    if (act === 'rt-agent-paid') {
      var b = agentById(t.dataset.id); if (b) b.paid = t.value;
      saveState(); paint(); return true;
    }
    if (act === 'rt-rule-target') {
      if (ui.rTaskDraft) ui.rTaskDraft.target = t.value;
      return true;
    }
    if (act === 'rt-attempts') { r.failover.attempts = Number(t.value); saveState(); paint(); return true; }
    if (act === 'rt-budget') { r.failover.budget = Number(t.value); saveState(); paint(); return true; }
    if (act === 'rt-retries') { r.failover.retries = Number(t.value); saveState(); paint(); return true; }
    return false;
  }

  /* ---------------- drag and drop ---------------- */
  function clearDragMarks(){
    var over = document.querySelectorAll('.drag-over');
    for (var i = 0; i < over.length; i++) over[i].classList.remove('drag-over');
  }

  document.addEventListener('dragstart', function(e){
    if (!sync()) return;
    var el = e.target.closest && e.target.closest('[data-drag]');
    if (!el) return;
    if (el.getAttribute('draggable') === 'false') { e.preventDefault(); return; }
    ui.rDrag = { kind:el.dataset.drag, id:el.dataset.id, tier:el.dataset.tier || null };
    el.classList.add('dragging');
    try { e.dataTransfer.setData('text/plain', el.dataset.id); e.dataTransfer.effectAllowed = 'move'; } catch(err) {}
  });
  document.addEventListener('dragend', function(e){
    if (!sync()) return;
    var el = e.target.closest && e.target.closest('[data-drag]');
    if (el) el.classList.remove('dragging');
    clearDragMarks();
    ui.rDrag = null;
  });
  document.addEventListener('dragover', function(e){
    if (!sync() || !ui.rDrag) return;
    var el = e.target.closest && e.target.closest('[data-drag]');
    if (!el) return;
    var same = el.dataset.drag === ui.rDrag.kind;
    var itemOntoTier = ui.rDrag.kind === 'item' && el.dataset.drag === 'tier';
    if (!same && !itemOntoTier) return;
    e.preventDefault();
    el.classList.add('drag-over');
  });
  document.addEventListener('drop', function(e){
    if (!sync() || !ui.rDrag) return;
    var el = e.target.closest && e.target.closest('[data-drag]');
    if (!el) return;
    e.preventDefault();
    var drag = ui.rDrag, r = state.routing, i;
    clearDragMarks();
    if (drag.kind === 'tier') {
      var from = -1, to = -1;
      for (i = 0; i < r.tiers.length; i++) {
        if (r.tiers[i].id === drag.id) from = i;
        if (r.tiers[i].id === el.dataset.id) to = i;
      }
      if (from > -1 && to > -1 && from !== to) {
        var movedTier = r.tiers.splice(from, 1)[0];
        r.tiers.splice(to, 0, movedTier);
        saveState(); paint();
      }
      return;
    }
    var srcTier = null, srcIdx = -1, item = null;
    r.tiers.forEach(function(ti){
      ti.items.forEach(function(it, k){ if (it.id === drag.id) { srcTier = ti; srcIdx = k; item = it; } });
    });
    if (!item) return;
    var dstId = el.dataset.drag === 'tier' ? el.dataset.id : el.dataset.tier;
    var dstTier = r.tiers.filter(function(x){ return x.id === dstId; })[0];
    if (!dstTier) return;
    if (dstTier.id === 'paid' && paidLocked()) {
      toast('Paid tier is locked', 'Set a paid ceiling above $0 first', 'err');
      return;
    }
    var dstIdx = dstTier.items.length;
    if (el.dataset.drag === 'item') {
      for (i = 0; i < dstTier.items.length; i++) if (dstTier.items[i].id === el.dataset.id) dstIdx = i;
    }
    srcTier.items.splice(srcIdx, 1);
    dstTier.items.splice(dstIdx, 0, item);
    saveState(); paint();
  });

  window.__relayRouting = {
    init:function(c){ CTX = c; },
    page:pageRouting,
    act:handleRoutingAct,
    input:handleRoutingInput,
    change:handleRoutingChange,
    afterRender:afterRenderRouting
  };
})();