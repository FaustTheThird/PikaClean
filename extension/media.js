(()=>{
  'use strict';
  const PC=globalThis.PC;
  const openSettings=async()=>{
    try{return await chrome.runtime.sendMessage({type:'pc-center',page:'media'})}
    catch{return false}
  };
  const markers=PC.mediaPictureSelector+',.story-block_type_video,.story-block_type_gif,.story-block_type_audio,video,audio,[data-role="player"],[data-video-url],[data-audio-url]';
  const issues={
    permission:'Chrome нужен доступ к загрузкам.',
    host:'Разрешите доступ к медиа Пикабу в настройках расширения.',
    protected:'Поток защищён. Скачивание недоступно.',
    network:'Не удалось получить все части видео. Обновите пост и повторите загрузку.',
    directory:'Проверьте доступ к выбранной папке.',
    path:'Проверьте имя папки для загрузок.',
    busy:'Загрузка уже идёт. Дождитесь её завершения.',
    file:'Не все файлы удалось загрузить.',
    placeholder:'Пикабу прислал заглушку. Она не сохранена. Откройте фото в посте и повторите.',
    local:'Не удалось прочитать открытое фото. Обновите пост и повторите. Для встроенного фото лимит 16 МБ.',
    invalid:'Не удалось проверить ссылки на файлы.',
    version:'Для видео из вкладки нужен Chrome 148 или новее.',
    video:'Не удалось сохранить видео. Запустите ролик в посте и попробуйте ещё раз.',
    unsupported:'Этот плеер не даёт сохранить видео.',
    folded:'Для записи потока раскройте пост и снова нажмите на стрелку у видео.',
    size:'Видео больше 1 ГиБ. Сохранение из вкладки недоступно.',
    cancelled:'Видео пропущено.',
    recording:'Запись прервалась. Неполное видео не сохранено.',
    disabled:'PikaClean на паузе.',
    changed:'Папка изменилась. Нажмите кнопку ещё раз.',
    blocked:'Пикабу ограничил доступ. Загрузка остановлена.'
  };
  function idOf(el){
    const fromLink=()=>el.querySelector('.story__header .story__title-link')?.pathname?.match(/_(\d+)\/?$/)?.[1];
    return el.dataset.storyId||fromLink()||(el.matches(PC.directSelector)&&location.pathname.match(/_(\d+)\/?$/)?.[1]);
  }
  PC.createMedia=({host,getSettings,notify,mode,initial})=>{
    const update=value=>{mode=value==='directory'?'directory':'downloads'};
    update(mode);
    chrome.storage.onChanged.addListener((diff,area)=>{
      if(area==='local'&&diff.pcMediaMode)update(diff.pcMediaMode.newValue);
    });
    const rows=new WeakMap(),busy=new Set();
    const marks=PC.createMediaMarks({initial,urlsOf,refreshHover:()=>hover.refresh()});
    const hover=PC.createMediaHover({host,idOf,download,busy,notify,marks});
    document.addEventListener('loadeddata',e=>{
      if(e.isTrusted&&e.target?.localName==='video')marks.update(rows.get(e.target.closest('article.story')));
    },true);
    function removeButton(el){
      marks.forget(rows.get(el));
      rows.get(el)?.element.remove();rows.delete(el);
    }
    function forget(el){
      hover.track(el,false);removeButton(el);
    }
    function available(el){
      return getSettings().enabled&&PC.validStoryId(idOf(el))&&!!el.querySelector(markers);
    }
    function track(el,show){
      hover.track(el,show);
      if(!show||!getSettings().mediaButton||!available(el)){removeButton(el);return}
      const main=el.querySelector(':scope > .story__main');
      if(!main){forget(el);return}
      const footer=main.querySelector('.story__footer');
      const target=footer?.querySelector('.story__tools')||footer||main.querySelector(':scope > .story__content-wrapper');
      if(!target){removeButton(el);return}
      const old=rows.get(el);
      if(old?.element.parentElement===target){marks.update(old);return}
      removeButton(el);
      const {element,shadow}=host('span','media');
      const button=document.createElement('button');
      button.type='button';button.className='mini download-post';
      button.title='Скачать медиа из поста';button.setAttribute('aria-label',button.title);
      button.append(PC.uiIcon('download'));
      button.onclick=e=>{
        e.preventDefault();e.stopPropagation();
        if(e.isTrusted&&element.closest('article.story')===el)download(el,undefined,e.shiftKey);
      };
      const row={element,button,card:el};
      shadow.append(button);rows.set(el,row);target.append(element);marks.watch(row);
    }
    function urlsOf(el,displayed,players){
      // Ignore only PikaClean's compact layout while reading sources. Leave
      // site spoilers, age gates and hidden media untouched, even on errors.
      const folded=el.dataset.pcShort==='folded'&&el.querySelector('[data-pc-ui="excerpt"]');
      try{
        if(folded)el.dataset.pcShort='open';
        return PC.mediaSources(el,displayed,players).map(x=>x.url);
      }finally{if(folded)el.dataset.pcShort='folded'}
    }
    async function sendVideo(el,player,job){
      const {id,mode,repeat,number,urls:[ref]}=job;
      const {video,src,object}=player;
      function current(){
        if(!el.isConnected||idOf(el)!==id||!available(el)||!el.contains(video)||
           video.currentSrc!==src||video.srcObject!==object)return false;
        if(el.dataset.pcShort==='folded'){
          const visible=new Map();
          urlsOf(el,undefined,visible);
          return visible.get(ref)?.video===video;
        }
        return PC.mediaItemAt(el,video)?.url===ref;
      }
      if(!current())return {issue:'video'};
      const state=await chrome.runtime.sendMessage({type:'pc-video-check',id,mode,ref,repeat,probe:new Blob()});
      if(!state?.ready)return state;
      let file;
      try{
        file=await PC.openVideoFile(video);
        if(!current())return {issue:'video'};
        if(!file){
          const url=PC.videoManifest(video);
          if(url){
            const result=await PC.downloadStream({host,job,video,url,current});
            if(result.issue!=='unsupported')return result;
            if(!current())return {issue:'video'};
          }
          if(el.dataset.pcShort==='folded')return {issue:'folded'};
          if(!src.startsWith('blob:')&&!src.startsWith('https:'))return {issue:'unsupported'};
          file=await PC.requestRecording({host,video,current,number});
        }
      }catch(e){
        if(e.name==='AbortError')return {issue:'cancelled'};
        return {issue:['size','unsupported','busy'].includes(e.message)?e.message:
          e.message==='format'||e.message==='changed'?'video':'recording'};
      }
      if(!current())return {issue:'video'};
      return chrome.runtime.sendMessage({...job,video:file});
    }
    async function submit(el,message,displayed,players){
      const {id,mode,urls}=message;
      function send(job){
        if(displayed?.size)job.displayed=job.urls.map(url=>displayed.get(url)||null);
        return chrome.runtime.sendMessage(job);
      }
      // Most batches still use one message. Bound the encoded payload for
      // large galleries, and resolve object URLs one at a time in this tab.
      const blobs=urls.some(url=>url.startsWith('blob:')||players.has(url));
      if(!blobs&&urls.reduce((size,url)=>size+url.length,0)<=24*1024*1024)
        return send(message);
      if(blobs&&mode==='downloads'&&!await chrome.runtime.sendMessage({type:'pc-media-permission',mode,id}))
        return {issue:'permission'};
      const batch={mode,total:urls.length,done:0,skipped:0,pending:0};
      for(const [index,source] of urls.entries()){
        let url=source;
        if(source.startsWith('blob:')){
          try{url=await PC.blobToInline(source)}
          catch{batch.issue='local';continue}
        }
        if(!el.isConnected||idOf(el)!==id||!available(el)){batch.issue='file';break}
        const job={...message,urls:[url],number:message.number||index+1};
        const result=players.has(source)?await sendVideo(el,players.get(source),job):await send(job);
        if(!result)throw new Error('No response');
        for(const key of ['done','pending','skipped'])batch[key]+=result[key]||0;
        if(result.untracked)batch.untracked=true;
        if(result.issue){
          batch.issue=result.issue;
          if(!['file','placeholder','video','cancelled','recording','unsupported','protected','size','folded'].includes(result.issue))break;
        }
      }
      return batch;
    }
    async function download(el,selected,repeat=false){
      if(!el.isConnected||!available(el))return;
      const id=idOf(el);
      if(busy.has(id)){notify(issues.busy);return}
      const displayed=mode==='directory'?new Map():undefined;
      const players=new Map();
      let urls=urlsOf(el,displayed,players);
      let number;
      if(selected!==undefined){
        number=urls.indexOf(selected)+1;
        if(!number){notify('Файл больше недоступен. Наведите курсор ещё раз.');return}
        if(number>200){notify('Можно скачать только первые 200 вложений.');return}
        urls=[selected];
      }
      if(!chrome.runtime?.sendMessage){notify('Загрузка доступна в расширении Chrome.');return}
      const destination=mode;
      const button=rows.get(el)?.button;
      if(button){button.disabled=true;button.setAttribute('aria-busy','true')}
      busy.add(id);hover.refresh();
      const delay=setTimeout(()=>{if(!players.size)notify(!urls.length?'Жду загрузки вложений…':number?'Загружаю файл…':'Загружаю файлы из поста · '+urls.length)},600);
      try{
        // A revealed photo may still be decoding after the site removes its
        // cover. Retry only on an explicit click, never scroll or reveal it.
        if(!urls.length){
          for(const wait of [120,240,480,750]){
            await new Promise(resolve=>setTimeout(resolve,wait));
            if(!el.isConnected||idOf(el)!==id||!available(el))return;
            urls=urlsOf(el,displayed,players);
            if(urls.length)break;
          }
        }
        if(!urls.length){
          notify(el.querySelector('video')?'Запустите видео в посте и повторите. Закрытые плееры не поддерживаются.':
            'Нет доступных файлов. Раскройте медиа в посте и дождитесь загрузки.');return;
        }
        if(urls.length>200){notify('В посте больше 200 файлов. Загрузка не началась.');return}
        const message={type:'pc-media',id,urls,mode:destination};
        if(number)message.number=number;
        if(repeat)message.repeat=true;
        const result=await submit(el,message,displayed,players);
        if(!result)throw new Error('No response');
        const {done,total,issue,skipped=0,pending=0}=result;
        if(total&&skipped===total){
          notify('Уже скачано. Для повторной загрузки зажмите Shift при клике.');return;
        }
        if(total&&skipped+pending===total){notify('Загрузка ещё идёт.');return}
        const prefix=number&&done?(result.mode==='directory'?'Файл сохранён в папку':'Файл передан в загрузки Chrome'):
          total&&(done||!issue)?(result.mode==='directory'?'Сохранено в папку':'Передано в загрузки Chrome')+' · '+done+' из '+(total-skipped-pending):'';
        const reason=issue==='file'&&!done?'Не удалось скачать файлы.':issues[issue];
        const text=[prefix,skipped&&'Уже скачано · '+skipped,pending&&'В процессе · '+pending,reason,
          result.untracked&&'Не удалось запомнить отметку'].filter(Boolean).join('. ');
        if(['permission','directory','host','path'].includes(issue))notify(text,openSettings,'Настроить');
        else notify(text);
      }catch{notify('Связь с расширением потеряна. Проверьте загрузки перед повтором.')}
      finally{
        clearTimeout(delay);busy.delete(id);hover.refresh();marks.update(rows.get(el));
        if(button){button.disabled=false;button.removeAttribute('aria-busy')}
      }
    }
    return {track,forget,download,available,sync:hover.sync};
  };

  PC.mountMedia=({section,node,toggle,button,notify,getSettings,sync})=>{
    const {body,details}=section('Скачивание медиа','download');
    const hint=text=>node('p','hint',text);
    body.append(toggle('mediaHover','Кнопка при наведении на фото и видео'),
      toggle('mediaButton','Кнопка под постом для всех файлов'),
      toggle('mediaByPost','Создавать подпапку поста'),
      hint('Галочка означает, что файл уже скачан. Для новой копии зажмите Shift при клике. Для 18+ сначала откройте медиа на Пикабу.'),
      hint('Дождитесь, пока появится длительность ролика. Для скачивания по частям можно поставить видео на паузу. Если собрать MP4 не получится, PikaClean может предложить запись в WebM.'));
    if(location.protocol!=='chrome-extension:'){
      body.append(button('link','Настроить папку в центре…',async()=>{
        if(!await openSettings())notify('Откройте «Медиа» в настройках расширения Chrome.');
      }));
      return;
    }
    const dir=globalThis.PCMediaDirectory,store=chrome.storage.local;
    const downloads=node('div','composer'),custom=node('div','composer');
    const title=node('h3','pc-media-title','Куда сохранять'),destination=node('strong','pc-destination');
    const sample=hint(''),error=node('p','error'),notice=hint('');
    error.setAttribute('role','alert');notice.setAttribute('role','status');
    const field=node('input','entry');
    field.id='pc-media-folder';field.maxLength=120;field.placeholder='PikaClean';field.autocomplete='off';
    const caption=node('label','','Подпапка в загрузках Chrome');caption.htmlFor=field.id;
    let handle=null,folder='PikaClean',useDirectory=false,version=0;
    function preview(){
      destination.textContent=useDirectory?(handle?.name||'Папка недоступна'):'Загрузки Chrome';
      sample.textContent=[useDirectory?handle?.name||'…':folder,getSettings().mediaByPost?'Пост 12345':'','pikabu-12345-001.jpg'].filter(Boolean).join('  /  ');
    }
    sync.push(preview);
    function showError(text=''){error.textContent=text;error.hidden=!text}
    function action(text,fn){
      const b=button('link',text,async()=>{
        if(b.disabled)return;
        b.disabled=true;showError();
        try{await fn()}
        catch(e){
          if(e.name!=='AbortError')showError(e.name==='NotAllowedError'?'Chrome не разрешил запись. Выберите другую папку.':
            'Не удалось сохранить выбор. Проверьте разрешения Chrome и доступ к хранилищу расширения.');
        }finally{b.disabled=false;await refresh()}
      });
      return b;
    }
    const save=action('Сохранить',async()=>{
      let value;
      try{value=dir.folderParts(field.value).join('/')}
      catch{
        field.setAttribute('aria-invalid','true');field.focus();
        showError('Введите имя или путь вида Фото/Пикабу. Для папки на диске нажмите «Выбрать папку на диске».');return;
      }
      await store.set({pcMediaFolder:value});field.value=value;notify('Папка для загрузок сохранена.');
    });
    field.oninput=()=>{field.removeAttribute('aria-invalid');showError()};
    field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save.click()}};
    const row=node('div','row');row.append(field,save);
    const permission=(text,access)=>action(text,async()=>{
      if(!await chrome.permissions.request(access))showError('Доступ не предоставлен. Загрузка не начнётся без разрешения.');
    });
    const permit=permission('Разрешить загрузки Chrome',dir.accessToDownloads);
    const host=permission('Разрешить доступ к медиа Пикабу',dir.accessToMedia);
    const grant=action('Вернуть доступ к папке',async()=>{
      if(!await dir.grant(handle))showError('Не удалось получить доступ. Выберите папку повторно.');
    });
    const choose=action('Выбрать папку на диске…',async()=>{
      await dir.choose();
      await store.set({pcMediaMode:'directory'});
    });
    const reset=action('Вернуться к загрузкам Chrome',async()=>{
      await dir.forget();
      await store.remove('pcMediaMode');
      notify('Файлы в прежней папке сохранены.');
    });
    downloads.append(caption,row,permit);
    custom.append(grant,host,choose,reset);
    const clearMarks=action('Очистить отметки',async()=>{
      const ok=await chrome.runtime.sendMessage({type:'pc-media-clear'}).catch(()=>false);
      if(ok)notify('Отметки очищены. Файлы остались на диске.');
      else showError('Не удалось очистить отметки.');
    });
    body.append(title,destination,sample,downloads,notice,custom,error,
      hint('При выборе папки на диске Chrome запросит право записи и доступ к медиа Пикабу. Уже существующие файлы останутся на месте.'),
      node('h3','pc-media-title','Скачанные файлы'),
      hint('Кнопка под постом скачивает только недостающие файлы. PikaClean помнит 5 000 последних отметок. Очистка оставит файлы на диске.'),
      clearMarks);
    async function refresh(){
      const seq=++version;
      try{
        const [settings,canDownload,canFetch]=await Promise.all([
          store.get(['pcMediaFolder','pcMediaMode']),
          chrome.permissions.contains(dir.accessToDownloads),
          chrome.permissions.contains(dir.accessToMedia)
        ]);
        const mode=settings.pcMediaMode==='directory';
        const selected=mode?await dir.read().catch(()=>null):null;
        const allowed=selected&&await selected.queryPermission({mode:'readwrite'}).catch(()=>null)==='granted';
        if(seq!==version)return;
        if(!field.value||field.value===folder)field.value=settings.pcMediaFolder||'PikaClean';
        folder=settings.pcMediaFolder||'PikaClean';handle=selected;useDirectory=mode;
        preview();
        downloads.hidden=mode;permit.hidden=canDownload;
        grant.hidden=!mode||!handle||allowed;host.hidden=!mode||canFetch;reset.hidden=!mode;
        choose.hidden=typeof globalThis.showDirectoryPicker!=='function';
        choose.textContent=mode?'Сменить папку…':'Выбрать папку на диске…';
        notice.textContent=mode?(!allowed?'Нужно подтвердить доступ к папке.':!canFetch?'Разрешите доступ к медиа, чтобы записывать файлы в эту папку.':'Папка готова к записи.'):
          canDownload?'':'Разрешение можно дать сейчас или при первом скачивании.';
        notice.hidden=!notice.textContent;
      }catch{if(seq===version)showError('Настройки папки недоступны. Откройте центр заново.')}
    }
    details.addEventListener('toggle',()=>{if(details.open)refresh()});
    window.addEventListener('focus',()=>{if(details.open)refresh()});
    chrome.storage.onChanged.addListener((diff,area)=>{
      if(area==='local'&&(diff.pcMediaMode||diff.pcMediaFolder)&&details.open)refresh();
    });
    showError();refresh();
  };
})();
