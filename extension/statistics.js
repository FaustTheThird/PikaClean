// MV3 worker. Serialize increments from different tabs. No post IDs, URLs,
// text, search terms or lists of events are written to disk.
(() => {
  'use strict';
  const key='pc-daily';
  let queue=Promise.resolve();
  function add(fn){const run=queue.then(fn);queue=run.catch(()=>{});return run}
  const today=()=>new Date().toLocaleDateString('sv-SE');
  function clear(){return chrome.storage.local.remove(key)}
  const inc=(data,k)=>{if(Object.hasOwn(data,k))data[k]++;else Object.defineProperty(data,k,{value:1,writable:true,enumerable:true})};
  function prune(map,max){
    const sorted=Object.entries(map).sort((a,b)=>b[1]-a[1]);
    return Object.fromEntries(sorted.slice(0,max));
  }
  async function handle(message){
    if(message.op==='clear'){await clear();return null}
    const data=await chrome.storage.local.get(['localStats',key]);
    if(data.localStats!==true)return null;
    const date=today(),old=data[key];
    const out=old?.date===date?old:{date,seen:0,filtered:0,rules:{},authors:{}};
    if(message.op==='batch'&&Array.isArray(message.rows)){
      for(const row of message.rows.slice(0,200)){
        if(row.seen===true){
          out.seen++;
          if(typeof row.name==='string'&&row.name.length&&row.name.length<=100)inc(out.authors,row.name);
        }
        if(row.filtered===true){
          out.filtered++;
          for(const k of new Set(row.rules||[]))if(typeof k==='string'&&/^[a-zA-Z]{2,36}$/.test(k))inc(out.rules,k);
        }
      }
      out.authors=prune(out.authors,300);
      out.rules=prune(out.rules,100);
      await chrome.storage.local.set({[key]:out});
    }else if(old?.date!==date)await clear();
    return out;
  }
  chrome.runtime.onMessage.addListener((message,sender,answer)=>{
    if(message?.type!=='pc-daily'||sender.id!==chrome.runtime.id||sender.frameId!==0||
      (!sender.url?.startsWith('https://pikabu.ru/')&&
       !(sender.url?.startsWith(chrome.runtime.getURL('center.html'))&&['get','clear'].includes(message.op))))return;
    if(sender.tab?.incognito){answer(null);return}
    add(()=>handle(message)).then(answer,()=>answer(null));
    return true;
  });
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes.localStats&&changes.localStats.newValue!==true)add(clear);
  });
})();
