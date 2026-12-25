'use strict';
/* NIKA Hub — the local sign-in surface (splash -> owner account -> console).

   Served only while the request has no local session. It carries no Hub data
   at all: the console page, its records and every /api route stay closed until
   a session cookie exists. The whole screen is one self-contained document
   with a nonce'd script and style block, matching the console's CSP.

   Identity: NIKA Hub brand book v1.0 — Hub Navy #0B1F33, Signal Teal #17C3AE,
   Cloud #F5F8FA, White, Dark Gray #2A3A4A, set in Inter. The logo is the
   shipped artwork (/logo-dark.png reversed on navy, /logo-light.png on white),
   never retyped or recoloured, exactly as the brand book requires.
*/

const fs = require('fs');
const path = require('path');
/* Inter ships with the app; it is inlined (the CSP only allows data: fonts) so the
   sign-in page works offline and before any other asset is served. */
let INTER = '';
try {
  INTER = 'data:font/woff2;base64,' + fs.readFileSync(
    path.join(__dirname, '..', 'public', 'redesign', 'fonts', 'inter-latin.woff2')).toString('base64');
} catch (_) { INTER = ''; }

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const logo = (v, kind, cls, w) => `<img class="${cls}" src="/logo-${kind}.png?v=${esc(v)}" alt="NIKA Hub" width="${w}" height="${Math.round(w * 156 / 942)}">`;

function render(opts) {
  const o = opts || {};
  const mode = o.mode === 'setup' ? 'setup' : 'login';
  const nonce = o.nonce || '';
  const version = o.version || '';
  const username = o.username || '';
  const isSetup = mode === 'setup';
  /* A Hub that already has an owner offers both entry points: sign in, or the
     first-time create-account form (which the server still refuses if an owner
     exists). A fresh Hub has nothing to sign in to, so it opens on setup. */
  const hasOwner = !!o.has_owner;

  const title = isSetup ? 'Create your owner account' : 'Sign in to NIKA Hub';
  const lead = isSetup
    ? 'NIKA Hub keeps your providers, keys and requests on this computer. Choose a password for the owner account — it is stored only here, salted and hashed.'
    : 'This Hub runs on this computer only. Your password never leaves this machine.';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(title)} — NIKA Hub</title>
<link rel="icon" type="image/x-icon" href="/favicon.ico?v=${esc(version)}">
<style nonce="${nonce}">
  @font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;
    ${INTER ? `src:url('${INTER}') format('woff2')` : 'src:local(Inter)'}}
  *,*::before,*::after{box-sizing:border-box}
  html,body{margin:0;height:100%}
  body{background:#0B1F33;color:#FFFFFF;font:16px/1.5 Inter,system-ui,"Segoe UI",Roboto,Arial,sans-serif;
    display:grid;place-items:center;padding:24px;min-height:100%}
  .logo{display:block;height:auto}
  /* ---- splash ---- */
  #splash{position:fixed;inset:0;background:#0B1F33;display:grid;place-items:center;
    transition:opacity .35s ease;z-index:10;animation:splashTimeout .4s ease 2.4s forwards}
  @keyframes splashTimeout{to{opacity:0;visibility:hidden;pointer-events:none}}
  #splash.gone{opacity:0;pointer-events:none}
  .splash-inner{display:grid;justify-items:center;gap:24px}
  .splash-rule{width:136px;height:3px;border-radius:99px;background:rgba(255,255,255,.16);overflow:hidden}
  .splash-rule i{display:block;height:100%;width:0;background:#17C3AE;border-radius:99px;
    animation:fill 1.05s cubic-bezier(.4,0,.2,1) forwards}
  .splash-note{font-size:13px;color:#FFFFFF;opacity:.8}
  @keyframes fill{to{width:100%}}
  @media (prefers-reduced-motion: reduce){.splash-rule i{animation-duration:.2s}}
  /* ---- card ---- */
  .card{width:min(432px,100%);background:#FFFFFF;color:#0B1F33;border-radius:16px;padding:32px 32px 24px;
    box-shadow:0 22px 60px rgba(0,0,0,.35)}
  .card .head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:24px}
  .ver{font-size:13px;color:#2A3A4A;font-variant-numeric:tabular-nums}
  h1{font-size:20px;line-height:1.15;font-weight:800;margin:0 0 8px;color:#0B1F33}
  .lead{margin:0 0 24px;font-size:16px;color:#2A3A4A}
  label{display:block;font-size:13px;font-weight:600;color:#0B1F33;margin:0 0 6px}
  input{width:100%;padding:12px;font:inherit;font-size:16px;color:#0B1F33;background:#F5F8FA;
    border:1px solid #C5D2DE;border-radius:8px;outline:none}
  input:focus{border-color:#0FA890;box-shadow:0 0 0 3px rgba(23,195,174,.28);background:#fff}
  .field{margin-bottom:16px}
  .hint{font-size:13px;color:#2A3A4A;margin-top:6px}
  .switch{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;background:#F5F8FA;
    border:1px solid #DCE5ED;border-radius:10px;margin:0 0 20px}
  .switch button{width:auto;background:transparent;color:#2A3A4A;font-size:13px;font-weight:600;
    padding:8px 10px;border-radius:7px}
  .switch button:hover{background:#DCE5ED;color:#0B1F33}
  .switch button[aria-selected="true"],.switch button[aria-selected="true"]:hover{background:#0B1F33;color:#FFFFFF}
  button{width:100%;padding:12px 16px;font:inherit;font-size:16px;font-weight:600;color:#0B1F33;
    background:#17C3AE;border:0;border-radius:8px;cursor:pointer}
  button:hover{background:#5EEAD4}
  button:active{background:#0FA890}
  button:focus-visible{outline:3px solid #0B1F33;outline-offset:2px}
  button[disabled]{opacity:.6;cursor:not-allowed}
  .msg{margin:0 0 16px;font-size:16px;padding:12px;border-radius:8px;display:none;color:#0B1F33}
  .msg.show{display:block}
  .msg.err{background:#FBEBEC;border:1px solid #E5484D}
  .msg.ok{background:#E6FAF6;border:1px solid #17C3AE}
  .foot{margin-top:24px;padding-top:16px;border-top:1px solid #DCE5ED;font-size:13px;color:#2A3A4A;
    display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .foot b{color:#0B1F33;font-weight:600}
  .bio-btn{margin-top:12px;background:#0B1F33;color:#FFFFFF}
  .hint-center{text-align:center;margin-top:8px}
  .hint-center-lg{text-align:center;margin-top:12px}
  .forgot-wrap{text-align:center;margin-top:12px}
  .forgot-btn{width:auto;background:transparent;color:#0B1F33;text-decoration:underline;padding:4px}
  .recovery{margin-top:12px;border-top:1px solid #DCE5ED;padding-top:16px}
  .recovery[hidden]{display:none}
  .rec-req{background:#0B1F33;color:#FFFFFF}
  .field-gap{margin-top:12px}
  @media (max-width:520px){.card{padding:24px 16px 16px}}
</style>
</head>
<body>
<div id="splash" role="status" aria-live="polite">
  <div class="splash-inner">
    ${logo(version, 'dark', 'logo', 264)}
    <div class="splash-rule"><i></i></div>
    <div class="splash-note">Starting local gateway</div>
  </div>
</div>

<main class="card" id="card">
  <div class="head">
    ${logo(version, 'light', 'logo', 168)}
    <span class="ver">${esc(version)}</span>
  </div>
  ${hasOwner ? `<div class="switch" role="tablist" aria-label="Account access">
    <button type="button" role="tab" class="tab" id="tabLogin" data-mode="login" aria-selected="${isSetup ? 'false' : 'true'}">Sign in</button>
    <button type="button" role="tab" class="tab" id="tabSetup" data-mode="setup" aria-selected="${isSetup ? 'true' : 'false'}">Create account</button>
  </div>` : ''}
  <h1 id="title">${esc(title)}</h1>
  <p class="lead" id="lead">${esc(lead)}</p>
  <p class="msg" id="msg" role="alert"></p>
  <form id="form" autocomplete="on" novalidate>
    <div class="field">
      <label for="user" id="userLabel">${isSetup ? 'Owner name' : 'Owner'}</label>
      <input id="user" name="username" type="text" value="${esc(username || 'owner')}" autocomplete="username" spellcheck="false" required>
    </div>
    <div class="field">
      <label for="pass">Password</label>
      <input id="pass" name="password" type="password" autocomplete="${isSetup ? 'new-password' : 'current-password'}" required ${isSetup ? '' : 'autofocus'}>
      <div class="hint" id="hint2"${isSetup ? '' : ' hidden'}>At least ${esc(o.min_password || 8)} characters. Stored salted and hashed (scrypt) in this Hub's own database.</div>
    </div>
    <div class="field" id="field2"${isSetup ? '' : ' hidden'}>
      <label for="pass2">Repeat password</label>
      <input id="pass2" name="password2" type="password" autocomplete="new-password">
    </div>
    <button type="submit" id="submit">${isSetup ? 'Create account and open NIKA Hub' : 'Sign in'}</button>
  </form>
  ${o.biometric && !isSetup ? `<button type="button" id="biometric" class="bio-btn">Unlock with Windows Hello</button>
  <div class="hint hint-center">Biometric unlock is optional — your password always works.</div>` : ''}
  ${!o.biometric && hasOwner && !isSetup ? `<div class="hint hint-center-lg">Windows Hello unlock: sign in with your password once, then enable it from the account menu (top-right) → Windows Hello unlock. The button appears here after that.</div>` : ''}
  ${hasOwner && !isSetup ? `<div class="forgot-wrap"><button type="button" id="forgot" class="forgot-btn">Forgot password? Reset locally</button></div>
  <div id="recovery" class="recovery" hidden>
    <p class="hint">1. Click below — Hub writes a one-time code file on this PC.<br>2. Open that file, copy the code.<br>3. Enter code + new password. Providers, keys and data are preserved.</p>
    <button type="button" id="recReq" class="rec-req">Write recovery code file</button>
    <div class="hint" id="recFile"></div>
    <div class="field field-gap"><label for="recCode">Recovery code</label><input id="recCode" type="text" autocomplete="one-time-code" spellcheck="false"></div>
    <div class="field"><label for="recPass">New password</label><input id="recPass" type="password" autocomplete="new-password"></div>
    <button type="button" id="recReset">Reset password and sign in</button>
  </div>` : ''}
  <div class="foot">
    <span>Local account · <b>no cloud sign-in</b></span>
    <span>Works offline</span>
  </div>
</main>

<script nonce="${nonce}">
(function(){
  var MODE=${JSON.stringify(mode)};
  var LOCK_FOR=${Number(o.locked_for_seconds) || 0};
  var MIN_PW=${Number(o.min_password) || 8};
  var COPY={
    login:{title:'Sign in to NIKA Hub',lead:'This Hub runs on this computer only. Your password never leaves this machine.',label:'Owner',submit:'Sign in'},
    setup:{title:'Create your owner account',lead:'NIKA Hub keeps your providers, keys and requests on this computer. Choose a password for the owner account — it is stored only here, salted and hashed.',label:'Owner name',submit:'Create account and open NIKA Hub'}
  };
  var splash=document.getElementById('splash'),form=document.getElementById('form'),
      msg=document.getElementById('msg'),submit=document.getElementById('submit'),
      user=document.getElementById('user'),pass=document.getElementById('pass'),
      pass2=document.getElementById('pass2');
  /* Splash: a short, honest start-up beat, then the form. No spinner theatre. */
  var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(function(){splash.classList.add('gone');
    setTimeout(function(){if(splash.parentNode)splash.parentNode.removeChild(splash);
      if(MODE!=='setup')pass.focus();else user.focus();},reduce?0:400);},reduce?150:1150);

  function show(kind,text){msg.className='msg show '+kind;msg.textContent=text;}
  function hide(){msg.className='msg';msg.textContent='';}

  /* Sign in / Create account. Both are the same local owner account: the
     create form is the first-time path, and the server refuses it once an
     owner exists, so switching is safe. */
  function setMode(m,opts){
    opts=opts||{};
    MODE=(m==='setup')?'setup':'login';
    var c=COPY[MODE];
    document.getElementById('title').textContent=c.title;
    document.getElementById('lead').textContent=c.lead;
    document.getElementById('userLabel').textContent=c.label;
    submit.textContent=c.submit;
    var isNew=MODE==='setup';
    document.getElementById('field2').hidden=!isNew;
    document.getElementById('hint2').hidden=!isNew;
    pass.setAttribute('autocomplete',isNew?'new-password':'current-password');
    var tl=document.getElementById('tabLogin'),ts=document.getElementById('tabSetup');
    if(tl){tl.setAttribute('aria-selected',String(!isNew));ts.setAttribute('aria-selected',String(isNew));}
    hide();
    if(!opts.keep){pass.value='';if(pass2)pass2.value='';}
    if(isNew)user.focus();else pass.focus();
  }
  var tabLogin=document.getElementById('tabLogin'),tabSetup=document.getElementById('tabSetup');
  if(tabLogin)tabLogin.addEventListener('click',function(){if(MODE!=='login')setMode('login');});
  if(tabSetup)tabSetup.addEventListener('click',function(){if(MODE!=='setup')setMode('setup');});

  var lockedUntil=0;
  function lock(seconds){
    if(!seconds)return;
    lockedUntil=Date.now()+seconds*1000;
    submit.disabled=true;
    var tick=function(){
      var left=Math.ceil((lockedUntil-Date.now())/1000);
      if(left<=0){submit.disabled=false;submit.textContent=COPY[MODE].submit;return;}
      submit.textContent='Locked — try again in '+left+' s';
      setTimeout(tick,500);
    };
    tick();
  }
  if(LOCK_FOR>0){show('err','Too many wrong passwords. Sign-in is locked for '+LOCK_FOR+' s.');lock(LOCK_FOR);}

  form.addEventListener('submit',function(e){
    e.preventDefault();
    hide();
    var username=user.value.trim(), password=pass.value;
    if(!password){show('err','Enter your password.');pass.focus();return;}
    if(MODE==='setup'){
      if(password.length<MIN_PW){show('err','Password must be at least '+MIN_PW+' characters.');pass.focus();return;}
      if(pass2 && password!==pass2.value){show('err','The two passwords do not match.');pass2.focus();return;}
    }
    submit.disabled=true;
    submit.textContent=MODE==='setup'?'Creating account…':'Signing in…';
    fetch(MODE==='setup'?'/api/auth/setup':'/api/auth/login',{
      method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({username:username,password:password})
    }).then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j};});})
    .then(function(res){
      if(res.ok&&res.j&&res.j.ok){
        /* rc.90: prove the session cookie stuck before redirecting;
           a host switch used to loop silently back to this form. */
        return fetch('/api/auth/status',{credentials:'same-origin'})
          .then(function(r){return r.json();})
          .then(function(s){
            if(s&&s.authenticated){submit.textContent='Opening NIKA Hub…';location.replace('/');return;}
            submit.disabled=false;submit.textContent=COPY[MODE].submit;
            show('err','Signed in, but the session cookie did not stick on this address. Close and reopen NIKA Hub, then sign in again — your account and data are untouched.');
          })
          .catch(function(){submit.textContent='Opening NIKA Hub…';location.replace('/');});
      }
      var e=(res.j&&res.j.error)||{};
      submit.disabled=false;
      if(e.code==='owner_exists'){setMode('login',{keep:true});show('err',e.message||'This Hub already has an owner account.');return;}
      show('err',e.message||'Could not sign in.');
      submit.textContent=COPY[MODE].submit;
      pass.value='';if(pass2)pass2.value='';pass.focus();
      if(e.code==='locked')lock(e.retry_after||60);
    }).catch(function(){
      show('err','The Hub core is not answering. Wait a moment and try again.');
      submit.disabled=false;
      submit.textContent=COPY[MODE].submit;
    });
  });

  var forgot=document.getElementById('forgot'),recovery=document.getElementById('recovery');
  if(forgot)forgot.addEventListener('click',function(){recovery.hidden=!recovery.hidden;});
  var recReq=document.getElementById('recReq'),recReset=document.getElementById('recReset');
  if(recReq)recReq.addEventListener('click',function(){
    recReq.disabled=true;
    fetch('/api/auth/recovery/request',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'})
    .then(function(r){return r.json();}).then(function(j){
      recReq.disabled=false;
      if(j&&j.ok){document.getElementById('recFile').textContent='Code file: '+j.file+' (valid 15 minutes)';show('ok','Recovery code file written on this PC. Open it and copy the code.');}
      else show('err',(j&&j.error&&j.error.message)||'Could not write recovery code.');
    }).catch(function(){recReq.disabled=false;show('err','The Hub core is not answering.');});
  });
  if(recReset)recReset.addEventListener('click',function(){
    var code=document.getElementById('recCode').value.trim(),np=document.getElementById('recPass').value;
    if(!code){show('err','Enter the recovery code from the file.');return;}
    if(np.length<MIN_PW){show('err','New password must be at least '+MIN_PW+' characters.');return;}
    recReset.disabled=true;recReset.textContent='Resetting…';
    fetch('/api/auth/recovery/reset',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:code,password:np})})
    .then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j};});})
    .then(function(res){
      if(res.ok&&res.j&&res.j.ok){recReset.textContent='Opening NIKA Hub…';location.replace('/');return;}
      recReset.disabled=false;recReset.textContent='Reset password and sign in';
      show('err',(res.j&&res.j.error&&res.j.error.message)||'Recovery failed.');
    }).catch(function(){recReset.disabled=false;recReset.textContent='Reset password and sign in';show('err','The Hub core is not answering.');});
  });
  var bio=document.getElementById('biometric');
  function b64uToBuf(s){s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';var bin=atob(s),b=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);return b.buffer;}
  function bufToB64u(buf){var b=new Uint8Array(buf),s='';for(var i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);return btoa(s).replace(/\\+/g,'-').replace(/\\\//g,'_').replace(/=+$/,'');}
  if(bio)bio.addEventListener('click',function(){
    hide();bio.disabled=true;bio.textContent='Waiting for Windows Hello…';
    fetch('/api/auth/biometric/options',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'})
    .then(function(r){return r.json();})
    .then(function(o){
      if(!o||!o.challenge)throw new Error((o&&o.error&&o.error.message)||'Biometric unlock is not enabled.');
      o.challenge=b64uToBuf(o.challenge);
      o.allowCredentials=(o.allowCredentials||[]).map(function(c){return {type:c.type,id:b64uToBuf(c.id)};});
      return navigator.credentials.get({publicKey:o});
    })
    .then(function(cred){
      return fetch('/api/auth/biometric/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({response:{id:cred.id,
          clientDataJSON:bufToB64u(cred.response.clientDataJSON),
          authenticatorData:bufToB64u(cred.response.authenticatorData),
          signature:bufToB64u(cred.response.signature)}})});
    })
    .then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j};});})
    .then(function(res){
      if(res.ok&&res.j&&res.j.ok){bio.textContent='Opening NIKA Hub…';location.replace('/');return;}
      throw new Error((res.j&&res.j.error&&res.j.error.message)||'Biometric unlock failed. Use your password.');
    })
    .catch(function(e){bio.disabled=false;bio.textContent='Unlock with Windows Hello';
      show('err',(e&&e.message)||'Biometric unlock failed. Use your password.');});
  });
})();
</script>
</body>
</html>`;
}

module.exports = { render };
