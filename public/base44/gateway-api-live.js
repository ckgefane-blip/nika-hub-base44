/* LIVE gateway seam — same contract as gateway-api.js (original preserved
   beside this file), bodies call the real Hub backend. No key is stored
   client-side; secrets go once to the loopback admin API (vault).
   False-success guard: any backend body with ok:false / verified:false /
   added:false / staged:false throws instead of resolving. */
window.NikaGateway = (function(){
  'use strict';
  var TOKEN = '';
  var LANGS = ['en','ru','yo','ar','fr','es','pt','de','hi','zh'];
  function fail(code,msg){ var e=new Error(msg||code); e.code=code; return e; }
  function checked(j){
    if(j && (j.ok===false || j.verified===false || j.added===false || j.staged===false)){
      var msg=j.hint||j.error||(j.test&&j.test.detail)||j.message||'The Hub refused that operation';
      if(typeof msg!=='string') msg=(msg&&msg.message)||'The Hub refused that operation';
      throw fail(j.code||(j.error&&j.error.code)||'REFUSED',msg);
    }
    return j;
  }
  function api(method,path,body){
    return fetch(path,{method:method,headers:{'Content-Type':'application/json','x-nika-console-token':TOKEN},
      body:body===undefined?undefined:JSON.stringify(body)}).then(function(r){
      return r.json().catch(function(){return {};}).then(function(j){
        if(!r.ok){ var e=fail((j.error&&j.error.code)||('HTTP_'+r.status),
          (j.error&&j.error.message)||j.hint||('Request failed ('+r.status+')'));
          e.status=r.status; throw e; }
        return checked(j); }); });
  }
  function reloadSoon(){ setTimeout(function(){ location.reload(); },700); }
  var pendingKeys = {}; /* providerId -> secret, memory only until connect */
  var presetsCache = null;
  function loadPresets(){
    if(presetsCache) return Promise.resolve(presetsCache);
    return api('GET','/api/connect/presets').then(function(r){
      presetsCache=r.presets||[]; return presetsCache; });
  }
  function resetScope(scope,extra){
    var body=Object.assign({scope:scope},extra||{});
    return api('POST','/api/reset-scope',body).then(function(r){
      reloadSoon(); return r;
    }).catch(function(e){
      if(e.status!==404) throw e;
      /* Backend without scoped reset: only the full scope may fall back
         to reset-to-default. Config/connections must never silently
         become a full wipe. */
      if(scope!=='full')
        throw fail('RESET_SCOPE_UNAVAILABLE',
          'Scoped reset ('+scope+') is not available in this backend yet. Nothing was changed — a full reset was NOT run instead.');
      return api('POST','/api/reset-to-default',{confirm:'RESET TO DEFAULT'})
        .then(function(r){ reloadSoon(); return r; });
    });
  }
  var CONTRACT = [
    {name:'checkProviderHealth',wired:'Settings > Provider health',
     inputs:'{ providers:[{ id, hasStatusEndpoint, reportedStatus }] }',
     result:'{ results:[{ providerId, state:"available|degraded|unavailable|unknown", source, checkedAt }] } — mapped from real per-model health',
     errors:'NETWORK, HTTP_*. No models / not checked = unknown, never healthy.'},
    {name:'validateConfiguration',wired:'Settings > Gateway operations',
     inputs:'{ summary }',result:'{ checks:[{ id, label, level, detail }] } from /api/overview',
     errors:'GATEWAY_UNREACHABLE'},
    {name:'restartGateway',wired:'Settings > Gateway operations',
     inputs:'{}',result:'{ restartedAt }',
     errors:'RESTART_REFUSED — no restart endpoint exists; restart the Hub app.'},
    {name:'previewReset',wired:'Settings > Reset and removal',
     inputs:'{ scope:"config|connections|full", summary }',
     result:'{ scope, counts }',errors:'UNKNOWN_SCOPE'},
    {name:'resetConfiguration',wired:'Settings > Reset and removal',
     inputs:'{}',result:'{ ok } via POST /api/reset-scope {scope:"config"}',
     errors:'RESET_SCOPE_UNAVAILABLE (never falls back to full), WRITE_FAILED'},
    {name:'removeAllConnections',wired:'Settings > Reset and removal',
     inputs:'{}',result:'{ removedProviders, removedModels, vaultEntriesDeleted } via scope:"connections"',
     errors:'RESET_SCOPE_UNAVAILABLE (never falls back to full), VAULT_ERROR'},
    {name:'fullReset',wired:'Settings > Reset and removal',
     inputs:'{ confirmation:"RESET" }',result:'{ ok } via scope:"full" (reset-to-default fallback)',
     errors:'CONFIRMATION_MISMATCH, WRITE_FAILED'},
    {name:'setLanguage',wired:'Settings > Language & density',
     inputs:'{ code } — one of en ru yo ar fr es pt de hi zh',
     result:'{ code, applied, fallbackUsed } persisted in backend settings',
     errors:'UNSUPPORTED_LANGUAGE'},
    {name:'classifyText',wired:'Security & audit > Content classifier',
     inputs:'{ text, declared? }',
     result:'{ declared, effective, matches, specifics, rules, local_only, external_allowed, note } from POST /api/security/classify-test — rule ids and counts only, matched values never returned',
     errors:'HTTP_*'},
    {name:'saveProviderCredential',wired:'Connect provider > key step',
     inputs:'{ providerId, secret } (memory only, sent once on connect)',
     result:'{ credentialRef, last4 }',errors:'INVALID_KEY'},
    {name:'connectProvider',wired:'Connect provider > Add, Discovery > Connect',
     inputs:'{ providerId, secret?, baseUrl?, capacityClass? }',
     result:'{ provider, models } from POST /api/connect/:id; ok:false throws',
     errors:'INVALID_KEY, PROVIDER_NOT_CONNECTED, HTTP_*'},
    {name:'addModel',wired:'Models > Add model (review step)',
     inputs:'{ name, providerId, secret, context, priceIn, priceOut, latency, privacy, baseUrl, capacityClass }',
     result:'{ model } via POST /api/models/manual; unknown context/price/latency stay null',
     errors:'INVALID_NAME, MISSING_KEY, REFUSED (test failed — nothing added)'},
    {name:'discoverModels',wired:'Models > Discovery',
     inputs:'{ providerId }',result:'{ models:[{ id, proposalId, context, priceIn, priceOut, latency:null }] }',
     errors:'HTTP_*'},
    {name:'addModels',wired:'Connect provider > Add selected',
     inputs:'{ modelIds:[proposalId] }',result:'{ added, failed, done, remaining } via /api/proposals/bulk',
     errors:'HTTP_*; per-item failures are reported, not hidden'},
    {name:'addClient',wired:'Client connections > Add client',
     inputs:'{ name, kind, endpoint }',result:'{ client, tokenOnce } — Detected, never Connected',
     errors:'INVALID_NAME'},
    {name:'testClient',wired:'Client connections > Test',
     inputs:'{ clientId }',result:'{ reachable:traffic_verified, latencyMs:null, status, lastRequestAt }',
     errors:'NOT_FOUND. Reachable only after real Hub traffic.'},
    {name:'connectClient',wired:'Client connections > Connect',
     inputs:'{ clientId, manual }',result:'{ client:{ id, state } } — state is the backend status, not assumed connected',
     errors:'MANUAL_SETUP_REQUIRED, HTTP_*'},
    {name:'disconnectClient',wired:'Client connections > Disconnect',
     inputs:'{ clientId }',result:'{ client } original restored, token revoked',errors:'WRITE_FAILED'},
    {name:'createClientToken',wired:'Client connections > Create token',
     inputs:'{ clientId }',result:'{ token, masked } shown once',errors:'WRITE_FAILED'},
    {name:'revokeClientToken',wired:'Client connections > Revoke token',
     inputs:'{ clientId }',result:'{ ok, revoked }',errors:'WRITE_FAILED'},
    {name:'applyClientSelection',wired:'Client connections / Routing > Apply selected',
     inputs:'{ clientIds:[] } (only clients the user ticked)',
     result:'{ applied, failed }',errors:'NO_SELECTION, PARTIAL_FAILURE reported per client'},
    {name:'saveRoutingPolicy',wired:'Routing',
     inputs:'{ profile, features, failover, exhausted, paidCeilingUsd, tiers }',
     result:'{ version } persisted via /api/settings + /api/routing/strategy manual_order',
     errors:'INVALID_POLICY'},
    {name:'cancelQueuedRequest',wired:'Routing > Live queue',
     inputs:'{ requestId }',result:'{ state:"cancelled" }',
     errors:'ALREADY_TERMINAL — the queue is the live model order, not cancellable requests'}
  ];
  return {
    CONTRACT: CONTRACT,
    LANGUAGES: LANGS,
    _api: api, _checked: checked, _loadPresets: loadPresets,
    classifyText:function(input){
      /* The shared classifier runs inside the Hub process; this call never
         leaves the machine and the reply carries rule ids + counts only. */
      return api('POST','/api/security/classify-test',{text:String((input&&input.text)||''),
        declared:(input&&input.declared)||undefined});
    },
    checkProviderHealth:function(input){
      return api('POST','/api/models/health/check',{}).then(function(r){
        var byProvider={};
        (r.models||[]).forEach(function(m){
          (byProvider[m.provider]=byProvider[m.provider]||[]).push(m); });
        return { results:(input.providers||[]).map(function(p){
          var ms=byProvider[p.id]||[];
          if(!ms.length) return { providerId:p.id, state:'unknown',
            source:'No approved models checked for this provider',
            checkedAt:new Date().toISOString() };
          var st=function(s){return ms.filter(function(m){return m.status===s;}).length;};
          var state=st('red')===ms.length?'unavailable'
            :(st('red')||st('yellow'))?'degraded'
            :st('green')?'available':'unknown';
          var at=ms.map(function(m){return m.last_checked;}).filter(Boolean).sort().pop();
          return { providerId:p.id, state:state,
            source:'Hub per-model health: '+st('green')+' live, '+st('yellow')+
              ' unstable, '+st('red')+' dead, '+st('unknown')+' unknown',
            checkedAt:at||null };
        }) };
      });
    },
    validateConfiguration:function(){
      return api('GET','/api/overview').then(function(o){
        return { checks:[
          {id:'providers',label:'Providers connected',level:o.connected_providers?'pass':'fail',detail:(o.connected_providers||0)+' connected'},
          {id:'models',label:'Models available',level:o.models?'pass':'fail',detail:(o.models||0)+' approved'},
          {id:'keys',label:'Provider keys',level:o.provider_keys?'pass':'fail',detail:(o.provider_keys||0)+' key(s) in vault'},
          {id:'ceiling',label:'Paid ceiling',level:'pass',detail:'$'+(o.paid_ceiling_usd||0)+' — paid routes '+(o.paid_ceiling_usd>0?'allowed within ceiling':'locked')},
          {id:'live',label:'Live gateway reachable',level:'pass',detail:'Hub backend answered /api/overview'} ] }; });
    },
    restartGateway:function(){
      return api('POST','/api/restart',{}).then(function(){return{ok:true};});
    },
    previewReset:function(input){
      if(['config','connections','full'].indexOf(input.scope)<0)
        return Promise.reject(fail('UNKNOWN_SCOPE','Unknown reset scope'));
      /* Preview never POSTs: if the backend ignored a preview flag, a
         preview click could execute the reset. Counts come from the
         live summary the UI already holds. */
      return Promise.resolve({scope:input.scope,counts:input.summary||{}});
    },
    resetConfiguration:function(){ return resetScope('config').then(function(){return{ok:true};}); },
    removeAllConnections:function(){
      return resetScope('connections').then(function(r){
        var removed=r.removed||{};
        return {removedProviders:removed.providers!==undefined?removed.providers:null,
          removedModels:removed.models!==undefined?removed.models:null,
          vaultEntriesDeleted:removed.provider_keys!==undefined?removed.provider_keys:null}; }); },
    fullReset:function(input){
      if(!input||input.confirmation!=='RESET')
        return Promise.reject(fail('CONFIRMATION_MISMATCH','Confirmation word did not match'));
      return resetScope('full',{confirm:'RESET'}).then(function(){return{ok:true};}); },
    setLanguage:function(input){
      if(LANGS.indexOf(input.code)<0)
        return Promise.reject(fail('UNSUPPORTED_LANGUAGE','Unsupported language'));
      return api('POST','/api/settings',{language:input.code}).then(function(){
        return {code:input.code,applied:true,fallbackUsed:input.code!=='en'}; }); },
    saveProviderCredential:function(input){
      var secret=String((input&&input.secret)||'').trim();
      if(secret.length<8) return Promise.reject(fail('INVALID_KEY','That key looks too short. Paste the whole key.'));
      pendingKeys[input.providerId]=secret;
      return Promise.resolve({credentialRef:'pending://'+input.providerId,last4:secret.slice(-4)}); },
    connectProvider:function(input){
      var secret=input.secret||pendingKeys[input.providerId];
      return loadPresets().catch(function(){return[];}).then(function(presets){
        var preset=presets.filter(function(p){return p.id===input.providerId;})[0];
        if(preset&&preset.needs_key&&!secret)
          throw fail('INVALID_KEY','Paste the API key first');
        return api('POST','/api/connect/'+encodeURIComponent(input.providerId),
          {api_key:secret||undefined,base_url:input.baseUrl||undefined,
           account_id:input.accountId||undefined,
           capacity_class:input.capacityClass||undefined});
      }).then(function(r){
        delete pendingKeys[input.providerId];
        var models=(r.models||r.proposals||[]).map(function(m){
          return {name:m.display_name||m.upstream_id||m.model_id,id:m.model_id||m.id,
            proposalId:m.proposal_id||null,provider:input.providerId,
            context:m.context_limit!==undefined?m.context_limit:null,
            priceIn:m.price_in!==undefined?m.price_in:null,
            priceOut:m.price_out!==undefined?m.price_out:null,latency:null,
            capacityClass:m.capacity_class||null,state:m.state||null}; });
        return { provider:{id:input.providerId,status:'connected',latency:null,
            capacity:null,capacityLabel:'Unknown',checked:(r.cloudflare_check&&r.cloudflare_check.checked_at)||new Date().toISOString(),retries:0},
          models:models, raw:r }; });
    },
    discoverModels:function(input){
      return api('GET','/api/proposals').then(function(r){
        var list=(r.proposals||[]).filter(function(p){return p.provider===input.providerId;});
        return { models:list.map(function(p){
          return {id:p.model_id,proposalId:p.id,
            context:p.context_limit!==undefined?p.context_limit:null,
            priceIn:p.price_in!==undefined?p.price_in:null,
            priceOut:p.price_out!==undefined?p.price_out:null,latency:null}; }) }; }); },
    addModel:function(input){
      var secret=input.secret||pendingKeys[input.providerId]||undefined;
      var num=function(v){return v===''||v===null||v===undefined||isNaN(+v)?null:+v;};
      return loadPresets().catch(function(){return[];}).then(function(presets){
        var preset=presets.filter(function(p){return p.id===input.providerId;})[0];
        var capacity=input.capacityClass||input.capacity_class||null;
        if(!capacity){
          if(input.privacy==='confidential'&&/127\.0\.0\.1|localhost/.test(input.baseUrl||'')) capacity='local';
          else if(preset&&preset.capacity_class) capacity=preset.capacity_class;
          else if(num(input.priceIn)>0||num(input.priceOut)>0) capacity='paid';
          else if(input.priceIn!==''&&input.priceIn!==undefined&&num(input.priceIn)===0) capacity='free';
          else capacity='paid'; /* unknown price fails closed, never free */
        }
        var body={model_id:input.name,capacity_class:capacity,api_key:secret,
          base_url:input.baseUrl||undefined,account_id:input.accountId||undefined,
          context_limit:num(input.context),
          price_in:num(input.priceIn),price_out:num(input.priceOut)};
        if(preset) body.preset_id=input.providerId;
        else { body.provider_name=input.providerName||input.providerId; }
        return api('POST','/api/models/manual',body).then(function(r){
          var modelId=(r.model&&(r.model.id||r.model.model_id))||(input.providerId+'/'+input.name);
          var finish=function(privacySaved){
            return { model:{id:modelId,name:input.name,provider:input.providerId,
                apiKeySet:!!secret||!!input.providerConnected,
                apiKeyHint:secret?'…'+secret.slice(-4):'•••• vault',
                privacy:input.privacy||'internal',privacySaved:privacySaved,
                baseUrl:input.baseUrl||'',context:num(input.context),
                priceIn:num(input.priceIn),priceOut:num(input.priceOut),
                latency:num(input.latency),capacityClass:capacity}, raw:r }; };
          if(!input.privacy) return finish(false);
          return api('GET','/api/settings').then(function(s){
            var map={};
            try{map=JSON.parse((s.settings||{}).model_privacy||'{}');}catch(e){map={};}
            map[modelId]=input.privacy;
            return api('POST','/api/settings',{model_privacy:JSON.stringify(map)});
          }).then(function(){return finish(true);})
            .catch(function(){return finish(false);});
        });
      });
    },
    addModels:function(input){
      return api('POST','/api/proposals/bulk',{action:'add',ids:input.modelIds||[]})
        .then(function(r){
          var results=r.results||[];
          return {added:results.filter(function(x){return x.ok;}).map(function(x){return x.id;}),
            failed:results.filter(function(x){return !x.ok;}),
            alreadyPresent:[],done:r.done,remaining:r.remaining,raw:r}; }); },
    addClient:function(input){
      var kindMap={'Desktop app':'desktop','Code editor':'ide','Extension':'ide',
        'Self-hosted UI':'custom','CLI':'cli','Custom':'custom'};
      return api('POST','/api/clients',{name:input.name,
        kind:kindMap[input.kind]||input.kind||'custom'}).then(function(r){
        return { client:{id:r.id,name:input.name,kind:input.kind||'Desktop app',
            endpoint:r.endpoint||input.endpoint||'',state:'detected',manual:false,
            token:r.token?'nik_••••'+String(r.token).slice(-4):'',
            last:'Detected — not connected'},
          tokenOnce:r.token||null, raw:r }; }); },
    testClient:function(input){
      return api('GET','/api/clients/auto').then(function(r){
        var c=(r.clients||[]).filter(function(x){return x.id===input.clientId;})[0];
        if(!c) throw fail('NOT_FOUND','Client not found in the Hub');
        return {reachable:!!c.traffic_verified,trafficVerified:!!c.traffic_verified,
          latencyMs:null,status:c.status||null,
          requestCount:c.request_count||0,lastRequestAt:c.last_request_at||null}; }); },
    connectClient:function(input){
      if(input&&input.manual)
        return Promise.reject(fail('MANUAL_SETUP_REQUIRED','Manual setup — follow the setup steps. Hub never writes this config.'));
      return api('POST','/api/clients/'+encodeURIComponent(input.clientId)+'/reconnect',{})
        .then(function(r){
          return { client:{id:input.clientId,state:r.status||'detected',token:'',
            last:r.status==='connected'?'Connected — verified by Hub':'Apply requested by you — Connected after first verified request'},
            raw:r }; }); },
    disconnectClient:function(input){
      return api('POST','/api/clients/'+encodeURIComponent(input.clientId)+'/disconnect',{})
        .then(function(r){
          return { client:{id:input.clientId,state:'detected',token:'',
            last:'Disconnected — original restored'}, raw:r }; }); },
    createClientToken:function(input){
      return api('POST','/api/clients/'+encodeURIComponent(input.clientId)+'/tokens/rotate',{})
        .then(function(r){
          var t=r.token||'';
          if(!t) throw fail('NO_TOKEN','The Hub did not return a token');
          return {token:t,masked:'nik_••••'+t.slice(-4)}; }); },
    revokeClientToken:function(input){
      return api('POST','/api/clients/'+encodeURIComponent(input.clientId)+'/tokens/revoke',{})
        .then(function(r){return{ok:true,revoked:r.revoked};}); },
    applyClientSelection:function(input){
      var ids=(input&&input.clientIds)||[];
      if(!ids.length) return Promise.reject(fail('NO_SELECTION','Select at least one client first.'));
      /* User-ticked clients only — never auto-apply. */
      return Promise.all(ids.map(function(id){
        return api('POST','/api/clients/'+encodeURIComponent(id)+'/reconnect',{})
          .then(function(r){return{id:id,ok:true,status:r.status||'detected'};})
          .catch(function(e){return{id:id,ok:false,reason:e.message};});
      })).then(function(rs){
        return {applied:rs.filter(function(x){return x.ok;}).map(function(x){return x.id;}),
          failed:rs.filter(function(x){return !x.ok;})}; }); },
    saveRoutingPolicy:function(input){
      var settings={};
      if(input.paidCeilingUsd!==undefined) settings.paid_ceiling_usd=input.paidCeilingUsd;
      if(input.profile) settings.routing_profile=input.profile;
      if(input.features) settings.routing_features=JSON.stringify(input.features);
      if(input.exhausted) settings.routing_exhausted=input.exhausted;
      if(input.master!==undefined) settings.advanced_routing=input.master?'1':'0';
      if(input.failover){
        if(input.failover.attempts!==undefined) settings.max_attempts=input.failover.attempts;
        if(input.failover.budget!==undefined) settings.retry_budget_ms=input.failover.budget*1000;
        if(input.failover.retries!==undefined) settings.routing_retries=input.failover.retries;
        ['on429','on5xx','onTimeout'].forEach(function(k){
          if(input.failover[k]!==undefined) settings['failover_'+k]=input.failover[k]?'1':'0'; });
      }
      var chain=Promise.resolve();
      if(Object.keys(settings).length)
        chain=chain.then(function(){return api('POST','/api/settings',settings);});
      if(input.tiers&&input.tiers.length){
        var order=[];
        input.tiers.forEach(function(t){(t.items||[]).forEach(function(it){order.push(it.id);});});
        if(order.length) chain=chain.then(function(){
          return api('POST','/api/routing/strategy',{name:'manual',manual_order:order}); });
      }
      return chain.then(function(){return{version:Date.now()};}); },
    cancelQueuedRequest:function(){
      return Promise.reject(fail('ALREADY_TERMINAL',
        'The live queue is the model routing order, not cancellable requests. Use model Include/Exclude or tier order to change it.')); }
  };
})();

/* Live capture layer — Base44 UI files untouched. Intercepts the
   preserved UI's own data-act controls (capture phase), calls the real
   backend, then reloads so every number shown is live DB state.
   All surfaces are live; Unknown where unmeasured. */
(function(){
  'use strict';
  var G=window.NikaGateway, api=G._api;
  var bypass=false, proposalByName={};
  function live(){ return window.__nikaLive||{}; }
  function notice(msg,err){
    var d=document.createElement('div');
    d.textContent=msg;
    d.style.cssText='position:fixed;right:18px;bottom:18px;z-index:9999;max-width:460px;padding:12px 16px;border-radius:12px;font:13px system-ui;color:#fff;background:'+(err?'#b42318':'#067647')+';box-shadow:0 8px 30px rgba(0,0,0,.25)';
    document.body.appendChild(d); setTimeout(function(){d.remove();},7000);
  }
  function done(msg){ notice(msg); setTimeout(function(){location.reload();},700); }
  function liveClient(id){ return (live().clients||[]).filter(function(c){return c.id===id;})[0]||null; }
  /* rc.63: token shown ONCE in a modal with Copy; closing refreshes the
     card so masked token/status are accurate (was: notice only, card kept
     saying "No token yet", repeated clicks silently rotated/revoked).
     Plaintext lives only in this DOM input — never storage/logs. */
  function showTokenOnce(id,token){
    var c=liveClient(id), name=c?c.name:id;
    var ov=document.createElement('div');
    ov.style.cssText='position:fixed;inset:0;z-index:10000;background:rgba(10,18,28,.55);display:flex;align-items:center;justify-content:center';
    ov.innerHTML='<div style="background:var(--surface,#fff);color:var(--ink,#111);border-radius:14px;padding:22px;max-width:520px;width:92%;box-shadow:0 18px 50px rgba(0,0,0,.35)">'+
      '<div style="font-size:16px;font-weight:600;margin-bottom:6px">Hub token for '+name+'</div>'+
      '<div style="font-size:13px;opacity:.75;margin-bottom:14px">Copy it now — shown once, masked after this window closes. Paste it as the API key in '+name+'.</div>'+
      '<input readonly autocomplete="off" style="width:100%;box-sizing:border-box;font-family:monospace;font-size:12px;padding:10px;border:1px solid var(--line,#ccc);border-radius:9px;background:var(--surface-2,#f4f6f8);color:inherit">'+
      '<div style="display:flex;gap:10px;margin-top:16px;justify-content:flex-end">'+
      '<button data-tok-copy class="btn">Copy token</button>'+
      '<button data-tok-close class="btn btn-primary">Done</button></div></div>';
    var inp=ov.querySelector('input'); inp.value=token;
    document.body.appendChild(ov); inp.focus(); inp.select();
    ov.querySelector('[data-tok-copy]').onclick=function(){
      var ok=function(){notice('Token copied — paste it as the API key in '+name);};
      if(navigator.clipboard&&navigator.clipboard.writeText)
        navigator.clipboard.writeText(token).then(ok).catch(function(){inp.select();try{document.execCommand('copy');}catch(e){}ok();});
      else{inp.select();try{document.execCommand('copy');}catch(e){}ok();}};
    ov.querySelector('[data-tok-close]').onclick=function(){inp.value='';ov.remove();location.reload();};
  }
  function confirmRotate(id){
    var c=liveClient(id);
    if(!c||!c.token) return true;
    return window.confirm('Rotate the token for '+c.name+'?\n\nThe current token stops working immediately. You must paste the new token into '+c.name+' or it will be rejected.');
  }
  function fail(err){ notice((err&&err.message)||String(err),true); }
  function field(sel){ var el=document.querySelector(sel); return el?el.value:''; }
  function modelIdsByName(name){
    return (live().models||[]).filter(function(m){return m.name===name;})
      .map(function(m){return m.id;});
  }
  function proposalIdByName(name){
    if(proposalByName[name]) return proposalByName[name];
    var p=(live().proposals||[]).filter(function(x){
      return x.upstream===name||x.name===name||x.modelId===name; })[0];
    return p?p.id:null;
  }
  function providerIdFromModal(){
    var el=document.querySelector('.chosen .sres-n');
    var name=el?el.textContent.trim():'';
    var hit=(live().catalog||[]).filter(function(c){return c.name===name;})[0];
    if(hit) return Promise.resolve(hit.id);
    return G._loadPresets().then(function(list){
      var p=list.filter(function(x){return x.name===name;})[0];
      if(!p) throw new Error('Choose a provider first.');
      return p.id; });
  }
  function download(path,filename){
    return fetch(path,{headers:{'x-nika-console-token':''}})
      .then(function(r){
        if(!r.ok) throw new Error('Export failed ('+r.status+')');
        return r.blob(); })
      .then(function(blob){
        var a=document.createElement('a');
        a.href=URL.createObjectURL(blob); a.download=filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function(){URL.revokeObjectURL(a.href);},2000);
        notice('Export downloaded: '+filename); });
  }
  function overrideModels(ids,override){
    return Promise.all(ids.map(function(id){
      return api('POST','/api/models/override',{model_id:id,override:override}); }));
  }
  function saveSettings(settings,msg,reload){
    return api('POST','/api/settings',settings)
      .then(function(){ if(reload) done(msg); else notice(msg); }).catch(fail);
  }

  /* Live tail: poll real traffic; reload when a new request lands.
     Never appends generated requests. */
  var liveTimer=null, liveLatest=null;
  function latestTraffic(){
    return api('GET','/api/traffic').then(function(r){
      var first=(r.requests||[])[0];
      return first?(first.id+'|'+first.created_at):''; });
  }
  function startLive(){
    if(liveTimer) return;
    try{sessionStorage.setItem('nika-live-tail','1');}catch(e){}
    latestTraffic().then(function(v){liveLatest=v;}).catch(function(){});
    liveTimer=setInterval(function(){
      latestTraffic().then(function(v){
        if(liveLatest!==null&&v&&v!==liveLatest) location.reload();
        liveLatest=v;
      }).catch(function(){});
    },5000);
    notice('Live tail on — polling real Hub traffic every 5 seconds');
  }
  function stopLive(){
    if(liveTimer){clearInterval(liveTimer);liveTimer=null;}
    try{sessionStorage.removeItem('nika-live-tail');}catch(e){}
    notice('Live tail off');
  }
  document.addEventListener('DOMContentLoaded',function(){
    try{ if(sessionStorage.getItem('nika-live-tail')==='1') startLive(); }catch(e){}
  });

  document.addEventListener('click',function(e){
    if(bypass) return;
    var t=e.target.closest&&e.target.closest('[data-act]');
    if(!t) return;
    var act=t.dataset.act, id=t.dataset.id;
    function stop(){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();}

    /* ---- connect provider / discovery ---- */
    if(act==='connect-continue'){
      var keyEl=document.getElementById('apiKey');
      if(!keyEl) return; /* search/custom step: let UI handle */
      stop();
      var secret=keyEl.value.trim();
      providerIdFromModal().then(function(pid){
        var cfEl=document.getElementById('cfAccount');
        return G.saveProviderCredential({providerId:pid,secret:secret})
          .then(function(){return G.connectProvider({providerId:pid,
            accountId:cfEl?cfEl.value.trim():undefined});})
          .then(function(r){
            var models=r.models||[];
            window.NikaData.CATALOG_MODELS[pid]=models.map(function(m){
              var name=String(m.id||m.name||'').includes('/')
                ? String(m.id).slice(String(m.id).indexOf('/')+1) : (m.name||m.id);
              if(m.proposalId) proposalByName[name]=m.proposalId;
              return {name:name,context:m.context,priceIn:m.priceIn,
                priceOut:m.priceOut,latency:m.latency,proposalId:m.proposalId};
            });
            notice(models.length+' models found — select and Add');
            bypass=true; t.click(); bypass=false;
          });
      }).catch(fail);
      return;
    }
    if(act==='connect-add'){
      stop();
      var names=[].slice.call(document.querySelectorAll('.mrow')).filter(function(r){
        return r.querySelector('.cb.on');}).map(function(r){return r.dataset.id;});
      var ids=names.map(proposalIdByName).filter(Boolean);
      if(!ids.length){done('Selected models are already added');return;}
      G.addModels({modelIds:ids}).then(function(r){
        if(r.failed&&r.failed.length)
          notice(r.added.length+' added, '+r.failed.length+' failed: '+
            r.failed.map(function(f){return f.reason||f.id;}).join('; '),true);
        setTimeout(function(){location.reload();},900);
      }).catch(fail);
      return;
    }
    if(act==='disc-bulk'){stop();
      var mode=t.dataset.mode||'recommended';
      if(mode==='all'&&!window.confirm('Add every waiting model? This may include limited-time or paid models. Your $0 ceiling still prevents paid use unless you raise it.'))return;
      t.disabled=true;notice('Adding models ('+mode+')…');
      api('POST','/api/proposals/bulk',{action:'add',mode:mode,confirm_large:true})
        .then(function(r){done((r.done||0)+' added, '+(r.failed||0)+' failed, '+(r.remaining||0)+' still waiting');})
        .catch(function(e){t.disabled=false;fail(e);});return;}
    if(act==='disc-add'){stop();api('POST','/api/proposals/'+encodeURIComponent(id)+'/add',{})
      .then(function(){done('Model added');}).catch(fail);return;}
    if(act==='disc-dismiss'){stop();api('POST','/api/proposals/'+encodeURIComponent(id)+'/dismiss',{})
      .then(function(){done('Dismissed');}).catch(fail);return;}
    if(act==='disc-check'){stop();notice('Checking provider catalogues (watchers)…');
      api('POST','/api/watchers/run',{})
        .then(function(){done('Discovery check complete');}).catch(fail);return;}
    if(act==='get-key'){stop();
      var pid=t.dataset.provider;
      G._loadPresets().then(function(list){
        var p=list.filter(function(x){return x.id===pid;})[0];
        var url=(p&&p.get_key_url)||((live().keyPages||{})[pid]||{}).url;
        if(!url) throw new Error('No official key page is known for this provider yet.');
        window.open(url,'_blank','noopener');
        notice('Opened the official key page — paste the key here, in the Hub only');
      }).catch(fail);return;}
    if(act==='add-custom'){stop();
      var cName=field('#cName').trim(), cUrl=field('#cUrl').trim(), cKey=field('#cKey').trim();
      if(!cName){notice('Give the provider a name',true);return;}
      if(!cUrl){notice('Enter the custom endpoint base URL (e.g. https://api.example.com/v1)',true);return;}
      var modelId=window.prompt('Model ID this endpoint serves (leave blank to add the provider only):','');
      var chain;
      if(modelId&&modelId.trim()){
        var local=/127\.0\.0\.1|localhost/.test(cUrl);
        var cap=window.prompt('Capacity class: free, limited_time_paid, paid or local',
          local?'local':'free');
        chain=G.addModel({name:modelId.trim(),providerId:cName,providerName:cName,
          secret:cKey||undefined,baseUrl:cUrl,capacityClass:(cap||'').trim(),
          privacy:local?'confidential':'internal'})
          .then(function(){done('Custom provider and model added');});
      }else{
        chain=api('POST','/api/providers',{name:cName,base_url:cUrl,
            api_key:cKey||undefined,kind:'openai-compat'})
          .then(function(){done('Custom provider added — add a model to use it');});
      }
      chain.catch(fail);return;}
    if(act==='refresh-providers'||act==='recover'){stop();
      notice('Checking provider health…');
      api('POST','/api/models/health/check',{})
        .then(function(r){
          var s=r.summary||{};
          done('Health checked: '+(s.green||0)+' live, '+(s.yellow||0)+' unstable, '+
            (s.red||0)+' dead, '+(s.unknown||0)+' unknown');
        }).catch(fail);return;}
    if(act==='retry-provider'){stop();
      api('POST','/api/connect/'+encodeURIComponent(id)+'/test',{})
        .then(function(){done('Provider connection verified');}).catch(fail);return;}
    if(act==='manage'){window.__nikaManageProvider=id;return;}
    if(act==='test-connection'){stop();
      var mp=window.__nikaManageProvider;
      if(!mp){notice('Open Manage on a provider first',true);return;}
      api('POST','/api/connect/'+encodeURIComponent(mp)+'/test',{})
        .then(function(){done('Connection verified with the stored key');}).catch(fail);return;}
    if(act==='copy-key'){stop();
      notice('Provider keys are vault-encrypted and never shown or copied.',true);return;}
    if(act==='disconnect'){stop();
      var dp=window.__nikaManageProvider||id;
      if(!dp){notice('Open Manage on a provider first',true);return;}
      if(!window.confirm('Disconnect this provider? Its keys are removed from the vault; models stay listed but cannot run.'))return;
      api('POST','/api/providers/'+encodeURIComponent(dp)+'/disconnect',{})
        .then(function(){done('Provider disconnected — keys removed');})
        .catch(function(err){
          if(err.status!==404){fail(err);return;}
          /* Fallback: delete each vault key through the keys API. */
          api('GET','/api/providers/'+encodeURIComponent(dp)+'/keys')
            .then(function(r){
              var keys=r.keys||[];
              if(!keys.length) throw new Error('No keys stored for this provider');
              return Promise.all(keys.map(function(k){
                return api('DELETE','/api/providers/'+encodeURIComponent(dp)+
                  '/keys/'+encodeURIComponent(k.id)); }));
            })
            .then(function(){done('Provider disconnected — keys removed');})
            .catch(fail);
        });return;}

    /* ---- clients ---- */
    if(act==='client-connect'){stop();
      var lc=liveClient(id);
      if(lc&&lc.manual){ /* manual clients: open the actual setup steps */
        var sb=document.querySelector('[data-act="client-setup"][data-id="'+id+'"]');
        if(sb){sb.click();return;}
        notice('Open Setup steps for '+lc.name+' to configure it by hand',true);return;}
      G.connectClient({clientId:id})
        .then(function(r){done(r.client.state==='connected'
          ?'Connected — verified by the Hub'
          :'Applied by your choice — Connected after its first verified Hub request');})
        .catch(fail);return;}
    if(act==='client-disconnect'){stop();G.disconnectClient({clientId:id})
      .then(function(){done('Disconnected — original restored');}).catch(fail);return;}
    if(act==='client-token-create'){stop();
      if(!confirmRotate(id))return;
      G.createClientToken({clientId:id}).then(function(r){
        var el=document.getElementById('setupToken');
        if(el){el.value=r.token;el.focus();el.select();}
        notice('Token created — copy it now, it is shown once');
      }).catch(fail);return;}
    if(act==='client-token-copy'){stop();
      var tokEl=document.getElementById('setupToken');
      var tok=tokEl?tokEl.value:'';
      if(!tok){notice('Create a token first, then Copy token',true);return;}
      var copied=function(){notice('Token copied — paste it as the API key in the client');};
      if(navigator.clipboard&&navigator.clipboard.writeText)
        navigator.clipboard.writeText(tok).then(copied).catch(function(){
          tokEl.focus();tokEl.select();try{document.execCommand('copy');}catch(e){}copied();});
      else{tokEl.focus();tokEl.select();try{document.execCommand('copy');}catch(e){}copied();}
      return;}
    if(act==='client-token-rotate'){stop();
      if(!confirmRotate(id))return;
      G.createClientToken({clientId:id})
        .then(function(r){showTokenOnce(id,r.token);}).catch(fail);return;}
    if(act==='client-token'){stop();
      var hasToken=t.textContent.indexOf('Revoke')>-1;
      if(hasToken){
        if(!window.confirm('Revoke this token? The client will be rejected until a new token is created and pasted in.'))return;
        G.revokeClientToken({clientId:id})
          .then(function(){done('Token revoked');}).catch(fail);
      }else{
        G.createClientToken({clientId:id})
          .then(function(r){showTokenOnce(id,r.token);}).catch(fail);
      }
      return;}
    if(act==='client-create'){stop();
      var clName=field('#clName');
      var kindEl=document.querySelector('[data-act="client-field"][data-key="kind"]');
      var urlEl=document.getElementById('clUrl');
      G.addClient({name:clName,kind:kindEl?kindEl.value:undefined,
          endpoint:urlEl?urlEl.value:undefined})
        .then(function(r){
          if(r.tokenOnce) notice('Client added (Detected). Token, shown once: '+r.tokenOnce);
          setTimeout(function(){location.reload();},r.tokenOnce?4000:700);
        }).catch(fail);return;}
    if(act==='client-refresh-status'){stop();
      api('POST','/api/clients/'+encodeURIComponent(id)+'/status/refresh',{})
        .then(function(r){notice('Status refreshed — history preserved. Gateway '+(r.gateway?r.gateway.version:'')+' since '+(r.gateway?r.gateway.boot_at:'')+'. Send a new request from this app to verify.');
          setTimeout(function(){location.reload();},900);})
        .catch(fail);return;}
    if(act==='client-test'){stop();
      G.testClient({clientId:id}).then(function(r){
        notice(r.trafficVerified
          ?'Verified by real Hub traffic ('+r.requestCount+' request(s), last '+(r.lastRequestAt||'unknown')+')'
          :'No Hub traffic yet — send a real request from this client first',
          !r.trafficVerified);
      }).catch(fail);return;}

    /* ---- add model ---- */
    if(act==='review-model'){
      window.__nikaDraft={
        name:field('#mName'),
        providerId:field('[data-act="model-field"][data-key="provider"]'),
        secret:field('#mKey'),
        baseUrl:(function(){var el=document.getElementById('mUrl');
          return el&&!el.disabled?el.value:'';})(),
        privacy:field('[data-act="model-field"][data-key="privacy"]'),
        context:field('[data-act="model-field"][data-key="context"]'),
        latency:field('[data-act="model-field"][data-key="latency"]'),
        priceIn:field('[data-act="model-field"][data-key="priceIn"]'),
        priceOut:field('[data-act="model-field"][data-key="priceOut"]')};
      return;}
    if(act==='save-model'){stop();var d=window.__nikaDraft||{};
      G.addModel({name:d.name,providerId:d.providerId,secret:d.secret,
          baseUrl:d.baseUrl,privacy:d.privacy,context:d.context,
          latency:d.latency,priceIn:d.priceIn,priceOut:d.priceOut,
          providerConnected:true})
        .then(function(){done('Model added and tested');}).catch(fail);return;}

    /* ---- model lists (include / exclude overrides) ---- */
    if(act==='list-inc'||act==='list-exc'){
      var ids2=modelIdsByName(id);
      if(ids2.length) overrideModels(ids2,act==='list-inc'?'include':'exclude')
        .then(function(){notice((act==='list-inc'?'Included ':'Excluded ')+id);})
        .catch(fail);
      return; /* let the modal draft update too */
    }
    if(act==='lists-all'){
      var allNames=[].slice.call(document.querySelectorAll('#listRows .mrow-n'))
        .map(function(el){return el.textContent.trim();});
      var allIds=allNames.reduce(function(a,n){return a.concat(modelIdsByName(n));},[]);
      if(allIds.length) overrideModels(allIds,'include')
        .then(function(){notice(allIds.length+' model(s) included');}).catch(fail);
      return;
    }
    if(act==='lists-add'||act==='lists-apply'){stop();
      var rows=[].slice.call(document.querySelectorAll('#listRows .mrow'));
      var inc=[],exc=[];
      rows.forEach(function(row){
        var nameEl=row.querySelector('.mrow-n');
        if(!nameEl) return;
        var name=nameEl.textContent.trim();
        var on=row.querySelector('[data-act="list-inc"].btn-primary');
        (on?inc:exc).push.apply(on?inc:exc,modelIdsByName(name));
      });
      if(!inc.length){notice('Include at least one model first',true);return;}
      var work=overrideModels(inc,'include');
      if(act==='lists-apply'&&exc.length)
        work=work.then(function(){return overrideModels(exc,'exclude');});
      work.then(function(){done(inc.length+' model(s) '+
        (act==='lists-apply'?'applied to routing':'added to the list'));}).catch(fail);
      return;}
    if(act==='lists-reset'){stop();
      var resetIds=(live().models||[]).map(function(m){return m.id;});
      overrideModels(resetIds,'reset')
        .then(function(){done('Model list overrides reset');}).catch(fail);return;}

    /* ---- routing ---- */
    if(act==='rt-agent-check'){stop();
      var turningOn=!t.classList.contains('on');
      (turningOn?G.applyClientSelection({clientIds:[id]})
        :G.disconnectClient({clientId:id}))
        .then(function(){done(turningOn?'Agent applied (your choice)':'Agent disconnected — original restored');})
        .catch(fail);return;}
    if(act==='rt-agents-all'){stop();
      var boxes=[].slice.call(document.querySelectorAll('[data-act="rt-agent-check"]'));
      var allOn=boxes.length&&boxes.every(function(b){return b.classList.contains('on');});
      var agentIds=boxes.map(function(b){return b.dataset.id;});
      (allOn?Promise.all(agentIds.map(function(x){return G.disconnectClient({clientId:x});}))
        :G.applyClientSelection({clientIds:agentIds}))
        .then(function(){done(allOn?'All agents disconnected':'Selected agents applied (your choice)');})
        .catch(fail);return;}
    if(act==='rt-tier-up'||act==='rt-tier-down'){stop();
      var tierEls=[].slice.call(document.querySelectorAll('.tier[data-id]'));
      var order=tierEls.map(function(el){return el.dataset.id;});
      var from=order.indexOf(id), to=act==='rt-tier-up'?from-1:from+1;
      if(from<0||to<0||to>=order.length) return;
      var moved=order.splice(from,1)[0]; order.splice(to,0,moved);
      var classOf={free:['free','local'],limited:['limited_time_paid'],paid:['paid']};
      var manual=[];
      order.forEach(function(tier){
        (live().routing.queue||[]).forEach(function(entry){
          if(classOf[tier].indexOf(entry.capacityClass)>-1&&manual.indexOf(entry.id)<0)
            manual.push(entry.id); });
      });
      api('POST','/api/settings',{routing_tier_order:JSON.stringify(order)})
        .then(function(){
          if(!manual.length) return null;
          return api('POST','/api/routing/strategy',{name:'manual',manual_order:manual}); })
        .then(function(){done('Priority order saved — paid routes still obey the $'+
          (live().ceiling||0)+' ceiling');}).catch(fail);return;}
    if(act==='rt-master'){
      saveSettings({advanced_routing:t.classList.contains('on')?'0':'1'},
        'Advanced routing '+(t.classList.contains('on')?'off':'on')+' (saved)');
      return;}
    if(act==='rt-profile'){
      saveSettings({routing_profile:t.dataset.v},'Routing profile saved: '+t.dataset.v);
      return;}
    if(act==='rt-trigger'){
      var key='failover_'+t.dataset.key;
      var settings={}; settings[key]=t.classList.contains('trig-on')?'0':'1';
      saveSettings(settings,'Failover trigger saved');
      return;}
    if(act==='rt-exhausted'){
      saveSettings({routing_exhausted:t.dataset.v},
        'Exhausted behaviour saved: '+t.dataset.v);
      return;}
    if(act==='rt-apply'){stop();
      var featureKeys=['tasks','agents','priority','failover','queue'];
      var switches=[].slice.call(document.querySelectorAll('[data-act="rt-feature"]'));
      var features={};
      switches.forEach(function(sw,i){
        features[sw.dataset.key||featureKeys[i]]=sw.classList.contains('on'); });
      saveSettings({routing_features:JSON.stringify(features)},
        'Routing features applied',true);
      return;}
    if(act==='rt-reset'){stop();
      if(!window.confirm('Reset routing settings to defaults? Models, keys and clients stay.'))return;
      api('POST','/api/settings',{advanced_routing:'1',routing_profile:'custom',
          routing_exhausted:'stop',routing_features:JSON.stringify(
            {tasks:true,agents:true,priority:true,failover:true,queue:true}),
          routing_tier_order:JSON.stringify(['free','limited','paid'])})
        .then(function(){return api('POST','/api/routing/strategy',{name:'balanced'});})
        .then(function(){done('Routing reset to defaults');}).catch(fail);return;}
    if(act==='rt-rule-save'||act==='rt-rule-delete'||act==='rt-rule-toggle'){stop();
      var rules=((live().routing||{}).taskRules||[]).slice();
      if(act==='rt-rule-delete') rules=rules.filter(function(x){return x.id!==id;});
      else if(act==='rt-rule-toggle') rules=rules.map(function(x){return x.id===id?Object.assign({},x,{on:!x.on}):x;});
      else{
        var task=field('[data-act="rt-rule-field"][data-key="task"]').trim();
        if(!task){notice('Give the task a name',true);return;}
        var draft={task:task,match:field('[data-act="rt-rule-field"][data-key="match"]').trim(),
          target:field('[data-act="rt-rule-target"]')||'auto:free-first',
          local:!!document.querySelector('[data-act="rt-rule-local"].on'),
          on:!!document.querySelector('[data-act="rt-rule-draft-toggle"].on')};
        var editId=t.dataset.id;
        if(editId&&rules.some(function(x){return x.id===editId;}))
          rules=rules.map(function(x){return x.id===editId?Object.assign({},x,draft):x;});
        else rules.push(Object.assign({id:'t'+Date.now()},draft));
      }
      api('POST','/api/settings',{task_rules:JSON.stringify(rules)})
        .then(function(){done('Task rule saved');}).catch(fail);return;}

    /* ---- rules = fallback chains ---- */
    if(act==='edit-rule'||act==='dupe-rule'||act==='delete-rule'||act==='toggle-rule'){
      window.__nikaChainId=id;
      if(act==='toggle-rule'){stop();
        var chain=(live().chains||[]).filter(function(c){return c.id===id;})[0];
        var name=chain?chain.name:id;
        var disabled=[];
        try{disabled=JSON.parse((live().settings||{}).chainDisabled||'[]');}catch(e){}
        var turningOff=disabled.indexOf(name)<0;
        disabled=turningOff?disabled.concat([name]):disabled.filter(function(x){return x!==name;});
        api('POST','/api/settings',{chain_disabled:JSON.stringify(disabled)})
          .then(function(){done(turningOff?'Chain disabled — auto:'+name+' will refuse':'Chain enabled — auto:'+name+' callable');})
          .catch(fail);return;}
      if(act==='delete-rule'){stop();
        if(!window.confirm('Delete this fallback chain?'))return;
        api('DELETE','/api/chains/'+encodeURIComponent(id))
          .then(function(){done('Chain deleted');}).catch(fail);return;}
      if(act==='dupe-rule'){stop();
        var src=(live().chains||[]).filter(function(c){return c.id===id;})[0];
        if(!src){notice('Chain not found',true);return;}
        api('POST','/api/chains',{name:src.name+'-copy',model_ids:src.modelIds})
          .then(function(){done('Chain duplicated as auto:'+src.name+'-copy');}).catch(fail);
        return;}
      return; /* edit: let the modal open */
    }
    if(act==='save-rule'){stop();
      var ruleName=field('[data-act="rule-field"][data-key="name"]').trim();
      var cond=field('[data-act="rule-field"][data-key="cond"]');
      var target=field('[data-act="rule-field"][data-key="target"]');
      var slug=ruleName.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40);
      if(!slug){notice('Give the rule a name',true);return;}
      var targetIds=modelIdsByName(target);
      if(!targetIds.length){notice('Choose a model that is in your list',true);return;}
      var chainId=window.__nikaChainId;
      var existing=(live().chains||[]).filter(function(c){return c.id===chainId;})[0];
      var call=existing
        ? api('POST','/api/chains/'+encodeURIComponent(chainId),
            {name:slug,model_ids:targetIds})
        : api('POST','/api/chains',{name:slug,model_ids:targetIds});
      call.then(function(r){
        var cid=(r.chain&&r.chain.id)||r.id||chainId;
        return api('GET','/api/settings').then(function(s){
          var map={};
          try{map=JSON.parse((s.settings||{}).chain_conditions||'{}');}catch(e){map={};}
          if(cid) map[cid]=cond;
          return api('POST','/api/settings',{chain_conditions:JSON.stringify(map)});
        }).catch(function(){return null;});
      }).then(function(){window.__nikaChainId=null;
        done('Rule saved as chain auto:'+slug);}).catch(fail);return;}

    /* ---- quality / probe / traffic ---- */
    if(act==='eval-run'){stop();
      var suiteName=field('#evalSuite'), modelName=field('#evalModel');
      var suite=(live().suites||[]).filter(function(s){return s.name===suiteName;})[0];
      var mIds=modelIdsByName(modelName);
      if(!suite){notice('Suite not found in the backend',true);return;}
      if(!mIds.length){notice('Add a model first',true);return;}
      if(!window.confirm('Run "'+suiteName+'" against '+modelName+
        '? This makes real provider calls and may spend tokens within your ceiling.'))return;
      notice('Evaluation running against the real model…');
      api('POST','/api/quality/suites/'+encodeURIComponent(suite.id)+'/run',
          {model_ids:[mIds[0]],classification:'public'})
        .then(function(r){
          if(!r.runs||!r.runs.length)
            throw new Error(r.note||'No eligible model ran — nothing was measured');
          done('Evaluation finished: '+r.runs.map(function(x){
            return x.model+' scored '+x.score;}).join(', '));
        }).catch(fail);return;}
    if(act==='probe-run'){stop();
      var probe=field('#probeInput').trim();
      if(!probe){notice('Type a name first',true);return;}
      api('GET','/api/route-explain?model='+encodeURIComponent(probe)+
          '&classification=internal')
        .then(function(r){
          var top=(r.ranked||[])[0];
          notice(top
            ? probe+' → '+top.id+' ('+top.capacity_class+', score '+top.score+'). '+
              (r.excluded||[]).length+' model(s) excluded. Dry run — no tokens spent.'
            : probe+' has no eligible route. '+(r.excluded||[]).length+
              ' model(s) excluded (ceiling $'+r.paid_ceiling_usd+').',
            !top);
        }).catch(fail);return;}
    if(act==='toggle-live'||act==='tr-live'){stop();
      if(liveTimer) stopLive(); else startLive();
      return;}

    /* ---- activity / exports ---- */
    if(act==='clear-activity'){stop();
      if(!window.confirm('Clear the activity log? This deletes recorded requests from the Hub.'))return;
      api('POST','/api/activity/clear',{})
        .then(function(){done('Activity log cleared');})
        .catch(function(err){
          if(err.status===404)
            notice('Activity clear is not available in this backend yet — the log was NOT cleared locally as if it were.',true);
          else fail(err);
        });return;}
    if(act==='export'){stop();
      download('/api/analytics/export?days=30','nika-ai-hub-analytics.csv').catch(fail);
      return;}
    if(act==='ledger-export'){stop();
      download('/api/analytics/export?days=30&group=provider',
        'nika-ai-hub-capacity-ledger.csv').catch(fail);
      return;}
    if(act==='range'){stop();
      try{localStorage.setItem('nika-range',t.dataset.v);}catch(e){}
      location.reload();return;}

    /* ---- settings / profile / backup ---- */
    if(act==='set-theme'){
      saveSettings({theme:t.dataset.v},'Theme saved: '+t.dataset.v);
      return;}
    if(act==='ops-density'){
      saveSettings({density:t.dataset.v},'Density saved: '+t.dataset.v);
      return;}
    if(act==='toggle-setting'){
      var map={autoRetry:'auto_retry',stream:'stream_responses',
        logPrompts:'body_capture',requireKey:'require_local_key'};
      var skey=map[t.dataset.key];
      if(skey){var st={};st[skey]=t.classList.contains('on')?'0':'1';
        saveSettings(st,'Setting saved');}
      return;}
    if(act==='save-settings'){stop();
      var out={};
      var nameEl=document.getElementById('setName');
      if(nameEl) out.gateway_name=nameEl.value;
      var keyMap={defaultProvider:'default_provider',defaultModel:'default_model',
        timeout:'request_timeout_s',logLevel:'log_level',retention:'activity_retention'};
      Object.keys(keyMap).forEach(function(k){
        var el=document.querySelector('[data-act="set"][data-key="'+k+'"]');
        if(el) out[keyMap[k]]=el.value; });
      var toggleMap={autoRetry:'auto_retry',stream:'stream_responses',
        logPrompts:'body_capture',requireKey:'require_local_key'};
      Object.keys(toggleMap).forEach(function(k){
        var el=document.querySelector('[data-act="toggle-setting"][data-key="'+k+'"]');
        if(el) out[toggleMap[k]]=el.classList.contains('on')?'1':'0'; });
      var portEl=document.getElementById('setPort');
      var portChanged=portEl&&String(portEl.value)!==String(live().port||'');
      api('POST','/api/settings',out).then(function(){
        done('Settings saved'+(portChanged
          ?' — port was NOT changed (the gateway port is set at launch; current port '+(live().port||'')+')':''));
      }).catch(fail);return;}
    if(act==='profile-save'){stop();
      var pName=field('#prName').trim();
      if(!pName){notice('A display name is required',true);return;}
      var img=document.querySelector('.av-preview img');
      api('POST','/api/profile',{name:pName,avatar:img?img.src:null})
        .then(function(){done('Profile saved');}).catch(fail);return;}
    if(act==='backup'){stop();
      var pass=window.prompt('Backup passphrase (encrypts the backup; you will need it to restore):','');
      if(!pass) return;
      api('POST','/api/backup',{passphrase:pass})
        .then(function(r){notice('Encrypted backup created: '+(r.file||r.backup)+
          ' ('+(r.bytes||'?')+' bytes)');}).catch(fail);return;}
    if(act==='restore'){stop();
      api('GET','/api/backup/list').then(function(r){
        var files=(r.backups||[]).map(function(b){return b.file;});
        if(!files.length) throw new Error('No Hub backups found on this machine yet. Create one with Back up first.');
        var file=window.prompt('Backup file to restore:\n'+files.join('\n'),files[0]);
        if(!file) return null;
        var pass2=window.prompt('Passphrase for '+file+':','');
        if(!pass2) return null;
        var confirmWord=window.prompt('Type RESTORE to stage this restore (applies on Hub restart; current data is kept):','');
        if(confirmWord!=='RESTORE') throw new Error('Restore not staged — confirmation did not match');
        return api('POST','/api/backup/restore',
          {file:file,passphrase:pass2,confirm:'RESTORE'});
      }).then(function(r){
        if(r) notice(r.note||'Restore staged — restart NIKA Hub to apply it');
      }).catch(fail);return;}
    if(act==='remove-all-confirm'){stop();
      if(!window.confirm('Full reset: remove providers, models, rules, clients and settings?'))return;
      G.fullReset({confirmation:'RESET'})
        .then(function(){done('Full reset complete');}).catch(fail);return;}
    if(act==='mark-read'){
      api('POST','/api/notifications/read',{}).then(function(){
        var bell=document.getElementById('bellBtn');
        if(bell)bell.classList.remove('has-dot');
      }).catch(function(){});
      return;}
    if(act==='note-open'){
      if(id)api('POST','/api/notifications/read',{id:id}).catch(function(){});
      return; /* app.js opens the model/provider/page */}
    if(act==='reset-live'){stop();
      notice('This is the live Hub — nothing to restore. Use Settings > Reset and removal for scoped resets.',true);
      return;}
    if(act==='signout-confirm'){stop();
      notice('This is your local Hub — there is no account to sign out of. Your data stays on this machine.',true);
      return;}
    if(act==='pick-ws'||act==='new-ws'){stop();
      notice('One local workspace only — workspaces are not a backend feature.',true);
      return;}
  },true);

  document.addEventListener('change',function(e){
    if(bypass) return;
    var t=e.target.closest&&e.target.closest('[data-act]');
    if(!t) return;
    var act=t.dataset.act, id=t.dataset.id;
    function stop(){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();}

    if(act==='budget-monthly'){stop();
      var ceiling=Number(t.value)||0;
      api('POST','/api/settings',{paid_ceiling_usd:ceiling})
        .then(function(){done(ceiling>0
          ?'Paid ceiling saved: $'+ceiling+'/month'
          :'Paid spend locked ($0 ceiling)');}).catch(fail);return;}
    if(act==='budget-agent'){stop();
      api('POST','/api/access/clients/'+encodeURIComponent(id),
          {monthly_budget_usd:Number(t.value)||0})
        .then(function(){done('Agent budget saved');}).catch(fail);return;}
    if(act==='rt-ceiling'){stop();
      api('POST','/api/settings',{paid_ceiling_usd:Number(t.value)||0})
        .then(function(){done(Number(t.value)>0
          ?'Paid ceiling saved: $'+t.value+'/month'
          :'Paid spend locked ($0 ceiling)');}).catch(fail);return;}
    if(act==='rt-agent-profile'){stop();
      api('POST','/api/agents/'+encodeURIComponent(id)+'/profile',{
          routing_profile:t.value,
          classification_default:t.value==='local-first'?'confidential':'internal'})
        .then(function(){done('Agent profile saved (classification '+
          (t.value==='local-first'?'confidential — local only':'internal')+')');})
        .catch(fail);return;}
    if(act==='rt-agent-paid'){stop();
      var allowed=t.value==='ceiling'?['free','local','limited_time_paid','paid']
        :t.value==='limited'?['free','local','limited_time_paid']:['free','local'];
      api('POST','/api/agents/'+encodeURIComponent(id)+'/profile',
          {allowed_classes:allowed})
        .then(function(){done('Agent paid access saved'+
          (t.value==='ceiling'?' (still within the $'+(live().ceiling||0)+' ceiling)':''));})
        .catch(fail);return;}
    if(act==='rt-attempts'){stop();
      saveSettings({max_attempts:Number(t.value)},'Attempt cap saved: '+t.value,true);return;}
    if(act==='rt-budget'){stop();
      saveSettings({retry_budget_ms:Number(t.value)*1000},
        'Time budget saved: '+t.value+'s',true);return;}
    if(act==='rt-retries'){stop();
      saveSettings({routing_retries:Number(t.value)},
        'Retries per provider saved: '+t.value,true);return;}
    if(act==='set-health'){stop();
      saveSettings({health_probe_interval_min:Number(t.value)},
        'Health check interval saved: every '+t.value+' minute(s)',true);return;}
    if(act==='set-language'){stop();
      var code=t.value;
      var byLabel={'English':'en','Русский':'ru','Yorùbá':'yo','العربية':'ar',
        'Français':'fr','Español':'es','Português':'pt','Deutsch':'de',
        'हिन्दी':'hi','中文':'zh'};
      if(byLabel[code]) code=byLabel[code];
      G.setLanguage({code:code})
        .then(function(){done('Language saved: '+code);}).catch(fail);return;}
    if(act==='ledger-range'){stop();
      try{localStorage.setItem('nika-ledger-range',t.value);}catch(err){}
      location.reload();return;}
    if(act==='set'&&t.dataset.key==='retries'){stop();
      saveSettings({routing_retries:Number(t.value)},'Retries saved: '+t.value,true);return;}
    if(act==='health'){stop();
      notice('Gateway health is measured — the current state is '+
        (live().health||'unknown')+'.',true);
      setTimeout(function(){location.reload();},900);return;}
    if(act==='restore-file'){stop();
      notice('JSON state restore is not a Hub backup. Use Restore to stage an encrypted Hub backup (.enc) instead.',true);
      return;}
  },true);

  /* ---- In-app update: bell badge, one-click install, data preserved ---- */
  var updateState=null, updateBusy=false, updateProg=null, updatePoll=null;
  function updateBarHtml(){
    if(!updateBusy&&!(updateProg&&updateProg.phase==='error'))return '';
    var pct=updateProg?Math.max(0,Math.min(100,updateProg.percent||0)):0;
    var label=updateProg&&updateProg.message?updateProg.message:'Preparing update…';
    return '<span style="display:block;margin-top:10px" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'" aria-label="Update progress">'+
      '<span style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted);margin-bottom:4px"><span>'+escHtml(label)+'</span><span>'+pct+'%</span></span>'+
      '<span style="display:block;height:8px;border-radius:99px;background:var(--border,#e5e7eb);overflow:hidden">'+
      '<span style="display:block;height:100%;width:'+pct+'%;border-radius:99px;background:var(--green,#067647);transition:width .3s ease"></span></span></span>';
  }
  function pollUpdateProgress(){
    api('GET','/api/update/progress').then(function(r){
      updateProg=r;renderUpdateBell();
      var card=document.getElementById('nikaUpdateCard');
      if(card){var bar=card.querySelector('[data-update-bar]');if(bar)bar.innerHTML=updateBarHtml();}
    }).catch(function(){});
  }
  function escHtml(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function renderUpdateBell(){
    var bell=document.getElementById('bellBtn'),pop=document.getElementById('bellPop');
    if(!bell||!pop||!updateState)return;
    var avail=updateState.status==='update_available'&&updateState.show_in_bell!==false;
    var failed=updateState.status==='check_failed';
    var old=document.getElementById('nikaUpdateNote');if(old)old.remove();
    if(!avail&&!failed)return; /* up-to-date / not-set live in Settings, not the bell */
    if(avail)bell.classList.add('has-dot');
    var ver=(window.__nikaLive&&window.__nikaLive.version)||'';
    var note=document.createElement('div');note.id='nikaUpdateNote';note.className='note';
    if(avail){
      note.innerHTML='<span class="note-ico" style="background:transparent"><img src="/app-icon.png?v='+escHtml(ver)+'" alt="NIKA Hub" width="26" height="26" style="width:26px;height:26px;object-fit:contain;display:block"></span>'+
        '<span style="min-width:0">'+'<span class="note-t" style="display:block">Update available: '+escHtml(updateState.latest)+'</span>'+
        '<span class="note-d" style="display:block">You have '+escHtml(updateState.current)+
        '. One click downloads, verifies and installs over this version — data, keys and settings preserved.</span>'+
        '<span style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-sm btn-primary" data-act="update-apply"'+(updateBusy?' disabled':'')+'>'+
        (updateBusy?'Updating…':'Update now')+'</button>'+
        '<button class="btn btn-sm" data-act="update-dismiss" data-version="'+escHtml(updateState.latest)+'">Dismiss</button></span></span>';
    }else{
      note.innerHTML='<span class="note-ico" style="background:transparent"><img src="/app-icon.png?v='+escHtml(ver)+'" alt="NIKA Hub" width="26" height="26" style="width:26px;height:26px;object-fit:contain;display:block"></span>'+
        '<span style="min-width:0">'+'<span class="note-t" style="display:block">Update check failed</span>'+
        '<span class="note-d" style="display:block">'+escHtml(updateState.message||updateState.status)+'</span>'+
        '<span style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-sm" data-act="update-check">Check again</button>'+
        '<button class="btn btn-sm" data-act="update-note-dismiss">Dismiss</button></span></span>';
    }
    var list=document.getElementById('bellList'); if(list)list.insertBefore(note,list.firstChild); else pop.insertBefore(note,pop.children[1]||null);
    if(updateBusy){var wrap=document.getElementById('bellWrap');if(wrap)wrap.classList.add('open');}
  }
  function renderUpdateCard(){
    var content=document.getElementById('content');if(!content)return;
    var head=content.querySelector('h1');
    if(!head||!/Settings/.test(head.textContent))return;
    if(document.getElementById('nikaUpdateCard'))return;
    var card=document.createElement('div');card.className='card';card.id='nikaUpdateCard';
    card.style.marginTop='18px';
    var st=updateState||{};
    card.innerHTML='<div class="card-head"><div><div class="card-title">App updates</div>'+
      '<div class="card-sub">One-click update inside the App — installs over this version, data preserved</div></div>'+
      '<span class="chip">Live data</span></div><div class="card-body">'+
      '<div class="field"><label for="updateFeedUrl">Update feed manifest URL (JSON: version, download_url, sha256, size, notes)</label>'+
      '<input class="input" id="updateFeedUrl" placeholder="https://…/update-manifest.json" autocomplete="off" style="font-family:var(--mono);font-size:12px"></div>'+
      '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">'+
      '<button class="btn btn-sm" data-act="update-feed-save">Save update feed</button>'+
      '<button class="btn btn-sm" data-act="update-check">Check for updates</button>'+
      (st.status==='update_available'
        ?'<button class="btn btn-sm btn-primary" data-act="update-apply"'+(updateBusy?' disabled':'')+'>'+(updateBusy?'Updating…':'Update now to '+escHtml(st.latest))+'</button>':'')+
      '</div><div data-update-bar></div><p class="muted" style="font-size:12px;margin-top:12px" id="updateStatus">'+
      escHtml(st.status==='up_to_date'?('You are up to date — version '+(st.current||'')+' is the latest.'):(st.message||'Update status unknown until checked. Click Check for updates.'))+'</p></div>';
    content.appendChild(card);
  }
  function checkUpdates(announce){
    return api('GET','/api/update/check').then(function(r){
      updateState=r;renderUpdateBell();
      var old=document.getElementById('nikaUpdateCard');if(old)old.remove();renderUpdateCard();
      if(announce)notice(r.message||r.status,r.status==='check_failed');
      return r;
    }).catch(function(e){if(announce)fail(e);});
  }
  document.addEventListener('click',function(e){
    var t=e.target.closest&&e.target.closest('[data-act]');if(!t)return;
    var act=t.dataset.act;
    if(act==='bell-toggle'){setTimeout(renderUpdateBell,50);return;}
    if(act==='update-check'){e.preventDefault();e.stopPropagation();checkUpdates(true);return;}
    if(act==='update-dismiss'){e.preventDefault();e.stopPropagation();
      api('POST','/api/update/dismiss',{version:t.dataset.version}).then(function(){
        if(updateState)updateState.show_in_bell=false;renderUpdateBell();
        notice('Update reminder dismissed for this version');
      }).catch(fail);return;}
    if(act==='update-note-dismiss'){e.preventDefault();e.stopPropagation();
      var n=document.getElementById('nikaUpdateNote');if(n)n.remove();return;}
    if(act==='brain-enabled'){e.preventDefault();e.stopPropagation();
      api('POST','/api/brain/enabled',{enabled:t.dataset.enabled==='1'}).then(function(r){
        notice(r.brain.enabled?'Brain on — supervision running (your choice)'
          :'Brain off — guardrails and routing still run');brainCache=null;renderBrainCard(true);
      }).catch(fail);return;}
    if(act==='brain-pause'){e.preventDefault();e.stopPropagation();
      api('POST','/api/brain/pause',{paused:t.dataset.paused==='1'}).then(function(r){
        notice(r.brain.paused?'Brain paused — guardrails and routing safety still run'
          :'Brain resumed');renderBrainCard(true);
      }).catch(fail);return;}
    if(act==='terms-approve'){e.preventDefault();e.stopPropagation();
      api('POST','/api/providers/'+encodeURIComponent(t.dataset.id)+'/terms',
        {approved_internal:t.dataset.approved==='1'}).then(function(){
        done(t.dataset.approved==='1'
          ?'Approved for internal material':'Back to public material only');
      }).catch(fail);return;}
    if(act==='router-mode'){e.preventDefault();e.stopPropagation();
      api('POST','/api/router/mode',{mode:t.dataset.mode}).then(function(r){
        notice('Router mode: '+r.mode);renderBrainCard(true);
      }).catch(fail);return;}
    if(act==='update-feed-save'){e.preventDefault();e.stopPropagation();
      var url=(document.getElementById('updateFeedUrl')||{}).value||'';
      api('POST','/api/update/settings',{manifest_url:url.trim()})
        .then(function(r){notice(r.message);return checkUpdates(false);}).catch(fail);return;}
    if(act==='update-apply'){e.preventDefault();e.stopPropagation();
      if(updateBusy)return;updateBusy=true;updateProg={phase:'checking',percent:0,message:'Checking update feed…'};
      renderUpdateBell();pollUpdateProgress();
      if(updatePoll)clearInterval(updatePoll);
      updatePoll=setInterval(pollUpdateProgress,500);
      var old=document.getElementById('nikaUpdateCard');if(old)old.remove();renderUpdateCard();
      /* rc.67: branded update pop-up opens immediately (Electron
         watches progress); close the bell — progress lives there. */
      var bw=document.getElementById('bellWrap');if(bw)bw.classList.remove('open');
      api('POST','/api/update/apply',{}).then(function(r){
        notice(r.message||'Update installed');
        updateProg={phase:'installing',percent:100,message:'Installing — the Hub will close and reopen on the new version…'};
        renderUpdateBell();
      }).catch(function(err){updateBusy=false;
        if(updatePoll){clearInterval(updatePoll);updatePoll=null;}
        pollUpdateProgress();renderUpdateBell();fail(err);});
      return;}
  },true);
  var brainCache=null;
  function renderBrainCard(force){
    var content=document.getElementById('content');if(!content)return;
    var head=content.querySelector('h1');
    var page=head?head.textContent:'';
    var showBrain=/Overview|Activity/.test(page);
    var showTerms=/Providers|Settings/.test(page);
    if(!showBrain&&!showTerms)return;
    if(document.getElementById('nikaBrainCard')&&!force)return;
    var load=brainCache&&!force?Promise.resolve(brainCache)
      :Promise.all([api('GET','/api/brain'),api('GET','/api/providers/terms')])
        .then(function(r){brainCache={brain:r[0].brain,mode:r[0].router_mode,terms:r[1].terms};return brainCache;});
    load.then(function(d){
      var old=document.getElementById('nikaBrainCard');if(old)old.remove();
      var b=d.brain||{};var card=document.createElement('div');
      card.className='card';card.id='nikaBrainCard';card.style.marginTop='18px';
      var voice=(b.voice||[]).slice(0,5).map(function(v){
        return '<div style="padding:8px 0;border-top:1px solid var(--line-soft)">'+
          '<b>'+escHtml(v.what)+'</b> <span class="chip">'+escHtml(v.level)+'</span>'+
          '<div class="muted" style="font-size:12px">'+escHtml(v.why)+'</div>'+
          '<div style="font-size:12px">Did: '+escHtml(v.did)+' · Needs: '+escHtml(v.needs)+'</div></div>';
      }).join('')||'<p class="muted" style="font-size:12px">No Brain messages yet.</p>';
      var recs=(b.recommendations||[]).map(function(r){
        return '<div style="font-size:12px;padding:4px 0">Recommendation: '+escHtml(r.what||r.kind)+'</div>';
      }).join('');
      var terms=(d.terms||[]).filter(function(t){return t.enabled;}).map(function(t){
        return '<div class="terms-row">'+
          '<span class="terms-name">'+escHtml(t.name)+'</span>'+
          (t.approved_internal
            ? '<span class="pill pill-ok"><span class="d"></span>Approved for internal</span>'+
              '<button class="link-btn terms-withdraw" data-act="terms-approve" data-id="'+escHtml(t.provider_id)+'" data-approved="0">Withdraw</button>'
            : '<span class="pill pill-warn"><span class="d"></span>Unknown — public only</span>'+
              '<button class="btn btn-sm" data-act="terms-approve" data-id="'+escHtml(t.provider_id)+'" data-approved="1">Approve for internal</button>')+
          '</div>';
      }).join('');
      card.innerHTML='<div class="card-head"><div><div class="card-title">NIKA Brain</div>'+
        '<div class="card-sub">'+(b.enabled?escHtml(b.mode_description||('Mode '+(b.mode||'Unknown')))+(b.paused?' · Paused':'')
          :'Optional intelligence is OFF (your choice). Guardrails, routing and failover still run.')+
        (b.pending_approvals?' · '+b.pending_approvals+' model(s) waiting for your approval':'')+
        ' · Router '+escHtml(d.mode||'new')+' · Learning: '+
        ((b.learning&&b.learning.totalOutcomes)||0)+' outcomes, '+
        ((b.learning&&b.learning.routes)||0)+' routes measured</div></div>'+
        '<button class="btn btn-sm" data-act="brain-enabled" data-enabled="'+(b.enabled?'0':'1')+'">'+
        (b.enabled?'Turn Brain off':'Turn Brain on')+'</button></div>'+
        '<div class="card-body">'+voice+recs+
        (showTerms?'<div class="terms-block"><div class="terms-head"><b>Provider data terms</b>'+
          '<span class="muted">Internal material only goes to approved providers. Unknown terms = public only.</span></div>'+terms+'</div>':'')+
        '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">'+
        ['new','shadow','legacy'].map(function(m){
          return '<button class="btn btn-sm'+(d.mode===m?' btn-primary':'')+'" data-act="router-mode" data-mode="'+m+'">Router: '+m+'</button>';
        }).join('')+'</div></div>';
      content.appendChild(card);
    }).catch(function(){});
  }
  document.addEventListener('DOMContentLoaded',function(){
    checkUpdates(false);
    setInterval(function(){checkUpdates(false);},6*60*60*1000);
    var content=document.getElementById('content');
    if(content&&window.MutationObserver)
      new MutationObserver(function(){renderUpdateCard();renderBrainCard(false);}).observe(content,{childList:true});
  });

  /* Dragging tiers/items reorders and saves to the backend routing
     strategy, exactly like the tier up/down arrows. */
  var dragState=null;
  document.addEventListener('dragstart',function(e){
    var el=e.target.closest&&e.target.closest('[data-drag]');
    if(!el||el.getAttribute('draggable')==='false')return;
    dragState={kind:el.dataset.drag,id:el.dataset.id,tier:el.dataset.tier||null};
    try{e.dataTransfer.setData('text/plain',el.dataset.id);e.dataTransfer.effectAllowed='move';}catch(err){}
  },true);
  document.addEventListener('dragover',function(e){
    if(!dragState)return;
    var el=e.target.closest&&e.target.closest('[data-drag]');
    if(!el)return;
    if(el.dataset.drag===dragState.kind||(dragState.kind==='item'&&el.dataset.drag==='tier')){
      e.preventDefault();try{e.dataTransfer.dropEffect='move';}catch(err){}
    }
  },true);
  document.addEventListener('dragend',function(){dragState=null;},true);
  document.addEventListener('drop',function(e){
    var el=e.target.closest&&e.target.closest('[data-drag]');
    if(!el||!dragState)return;
    e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
    var drag=dragState;dragState=null;
    if(drag.kind==='tier'){
      var order=[].slice.call(document.querySelectorAll('.tier[data-id]'))
        .map(function(x){return x.dataset.id;});
      var from=order.indexOf(drag.id),to=order.indexOf(el.dataset.id);
      if(from<0||to<0||from===to)return;
      order.splice(to,0,order.splice(from,1)[0]);
      var classOf={free:['free','local'],limited:['limited_time_paid'],paid:['paid']};
      var manual=[];
      order.forEach(function(tier){
        (live().routing.queue||[]).forEach(function(entry){
          if(classOf[tier].indexOf(entry.capacityClass)>-1&&manual.indexOf(entry.id)<0)
            manual.push(entry.id);});});
      api('POST','/api/settings',{routing_tier_order:JSON.stringify(order)})
        .then(function(){return manual.length
          ?api('POST','/api/routing/strategy',{name:'manual',manual_order:manual}):null;})
        .then(function(){done('Priority order saved — paid routes still obey the $'+
          (live().ceiling||0)+' ceiling');}).catch(fail);
      return;
    }
    var items=[].slice.call(document.querySelectorAll('.titem[data-id]'));
    var ids=items.map(function(x){return x.dataset.id;});
    var src=ids.indexOf(drag.id);if(src<0)return;
    var dst;
    if(el.dataset.drag==='item'){dst=ids.indexOf(el.dataset.id);}
    else{
      var tierItems=items.filter(function(x){return x.dataset.tier===el.dataset.id;});
      dst=tierItems.length?ids.indexOf(tierItems[tierItems.length-1].dataset.id)+1:ids.length;
    }
    if(dst<0)return;
    ids.splice(src,1);if(dst>src)dst--;ids.splice(dst,0,drag.id);
    api('POST','/api/routing/strategy',{name:'manual',manual_order:ids})
      .then(function(){done('Route order saved to routing strategy');}).catch(fail);
  },true);
})();
