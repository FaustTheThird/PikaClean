// Private notes and local bookmarks. Only the extension's closed roots contain
// note text. No menu permission, clipboard access, background fetches or history.
(() => {
  'use strict';
  const {clean,fold}=PC;
  const maxNotes=500,maxStories=1000;
  const validId=v=>typeof v==='string' && /^[1-9]\d{0,19}$/.test(v);
  const validPath=v=>typeof v==='string'&&/^\/@[^/?#\\\s]{1,120}$/u.test(v);
  const text=(v,size)=>typeof v==='string'?clean(v).slice(0,size):'';
  // Save the local path of the actual title link. Never accept a hostname,
  // credentials, query, hash, encoded separator or an unrelated story ID.
  function pathFor(raw,id){
    if(typeof raw!=='string'||raw.length>2048||!validId(id))return '';
    try{
      const path=decodeURIComponent(raw);
      const m=/^\/story\/(?:[\p{L}\p{N}_.~-]{0,320}_)?([1-9]\d{0,19})\/?$/u.exec(path);
      if(m&&m[1]===id)return path.replace(/\/$/,'');
    }catch{}
    return '';
  }
  function entryFor(el,item) {
    const id=item.storyId||el.dataset.storyId;
    if(!validId(id))return null;
    const link=item.header?.querySelector('a.story__title-link,.story__title a');
    let path='';
    if(link){
      try{
        const url=new URL(link.getAttribute('href'),location.href);
        if(url.origin===location.origin&&!url.username&&!url.password)
          path=pathFor(url.pathname.replace(/^\/[A-Za-z]:\//,'/'),id);
      }catch{}
    }
    if(!path&&el.matches(PC.directSelector))path=pathFor(location.pathname,id);
    return {id,path:path||'/story/_'+id,title:text(item.title,210)||'Пост №'+id,author:text(item.author?.name,90)};
  }
  PC.libraryDefaults={authorNotes:[],readLater:[],selectionFilter:true,showAuthorNotes:true};
  PC.libraryValidators={
    authorNotes:input=>{
      const list=new Map();
      if(Array.isArray(input))for(const it of input){
        if(!it||!validPath(it.path)||(!validId(it.id)&&it.id!==it.path))continue;
        const note=text(it.note,240);
        if(note)list.set(it.id,{id:it.id,path:it.path,name:text(it.name,90)||it.path.slice(2),note});
        if(list.size===maxNotes)break;
      }
      return [...list.values()];
    },
    readLater:input=>{
      const list=new Map();
      if(Array.isArray(input))for(const it of input){
        const path=pathFor(it?.path,it?.id);
        if(path)list.set(it.id,{id:it.id,path,title:text(it.title,210)||'Пост №'+it.id,
          author:text(it.author,90),folder:text(it.folder,44)});
        if(list.size===maxStories)break;
      }
      return [...list.values()];
    }
  };

  function make(tag,content,cls){
    const el=document.createElement(tag);
    if(content!==undefined)el.textContent=content;
    if(cls)el.className=cls;
    return el;
  }
  function button(label,fn,cls){
    const b=make('button',label,cls);
    b.type='button';b.onclick=fn;
    return b;
  }
  let sheet;
  function host(kind,tag='div'){
    if(!sheet){
      sheet=new CSSStyleSheet();
      sheet.replaceSync([
        ':host{all:initial;color-scheme:dark;font:15px/1.45 "Segoe UI",sans-serif;color:#f2f5f6;--green:#a1e77c}',
        '*{box-sizing:border-box}button,input,textarea,select{font:inherit;color:inherit;min-width:0;border:0;border-radius:10px}',
        'button{background:#2b3136;cursor:pointer;font-weight:600;min-height:36px;padding:8px 13px}',
        'button:hover{background:#363e45}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid var(--green);outline-offset:2px}',
        '.save{background:var(--green);color:#152410}.save:hover{background:#b1fa8c}.remove{color:#ffb6b6;margin-right:auto}',
        '.note{display:block;width:100%;padding:2px 7px;min-height:0;border-radius:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
        'font:500 13px/1.4 "Segoe UI",sans-serif;color:#c5eeb3;background:#28402b;text-align:left}',
        '.note:hover{background:#355237}.selection{display:flex;align-items:center;gap:8px;color:var(--green);border:1px solid #49564a;',
        'background:#1b2223;box-shadow:0 6px 24px #0006;white-space:nowrap;font-size:14px}',
        'svg{width:18px;height:18px}dialog{border:1px solid #414a53;color:inherit;background:#191d21;',
        'width:min(420px,calc(100vw - 28px));border-radius:18px;padding:21px;max-height:calc(100dvh - 28px);',
        'overflow:auto;box-shadow:0 18px 70px #0008;overflow-wrap:anywhere}',
        'dialog::backdrop{background:#070a0d99}h2{font-size:20px;margin:0 0 6px;line-height:1.28;letter-spacing:-.02em}',
        'p{margin:0 0 18px;color:#b9c4ce}input,textarea,select{width:100%;background:#101518;border:1px solid #47515a;padding:10px 12px}',
        'textarea{display:block;resize:vertical;min-height:84px;max-height:40dvh}.counter{float:right;font-size:13px;font-variant-numeric:tabular-nums;color:#bcc8d2}',
        'select{margin-bottom:10px}label{display:block;font-weight:500;margin-bottom:7px}.actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:18px}',
        'small{display:block;margin-top:10px;color:#b9c4ce;font-size:13px}.warn{color:#ffb6b6}',
        '@media(max-width:420px){.note{font-size:0}.note::before{content:"✎";font:16px/1.2 "Segoe UI Symbol",sans-serif}dialog{padding:16px}}',
        '@media(prefers-reduced-motion:no-preference){button{transition:background .15s}}'
      ].join(''));
    }
    const el=make(tag);
    el.dataset.pcUi=kind;
    const root=el.attachShadow({mode:'closed'});
    root.adoptedStyleSheets=[sheet];
    return {el,root};
  }
  const folderNames=stories=>[...new Set(stories.map(t=>t.folder).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
  let api;
  PC.createLibrary=({getSettings,change,notify})=>{
    const chips=new WeakMap(),ids=new Map(),paths=new Map();
    let modal,selection,showNotes=true;
    function findNote(author){
      if(!author||!ids.size)return;
      const exact=ids.get(author.id);
      if(exact&&validId(author.id))return exact;
      const other=paths.get(author.path);
      if(other&&PC.sameAuthor(author,other))return other;
    }
    function sync(s){
      showNotes=s.showAuthorNotes;
      ids.clear();paths.clear();
      if(!s.enabled){modal?.close();clearSelection();return}
      if(!s.selectionFilter)clearSelection();
      for(const entry of s.authorNotes){
        ids.set(entry.id,entry);
        // Ambiguous paths must not join different account IDs.
        paths.set(entry.path,paths.has(entry.path)?null:entry);
      }
    }
    function forget(el){
      const chip=chips.get(el);
      if(chip){chip.el.remove();chips.delete(el)}
    }
    function decorate(el,author){
      const note=showNotes&&findNote(author),link=author?.link;
      if(!link||!note){forget(el);return}
      let chip=chips.get(el);
      if(!chip){
        chip=host('note','span');
        chip.button=button('',ev=>{
          ev.preventDefault();ev.stopPropagation();
          editNote(chip.info,()=>{if(chip.button.isConnected)chip.button.focus({preventScroll:true})});
        },'note');
        chip.root.append(chip.button);chips.set(el,chip);
      }
      const {id,path,name}=author;
      chip.info={id,path,name};
      if(chip.button.textContent!==note.note){
        chip.button.textContent=note.note;
        chip.button.title=note.note;
        chip.button.setAttribute('aria-label','Править заметку · '+note.note);
      }
      // Never insert between the author and the rating. That would make
      // the two decorators continually reposition each other's chips.
      const next=link.nextElementSibling;
      const anchor=next?.dataset.pcUi==='rating'?next:link;
      if(anchor.nextElementSibling!==chip.el)anchor.after(chip.el);
    }
    function dialog({title,subtitle,label,value,example,max,help,folders,save,remove,onClose}){
      if(!getSettings().enabled||!document.body)return;
      modal?.close();
      const {el,root}=host('library');
      const box=modal=make('dialog'),form=make('form'),input=make(folders?'input':'textarea');
      box.lang='ru';box.setAttribute('aria-label',title);
      const caption=make('label',label),message=make('small',help);
      caption.htmlFor=input.id='value';input.value=value;input.placeholder=example;
      input.maxLength=max;input.autocomplete='off';input.spellcheck=false;
      form.append(make('h2',title),make('p',subtitle));
      if(folders?.length){
        const select=make('select');
        select.setAttribute('aria-label','Выбрать папку');
        select.append(new Option('Без папки',''));
        for(const folder of folders)select.append(new Option(folder,folder));
        select.value=value;
        select.onchange=()=>{input.value=select.value;input.focus()};
        form.append(select);
      }
      const actions=make('div',undefined,'actions');
      if(remove)actions.append(button('Удалить',()=>{box.close();remove()},'remove'));
      const submit=make('button','Сохранить','save');submit.type='submit';
      actions.append(button('Отмена',()=>box.close()),submit);
      if(!folders){
        const counter=make('span','','counter');
        counter.setAttribute('aria-hidden','true');
        input.rows=4;
        input.oninput=()=>{counter.textContent=input.value.length+' / '+max};
        input.oninput();
        input.onkeydown=e=>{
          if(!e.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();form.requestSubmit()}
        };
        form.append(counter);
      }
      form.append(caption,input,message,actions);box.append(form);
      form.onsubmit=ev=>{
        ev.preventDefault();
        const error=save(clean(input.value));
        if(!error){box.close();return}
        message.textContent=error;message.className='warn';message.setAttribute('role','alert');input.focus();
      };
      box.onclose=()=>{
        el.remove();
        if(modal===box){modal=null;if(getSettings().enabled)onClose?.()}
      };
      box.addEventListener('keydown',e=>e.stopPropagation());
      root.append(box);document.body.append(el);box.showModal();
      input.focus();input.select();
    }
    // Undo changes just this item. Never roll back edits to other entries
    // made while the notification was visible.
    function write(key,match,entry,label){
      const list=getSettings()[key],old=list.find(match);
      const updated=list.filter(t=>!match(t));
      if(entry)updated.unshift(entry);
      change({[key]:updated});
      notify(label,()=>{
        const current=getSettings()[key],found=current.find(match);
        if(entry?(!found||JSON.stringify(found)!==JSON.stringify(entry)):found)return;
        const next=current.filter(t=>!match(t));
        if(old)next.splice(Math.min(next.length,list.indexOf(old)),0,old);
        change({[key]:next});
      });
    }
    function editNote(author,onClose){
      if(!author||!validPath(author.path))return;
      const old=findNote(author);
      const {name,path}=author;
      const id=!validId(author.id)&&old?.id?old.id:author.id;
      const match=n=>n.id===id||n.id===old?.id;
      dialog({title:'Заметка об авторе',subtitle:name,label:'Текст заметки',value:old?.note||'',onClose,
        example:'Например, отличные обзоры техники',max:240,help:showNotes?
          'Заметка видна только вам рядом с ником.':'Показ рядом с ником отключён. Заметку можно найти в библиотеке.',
        save:note=>{
          if(!note)return 'Введите заметку.';
          if(!old&&ids.size>=maxNotes)return 'В списке 500 заметок. Удалите одну запись.';
          write('authorNotes',match,{id,path,name,note},'Заметка сохранена');
        },remove:old?()=>write('authorNotes',match,null,'Заметка удалена'):null});
    }
    function editStory(item,onClose){
      if(!item)return;
      const list=getSettings().readLater,match=v=>v.id===item.id,old=list.find(match);
      const folders=folderNames(list);
      dialog({title:old?'Изменить закладку':'Читать позже',subtitle:item.title,label:'Название папки',value:old?.folder||'',onClose,
        example:'Без папки',max:44,folders,help:'Введите новую папку или оставьте поле пустым. Сохраняются ссылка, заголовок и имя автора.',
        save:folder=>{
          if(!old&&getSettings().readLater.length>=maxStories)return 'В списке 1000 записей. Удалите одну закладку.';
          const value=folders.find(v=>fold(v)===fold(folder))||folder;
          write('readLater',match,{...item,folder:value},'Сохранено · '+(value||'Без папки'));
        },remove:old?()=>write('readLater',match,null,'Закладка удалена'):null});
    }
    function menu(el,item,action){
      const post=entryFor(el,item);
      if(post)action('eye',getSettings().readLater.some(v=>v.id===post.id)?'Изменить закладку':'Читать позже',()=>editStory(post));
      if(item.author)action('templates',findNote(item.author)?'Изменить заметку':'Заметка об авторе',()=>editNote(item.author));
    }
    function clearSelection(){
      if(selection){selection.el.remove();selection=null}
    }
    const skip='[data-pc-ui],input,textarea,select,button,form,[contenteditable],[role="textbox"],'+
      '.comment,.comments,blockquote,q,code,pre,.story__tags,.story__footer,.story-block_type_fundraising,[data-role="fundraising-widget"]';
    const area='.story__content-inner,.story__content,.story__title';
    function selected(){
      const s=getSettings();
      if(!s.enabled||!s.selectionFilter||modal?.open)return;
      const selection=window.getSelection();
      if(selection?.rangeCount!==1||selection.isCollapsed)return;
      const range=selection.getRangeAt(0);
      const parent=range.commonAncestorContainer;
      const target=parent.nodeType===1?parent:parent.parentElement;
      if(!target||target.closest(skip)||!target.closest(area))return;
      const post=target.closest('article');
      if(!post?.matches(PC.cardSelector+','+PC.directSelector))return;
      if(parent.nodeType===1&&[...parent.querySelectorAll(skip)].some(n=>range.intersectsNode(n)))return;
      const phrase=clean(range.toString());
      if(!phrase||phrase.length>140)return;
      return {phrase,range};
    }
    function offer(ev){
      if(!ev.isTrusted||ev.target.closest?.('[data-pc-ui]'))return;
      if(ev.type==='keyup'&&!ev.shiftKey)return;
      clearSelection();
      if(ev.target.closest?.(skip))return;
      const data=selected();
      if(!data)return;
      const rect=data.range.getBoundingClientRect();
      if(!rect.width||!rect.height)return;
      const {phrase}=data;
      const {el,root}=selection=host('library-selection');
      const add=button('В фильтры',()=>{
        const valid=selected()?.phrase===phrase;
        clearSelection();
        if(!valid)return;
        const {fragments}=getSettings();
        const key=fold(phrase);
        if(fragments.some(v=>fold(v)===key)){notify('Фраза уже есть в фильтрах');return}
        if(fragments.length>=100){notify('В списке 100 фраз. Удалите одну запись.');return}
        const section=PC.sectionKey();
        change({fragments:[...fragments,phrase]});
        notify('Скрываем посты с фразой «'+phrase+'»',()=>{
          if(section!==PC.sectionKey())return;
          change({fragments:getSettings().fragments.filter(v=>v!==phrase)});
        });
      },'selection');
      add.title='Скрывать посты с этой фразой в заголовке или тексте';
      add.prepend(PC.uiIcon('filters'));
      add.onmousedown=e=>e.preventDefault();
      root.append(add);document.body.append(el);
      const x=Math.max(8,Math.min(innerWidth-el.offsetWidth-8,rect.left));
      const y=rect.top>=el.offsetHeight+12?rect.top-el.offsetHeight-7:rect.bottom+7;
      el.style.left=x+'px';el.style.top=Math.max(8,Math.min(y,innerHeight-el.offsetHeight-8))+'px';
    }
    // A native context menu stays usable. The contextual action appears
    // above the selection and remains available after the menu is dismissed.
    for(const type of ['pointerup','contextmenu','keyup'])document.addEventListener(type,offer,{capture:true,passive:true});
    document.addEventListener('pointerdown',e=>{if(selection&&e.target!==selection.el)clearSelection()},{capture:true,passive:true});
    document.addEventListener('selectionchange',()=>{if(selection&&window.getSelection()?.isCollapsed)clearSelection()});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')clearSelection()},true);
    window.addEventListener('scroll',e=>{if(selection&&e.isTrusted)clearSelection()},{passive:true});
    window.addEventListener('resize',clearSelection);
    api={editStory,editNote};
    return {sync,decorate,forget,menu};
  };

  PC.mountLibrary=({section,button,node,sync,getSettings,toggle})=>{
    const {body,details,total}=section('Читать позже и заметки','templates');
    const tabs=node('div','pc-choice');
    const search=node('input','entry pc-wide'),folders=node('select','pc-wide');
    search.type='search';search.placeholder='Поиск';search.autocomplete='off';
    search.setAttribute('aria-label','Поиск в библиотеке');
    folders.setAttribute('aria-label','Папка закладок');
    const rows=node('ul'),empty=node('p','hint');
    const saved=button('','Закладки',()=>view(false));
    const notes=button('','Заметки',()=>view(true));
    tabs.append(saved,notes);
    let noteMode=false,limit=20;
    const more=button('link more','Показать ещё записи',()=>{limit+=20;render()});
    const showNotes=toggle('showAuthorNotes','Заметки рядом с ником');
    const direct=button('link','',()=>{
      const el=document.querySelector(PC.directSelector);
      if(!el)return;
      const item=PC.readCard(el);
      const focus=()=>direct.focus({preventScroll:true});
      if(noteMode)api.editNote(item.author,focus);
      else api.editStory(entryFor(el,item),focus);
    });
    function view(mode){
      if(mode!==noteMode)search.value='';
      noteMode=mode;limit=20;render();
    }
    function render(){
      const s=getSettings();
      const count=s.readLater.length+s.authorNotes.length;
      total.hidden=!count;total.textContent=String(count);
      if(!details.open)return;
      const el=document.querySelector(PC.directSelector);
      direct.hidden=!el||!s.enabled;
      if(el&&s.enabled){
        const header=el.querySelector(':scope > .story__main > .story__header');
        const id=el.dataset.storyId;
        direct.hidden=noteMode?!header||!PC.authorOf(el,header):!validId(id);
        direct.textContent=noteMode?'Заметка об авторе':s.readLater.some(v=>v.id===id)?'Изменить закладку':'Сохранить открытый пост';
      }
      saved.setAttribute('aria-pressed',String(!noteMode));notes.setAttribute('aria-pressed',String(noteMode));
      saved.textContent='Закладки · '+s.readLater.length;notes.textContent='Заметки · '+s.authorNotes.length;
      folders.hidden=noteMode||!s.readLater.length;
      showNotes.hidden=!noteMode;
      const query=fold(search.value),value=folders.value;
      const list=noteMode?s.authorNotes:s.readLater;
      const results=list.filter(it=>{
        if(!noteMode&&value&&value!=='folder:'+it.folder)return false;
        return !query||fold(noteMode?it.name+' '+it.note:it.title+' '+it.author+' '+it.folder).includes(query);
      });
      empty.hidden=results.length>0;
      empty.textContent=list.length?'Совпадений нет.':noteMode?
        'В меню поста выберите «Заметка об авторе».':'Выберите «Читать позже» в меню поста.';
      search.hidden=!list.length&&!query;
      search.placeholder=noteMode?'Имя автора или заметка':'Заголовок, автор или папка';
      more.hidden=limit>=results.length;
      rows.replaceChildren(...results.slice(0,limit).map(it=>{
        const li=node('li','row item');
        li.style.cssText='padding-block:10px;border-top:1px solid var(--line);align-items:flex-start;gap:8px';
        const content=node('div'),detail=node('p','hint',noteMode?it.note:[it.folder||'Без папки',it.author].filter(Boolean).join(' · '));
        content.style.minWidth='0';
        const title=node(noteMode?'h3':'a','',noteMode?it.name:it.title);
        if(!noteMode){
          title.href='https://pikabu.ru'+it.path;
          title.target='_blank';title.rel='noopener noreferrer';
          title.style.cssText='color:var(--text);font-weight:550;text-underline-offset:3px;text-decoration-color:var(--edge)';
          if(location.protocol==='file:')title.onclick=e=>e.preventDefault();
        }
        const restore=()=>{
          const item=[...rows.children].find(n=>n.dataset.key===it.id);
          (item?.lastChild||(noteMode?notes:saved)).focus({preventScroll:true});
        };
        li.dataset.key=it.id;
        const edit=button('icon-button','',()=>noteMode?api.editNote(it,restore):api.editStory(it,restore));
        edit.title='Изменить «'+title.textContent+'»';
        edit.setAttribute('aria-label',edit.title);
        edit.append(PC.uiIcon('templates'));
        edit.disabled=!s.enabled;
        content.append(title,detail);li.append(content,edit);return li;
      }));
    }
    function refresh(){
      if(details.open){
        const previous=folders.value;
        const names=folderNames(getSettings().readLater);
        folders.replaceChildren(new Option('Все папки',''),new Option('Без папки','folder:'),
          ...names.map(name=>new Option(name,'folder:'+name)));
        if(previous==='folder:'||names.some(n=>'folder:'+n===previous))folders.value=previous;
      }
      render();
    }
    search.oninput=folders.onchange=()=>{limit=20;render()};
    sync.push(refresh);details.ontoggle=refresh;
    body.append(tabs,direct,showNotes,search,folders,empty,rows,more,toggle('selectionFilter','Кнопка «В фильтры» при выделении'),
      node('p','hint','Выделите до 140 символов в заголовке или тексте поста. Список изменится только по нажатию кнопки.'));
  };
})();
