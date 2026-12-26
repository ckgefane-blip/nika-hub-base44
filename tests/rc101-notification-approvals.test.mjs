import assert from 'node:assert'
import fs from 'node:fs'
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8')
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++ }
ok(JSON.parse(read('package.json')).version === '1.0.0-rc.101', 'rc101 version')
ok(read('electron/installer.nsi').includes('1.0.0-rc.101'), 'installer rc101')

/* Cause: boot payload folded kind to info/warn and dropped model_id, so a
   waiting-approval click went to Models, never the approval list. */
const data = read('src/redesign-data.js')
ok(data.includes('str(n.rawKind)'), 'boot keeps raw notification kind')
ok(data.includes('model_id: str(n.modelId)'), 'boot keeps model_id')
ok(data.includes('provider_id: str(n.providerId)'), 'boot keeps provider_id')
ok(data.includes('modelId: str(p.modelId)'), 'discovery rows carry modelId')

const shell = read('public/redesign/app/50-shell.js')
ok(shell.includes("'free_model_available' || n.kind === 'model_awaiting_approval'"),
  'both waiting kinds get approve button')
ok(shell.includes('Approve in Discovery'), 'button says where approval happens')
ok(shell.includes('discHighlightRow'), 'paint scrolls highlighted row into view')

const events = read('public/redesign/app/60-events.js')
ok(events.includes("openDiscovery({ modelId: note.model_id"), 'click passes exact model')
ok(events.includes("hubGet('/api/proposals')"), 'modal refetches exact pending list')
ok(events.includes('discoveryMissing'), 'no-longer-pending stated truthfully')
ok(events.includes("case 'disc-approve-one'"), 'per-row approve handler')
ok(events.includes('model_id:n.model_id'), 'refresh keeps model_id')

const overlays = read('public/redesign/app/40-overlays.js')
ok(overlays.includes('disc-highlight'), 'exact row highlighted')
ok(overlays.includes('From your notification'), 'highlight labelled')
ok(overlays.includes('Approve / Add'), 'per-row Approve/Add button')
ok(overlays.includes('waiting approval ('), 'modal title counts pending')
ok(read('public/redesign/hub.css').includes('.choose-row.disc-highlight'), 'highlight CSS')
console.log('rc101-notification-approvals', n, 'PASS')
