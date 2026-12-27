'use strict';
/* Stage 1 safety/truth: evidence-based category, billing switch, type.
   Billing switch law: default OFF, owner alone turns ON, never auto.
   OFF = Hub will not send billable/unknown traffic for that provider.
   confirmed_no_billing is separate owner attestation enabling Unknown
   manual use after warning; reset on key/plan change (server hooks). */
const RULES=[
 {provider:'groq',category:'free',date:'2026-12-26',url:'https://console.groq.com/docs/rate-limits',account:'Free plan, no payment method',billing_dependent:true,models:/^(openai\/gpt-oss-(120b|20b)|qwen\/qwen3\.8-27b|allam-2-7b)$/i,note:'Recurring no-charge allowance, rate limits apply'},
 {provider:'google',category:'free',date:'2026-12-26',url:'https://aistudio.google.com/docs/pricing',account:'Free Tier project, no linked billing',billing_dependent:true,models:/gemini-(3\.8|3\.6|3|2\.5)-flash(-lite)?|gemini-(3\.1|2\.5)-flash-lite|gemini-2\.5-pro|gemini-4-hydrogen/i,note:'Only pricing-table Free of charge models'},
 {provider:'cloudflare',category:'free',date:'2026-12-26',url:'https://developers.cloudflare.com/workers-ai/platform/pricing/',account:'Workers Free',billing_dependent:true,models:/^@cf\//i,note:'10,000 Neurons/day recurring, hard stop on Workers Free'},
 {provider:'cerebras',category:'limited',date:'2026-12-26',url:'https://inference-docs.cerebras.ai/support/rate-limits',account:'Trial after verified payment method',billing_dependent:true,models:/./,note:'One-time $5 credit/30 days, not free tier'},
 {provider:'mistral',category:'unknown',date:'2026-12-26',url:'https://docs.mistral.ai/admin/billing-usage/usage-limits',account:'Owner plan unverified',billing_dependent:true,models:/./,note:'Unknown, not Paid: legacy/PAYG unverified'},
 {provider:'nvidia',category:'unknown',date:'2026-12-26',url:'https://docs.api.nvidia.com/nim/docs/product',account:'Developer Program prototype only',billing_dependent:true,models:/./,note:'Free prototyping/research/dev/test only; production licence required, private-use coverage unclear'},
 {provider:'openrouter',category:'free',date:'2026-12-26',url:'https://openrouter.ai/collections/free-models',account:'Any, :free only',billing_dependent:false,models:/:free$/i,note:'$0 :free, 20 RPM, 50/1000 RPD'}];
const TYPE_LIST=[
 [/nano-banana|imagen|gpt-image|dall-e|flux|stable-diffusion|sdxl|midjourney|ideogram|recraft/i,'image'],
 [/genie|world-model|marble/i,'world'],
 [/antigravity|computer-use|robotics|agent/i,'agent'],
 [/veo|sora|kling|runway|pika|luma|video/i,'video'],
 [/whisper|transcri|tts|speech|audio|lyria|music|orpheus/i,'audio'],
 [/embed|bge-|e5-|gte-|voyage/i,'embedding'],
 [/ocr|rerank|moderation|guard|classif/i,'other']];
function typeOf(model,raw){
 const meta=[raw?.type,raw?.modality,raw?.task,raw?.architecture?.modality,
  ...(Array.isArray(raw?.modalities)?raw.modalities:[]),
  ...(Array.isArray(raw?.supported_tasks)?raw.supported_tasks:[])].filter(Boolean).join(' ').toLowerCase();
 for(const t of ['image','video','world','agent','audio','embedding','chat'])
  if(meta.includes(t))return t;
 const caps=(()=>{try{return typeof model?.capabilities==='string'?JSON.parse(model.capabilities):model?.capabilities||{}}catch{return{}}})();
 if(caps.type)return String(caps.type).toLowerCase();
 const name=String(model?.upstream_id||model?.id||raw?.id||'');
 for(const[re,t]of TYPE_LIST)if(re.test(name))return t;
 return 'chat';}
/* rc.115 real-time free detection: Free is evidence, not a catalogue
   zero. A dated provider rule wins over price fields (Mistral/NVIDIA
   list price 0 yet are Unknown/subscription — that wasted 9/10 coding
   test slots). :free proves free only where a dated rule covers it.
   Zero price proves free only with no contrary rule. */
function freeEvidence(model,pricing){
 if(!model)return{proven:false,category:'unknown',basis:'no_model'};
 if(model.capacity_class==='local')return{proven:true,category:'local',basis:'local'};
 const id=String(model.upstream_id||model.id||'');
 const rule=RULES.find(r=>r.provider===model.provider_id&&r.models.test(id));
 if(rule)return{proven:rule.category==='free',category:rule.category,
  basis:'dated_official_rule',source:rule.url,date:rule.date,note:rule.note};
 const pin=model.price_in,pout=model.price_out;
 const known=pricing?pricing.known:(pin!=null||pout!=null);
 const pos=pricing?pricing.anyPositive:(pin||0)>0||(pout||0)>0;
 const zero=pricing?pricing.allZero:known&&(pin||0)===0&&(pout||0)===0;
 if(pos)return{proven:false,category:'paid',basis:'positive_price'};
 if(zero)return{proven:true,category:'free',basis:'zero_price_no_contrary_rule'};
 return{proven:false,category:'unknown',basis:'no_evidence'};}
function categoryOf(model,pricing){return freeEvidence(model,pricing).category;}
/* Access truth learned live: subscription/entitlement failure benches
   the provider for that key until the key changes. */
function isAccessError(msg,status){
 return /subscription|not entitled|entitlement|access denied|not authorized for|upgrade.{0,30}(plan|subscription)|plan.{0,30}(required|does not include)|no access to (this )?model/i.test(String(msg||''))
  &&[400,401,402,403,404,422].includes(+status||403);}
function accessBlocked(model,keyId){
 try{const caps=typeof model?.capabilities==='string'?JSON.parse(model.capabilities||'{}'):model?.capabilities||{};
  const a=caps.access;if(!a||!a.blocked)return null;
  if(keyId&&a.key_id&&a.key_id!==keyId)return null; /* key changed: re-prove */
  return a;}catch{return null;}}
function billingState(settings,provider){
 const all=settings&&typeof settings==='object'?settings:{};
 const v=all[provider]||{};
 return{on:v.on===true,confirmed_no_billing:v.confirmed_no_billing===true};}
/* manual=false is Auto: only free/local ever. Paid manual needs switch ON
   + ceiling. Unknown manual needs confirmed_no_billing (+warning upstream)
   or switch ON + ceiling + explicit confirmation. */
function billingAllowed(model,opts={}){
 const cat=opts.category||categoryOf(model);
 if(cat==='free'||cat==='local')return{ok:true,category:cat};
 const b=billingState(opts.billing,model?.provider_id);
 const ceiling=+opts.ceiling||0;
 if(cat==='unknown'&&opts.manual&&b.confirmed_no_billing&&opts.warned)
  return{ok:true,category:cat,warning:'Unknown model on owner-confirmed no-billing account'};
 if(!b.on)return{ok:false,category:cat,code:'billing_off',
  message:'Billing is OFF for '+(model?.provider_id||'provider')+' — owner switch, never auto. Turn it ON in Providers to allow billable models.'};
 if(!opts.manual)return{ok:false,category:cat,code:'auto_not_free',message:'Auto uses genuinely free models only'};
 if(cat==='unknown'&&!opts.confirmed)return{ok:false,category:cat,code:'unknown_confirmation_required',message:'Unknown model needs explicit confirmation'};
 if(ceiling<=0)return{ok:false,category:cat,code:'paid_over_ceiling',message:cat+' model blocked at $0 paid ceiling'};
 if(opts.est==null)return{ok:false,category:cat,code:'unknown_price',message:'Unknown price fails closed'};
 if((+opts.spent||0)+(+opts.reserved||0)+opts.est>ceiling)
  return{ok:false,category:cat,code:'paid_over_ceiling',message:'Paid ceiling exceeded for this month'};
 return{ok:true,category:cat};}
function monthlySpend(rows,now=new Date()){
 const ym=now.toISOString().slice(0,7);
 return(rows||[]).filter(r=>String(r.at||'').slice(0,7)===ym&&(r.cost_usd||0)>0)
  .reduce((a,r)=>a+r.cost_usd,0);}
function isEmptyResult(norm){
 if(!norm)return true;
 const content=typeof norm.content==='string'?norm.content.trim():'';
 return!content&&!(norm.tool_calls&&norm.tool_calls.length);}
function reclassify(rows){return(rows||[]).map(m=>({provider:m.provider_id,
 model:m.upstream_id||m.id,before:m.capacity_class||'unknown',
 after:categoryOf(m),type:typeOf(m),price_in:m.price_in??null,
 price_out:m.price_out??null,enabled:!!m.enabled}));}
module.exports={RULES,TYPE_LIST,typeOf,categoryOf,freeEvidence,isAccessError,accessBlocked,billingState,billingAllowed,
 monthlySpend,isEmptyResult,reclassify};
