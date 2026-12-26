(() => {
  'use strict';
  // Limit each stream independently. Scrolling never changes the order.
  function groupFeed(records,s,paused) {
    const groups=new Map();
    const limits=[['authorLimit','author'],['communityLimit','community']].filter(([key])=>s[key]&&!paused.has(key));
    const copies=s.duplicates&&!paused.has('duplicates');
    for(const el of document.querySelectorAll(PC.cardSelector)){
      const e=records.get(el);
      if(!e?.post)continue;
      e.copies=[];e.topicCopies=undefined;
      e.reasons=e.baseReasons.slice();e.keys=e.baseKeys.slice();
      e.action=PC.actionOf(s,e.keys);
      if(e.action==='hide'||e.action==='collapse')continue;
      const container=el.parentElement;
      if(!groups.has(container))groups.set(container,{recent:[],seen:new Map(),similar:s.similar&&!paused.has('similar')?PC.similarIndex():null,
        smart:(s.repeatAuthors||s.topicGroups)?PC.smartIndex(s,paused):null});
      const {recent,seen,similar,smart}=groups.get(container);
      const put=(key,text)=>{
        if(paused.has(key))return;
        e.keys.push(key);e.reasons.push(text);e.action=PC.actionOf(s,e.keys);
      };
      for(const [name,field] of limits){
        if(e[field]&&recent.filter(t=>t[field]===e[field]).length>=s[name])
          put(name,PC.ruleNames[name]+' · '+s[name]+' из 20');
      }
      if(e.action==='hide'||e.action==='collapse')continue;
      const text=copies&&e.duplicateBody?'text:'+e.duplicateBody:null;
      const url=copies&&e.duplicateLink?'url:'+e.duplicateLink:null;
      const original=(text&&seen.get(text))||(url&&seen.get(url));
      if(original){
        put('duplicates','Повтор · '+original.title.slice(0,90));
        if(e.action!=='mark'){
          if(!e.revealed)original.copies.push(e.key);
          continue;
        }
      }
      const alike=similar&&e.similarData&&similar.find(e.similarData);
      if(alike){
        put('similar','Похожий текст · '+alike.title.slice(0,90));
        if(e.action!=='mark')continue;
      }
      if(smart&&e.smartInfo)smart(e,put);
      // Only visible posts can be an anchor for later duplicates. Otherwise a
      // post grouped into a topic could swallow the link to unrelated copies.
      if(e.action==='hide'||e.action==='collapse')continue;
      if(!original){
        if(text)seen.set(text,e);
        if(url)seen.set(url,e);
      }
      if(similar&&e.similarData&&!alike)similar.add(e.similarData,e);
      if(limits.length){recent.push(e);if(recent.length>=20)recent.shift()}
    }
  }
  function decorateState(el,e,mode,reveal){
    const topic=e.topicCopies,open=topic?.length&&topic.every(t=>t.revealed);
    const signature=[mode,e.copies?.join(','),topic?.map(t=>t.key).join(','),open,mode&&e.reasons.join(' · '),e.key].join('|');
    const main=e.header?.parentElement;
    if(!main)return;
    if(el.dataset.pcMode!==(mode||undefined)){
      if(mode)el.dataset.pcMode=mode;else delete el.dataset.pcMode;
    }
    const show=mode||e.copies?.length||topic?.length;
    if(!show&&!e.notice)return;
    if(!show){e.notice.remove();e.notice=null;return}
    if(e.notice?.parentNode===main&&e.signature===signature)return;
    e.notice?.remove();
    const bar=document.createElement('div');
    bar.dataset.pcUi='reason';
    if(mode){
      const label=document.createElement('span');
      label.textContent=(mode==='later'?'Скроется после прокрутки · ':'')+e.reasons.join(' · ');
      bar.append(label);
    }
    function button(label,fn){
      const b=document.createElement('button');b.type='button';b.textContent=label;
      b.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();fn()});
      bar.append(b);
    }
    if(mode==='collapse'||mode==='later')button(mode==='later'?'Оставить':'Раскрыть',()=>reveal(e.key,true));
    if(e.copies?.length)button('Показать повторы · '+e.copies.length,()=>reveal(new Set(e.copies),true));
    if(topic?.length)button(open?'Свернуть по теме':'Ещё по теме · '+topic.length,()=>reveal(new Set(topic.map(t=>t.key)),!open));
    main.append(bar);e.notice=bar;e.signature=signature;
  }
  function reading(records,getSettings,moveOn){
    const watching=new Set();
    let active=null;
    const io=new IntersectionObserver(entries=>{
      for(const {target,isIntersecting} of entries)if(!isIntersecting&&watching.has(target)){
        stop(target);moveOn(target);
      }
    });
    function stop(el){if(watching.delete(el))io.unobserve(el);if(active===el)active=null}
    function focus(ev){
      if(!ev.isTrusted||!(ev.target instanceof Element))return;
      active=ev.target.closest(PC.cardSelector);
    }
    for(const name of ['pointerover','pointerdown','focusin'])document.addEventListener(name,focus,{passive:true,capture:true});
    function hold(el,prior,e,manual){
      if(!getSettings().protectReading||!prior||manual||e.revealed||!['hide','collapse'].includes(e.action)
        ||prior.storyId!==e.storyId||el.hasAttribute('data-pc-pending')){
        if(watching.has(el))stop(el);
        return false;
      }
      if(watching.has(el))return true;
      if(prior.hidden||prior.mode==='collapse'||active!==el)return false;
      watching.add(el);io.observe(el);
      return true;
    }
    return {hold,stop};
  }

  // Persist only the post IDs and offsets for this tab's last feed. Never
  // store article text, author data or query strings.
  function returnToPost(records,getSettings) {
    const key='PikaClean.position.v2';
    let wanted=null,until=0,timer=0,lastUrl=location.pathname;
    const enabled=()=>getSettings().enabled&&getSettings().returnPosition;
    function save(el){
      if(!enabled()||!PC.isFeedPage())return;
      const candidates=[el];
      for(const side of ['nextElementSibling','previousElementSibling']){
        let next=el;
        for(let i=0;i<60&&(next=next[side]);i++){
          const e=records.get(next);
          if(e?.post&&!e.hidden&&PC.validStoryId(e.storyId)){candidates.push(next);break}
        }
      }
      const points=candidates.map(n=>[records.get(n)?.storyId,n.getBoundingClientRect().top]).filter(([v])=>PC.validStoryId(v));
      if(points.length)try{sessionStorage.setItem(key,JSON.stringify({route:location.pathname,points}))}catch{}
    }
    document.addEventListener('click',ev=>{
      if(!enabled()||ev.button!==0||ev.metaKey||ev.ctrlKey||ev.shiftKey)return;
      const link=ev.target.closest?.('a[href]'),post=link?.closest(PC.cardSelector);
      if(post&&link.target!=='_blank'&&/^\/story\//.test(PC.localPath(link)))save(post);
    },true);
    function cancel(){clearTimeout(timer);wanted=null}
    for(const event of ['pointerdown','wheel','touchstart','keydown'])window.addEventListener(event,ev=>{
      if(ev.isTrusted)cancel();
    },{capture:true,passive:true});
    function restore(){
      if(!wanted||!enabled()||Date.now()>until){cancel();return}
      if(!PC.isFeedPage()){timer=setTimeout(restore,100);return}
      const visible=new Map();
      for(const [el,e] of records)if(e.post&&!e.hidden&&!el.hasAttribute('data-pc-pending'))visible.set(e.storyId,el);
      for(const [id,top] of wanted){
        const el=visible.get(id);
        if(!el||!el.getClientRects().length)continue;
        const dy=el.getBoundingClientRect().top-top;
        if(Math.abs(dy)>1)scrollBy({top:dy,behavior:'instant'});
        break;
      }
      timer=setTimeout(restore,180);
    }
    function resume(){
      cancel();
      if(!enabled()||/^\/story\//.test(location.pathname))return;
      try{
        const data=JSON.parse(sessionStorage.getItem(key));
        if(!data||data.route!==location.pathname||!Array.isArray(data.points))return;
        wanted=data.points.slice(0,3).filter(p=>Array.isArray(p)&&PC.validStoryId(p[0])&&Number.isFinite(p[1])&&Math.abs(p[1])<100000);
        until=Date.now()+2400;timer=setTimeout(restore,80);
      }catch{}
    }
    function route(){
      if(lastUrl===location.pathname)return;
      const old=lastUrl;lastUrl=location.pathname;
      if(/^\/story\//.test(old))resume();else cancel();
    }
    if(performance.getEntriesByType('navigation')[0]?.type==='back_forward')resume();
    window.addEventListener('pageshow',ev=>{if(ev.persisted)resume()});
    window.addEventListener('pagehide',cancel);
    return {route,clear(){cancel();try{sessionStorage.removeItem(key)}catch{}}};
  }
  Object.assign(PC,{groupFeed,decorateState,reading,returnToPost});
})();
