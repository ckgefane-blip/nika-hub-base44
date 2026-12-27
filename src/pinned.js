'use strict';
/* rc64 SSRF TOCTOU fix: resolve+validate ALL addresses, then connect to
   the validated IP literal (Host header + TLS SNI carry the hostname).
   DNS cannot rebind between check and connect. Redirects revalidated. */
const http=require('node:http'),https=require('node:https'),dns=require('node:dns').promises,net=require('node:net');
function isPrivateIp(ip){
  ip=String(ip||'').replace(/^::ffff:/i,'').toLowerCase();
  if(ip==='::1'||ip==='0.0.0.0')return true;
  if(/^127\./.test(ip)||/^10\./.test(ip)||/^192\.168\./.test(ip)||/^169\.254\./.test(ip))return true;
  const m=ip.match(/^172\.(\d+)\./);if(m&&+m[1]>=16&&+m[1]<=31)return true;
  if(/^(fc|fd)[0-9a-f]{2}:/.test(ip)||/^fe80:/.test(ip))return true;
  return false;}
function isLoopIp(ip){ip=String(ip||'').replace(/^::ffff:/i,'');return ip==='::1'||/^127\./.test(ip)||ip==='0.0.0.0';}
async function resolveValidated(url,allowLocal=false){
  let u;try{u=new URL(url)}catch{throw new Error('invalid_url')}
  if(!['http:','https:'].includes(u.protocol))throw new Error('ssrf_blocked');
  let host=u.hostname.replace(/^\[|\]$/g,'').toLowerCase();
  if(host.startsWith('::ffff:')){const t=host.slice(7);const m=t.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if(m){const hi=parseInt(m[1],16),lo=parseInt(m[2],16);host=`${hi>>8}.${hi&255}.${lo>>8}.${lo&255}`;}else host=t;}
  if(/^(0x[0-9a-f]+|\d+)$/i.test(host)&&!allowLocal)throw new Error('ssrf_blocked_private');
  let addrs;
  if(net.isIP(host))addrs=[{address:host,family:net.isIP(host)}];
  else if(host==='localhost')addrs=[{address:'127.0.0.1',family:4}];
  else{try{addrs=await dns.lookup(host,{all:true});}catch(e){throw Object.assign(new Error('dns_failed: '+e.message),{retryable:true});}}
  if(!addrs.length)throw new Error('dns_failed: no addresses');
  for(const a of addrs){
    const ip=String(a.address).replace(/^::ffff:/i,'');
    if(/^169\.254\./.test(ip))throw new Error('ssrf_blocked_metadata');
    if(isPrivateIp(ip)&&!(allowLocal&&isLoopIp(ip)))throw new Error('ssrf_blocked_private');
  }
  const sorted=[...addrs].sort((a,b)=>(a.family===4?0:1)-(b.family===4?0:1));
  return {url:u,host,address:sorted[0].address,family:sorted[0].family,addresses:sorted};}
async function pinnedFetch(url,opts={},allowLocal=false,redirects=0){
  const rv=await resolveValidated(url,allowLocal);
  const {url:u,host}=rv;
  let lastErr=null;
  for(const cand of (rv.addresses||[{address:rv.address,family:rv.family}])){
   try{return await pinnedOnce(u,host,cand,opts,allowLocal,redirects);}
   catch(e){lastErr=e;if(opts.signal&&opts.signal.aborted)throw e;}}
  throw lastErr;}
async function pinnedOnce(u,host,{address,family},opts,allowLocal,redirects){
  const lib=u.protocol==='https:'?https:http;
  const headers={...(opts.headers||{}),Host:u.host};
  const res=await new Promise((resolve,reject)=>{
    const req=lib.request({host:address,family,port:u.port?+u.port:(u.protocol==='https:'?443:80),
      path:u.pathname+u.search,method:opts.method||'POST',headers,
      servername:net.isIP(host)?undefined:host,signal:opts.signal,
      timeout:opts.timeout||120000},resolve);
    req.on('timeout',()=>req.destroy(Object.assign(new Error('upstream timeout'),{retryable:true})));
    req.on('error',reject);
    if(opts.body!==undefined&&opts.body!==null)req.write(opts.body);
    req.end();});
  if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location&&redirects<3){
    res.resume();
    const next=new URL(res.headers.location,u).href;
    const method=res.statusCode===303?'GET':(opts.method||'POST');
    return pinnedFetch(next,{...opts,method,body:method==='GET'?undefined:opts.body},allowLocal,redirects+1);}
  let bufP=null;const arrayBuffer=()=>bufP||(bufP=(async()=>{const chunks=[];for await(const c of res)chunks.push(c);return Buffer.concat(chunks);})());
  return {status:res.statusCode,ok:res.statusCode>=200&&res.statusCode<300,
    headers:{get:n=>{const v=res.headers[String(n).toLowerCase()];return Array.isArray(v)?v.join(', '):(v??null);}},
    body:res,arrayBuffer,
    async text(){return (await arrayBuffer()).toString('utf8');},
    async json(){return JSON.parse((await arrayBuffer()).toString('utf8'));}};}
module.exports={isPrivateIp,isLoopIp,resolveValidated,pinnedFetch};
