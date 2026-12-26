// Called only for an explicitly confirmed recording in the post's own player.
// Never request another source, user media, display capture or playback keys.
(()=>{
  'use strict';
  const PC=globalThis.PC||={};
  const active=new WeakSet(),limit=1024**3;
  const hidden=[
    '[data-pc-hidden]','[data-pc-mode="collapse"]','[data-pc-short="folded"]','[hidden]','[inert]',
    '[aria-hidden="true"]','[data-locked="true"]','[data-closed="true"]','[data-restricted="true"]',
    '[data-role="paywall"]','.paywall','.locked','.blurred','.story-block_hidden','.story-block_locked',
    '.story__content_hidden','details:not([open])','.spoiler:not(.spoiler_open,.spoiler_show,.spoiler_opened,[aria-expanded=true])'
  ].join(',');
  const denied='Защищённое видео записать нельзя.';
  const changed='Источник видео изменился. Запись остановлена.';
  const failed='Не удалось записать воспроизводимое видео.';
  const empty='В записи нет изображения. Файл не сохранён.';
  const cancelled=()=>new DOMException('Запись отменена.','AbortError');
  function allowedSource(video){
    if(video.srcObject||!video.currentSrc)return false;
    try{
      const url=new URL(video.currentSrc);
      if(url.protocol==='blob:')return url.origin==='https://pikabu.ru';
      return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
        /^(?:[a-z\d-]+\.)*pikabu\.ru$/.test(url.hostname);
    }catch{return false}
  }
  function visible(video){
    if(!video.isConnected||video.ownerDocument!==document||document.hidden||video.closest(hidden))return false;
    if(video.checkVisibility&&!video.checkVisibility({opacityProperty:true,visibilityProperty:true,contentVisibilityAuto:true}))return false;
    const rect=video.getBoundingClientRect();
    if(rect.width<2||rect.height<2)return false;
    for(let n=video;n;n=n.parentElement){
      const style=getComputedStyle(n);
      if(style.opacity==='0'||style.visibility!=='visible'||style.contentVisibility==='hidden'||
        /\bblur\((?!0(?:px)?\))/.test(style.filter))return false;
      if(n.matches('article.story'))break;
    }
    return true;
  }
  function wait(target,type,signal,ms,error){
    return new Promise((resolve,reject)=>{
      if(signal?.aborted)return reject(signal.reason);
      const finish=err=>{
        clearTimeout(timeout);
        signal?.removeEventListener('abort',abort);
        target.removeEventListener(type,done);
        target.removeEventListener('error',bad);
        if(err)reject(err);else resolve();
      };
      const done=()=>finish(),abort=()=>finish(signal.reason),bad=()=>finish(new Error(error));
      const timeout=ms?setTimeout(bad,ms):null;
      target.addEventListener(type,done,{once:true});
      target.addEventListener('error',bad,{once:true});
      signal?.addEventListener('abort',abort,{once:true});
    });
  }

  // Inspect the recorded WebM itself. A "live" track can still be silent or
  // black. The only secondary player is detached, muted and uses this Blob.
  async function checkRecording(blob,total,signal){
    if(blob.size<128)throw new Error(empty);
    const test=document.createElement('video'),canvas=document.createElement('canvas');
    const url=URL.createObjectURL(blob);
    try{
      test.muted=true;test.playsInline=true;test.preload='auto';test.src=url;
      await wait(test,'loadeddata',signal,9000,failed);
      if(!test.videoWidth||!test.videoHeight||test.duration<total*.9-.4)throw new Error(failed);
      canvas.width=32;canvas.height=18;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(!ctx)throw new Error(failed);
      for(const fraction of [0,.28,.63,.88]){
        if(fraction){
          test.currentTime=total*fraction;
          await wait(test,'seeked',signal,5000,failed);
        }
        ctx.drawImage(test,0,0,canvas.width,canvas.height);
        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        for(let i=0;i<pixels.length;i+=4)if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>8)return;
      }
      throw new Error(empty);
    }finally{
      test.removeAttribute('src');test.load();URL.revokeObjectURL(url);
    }
  }

  async function recordVideo(video,{signal,onProgress}={}){
    if(signal?.aborted)throw cancelled();
    if(!(video instanceof HTMLVideoElement)||typeof video.captureStream!=='function'||typeof MediaRecorder==='undefined')
      throw new Error('В этом браузере нет записи из плеера.');
    if(active.has(video))throw new Error('Это видео уже записывается.');
    if(video.mediaKeys)throw new Error(denied);
    const total=video.duration;
    if(!allowedSource(video)||video.error||!visible(video)||video.readyState<2||
       !video.videoWidth||!video.videoHeight||!Number.isFinite(total)||total<=0||video.seeking)
      throw new Error('Сначала откройте видео и дождитесь начала воспроизведения.');
    if(!video.seekable.length||video.seekable.start(0)>.1)
      throw new Error('Плеер не позволяет вернуться к началу ролика.');

    const old={src:video.currentSrc,attr:video.getAttribute('src'),time:video.currentTime,
      rate:video.playbackRate,paused:video.paused,loop:video.loop,article:video.closest('article.story')};
    const id=old.article?.dataset.storyId;
    const same=()=>!video.srcObject&&video.currentSrc===old.src&&video.getAttribute('src')===old.attr&&
      video.closest('article.story')===old.article&&old.article?.dataset.storyId===id;
    const life=new AbortController(),live=life.signal;
    const listen=(target,name,fn)=>target?.addEventListener(name,fn,{signal:live});
    const fail=reason=>life.abort(new Error(reason));
    let stream,recorder,phase='preparing',timer,resume=!old.paused;
    let size=0,lastPosition=0,lastStep=0,start=0;
    const parts=[];
    const report=t=>{try{onProgress?.(t,total)}catch{}};
    function guardVideo(){
      if(video.mediaKeys)return fail(denied);
      if(!same()||!Number.isFinite(video.duration)||Math.abs(video.duration-total)>Math.max(.25,total*.01))return fail(changed);
      if(!visible(video)){resume=false;return fail('Видео скрыто. Запись остановлена.')}
      if(phase!=='recording')return;
      const time=video.currentTime,now=performance.now();
      if(video.seeking||time<lastPosition-.1)return fail('Видео перемотано. Запись остановлена.');
      if(video.loop||video.playbackRate!==1)return fail('Скорость или повтор изменены. Запись остановлена.');
      if(time>lastPosition+.01){lastPosition=time;lastStep=now}
      if(now-lastStep>20000||now-start>total*1350+40000)return fail('Видео перестало воспроизводиться. Запись остановлена.');
      report(Math.min(time,total));
    }
    active.add(video);
    try{
      listen(signal,'abort',()=>life.abort(cancelled()));
      listen(video,'encrypted',()=>fail(denied));
      listen(video,'waitingforkey',()=>fail(denied));
      for(const type of ['emptied','loadstart','abort'])listen(video,type,()=>fail(changed));
      listen(video,'error',()=>fail(failed));
      listen(document,'visibilitychange',guardVideo);
      listen(window,'pagehide',()=>{resume=false;life.abort(cancelled())});
      listen(video,'seeking',()=>{if(phase==='recording')fail('Видео перемотано. Запись остановлена.')});
      listen(video,'ratechange',()=>{if(phase==='recording'&&video.playbackRate!==1)fail('Скорость воспроизведения изменилась.')});
      listen(video,'pause',()=>{
        if(phase==='recording'&&video.paused&&!video.ended){
          resume=false;fail('Плеер поставлен на паузу. Запись остановлена.');
        }
      });
      if(!video.paused)video.pause();
      video.loop=false;video.playbackRate=1;
      if(video.currentTime!==0||video.ended){
        video.currentTime=0;
        await wait(video,'seeked',live,12000,'Не удалось перемотать видео к началу.');
      }
      if(video.readyState<2)await wait(video,'loadeddata',live,12000,failed);
      guardVideo();live.throwIfAborted();
      if(video.currentTime>.1||!video.paused)throw new Error('Не удалось начать запись с первого кадра.');
      try{stream=video.captureStream()}catch{throw new Error('Плеер не разрешил запись этого видео.')}
      const track=stream.getVideoTracks()[0];
      if(!track||!track.enabled||track.readyState!=='live')throw new Error(failed);
      const audio=stream.getAudioTracks().length?',opus':'';
      const mimeType=['video/webm;codecs=vp8'+audio,'video/webm;codecs=vp9'+audio,'video/webm']
        .find(m=>MediaRecorder.isTypeSupported(m));
      if(!mimeType)throw new Error('Браузер не может записать видео в WebM.');
      const videoBitsPerSecond=Math.min(16000000,Math.max(1500000,video.videoWidth*video.videoHeight*4));
      try{recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond})}
      catch{throw new Error(failed)}
      listen(recorder,'dataavailable',event=>{
        if(!event.data.size)return;
        size+=event.data.size;
        if(size>limit){fail('Запись больше 1 ГиБ. Файл не сохранён.');return}
        parts.push(event.data);
      });
      listen(video,'waiting',()=>{if(recorder.state==='recording')recorder.pause()});
      listen(video,'playing',()=>{if(recorder.state==='paused')recorder.resume()});
      listen(video,'ended',()=>{
        if(video.ended&&recorder.state!=='inactive')recorder.stop();
      });
      // When no timeslice is supplied Chrome can finalize WebM timing and
      // seek information at stop. Bound memory for larger clips by counting
      // chunks as they arrive, in addition to the size check on the result.
      try{
        if(total*(videoBitsPerSecond+192000)/8<=128*1024**2)recorder.start();
        else recorder.start(1000);
      }catch{throw new Error(failed)}
      phase='recording';
      start=lastStep=performance.now();
      timer=setInterval(guardVideo,200);
      const stopped=wait(recorder,'stop',live,0,failed);
      try{video.play().catch(()=>fail('Плеер не запустился. Сначала воспроизведите ролик вручную.'))}
      catch{fail(failed)}
      report(0);
      await stopped;
      guardVideo();live.throwIfAborted();
      if(!video.ended||video.currentTime<total-.15||performance.now()-start<total*850-250)
        throw new Error('Воспроизведение завершилось раньше времени. Файл не сохранён.');
      phase='checking';
      const result=new Blob(parts,{type:'video/webm'});
      parts.length=0;
      await checkRecording(result,total,live);
      guardVideo();live.throwIfAborted();
      report(total);live.throwIfAborted();
      return result;
    }finally{
      clearInterval(timer);
      life.abort();
      if(recorder&&recorder.state!=='inactive')try{recorder.stop()}catch{}
      for(const t of stream?.getTracks()||[])t.stop();
      parts.length=0;
      try{
        if(same()){
          video.pause();video.loop=old.loop;video.playbackRate=old.rate;
          if(!video.error&&!video.mediaKeys&&Math.abs(video.currentTime-old.time)>.001){
            video.currentTime=old.time;
            if(video.seeking)await wait(video,'seeked',null,1200,failed).catch(()=>{});
          }
          if(resume&&same()&&!video.mediaKeys&&visible(video))video.play().catch(()=>{});
        }
      }catch{}finally{active.delete(video)}
    }
  }
  PC.recordVideo=recordVideo;
})();
