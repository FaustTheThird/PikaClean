// MV3 service worker only. Store fingerprints, never a URL, query, filename
// or a directory handle. Only IDs returned by our own download() are queried.
(()=>{
  'use strict';
  const limit=5000,pendingLimit=1000;
  const validKey=k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k);
  const validID=id=>Number.isInteger(id)&&id>=0&&id<=2147483647;
  const local=chrome.storage.local;
  let cache,tail=Promise.resolve(),bound=null,revoked=false;

  async function load(){
    const {pcMediaSaved,pcMediaPending}=await local.get(['pcMediaSaved','pcMediaPending']);
    const saved=new Set((Array.isArray(pcMediaSaved)?pcMediaSaved:[]).filter(validKey).slice(-limit));
    const pending=new Map();
    if(pcMediaPending&&typeof pcMediaPending==='object'&&!Array.isArray(pcMediaPending)){
      for(const [id,key] of Object.entries(pcMediaPending).slice(-pendingLimit)){
        if(validID(+id)&&id===String(+id)&&validKey(key))pending.set(+id,key);
      }
    }
    cache={saved,pending};
  }

  // This worker is the sole writer. Serialize even clear() with the initial
  // recovery and final events so a late storage read cannot undo a write.
  async function persist(s){
    const patch={};
    if(s.savedDirty)patch.pcMediaSaved=[...s.saved];
    if(s.pendingDirty)patch.pcMediaPending=Object.fromEntries(s.pending);
    if(!Object.keys(patch).length)return;
    await local.set(patch);
    s.savedDirty=s.pendingDirty=false;
  }
  function queue(task){
    const job=tail.then(async()=>{
      if(!cache)await load();
      const value=await task(cache);
      await persist(cache);
      return value;
    });
    tail=job.catch(()=>{cache=undefined});
    return job;
  }
  function remember(s,key){
    s.saved.delete(key);s.saved.add(key);
    if(s.saved.size>limit)s.saved.delete(s.saved.values().next().value);
    s.savedDirty=true;
  }
  function settle(s,id,status){
    if(!status||!s.pending.has(id))return;
    if(status==='saved')remember(s,s.pending.get(id));
    s.pending.delete(id);s.pendingDirty=true;
  }
  const terminal=(state,error)=>error||state==='interrupted'?'drop':state==='complete'?'saved':'';
  async function check(api,id,key,initial=false){
    if(bound!==api||revoked)return '';
    try{
      const items=await api.search({id});
      if(bound!==api||revoked)return '';
      const hit=items.find(item=>item.id===id);
      // Registration can precede indexing. At startup an absent entry was
      // erased while the worker was asleep and must not stay pending forever.
      if(!hit)return initial?'':'drop';
      if(hit.byExtensionId&&hit.byExtensionId!==chrome.runtime.id)return 'drop';
      // Chromium shortens completed data URLs to 1024 characters. The ID
      // came from our own download(), and the full digest is already stored.
      const truncated=hit.state==='complete'&&hit.byExtensionId===chrome.runtime.id&&
        hit.url?.length===1024&&hit.url.startsWith('data:image/');
      // A temporary object URL is created by the extension solely for the
      // validated video. It cannot itself identify the player after reload.
      const ownBlob=hit.byExtensionId===chrome.runtime.id&&hit.url?.startsWith('blob:chrome-extension://'+chrome.runtime.id+'/');
      if(hit.url&&!truncated&&!ownBlob&&await PC.mediaKey(hit.url)!==key)return 'drop';
      return terminal(hit.state,hit.error);
    }catch{
      // Permission loss and transient API failures are not evidence of success.
      return '';
    }
  }
  async function recover(s,api){
    const unresolved=[...s.pending];
    for(let i=0;i<unresolved.length&&api===bound;i+=8){
      const batch=unresolved.slice(i,i+8);
      const statuses=await Promise.all(batch.map(([id,key])=>check(api,id,key)));
      batch.forEach(([id],j)=>settle(s,id,arrivals.get(id)||statuses[j]));
    }
  }

  const starting=new Set(),arrivals=new Map();
  function finish(id,status){
    if(!status||!validID(id)||revoked||arrivals.has(id))return;
    if(cache&&!starting.has(id)&&!cache.pending.has(id))return;
    // The first terminal event is more recent than an in-flight search
    // snapshot. Keep only the ID and outcome until that queue entry runs.
    arrivals.set(id,status);
    queue(s=>{
      arrivals.delete(id);
      settle(s,id,status);
    }).catch(()=>arrivals.delete(id));
  }
  const changed=delta=>finish(delta.id,terminal(delta.state?.current,delta.error?.current));
  const erased=id=>finish(id,'drop');
  function detach(){
    const old=bound;bound=null;
    try{old?.onChanged?.removeListener?.(changed);old?.onErased?.removeListener?.(erased)}catch{}
  }
  function connect(){
    if(revoked)return null;
    try{
      const api=chrome.downloads;
      if(typeof api?.search!=='function'||!api.onChanged?.addListener)return null;
      if(api===bound)return api;
      detach();bound=api;
      api.onChanged.addListener(changed);
      api.onErased?.addListener?.(erased);
      queue(s=>recover(s,api));
      return api;
    }catch{detach();return null}
  }
  // Register synchronously when the worker is evaluated, including after a
  // browser restart. A grant may also happen while this worker is running.
  chrome.permissions?.onAdded?.addListener(p=>{
    if(p.permissions?.includes('downloads')){revoked=false;connect()}
  });
  chrome.permissions?.onRemoved?.addListener(p=>{
    if(p.permissions?.includes('downloads')){revoked=true;detach()}
  });
  connect();

  function keyOf(url){
    if(PC.videoReference?.(url))return PC.mediaKey(url);
    const file=PC.directMediaURL(url);
    return file?PC.mediaKey(file.url):'';
  }
  async function inspect(urls){
    if(!Array.isArray(urls))return [];
    return queue(async s=>{
      const pending=new Set(s.pending.values());
      const keys=await Promise.all(urls.map(keyOf));
      return keys.map(k=>s.saved.has(k)?'saved':pending.has(k)?'pending':'');
    });
  }
  async function completed(url){
    return queue(async s=>{
      const key=await keyOf(url);
      if(validKey(key))remember(s,key);
    });
  }
  async function started(url,id){
    if(!validID(id))return;
    const api=connect();
    if(!api||starting.has(id))return;
    starting.add(id);
    try{
      await queue(async s=>{
        const key=await keyOf(url);
        if(!validKey(key)||s.pending.has(id))return;
        if(s.pending.size>=pendingLimit)s.pending.delete(s.pending.keys().next().value);
        s.pending.set(id,key);s.pendingDirty=true;
        // Publish the ID before searching. A service-worker restart can now
        // recover it even if Chrome already delivered its final event.
        await persist(s);
        const status=arrivals.get(id)||await check(api,id,key,true);
        settle(s,id,arrivals.get(id)||status);
      });
    }finally{starting.delete(id)}
  }
  async function clear(){
    return queue(s=>{s.saved.clear();s.savedDirty=true});
  }
  globalThis.PCMediaHistory=Object.freeze({inspect,completed,started,clear});
})();
