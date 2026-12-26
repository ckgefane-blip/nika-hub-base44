'use strict';
/* B1/B2/B5/B7 pure helpers: token estimate incl. system+tools, fit-before-
   routing against context/TPM/TPD/RPM/RPD, one retry controller planning,
   coding tool-test gate. No I/O. */
const chars=v=>{try{return JSON.stringify(v??'').length}catch{return String(v??'').length}};
function estimateTokens(canon={},body={}){
 const messages=canon.messages||[];
 const systemChars=messages.filter(m=>m.role==='system').reduce((a,m)=>a+chars(m.content),0)
  +(canon.system?chars(canon.system):0)+(body.system?chars(body.system):0);
 const toolChars=chars(canon.tools||body.tools||[])+chars(canon.tool_choice||body.tool_choice||'');
 const messageChars=chars(messages);
 const totalChars=messageChars+toolChars; /* system already in messages for canon; body.system only if not */
 const extraSystem=(body.system&&!messages.some(m=>m.role==='system'))?chars(body.system):0;
 const tokensIn=Math.ceil((totalChars+extraSystem)/4);
 return {tokens_in:tokensIn,tokens_out:body.max_tokens||body.max_output_tokens||512,
  total:tokensIn+(body.max_tokens||body.max_output_tokens||512),
  chars:totalChars+extraSystem,system_chars:systemChars,tool_chars:toolChars,message_chars:messageChars};}
function capsOf(m){let c=m?.capabilities;if(typeof c==='string'){try{c=JSON.parse(c||'{}')}catch{c={}}}return c||{};}
function limitsOf(m){
 const c=capsOf(m),l={...(c.limits||{}),...(c.rate_limits||{})};
 const pick=(...ks)=>{for(const k of ks){const v=+(l[k]??c[k]??m?.[k]);if(Number.isFinite(v)&&v>0)return v;}return null;};
 return {context:pick('context','context_limit','context_window'),
  tpm:pick('tpm','tokens_per_minute','token_per_minute'),
  tpd:pick('tpd','tokens_per_day','token_per_day','daily_tokens'),
  rpm:pick('rpm','requests_per_minute'),
  rpd:pick('rpd','requests_per_day','daily_requests')};}
/* usage: {tokens_last_minute,tokens_today,requests_last_minute,requests_today} */
function fitCheck(m,est={},usage={}){
 const lim=limitsWithMeta(m),needIn=+est.tokens_in||0;let needOut=+est.tokens_out||0;
 const caps=capsOf(m);
 if(caps.too_large_at_tokens&&needIn>=caps.too_large_at_tokens)
  return{ok:false,reason:'upstream_request_too_large',permanent:true,limit:caps.too_large_at_tokens,need:needIn,limits:lim};
 let clamped=needOut;
 for(const cap of[lim.context,lim.tpm,lim.tpd])if(cap)clamped=Math.min(clamped,cap-needIn);
 if(clamped<needOut&&clamped>=MIN_OUTPUT)needOut=clamped;
 const needTotal=needIn+needOut;
 const done=(ok,extra={})=>({ok,limits:lim,clamped_out:needOut,need:needTotal,...extra});
 if(lim.context&&needTotal>lim.context)return done(false,{reason:'context_too_small',permanent:true,limit:lim.context});
 if(lim.tpm&&needTotal>lim.tpm)return done(false,{reason:'request_exceeds_tpm',permanent:true,limit:lim.tpm});
 if(lim.tpd&&needTotal>lim.tpd)return done(false,{reason:'request_exceeds_tpd',permanent:true,limit:lim.tpd});
 for(const k of lim.unknown){const cap=UNKNOWN_CAPS[k];
  const need=(k==='tpm'||k==='tpd')?needTotal:1;
  const used=k==='tpm'?(usage.tokens_last_minute||0):k==='tpd'?(usage.tokens_today||0):k==='rpm'?(usage.requests_last_minute||0):(usage.requests_today||0);
  if(used+need>cap)return done(false,{reason:'unknown_limit_conservative_'+k,permanent:false,assumed:true,limit:cap,unknown:lim.unknown});}
 if(lim.tpm&&(usage.tokens_last_minute||0)+needTotal>lim.tpm)return done(false,{reason:'tpm_window_full',permanent:false,limit:lim.tpm,retry_after:60});
 if(lim.tpd&&(usage.tokens_today||0)+needTotal>lim.tpd)return done(false,{reason:'tpd_exhausted',permanent:false,limit:lim.tpd,retry_after:3600});
 if(lim.rpm&&(usage.requests_last_minute||0)>=lim.rpm)return done(false,{reason:'rpm_window_full',permanent:false,limit:lim.rpm,retry_after:60});
 if(lim.rpd&&(usage.requests_today||0)>=lim.rpd)return done(false,{reason:'rpd_exhausted',permanent:false,limit:lim.rpd,retry_after:3600});
 const capacity=lim.unknown.length?(lim.meta.kind==='unknown'?'unverified':'assumed'):'verified';
 return done(true,{assumed:lim.unknown.length>0,unknown:lim.unknown,capacity,capacity_label:capacity==='verified'?'verified fit':capacity==='assumed'?'assumed fit (not verified)':'unverified capacity (assumed caps, not verified)'});}
function toolTested(m,minTokens=8000,keyId=null){
 const c=capsOf(m),t=c.tool_test||{};
 const tokens=+(t.tokens||t.request_tokens||c.tool_test_passed_tokens||0)||0;
 const passed=t.passed===true||c.tool_test_passed===true;
 const keyOk=!keyId||!t.key_id||t.key_id===keyId;
 return {ok:passed&&keyOk&&tokens>=minTokens,tokens,min_tokens:minTokens,key_id:t.key_id||null,
  reason:!keyOk?'tool_test_key_changed':passed?(tokens>=minTokens?null:'tool_test_too_small'):'no_tool_test'};}
/* B5: decide retry scheduling. Auth failures never retry that provider.
   Each provider keeps its own reset; wait only within deadline+cap. */
function retryPlan(failed,{now=Date.now(),deadline=Infinity,capMs=10000,attemptsMade=0,maxAttempts=20}={}){
 if(attemptsMade>=maxAttempts)return{waitMs:0,retry:[],reason:'attempt_limit'};
 const auth=new Set((failed||[]).filter(f=>f.auth_error).map(f=>f.provider));
 const cand=(failed||[]).filter(f=>f.status===429&&+f.retry_after>0&&!auth.has(f.provider));
 if(!cand.length)return{waitMs:0,retry:[],reason:'no_retryable_reset'};
 const earliest=Math.min(...cand.map(f=>+f.retry_after))*1000;
 if(earliest>capMs)return{waitMs:0,retry:[],reason:'reset_beyond_cap',retry_after:earliest/1000};
 if(now+earliest>deadline)return{waitMs:0,retry:[],reason:'deadline',retry_after:earliest/1000};
 return{waitMs:earliest,retry:cand.filter(f=>+f.retry_after*1000<=earliest+250),reason:'wait_reset'};}


/* Official dated limits (checked 2026-12-26). Provider-reported values in
   capabilities override; unknown is NEVER unlimited (conservative caps). */
const OFFICIAL_LIMITS=[
 {provider:'groq',match:/gpt-oss-(120b|20b)|qwen3\.8-27b/i,limits:{rpm:10,rpd:100,tpm:8000,tpd:200000},
  source:'https://console.groq.com/docs/rate-limits',date:'2026-12-26'},
 {provider:'openrouter',match:/:free$/i,limits:{rpm:20,rpd:50,tpm:null,tpd:null},
  source:'https://openrouter.ai/collections/free-models',date:'2026-12-26'}];
const UNKNOWN_CAPS={rpm:10,rpd:100,tpm:32000,tpd:200000};
const MIN_OUTPUT=1024; /* coding-safe: tool calls need room; 256 truncates */
function officialLimits(m){const id=String(m?.upstream_id||m?.id||'');
 for(const o of OFFICIAL_LIMITS)if(m?.provider_id===o.provider&&o.match.test(id))
  return{...o.limits,_meta:{kind:'known-official',source:o.source,date:o.date}};return null;}
function limitsWithMeta(m){const base=limitsOf(m),off=officialLimits(m),c=capsOf(m);
 const reported=(c.limits||c.rate_limits)?{kind:'provider-reported',source:c.limits_source||'provider discovery metadata',date:c.limits_date||null}:null;
 const out={...base};let meta=reported;
 for(const k of['context','tpm','tpd','rpm','rpd'])if(out[k]==null&&off&&off[k]!=null){out[k]=off[k];meta=off._meta;}
 const unknown=['tpm','tpd','rpm','rpd'].filter(k=>out[k]==null);
 return{...out,unknown,meta:meta||{kind:'unknown',source:null,date:null},
  assumed:Object.fromEntries(unknown.map(k=>[k,UNKNOWN_CAPS[k]]))};}
function toolTestPlan(m){const lim=limitsWithMeta(m);
 const cap=Math.min(lim.context||Infinity,lim.tpm||UNKNOWN_CAPS.tpm,lim.tpd||UNKNOWN_CAPS.tpd);
 const out=1024; const targetIn=Math.max(0,Math.min(8000,cap-out));
 const canServeClaudeCoding=cap>=13024; /* typical Claude Code est. 12-25k in +1024 out; Groq 8k TPM cannot */
 return {tokens_in:targetIn,tokens_out:out,total:targetIn+out,cap:Number.isFinite(cap)?cap:null,
  can_serve_claude_coding:canServeClaudeCoding,limits:lim,
  note:canServeClaudeCoding?'test fitted to model limits':'model cannot serve typical Claude coding requests (limit too small); test at fitted size only proves small tool calls'};}
function validToolCall(norm,tools){
 if(norm?.finish_reason==='length'||norm?.finish_reason==='max_tokens')return{ok:false,reason:'truncated_tool_call'};
 const names=new Set((tools||[]).map(t=>t.function?.name||t.name).filter(Boolean));
 for(const tc of norm?.tool_calls||[]){const name=tc.function?.name||tc.name;
  if(!name||(names.size&&!names.has(name)))continue;
  let args=tc.function?.arguments??tc.input??tc.arguments;
  if(typeof args==='string'){try{args=JSON.parse(args)}catch{continue}}
  if(args&&typeof args==='object'&&!Array.isArray(args))return{ok:true,name,arguments:args};}
 return{ok:false,reason:'no_valid_tool_call'};}
function isTooLarge(e){return e?.status===413||/request too large|payload too large|context.{0,30}(exceed|too (large|long))|too many tokens|maximum context/i.test(String(e?.message||''));}
module.exports={estimateTokens,limitsOf,limitsWithMeta,officialLimits,fitCheck,toolTested,retryPlan,capsOf,validToolCall,isTooLarge,UNKNOWN_CAPS,MIN_OUTPUT,OFFICIAL_LIMITS,toolTestPlan};
