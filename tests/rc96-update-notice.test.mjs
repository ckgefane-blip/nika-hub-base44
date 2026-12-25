import assert from 'node:assert'
import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8')
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++ }
const pkg = JSON.parse(read('package.json'))
ok(pkg.version === '1.0.0-rc.100', 'rc96 version')
ok(read('electron/installer.nsi').includes('1.0.0-rc.100'), 'installer rc96')

/* Functional: installed-version update notice auto-vanishes, newer stays. */
const { DatabaseSync } = require('node:sqlite')
const db = new DatabaseSync(':memory:')
const HUB2 = require('../src/hub2.js')
db.exec(`CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE alerts(id TEXT, kind TEXT, message TEXT, at TEXT, acknowledged INTEGER DEFAULT 0);
CREATE TABLE hub_notifications(id TEXT PRIMARY KEY, kind TEXT, title TEXT, desc TEXT,
 model_id TEXT, provider_id TEXT, page TEXT, read INTEGER NOT NULL DEFAULT 0,
 dismissed INTEGER NOT NULL DEFAULT 0, dedupe_key TEXT UNIQUE, at TEXT, read_at TEXT)`)
HUB2.notify(db, { kind: 'update_available', title: 'Update available: 1.0.0-rc.95', dedupe_key: 'update:1.0.0-rc.95' })
HUB2.notify(db, { kind: 'update_available', title: 'Update available: 1.0.0-rc.101', dedupe_key: 'update:1.0.0-rc.101' })
HUB2.notify(db, { kind: 'info', title: 'Other notice', dedupe_key: 'x:1' })
let list = HUB2.notifications(db, 50, '1.0.0-rc.96')
ok(!list.some((x) => x.title.includes('rc.95')), 'installed rc95 notice auto-vanished')
ok(list.some((x) => x.title.includes('rc.101')), 'newer rc101 notice kept')
ok(list.some((x) => x.title === 'Other notice'), 'other notices untouched')
ok(HUB2.versionCmp('1.0.0-rc.100', '1.0.0-rc.99') > 0, 'rc100 > rc99 numeric')
list = HUB2.notifications(db, 50, '1.0.0-rc.101')
ok(!list.some((x) => x.kind === 'update_available'), 'notice vanishes once that version installed')

const server = read('src/server.js'), views = read('public/redesign/app/10-views-core.js')
const events = read('public/redesign/app/60-events.js'), main = read('electron/main.js')
ok(server.includes('clearInstalledUpdateNotifications(db,APP_VERSION)'), 'update check clears installed notice')
ok(views.includes('termsApprovePanelHtml()'), 'approve panel on Providers page')
ok(views.includes('Approve providers for internal material'), 'approve panel title visible')
ok(views.includes("data-act=\"terms-approve\""), 'per-provider approve button')
ok(views.includes('rows.slice(0, ui.modelsLimit || 100)'), 'models render capped')
ok(events.includes("case 'models-more'"), 'show more handler')
ok(events.includes('autoPollBusy'), '15s poll in-flight guard')
ok(server.includes('setImmediate'), 'health probe yields main process')
ok(main.includes("win.on('unresponsive'"), 'unresponsive watchdog')
ok(main.includes('Reload window'), 'watchdog reload option')
ok(!main.includes('fs.writeFileSync(stateFile()'), 'no sync window-state write')
ok((main.match(/AbortSignal\.timeout/g) || []).length >= 5, 'main fetches timed out')
console.log(`rc96-update-notice ${n} PASS`)
