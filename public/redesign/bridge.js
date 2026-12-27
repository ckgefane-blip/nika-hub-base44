/* ---- bridge.js — real Hub wiring for the redesigned console -----------------
   The design ships as a self-contained interface; the records it draws come
   from the Hub itself (src/redesign.js builds them from the database). This
   file adds the calls back to the Hub's own /api endpoints for the actions
   whose behaviour must survive a reload. Everything else stays interface
   state and never claims to have changed anything on disk.

   Same-origin fetch: the console cookie the Hub already sets on this page is
   the whole authorisation story — no token is kept in the page. */
(function () {
  'use strict'

  function api(method, path, body) {
    return fetch(path, {
      method: method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).then(function (r) {
      return r.json().catch(function () { return {} }).then(function (j) {
        if (!r.ok) {
          throw new Error((j.error && j.error.message) || j.hint || ('Request failed (' + r.status + ')'))
        }
        return j
      })
    })
  }

  /* Exposed so further screens can call the Hub without re-implementing this. */
  window.NikaHubApi = api

  function failed(err) {
    try { toast('Not saved in the Hub', (err && err.message) || 'The Hub refused that request', 'err') } catch (e) {}
  }

  /* The failover switches show the Hub's stored settings, read once the page
     has painted. Until this answers they stay unset rather than guessing. */
  fetch('/api/settings', { credentials: 'same-origin' })
    .then(function (r) { return r.json() })
    .then(function (j) {
      var s = (j && j.settings) || j || {}
      var flag = function (v) { return v == null || v === '' ? null : String(v) === '1' }
      if (typeof window.__nikaPolicy === 'function') {
        window.__nikaPolicy({
          on429: flag(s.failover_on429),
          on5xx: flag(s.failover_on5xx),
          timeout: flag(s.failover_onTimeout),
        })
      }
    })
    .catch(function () {})

  /* Notification reads and the theme are the two interface actions with a real
     endpoint today; both are applied optimistically by the app, then persisted
     here. A refusal is surfaced instead of being swallowed. */
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null
    if (!el) return
    var act = el.dataset.act
    var id = el.dataset.id || ''
    if (act === 'mark-all-read') {
      api('POST', '/api/notifications/read', {}).catch(failed)
    } else if (act === 'note-open' && id) {
      api('POST', '/api/notifications/read', { id: id }).catch(failed)
    } else if (act === 'brain-toggle') {
      var enable = el.dataset.enabled !== '1'
      api('POST', '/api/brain/enabled', { enabled: enable })
        .then(function () { window.location.reload() })
        .catch(failed)
    } else if (act === 'set-theme' && el.dataset.value) {
      api('POST', '/api/settings', { theme: el.dataset.value }).catch(failed)
    }
  }, false)
})()
