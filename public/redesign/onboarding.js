/* ---- onboarding.js — first-run tour, "Getting started", sign out ----------
   The tour introduces the Hub once, after the owner's first sign-in, and can
   be skipped. Skipping marks it done (it must not reappear on the next
   launch), and "Getting started" in the sidebar reopens it whenever the owner
   wants it. Every call goes to this Hub's own /api/onboarding endpoints. */
(function () {
  'use strict'

  var state = window.__HUB_ONBOARDING__ || { completed: true, steps: [] }
  var steps = Array.isArray(state.steps) ? state.steps : []
  var index = 0

  function el(tag, cls, text) {
    var n = document.createElement(tag)
    if (cls) n.className = cls
    if (text != null) n.textContent = text
    return n
  }

  function lockup() {
    var wrap = el('span', 'nika-tour-head')
    /* the shipped reversed logo (white wordmark, teal bars) on Hub Navy —
       never retyped or recoloured, per the brand book */
    var logo = el('img', 'nika-tour-logo')
    logo.src = '/logo-dark.png'
    logo.alt = 'NIKA Hub'
    logo.width = 190
    logo.height = 31
    wrap.appendChild(logo)
    wrap.appendChild(el('span', 'nika-tour-tag', 'Getting started'))
    return wrap
  }

  function persist(done) {
    return fetch('/api/onboarding/complete', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: !!done }),
    }).then(function (r) { return r.json() }).catch(function () { return {} })
  }

  var scrim = null

  function close(done) {
    if (scrim && scrim.parentNode) scrim.parentNode.removeChild(scrim)
    scrim = null
    document.removeEventListener('keydown', onKey, true)
    if (done) persist(true)
  }

  function onKey(e) {
    if (!scrim) return
    if (e.key === 'Escape') { e.preventDefault(); close(true) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
  }

  function go(delta) {
    var next = index + delta
    if (next < 0) next = 0
    if (next >= steps.length) { close(true); return }
    index = next
    paintStep()
  }

  var bodyEl = null
  var dotsEl = null
  var backBtn = null
  var nextBtn = null

  function paintStep() {
    var step = steps[index] || { title: '', body: '' }
    bodyEl.innerHTML = ''
    bodyEl.appendChild(el('p', 'nika-tour-step', 'Step ' + (index + 1) + ' of ' + steps.length))
    bodyEl.appendChild(el('h2', null, step.title))
    bodyEl.appendChild(el('p', 'nika-tour-text', step.body))
    dotsEl.innerHTML = ''
    for (var i = 0; i < steps.length; i++) dotsEl.appendChild(el('i', i === index ? 'on' : ''))
    backBtn.style.visibility = index === 0 ? 'hidden' : 'visible'
    nextBtn.textContent = index === steps.length - 1 ? 'Finish' : 'Next'
  }

  function open() {
    if (scrim || !steps.length) return
    index = 0
    scrim = el('div', 'nika-tour-scrim')
    scrim.setAttribute('role', 'dialog')
    scrim.setAttribute('aria-modal', 'true')
    scrim.setAttribute('aria-label', 'Getting started with NIKA Hub')

    var card = el('div', 'nika-tour')
    card.appendChild(lockup())
    bodyEl = el('div', 'nika-tour-body')
    dotsEl = el('div', 'nika-tour-dots')
    bodyEl.appendChild(dotsEl)
    card.appendChild(bodyEl)

    var foot = el('div', 'nika-tour-foot')
    backBtn = el('button', 'nika-btn nika-btn-ghost', 'Back')
    backBtn.type = 'button'
    backBtn.addEventListener('click', function () { go(-1) })
    var skip = el('button', 'nika-btn nika-btn-link', 'Skip for now')
    skip.type = 'button'
    skip.addEventListener('click', function () { close(true) })
    nextBtn = el('button', 'nika-btn', 'Next')
    nextBtn.type = 'button'
    nextBtn.addEventListener('click', function () { go(1) })
    foot.appendChild(backBtn)
    foot.appendChild(skip)
    foot.appendChild(el('span', 'spacer'))
    foot.appendChild(nextBtn)
    card.appendChild(foot)

    scrim.appendChild(card)
    scrim.addEventListener('click', function (e) { if (e.target === scrim) close(true) })
    document.body.appendChild(scrim)
    document.addEventListener('keydown', onKey, true)
    paintStep()
    nextBtn.focus()
  }

  window.NikaOnboarding = { open: open, close: close }

  /* "Getting started" lives in the account menu (data-act="open-tour"), which
     the shell owns; the tour is opened from there, never injected into the
     sidebar. */

  /* Sign out: the account menu's control, handled here because the local
     session — not the interface — is what has to end. */
  function b64uToBuf(s){s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';var bin=atob(s),b=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);return b.buffer;}
  function bufToB64u(buf){var b=new Uint8Array(buf),s='';for(var i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
  /* Windows Hello unlock: optional, local passkey. Enable registers a
     platform credential (private key stays in Windows Hello); disable
     removes the stored public key. Password sign-in always remains. */
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-act="biometric-toggle"]') : null
    if (!btn) return
    e.preventDefault()
    btn.disabled = true
    fetch('/api/auth/biometric/status', { credentials: 'same-origin' })
      .then(function (r) { return r.json() })
      .then(function (st) {
        if (st && st.available) {
          if (!window.confirm('Disable Windows Hello unlock? Your password keeps working.')) { btn.disabled = false; return null }
          return fetch('/api/auth/biometric/remove', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' })
            .then(function () { window.alert('Windows Hello unlock disabled.') })
        }
        if (!window.PublicKeyCredential) throw new Error('This device/browser does not support Windows Hello passkeys here. Open NIKA Hub in its app window.')
        return fetch('/api/auth/biometric/register/options', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' })
          .then(function (r) { return r.json() })
          .then(function (o) {
            if (!o || !o.challenge) throw new Error((o && o.error && o.error.message) || 'Could not start registration.')
            o.challenge = b64uToBuf(o.challenge)
            o.user.id = b64uToBuf(o.user.id)
            o.excludeCredentials = (o.excludeCredentials || []).map(function (c) { return { type: c.type, id: b64uToBuf(c.id) } })
            return navigator.credentials.create({ publicKey: o })
          })
          .then(function (cred) {
            return fetch('/api/auth/biometric/register', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ response: { id: cred.id,
                clientDataJSON: bufToB64u(cred.response.clientDataJSON),
                attestationObject: bufToB64u(cred.response.attestationObject),
                transports: cred.response.getTransports ? cred.response.getTransports() : [] } }) })
          })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || 'Registration failed.'); return j }) })
          .then(function () { window.alert('Windows Hello unlock enabled. Next sign-in, use "Unlock with Windows Hello" — your password still works too.') })
      })
      .catch(function (err) { window.alert((err && err.message) || 'Windows Hello setup failed. Your password is unchanged.') })
      .then(function () { btn.disabled = false })
  }, false)

  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-act="sign-out"]') : null
    if (!btn) return
    e.preventDefault()
    btn.disabled = true
    fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' })
      .catch(function () {})
      .then(function () { location.replace('/') })
  }, false)

  function boot() {
    if (!state.completed) setTimeout(open, 600)
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot)
  else boot()
})()
