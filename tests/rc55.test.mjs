import assert from 'node:assert';import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const ROOT=path.join(path.dirname(new URL(import.meta.url).pathname),'..');const C=require(path.join(ROOT,'src/core.js'));
let pass=0,fail=0;const t=(n,f)=>{try{f();pass++;console.log('PASS '+n)}catch(e){fail++;console.log('FAIL '+n+' '+e.message)}};
for(const label of ['Restricted','RESTRICTED','secret','top-secret','local-only','private','unknown-label','xyz'])
 t('unrecognised/restricted label stays local: '+label,()=>{const c=C.effectiveClassification(label,'hello');assert.ok(C.localOnly(c),c)});
t('known labels preserved',()=>{assert.equal(C.effectiveClassification('public'),'public');assert.equal(C.effectiveClassification('internal'),'internal')});
t('detector raises internal to restricted',()=>assert.equal(C.effectiveClassification('internal','api_key: abcdefghijklmnop'),'restricted'));
t('Appendix F taxonomy in server',()=>{const s=fs.readFileSync(path.join(ROOT,'src/server.js'),'utf8');for(const x of ["403:503","'classification_blocked'","'no_eligible_model'","429,'quota_exhausted'","502,'provider_failure'"])assert.ok(s.includes(x),x);assert.ok(!s.includes("'local_only_unavailable'"))});
t('version rc55',()=>assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8')).version,'1.0.0-rc.101'));
console.log(`\n${pass} PASS, ${fail} FAIL`);process.exit(fail?1:0);
