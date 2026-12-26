// Offscreen document. Only the extension's worker can submit a job. No
// access to unrelated players, keys, media lists or the user's local files.
(()=>{
  'use strict';
  const PC=globalThis.PC,limit=1024**3;
  const fail=(reason='unsupported')=>{throw Error(reason)};
  function validatePart(part){
    const {url,range}=part;
    if(PC.segmentURL(url,url)!==url||!/\.(?:m4s|mp4|ts|m4a|m4v|aac|mp3|cmfa|cmfv|m4i|m4f)$/i.test(new URL(url).pathname))fail();
    if(range&&(!Number.isSafeInteger(range.start)||range.start<0||!Number.isSafeInteger(range.end)||
      range.end<range.start||range.end-range.start>=limit))fail();
  }
  async function fetchPart({url,range},signal,account,manifest=false){
    const headers=range?{Range:'bytes='+range.start+'-'+range.end}:{};
    // Retry a transient failure once. Never follow redirects, retry an
    // access refusal, accept an unexpected 200 for a range, or skip a gap.
    for(let attempt=0;attempt<2;attempt++){
      signal.throwIfAborted();
      let response;
      try{
        response=await fetch(url,{headers,credentials:'include',redirect:'error',referrerPolicy:'no-referrer',
          cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])});
      }catch{signal.throwIfAborted();if(attempt)fail('network');continue}
      const {status,body}=response;
      if(status!==(range?206:200)||!body){
        body?.cancel().catch(()=>{});
        if([401,403,429].includes(status))fail('blocked');
        if(!attempt&&[502,503,504].includes(status))continue;
        fail('network');
      }
      const reader=body.getReader(),pieces=[];
      let bytes=0;
      try{
        const type=response.headers.get('content-type')?.split(';')[0].trim();
        if(/^(?:text\/html|application\/(?:json|xhtml\+xml)|image\/)/i.test(type))fail('network');
        const size=Number(response.headers.get('content-length'));
        if(range){
          const m=response.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+|\*)$/i);
          if(!m||+m[1]!==range.start||+m[2]!==range.end||m[3]!=='*'&&+m[3]<=range.end)fail('network');
        }
        const max=manifest?2*1024**2:limit;
        if(size>max)fail('size');
        while(true){
          const chunk=await reader.read();
          if(chunk.done)break;
          bytes+=chunk.value.byteLength;
          if(bytes>max)fail('size');
          if(!manifest)account(chunk.value.byteLength);
          pieces.push(chunk.value);
        }
        if(!bytes||range&&bytes!==range.end-range.start+1||
           size>0&&!response.headers.has('content-encoding')&&bytes!==size)fail('network');
        const data=new Blob(pieces);
        // Reject recognizable CENC/DRM initialization boxes, even if the
        // server omitted protection metadata in the playlist.
        if(!manifest){
          const start=await data.slice(0,65536).arrayBuffer();
          const head=new TextDecoder('latin1').decode(start);
          if(/^(?:\s*<|\s*#EXTM3U|GIF8)/i.test(head))fail('network');
          if(/^(?:.{4})(?:ftyp|styp|moof|sidx|moov)/s.test(head)&&/(?:pssh|senc|encv|enca|tenc)/.test(head)){
            const view=new DataView(start);
            for(const hit of head.matchAll(/pssh|senc|encv|enca|tenc/g)){
              if(hit.index<4)continue;
              const n=view.getUint32(hit.index-4);
              if(n>=8&&n<=data.size-hit.index+4)fail('protected');
            }
          }
        }
        return data;
      }catch(e){await reader.cancel().catch(()=>{});throw e}
      finally{reader.releaseLock()}
    }
  }
  async function plan(url,signal){
    const get=async u=>{
      if(!PC.isPlaylist(u))fail();
      if(/(?:^|[./_-])(?:drm|encrypted|locked)(?:[./_-]|$)/i.test(decodeURIComponent(new URL(u).pathname)))fail('protected');
      const blob=await fetchPart({url:u},signal,null,true);
      return blob.text();
    };
    const source=await get(url);
    if(/\.mpd$/i.test(new URL(url).pathname))return PC.parseDASH(source,url);
    const top=PC.parseHLS(source,url);
    if(top.parts)return {video:top};
    const video=PC.parseHLS(await get(top.variant),top.variant);
    const audio=top.audio?PC.parseHLS(await get(top.audio),top.audio):undefined;
    if(!video.parts||top.audio&&!audio?.parts)fail();
    return {video,audio,expectAudio:top.expectAudio};
  }
  function join(data,signal){
    return new Promise((resolve,reject)=>{
      signal.throwIfAborted();
      const worker=new Worker('media-remux.js');
      function stop(){
        clearTimeout(timeout);signal.removeEventListener('abort',cancel);worker.terminate();
      }
      function cancel(){stop();reject(Error('cancelled'))}
      const timeout=setTimeout(()=>{stop();reject(Error('unsupported'))},180000);
      signal.addEventListener('abort',cancel,{once:true});
      worker.onmessage=({data})=>{
        stop();
        if(data?.file instanceof Blob&&data.file.type==='video/mp4'&&data.file.size&&data.file.size<=limit)resolve(data.file);
        else reject(Error(data?.error==='size'?'size':'unsupported'));
      };
      worker.onerror=worker.onmessageerror=()=>{stop();reject(Error('unsupported'))};
      try{worker.postMessage(data)}catch(error){stop();reject(error)}
    });
  }
  PC.assembleSegments=async({url,duration},notify,signal)=>{
    const controller=new AbortController(),active=AbortSignal.any([signal,controller.signal]);
    try{
      const streams=await plan(url,active);
      const {video,audio}=streams;
      if(!Number.isFinite(duration)||duration<=0||Math.abs(video.duration-duration)>Math.max(.7,duration*.015)||
         audio&&Math.abs(video.duration-audio.duration)>Math.max(.5,video.duration*.01))fail();
      const parts=video.parts.concat(audio?.parts||[]),total=parts.length;
      if(!total||total>5000)fail();
      parts.forEach(validatePart);
      let used=0,cursor=0,done=0;
      const out=new Array(total);
      const count=n=>{used+=n;if(used>limit)fail('size')};
      notify({done,total,used});
      async function lane(){
        while(cursor<total){
          const i=cursor++;
          out[i]=await fetchPart(parts[i],active,count);
          active.throwIfAborted();
          notify({done:++done,total,used});
        }
      }
      await Promise.all(Array.from({length:Math.min(4,total)},lane));
      const split=video.parts.length;
      const data={video:new Blob(out.slice(0,split)),audio:audio?new Blob(out.slice(split)):null,
        duration:video.duration,audioDuration:audio?.duration,expectAudio:streams.expectAudio};
      out.length=0;
      return await join(data,active);
    }finally{controller.abort()}
  };
})();
