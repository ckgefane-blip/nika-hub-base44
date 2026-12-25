import assert from 'node:assert';import fs from 'node:fs';
const auth=fs.readFileSync('src/authpage.js','utf8');
assert(auth.includes('splashTimeout'),'splash auto-hide');
const main=fs.readFileSync('electron/main.js','utf8');
assert(main.includes("replace('localhost','127.0.0.1')+'/healthz'"),'health via 127');
// rc.90 supersedes rc.89 host fallback: switching host dropped the
// host-only session cookie; server now mirrors ::1 instead.
assert(!main.includes("URL=URL.replace('localhost','127.0.0.1')"),'no host switch mid-session');
assert(fs.readFileSync('src/port.js','utf8').includes("mirror.listen(port,'::1')"),'dual loopback listen');
console.log('rc89-startup 4 PASS');
