/* ---- 55-pagination.js — one page control for every record collection ------
   Every table and row list in the console shows at most PAGE_SIZE records at
   a time and carries the same footer: a record count, Previous, the current
   page and Next. It is one implementation for the whole application, applied
   after each paint, so a table added later is paginated without extra work.

   The views already read the whole loaded dataset and draw it in one pass, so
   paging is client-side over those records: no endpoint is called again on
   Next, and the records themselves are moved, never re-created — sorting,
   filtering, selection and every row action stay attached to their record.

   paint() rebuilds the view, which builds new nodes; a collection is therefore
   paginated afresh on page 1 after a search, a filter, a tab or a refresh, and
   the page can never point past the last record. */
(function (root, factory) {
  var api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  if (root) root.NikaPager = api
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict'

  var PAGE_SIZE = 10

  /* Record lists drawn as rows rather than table rows. Each entry names the
     element that stands for one record; the client list wraps its row in an
     item container, so the item is the record. */
  var LIST_SELECTORS = ['.prov-row', '.client-item', '.queue-row', '.incident-row']

  function pageCount(total, size) {
    var s = size || PAGE_SIZE
    return Math.max(1, Math.ceil((total || 0) / s))
  }

  function clampPage(page, total, size) {
    var p = Math.floor(Number(page) || 1)
    if (p < 1) p = 1
    var last = pageCount(total, size)
    return p > last ? last : p
  }

  /* The single source of truth for which records a page shows and what the
     footer says about them. Pure, so the rules are testable on their own. */
  function pageSlice(rows, page, size) {
    var s = size || PAGE_SIZE
    var list = rows || []
    var total = list.length
    var pages = pageCount(total, s)
    var p = clampPage(page, total, s)
    var start = (p - 1) * s
    var slice = list.slice(start, start + s)
    return {
      rows: slice,
      page: p,
      pages: pages,
      total: total,
      from: total ? start + 1 : 0,
      to: total ? start + slice.length : 0,
    }
  }

  function summary(from, to, total, noun) {
    var n = noun || 'records'
    return total ? 'Showing ' + from + '\u2013' + to + ' of ' + total + ' ' + n : 'No ' + n
  }

  function pageLabel(page, pages) {
    return 'Page ' + page + ' of ' + pages
  }

  /* "Provider list" -> "providers", so the count reads like the page it sits on. */
  function nounFor(el) {
    var host = el && el.closest ? el.closest('section[aria-label], .panel') : null
    var label = host && host.getAttribute ? host.getAttribute('aria-label') || '' : ''
    if (!label) {
      var h1 = document.querySelector ? document.querySelector('.content h1') : null
      label = h1 ? h1.textContent || '' : ''
    }
    var base = label.replace(/\s*(list|table|records?)$/i, '').trim().toLowerCase()
    if (!base) return 'records'
    return /s$/.test(base) ? base : base + 's'
  }

  var instances = typeof WeakMap === 'function' ? new WeakMap() : null

  function pagerEl(inst) {
    var wrap = document.createElement('div')
    wrap.className = 'pager'
    wrap.setAttribute('data-pager', '')
    wrap.setAttribute('aria-label', 'Pagination')
    wrap.innerHTML =
      '<span class="pager-info"></span>' +
      '<div class="pager-controls">' +
      '<button type="button" class="btn btn-sm" data-pager-prev>Previous</button>' +
      '<span class="pager-page"></span>' +
      '<button type="button" class="btn btn-sm" data-pager-next>Next</button>' +
      '</div>'
    wrap.querySelector('[data-pager-prev]').addEventListener('click', function () { go(inst, inst.page - 1) })
    wrap.querySelector('[data-pager-next]').addEventListener('click', function () { go(inst, inst.page + 1) })
    return wrap
  }

  function go(inst, page) {
    var next = clampPage(page, inst.items.length, PAGE_SIZE)
    if (next === inst.page) return
    inst.page = next
    render(inst)
  }

  function render(inst) {
    var slice = pageSlice(inst.items, inst.page, PAGE_SIZE)
    inst.page = slice.page
    var i
    if (inst.kind === 'table') {
      while (inst.container.firstChild) inst.container.removeChild(inst.container.firstChild)
      for (i = 0; i < slice.rows.length; i++) inst.container.appendChild(slice.rows[i])
    } else {
      for (i = 0; i < inst.items.length; i++) {
        if (inst.items[i].parentNode === inst.container) inst.container.removeChild(inst.items[i])
      }
      for (i = 0; i < slice.rows.length; i++) inst.container.insertBefore(slice.rows[i], inst.pager)
    }
    if (!inst.noun) inst.noun = nounFor(inst.kind === 'table' ? inst.container : inst.container)
    inst.pager.querySelector('.pager-info').textContent = summary(slice.from, slice.to, slice.total, inst.noun)
    inst.pager.querySelector('.pager-page').textContent = pageLabel(slice.page, slice.pages)
    inst.pager.querySelector('[data-pager-prev]').disabled = slice.page <= 1
    inst.pager.querySelector('[data-pager-next]').disabled = slice.page >= slice.pages
  }

  /* A table's body is its record list. A single placeholder row (the Hub's own
     "nothing here yet" cell) is not a record and is left alone. */
  function applyTable(table) {
    var tbody = table.tBodies && table.tBodies[0]
    if (!tbody || !instances || instances.has(tbody)) return
    var rows = Array.prototype.slice.call(tbody.rows)
    if (!rows.length) return
    if (rows.length === 1 && rows[0].cells.length === 1 && rows[0].cells[0].hasAttribute('colspan')) return
    var wrap = table.parentElement
    var inst = { kind: 'table', container: tbody, items: rows, page: 1 }
    instances.set(tbody, inst)
    inst.pager = pagerEl(inst)
    if (wrap && wrap.parentElement) wrap.parentElement.insertBefore(inst.pager, wrap.nextSibling)
    else if (wrap) wrap.appendChild(inst.pager)
    else return
    render(inst)
  }

  function applyList(first, selector) {
    var parent = first.parentElement
    if (!parent || !instances || instances.has(parent)) return
    var items = Array.prototype.slice.call(parent.children).filter(function (el) {
      return el.matches ? el.matches(selector) : false
    })
    if (!items.length) return
    var inst = { kind: 'list', container: parent, items: items, page: 1 }
    instances.set(parent, inst)
    inst.pager = pagerEl(inst)
    var last = items[items.length - 1]
    parent.insertBefore(inst.pager, last.nextSibling)
    render(inst)
  }

  function mount(root) {
    if (!root || !root.querySelectorAll) return
    var tables = root.querySelectorAll('.table-wrap table')
    for (var i = 0; i < tables.length; i++) applyTable(tables[i])
    for (var s = 0; s < LIST_SELECTORS.length; s++) {
      var selector = LIST_SELECTORS[s]
      var items = root.querySelectorAll(selector)
      for (var j = 0; j < items.length; j++) applyList(items[j], selector)
    }
  }

  return {
    PAGE_SIZE: PAGE_SIZE,
    LIST_SELECTORS: LIST_SELECTORS,
    pageCount: pageCount,
    clampPage: clampPage,
    pageSlice: pageSlice,
    summary: summary,
    pageLabel: pageLabel,
    mount: mount,
  }
})
