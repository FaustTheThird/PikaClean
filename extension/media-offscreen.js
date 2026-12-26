// Keep ownership of blob URLs in an offscreen extension document so it
// survives service worker restarts. Serialize only startup and cleanup, never
// the download itself. No Blob is broadcast via runtime.sendMessage.
(()=>{
  'use strict';
  const PC=globalThis.PC||={},prefix=chrome.runtime.getURL('media-object.html')+'?owner=';
  const isOwner=url=>url?.startsWith(prefix)&&/^[a-f0-9-]{36}$/.test(url.slice(prefix.length));
  const owned=new Map();
  let tail=Promise.resolve(),api;
  function queue(task){
    const job=tail.then(task);
    tail=job.catch(()=>{});
    return job;
  }
  const contexts=async()=>(await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']}))
    .filter(doc=>isOwner(doc.documentUrl));
  async function target(create){
    let [doc]=await contexts();
    if(!doc&&create){
      await chrome.offscreen.createDocument({url:prefix+crypto.randomUUID(),reasons:['BLOBS','DOM_PARSER','WORKERS'],
        justification:'Собрать открытые фрагменты ролика в MP4 и освободить временные адреса после загрузки.'});
      [doc]=await contexts();
    }
    if(!doc)return null;
    // WindowClient ids are not runtime document ids. Fail closed if there is
    // also a tab displaying the same internal page, or if the owner changed.
    const windows=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(c=>c.url===doc.documentUrl);
    if(windows.length!==1||(await contexts())[0]?.documentId!==doc.documentId)
      throw Error('Cannot identify the offscreen video document');
    return windows[0];
  }
  function ask(client,op,data={}){
    return new Promise((resolve,reject)=>{
      const {port1,port2}=new MessageChannel();
      const close=()=>{clearTimeout(timer);port1.close()};
      const fail=()=>{close();reject(Error('Video document unavailable'))};
      const timer=setTimeout(fail,10000);
      port1.onmessage=e=>{
        if(!e.data||e.data.error)return fail();
        close();resolve(e.data);
      };
      port1.onmessageerror=fail;
      try{client.postMessage({type:'pc-object',op,...data},[port2])}
      catch{fail()}
    });
  }
  async function release(client,key,id){
    const {remaining}=await ask(client,'release',{key});
    if(id!=null)owned.delete(id);
    if(!remaining)await chrome.offscreen.closeDocument();
  }
  function ended(id){
    const key=owned.get(id);
    if(!key)return;
    queue(async()=>{
      if(owned.get(id)!==key)return;
      const client=await target(false);
      if(client)await release(client,key,id);
      else owned.delete(id);
    });
  }
  function listen(){
    const next=chrome.downloads;
    if(!next?.download)return false;
    if(api!==next){
      api=next;
      api.onChanged.addListener(delta=>{
        if(delta.error?.current||['complete','interrupted'].includes(delta.state?.current))ended(delta.id);
      });
      api.onErased.addListener(ended);
    }
    return true;
  }
  // An immediate completion can precede registration of the returned id.
  // Query only an id assigned by downloads.download for this document.
  async function check(client,row){
    const {key,id,url,time}=row;
    const grace=Date.now()-time<60000;
    let done=!grace;
    if(Number.isInteger(id)&&id>=0&&listen()){
      owned.set(id,key);
      const [hit]=await api.search({id});
      if(hit)done=hit.id!==id||hit.byExtensionId!==chrome.runtime.id||hit.url!==url||
        hit.state==='complete'||hit.state==='interrupted'||!!hit.error;
    }
    if(done)await release(client,key,id);
  }
  // The trusted document holds all active ids. It sends a content-free wake
  // request if the worker has been suspended before the final event.
  chrome.runtime.onMessage.addListener((message,sender,answer)=>{
    // Chromium can omit documentId for offscreen runtime messages. Match the
    // per-instance URL against the current context instead of trusting a tab.
    if(message?.type!=='pc-object-sweep'||sender.id!==chrome.runtime.id||sender.tab||
      sender.origin!==self.location.origin||!isOwner(sender.url))return;
    queue(async()=>{
      const [doc]=await contexts();
      if(doc?.documentUrl!==sender.url||sender.documentId&&sender.documentId!==doc.documentId)return;
      const client=await target(false);
      if(!client)return;
      const {rows,busy}=await ask(client,'list');
      if(!rows.length&&!busy)return chrome.offscreen.closeDocument();
      for(const row of rows)await check(client,row);
    }).then(()=>answer(true),()=>answer(false));
    return true;
  });
  // Don't hold the startup lock during network or mux work. The document
  // counts active jobs, including those with no download id yet.
  PC.joinVideo=async(request,progress,signal)=>{
    const {port1,port2}=new MessageChannel();
    let settle;
    const finished=new Promise(resolve=>{settle=resolve});
    const cancel=()=>{port1.postMessage({cancel:true});settle({error:'cancelled'})};
    const timer=setTimeout(cancel,30*60*1000);
    port1.onmessage=({data})=>{
      if(data?.progress)progress(data.progress);
      else settle(data);
    };
    port1.onmessageerror=()=>settle({error:'network'});
    signal.addEventListener('abort',cancel,{once:true});
    try{
      await queue(async()=>{
        signal.throwIfAborted();
        const client=await target(true);
        signal.throwIfAborted();
        client.postMessage({type:'pc-object',op:'assemble',request},[port2]);
      });
      const result=await finished;
      if(!(result?.file instanceof Blob))throw Error(result?.error||'network');
      return result.file;
    }finally{
      clearTimeout(timer);signal.removeEventListener('abort',cancel);port1.close();
      queue(async()=>{
        const client=await target(false);
        if(!client)return;
        const {rows,busy}=await ask(client,'list');
        if(!rows.length&&!busy)await chrome.offscreen.closeDocument();
      });
    }
  };
  PC.downloadVideoBlob=async(blob,filename)=>{
    const ext=blob instanceof Blob&&/^video\/(mp4|webm)(?:;|$)/i.exec(blob.type)?.[1];
    if(!ext||!blob.size||typeof filename!=='string'||!filename.toLowerCase().endsWith('.'+ext)||
      /[\\:\x00-\x1f]/u.test(filename)||filename.split('/').some(v=>!v||v==='.'||v==='..'))
      throw Error('Invalid video');
    return queue(async()=>{
      if(!listen())throw Error('Missing downloads permission');
      const client=await target(true),key=crypto.randomUUID();
      if(!client)throw Error('No offscreen document');
      let id,url;
      try{
        ({url}=await ask(client,'put',{key,blob}));
        if(!url?.startsWith('blob:'+chrome.runtime.getURL('')))throw Error('Invalid video URL');
        id=await api.download({url,filename,conflictAction:'uniquify',saveAs:false});
        if(!Number.isInteger(id)||id<0)throw Error('Download rejected');
      }catch(error){
        await release(client,key).catch(()=>{});
        throw error;
      }
      owned.set(id,key);
      // The accepted transfer must not be reported as failed on a later
      // bookkeeping error. The document's next sweep will reclaim its URL.
      await ask(client,'bind',{key,id}).catch(()=>{});
      queue(()=>owned.get(id)===key&&check(client,{key,id,url,time:Date.now()}));
      return id;
    });
  };
})();
