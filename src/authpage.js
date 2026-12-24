'use strict';
/* NIKA Hub — the local sign-in surface (splash -> owner account -> console).

   Served only while the request has no local session. It carries no Hub data
   at all: the console page, its records and every /api route stay closed until
   a session cookie exists. The whole screen is one self-contained document
   with a nonce'd script and style block, matching the console's CSP.

   Identity: chocolate brown #3D2B1F, lime green #C0D930, white — the same
   lockup the Windows installer and the app icon use.
*/

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const LOCKUP = `<span class="lockup" aria-hidden="true">
  <span class="bars"><i></i><i></i><i></i><i></i></span>
  <span class="word">NIKA Hub<sup>™</sup></span>
</span>`;

function render(opts) {
  const o = opts || {};
  const mode = o.mode === 'setup' ? 'setup' : 'login';
  const nonce = o.nonce || '';
  const version = o.version || '';
  const username = o.username || '';
  const isSetup = mode === 'setup';

  const title = isSetup ? 'Create your owner account' : 'Sign in to NIKA Hub';
  const lead = isSetup
    ? 'NIKA Hub keeps your providers, keys and requests on this computer. Choose a password for the owner account — it is stored only here, salted and hashed.'
    : 'This Hub runs on this computer only. Your password never leaves this machine.';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${esc(title)} — NIKA Hub</title>
<link rel="icon" type="image/x-icon" href="/favicon.ico?v=${esc(version)}">
<style nonce="${nonce}">
  *,*::before,*::after{box-sizing:border-box}
  html,body{margin:0;height:100%}
  body{background:#3D2B1F;color:#FFFFFF;font:15px/1.5 "Segoe UI",system-ui,-apple-system,sans-serif;
    display:grid;place-items:center;padding:28px;min-height:100%}
  .lockup{display:inline-flex;align-items:center;gap:11px}
  .bars{display:inline-flex;align-items:flex-end;gap:4px;height:26px}
  .bars i{display:block;width:6px;border-radius:2px;background:#C0D930}
  .bars i:nth-child(1){height:9px}.bars i:nth-child(2){height:15px}
  .bars i:nth-child(3){height:21px}.bars i:nth-child(4){height:26px}
  .word{font-size:24px;font-weight:700;letter-spacing:-.01em;white-space:nowrap}
  .word sup{font-size:10px;font-weight:600;opacity:.75;top:-.7em;position:relative}
  /* ---- splash ---- */
  #splash{position:fixed;inset:0;background:#3D2B1F;display:grid;place-items:center;
    transition:opacity .35s ease;z-index:10}
  #splash.gone{opacity:0;pointer-events:none}
  .splash-inner{display:grid;justify-items:center;gap:22px}
  .splash-rule{width:132px;height:3px;border-radius:99px;background:rgba(255,255,255,.16);overflow:hidden}
  .splash-rule i{display:block;height:100%;width:0;background:#C0D930;border-radius:99px;
    animation:fill 1.05s cubic-bezier(.4,0,.2,1) forwards}
  .splash-note{font-size:12.5px;letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.62)}
  @keyframes fill{to{width:100%}}
  @media (prefers-reduced-motion: reduce){.splash-rule i{animation-duration:.2s}}
  /* ---- card ---- */
  .card{width:min(430px,100%);background:#FFFFFF;color:#2A2320;border-radius:14px;padding:30px 30px 26px;
    box-shadow:0 22px 60px rgba(0,0,0,.35)}
  .card .head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:22px}
  .card .head .word{color:#3D2B1F;font-size:20px}
  .card .head .bars{height:22px}
  .card .head .bars i{width:5px}
  .card .head .bars i:nth-child(1){height:8px}.card .head .bars i:nth-child(2){height:13px}
  .card .head .bars i:nth-child(3){height:18px}.card .head .bars i:nth-child(4){height:22px}
  .ver{font-size:11.5px;color:#8A7C71;font-variant-numeric:tabular-nums}
  h1{font-size:20px;line-height:1.25;margin:0 0 8px;letter-spacing:-.01em;color:#2A2320}
  .lead{margin:0 0 20px;font-size:13.5px;color:#5A4C42}
  label{display:block;font-size:12.5px;font-weight:600;color:#3D2B1F;margin:0 0 6px;letter-spacing:.01em}
  input{width:100%;padding:11px 12px;font:inherit;font-size:14.5px;color:#2A2320;background:#FBF8F4;
    border:1px solid #D9CFC4;border-radius:9px;outline:none}
  input:focus{border-color:#3D2B1F;box-shadow:0 0 0 3px rgba(61,43,31,.14);background:#fff}
  .field{margin-bottom:15px}
  .hint{font-size:12px;color:#7C6D62;margin-top:6px}
  button{width:100%;padding:12px 16px;font:inherit;font-size:14.5px;font-weight:600;color:#2A2320;
    background:#C0D930;border:0;border-radius:9px;cursor:pointer}
  button:hover{filter:brightness(1.04)}
  button:focus-visible{outline:3px solid rgba(61,43,31,.45);outline-offset:2px}
  button[disabled]{opacity:.6;cursor:not-allowed}
  .msg{margin:0 0 14px;font-size:13px;padding:10px 12px;border-radius:9px;display:none}
  .msg.show{display:block}
  .msg.err{background:#FDECEA;color:#8C2A1E;border:1px solid #F3C9C3}
  .msg.ok{background:#F3F8E4;color:#3C4A12;border:1px solid #DCE8B6}
  .foot{margin-top:18px;padding-top:14px;border-top:1px solid #EDE6DD;font-size:12px;color:#7C6D62;
    display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .foot b{color:#3D2B1F;font-weight:600}
  @media (max-width:520px){.card{padding:24px 20px 20px}.word{font-size:21px}}
</style>
</head>
<body>
<div id="splash" role="status" aria-live="polite">
  <div class="splash-inner">
    ${LOCKUP}
    <div class="splash-rule"><i></i></div>
    <div class="splash-note">Starting local gateway</div>
  </div>
</div>

<main class="card" id="card">
  <div class="head">
    <span class="lockup" aria-hidden="true">
      <span class="bars"><i></i><i></i><i></i><i></i></span>
      <span class="word">NIKA Hub<sup>™</sup></span>
    </span>
    <span class="ver">${esc(version)}</span>
  </div>
  <h1>${esc(title)}</h1>
  <p class="lead">${esc(lead)}</p>
  <p class="msg" id="msg" role="alert"></p>
  <form id="form" autocomplete="on" novalidate>
    ${isSetup ? `<div class="field">
      <label for="user">Owner name</label>
      <input id="user" name="username" type="text" value="${esc(username || 'owner')}" autocomplete="username" spellcheck="false" required>
    </div>` : `<div class="field">
      <label for="user">Owner</label>
      <input id="user" name="username" type="text" value="${esc(username)}" autocomplete="username" spellcheck="false" required>
    </div>`}
    <div class="field">
      <label for="pass">Password</label>
      <input id="pass" name="password" type="password" autocomplete="${isSetup ? 'new-password' : 'current-password'}" required ${isSetup ? '' : 'autofocus'}>
      ${isSetup ? `<div class="hint">At least ${esc(o.min_password || 8)} characters. Stored salted and hashed (scrypt) in this Hub's own database.</div>` : ''}
    </div>
    ${isSetup ? `<div class="field">
      <label for="pass2">Repeat password</label>
      <input id="pass2" name="password2" type="password" autocomplete="new-password" required>
    </div>` : ''}
    <button type="submit" id="submit">${isSetup ? 'Create account and open NIKA Hub' : 'Sign in'}</button>
  </form>
  <div class="foot">
    <span>Local account · <b>no cloud sign-in</b></span>
    <span>Works offline</span>
  </div>
</main>

<script nonce="${nonce}">
(function(){
  var MODE=${JSON.stringify(mode)};
  var LOCK_FOR=${Number(o.locked_for_seconds) || 0};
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

  var lockedUntil=0;
  function lock(seconds){
    if(!seconds)return;
    lockedUntil=Date.now()+seconds*1000;
    submit.disabled=true;
    var tick=function(){
      var left=Math.ceil((lockedUntil-Date.now())/1000);
      if(left<=0){submit.disabled=false;submit.textContent=${JSON.stringify(isSetup ? 'Create account and open NIKA Hub' : 'Sign in')};return;}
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
      if(password.length<${Number(o.min_password) || 8}){show('err','Password must be at least ${Number(o.min_password) || 8} characters.');pass.focus();return;}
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
      if(res.ok&&res.j&&res.j.ok){submit.textContent='Opening NIKA Hub…';location.replace('/');return;}
      var e=(res.j&&res.j.error)||{};
      show('err',e.message||'Could not sign in.');
      submit.disabled=false;
      submit.textContent=${JSON.stringify(isSetup ? 'Create account and open NIKA Hub' : 'Sign in')};
      pass.value='';if(pass2)pass2.value='';pass.focus();
      if(e.code==='locked')lock(e.retry_after||60);
    }).catch(function(){
      show('err','The Hub core is not answering. Wait a moment and try again.');
      submit.disabled=false;
      submit.textContent=${JSON.stringify(isSetup ? 'Create account and open NIKA Hub' : 'Sign in')};
    });
  });
})();
</script>
</body>
</html>`;
}

module.exports = { render };
