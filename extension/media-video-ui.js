// A stream cannot be saved as its original file. Never start a real-time
// recording just because the user clicked the ordinary download button.
(()=>{
  'use strict';
  const PC=globalThis.PC;
  let active=false;
  const time=seconds=>{
    const value=Math.max(0,Math.round(seconds));
    return Math.floor(value/60)+':'+String(value%60).padStart(2,'0');
  };
  PC.requestRecording=async({host,video,current,number})=>{
    if(active)throw new Error('busy');
    if(!PC.recordVideo||!video.captureStream||!globalThis.MediaRecorder||PC.protectedVideo(video)||
       !Number.isFinite(video.duration)||!video.seekable.length||video.seekable.start(0)>.1)
      throw new Error('unsupported');
    const {element,shadow}=host('div','video-copy');
    const node=(name,text)=>{
      const el=document.createElement(name);
      if(text)el.textContent=text;
      return el;
    };
    const box=node('section'),title=node('strong','Видео '+number+' · '+time(video.duration));
    const text=node('p','У плеера нет готового файла. Можно записать ролик с начала в WebM. Оставьте вкладку открытой до конца воспроизведения.');
    const actions=node('div'),start=node('button','Записать с начала'),cancel=node('button','Пропустить');
    const progress=node('progress'),controller=new AbortController();
    progress.hidden=true;progress.max=video.duration;progress.value=0;
    progress.setAttribute('aria-label','Записано');
    box.className='video-copy';box.setAttribute('role','dialog');
    title.id='video-title';box.setAttribute('aria-labelledby',title.id);
    actions.append(cancel,start);box.append(title,text,progress,actions);shadow.append(box);
    const previous=document.activeElement;
    active=true;
    const stop=()=>controller.abort();
    const escape=e=>{if(e.key==='Escape'&&e.isTrusted)stop()};
    const watch=setInterval(()=>{if(!element.isConnected||!current())stop()},1000);
    const expiry=setTimeout(stop,60000);
    try{
      document.body.append(element);
      window.addEventListener('pagehide',stop);
      document.addEventListener('keydown',escape,true);
      cancel.onclick=e=>{if(e.isTrusted)stop()};
      return await new Promise((resolve,reject)=>{
        controller.signal.addEventListener('abort',()=>{
          if(!start.disabled)reject(new DOMException('Отменено','AbortError'));
        },{once:true});
        start.onclick=e=>{
          if(!e.isTrusted||start.disabled)return;
          if(!current()){stop();return}
          clearTimeout(expiry);
          start.disabled=true;start.hidden=true;cancel.textContent='Отменить запись';
          progress.hidden=false;
          title.textContent='Идёт запись · 0:00 из '+time(video.duration);
          text.textContent='Оставьте вкладку активной. Пауза или перемотка прервёт запись.';
          cancel.focus({preventScroll:true});
          const rect=video.getBoundingClientRect();
          if(rect.bottom<60||rect.top>innerHeight-100)video.scrollIntoView({block:'center',behavior:'instant'});
          PC.recordVideo(video,{signal:controller.signal,onProgress:(elapsed,total)=>{
            title.textContent='Идёт запись · '+time(elapsed)+' из '+time(total);
            progress.value=elapsed;
          }}).then(file=>controller.signal.aborted?reject(new DOMException('Отменено','AbortError')):resolve(file),reject);
        };
        start.focus({preventScroll:true});
      });
    }finally{
      clearTimeout(expiry);clearInterval(watch);
      window.removeEventListener('pagehide',stop);
      document.removeEventListener('keydown',escape,true);
      const focused=document.activeElement===element;
      active=false;element.remove();
      if(focused&&previous?.isConnected)previous.focus({preventScroll:true});
    }
  };
})();
