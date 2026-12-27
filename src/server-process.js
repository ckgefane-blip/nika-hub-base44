'use strict';
/* rc.97: gateway runs in its own utility process, never Electron main.
   Synchronous SQLite/routing work here cannot freeze the App window. */
let port=null;
function post(msg){try{if(process.parentPort)process.parentPort.postMessage(msg);else if(process.send)process.send(msg);}catch{}}
async function boot(p){port=p;const info=await require('./server').start(p);
 post({type:'ready',info:{url:info&&info.url,port:info&&info.port,preferred:info&&info.preferred,fallback:!!(info&&info.fallback),existingHub:info&&info.existingHub?{isHub:!!info.existingHub.isHub,version:info.existingHub.version,port:info.existingHub.port}:null}});}
function onMsg(m){const msg=m&&m.data?m.data:m;if(!msg)return;
 if(msg.type==='start')boot(msg.port).catch(e=>post({type:'error',message:e.message}));
 if(msg.type==='shutdown')process.exit(0);}
if(process.parentPort)process.parentPort.on('message',onMsg);
process.on('message',onMsg);
post({type:'booted',pid:process.pid});
