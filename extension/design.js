// Preferences shared by the toolbar, the feed and the full settings page.
(()=>{
 'use strict';
 const v4Defaults={mediaButton:true,mediaHover:true,mediaByPost:false,feedReserve:2,stableScroll:true,unloadMedia:false,adaptive:true,
   auditHistory:false,gallery:false,newComments:false,commentNav:false,compactFeed:false,cleanFocus:false,
   feedWidth:940,feedFont:18,feedGap:20,quickSections:['Реакции на пост','Скорость и диагностика','Текст и обсуждения','Читать позже и заметки']};
 const int=(k,min,max)=>value=>Number.isInteger(value)&&value>=min&&value<=max?value:v4Defaults[k];
 Object.assign(PC.defaults,v4Defaults);
 Object.assign(PC.validators,{feedReserve:int('feedReserve',0,3),feedWidth:int('feedWidth',680,1160),
   feedFont:int('feedFont',15,24),feedGap:int('feedGap',8,44),quickSections:x=>Array.isArray(x)?
   [...new Set(x.filter(k=>typeof k==='string'&&k&&k.length<80))].slice(0,6):[...v4Defaults.quickSections]});
 PC.v4Defaults=v4Defaults;
 // Common words people use in the feed, even when the setting has a different name.
 PC.searchTerms={
   'Скачивание медиа':'скачать загрузки папка файлы фото видео gif 18+ сохранить наведение курсор мышь по одному',
   'Скорость и диагностика':'стабилизация прокрутки тормоза память плавность прыжки страницы подгрузка автозагрузка запас экраны',
   'Умные фильтры':'байт антибайт смм маркетинг кармадрочеры повтор инфоповоды новости динамический рейтинг',
   'Реакции на пост':'эмодзи эмоджи смайлы клоун какашка петух череп ёлка робот баян',
   'Вес реакций':'взвешенные реакции баллы',
   'Читалка и управление':'комментарии галерея клавиатура видео',
   'Читать позже и заметки':'закладки сохранённое избранное',
   'Личная оценка авторов':'репутация', 'Вид ленты':'дизайн внешний вид шрифт ширина компактный чистый режим без сайдбара',
   'Статистика за сегодня':'проверка правил история месяц',
   'Резервная копия':'экспорт импорт json восстановить настройки',
   'Чтение ленты':'повторы дубли назад вернуться'
 };
 PC.createLayout=flow=>{
   const rows=new Map(),root=document.documentElement;
   let compact=false;
   function forget(el){
     const old=rows.get(el);
     if(!old)return;
     if(old.image)old.image.removeEventListener('load',old.preview);
     old.bar.remove();rows.delete(el);delete el.dataset.pcShort;
   }
   function sync(s){
     compact=!!(s.enabled&&s.compactFeed);
     root.toggleAttribute('data-pc-focus',s.enabled&&s.cleanFocus);
     if(!compact)for(const el of rows.keys())forget(el);
     for(const [prop,value] of [['width',s.feedWidth],['font-size',s.feedFont],['distance',s.feedGap]]){
       if(!s.enabled||s.theme==='original'&&!s.cleanFocus)root.style.removeProperty('--pc-'+prop);
       else root.style.setProperty('--pc-'+prop,value+'px');
     }
   }
   function track(el,e,prev){
     if(!compact)return;
     if(!e.post||e.hidden||e.mode==='collapse'){forget(el);return}
     const old=rows.get(el);
     if(old&&old.id===e.storyId&&old.bar.isConnected&&e.snapshot&&e.snapshot===prev?.snapshot)return;
     const fromHistory=flow.restoreCompact(e.storyId);
     const open=fromHistory||old?.id===e.storyId&&old?.open||false;
     forget(el);
     const target=e.header?.parentNode?.querySelector(':scope > .story__content-wrapper');
     if(!target||target.querySelector('video')?.paused===false)return;
     if(target.querySelector('form,[contenteditable=true]'))return;
     const bar=document.createElement('div'),excerpt=document.createElement('span'),more=document.createElement('button');
     bar.dataset.pcUi='excerpt';more.type='button';
     const text=e.snapshot?.body||target.querySelector('.story__content-inner')?.textContent?.trim()||'';
     excerpt.textContent=PC.clean(text.slice(0,320))+(text.length>320?'…':'');
     const image=target.querySelector('.story-block_type_image img, img.story-image__image');
     function preview(){
       bar.querySelector('canvas')?.remove();
       if(!image?.complete||!image.naturalWidth||!/^https:\/\/(?:[\w.-]+\.)?pikabu\.ru\//i.test(image.currentSrc)||
          image.closest('[hidden],.spoiler,[class*="spoiler"]'))return;
       const thumb=document.createElement('canvas');
       thumb.width=176;thumb.height=132;thumb.setAttribute('aria-hidden','true');
       const ratio=Math.max(thumb.width/image.naturalWidth,thumb.height/image.naturalHeight);
       const w=image.naturalWidth*ratio,h=image.naturalHeight*ratio;
       try{thumb.getContext('2d').drawImage(image,(thumb.width-w)/2,(thumb.height-h)/2,w,h);bar.prepend(thumb)}catch{}
     }
     const row={bar,open,id:e.storyId,image,preview};rows.set(el,row);
     if(image){image.addEventListener('load',preview);preview()}
     function render(){
       el.dataset.pcShort=row.open?'open':'folded';
       more.textContent=row.open?'Свернуть':'Развернуть';
       more.setAttribute('aria-expanded',String(row.open));
     }
     more.onclick=ev=>{
       ev.preventDefault();ev.stopPropagation();
       if(row.open)for(const v of target.querySelectorAll('video'))if(!v.paused)v.pause();
       row.open=!row.open;render();
     };
     bar.append(excerpt,more);target.before(bar);render();
   }
   return {sync,track,forget};
 };
 PC.mountDesign=({node,toggle,section,sync,change,getSettings})=>{
   const style=section('Вид ленты','eye'),rep=section('Личная оценка авторов','users');
   const hint=t=>node('p','hint',t);
   function select(box,key,label,options){
     const field=node('select');field.name=key;field.setAttribute('aria-label',label);
     for(const [v,t] of options){const o=node('option','',t);o.value=String(v);field.append(o)}
     const line=node('label','row theme',label);
     field.onchange=()=>change({[key]:Number(field.value)});
     sync.push(()=>{field.value=String(getSettings()[key])});
     line.append(field);box.append(line);
   }
   style.body.append(toggle('cleanFocus','Чистый Пикабу'),toggle('compactFeed','Компактные посты'),
     hint('Чистый режим убирает боковые колонки. В компактном режиме полный текст открывается кнопкой под заголовком.'));
   for(const [key,title,values] of [['feedWidth','Ширина ленты',[680,760,840,940,1020,1100,1160]],['feedFont','Размер текста',[15,16,17,18,19,20,21,22,23,24]],['feedGap','Между постами',[8,12,16,20,24,32,40,44]]])
     select(style.body,key,title,values.map(v=>[v,v+' пикс.']));
   style.body.append(hint('Ширина ограничена размером окна. Шрифт и интервалы применяются в темах PikaClean и «Минимализм».'));
   rep.body.append(toggle('personalHistory','Учитывать мои действия'),
     hint('Плюс к посту и закладка «Читать позже» дают по баллу. Ручное скрытие поста отнимает балл. Считаем только увиденные действия у авторов с числовым ID. При отключении история удаляется.'),
     toggle('reputation','Скрывать по моей оценке'));
   select(rep.body,'reputationLimit','Оценка не выше',[1,2,3,4,5,7,10,15,20,50,100].map(v=>[v,'−'+v]));
   rep.body.append(hint('Работает при включённом учёте. Баллы видны в меню поста.'));
 };
 PC.speedControls=({node,toggle,sync,change,getSettings},body)=>{
   const select=node('select');select.name='feedReserve';select.setAttribute('aria-label','Запас ленты');
   for(const t of ['Без запаса','1 экран','2 экрана','3 экрана']){
     const opt=node('option','',t);opt.value=String(select.length);select.append(opt);
   }
   select.onchange=()=>change({feedReserve:Number(select.value)});
   sync.push(()=>{select.value=String(getSettings().feedReserve)});
   const line=node('label','row theme','Запас ленты');line.append(select);
   body.prepend(line,toggle('stableScroll','Удерживать место при догрузке'),toggle('adaptive','Отложить обновление панели при нагрузке'),
     toggle('unloadMedia','Выгружать просмотренные фото'),node('p','hint','Пока вы читаете, Пикабу может догрузить посты на несколько экранов вперёд. Выгруженные фото при возврате могут скачаться повторно.'));
 };
})();
