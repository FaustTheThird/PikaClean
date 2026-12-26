// Only a video actually loaded by an open player is eligible. This module
// reads local files only. The worker independently checks file bytes.
(()=>{
  'use strict';
  const PC=globalThis.PC||={};
  const maxBytes=1024**3;
  const protectedPlayers=new WeakSet(),references=new WeakMap();
  if(typeof document!=='undefined')document.addEventListener('encrypted',e=>{
    if(e.isTrusted)protectedPlayers.add(e.target);
  },true);
  PC.protectedVideo=video=>!!video?.mediaKeys||protectedPlayers.has(video)||
    !!video?.closest?.('[data-drm="true"],[data-encrypted="true"],[data-protected="true"]');
  const local=/^blob:https:\/\/pikabu\.ru\/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
  const inline=/^data:video\/(?:mp4|webm)(?:;codecs=[^;,]{1,100})?;base64,/i;
  const network=/^https:\/\/(?:[a-z\d-]+\.)*pikabu\.ru\//i;
  const pattern=/^pc-video:([1-9]\d{0,19}):[1-9]\d{0,4}:\d{1,5}x\d{1,5}:\d{1,12}:\d{0,20}$/;
  PC.videoReference=(value,id)=>{
    if(typeof value!=='string'||value.length>100)return false;
    const match=value.match(pattern);
    return !!match&&(id===undefined||id===match[1]);
  };
  // The transient blob UUID changes when a post is reloaded. Use the same
  // post and video position, dimensions, duration and native ID for marks.
  PC.playingVideo=video=>{
    if(!video?.isConnected||video.localName!=='video'||PC.protectedVideo(video)||video.error||
       !video.videoWidth||!video.videoHeight||video.readyState<1||
       !(video.duration>0))return;
    const src=video.currentSrc;
    if(video.srcObject?!(video.srcObject instanceof Blob):
       !local.test(src)&&!inline.test(src)&&!network.test(src))return;
    if(video.closest('.poster,.video-player__poster,.player__poster,.preview,.thumbnail,[data-preview=true]'))return;
    const card=video.closest('article.story');
    if(!card)return;
    const id=card.dataset.storyId||card.querySelector('.story__header .story__title-link')?.pathname?.match(/_(\d+)\/?$/)?.[1]||
      location.pathname.match(/_(\d+)\/?$/)?.[1];
    const ordinal=Array.prototype.indexOf.call(card.querySelectorAll('video'),video)+1;
    const native=video.closest('[data-video-id]')?.dataset.videoId||video.closest('.story-block')?.dataset.id||'';
    // Adaptive players can switch resolution during playback. Do not lose
    // an in-flight job or a check mark just because the next frame is HD.
    const last=references.get(video);
    if(last&&last.id===id&&last.ordinal===ordinal&&last.native===native&&last.src===src&&last.object===video.srcObject)
      return {url:last.url,kind:'video'};
    const duration=Number.isFinite(video.duration)?Math.round(video.duration*1000):0;
    const token=[id,ordinal,video.videoWidth+'x'+video.videoHeight,duration,/^\d{1,20}$/.test(native)?native:''].join(':');
    const url='pc-video:'+token;
    if(!PC.videoReference(url))return;
    references.set(video,{url,id,ordinal,native,src,object:video.srcObject});
    return {url,kind:'video'};
  };
  PC.validateVideo=async blob=>{
    if(!(blob instanceof Blob)||blob.size<32)throw new TypeError('format');
    if(blob.size>maxBytes)throw new TypeError('size');
    const type=blob.type.split(';')[0].trim().toLowerCase();
    const prefix=new Uint8Array(await blob.slice(0,512).arrayBuffer());
    const ascii=String.fromCharCode(...prefix);
    let ext;
    if(ascii.startsWith('\x1a\x45\xdf\xa3')&&ascii.includes('\x42\x82\x84webm'))ext='webm';
    if(ascii.slice(4,8)==='ftyp'&&/^(?:iso[m2-9]|mp4[12]|avc1|dash|M4V |msdh|cmfc|MSNV|XAVC)$/.test(ascii.slice(8,12))){
      const n=new DataView(prefix.buffer).getUint32(0);
      if(n>=16&&n<=blob.size)ext='mp4';
    }
    if(!ext||type&&type!=='application/octet-stream'&&type!=='video/'+ext&&
       !(ext==='mp4'&&type==='video/x-m4v'))throw new TypeError('format');
    const mime='video/'+ext;
    return {ext,blob:blob.type===mime?blob:blob.slice(0,blob.size,mime)};
  };
  PC.openVideoFile=async video=>{
    if(!PC.playingVideo(video))throw new Error('changed');
    const src=video.currentSrc;
    let file=video.srcObject;
    if(!file){
      if(network.test(src))return null;
      // An MSE object URL has no backing file. A local fetch fails for it;
      // recording is offered separately, and never starts on a failed read.
      let response;
      try{response=await fetch(src,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})}
      catch(error){if(local.test(src)&&error.name==='TypeError')return null;throw error}
      if(!response.ok||!response.body)throw new Error('format');
      if(Number(response.headers.get('content-length'))>maxBytes){
        await response.body.cancel();throw new Error('size');
      }
      file=await response.blob();
    }
    return (await PC.validateVideo(file)).blob;
  };
})();
