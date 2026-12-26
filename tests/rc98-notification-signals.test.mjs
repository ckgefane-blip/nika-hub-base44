import assert from 'node:assert'
import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8')
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++ }
const pkg = JSON.parse(read('package.json'))
ok(pkg.version === '1.0.0-rc.103', 'rc98 version')
ok(read('electron/installer.nsi').includes('1.0.0-rc.103'), 'installer rc98')

/* Functional: notification signals are acted on / waiting / logged truthfully. */
const { DatabaseSync } = require('node:sqlite')
const db = new DatabaseSync(':memory:')
const HUB2 = require('../src/hub2.js')
db.exec(`CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE alerts(id TEXT, kind TEXT, message TEXT, at TEXT, acknowledged INTEGER DEFAULT 0);
CREATE TABLE provider_keys(id TEXT, provider_id TEXT, enabled INTEGER, cooldown_until TEXT);
CREATE TABLE hub_notifications(id TEXT PRIMARY KEY, kind TEXT, title TEXT, desc TEXT,
 model_id TEXT, provider_id TEXT, page TEXT, read INTEGER NOT NULL DEFAULT 0,
 dismissed INTEGER NOT NULL DEFAULT 0, dedupe_key TEXT UNIQUE, at TEXT, read_at TEXT)`)
const set = (k, v) => db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(k, JSON.stringify(v))

// model_live with green health = acted; without proof = logged only
set('model_health', { 'prov/live': { status: 'green', proof: 'inference' } })
HUB2.notify(db, { kind: 'model_live', title: 'live is live again', model_id: 'prov/live', dedupe_key: 'h:1' })
HUB2.notify(db, { kind: 'model_live', title: 'other is live again', model_id: 'prov/other', dedupe_key: 'h:2' })
// model_vanished auto-benches via cooldown (real routing auto-use)
HUB2.notify(db, { kind: 'model_vanished', desc: 'prov/gone is no longer listed by its provider, so Hub paused it.', dedupe_key: 'v:1' })
const cds = JSON.parse(db.prepare("SELECT v FROM settings WHERE k='model_cooldowns'").get().v)
ok(cds['prov/gone'] && cds['prov/gone'].until > Date.now(), 'vanished model benched in cooldowns')
// consent gates never auto-apply
HUB2.notify(db, { kind: 'free_model_available', title: 'New free model available: x', dedupe_key: 'f:1' })
HUB2.notify(db, { kind: 'update_available', title: 'Update available: 1.0.0-rc.104', dedupe_key: 'update:1.0.0-rc.104' })
// advisory/catalog logged, expiry acted (draw earliest-expiry first)
HUB2.notify(db, { kind: 'brain', title: 'Approve Groq?', dedupe_key: 'b:1' })
HUB2.notify(db, { kind: 'official_page_changed', title: 'page changed', dedupe_key: 'p:1' })
HUB2.notify(db, { kind: 'expiry', title: 'pool expires', dedupe_key: 'e:1' })
// quota signal: active provider cooldown surfaces as acted notice
db.prepare('INSERT INTO provider_keys VALUES(?,?,1,?)')
  .run('k1', 'openrouter', new Date(Date.now() + 3600e3).toISOString())

const list = HUB2.notifications(db, 50, '1.0.0-rc.103')
const by = (k, t) => list.find((x) => x.kind === k && (!t || x.title.includes(t)))
ok(by('model_live', 'live is').action_state === 'acted', 'green live = acted')
ok(by('model_live', 'other is').action_state === 'logged', 'unproven live = logged, not claimed acted')
ok(by('model_vanished').action_state === 'acted', 'vanished = acted')
ok(by('free_model_available').action_state === 'waiting', 'free model waits for owner Add')
ok(by('update_available').action_state === 'waiting', 'update waits for owner click')
ok(by('brain').action_state === 'logged', 'brain advisory = logged')
ok(by('official_page_changed').action_state === 'logged', 'page change = logged for re-verify')
ok(by('expiry').action_state === 'acted', 'expiry = acted (draw-first)')
ok(by('rate_limited') && by('rate_limited').action_state === 'acted', 'cooldown surfaces as acted rate-limit notice')
ok(list.every((x) => x.action_detail), 'every notice explains what Hub did')
const sum = HUB2.notificationActionSummary(db)
ok(sum.acted >= 4 && sum.waiting === 2 && sum.logged >= 3, 'summary counts acted/waiting/logged')
ok(HUB2.brainSensors(db, { approvedModels: () => [] }).notificationSignals.acted === sum.acted,
  'Brain sensors carry notification signal counts')
// dedupe: quota sync does not duplicate
const before = list.filter((x) => x.kind === 'rate_limited').length
HUB2.notifications(db, 50, '1.0.0-rc.103')
ok(HUB2.notifications(db, 50, '1.0.0-rc.103')
  .filter((x) => x.kind === 'rate_limited').length === before, 'rate-limit notice deduped')

const shell = read('public/redesign/app/50-shell.js')
ok(shell.includes('noteActionHtml'), 'panel renders action chip')
ok(shell.includes('Waiting for you') && shell.includes('Acted'), 'chip labels truthful')
ok(read('public/redesign/app/60-events.js').includes('action_state'), 'events map action_state')
ok(read('src/redesign-data.js').includes('action_state'), 'redesign data carries action_state')
console.log('rc98-notification-signals', n, 'PASS')
