'use strict';
// Cloudflare Workers AI helpers (rc.84 recovery). Pure, testable.
function cfErrors(j){return Array.isArray(j?.errors)?j.errors.map(x=>[x.code,x.message].filter(v=>v!==undefined&&v!==null&&v!=='').join(': ')).filter(Boolean).join('; '):'';}
function cfAccountId(baseUrl){const m=String(baseUrl||'').match(/\/accounts\/([^/]+)\//);return m?m[1]:null;}
// Verify endpoint depends on token type; result is diagnostic only.
function cfVerifyUrl(baseUrl,token){
  const acct=cfAccountId(baseUrl);
  if(/^cfat_/i.test(String(token||''))&&acct)
    return 'https://api.cloudflare.com/client/v4/accounts/'+acct+'/tokens/verify';
  return 'https://api.cloudflare.com/client/v4/user/tokens/verify';}
const CF_CHAT_TASKS=/text generation|chat|llm|instruct/i;
function cfChatModels(result){
  const all=Array.isArray(result)?result:[];
  const chat=all.filter(m=>{const t=m?.task?.name||m?.task||'';
    return !t||CF_CHAT_TASKS.test(String(t));});
  return {found:all.length,chat:chat.map(m=>({id:m.name||m.id,task:m?.task?.name||null})).filter(m=>m.id)};}
function cfSearchUrl(baseUrl,page,perPage){
  const root=String(baseUrl||'').replace(/\/$/,'').replace(/\/ai\/v1$/,'/ai/models/search');
  return root+'?per_page='+(perPage||100)+'&page='+(page||1);}
function cfPermissionHint(status,detail){
  return 'Cloudflare denied access to the Workers AI account/model catalogue (HTTP '+status+'). '+
   'Check in order: (1) the token Account Resources include the exact Account ID entered; '+
   '(2) Workers AI Read or Write on that account; (3) expiry/IP filtering; (4) token type. '+
   'Cloudflare response: '+detail;}
// Map inference error envelope to scope: provider | account-cooldown | model
function cfErrorScope(status,j){
  const codes=(Array.isArray(j?.errors)?j.errors:[]).map(e=>Number(e.code));
  const msg=(cfErrors(j)+' '+(j?.error?.message||'')).toLowerCase();
  if(status===429||/neuron|quota|rate limit|too many/.test(msg))return 'account-cooldown';
  if(codes.includes(10000)||status===401||status===403)return 'provider';
  if(/deprecated|unknown model|model not found|no such model/.test(msg))return 'model';
  return 'provider';}
module.exports={cfErrors,cfAccountId,cfVerifyUrl,cfChatModels,cfSearchUrl,cfPermissionHint,cfErrorScope};
