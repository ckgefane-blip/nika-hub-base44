/* ---- 56-style-apply.js — declarations without inline styles ----------------
   The console is served with `style-src 'self'` and no 'unsafe-inline', so a
   style attribute in markup is blocked by the browser. Views therefore
   carry their declarations in a `data-s` attribute and this module applies
   them through the CSSOM (element.style.setProperty), which the policy allows
   because it is trusted application code, not parsed markup.

   The declarations are validated rather than trusted blindly: only the
   properties the interface itself sets are applied, and a url() may only point
   at this origin or at an inline image — the two ways CSS is used to exfiltrate
   data are therefore closed off, which is what makes removing 'unsafe-inline'
   a real improvement instead of a header change. */
(function (root, factory) {
  var api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  if (root) root.NikaStyle = api
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { api.mount() })
    else api.mount()
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict'

  /* Every property the console's own views declare. Anything else is dropped. */
  var PROPS = (
    'align-items background border border-radius border-top color cursor display flex ' +
    'flex-direction flex-wrap font-size font-weight gap grid-column grid-template-columns ' +
    'height justify-content left margin margin-bottom margin-left margin-right margin-top ' +
    'max-width min-width opacity overflow padding padding-bottom padding-left padding-right ' +
    'padding-top position right text-align top white-space width'
  ).split(' ')

  var ALLOWED = {}
  for (var i = 0; i < PROPS.length; i++) ALLOWED[PROPS[i]] = true

  /* A url() may point at this origin (an absolute path) or carry an inline
     data:image — never at another host. */
  function safeValue(value) {
    if (/expression\s*\(|javascript:|@import/i.test(value)) return false
    var m = /url\(\s*['"]?([^'")]*)/gi, u
    while ((u = m.exec(value))) {
      var target = u[1].trim()
      if (/^data:image\//i.test(target)) continue
      if (target.charAt(0) !== '/' || target.charAt(1) === '/') return false
    }
    return true
  }

  /* Declarations are separated by ';', but a ';' also occurs inside a value:
     an inline image is `url(data:image/svg+xml;base64,…)`. Splitting on every
     one of them would leave `url(data:image/svg+xml`, which the browser then
     tries to load as an image and rejects. So only a ';' at the top level,
     outside quotes and parentheses, ends a declaration. */
  function splitDecls(spec) {
    var out = [], buf = '', quote = '', depth = 0
    for (var i = 0; i < spec.length; i++) {
      var ch = spec.charAt(i)
      if (quote) {
        if (ch === '\\') { buf += ch + spec.charAt(++i); continue }
        if (ch === quote) quote = ''
        buf += ch
        continue
      }
      if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue }
      if (ch === '(') depth++
      else if (ch === ')' && depth > 0) depth--
      if (ch === ';' && depth === 0) { out.push(buf); buf = ''; continue }
      buf += ch
    }
    out.push(buf)
    return out
  }

  /* Apply one element's declarations and drop the attribute, so a later pass
     never re-applies a stale value over a live one. */
  function apply(el) {
    if (!el || el.nodeType !== 1 || !el.getAttribute) return
    var spec = el.getAttribute('data-s')
    if (!spec) return
    el.removeAttribute('data-s')
    var decls = splitDecls(spec)
    for (var d = 0; d < decls.length; d++) {
      var at = decls[d].indexOf(':')
      if (at < 0) continue
      var prop = decls[d].slice(0, at).trim().toLowerCase()
      var value = decls[d].slice(at + 1).trim()
      if (!prop || !value) continue
      if (prop.indexOf('--') !== 0 && !ALLOWED[prop]) continue
      if (!safeValue(value)) continue
      el.style.setProperty(prop, value)
    }
  }

  function applyTree(node) {
    if (!node) return
    apply(node)
    if (!node.querySelectorAll) return
    var list = node.querySelectorAll('[data-s]')
    for (var n = 0; n < list.length; n++) apply(list[n])
  }

  /* Views are re-drawn whole; overlays, toasts and the context menu are added
     after the paint, so the observer is what keeps those covered. */
  var mounted = false
  function mount() {
    if (mounted || typeof document === 'undefined' || !document.body) return
    mounted = true
    applyTree(document.body)
    if (typeof MutationObserver !== 'function') return
    new MutationObserver(function (records) {
      for (var r = 0; r < records.length; r++) {
        var added = records[r].addedNodes
        for (var n = 0; n < added.length; n++) if (added[n].nodeType === 1) applyTree(added[n])
      }
    }).observe(document.body, { childList: true, subtree: true })
  }

  return { PROPS: PROPS, safeValue: safeValue, splitDecls: splitDecls, apply: apply, applyTree: applyTree, mount: mount }
})
