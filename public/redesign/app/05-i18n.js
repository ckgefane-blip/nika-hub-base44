'use strict'

var HubI18n = (function () {
  var data = window.__HUB_I18N__ || { exact: {}, patterns: [] }
  var EXACT = data.exact || {}
  var RU_TITLE = 'NIKA Hub — частный ИИ-шлюз для NIKA Studio'
  var RU_DESCRIPTION = 'NIKA Hub — частный шлюз для NIKA Studio: единая надёжная точка доступа к ИИ-моделям с измеряемыми квотами, подтверждёнными данными и одобрением владельца.'

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  function compile(source, target) {
    var parts = source.split(/\{\{(\d+)\}\}/)
    var order = []
    var regex = '^'
    for (var i = 0; i < parts.length; i += 1) {
      if (i % 2 === 0) regex += escapeRegExp(parts[i])
      else {
        order.push(Number(parts[i]))
        regex += '([\\s\\S]*?)'
      }
    }
    return { regex: new RegExp(regex + '$'), prefixRegex: new RegExp(regex), firstLiteral: parts[0], order: order, target: target }
  }

  var PATTERNS = (data.patterns || []).map(function (entry) { return compile(entry.source, entry.target) })
  PATTERNS.sort(function (a, b) { return b.target.length - a.target.length })

  function fill(pattern, match, depth) {
    var values = {}
    pattern.order.forEach(function (placeholder, index) {
      if (!(placeholder in values)) values[placeholder] = translate(match[index + 1] || '', (depth || 0) + 1)
    })
    return pattern.target.replace(/\{\{(\d+)\}\}/g, function (_, index) { return values[Number(index)] || '' })
  }

  function startsAlnum(value) { return /^[A-Za-z0-9]/.test(value) }
  function endsAlnum(value) { return /[A-Za-z0-9]$/.test(value) }
  var SEGMENT_INDEX = new Map()
  function indexSegment(entry, anchor) {
    if (!anchor) return
    var list = SEGMENT_INDEX.get(anchor)
    if (!list) { list = []; SEGMENT_INDEX.set(anchor, list) }
    list.push(entry)
  }
  Object.keys(EXACT).forEach(function (source) {
    if (source.length >= 2) indexSegment({ kind: 'exact', source: source, target: EXACT[source] }, source[0])
  })
  PATTERNS.forEach(function (pattern) {
    if (pattern.firstLiteral && pattern.firstLiteral.length >= 2) indexSegment({ kind: 'pattern', source: pattern.firstLiteral, pattern: pattern }, pattern.firstLiteral[0])
  })
  SEGMENT_INDEX.forEach(function (list) { list.sort(function (a, b) { return b.source.length - a.source.length }) })

  function translateBySegments(body, depth) {
    var output = ''
    var index = 0
    var changed = false
    while (index < body.length) {
      var candidates = SEGMENT_INDEX.get(body[index]) || []
      var consumed = 0
      var replacement = ''
      for (var c = 0; c < candidates.length; c += 1) {
        var entry = candidates[c]
        if (startsAlnum(entry.source) && index > 0 && /[A-Za-z0-9]/.test(body[index - 1])) continue
        if (entry.kind === 'exact') {
          if (!body.startsWith(entry.source, index)) continue
          var exactEnd = index + entry.source.length
          if (endsAlnum(entry.source) && exactEnd < body.length && /[A-Za-z0-9]/.test(body[exactEnd])) continue
          if (entry.source.length > consumed) { consumed = entry.source.length; replacement = entry.target }
        } else {
          var match = entry.pattern.prefixRegex.exec(body.slice(index))
          if (!match) continue
          var length = match[0].length
          if (!length) continue
          var end = index + length
          if (endsAlnum(match[0]) && end < body.length && /[A-Za-z0-9]/.test(body[end])) continue
          if (length > consumed) { consumed = length; replacement = fill(entry.pattern, match, depth) }
        }
      }
      if (consumed > 0) {
        output += replacement
        index += consumed
        changed = true
      } else {
        output += body[index]
        index += 1
      }
    }
    return changed ? output : body
  }

  function translate(raw, depth) {
    if (!raw || !/[A-Za-z]/.test(raw)) return raw
    depth = depth || 0
    var leading = (raw.match(/^\s*/) || [''])[0]
    var trailing = (raw.match(/\s*$/) || [''])[0]
    var body = raw.slice(leading.length, raw.length - trailing.length)
    if (!body) return raw
    var normalized = body.replace(/\s+/g, ' ')
    if (Object.prototype.hasOwnProperty.call(EXACT, normalized)) return leading + EXACT[normalized] + trailing
    for (var i = 0; i < PATTERNS.length; i += 1) {
      var match = PATTERNS[i].regex.exec(normalized)
      if (match) return leading + fill(PATTERNS[i], match, depth) + trailing
    }
    if (depth >= 3) return raw
    var segmented = translateBySegments(normalized, depth)
    return segmented === normalized ? raw : leading + segmented + trailing
  }

  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, CODE: 1, PRE: 1, KBD: 1, SAMP: 1, TEXTAREA: 1 }
  var ATTRS = ['aria-label', 'aria-description', 'aria-valuetext', 'title', 'placeholder', 'alt', 'data-tip']
  var active = false
  var observer = null
  var headObserver = null
  var originalTitle = null
  var originalLang = null
  var originalDescription = null
  var translatedTexts = new Set()
  var originalText = new WeakMap()
  var lastText = new WeakMap()
  var translatedAttrs = new Map()

  function isSkipped(el) {
    if (!el) return false
    if (SKIP_TAGS[el.tagName]) return true
    if (el.closest && el.closest('code, pre, kbd, samp, textarea, script, style, noscript, [translate="no"], [data-no-i18n]')) return true
    if (el.closest && el.closest('[contenteditable="true"]')) return true
    return false
  }

  function translateTextNode(node) {
    if (!node || node.nodeType !== 3) return
    if (isSkipped(node.parentElement)) return
    var value = node.nodeValue || ''
    var next = translate(value)
    if (next === value) return
    var last = lastText.get(node)
    if (last === undefined || value !== last) {
      originalText.set(node, value)
      translatedTexts.add(node)
    }
    lastText.set(node, next)
    node.nodeValue = next
  }

  function translateAttribute(el, name) {
    if (ATTRS.indexOf(name) === -1) return
    if (isSkipped(el)) return
    var value = el.getAttribute(name)
    if (value == null) return
    var next = translate(value)
    if (next === value) return
    var record = translatedAttrs.get(el)
    if (!record) {
      record = { original: new Map(), last: new Map() }
      translatedAttrs.set(el, record)
    }
    var last = record.last.get(name)
    if (last === undefined || value !== last) record.original.set(name, value)
    record.last.set(name, next)
    el.setAttribute(name, next)
  }

  function translateTree(root) {
    if (!root) return
    if (root.nodeType === 3) {
      translateTextNode(root)
      return
    }
    if (root.nodeType !== 1 && root.nodeType !== 11) return
    if (root.nodeType === 1) {
      if (isSkipped(root)) return
      ATTRS.forEach(function (name) { translateAttribute(root, name) })
    }
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    var current = walker.nextNode()
    while (current) {
      if (current.nodeType === 3) translateTextNode(current)
      else {
        var el = current
        if (!isSkipped(el)) ATTRS.forEach(function (name) { translateAttribute(el, name) })
      }
      current = walker.nextNode()
    }
  }

  function translateTitle() {
    var title = document.title || ''
    var sep = ' — '
    var at = title.indexOf(sep)
    if (at > 0) {
      var head = title.slice(0, at)
      var rest = title.slice(at + sep.length)
      var translated = translate(rest)
      if (translated !== rest) {
        document.title = head + sep + translated
        return
      }
    }
    var next = translate(title)
    if (next !== title) document.title = next
  }

  function prune() {
    translatedTexts.forEach(function (node) {
      if (!node.isConnected) translatedTexts.delete(node)
    })
    translatedAttrs.forEach(function (_, el) {
      if (!el.isConnected) translatedAttrs.delete(el)
    })
  }

  function restoreEnglish() {
    if (observer) observer.disconnect()
    observer = null
    if (headObserver) headObserver.disconnect()
    headObserver = null
    translatedTexts.forEach(function (node) {
      var original = originalText.get(node)
      if (original !== undefined && node.isConnected) node.nodeValue = original
    })
    translatedTexts = new Set()
    translatedAttrs.forEach(function (record, el) {
      if (!el.isConnected) return
      record.original.forEach(function (value, name) { el.setAttribute(name, value) })
    })
    translatedAttrs = new Map()
    if (originalTitle !== null) {
      document.title = originalTitle
      originalTitle = null
    }
    var meta = document.querySelector('meta[name="description"]')
    if (meta && originalDescription !== null) {
      meta.setAttribute('content', originalDescription)
      originalDescription = null
    }
    if (originalLang !== null) {
      document.documentElement.lang = originalLang
      originalLang = null
    }
  }

  function handleMutations(mutations) {
    if (!active) return
    for (var i = 0; i < mutations.length; i += 1) {
      var mutation = mutations[i]
      if (mutation.type === 'characterData') translateTextNode(mutation.target)
      else if (mutation.type === 'attributes' && mutation.attributeName) translateAttribute(mutation.target, mutation.attributeName)
      else if (mutation.type === 'childList') mutation.addedNodes.forEach(translateTree)
    }
  }

  function apply(language) {
    var shouldTranslate = language === 'Русский' || language === 'ru' || language === 'ru-RU'
    if (!shouldTranslate) {
      if (active) {
        active = false
        restoreEnglish()
      }
      return
    }
    if (!active) {
      active = true
      originalTitle = document.title
      originalLang = document.documentElement.lang || 'en'
      var meta = document.querySelector('meta[name="description"]')
      if (meta) originalDescription = meta.getAttribute('content') || ''
      document.documentElement.lang = 'ru'
      if (meta) {
        var translatedDescription = translate(meta.getAttribute('content') || '')
        meta.setAttribute('content', translatedDescription !== (meta.getAttribute('content') || '') ? translatedDescription : RU_DESCRIPTION)
      }
    }
    if (document.body) translateTree(document.body)
    translateTitle()
    if (document.title === originalTitle && active) {
      var current = document.title || ''
      var sep = ' — '
      var at = current.indexOf(sep)
      if (at > 0 && translate(current.slice(at + sep.length)) === current.slice(at + sep.length)) document.title = RU_TITLE
    }
    prune()
    if (!observer && document.body) {
      observer = new MutationObserver(handleMutations)
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ATTRS,
      })
    }
    if (!headObserver && document.head) {
      headObserver = new MutationObserver(function () {
        if (active) translateTitle()
      })
      headObserver.observe(document.head, { subtree: true, childList: true, characterData: true })
    }
  }

  return { apply: apply, translate: translate }
})()
