// Optional local widget rules and comment folding. No arbitrary CSS input.
(() => {
  'use strict';
  const zones={
    feed:['.stories-feed__container','Лента'],
    side:['.sidebar__inner','Боковая панель'],
    post:['.page-story__before-comments','Под постом'],
    tag:['.stories-search_tags-page','Страница тега'],
    main:['.main__inner','Над лентой']
  };
  const maxRules=32;
  const widgetName=/(?:^|[-_])(?:ads?|advert\w*|banner\w*|brand\w*|campaign|carousel|countdown|coupon\w*|discount\w*|fundraising|game\w*|neuro|offer\w*|partner\w*|promo\w*|recommend\w*|sale|service\w*|special|sponsor\w*|suggest\w*|teaser|widget\w*)(?:[-_]|$)/i;
  const wrapper=':is(div,section,aside)';
  const protect='article,.story,[data-story-id],.story__content,.story__main,blockquote,.comment,.comments,.comment__children,.comments__nav-point,.story-comments,form,input,textarea,select,[contenteditable],[role="textbox"],nav,[role="navigation"],.sidebar-block__content_menu,.header,.sidebar-footer,[data-pc-ui]';
  const structures='main,.stories-feed__container,.stories-feed,.stories-feed__spinner,.stories-feed__message,.sidebar__inner,.page-story,.page-story__before-comments,.main__inner';
  // This guard is also part of the final selector. A wrapper that acquires a
  // form, an article or a navigation control automatically becomes visible.
  const slot=wrapper+':not('+protect+','+structures+'):not(:is('+protect+') *):not(:has('+protect+','+structures+'))';
  const slotPath=Object.values(zones).map(([zone])=>zone+' > '+wrapper).join(',');
  function validRule(raw) {
    if(typeof raw!=='string'||raw.length>115) return false;
    const match=/^([a-z]+):(role|class|module|id):([a-zA-Z][\w-]{1,94})$/.exec(raw);
    return !!match && Object.hasOwn(zones,match[1]) && widgetName.test(match[3]) &&
      (match[2]!=='module'||match[3].endsWith('--'));
  }
  PC.cleanElementRules=raw=>Array.isArray(raw)
    ?[...new Set(raw.filter(validRule))].slice(0,maxRules):[];

  function selector(rule) {
    const [where,type,name]=rule.split(':');
    const token=type==='module'?':is([class^="'+name+'"],[class*=" '+name+'"])'
      :type==='role'?'[data-role="'+name+'"]':type==='id'?'#'+name:'.'+name;
    const nested=wrapper+':only-child';
    // Accept a single-child mount point, never a wrapper with other widgets.
    return zones[where][0]+' > '+slot+':is('+token+',:has(> '+nested+token+'),:has(> '+nested+' > '+nested+token+'))';
  }

  function identify(target) {
    const root=target?.closest(slotPath);
    if(!root || !root.matches(slot)) return null;
    const where=Object.keys(zones).find(k=>root.parentElement.matches(zones[k][0]));
    let el=root;
    for(let depth=0;depth<=2 && el?.matches(wrapper);depth++) {
      const keys=['role:'+el.dataset.role];
      for(const token of el.classList) {
        const module=/^(.+?__[\w-]+?--)[A-Za-z0-9_-]{5,}$/.exec(token);
        keys.push(module?'module:'+module[1]:'class:'+token);
      }
      keys.push('id:'+el.id);
      for(const key of keys) {
        const rule=where+':'+key;
        if(validRule(rule) && root.matches(selector(rule))) return {root,rule};
      }
      el=el.childElementCount===1?el.firstElementChild:null;
    }
    return null;
  }

  const protectedReply='.comment,.comments,.comment__children,.comment__form,form,input,textarea,select,[contenteditable],[role="textbox"]';
  const commentUI='[data-pc-ui="comment-toggle"]';
  const muted='data-pc-muted-comment';

  // Walk only the current comment. A reply is neither its parent's author
  // nor part of the text that may be folded.
  function readComment(comment) {
    const parts=[],fallback=[],old=[],buttons=[];
    const walker=document.createTreeWalker(comment,NodeFilter.SHOW_ELEMENT,{
      acceptNode:el=>el.matches(protectedReply+',blockquote,pre,code')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT
    });
    let path='',id=comment.dataset.authorId||comment.dataset.userId||'',conflict=false;
    for(let el=walker.nextNode();el;el=walker.nextNode()) {
      if(el.matches(commentUI)) {buttons.push(el);continue}
      if(el.hasAttribute(muted)) old.push(el);
      if(el.matches('.comment__content,.comment__text,.comment__media,.comment__attachments,.comment__body') &&
         !el.querySelector(protectedReply)) {
        (el.matches('.comment__body')?fallback:parts).push(el);
      }
      if(!el.matches('a[href]') || el.closest('.comment__content,.comment__text') ||
        !el.matches('.comment__user-link,.comment__user,.user__nick,.comment__user a,.comment__header a')) continue;
      const link=PC.localPath(el);
      if(!/^\/@[^/?#]{1,120}$/u.test(link)) continue;
      const raw=el.dataset.userId||el.dataset.id||'';
      if((path && path!==link)||(raw && id && raw!==id)) conflict=true;
      path=link;
      id ||= raw;
    }
    const authorId=/^[1-9]\d{0,19}$/.test(id)?id:path;
    const author=authorId && !conflict?{id:authorId,path}:null;
    return {author,parts:parts.length?parts:fallback,old,buttons};
  }

  function matchAuthor(list) {
    const ids=new Set(list.map(a=>a.id));
    return author=>ids.has(author.id)||ids.has(author.path)||
      (author.id.startsWith('/@')&&PC.matchesAuthor(list,author));
  }
  function comments() {
    let states=new WeakMap(),signature='',isBlocked,isAllowed;
    function update(el) {
      if(!el.isConnected) return;
      const {author,parts,old,buttons}=readComment(el);
      const blocked=el.matches('.comment') && !el.closest('blockquote,.story__content-inner,[contenteditable]') &&
        author && parts.length && isBlocked(author) && !isAllowed(author);
      let state=states.get(el);
      const key=blocked && [el.dataset.id,el.id,el.dataset.commentId,author.id,author.path].join('/');
      if(!blocked || state?.key!==key) {
        state=null;
        states.delete(el);
      }
      for(const button of buttons) if(button!==state?.button) button.remove();
      for(const part of old) if(!blocked || !parts.includes(part)) part.removeAttribute(muted);
      if(!blocked) return;
      if(!state) {
        const button=document.createElement('button');
        button.type='button';
        button.dataset.pcUi='comment-toggle';
        state={button,key,open:false};
        states.set(el,state);
        button.addEventListener('click',event=>{
          event.preventDefault();
          event.stopPropagation();
          if(states.get(el)!==state) return;
          state.open=!state.open;
          update(el);
        });
      }
      const {button,open}=state;
      const label=open?'Свернуть комментарий':'Комментарий скрыт · Показать';
      if(button.textContent!==label) button.textContent=label;
      button.setAttribute('aria-expanded',String(open));
      if(parts[0].previousElementSibling!==button) parts[0].before(button);
      for(const part of parts) part.toggleAttribute(muted,!open);
    }

    const observer=new MutationObserver(changes=>{
      const dirty=new Set();
      for(const change of changes) {
        const target=change.target;
        if(target.closest('[data-pc-ui]')) continue;
        const comment=target.closest('.comment');
        if(comment) dirty.add(comment);
        if(change.attributeName==='class' && states.has(target)) dirty.add(target);
        for(const node of change.addedNodes) {
          if(node.nodeType!==1 || node.hasAttribute('data-pc-ui')) continue;
          if(node.matches('.comment')) dirty.add(node);
          if(node.childElementCount)
            for(const reply of node.querySelectorAll('.comment')) dirty.add(reply);
        }
      }
      for(const comment of dirty) update(comment);
    });
    return s=>{
      const blockedAuthors=s.enabled && s.hideComments?s.blockedAuthors.concat(
        (s.snoozed||[]).filter(t=>t.type==='author' && t.until>Date.now())):[];
      const active=blockedAuthors.length>0;
      const next=active?JSON.stringify([blockedAuthors,s.allowedAuthors]):'';
      if(signature===next) return;
      signature=next;
      observer.disconnect();
      document.documentElement.toggleAttribute('data-pc-comments',active);
      if(active) {
        isBlocked=matchAuthor(blockedAuthors);
        isAllowed=matchAuthor(s.allowedAuthors);
        for(const comment of document.querySelectorAll('.comment')) update(comment);
        observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,
          attributeFilter:['class','href','data-author-id','data-user-id','data-comment-id','data-id','id','contenteditable','role']});
      } else {
        states=new WeakMap();
        isBlocked=isAllowed=null;
        for(const el of document.querySelectorAll('['+muted+']')) el.removeAttribute(muted);
        for(const button of document.querySelectorAll(commentUI)) button.remove();
      }
    };
  }

  function picker({change,getSettings,notify},onClose) {
    const host=document.createElement('div');
    host.dataset.pcUi='picker';
    const shadow=host.attachShadow({mode:'closed'});
    const sheet=new CSSStyleSheet();
    sheet.replaceSync([
      '.bar{position:fixed;inset:auto 12px 20px;margin:auto;width:min(760px,100% - 24px);',
      'display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:14px;box-sizing:border-box;',
      'border:1px solid #48525d;background:#191d21;color:#f2f5f6;border-radius:16px;box-shadow:0 6px 25px #0006;',
      'font:15px/1.45 "Segoe UI",sans-serif;cursor:default;color-scheme:dark}',
      '.message{flex:1 1 220px;overflow-wrap:anywhere;padding:0 5px}',
      'button{background:#2b3136;border:0;color:#e4e9ec;cursor:pointer;font:inherit;font-weight:500;',
      'padding:9px 13px;border-radius:10px}button:hover{background:#3a424a}button:focus-visible{outline:2px solid #a1e77c}',
      '.save{background:#a1e77c;color:#182212}.save:hover{background:#b4fa90}'
    ].join(''));
    shadow.adoptedStyleSheets=[sheet];
    const bar=document.createElement('div');
    bar.className='bar';
    bar.setAttribute('role','dialog');
    bar.setAttribute('aria-modal','true');
    bar.setAttribute('aria-label','Выбор виджета PikaClean');
    const message=document.createElement('div');
    message.className='message';
    message.setAttribute('role','status');
    bar.append(message);
    const button=(title,fn)=>{
      const el=document.createElement('button');
      el.textContent=title;
      el.type='button';
      el.onclick=fn;
      bar.append(el);
      return el;
    };
    let selected='',targets=[],index=0,frame=0;
    const next=button('Дальше',()=>{
      index=(index+1)%targets.length;
      targets[index].scrollIntoView({block:'center',behavior:'instant'});
      next.textContent='Дальше · '+(index+1)+'/'+targets.length;
    });
    const retry=button('Выбрать другой',reset);
    const cancel=button('Отмена · Esc',close);
    const save=button('Скрыть',()=>{
      const current=matches(selected);
      if(!current.length) {reset();return}
      if(current.length!==targets.length || current.some((el,i)=>el!==targets[i])) {
        preview(selected,current);
        message.textContent='Страница изменилась. Проверьте совпадения ещё раз · '+current.length;
        return;
      }
      const rules=getSettings().elementRules, rule=selected;
      close();
      if(rules.includes(rule)) return;
      if(rules.length>=maxRules) {notify('Список виджетов заполнен');return}
      change({elementRules:[...rules,rule]});
      notify('Виджет скрыт',()=>change({elementRules:getSettings().elementRules.filter(v=>v!==rule)}));
    });
    save.className='save';
    shadow.append(bar);
    const before=document.activeElement;
    bar.addEventListener('click',event=>event.stopPropagation());
    bar.addEventListener('pointermove',event=>event.stopPropagation());
    const matches=rule=>Array.from(document.querySelectorAll(selector(rule)));
    function highlight(nodes) {
      for(const el of targets) if(!nodes.includes(el)) el.removeAttribute('data-pc-preview');
      for(const el of nodes) el.toggleAttribute('data-pc-preview',true);
      targets=nodes;
    }
    function preview(rule,nodes,current) {
      selected=rule;
      index=Math.max(0,nodes.indexOf(current));
      highlight(nodes);
      message.textContent='Будут скрыты все выделенные вставки · '+nodes.length+' на странице';
      next.hidden=nodes.length<2;
      next.textContent='Дальше · '+(index+1)+'/'+nodes.length;
      retry.hidden=save.hidden=false;
      save.focus({preventScroll:true});
    }
    function reset() {
      selected='';
      highlight([]);
      message.textContent='Нажмите на виджет для предпросмотра. Esc для отмены.';
      next.hidden=retry.hidden=save.hidden=true;
      cancel.focus({preventScroll:true});
    }
    function close() {
      window.removeEventListener('keydown',key,true);
      cancelAnimationFrame(frame);
      highlight([]);
      host.remove();
      before?.focus({preventScroll:true});
      onClose();
    }
    function key(event) {
      if(event.key==='Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      } else if(event.key==='Tab') {
        event.preventDefault();
        const buttons=[...bar.querySelectorAll('button:not([hidden])')];
        buttons[(buttons.indexOf(shadow.activeElement)+(event.shiftKey?-1:1)+buttons.length)%buttons.length].focus();
      }
    }
    const under=event=>document.elementsFromPoint(event.clientX,event.clientY).find(el=>el!==host);
    host.addEventListener('pointermove',event=>{
      if(selected || frame) return;
      frame=requestAnimationFrame(()=>{
        frame=0;
        if(selected) return;
        const el=identify(under(event));
        highlight(el?[el.root]:[]);
      });
    });
    host.addEventListener('click',event=>{
      event.stopPropagation();
      event.preventDefault();
      const entry=identify(under(event));
      if(entry) preview(entry.rule,matches(entry.rule),entry.root);
      else {
        reset();
        message.textContent='Здесь нет отдельного виджета. Выберите промовставку в ленте или боковой панели.';
      }
    });
    document.body.append(host);
    window.addEventListener('keydown',key,true);
    reset();
    return close;
  }

  PC.createTools=function createTools(api) {
    const syncComments=comments();
    let sheet,last='',cancel;
    return {
      sync(s) {
        syncComments(s);
        if(!s.enabled) {cancel?.();cancel=null}
        const rules=s.enabled?PC.cleanElementRules(s.elementRules):[];
        const signature=rules.join('|');
        if(last===signature) return;
        last=signature;
        if(!rules.length) {
          document.adoptedStyleSheets=document.adoptedStyleSheets.filter(item=>item!==sheet);
          sheet=null;
        } else {
          if(!sheet) {
            sheet=new CSSStyleSheet();
            document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
          }
          sheet.replaceSync(rules.map(rule=>selector(rule)+'{display:none!important}').join('\n'));
        }
      },
      pick() {
        if(!api.getSettings().enabled || !document.body) return;
        cancel?.();
        cancel=picker(api,()=>{cancel=null});
      }
    };
  };

  PC.mountTools=function mountTools({section,button,node,toggle,sync,change,getSettings,pick}) {
    const {body,total}=section('Виджеты и комментарии','eyeOff');
    const start=button('link','Выбрать виджет',pick);
    const rows=node('ul');
    rows.setAttribute('aria-label','Скрытые виджеты');
    const reset=button('link','Вернуть все виджеты',()=>{
      reset.hidden=true;
      confirm.hidden=false;
      yes.focus();
    });
    const confirm=node('div','row');
    const yes=button('link','Вернуть все',()=>change({elementRules:[]}));
    confirm.append(yes,button('link','Отмена',()=>{
      confirm.hidden=true;
      reset.hidden=false;
      reset.focus();
    }));
    const hint=node('p','hint');
    body.append(toggle('hideComments','Свернуть комментарии скрытых авторов'),
      node('p','hint','Можно раскрыть отдельный комментарий. Ответы других людей остаются на месте.'),
      node('h3','','Скрытые виджеты'),hint,start,rows,reset,confirm);
    let previous;
    sync.push(()=>{
      const s=getSettings(),rules=s.elementRules;
      start.disabled=!s.enabled||rules.length>=maxRules;
      hint.textContent=!s.enabled?'Для выбора виджета включите PikaClean.':
        rules.length>=maxRules?'Список заполнен. Верните один из виджетов, чтобы выбрать другой.':
        'Выберите вставку на странице и проверьте все совпадения перед сохранением.';
      const signature=rules.join('|');
      if(signature===previous) return;
      previous=signature;
      total.hidden=!rules.length;
      total.textContent=String(rules.length);
      reset.hidden=rules.length<2;
      confirm.hidden=true;
      rows.replaceChildren(...rules.map(rule=>{
        const [zone,,key]=rule.split(':');
        const row=node('li','row item');
        const title=zones[zone][1]+' · '+key.replace(/__host--$/,'');
        const remove=button('link','Вернуть',()=>change({elementRules:getSettings().elementRules.filter(v=>v!==rule)}));
        remove.setAttribute('aria-label','Вернуть «'+title+'»');
        row.append(node('span','',title),remove);
        return row;
      }));
    });
  };
})();
