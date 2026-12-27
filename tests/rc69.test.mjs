/* rc69: owner screenshot — update pop-up showed standalone bars icon
   PLUS wordmark already containing same bars (duplicate). Wordmark only. */
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert';
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
let pass=0,fail=0;
const t=(n,fn)=>{try{fn();pass++;console.log('PASS',n)}catch(e){fail++;console.log('FAIL',n,e.message)}};
t('version rc69',()=>assert.equal(JSON.parse(read('package.json')).version,'1.0.0-rc.104'));
t('update pop-up wordmark only, no standalone icon img',()=>{
  const srv=read('src/server.js');
  const seg=srv.slice(srv.indexOf("u.pathname==='/update-window'"),srv.indexOf('/* rc.48 favicon'));
  assert.ok(seg.includes('class="word" src="/logo-dark.png'));
  assert.ok(!seg.includes('class="icon"'));
  assert.ok(!seg.includes('.brand img.icon'));
  assert.equal((seg.match(/<img /g)||[]).length,1);
});
t('installer version rc69',()=>assert.ok(read('electron/installer.nsi').includes('!define APPVERSION "1.0.0-rc.104"')));
console.log(`\nrc69: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);
