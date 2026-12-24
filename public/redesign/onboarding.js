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
    logo.width = 148
    logo.height = 25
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

  /* "Getting started" in the sidebar: the shell repaints on every navigation,
     so the entry is re-attached whenever it disappears. */
  function ensureEntry() {
    var foot = document.querySelector('.side-foot')
    if (!foot || foot.querySelector('[data-nika-tour]')) return
    var btn = el('button', 'nika-tour-entry')
    btn.type = 'button'
    btn.setAttribute('data-nika-tour', '1')
    btn.setAttribute('title', 'Open the guided tour again')
    btn.appendChild(el('span', 'dot'))
    btn.appendChild(el('span', null, 'Getting started'))
    btn.addEventListener('click', open)
    foot.insertBefore(btn, foot.firstChild)
  }

  function watchShell() {
    ensureEntry()
    if (typeof MutationObserver !== 'function') return
    var queued = false
    var mo = new MutationObserver(function () {
      if (queued) return
      queued = true
      requestAnimationFrame(function () { queued = false; ensureEntry() })
    })
    mo.observe(document.body, { childList: true, subtree: true })
  }

  /* Sign out: the account menu's control, handled here because the local
     session — not the interface — is what has to end. */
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
    watchShell()
    if (!state.completed) setTimeout(open, 600)
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot)
  else boot()
})()
