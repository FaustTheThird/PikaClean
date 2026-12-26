// Read only the loaded images and comments. Never clone a site's links or
// HTML into the viewer, create network requests or touch the voting controls.
(() => {
  'use strict';
  function el(tag,text,cls){
    const n=document.createElement(tag);
    if(text)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  }
  function button(text,label,run){
    const b=el('button',text);
    b.type='button';b.title=label;b.setAttribute('aria-label',label);
    b.onclick=run;
    return b;
  }
  function shadow(host,css){
    const root=host.attachShadow({mode:'closed'}),sheet=new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets=[sheet];
    return root;
  }
  const imageSelector='.story-block_type_image img, .story__content-inner .story-image__image';
  const skip='.avatar,.comment,.comments,.story__header,.story-block_type_video,blockquote,form,[data-pc-ui],[hidden],[aria-hidden=true],[contenteditable=true],.story-block_type_fundraising';
  function photos(card){
    if(!card?.isConnected||!card.matches(PC.cardSelector+','+PC.directSelector)||
       card.matches('[data-pc-hidden],[data-pc-mode="collapse"],[hidden]'))return [];
    return Array.from(card.querySelectorAll(imageSelector)).filter(img=>img.complete&&img.naturalWidth>8&&img.naturalHeight>8&&
      img.closest('article')===card&&!img.closest(skip));
  }
  PC.hasGallery=card=>photos(card).length>0;
  const baseCSS=[
    ':host{all:initial;color-scheme:dark;font:14px/1.45 "Segoe UI",sans-serif;color:#eef3f6}*{box-sizing:border-box}',
    'button,select{cursor:pointer;background:#262f36;border:1px solid #39444d;border-radius:10px;font:inherit;color:inherit;padding:7px 12px;min-height:36px}',
    'button:hover:not(:disabled),select:hover{background:#324636;color:#c2f59e;border-color:#688e52}button:disabled{opacity:.42;cursor:default}',
    ':focus-visible{outline:2px solid #b6ef93;outline-offset:2px}'
  ].join('\n');
  const galleryCSS=baseCSS+[
    'dialog{padding:0;border:0;width:100dvw;max-width:none;height:100dvh;max-height:none;overflow:hidden;background:#0d1216;color:inherit;font:inherit}',
    'dialog[open]{display:flex;flex-direction:column}dialog::backdrop{background:#0d1216}',
    'header,footer{display:flex;align-items:center;gap:8px;padding:12px clamp(10px,2vw,28px);background:#151c21}',
    'header strong{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:16px}',
    'output{color:#bcf29a;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums;margin-inline:6px}',
    'footer{justify-content:center;flex-wrap:wrap}footer span{color:#b4c0ca;margin-inline-start:12px}',
    'button{min-width:40px;font-size:18px}button.fit{font-size:14px;min-width:76px;background:#21342a;color:#c6f5a1}',
    'main{position:relative;overflow:hidden;flex:1;touch-action:none;user-select:none;display:grid;place-items:center;overscroll-behavior:contain}',
    'canvas{position:absolute;cursor:zoom-in}main.zoom canvas{cursor:grab}main.zoom:active canvas{cursor:grabbing}',
    'main button{position:absolute;z-index:1;inset-inline-start:12px;font-size:23px;background:#131d25d9}main button:last-child{inset-inline-start:auto;right:12px}',
    '@media(max-width:740px){footer span{display:none}header strong{font-size:14px}}'
  ].join('\n');
  function viewer(card,list,index,done){
    const host=el('div'),dialog=el('dialog'),head=el('header'),stage=el('main'),foot=el('footer'),canvas=el('canvas');
    const before=document.activeElement,root=document.documentElement;
    const count=el('output'),caption=el('strong'),position=card.dataset.storyId;
    host.dataset.pcUi='gallery';
    dialog.setAttribute('aria-label','Галерея поста');dialog.lang='ru';
    const close=button('×','Закрыть галерею',end);close.autofocus=true;
    const prev=button('←','Предыдущее фото',()=>slide(-1)),next=button('→','Следующее фото',()=>slide(1));
    const fit=button('100%','Вписать в окно',()=>zoom(1));fit.className='fit';
    const minus=button('−','Уменьшить',()=>zoom(k/1.3)),plus=button('+','Увеличить',()=>zoom(k*1.3));
    head.append(caption,count,close);stage.append(canvas,prev,next);
    foot.append(minus,fit,plus,el('span','← → листать · колесо для масштаба · двойной щелчок для сброса'));
    canvas.setAttribute('role','img');
    let k=1,x=0,y=0,drag=null;
    function paint(){
      const w=stage.clientWidth,h=stage.clientHeight;
      const scale=Math.min(1,(w-8)/canvas.width,(h-8)/canvas.height);
      canvas.style.width=canvas.width*scale+'px';canvas.style.height=canvas.height*scale+'px';
      const limitX=Math.max(0,(canvas.width*scale*k-w)/2),limitY=Math.max(0,(canvas.height*scale*k-h)/2);
      x=Math.max(-limitX,Math.min(limitX,x));y=Math.max(-limitY,Math.min(limitY,y));
      canvas.style.transform='translate('+x+'px,'+y+'px) scale('+k+')';
      stage.classList.toggle('zoom',k>1);
      fit.textContent=Math.round(100*k)+'%';minus.disabled=k<=1;plus.disabled=k>=8;
    }
    function zoom(value,dx=0,dy=0){
      const size=Math.max(1,Math.min(value,8));
      x=dx-(dx-x)*size/k;y=dy-(dy-y)*size/k;k=size;paint();
    }
    function slide(step){
      index=(index+step+list.length)%list.length;
      const src=list[index];
      if(!src.isConnected||!src.complete||!src.naturalWidth||position!==card.dataset.storyId)return end();
      const scale=Math.min(1,4930/src.naturalWidth,4930/src.naturalHeight,Math.sqrt(10000000/src.naturalWidth/src.naturalHeight));
      canvas.width=Math.max(1,Math.round(src.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(src.naturalHeight*scale));
      try{canvas.getContext('2d').drawImage(src,0,0,canvas.width,canvas.height)}
      catch{return end()}
      caption.textContent=PC.clean(src.alt||card.querySelector('.story__title')?.textContent).slice(0,160)||'Галерея поста';
      count.textContent=(index+1)+' из '+list.length;
      canvas.setAttribute('aria-label',caption.textContent);
      prev.hidden=next.hidden=list.length===1;
      drag=null;zoom(1);
    }
    function end(){
      window.removeEventListener('resize',paint);dialog.close();host.remove();
      canvas.width=canvas.height=0;root.removeAttribute('data-pc-gallery-open');
      if(before?.isConnected)before.focus({preventScroll:true});
      done();
    }
    stage.onwheel=e=>{
      if(e.ctrlKey||e.metaKey||!e.deltaY)return;
      e.preventDefault();
      const r=stage.getBoundingClientRect();
      zoom(k*(e.deltaY<0?1.2:1/1.2),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
    };
    canvas.ondblclick=()=>zoom(k>1?1:2);
    canvas.onpointerdown=e=>{
      if(e.button||k<=1)return;
      canvas.setPointerCapture(e.pointerId);drag=[e.clientX-x,e.clientY-y];
    };
    canvas.onpointermove=e=>{if(drag){x=e.clientX-drag[0];y=e.clientY-drag[1];paint()}};
    canvas.onlostpointercapture=()=>{drag=null};
    dialog.oncancel=e=>{e.preventDefault();end()};
    dialog.onkeydown=e=>{
      if(e.ctrlKey||e.altKey||e.metaKey)return;
      e.stopPropagation();
      const actions={ArrowLeft:()=>slide(-1),ArrowRight:()=>slide(1),'+':()=>zoom(k*1.3),'=':()=>zoom(k*1.3),'-':()=>zoom(k/1.3),0:()=>zoom(1)};
      if(Object.hasOwn(actions,e.key)){e.preventDefault();actions[e.key]()}
    };
    dialog.append(head,stage,foot);shadow(host,galleryCSS).append(dialog);
    root.setAttribute('data-pc-gallery-open','');document.body.append(host);
    dialog.showModal();window.addEventListener('resize',paint);slide(0);
    return dialog.open?end:null;
  }
  const number=v=>/^[1-9]\d{0,19}$/.test(v)?String(v):'';
  const later=(a,b)=>a.length>b.length||a.length===b.length&&a>b;
  // Never take a name, rating or ID from a nested reply.
  function readRow(entry,card,box){
    const body=entry.querySelector(':scope > .comment__body')||entry;
    const head=body.querySelector(':scope > .comment__header')||body;
    const user=head.querySelector('.comment__user a:has(.user__nick),a.comment__user-link,a.comment__user,a.user__nick')||
      head.querySelector('.comment__user a[href]');
    const account=user?.closest('.comment')===entry?user:null;
    const score=head.querySelector('.comment__rating-count');
    const id=number(entry.dataset.commentId)||number(entry.dataset.id)||number(entry.id.match(/^comment_(\d+)$/)?.[1]);
    const author=number(entry.dataset.authorId||entry.dataset.userId||account?.dataset.id);
    const owner=number(card.dataset.authorId);
    const path=PC.localPath(account);
    const byAuthor=owner&&author?owner===author:/^\/@[^/]+$/u.test(path)&&
      path===PC.localPath(card.querySelector('.story__header .story__user-link'));
    const pid=number(entry.dataset.parentId)||number(entry.dataset.meta?.match(/(?:^|;)pid=(\d+)/)?.[1]);
    const parent=entry.parentElement?.closest('.comment');
    const rating=score?.closest('.comment')===entry?PC.num(score.textContent):null;
    return {entry,el:box||entry,id,pid,parent,reply:!!(parent||pid),rating,byAuthor};
  }
  const navCSS=baseCSS+[
    'nav{display:flex;align-items:center;gap:6px;flex-wrap:wrap;border:1px solid #39444d;background:#171e23;border-radius:14px;padding:8px;box-shadow:0 6px 16px #02050822}',
    'nav select{min-width:135px;flex:1;background:#24332a;color:#c5efa2;padding-inline:8px}button{padding:5px 9px;min-width:36px;font-weight:600}',
    'output{font-size:13px;font-variant-numeric:tabular-nums;color:#c7d4da;white-space:nowrap;min-width:42px;text-align:center}',
    'button[aria-pressed=true]{color:#b4ed93;border-color:#73a453}'
  ].join('\n');
  const markCSS=[
    '[data-pc-new-comment]{box-shadow:inset 3px 0 #9cda76;background:#91cf7210;padding-inline-start:12px}',
    '.pc-score,.pc-author,.pc-new{font-size:13px;font-weight:600;line-height:20px;margin-inline:8px 0;color:#aab8c1}',
    '.pc-author,.pc-new{display:inline-block;font-size:12px;padding:0 6px;border-radius:6px;color:#b9daf7;background:#243947}',
    '.pc-new{background:#263c28;color:#bdeb9c}.pc-score{float:right;padding-right:10px;font-variant-numeric:tabular-nums}',
    '[data-pc-selected-comment]{outline:2px solid #8cc9ee;outline-offset:-2px;border-radius:6px;padding-inline-start:12px}',
    '[data-pc-fold-reply]{display:none!important}',
    '[data-pc-ui=thread-nav]{display:block;position:sticky;top:-2px;margin:6px 0 16px;z-index:2}'
  ].join('\n');
  function navigator(root,side,allowNew){
    const host=el('div'),menu=el('nav'),mode=el('select'),count=el('output');
    host.dataset.pcUi='thread-nav';
    mode.setAttribute('aria-label','Перейти к комментарию');
    menu.setAttribute('aria-label','Навигатор обсуждений');
    if(side){
      const sheet=new CSSStyleSheet();sheet.replaceSync(markCSS);
      const dialog=root.getRootNode();dialog.adoptedStyleSheets=[...dialog.adoptedStyleSheets,sheet];
    }
    const choices={roots:'Ветки',author:'Автор поста',best:'По рейтингу'};
    if(allowNew)choices.fresh='Новые';
    for(const key in choices){const option=el('option',choices[key]);option.value=key;mode.append(option)}
    let rows=[],sets={},selected=null,at=-1,all=false,folded=new Set();
    const previous=button('↑','Предыдущий комментарий',()=>move(-1));
    const next=button('↓','Следующий комментарий',()=>move(1));
    const one=button('Ветка','Свернуть выбранную ветку',()=>{
      if(selected==null)return;
      const key=selected.root;
      if(folded.has(key))folded.delete(key);else folded.add(key);
      all=false;
      if(selected.reply)focus(rows.find(r=>r.entry===key));
      fold();
    });
    const toggle=button('Свернуть ответы','Свернуть все ответы',()=>{
      all=!all;folded.clear();
      if(all){
        for(const row of rows)if(row.reply)folded.add(row.root);
        if(selected?.reply)focus(rows.find(r=>r.entry===selected.root));
      }
      fold();
    });
    mode.onchange=()=>{at=-1;move(1)};
    menu.append(mode,previous,count,next,one,toggle);shadow(host,navCSS).append(menu);
    root.prepend(host);
    function refresh(){
      const list=sets[mode.value]||[];
      const i=list.indexOf(selected);
      at=i;count.textContent=(i<0?'–':String(i+1))+' / '+list.length;
      previous.disabled=next.disabled=!list.length;
      const hasSelection=selected&&rows.some(r=>r.reply&&r.root===selected.root);
      one.disabled=!hasSelection;
      const foldedRoot=hasSelection&&folded.has(selected.root);
      one.textContent=foldedRoot?'+ Ветка':'− Ветка';
      one.setAttribute('aria-label',one.title=foldedRoot?'Развернуть ветку':'Свернуть ветку');
      one.setAttribute('aria-pressed',String(!!foldedRoot));
      toggle.disabled=!rows.some(r=>r.reply);
      toggle.textContent=all?'+ Все':'− Все';
      toggle.setAttribute('aria-label',toggle.title=all?'Развернуть все ответы':'Свернуть все ответы');
      toggle.setAttribute('aria-pressed',String(all));
    }
    function fold(){
      for(const row of rows)row.el.toggleAttribute('data-pc-fold-reply',!!row.reply&&folded.has(row.root));
      refresh();
    }
    function focus(row){
      selected?.el.removeAttribute('data-pc-selected-comment');
      selected=row;
      if(!row)return;
      row.el.setAttribute('data-pc-selected-comment','');
    }
    function move(step){
      const list=sets[mode.value];
      if(!list.length){focus(null);refresh();return}
      const i=at===-1?(step===1?0:list.length-1):(at+step+list.length)%list.length;
      const row=list[i];
      if(row.reply&&folded.delete(row.root)){all=false;fold()}
      focus(row);refresh();
      const pane=side?root.closest('main'):window;
      const top=row.el.getBoundingClientRect().top-(side?pane.getBoundingClientRect().top:76)-host.offsetHeight-16;
      pane.scrollBy({top,behavior:'instant'});
    }
    function update(input){
      rows=input;
      const byEntry=new Map(),byId=new Map(),roots=new Set();
      for(const row of rows){
        byEntry.set(row.entry,row);if(row.id)byId.set(row.id,row);
        row.root=(byEntry.get(row.parent)||byId.get(row.pid))?.root||row.entry;
        roots.add(row.root);
      }
      folded=new Set([...folded].filter(k=>roots.has(k)));
      if(all)for(const r of rows)if(r.reply)folded.add(r.root);
      if(selected&&byEntry.get(selected.entry)?.id!==selected.id)focus(null);
      if(selected)selected=byEntry.get(selected.entry);
      sets={
        roots:rows.filter(r=>!r.reply),
        author:rows.filter(r=>r.byAuthor),
        best:rows.filter(r=>r.rating!==null).sort((a,b)=>b.rating-a.rating),
        fresh:rows.filter(r=>r.fresh)
      };
      for(const option of mode.options){
        const n=sets[option.value].length;
        option.disabled=!n;option.textContent=choices[option.value]+' · '+n;
      }
      if(!sets[mode.value]?.length)mode.value=Object.keys(choices).find(key=>sets[key].length)||'roots';
      fold();
    }
    return {update,host};
  }
  PC.createDiscussion=function({getSettings,notify,current}){
    let active=null,closePhotos=null,listen=false,track=false,serial=Promise.resolve();
    const storage=chrome.storage.local;
    const visited='pcCommentVisits';
    function enqueue(work){
      serial=serial.then(work).catch(()=>{});
      return serial;
    }
    function gallery(card,first){
      if(!getSettings().enabled||!getSettings().gallery||!document.body)return;
      card??=current();
      const list=photos(card);
      if(!list.length){notify('Пока нет загруженных фото в этом посте.');return}
      closePhotos?.();closePhotos=viewer(card,list,Math.max(0,list.indexOf(first)),()=>{closePhotos=null});
    }
    function open(e){
      if(!e.altKey||e.button||e.ctrlKey||e.metaKey||e.shiftKey||!e.isTrusted||e.defaultPrevented||
        !(e.target instanceof HTMLImageElement)||!e.target.matches(imageSelector)||e.target.closest(skip))return;
      const card=e.target.closest('article');
      if(!photos(card).includes(e.target))return;
      e.preventDefault();e.stopImmediatePropagation();gallery(card,e.target);
    }
    function release(){
      if(!active)return;
      const old=active;active=null;
      old.observer.disconnect();clearTimeout(old.timer);
      old.nav?.host.remove();
      for(const row of old.rows)unmark(row.el);
    }
    function unmark(row){
      for(const key of ['data-pc-new-comment','data-pc-selected-comment','data-pc-fold-reply'])row.removeAttribute(key);
    }
    function dispose(){closePhotos?.();release()}
    function discussionId(card){
      return number(card.dataset.storyId)||(card.matches(PC.directSelector)?number(location.pathname.match(/_(\d+)\/?$/)?.[1]):'');
    }
    function init(card,side){
      const s=getSettings(),id=discussionId(card);
      const state={id,card,side,nav:null,rows:[],history:track&&!!id,allowNav:s.commentNav,baseline:'',latest:''};
      if(state.history){
        // A single highest ID per page, never comment contents or handles.
        // On this visit the comparison point stays fixed as replies arrive.
        if(side&&active?.id===id)state.baseline=active.baseline;
        else state.baseline=serial.then(async()=>number((await storage.get(visited))[visited]?.['s'+id])).catch(()=>'');
      }
      return state;
    }
    function mark(state){
      const {id,rows}=state;
      if(state.history){
        let max='';
        for(const row of rows){
          row.fresh=!!state.baseline&&later(row.id,state.baseline);
          row.el.toggleAttribute('data-pc-new-comment',row.fresh);
          if(later(row.id,max))max=row.id;
        }
        if(max&&later(max,state.latest)){
          state.latest=max;
          enqueue(async()=>{
            if(!track)return;
            const data=await storage.get(visited),map=data[visited]||{};
            if(!track)return;
            // Prefix numeric IDs so object key iteration retains visit order.
            const key='s'+id;
            const entries=Object.entries(map).filter(([k,val])=>k[0]==='s'&&number(k.slice(1))&&number(val)&&k!==key);
            const high=later(number(map[key]),max)?map[key]:max;
            await storage.set({[visited]:Object.fromEntries([...entries.slice(-499),[key,high]])});
          });
        }
      }
      state.nav?.update(rows);
    }
    async function side(card,root,cards){
      const state=init(card,true);
      state.rows=cards.map(r=>readRow(r.entry,card,r.box));
      if(state.history)state.baseline=await state.baseline;
      if(!root.isConnected||!getSettings().enabled)return;
      if(state.allowNav)state.nav=navigator(root,true,state.history);
      else {
        const sheet=new CSSStyleSheet();sheet.replaceSync(markCSS);
        const dialog=root.getRootNode();dialog.adoptedStyleSheets=[...dialog.adoptedStyleSheets,sheet];
      }
      mark(state);
      for(const row of state.rows){
        const byline=row.el.querySelector('b');
        if(row.rating!==null&&state.allowNav){
          const value=el('span',(row.rating>0?'+':'')+row.rating,'pc-score');
          value.setAttribute('aria-label','Рейтинг · '+row.rating);
          row.el.prepend(value);
        }
        if(row.byAuthor&&state.allowNav)byline.after(el('span','Автор','pc-author'));
        if(row.fresh)byline.after(el('span','Новый','pc-new'));
      }
    }
    const area='.page-story__comments,.story-comments,.comments';
    const commentArea='.comment,.comment__rating-count,.comment__user,.comment__content,.comment__header';
    function direct(card){
      const s=getSettings();
      if(!s.enabled||!s.commentNav&&!track)return;
      const page=card.closest('.page-story')||card.parentElement?.parentElement;
      if(!page||page===document.body)return;
      if(active?.card===card&&active.id===discussionId(card)&&active.allowNav===s.commentNav&&active.track===track){
        if(!active.root?.isConnected)active.queue();
        return;
      }
      const previous=active?.card===card&&active.id===discussionId(card)&&active.history&&track?active:null;
      release();
      const state=active=init(card,false);state.track=track;
      if(previous){
        state.baseline=previous.baseline;
        state.latest=previous.latest;
      }
      const cache=new WeakMap();
      const observer=state.observer=new MutationObserver(changes=>{
        for(const m of changes){
          const target=m.target.nodeType===1?m.target:m.target.parentElement;
          if(!target||target.closest('[data-pc-ui],form,[contenteditable=true]'))continue;
          const owner=target.closest('.comment');
          if(owner)cache.delete(owner);
          if(m.type==='characterData'&&!target.matches('.comment__rating-count'))continue;
          if(m.type==='childList'&&!target.matches(commentArea)&&
             ![...m.addedNodes,...m.removedNodes].some(n=>n.nodeType===1&&
               (n.matches(area+','+commentArea)||n.querySelector(area+','+commentArea))))continue;
          queue();
        }
      });
      function queue(){
        if(!state.timer)state.timer=setTimeout(scan,120);
      }
      state.queue=queue;
      function scan(){
        state.timer=0;
        if(active!==state)return;
        if(!card.isConnected||!card.matches(PC.directSelector)){release();return}
        if(typeof state.baseline!=='string')return;
        const root=page.querySelector(':scope > .story-comments,:scope > .page-story__comments')||
          page.querySelector('.comments:not(.related-stories-feed *,article *)');
        observer.disconnect();
        if(state.root!==root){
          state.nav?.host.remove();state.nav=null;state.root=root;
          for(const row of state.rows)unmark(row.el);
          state.rows=[];
        }
        if(root){
          const rows=[];
          for(const entry of root.querySelectorAll('.comment')){
            if(entry.closest('[hidden],[aria-hidden=true],blockquote,.story__content-inner,.comment__form,[contenteditable=true]'))continue;
            let row=cache.get(entry);
            if(!row){row=readRow(entry,card);cache.set(entry,row)}
            rows.push(row);
          }
          if(state.allowNav&&rows.length&&!state.nav?.host.isConnected)state.nav=navigator(root,false,state.history);
          const retained=new Set(rows.map(row=>row.entry));
          for(const row of state.rows)if(!retained.has(row.entry))unmark(row.el);
          state.rows=rows;
          if(state.nav)state.nav.host.hidden=!rows.length;
          mark(state);
          observer.observe(root,{childList:true,subtree:true,characterData:true,attributes:true,
            attributeFilter:['data-id','data-parent-id','data-author-id','data-comment-id','hidden','aria-hidden']});
        }
        // Scope changes to the discussion. Only direct children are needed for
        // a delayed site mount, replacement or a switch to another post.
        observer.observe(page,{childList:true});
      }
      Promise.resolve(state.baseline).then(value=>{state.baseline=value;scan()});
    }
    function sync(s){
      const enable=s.enabled&&s.gallery;
      if(enable!==listen){
        if(enable)window.addEventListener('click',open,true);
        else{window.removeEventListener('click',open,true);closePhotos?.()}
        listen=enable;
      }
      if(track&&!s.newComments)enqueue(()=>storage.remove?storage.remove(visited):storage.set({[visited]:{}}));
      track=!!s.newComments&&!chrome.extension?.inIncognitoContext;
      if(!s.enabled||!s.commentNav&&!track)release();
    }
    return {gallery,sync,direct,dispose,side};
  };
})();
