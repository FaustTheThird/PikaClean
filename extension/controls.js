(() => {
  'use strict';
  const style=`
    :host {all:initial;color-scheme:dark;font:15px/1.4 "Segoe UI",sans-serif;color:#f2f5f6;
      --accent:#a1e77c;--soft:#263629;--line:#343c43;--muted:#a9b5bf;--ease:cubic-bezier(.2,.72,.24,1)}
    *{box-sizing:border-box}
    button{font:inherit;border:0;color:inherit;background:none;cursor:pointer;padding:0;overflow-wrap:anywhere}
    button:hover{color:var(--accent)}
    button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
    svg{display:block;width:19px;height:19px;flex:none}
    .launch,.mini {display:grid;place-items:center;background:var(--accent);border:1px solid #ffffff20;color:#162010;
      border-radius:15px;width:46px;height:46px;box-shadow:0 6px 20px #0005}
    .launch svg{width:24px;height:24px}
    .launch:hover{background:#b4f493;color:#15260f}
    .mini{width:30px;height:30px;background:transparent;box-shadow:none;border:0;border-radius:9px;color:#99a5af}
    :host([data-pc-ui="media"]){display:inline-flex;align-self:center;align-items:center;justify-content:center;vertical-align:middle;flex:none}
    .mini.download-post{width:36px;height:36px;color:#757880}
    .mini.download-post svg{width:20px;height:20px;stroke-width:2}
    :host([data-pc-ui="media-item"]){position:fixed;display:block;z-index:90;width:38px;height:38px}
    .download-item{display:grid;place-items:center;width:100%;height:100%;border-radius:12px;
      background:rgba(15,21,26,.86);color:#fff;border:1px solid #ffffff38;
      box-shadow:0 2px 9px #0004;backdrop-filter:blur(8px)}
    .download-item svg{width:21px;height:21px;stroke-width:2}
    .download-item:is(:hover,:focus-visible){color:#162010;background:var(--accent);border-color:#c8fdb1}
    .download-item:disabled{background:#263629;color:var(--accent);cursor:progress}
    .mini[aria-busy]{cursor:progress;color:#8fd865;background:#8ada6124}
    .mini[aria-busy] svg{opacity:.65}
    .mini svg{width:17px;height:17px}
    .mini:is(:hover,[aria-expanded=true]){background:#8ada6124;color:#8fd865}
    .download-item[data-pc-saved]{color:#10210c;background:#a1e77c;border-color:#cffdb5}
    .download-item[data-pc-saved]:hover{background:#bbf79b}
    .mini.download-post[data-pc-saved]{color:#86d966}
    button[data-pc-saved] svg{stroke-width:2.6}
    button[data-pc-pending]{color:#ffdc91;cursor:progress}
    .fly,.notice{position:fixed;z-index:2147483646;border:1px solid #3c464e;border-radius:16px;
      background:#1b2025;color:#f5f6f7;box-shadow:0 18px 50px #0006,0 3px 10px #0003;overflow-wrap:anywhere}
    .fly{width:min(330px,calc(100vw - 24px));padding:9px;overflow:auto;max-height:min(480px,calc(100dvh - 28px));
      overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#48525b transparent}
    .fly button{display:flex;align-items:center;gap:12px;text-align:left;width:100%;border-radius:9px;padding:10px 11px;
      line-height:1.35;min-height:43px;white-space:normal}
    .fly button svg{color:var(--muted)}
    .fly button:is(:hover,:focus-visible){background:#292f35}
    .fly button:is(:hover,:focus-visible) svg{color:var(--accent)}
    .fly strong{display:flex;align-items:center;gap:11px;font-size:16px;letter-spacing:-.02em;
      padding:7px 10px 12px;border-bottom:1px solid var(--line);margin-bottom:5px}
    .fly strong svg{color:var(--accent)}
    .fly small{display:block;color:var(--muted);padding:4px 11px 6px;font-size:13px}
    .fly hr{height:1px;border:0;background:var(--line);margin:6px 8px}
    .notice{left:50%;bottom:22px;translate:-50% 0;display:flex;align-items:center;gap:12px;
      width:max-content;max-width:min(90vw,560px);padding:10px 16px;font-size:15px}
    .notice svg{color:var(--accent)}
    .notice span{max-height:5.6em;overflow:auto}
    .notice button{color:var(--accent);font-weight:600;min-height:34px;padding:5px 10px;background:var(--soft);border-radius:9px}
    .notice button:hover{background:#344935}
    .notice button{flex:none;white-space:nowrap}
    .video-copy{position:fixed;z-index:2147483646;right:22px;bottom:22px;width:min(380px,calc(100vw - 44px));
      padding:18px;border:1px solid #3c464e;border-radius:16px;background:#1b2025;color:#f5f6f7;
      box-shadow:0 18px 50px #0006,0 3px 10px #0003}
    .video-copy strong{font-size:16px;font-variant-numeric:tabular-nums}
    .video-copy p{margin:8px 0 15px;color:#c5cfd7}
    .video-copy progress{display:block;width:100%;height:8px;accent-color:var(--accent);margin-bottom:14px}
    .video-copy div{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
    .video-copy button{font-weight:600;min-height:36px;padding:7px 12px;border-radius:10px;background:#303840}
    .video-copy button:last-child{background:var(--accent);color:#15260f}
    .video-copy button:last-child:hover{background:#b4f493}
    .continuation{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;
      padding:17px 22px;background:#191d21;border:1px solid var(--line);border-radius:16px}
    .continuation span{flex:1 1 235px;color:#d9dde1;overflow-wrap:anywhere;display:flex;align-items:center;gap:10px}
    .continuation span[data-loading]::before{content:"";flex:none;width:16px;height:16px;border:2px solid #405345;
      border-top-color:var(--accent);border-radius:50%}
    .continuation button{color:var(--accent);min-height:36px;font-weight:600}
    .continuation button:hover{text-decoration:underline;text-underline-offset:3px}
    .continuation .retry{background:var(--accent);color:#15260f;padding:8px 15px;border-radius:10px}
    .continuation .retry:hover{background:#b4f493;text-decoration:none}
    [hidden]{display:none!important}
    @media(max-width:700px){.notice{bottom:80px}}
    @media(prefers-reduced-motion:no-preference) {
      button{transition:background-color .15s,color .15s,transform .15s var(--ease)}
      .launch:hover{transform:translateY(-2px)}
      .mini:active,.launch:active{transform:scale(.94)}
      .download-item{animation:appear .13s var(--ease)}
      .download-item:active{transform:scale(.94)}
      .fly,.notice{animation:appear .16s var(--ease)}
      .continuation span[data-loading]::before{animation:spin .85s linear infinite}
      @keyframes appear{from{opacity:0;transform:translateY(5px)}}
      @keyframes spin{to{transform:rotate(1turn)}}
    }`;
  function node(tag,text) {
    const el=document.createElement(tag);
    if(text!=null) el.textContent=text;
    return el;
  }
  function sliders(label,small=false) {
    const button=node('button');
    button.type='button';
    button.className=small?'mini':'launch';
    button.setAttribute('aria-label',label);
    button.title=label;
    button.append(PC.uiIcon('sliders'));
    return button;
  }
  function host(tag,kind) {
    const element=node(tag);
    element.dataset.pcUi=kind;
    const shadow=element.attachShadow({mode:'closed'});
    shadow.adoptedStyleSheets=[controlSheet];
    return {element,shadow};
  }
  const controlSheet=new CSSStyleSheet();
  controlSheet.replaceSync(style);
  function controls({change,reveal,getSettings,cardFor,...extra}) {
    const panelHost=node('div');
    panelHost.dataset.pcUi='panel';
    const panelRoot=panelHost.attachShadow({mode:'closed'});
    const launcher=host('div','launcher'), flyout=host('div','flyout');
    const button=sliders('Настройки PikaClean');
    const panel=PC.createPanel(panelRoot,{change,reveal,close:closePanel,notify,openPanel:()=>{open=true;place()},...extra});
    launcher.shadow.append(button);
    const menu=node('div'), info=node('div');
    menu.className='fly';info.className='notice';
    menu.setAttribute('role','group');menu.setAttribute('aria-label','Правила для поста');
    info.setAttribute('role','status');
    menu.hidden=info.hidden=true;
    flyout.shadow.append(menu,info);
    const wide=matchMedia('(min-width: 1080px)');
    let panelSeen=true, open=false, trigger=null, noticeTimer=0, dock=null;
    const panelObserver=new IntersectionObserver(([entry])=>{
      if(dock && !open) {
        panelSeen=entry.isIntersecting;
        launcher.element.hidden=panelSeen;
      }
    },{threshold:0.15});
    function place() {
      const s=getSettings();
      if(!document.body) return;
      if(!launcher.element.isConnected) document.body.append(launcher.element);
      if(!flyout.element.isConnected) document.body.append(flyout.element);
      const aside=s.enabled&&!s.cleanFocus&&s.theme==='clean'&&wide.matches
        ?document.querySelector('.app__inner > .sidebar_right > .sidebar__inner'):null;
      const focused=panelRoot.activeElement;
      if (dock && !aside && focused) open=true;
      if (aside!==dock) {
        if(dock) dock.removeAttribute('data-pc-dock');
        dock=aside;
        panelSeen=true;
        panelObserver.disconnect();
        if (dock) {
          dock.setAttribute('data-pc-dock','');
          panelObserver.observe(panelHost);
        }
      }
      const compact=open || !dock;
      const parent=compact?document.body:dock;
      if(panelHost.parentNode!==parent) {
        if (parent===dock) parent.prepend(panelHost);
        else parent.append(panelHost);
      }
      panelHost.toggleAttribute('data-pc-floating',compact);
      panelHost.hidden=!open&&!dock;
      panel.setCompact(compact);
      launcher.element.hidden=open||!!(dock&&panelSeen);
      if (focused && !focused.hidden && !panelHost.hidden && focused!==panelRoot.activeElement)
        focused.focus({preventScroll:true});
    }
    function closePanel() {
      open=false;place();
      if(!launcher.element.hidden) button.focus({preventScroll:true});
      else panelRoot.querySelector('button:not([hidden])')?.focus({preventScroll:true});
    }
    function showPanel() {
      closeMenu();
      if(open) {closePanel();return}
      if(dock && panelSeen && panelHost.getBoundingClientRect().top>=0) {
        panel.home();
        panelRoot.querySelector('button:not([hidden])')?.focus({preventScroll:true});
        return;
      }
      open=true;
      place();
      panelRoot.querySelector('button:not([hidden])')?.focus({preventScroll:true});
    }
    const media=PC.createMedia({host,getSettings,notify,mode:extra.mediaMode,initial:extra.mediaMarks});
    function notify(text,undo,actionLabel='Отменить') {
      clearTimeout(noticeTimer);
      info.replaceChildren(node('span',text));
      if (undo) {
        info.prepend(PC.uiIcon('check'));
        const revert=node('button',actionLabel);
        revert.onclick=()=>{info.hidden=true;undo()};
        info.append(revert);
      }
      info.hidden=false;
      noticeTimer=setTimeout(()=>{info.hidden=true},5500);
    }
    function feedNotice(retry) {
      const {element,shadow}=host('div','continuation');
      const box=node('div'), label=node('span');
      const more=node('button','Загрузить ещё'), list=node('button','Посмотреть скрытые');
      box.className='continuation';
      label.setAttribute('role','status');
      more.type=list.type='button';
      more.className='retry';
      more.onclick=retry;
      list.onclick=()=>{
        if(!open) showPanel();
        panel.hiddenStories();
      };
      box.append(label,more,list);
      shadow.append(box);
      return {
        show(after,text,canRetry,overMarker,loading=false) {
          if(label.textContent!==text) label.textContent=text;
          label.toggleAttribute('data-loading',loading);
          more.hidden=!canRetry;
          element.toggleAttribute('data-pc-over-marker',!!overMarker);
          if(element.previousElementSibling!==after) after.after(element);
        },
        remove() { element.remove() }
      };
    }
    function closeMenu(focus=false) {
      if(menu.hidden) return;
      menu.hidden=true;
      if (focus && trigger?.isConnected) trigger.focus({preventScroll:true});
      trigger?.setAttribute('aria-expanded','false');
      trigger=null;
      menu.replaceChildren();
    }
    function menuFor(card,owner) {
      if(trigger===owner) {closeMenu();return}
      closeMenu();
      const current=cardFor(card);
      if (!current) return;
      const {author,community,tags,identity}=current;
      const s=getSettings();
      const heading=node('strong','Фильтры поста');
      heading.prepend(PC.uiIcon('sliders'));
      menu.replaceChildren(heading);
      const status=extra.ratingStatus(card);
      if(status)menu.append(node('small',status));
      const personal=PC.reputationDescription?.(author);
      if(personal)menu.append(node('small',personal));
      function action(symbol,label,fn) {
        const b=node('button',label);
        b.type='button';
        b.prepend(PC.uiIcon(symbol));
        b.onclick=event=>{
          if(symbol==='download'&&!event.isTrusted)return;
          closeMenu();
          if(!card.isConnected || cardFor(card)?.identity!==identity) return;
          fn(event);
        };
        menu.append(b);
      }
      function edit(list,entry,add,removeFrom) {
        const prev=getSettings();
        const eq=item=>list==='blockedTags'?PC.fold(item)===PC.fold(entry):PC.sameAuthor(item,entry);
        const patch={};
        if(add && prev[list].length>=(list==='blockedTags'?100:2000)){notify('Список заполнен. Удалите одну запись.');return}
        patch[list]=prev[list].filter(v=>!eq(v));
        if(add) patch[list].push(entry);
        if(add && removeFrom) patch[removeFrom]=prev[removeFrom].filter(v=>!eq(v));
        change(patch);
        const descriptions={
          blockedTags:['Тег скрыт','Тег снова виден'],
          blockedCommunities:['Сообщество скрыто','Сообщество снова видно'],
          blockedAuthors:['Автор скрыт','Автор снова виден'],
          allowedAuthors:['Автор добавлен в разрешённые','Автор убран из разрешённых']
        };
        notify(descriptions[list][add?0:1]+' · '+(entry.name||entry),()=>{
          const undo={};
          for(const k of Object.keys(patch))
            undo[k]=getSettings()[k].filter(v=>!eq(v)).concat(prev[k].filter(eq));
          change(undo);
        });
      }
      if(author) {
        const {id,name,path}=author;
        const blocked=PC.matchesAuthor(s.blockedAuthors,author);
        const allowed=PC.matchesAuthor(s.allowedAuthors,author);
        action(blocked?'eye':'userOff',(blocked?'Разблокировать автора ':'Скрыть автора ')+name,
          ()=>edit('blockedAuthors',{id,name,path},!blocked,'allowedAuthors'));
        action('userOk',allowed?'Убрать из разрешённых':'Разрешить автора',
          ()=>edit('allowedAuthors',{id,name,path},!allowed,'blockedAuthors'));
      }
      if(community) {
        const has=s.blockedCommunities.some(g=>g.id===community.id);
        action('users',(has?'Вернуть сообщество ':'Скрыть сообщество ')+community.name,
          ()=>edit('blockedCommunities',community,!has));
      }
      if(PC.validStoryId(current.storyId)){
        const id=current.storyId;
        const single=(key,label,text)=>{
          action('eyeOff',label,()=>{
            const prev=getSettings()[key];
            change({[key]:key==='hiddenIds'?[...prev,id]:{...prev,[id]:Date.now()+7*PC.day}});
            notify(text,()=>change({[key]:prev}));
          });
        };
        if(!s.hiddenIds.includes(id))single('hiddenIds','Скрыть только этот пост','Пост скрыт во всех лентах');
        else action('eye','Вернуть этот пост',()=>change({hiddenIds:s.hiddenIds.filter(v=>v!==id)}));
        if(s.unread&&!s.readUntil[id])single('readUntil','Отметить прочитанным','Пост отмечен на 7 дней');
      }
      action('search','Почему я это вижу?',()=>panel.inspect(card));
      if(author||community||tags.length)action('ratings','Скрыть на время…',()=>panel.snooze(current));
      extra.library.menu(card,current,action);
      if(media.available(card))action('download','Скачать медиа из поста',e=>media.download(card,undefined,e.shiftKey));
      action('templates','Режим чтения',()=>extra.read(card));
      if(s.gallery&&PC.hasGallery?.(card)) action('eye','Галерея поста',()=>extra.gallery(card));
      action('users','Комментарии сбоку',()=>extra.comments(card));
      if(author&&tags.length)action('tag','Разрешить тег этому автору…',()=>panel.except(current));
      if (tags.length && (author||community)) menu.append(node('hr'));
      for(const tag of tags) {
        const has=s.blockedTags.some(t=>PC.fold(t)===PC.fold(tag));
        action('tag',(has?'Вернуть тег «':'Скрыть тег «')+tag+'»',()=>edit('blockedTags',tag,!has));
      }
      if(!menu.querySelector('button')) {notify('Не удалось определить автора или теги');return}
      trigger=owner;
      owner.setAttribute('aria-expanded','true');
      const rect=owner.getBoundingClientRect();
      menu.hidden=false;
      menu.style.left=Math.max(12,Math.min(innerWidth-menu.offsetWidth-12,rect.right-menu.offsetWidth))+'px';
      const height=menu.offsetHeight;
      const above=innerHeight-rect.bottom<height+18 && rect.top>=height+18;
      menu.style.top=Math.max(12,Math.min(innerHeight-height-12,above?rect.top-height-6:rect.bottom+6))+'px';
      menu.scrollTop=0;
      menu.querySelector('button').focus({preventScroll:true});
    }
    function decorate(el,data,rating) {
      const header=data.header;
      if(!header) return;
      const action=header.querySelector(':scope > [data-pc-ui="card"]');
      if(!action && (data.author||data.community||data.tags.length||PC.validStoryId(data.storyId))) {
        const h=host('span','card');
        const b=sliders('Фильтры поста PikaClean',true);
        const describe=()=>{b.title=extra.ratingStatus(el)||'Фильтры поста PikaClean'};
        b.onpointerenter=describe;b.onfocus=describe;
        b.setAttribute('aria-expanded','false');
        b.onclick=e=>{e.preventDefault();e.stopPropagation();menuFor(el,b)};
        h.shadow.append(b);
        header.append(h.element);
      }
      decorateRating(el,data.author,rating);
    }
    function decorateRating(el,author,rating) {
      const link=author?.link;
      let chip=el.querySelector('[data-pc-ui="rating"]');
      if(link && rating?.value!=null) {
        if(!chip) {chip=node('span');chip.dataset.pcUi='rating'}
        const val='☆ '+rating.value.toLocaleString('ru-RU');
        if(chip.textContent!==val) {chip.textContent=val;chip.title='Рейтинг автора'}
        if(link.nextElementSibling!==chip) link.after(chip);
      } else chip?.remove();
    }
    button.onclick=showPanel;
    menu.addEventListener('keydown',e=>{
      if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
      e.preventDefault();e.stopPropagation();
      const items=Array.from(menu.querySelectorAll('button'));
      const current=items.indexOf(flyout.shadow.activeElement);
      const next=e.key==='Home'?0:e.key==='End'?items.length-1:
        (current+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
      items[next].focus();
    });
    menu.addEventListener('focusout',e=>{
      if(!menu.hidden && !menu.contains(e.relatedTarget)) closeMenu();
    });
    wide.addEventListener('change',place);
    window.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&document.documentElement.hasAttribute('data-pc-reader-open'))return;
      if(e.target.closest?.('[data-pc-ui="library"]'))return;
      if(e.key!=='Escape') return;
      if(!menu.hidden) closeMenu(true);
      else if(e.target===panelHost && panel.escape()) {e.preventDefault();e.stopPropagation()}
      else if(open) closePanel();
    },true);
    document.addEventListener('pointerdown',e=>{
      if(e.target.closest?.('[data-pc-ui="library"]'))return;
      if(e.target!==flyout.element && e.target!==trigger?.getRootNode()?.host) closeMenu();
      if(open && e.target!==panelHost && e.target!==launcher.element) closePanel();
    },true);
    window.addEventListener('scroll',e=>{if(e.isTrusted&&!menu.hidden)closeMenu()},{passive:true});
    window.addEventListener('resize',()=>closeMenu(true));
    return {place,notify,media,feedNotice,decorate,decorateRating,closeMenu,showPanel,update:panel.update,updateStatus:panel.updateStatus,
      refreshLayout:()=>{if(!panelHost.isConnected || !launcher.element.isConnected || !flyout.element.isConnected ||
        (!dock && wide.matches&&getSettings().enabled&&getSettings().theme==='clean')) place()}};
  }
  PC.controls=controls;
})();
