import fs from 'node:fs';let p=0,f=0;const t=(n,c)=>{c?p++:f++;console.log(c?'PASS':'FAIL',n)};
const srv=fs.readFileSync('src/server.js','utf8'),obs=fs.readFileSync('public/redesign/app/20-views-observe.js','utf8'),ev=fs.readFileSync('public/redesign/app/60-events.js','utf8'),b=fs.readFileSync('src/base44.js','utf8');
t('persist last test',srv.includes('coding_tool_test_last')&&srv.includes('persistToolTest(job)'));
t('recover from requests rows',srv.includes("client_id='coding-tool-test' ORDER BY created_at DESC"));
t('traffic refetch',obs.includes("hubGet('/api/traffic')")&&obs.includes('setInterval'));
t('local time not UTC slice',b.includes('toLocaleTimeString'));
t('panel autopoll',ev.includes('codingToolTestProgress')&&ev.includes('pollToolTest()'));
console.log(p+' PASS '+f+' FAIL');process.exit(f?1:0);
