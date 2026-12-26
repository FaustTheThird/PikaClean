// Optional reading tools. No scroll listeners, global scans or comments
// requests while idle. Views are read-only snapshots, never live site nodes.
(() => {
  'use strict';
  const choices={
    readerWidth:['Ширина',[[600,'Узкая'],[740,'Обычная'],[900,'Широкая']]],
    readerFont:['Размер',[[16,'16 px'],[18,'18 px'],[20,'20 px'],[22,'22 px'],[24,'24 px'],[28,'28 px']]],
    readerLine:['Интервал',[[1.4,'1,4'],[1.65,'1,65'],[1.9,'1,9'],[2.15,'2,15']]],
    readerFamily:['Шрифт',[['sans','Без засечек'],['serif','С засечками']]]
  };
  PC.readerValidators=Object.fromEntries(Object.entries(choices).map(([key,[,list]])=>
    [key,value=>list.some(([v])=>v===value)?value:PC.defaults[key]]));
  function typography(container,node,sync,current,change){
    for(const [key,[name,list]] of Object.entries(choices)){
      const row=node('label','row item',name);
      const field=node('select');
      field.name=key;field.setAttribute('aria-label',name);
      for(const [value,title] of list){
        const option=node('option','',title);
        option.value=String(value);field.append(option);
      }
      field.onchange=()=>change({[key]:list[field.selectedIndex][0]});
      sync.push(()=>{field.value=String(current()[key])});
      row.append(field);container.append(row);
    }
  }
  PC.mountReader=function({section,button,node,sync,change,getSettings,toggle,read,comments,gallery}){
    const {body}=section('Читалка и управление','eye');
    const photos=button('link','Открыть галерею',()=>gallery());
    const actions=[button('link','Читать текущий пост',()=>read()),button('link','Комментарии сбоку',()=>comments()),photos];
    sync.push(()=>actions.forEach(b=>b.disabled=!getSettings().enabled));
    sync.push(()=>photos.hidden=!getSettings().gallery);
    body.append(...actions,node('p','hint','Показаны загруженные части поста. Для обсуждения по вашей команде может открыться публичная версия страницы без входа.'));
    typography(body,node,sync,getSettings,change);
    body.append(
      toggle('gallery','Галерея поста'),
      node('p','hint','Alt и щелчок по фото. Стрелки листают загруженные фото, колесо меняет масштаб.'),
      toggle('commentNav','Навигатор обсуждений'),
      node('p','hint','Переход по веткам, ответам автора и рейтингу в открытом посте и боковой панели.'),
      toggle('newComments','Новые комментарии'),
      node('p','hint','Подсветка по номеру последнего загруженного комментария. Номера хранятся локально для 500 постов. Выключение удаляет их.'),
      toggle('readerKeys','Клавиши управления'),
      node('p','hint','J и K листают посты. H скрывает один пост, C открывает обсуждение. При наборе текста клавиши отключены.'),
      toggle('pauseVideos','Пауза видео вне экрана'),
      node('p','hint','Запускать снова нужно вручную. Плееры в чужих окнах и режим «Картинка в картинке» не меняются.'),
      toggle('blindVote','Скрыть рейтинг и реакции до голоса'),
      node('p','hint','Числа появятся, когда Пикабу отметит ваш плюс или минус. Фильтры продолжат учитывать их.')
    );
  };

  const css = [
    ':host{all:initial;color-scheme:dark;font:16px/1.5 "Segoe UI",sans-serif}',
    '*{box-sizing:border-box} dialog{position:fixed;inset:0;border:1px solid #39434c;border-radius:22px;background:#171c20;color:#e3e7e9;max-width:none;max-height:none;padding:0;box-shadow:0 12px 64px #0007;width:min(calc(100vw - 32px),calc(var(--width,740px) + 108px));height:calc(100dvh - 40px);margin:auto;overflow:hidden;font:inherit}',
    'dialog[open]{display:flex;flex-direction:column}dialog::backdrop{background:#040709ba}',
    'dialog.side{width:min(550px,100vw);height:100dvh;margin:0 0 0 auto;border-radius:18px 0 0 18px}dialog.side::backdrop{background:#050a0e73}',
    'header{display:flex;align-items:center;gap:8px;flex-wrap:wrap;border-bottom:1px solid #303940;padding:12px clamp(14px,3vw,26px)}',
    'header strong{flex:1;margin-right:8px;color:#f5f7f9;font-size:17px;font-weight:650}button,a{color:#ade889;font:inherit;cursor:pointer}a{word-break:break-word;text-underline-offset:3px}',
    'button,select{border:1px solid transparent;background:#273328;border-radius:10px;font-weight:600;min-height:36px;padding:7px 12px;font-size:14px}button:hover{background:#324635}button:focus-visible,select:focus-visible,a:focus-visible{outline:2px solid #bbfda0;outline-offset:3px}',
    'button.close{font-size:23px;background:#262d32;color:#dde2e7;padding:0 11px}button.close:hover{background:#354048}',
    '.settings:not([hidden]){display:flex;flex-wrap:wrap;gap:8px 16px;padding:12px 20px;border-bottom:1px solid #303940}.settings label{display:flex;gap:8px;align-items:center;font-size:13px;color:#c3ced4} select{font:inherit;background:#262d32;color:#f4f6f7;padding:4px 8px}',
    'main{overflow:auto;overscroll-behavior:contain;scrollbar-color:#4c565f transparent;flex:1;padding:clamp(20px,4vw,48px);overflow-wrap:anywhere;scrollbar-width:thin}',
    'h1,h2,h3{letter-spacing:-.025em;color:#fff;line-height:1.28;margin:0 0 .72em}h1{font-size:clamp(25px,3.8vw,40px)}',
    '.body{font-family:var(--font);font-size:var(--size);line-height:var(--line);white-space:normal}.body > :first-child{margin-top:0}',
    'p{margin:.85em 0}blockquote{padding-left:1em;border-left:3px solid #95c981;margin-left:0;color:#ced6db}code{font-size:.92em}pre{white-space:pre-wrap;background:#101518;padding:1em;border-radius:10px}canvas{display:block;max-width:100%;height:auto;margin:1em auto;border-radius:10px}',
    '.muted{color:#aab8c1;font:14px/1.5 "Segoe UI",sans-serif}.byline{color:#b4ed93;margin:0 0 1.65em;font-weight:600}',
    '.side main{padding:22px}.side h1{font-size:22px}.comment{border-top:1px solid #343d44;padding:14px 0}.reply{border-left:2px solid #35443a;padding-left:12px}.comment b{font-size:14px;color:#ade889}.comment p{white-space:pre-wrap;margin:6px 0 2px;line-height:1.58}',
    'footer{padding:10px 22px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border-top:1px solid #303940;font-size:14px}footer a{font-weight:600;text-decoration:none;padding:6px 0}footer a:hover{text-decoration:underline}',
    '@media(max-width:540px){dialog,dialog.side{width:100vw;height:100dvh;border-radius:0}header strong{font-size:15px}main,.side main{padding:18px}footer{padding:8px 18px}}',
    '@media(max-height:500px){.settings{max-height:28dvh;overflow:auto}header,footer{padding-block:5px}}',
    '@media(prefers-reduced-motion:no-preference){dialog[open]{animation:enter .14s ease-out}@keyframes enter{from{opacity:0;transform:translateY(6px)}}}'
  ].join('\n');

  function node(tag,cls,text){
    const el=document.createElement(tag);if(cls)el.className=cls;
    if(text!=null)el.textContent=text;return el;
  }
  function button(cls,text,onClick){
    const el=node('button',cls,text);el.type='button';el.onclick=onClick;return el;
  }
  function safeLink(raw,local=false){
    try{
      if(!raw)return null;
      const url=new URL(raw,location.href);
      if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return null;
      if(local&&(url.origin!=='https://pikabu.ru'||url.origin!==location.origin||
        !/^\/story\/[^/]+\/?$/.test(url.pathname)||/%2f|%5c/i.test(url.pathname)))return null;
      if(local){url.search='';url.hash=''}
      return url;
    }catch{return null}
  }
  function storyLink(card){
    if(card.matches(PC.directSelector))return safeLink(location.href,true);
    const link=card.querySelector(':scope > .story__main > .story__header :is(a.story__title-link,.story__title > a)');
    const url=safeLink(link?.getAttribute('href'),true);
    const id=url?.pathname.match(/_(\d+)\/?$/)?.[1];
    if(id&&card.dataset.storyId&&id!==card.dataset.storyId)return null;
    return url;
  }
  function anchor(url,label){
    const link=node('a','',label);
    link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';
    return link;
  }
  // Copy supported text structure, never untrusted markup, event handlers,
  // embeds, tracking images or style. Already decoded photos can be drawn
  // locally without fetching an image again or reading its pixels.
  const allowed=new Set('p div li ul ol pre code em strong b i s br h2 h3 h4 blockquote q figcaption sub sup u'.split(' '));
  const omit='[hidden],[aria-hidden="true"],[data-pc-ui],script,style,noscript,svg,template,button,form,input,textarea,select,iframe,canvas,figure [role=button],article,footer,aside,.story__tags,.story__footer,.story__reactions,.story__emotions,.comment,.comments,.story-block_type_fundraising,[data-role="fundraising-widget"]';
  function articleText(card,output){
    const wrap=card.querySelector(':scope > .story__main > .story__content-wrapper');
    const content=wrap?.querySelector('.story__content-inner')||wrap?.querySelector('.story__content')||wrap;
    let budget=180000,nodes=15000,pixels=10000000,missing=false;
    function append(src,dst,depth){
      if(--nodes<0||budget<=0||depth>100){missing=true;return}
      if(src.nodeType===3){
        dst.append(src.data.slice(0,budget));budget-=src.data.length;return;
      }
      if(src.nodeType!==1||src.matches(omit))return;
      const tag=src.localName;
      if(tag==='img'){
        if(src.complete&&src.naturalWidth&&src.naturalHeight&&pixels>0){
          const scale=Math.min(1,1400/src.naturalWidth,1800/src.naturalHeight);
          const canvas=node('canvas');
          canvas.width=Math.max(1,Math.round(src.naturalWidth*scale));
          canvas.height=Math.max(1,Math.round(src.naturalHeight*scale));
          pixels-=canvas.width*canvas.height;
          try{
            canvas.getContext('2d').drawImage(src,0,0,canvas.width,canvas.height);
            canvas.setAttribute('role','img');canvas.setAttribute('aria-label',src.alt||'Иллюстрация');
            dst.append(canvas);return;
          }catch{}
        }
        missing=true;
        if(src.alt)dst.append(node('p','muted',src.alt.slice(0,200)));
        return;
      }
      if(tag==='audio'||tag==='video'||src.matches('.story-block_type_video,.story-block_type_poll,.story-block_type_vote,[data-role=poll]')||
        (src.matches('.story-block_type_image')&&!src.querySelector('img'))){
        missing=true;return;
      }
      const url=tag==='a'?safeLink(src.getAttribute('href')):null;
      const child=url?anchor(url):allowed.has(tag)?node(tag):dst;
      if(child!==dst)dst.append(child);
      for(const sub of src.childNodes){
        if(nodes<=0||budget<=0){missing=true;break}
        append(sub,child,depth+1);
      }
    }
    if(content)append(content,output,0);
    if(!PC.clean(output.textContent)&&!output.querySelector('canvas'))output.append(node('p','muted','В этом посте нет доступного текста для чтения.'));
    if(missing||wrap?.querySelector('.story__content button,.story__content [role="button"],iframe'))
      output.append(node('p','muted','Часть поста или интерактивные материалы доступны только на странице Пикабу.'));
  }

  function commentList(root,output,settings,card,discussion){
    const cards=[];
    const rows=root?.querySelectorAll('.comment')||[];
    const blocked=settings.hideComments?[...settings.blockedAuthors,...settings.snoozed.filter(t=>t.type==='author'&&t.until>Date.now())]:[];
    for(const entry of rows){
      if(entry.closest('[hidden],[aria-hidden=true],blockquote,.story__content-inner,.comment__form,[contenteditable=true]'))continue;
      const own=selector=>Array.from(entry.querySelectorAll(selector)).find(el=>el.closest('.comment')===entry);
      const text=own('.comment__content,.comment__text')||own('.comment__body');
      if(!text||text.querySelector('.comment,form,script,.comment__form,[contenteditable=true]'))continue;
      const value=text.textContent.trim().slice(0,12000);
      if(!value)continue;
      const author=own('.comment__user a:has(.user__nick),.comment__user-link,a.comment__user')||own('.comment__user a,.comment__header .user__nick');
      const path=PC.localPath(author);
      const id=entry.dataset.authorId||entry.dataset.userId||author?.dataset.id||path;
      const a={id,path};
      const hidden=text.closest('[data-pc-muted-comment]')||(blocked.length&&PC.matchesAuthor(blocked,a)&&!PC.matchesAuthor(settings.allowedAuthors,a));
      const reply=entry.parentElement?.closest('.comment')||entry.dataset.parentId&&entry.dataset.parentId!=='0';
      cards.push({name:PC.clean(author?.textContent).slice(0,100)||'Комментарий',hidden,reply:!!reply,value,entry});
      if(cards.length>=300)break;
    }
    let i=0;
    const more=button('','Показать ещё',render);
    function render(){
      more.remove();
      for(const row of cards.slice(i,i+(settings.commentNav||settings.newComments?300:35))){
        const box=node('section',row.reply?'comment reply':'comment');
        row.box=box;
        const text=node('p','',row.value);box.append(node('b','',row.name));
        if(row.hidden){
          text.hidden=true;
          const show=button('','Показать скрытый комментарий',()=>{
            text.hidden=!text.hidden;show.textContent=text.hidden?'Показать скрытый комментарий':'Свернуть комментарий';
          });
          box.append(show);
        }
        box.append(text);output.append(box);i++;
      }
      if(i<cards.length)output.append(more);
    }
    render();
    if(cards.length&&(settings.commentNav||settings.newComments))discussion.side(card,output,cards);
    return cards.length;
  }
  async function publicComments(url,signal){
    const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',mode:'same-origin'});
    if(response.status!==200||!response.body||!/^text\/html\b/i.test(response.headers.get('content-type'))){
      response.body?.cancel().catch(()=>{});
      return [401,403,429].includes(response.status)?'stop':null;
    }
    const reader=response.body.getReader(),max=2*1024*1024;
    let length=0,html='',decoder;
    try{
      while(length<max){
        const {done,value}=await reader.read();
        if(done)break;
        const chunk=value.subarray(0,max-length);
        if(!decoder){
          const header=response.headers.get('content-type')+' '+new TextDecoder().decode(chunk.subarray(0,4096));
          decoder=new TextDecoder(/charset\s*=\s*["']?(?:windows-|cp)1251/i.test(header)?'windows-1251':'utf-8');
        }
        html+=decoder.decode(chunk,{stream:true});length+=chunk.byteLength;
      }
    }finally{reader.cancel().catch(()=>{})}
    if(!html)return null;
    const template=document.createElement('template');
    template.innerHTML=html+(decoder?.decode()||'');
    const doc=template.content;
    if(/доступ (?:ограничен|запрещ[её]н)|403 forbidden|429 too many requests|captcha|проверка браузера/i.test(doc.querySelector('title')?.textContent||''))return 'stop';
    const id=url.pathname.match(/_(\d+)\/?$/)?.[1],actual=doc.querySelector(PC.directSelector)?.dataset.storyId;
    if(id&&actual&&actual!==id)return null;
    return doc.querySelector('.page-story__comments')||doc.querySelector('.story-comments,.page-story .comments,.comments')||doc;
  }
  function videoGuard(){
    let observer;
    function consume(entries){
      if(!observer)return;
      for(const {target:video,isIntersecting} of entries){
        if(!video.isConnected||video.paused||video.ended){observer?.unobserve(video);continue}
        if(isIntersecting||document.pictureInPictureElement===video||document.fullscreenElement?.contains(video)||video.remote?.state==='connected')continue;
        if(!video.closest(PC.cardSelector+','+PC.directSelector)||video.closest('.comment,.comments,[data-pc-ui]'))continue;
        video.pause();
      }
    }
    function play({target}){
      if(target instanceof HTMLVideoElement&&target.closest(PC.cardSelector+','+PC.directSelector)&&!target.closest('.comment,.comments,[data-pc-ui]'))observer.observe(target);
    }
    function pause({target}){if(target instanceof HTMLVideoElement)observer.unobserve(target)}
    return enabled=>{
      if(enabled===!!observer)return;
      if(enabled){
        observer=new IntersectionObserver(consume);
        document.addEventListener('play',play,true);
        document.addEventListener('pause',pause,true);
        document.addEventListener('ended',pause,true);
        for(const target of document.querySelectorAll('video'))if(!target.paused&&!target.ended)play({target});
      }else{
        observer.disconnect();observer=null;
        document.removeEventListener('play',play,true);
        document.removeEventListener('pause',pause,true);
        document.removeEventListener('ended',pause,true);
      }
    };
  }
  PC.createReader=function({getSettings,change,notify,hidePost}){
    const root=document.documentElement;
    const video=videoGuard();
    let selected=null,position=0,active=null,stop=false,keyMode=false;
    const cardSelector=PC.cardSelector;
    function reset(){
      selected?.removeAttribute('data-pc-key-target');selected=null;
    }
    const good=el=>el?.isConnected&&!el.matches('[hidden],[aria-hidden=true],[data-pc-hidden],[data-pc-pending],[data-pc-neuro-ui=feed]')&&
      !!el.querySelector(':scope > .story__main > .story__header')&&el.checkVisibility({visibilityProperty:true,opacityProperty:true});
    function current(){
      const direct=document.querySelector(PC.directSelector);
      if(direct&&good(direct))return direct;
      if(selected&&position===scrollY&&good(selected))return selected;
      reset();
      const bounds=document.querySelector('.stories-feed__container')?.getBoundingClientRect();
      if(!bounds?.width)return null;
      const x=Math.min(innerWidth-1,Math.max(1,bounds.x+bounds.width/2));
      for(let y=Math.min(120,innerHeight/4);y<innerHeight;y+=70){
        const el=document.elementsFromPoint(x,y).find(n=>n.matches(cardSelector));
        if(good(el))return el;
      }
      return null;
    }
    const discussion=PC.createDiscussion({getSettings,notify,current});
    function close(){
      if(!active)return;
      const prev=active;active=null;
      prev.controller.abort();prev.dialog.close();prev.host.remove();
      root.removeAttribute('data-pc-reader-open');
      if(prev.focus?.isConnected)prev.focus.focus({preventScroll:true});
    }
    async function open(card,side){
      if(!getSettings().enabled||!document.body)return;
      if(!card)card=current();
      if(!card||!good(card)){notify('Сначала прокрутите до открытого поста.');return}
      close();
      const headline=PC.clean(card.querySelector('.story__header .story__title')?.textContent)||'Пост без заголовка';
      const url=storyLink(card);
      if(side&&url)url.hash='comments';
      const host=node('div');host.dataset.pcUi='reader';
      const shadow=host.attachShadow({mode:'closed'});
      const sheet=new CSSStyleSheet();sheet.replaceSync(css);shadow.adoptedStyleSheets=[sheet];
      const dialog=node('dialog',side?'side':'');
      const title=side?'Комментарии':'Режим чтения';
      dialog.setAttribute('aria-label',title);dialog.lang='ru';
      const top=node('header'),exit=button('close','×',close);
      exit.setAttribute('aria-label','Закрыть');exit.autofocus=true;
      top.append(node('strong','',title));
      const panel=node('div','settings');panel.hidden=true;
      const controls=[];
      if(!side){
        const toggle=button('','Шрифт',()=>{
          panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));
        });
        toggle.setAttribute('aria-expanded','false');
        typography(panel,node,controls,getSettings,change);top.append(toggle);
      }
      top.append(exit);
      const body=node('main');body.tabIndex=0;
      const article=node('div',side?'':'body'),status=node('p','muted');
      status.setAttribute('role','status');
      body.append(node('h1','',headline),status,article);
      const foot=node('footer');
      if(url)foot.append(anchor(url,'Открыть на Пикабу ↗'));
      foot.append(button('','Вернуться',close));
      dialog.append(top,panel,body,foot);shadow.append(dialog);
      const controller=new AbortController();
      const view=active={host,dialog,controller,side,nav:getSettings().commentNav,fresh:getSettings().newComments,focus:document.activeElement,refresh(){
        const s=getSettings();
        for(const update of controls)update();
        dialog.style.setProperty('--width',s.readerWidth+'px');
        dialog.style.setProperty('--size',s.readerFont+'px');
        dialog.style.setProperty('--line',s.readerLine);
        dialog.style.setProperty('--font',s.readerFamily==='serif'?'Georgia,serif':'"Segoe UI",sans-serif');
      }};
      view.refresh();
      dialog.oncancel=e=>{e.preventDefault();close()};
      dialog.onclick=e=>{
        if(e.target!==dialog)return;
        const box=dialog.getBoundingClientRect();
        if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)close();
      };
      dialog.onkeydown=ev=>{if(ev.key!=='Escape')ev.stopPropagation()};
      document.body.append(host);root.setAttribute('data-pc-reader-open','');
      dialog.showModal();
      if(!side){
        status.className='byline';status.textContent=PC.clean(card.querySelector('.story__header .story__user-link')?.textContent);
        articleText(card,article);return;
      }
      const direct=card.matches(PC.directSelector);
      const local=direct?document.querySelector('.page-story__comments')||
        document.querySelector('.page-story .story-comments,.page-story .comments,.comments:not(.stories-feed__container *)')||card:card;
      if(commentList(local,article,getSettings(),card,discussion)){
        status.textContent='Загруженные комментарии · Только чтение';return;
      }
      const fallback='Комментарии пока недоступны.'+(url?' Откройте обсуждение на Пикабу.':'');
      if(!url||direct||stop){status.textContent=fallback;return}
      status.textContent='Загружаем обсуждение…';
      const timer=setTimeout(()=>controller.abort(),8000);
      try{
        const list=await publicComments(url,controller.signal);
        if(list==='stop')stop=true;
        if(active!==view)return;
        status.textContent=list&&list!=='stop'&&commentList(list,article,getSettings(),card,discussion)?'Публичные комментарии · Только чтение':fallback;
      }catch{if(active===view)status.textContent=fallback}
      finally{clearTimeout(timer)}
    }
    const read=el=>open(el,false),comments=el=>open(el,true);
    function key(ev){
      if(!ev.isTrusted||ev.defaultPrevented||ev.repeat||ev.isComposing||ev.altKey||ev.shiftKey||ev.ctrlKey||ev.metaKey||
        !['KeyJ','KeyK','KeyH','KeyC'].includes(ev.code)||active||document.fullscreenElement)return;
      const target=ev.target;
      if(!(target instanceof Element)||target.isContentEditable||target.closest('input,textarea,select,button,a,form,[role=textbox],[role=combobox],[role=dialog],[role=button],[contenteditable],[data-pc-ui],video,audio')||
        document.querySelector('dialog[open],[aria-modal=true]:not([hidden]),.popup_show'))return;
      const card=current();
      if(!card||(!card.matches(cardSelector)&&ev.code!=='KeyC'))return;
      if(ev.code==='KeyH'&&!PC.validStoryId(card.dataset.storyId||storyLink(card)?.pathname.match(/_(\d+)\/?$/)?.[1]))return;
      ev.preventDefault();ev.stopImmediatePropagation();
      if(ev.code==='KeyC'){comments(card);return}
      if(ev.code==='KeyH'){reset();hidePost(card);return}
      const step=ev.code==='KeyJ'?'nextElementSibling':'previousElementSibling';
      for(let next=card[step];next;next=next[step]){
        if(!next.matches(cardSelector)||!good(next))continue;
        reset();selected=next;selected.setAttribute('data-pc-key-target','');
        const head=document.querySelector('.header');
        const top=head?.getBoundingClientRect().bottom;
        const offset=top>0&&top<innerHeight/2?top+16:24;
        scrollBy({top:selected.getBoundingClientRect().top-offset,behavior:'instant'});
        position=scrollY;return;
      }
      notify(ev.code==='KeyJ'?'Ниже пока нет постов.':'Это первый пост.');
    }
    let path=location.pathname;
    function route(event){
      reset();close();
      if(path!==location.pathname||event?.type==='pagehide')discussion.dispose();
      path=location.pathname;
    }
    window.addEventListener('pagehide',route);
    window.navigation?.addEventListener('currententrychange',route);
    window.addEventListener('popstate',route);
    function sync(s){
      discussion.sync(s);
      root.toggleAttribute('data-pc-blind-vote',s.enabled&&s.blindVote);
      video(s.enabled&&s.pauseVideos);
      if((s.enabled&&s.readerKeys)!==keyMode){
        keyMode=s.enabled&&s.readerKeys;
        if(keyMode)window.addEventListener('keydown',key,true);
        else{window.removeEventListener('keydown',key,true);reset()}
      }
      if(!s.enabled||active?.side&&(active.nav!==s.commentNav||active.fresh!==s.newComments))close();else active?.refresh();
    }
    return {read,comments,sync,close,direct:discussion.direct,gallery:discussion.gallery};
  };
})();
