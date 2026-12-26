// site.css hides Pikabu's Neuro button, including the sticky variant.
// This helper handles its separate popup and the photo promotion in the feed.
(() => {
  'use strict';
  const {fold}=PC;
  const ignore='.story__user-info,.story__user-info-group,.story__user-link,.story__topic,.story__title,.story__sub-info,.story__labels,.story__community,.story__series,.story__content-wrapper,.story__footer,.story__left,.comment,.comments,blockquote,[data-pc-ui],.mini-profile';
  const protectedNodes='article,.stories-feed__container,.story__main,.story__header,.story__user,.story__dots,.story__title,.story__content-wrapper,.comment,[data-pc-ui]';
  const mark='data-pc-neuro-ui';
  const question='[placeholder*="об этом посте"],[data-placeholder*="об этом посте"],[aria-label*="об этом посте"]';
  const dialogTitle='действия с нейро';
  const dialogBoundaries='body,html,.app,.app__inner,.main,.main__inner,'+protectedNodes;
  const slots='.stories-feed__container > :not(article),.stories-feed__container > article.story:has(> .story__main.story__placeholder),.sidebar__inner .sidebar-block_placeholder';
  const feedMark='[data-pc-neuro-ui="feed"]';
  const protectedContent=ignore+',.story__header,.story__tags,.story__content,.story__content-inner,.tags__tag,nav,[role="navigation"],form,[contenteditable="true"],pre,script,style';
  const photoTitle='создай фото с нейро', generate='сгенерировать';

  function photoWidget(slot) {
    // The carousel can be rendered without stable classes. Require two
    // independent signals inside the same slot, never across adjacent cards.
    const article=slot.matches('article')?slot:null;
    const box=article?slot.querySelector(':scope > .story__main.story__placeholder'):slot;
    if(!box || slot.parentElement.closest('article,'+protectedContent)) return;
    const text=fold(box.textContent);
    if(!text.includes(photoTitle)&&!text.includes(generate)) return;
    let title,action;
    const walker=document.createTreeWalker(box,NodeFilter.SHOW_TEXT);
    for(let n=walker.nextNode();n;n=walker.nextNode()) {
      const label=fold(n.data);
      if(label===photoTitle) title=n.parentElement;
      if(label===generate) action=n.parentElement;
      if(title&&action) break;
    }
    // The site sometimes splits a label between spans.
    if(!title) title=[...box.querySelectorAll('h1,h2,h3,h4,[role="heading"]')].find(n=>fold(n.textContent)===photoTitle);
    if(!action) action=[...box.querySelectorAll('button,a,[role="button"]')].find(n=>fold(n.textContent)===generate);
    // A generation link alone can be a regular menu item. Without the
    // heading require a separate button as well as a link to the service.
    if(!title&&!action?.closest('button,[role="button"]')) return;
    const other=title&&action ? action : [...box.querySelectorAll('a[href]')].find(a=>a.hostname==='neuro.pikabu.ru');
    if(!other) return;

    // Use the smallest common parent. Collapse extra wrappers only when
    // they contain this widget alone, keeping nearby links and posts intact.
    let widget=title||action;
    while(!widget.contains(other)) widget=widget.parentElement;
    if(widget.closest('a,button,[role="button"]')) return;
    while(widget!==slot && widget.parentElement.childElementCount===1 &&
      widget.parentElement.textContent.trim()===widget.textContent.trim()) widget=widget.parentElement;
    if(widget.closest('article')!==article || widget.closest(protectedContent) ||
       widget.querySelector('article,.stories-feed__container,'+protectedContent)) return;
    return widget;
  }

  function isPanel(el) {
    const text=fold(el.textContent);
    return text.length<=750 && text.includes(dialogTitle) &&
      (el.querySelector(question)||text.includes('что хотите узнать об этом посте')||
      text.includes('откроется чат в пикабу нейро')||
      (text.includes('объяснить проще')&&text.includes('проверить факты')));
  }
  function inspectWindow(seed) {
    // A portal may be attached to body, outside the story. Require the
    // title and a second independent clue in the same small panel.
    if(seed.closest(ignore)) return;
    for(let n=seed,depth=0;n && depth<7;n=n.parentElement,depth++) {
      if(n.matches(dialogBoundaries)||n.querySelector(protectedNodes)) break;
      if(!isPanel(n)) continue;
      // An overlay host may also contain unrelated menus. Never mark the
      // portal itself if a smaller descendant has all the same evidence.
      while(true) {
        const children=[...n.children].filter(isPanel);
        if(!children.length) break;
        if(children.length>1) return;
        n=children[0];
      }
      if(!n.hasAttribute(mark) && !n.closest(ignore) && !n.querySelector('.popup,[role="dialog"]')) n.setAttribute(mark,'window');
      return;
    }
  }
  function neuroActions() {
    const widgets=new Set(),dirtySlots=new Set();
    function collect(node,subtree) {
      const slot=node.closest(slots);
      if(slot) {dirtySlots.add(slot);return}
      // The site can move a wrapper into a post or reuse a placeholder.
      // Look below the mutation only on insertion or a class change.
      const old=node.closest(feedMark);
      if(old) old.removeAttribute(mark);
      if(!subtree || !node.childElementCount) return;
      for(const el of node.querySelectorAll(slots+','+feedMark)) {
        if(el.matches(slots)) dirtySlots.add(el);
        else if(!el.closest(slots)) el.removeAttribute(mark);
      }
    }
    function add(node) {
      collect(node,true);
      if(node.closest(ignore)) return;
      if(!node.matches(dialogBoundaries) && !node.querySelector('article'))
        widgets.add(node);
    }
    function change(target,attribute) {
      collect(target,attribute==='class');
      if(target.closest(ignore)) return;
      const old=target.closest('[data-pc-neuro-ui="window"]');
      if(old && (!isPanel(old)||old.querySelector(protectedNodes+',.popup,[role="dialog"]'))) old.removeAttribute(mark);
      if(!target.matches(dialogBoundaries)) widgets.add(target);
    }
    function flush(rescan) {
      if(rescan) {
        for(const el of document.querySelectorAll(slots)) dirtySlots.add(el);
        for(const el of document.querySelectorAll(question+',.popup,[role="dialog"],[role="tooltip"]')) widgets.add(el);
        for(const el of document.querySelectorAll('h2,h3,[role="heading"]'))
          if(fold(el.textContent)===dialogTitle) widgets.add(el);
      }
      for(const slot of dirtySlots) {
        if(!slot.isConnected || !slot.matches(slots)) continue;
        const widget=photoWidget(slot);
        if(slot!==widget && slot.matches(feedMark)) slot.removeAttribute(mark);
        for(const old of slot.querySelectorAll(feedMark)) if(old!==widget) old.removeAttribute(mark);
        if(widget && !widget.matches(feedMark)) widget.setAttribute(mark,'feed');
      }
      dirtySlots.clear();
      for(const w of widgets) if(w.isConnected) inspectWindow(w);
      widgets.clear();
    }
    function clear() {
      widgets.clear();dirtySlots.clear();
      for(const n of document.querySelectorAll('[data-pc-neuro-ui]')) n.removeAttribute(mark);
    }
    return {add,change,flush,clear,pending:()=>widgets.size>0||dirtySlots.size>0};
  }
  PC.neuroActions=neuroActions;
})();
