import assert from 'node:assert';import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const S2=require('../src/stage2.js');const FIT=require('../src/fit.js');
// ALLaM can never be the proven coding pick, even tool-tested
const allam={id:'groq/allam-2-7b',upstream_id:'allam-2-7b',provider_id:'groq',context_limit:131072,capabilities:{tool_test:{passed:true,tokens:9000}}};
assert.equal(S2.codingFit(allam,{}).ok,false,'allam weak_small');
const gpt={id:'groq/openai/gpt-oss-120b',upstream_id:'openai/gpt-oss-120b',provider_id:'groq',context_limit:131072,capabilities:{tool_test:{passed:true,tokens:8000}}};
assert.equal(S2.codingFit(gpt,{}).ok,true);assert.equal(FIT.toolTested(gpt,8000).ok,true);
assert.equal(FIT.toolTested({capabilities:{tool_test:{passed:true,tokens:1000}}},8000).ok,false,'1k test not proven');
const srv=fs.readFileSync('src/server.js','utf8');
assert.doesNotMatch(srv,/toolTested\(x\.model,1000\)/,'label must not use 1k gate');
assert.match(srv,/toolTested\(m,8000\)\.ok/);
assert.doesNotMatch(srv,/const q=H\.queue\(db\);const a=q\.active/,'no queue fallback label');
assert.match(srv,/b\.model==='claude-hub-auto'/,'claude-hub-auto always coding Auto');
assert.match(srv,/max_tokens\|\|b\.max_output_tokens\|\|512\)<=16/,'1-token probe gated');
const b44=fs.readFileSync('src/base44.js','utf8');
assert.match(b44,/provenAutoPick/);assert.doesNotMatch(b44,/autoDisplay: \(\(\) => \{ const a = queueEntries/,'Hub UI label not queue');
console.log('rc117-auto-label-probe 9 PASS');
