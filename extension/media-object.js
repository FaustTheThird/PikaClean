// Blob URLs belong to this offscreen document, not a tab or a transient MV3
// worker. Only the controlling service worker can create, bind or release one.
(()=>{
  'use strict';
  if(!/^\?owner=[a-f0-9-]{36}$/.test(location.search))return;
  const jobs=new Map(),streams=new Set(),sw=navigator.serviceWorker;
  async function assemble(m,port){
    const controller=new AbortController();
    streams.add(controller);
    const cancel=()=>controller.abort();
    const timer=setTimeout(cancel,30*60*1000);
    port.onmessage=cancel;port.onmessageerror=cancel;
    try{
      const file=await PC.assembleSegments(m.request,progress=>port.postMessage({progress}),controller.signal);
      port.postMessage({file});
    }catch(error){
      const reason=['cancelled','protected','blocked','network','size','unsupported'].includes(error.message)?error.message:'network';
      port.postMessage({error:controller.signal.aborted?'cancelled':reason});
    }finally{
      clearTimeout(timer);streams.delete(controller);port.close();
    }
  }
  function release(key){
    const row=jobs.get(key);
    if(row){URL.revokeObjectURL(row.url);jobs.delete(key)}
  }
  sw.addEventListener('message',e=>{
    const port=e.ports[0],m=e.data;
    if(!e.isTrusted||!port||m?.type!=='pc-object'||
      e.origin!==location.origin||!(e.source instanceof ServiceWorker)||
      e.source!==sw.controller||e.source.scriptURL!==chrome.runtime.getURL('action.js'))return;
    if(m.op==='assemble')return void assemble(m,port);
    try{
      if(m.op==='list')return port.postMessage({busy:streams.size,rows:Array.from(jobs,([key,row])=>({key,...row}))});
      if(typeof m.key!=='string'||!m.key)throw Error();
      if(m.op==='put'){
        if(jobs.has(m.key)||!(m.blob instanceof Blob)||m.blob.size===0||
          !/^video\/(?:mp4|webm)(?:;|$)/i.test(m.blob.type))throw Error();
        const url=URL.createObjectURL(m.blob);
        jobs.set(m.key,{url,id:null,time:Date.now()});
        return port.postMessage({url});
      }
      if(m.op==='bind'){
        const row=jobs.get(m.key);
        if(!row||row.id!==null||!Number.isInteger(m.id)||m.id<0)throw Error();
        row.id=m.id;
      }else if(m.op==='release')release(m.key);
      else throw Error();
      port.postMessage({remaining:jobs.size+streams.size});
    }catch{port.postMessage({error:true})}
    finally{port.close()}
  });
  // Wake a restarted worker even if a terminal downloads event was missed.
  // Never send a URL, a download id or any media to other extension pages.
  setInterval(()=>chrome.runtime.sendMessage({type:'pc-object-sweep'}).catch(()=>{}),15000);
  window.addEventListener('pagehide',()=>{for(const controller of streams)controller.abort();for(const key of jobs.keys())release(key)});
})();
