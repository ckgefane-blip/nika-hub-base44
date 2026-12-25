import assert from 'node:assert';import fs from 'node:fs';
const auth=fs.readFileSync('src/authpage.js','utf8');
assert(auth.includes('splashTimeout'),'splash auto-hide');
const main=fs.readFileSync('electron/main.js','utf8');
assert(main.includes("replace('localhost','127.0.0.1')+'/healthz'"),'health via 127');
assert(main.includes("URL=URL.replace('localhost','127.0.0.1')"),'window fallback 127');
assert.equal(JSON.parse(fs.readFileSync('package.json','utf8')).version,'1.0.0-rc.89');
console.log('rc89-startup 4 PASS');
