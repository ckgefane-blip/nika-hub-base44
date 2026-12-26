import assert from 'node:assert';import fs from 'node:fs';import {createRequire} from 'node:module'
const S1=createRequire(import.meta.url)('../src/stage1.js');let n=0;const ok=(c,m)=>{assert.ok(c,m);n++}
ok(S1.categoryOf({provider_id:'google',upstream_id:'models/gemini-2.5-pro',price_in:1.25,price_out:10})==='free','gemini pro free tier despite paid price')
ok(S1.categoryOf({provider_id:'google',upstream_id:'models/gemini-2.5-flash',price_in:.3,price_out:2.5})==='free','gemini flash free')
ok(S1.categoryOf({provider_id:'groq',upstream_id:'openai/gpt-oss-120b',price_in:.15,price_out:.6})==='free','groq gpt-oss free')
ok(S1.categoryOf({provider_id:'google',upstream_id:'models/gemini-4-carbon',price_in:4,price_out:20})==='paid','carbon paid')
ok(JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url))).version==='1.0.0-rc.107','rc105')
const v=fs.readFileSync(new URL('../public/redesign/app/10-views-core.js',import.meta.url),'utf8')
ok(v.includes('Choose Claude models'),'discoverable button');ok(v.includes('effectiveCapacityClass'),'effective tick default')
console.log('rc105-picker-free-default',n,'PASS')
