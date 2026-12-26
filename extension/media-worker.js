// Only a user action in a top-level Pikabu post can submit a batch.
// Never retain links in storage or read unrelated Chrome download history.
(()=>{
  'use strict';
  const directory=globalThis.PCMediaDirectory,active=new Set(),transfers=new Set();
  const validID=id=>typeof id==='string'&&/^[1-9]\d{0,19}$/.test(id);
  function filesFrom(input,displayed){
    if(!Array.isArray(input)||!input.length||input.length>200)return;
    if(displayed!==undefined&&(!Array.isArray(displayed)||displayed.length!==input.length))return;
    const files=new Map();
    for(const [index,value] of input.entries()){
      const file=PC.directMediaURL(value);
      if(!file||file.url!==value)return;
      const alternate=displayed?.[index];
      if(alternate!=null){
        if(typeof alternate!=='string'||!alternate.startsWith('https:'))return;
        const shown=PC.directMediaURL(alternate);
        if(file.kind!=='image'||shown?.kind!=='image'||shown.url!==alternate||
          !value.startsWith('https:')||value===alternate)return;
        file.displayed=shown;
      }
      files.set(file.url,file);
    }
    return [...files.values()];
  }
  function pathFor(parts,id,number,url,videoExt){
    const ext=videoExt||(url.startsWith('data:')?PC.imageExt(url):new URL(url).pathname.split('.').pop().toLowerCase());
    return [...parts,'pikabu-'+id+'-'+String(number).padStart(3,'0')+'.'+ext];
  }
  // Probe only a prefix, even if split across chunks. The untouched branch
  // is streamed to disk. Cancelling one tee branch can wait for the other.
  async function checkedImage(stream){
    const [probe,body]=stream.tee(),reader=probe.getReader();
    const prefix=new Uint8Array(96);
    try{
      let length=0;
      while(length<prefix.length){
        const {done,value}=await reader.read();
        if(done)break;
        const chunk=value.subarray(0,prefix.length-length);
        prefix.set(chunk,length);length+=chunk.length;
      }
      if(!PC.placeholderBytes(prefix.subarray(0,length)))return body;
      body.cancel().catch(()=>{});
    }catch(error){
      body.cancel().catch(()=>{});throw error;
    }finally{
      reader.cancel().catch(()=>{});reader.releaseLock();
    }
  }
  async function saveFile(handle,parts,file){
    const response=await fetch(file.url,{credentials:'include',redirect:'error',
      referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(15*60*1000)});
    const mime=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()||'';
    if(response.status!==200||!response.body||
      !(mime.startsWith(file.kind+'/')||mime==='application/octet-stream')||mime==='image/svg+xml'){
      await response.body?.cancel().catch(()=>{});
      return [401,403,429].includes(response.status)?'blocked':'file';
    }
    const stream=file.kind==='image'&&response.body.tee?await checkedImage(response.body):response.body;
    if(!stream)return 'placeholder';
    await directory.write(handle,parts,stream);
  }
  async function run(id,files,mode,permission,number,repeat,history){
    const prefs=await chrome.storage.local.get(['pcMediaMode','pcMediaFolder','mediaByPost','enabled']);
    if(prefs.enabled===false)return {issue:'disabled'};
    const custom=prefs.pcMediaMode==='directory';
    if(mode!==(custom?'directory':'downloads'))return {issue:'changed'};
    const result={mode,total:files.length,done:0};
    const states=history?await history.inspect(files.map(f=>f.url)):[];
    const jobs=[];
    for(const [i,file] of files.entries()){
      if(file.taken||states[i]==='pending')result.pending=(result.pending||0)+1;
      else if(states[i]==='saved'&&!repeat)result.skipped=(result.skipped||0)+1;
      else jobs.push({file,index:number??(i+1)});
    }
    if(!jobs.length)return result;
    let handle,parts=[];
    if(custom){
      try{
        handle=await directory.read();
        if(!handle||await handle.queryPermission({mode:'readwrite'})!=='granted')return {issue:'directory'};
        if(jobs.some(({file})=>file.url.startsWith('https:'))&&!await chrome.permissions.contains(directory.accessToMedia))return {issue:'host'};
      }catch{return {issue:'directory'}}
    }else{
      try{parts=directory.folderParts(prefs.pcMediaFolder)}catch{return {issue:'path'}}
      if(!await permission||!chrome.downloads?.download)return {issue:'permission'};
    }
    if(prefs.mediaByPost===true)parts.push('Пост '+id);
    // Keep MV3 alive during an active stream, including large clips.
    const pulse=custom?setInterval(()=>chrome.runtime.getPlatformInfo().catch(()=>{}),20000):null;
    try{
      for(const {file,index} of jobs){
        try{
          const video=file.blob?await PC.validateVideo(file.blob):null;
          const path=pathFor(parts,id,index,file.url,video?.ext);
          const bytes=file.url.startsWith('data:')?await PC.readInlineImage(file.url):null;
          if(custom){
            let issue;
            if(video)await directory.write(handle,path,video.blob.stream());
            else if(bytes)await directory.write(handle,path,new Blob([bytes]).stream());
            else{
              issue=await saveFile(handle,path,file);
              if(issue==='placeholder'&&file.displayed){
                const fallback=pathFor(parts,id,index,file.displayed.url);
                issue=await saveFile(handle,fallback,file.displayed);
              }
            }
            if(issue){
              result.issue=issue;
              if(issue==='blocked')break;
              continue;
            }
            if(history)await history.completed(file.url).catch(()=>{result.untracked=true});
          }else{
            const downloadId=video?await PC.downloadVideoBlob(video.blob,path.join('/')):
              await chrome.downloads.download({url:file.url,filename:path.join('/'),
              conflictAction:'uniquify',saveAs:false});
            if(!Number.isInteger(downloadId))throw new Error('Download rejected');
            if(history)await history.started(file.url,downloadId).catch(()=>{result.untracked=true});
          }
          result.done++;
        }catch(error){
          if(custom&&['NotAllowedError','NotFoundError','SecurityError'].includes(error.name)){
            result.issue='directory';break;
          }
          result.issue='file';
        }
      }
      return result;
    }finally{if(pulse!==null)clearInterval(pulse)}
  }
  async function checkVideo({id,mode,ref,repeat,probe},history){
    if(!(probe instanceof Blob))return {issue:'version'};
    if(active.has(id))return {issue:'busy'};
    const prefs=await chrome.storage.local.get(['pcMediaMode','pcMediaFolder','enabled']);
    if(prefs.enabled===false)return {issue:'disabled'};
    if(mode!==(prefs.pcMediaMode==='directory'?'directory':'downloads'))return {issue:'changed'};
    if(history){
      const [status]=await history.inspect([ref]);
      if(status==='saved'&&!repeat)return {skipped:1};
      if(status==='pending')return {pending:1};
    }
    if(mode==='directory'){
      const handle=await directory.read().catch(()=>null);
      if(!handle||await handle.queryPermission({mode:'readwrite'})!=='granted')return {issue:'directory'};
    }else{
      if(!chrome.downloads?.download)return {issue:'permission'};
      try{directory.folderParts(prefs.pcMediaFolder)}catch{return {issue:'path'}}
    }
    return {ready:true};
  }
  function trustedTab(sender){
    return sender?.id===chrome.runtime.id&&sender.frameId===0&&Number.isInteger(sender.tab?.id)&&
      sender.url?.startsWith('https://pikabu.ru/');
  }
  async function segments(sender,message,signal,post){
    const {id,mode,ref,number,repeat,url,duration}=message;
    if(!validID(id)||!PC.videoReference(ref,id)||!PC.isPlaylist(url)||
       !['downloads','directory'].includes(mode)||!Number.isInteger(number)||number<1||number>200||
       !Number.isFinite(duration)||duration<=0)return {issue:'invalid'};
    const history=sender.tab.incognito?null:globalThis.PCMediaHistory;
    const state=await checkVideo({...message,probe:new Blob()},history);
    if(!state.ready)return state;
    if(!await chrome.permissions.contains(directory.accessToMedia))return {issue:'streamAccess'};
    const key=(sender.tab.incognito?'private:':'normal:')+ref;
    if(active.has(id)||active.size>=3||transfers.has(key))return {issue:'busy'};
    active.add(id);transfers.add(key);
    const pulse=setInterval(()=>chrome.runtime.getPlatformInfo().catch(()=>{}),20000);
    try{
      const blob=await PC.joinVideo({url,duration},progress=>post({progress}),signal);
      signal.throwIfAborted();
      post({writing:true});
      return await run(id,[{url:ref,kind:'video',blob}],mode,true,number,repeat===true,history);
    }catch(error){
      return {issue:signal.aborted?'cancelled':
        ['unsupported','network','protected','blocked','size'].includes(error.message)?error.message:'network'};
    }finally{
      clearInterval(pulse);active.delete(id);transfers.delete(key);
    }
  }
  chrome.runtime.onConnect?.addListener(port=>{
    const sender=port.sender;
    if(port.name!=='pc-segments'||!trustedTab(sender))return;
    const controller=new AbortController();
    const stop=()=>controller.abort();
    let started=false;
    const post=message=>{try{port.postMessage(message)}catch{stop()}};
    port.onDisconnect.addListener(stop);
    port.onMessage.addListener(message=>{
      if(message?.cancel){stop();return}
      if(started||!message||controller.signal.aborted)return;
      started=true;
      segments(sender,message,controller.signal,post)
        .then(result=>post({result}),()=>post({result:{issue:'network'}}));
    });
  });
  chrome.runtime.onMessage.addListener((message,sender,answer)=>{
    if(message?.type==='pc-media-clear'&&sender.id===chrome.runtime.id&&
       sender.url?.split(/[?#]/)[0]===chrome.runtime.getURL('center.html')&&!sender.tab?.incognito){
      PCMediaHistory.clear().then(()=>answer(true),()=>answer(false));
      return true;
    }
    if(!trustedTab(sender))return;
    if(message?.type==='pc-stream-permission'&&validID(message.id)){
      try{chrome.permissions.request(directory.accessToMedia).then(answer,()=>answer(false));return true}
      catch{answer(false);return}
    }
    if(!['pc-media','pc-media-permission','pc-video-check'].includes(message?.type))return;
    // A blob can be read only in its tab. Preserve the click for the optional
    // permission prompt before that read, without starting a download.
    if(message.type==='pc-media-permission'){
      if(!validID(message.id)||message.mode!=='downloads'){answer(false);return}
      if(chrome.downloads?.download){answer(true);return}
      try{chrome.permissions.request(directory.accessToDownloads).then(answer,()=>answer(false));return true}
      catch{answer(false);return}
    }
    const id=message.id,history=sender.tab.incognito?null:globalThis.PCMediaHistory;
    if(message.type==='pc-video-check'){
      if(!validID(id)||!PC.videoReference(message.ref,id)){answer({issue:'invalid'});return}
      // Skip an already-saved video before reading a blob or taking the
      // user through a real-time recording. run() rechecks before writing.
      checkVideo(message,history).then(answer,()=>answer({issue:'file'}));
      return true;
    }
    let files;
    if(Object.hasOwn(message,'video')){
      const ref=message.urls?.[0];
      if(!Array.isArray(message.urls)||message.urls.length!==1||message.displayed||
         !Object.hasOwn(message,'number')||!PC.videoReference(ref,id)){
        answer({issue:'invalid'});return;
      }
      if(!(message.video instanceof Blob)){answer({issue:'version'});return}
      files=[{url:ref,kind:'video',blob:message.video}];
    }else files=filesFrom(message.urls,message.displayed);
    if(!validID(id)||!files||!['directory','downloads'].includes(message.mode)){answer({issue:'invalid'});return}
    // Check the original list length, even when all URLs were identical.
    let number;
    if(Object.hasOwn(message,'number')){
      number=message.number;
      if(message.urls.length!==1||!Number.isInteger(number)||number<1||number>200){
        answer({issue:'invalid'});return;
      }
    }
    if(active.has(id)||active.size>=3){answer({issue:'busy'});return}
    // Chromium loses transient user activation after an asynchronous storage
    // read. Use the tab's mode only for the prompt, then verify it in run().
    let permission=true;
    if(message.mode==='downloads'&&!chrome.downloads?.download){
      try{permission=chrome.permissions.request(directory.accessToDownloads).catch(()=>false)}
      catch{answer({issue:'permission'});return}
    }
    active.add(id);
    // Reserve by path before the first await. Two tabs may reference the
    // same file with different query tokens and different story IDs.
    const owned=[];
    for(const file of files){
      const key=(sender.tab.incognito?'private:':'normal:')+file.url.split('?')[0];
      if(transfers.has(key))file.taken=true;
      else {transfers.add(key);owned.push(key)}
    }
    run(id,files,message.mode,permission,number,message.repeat===true,history)
      .catch(()=>({issue:'file'})).finally(()=>{
        active.delete(id);
        for(const key of owned)transfers.delete(key);
      }).then(answer);
    return true;
  });
})();
