// The original player stays untouched while its explicit playlist is read.
// A port ties cancellation and progress to this one user-initiated transfer.
(()=>{
  'use strict';
  const PC=globalThis.PC;
  let active=false;
  PC.downloadStream=async({host,job,video,url,current})=>{
    if(active)return {issue:'busy'};
    if(!Number.isFinite(video.duration)||video.duration<=0)return {issue:'unsupported'};
    const {id,mode,repeat,number,urls:[ref]}=job;
    const {element,shadow}=host('div','video-transfer');
    const box=document.createElement('section'),title=document.createElement('strong');
    const label=document.createElement('p'),bar=document.createElement('progress');
    const row=document.createElement('div'),permit=document.createElement('button'),cancel=document.createElement('button');
    box.className='video-copy';box.setAttribute('aria-label','Скачивание видео');
    title.textContent='Видео '+number+' · проверяю список частей';
    label.textContent='Вкладку можно свернуть. Оставьте пост открытым до сохранения.';
    bar.setAttribute('aria-label','Скачано частей');
    cancel.textContent='Отменить';permit.textContent='Разрешить';permit.hidden=true;
    row.append(cancel,permit);box.append(title,label,bar,row);shadow.append(box);document.body.append(element);
    let port,finish,writing=false,closed=false;
    const result=new Promise(resolve=>{finish=resolve});
    const stop=()=>{
      if(writing||closed)return;
      try{port?.postMessage({cancel:true})}catch{}
      finish({issue:'cancelled'});
    };
    const escape=e=>{if(e.key==='Escape'&&e.isTrusted)stop()};
    const watch=setInterval(()=>{if(!element.isConnected||PC.protectedVideo(video))stop()},1000);
    function start(){
      if(closed||!current())return stop();
      const p=port=chrome.runtime.connect({name:'pc-segments'});
      p.onDisconnect.addListener(()=>{
        void chrome.runtime.lastError;
        if(!closed&&p===port)finish({issue:'network'});
      });
      p.onMessage.addListener(msg=>{
        if(closed||p!==port)return;
        if(msg.result?.issue==='streamAccess'){
          port=null;p.disconnect();
          title.textContent='Доступ к видео Пикабу';
          label.textContent='Чтобы скачать части ролика, разрешите PikaClean обращаться к медиа на Пикабу.';
          bar.hidden=true;permit.hidden=false;permit.focus({preventScroll:true});
          return;
        }
        if(msg.result)return finish(msg.result);
        if(msg.writing){
          writing=true;title.textContent='Сохраняю MP4';cancel.disabled=true;
          label.textContent='Видео собрано. Завершаю сохранение.';return;
        }
        const {done,total,used}=msg.progress;
        title.textContent=done===total?'Собираю MP4':'Видео '+number+' · '+done+' из '+total+' частей';
        label.textContent=(used/1048576).toFixed(1).replace('.',',')+' МБ · вкладку можно свернуть';
        bar.max=total;bar.value=done;
      });
      p.postMessage({id,mode,repeat,number,ref,url,duration:video.duration});
    }
    active=true;
    try{
      window.addEventListener('pagehide',stop);
      document.addEventListener('keydown',escape,true);
      cancel.onclick=e=>{if(e.isTrusted)stop()};
      permit.onclick=async e=>{
        if(!e.isTrusted||permit.disabled)return;
        permit.disabled=true;
        try{
          if(!await chrome.runtime.sendMessage({type:'pc-stream-permission',id}))return finish({issue:'host'});
          permit.hidden=true;bar.hidden=false;
          title.textContent='Проверяю список частей';label.textContent='Вкладку можно свернуть.';
          start();
        }catch{finish({issue:'network'})}
      };
      start();return await result;
    }finally{
      active=false;closed=true;clearInterval(watch);
      port?.disconnect();element.remove();
      window.removeEventListener('pagehide',stop);
      document.removeEventListener('keydown',escape,true);
    }
  };
})();
