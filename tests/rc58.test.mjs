import assert from 'node:assert';import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const ROOT=path.join(path.dirname(new URL(import.meta.url).pathname),'..');
const C=require(path.join(ROOT,'src/core.js'));const GW=require(path.join(ROOT,'src/gateway.js'));
let pass=0,fail=0;const t=(n,f)=>{try{f();pass++;console.log('PASS '+n)}catch(e){fail++;console.log('FAIL '+n+' '+e.message)}};
const cls=(d,parts)=>C.classifyRequest(d,parts).classification;
// rc.58: bare generic topic words in user/assistant/tool content are
// ordinary conversation, not sensitive data (Claude Desktop block root).
t('user generic invoice stays internal',()=>assert.equal(cls('internal',{user:'Write an invoice template for my shop.'}),'internal'));
t('assistant history generic stays internal',()=>assert.equal(cls('internal',{assistant:['About salary, invoices and patient care in general...'],user:'continue'}),'internal'));
t('tool output filenames stay internal',()=>assert.equal(cls('internal',{tool_outputs:['files: invoice.pdf salary.xlsx patient-notes.txt'],user:'summarise'}),'internal'));
t('health topic stays internal',()=>assert.equal(cls('internal',{user:'Explain blood pressure and diagnosis in simple terms.'}),'internal'));
// Sensitive context still raises
t('salary with value confidential',()=>assert.equal(cls('internal',{user:'My salary is 450000 naira'}),'confidential'));
t('bank account number confidential',()=>assert.equal(cls('internal',{user:'bank account 0123456789'}),'confidential'));
t('credit card number confidential',()=>assert.equal(cls('internal',{user:'credit card 4111 1111 1111 1111'}),'confidential'));
t('diagnosis value confidential',()=>assert.equal(cls('internal',{user:'His diagnosis is diabetes'}),'confidential'));
t('blood pressure value confidential',()=>assert.equal(cls('internal',{user:'blood pressure is 120/80'}),'confidential'));
t('user email still confidential',()=>assert.equal(cls('internal',{user:'contact awore@example.com'}),'confidential'));
t('secret still restricted',()=>assert.equal(cls('internal',{user:'api_key: abcdefghijklmnop1234'}),'restricted'));
t('explicit restricted preserved',()=>assert.equal(cls('restricted',{user:'hello'}),'restricted'));
t('unrecognised label fail closed',()=>assert.ok(C.localOnly(cls('secret-label',{user:'hello'}))));
t('claude ordinary+tools internal',()=>{
 const canon=GW.canonRequest({system:[{type:'text',text:'You are Claude. Help with email, password, payment due, invoice, salary, diagnosis, patient.'}],
  tools:[{name:'send_email',description:'password api_key',input_schema:{type:'object',properties:{password:{type:'string'}}}}],
  messages:[{role:'user',content:'Write an invoice template.'}]},'messages');
 assert.equal(cls('internal',C.requestParts(canon)),'internal');});
t('findings trace: rule/indices/count, no matched value',()=>{
 const r=C.classifyRequest('internal',{user:'contact awore@example.com'});
 assert.deepEqual(Object.keys(r.findings[0]).sort(),
  ['content_block_index','count','kind','level','message_index','part','rule_id']);
 assert.equal(r.findings[0].rule_id,'pii.email');
 assert.equal(r.findings[0].count,1);
 assert.ok(!JSON.stringify(r.findings).includes('awore@example.com'));});
t('version rc58',()=>assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8')).version,'1.0.0-rc.104'));
console.log(`\n${pass} PASS, ${fail} FAIL`);process.exit(fail?1:0);
