// Feed-only helpers. Measure a few points in the viewport, never the entire
// feed. Chrome's own anchor has priority whenever it has already moved.
(() => {
  'use strict';
  function stabilizer(records) {
    let enabled=false,frame=0,moving=0,points=[],lastY=0,lastWidth=0,adjustments=0,correctedY=null;
    const hosts=new Set();
    function capture(){
      // Programmatic scrollBy also fires a scrollend on every frame. Wait for
      // two quiet frames so continuous scrolling performs no hit testing or
      // forced layout. A new scroll always supersedes a pending correction.
      if(moving){moving--;frame=requestAnimationFrame(capture);return}
      frame=0;points=[];lastY=scrollY;lastWidth=innerWidth;
      if(!enabled||!scrollY||document.hidden||!PC.isFeedPage())return;
      for(const host of hosts){
        if(!host.isConnected){sizes.unobserve(host);hosts.delete(host);continue}
        const box=host.getBoundingClientRect();
        if(box.top>=innerHeight||box.bottom<=0||!box.width)continue;
        const x=Math.floor((Math.max(0,box.left)+Math.min(innerWidth,box.right))/2);
        // Keep a second card as a fallback if the first disappears.
        for(const y of [.36,.72,.15]){
          const hit=document.elementFromPoint(x,Math.round(innerHeight*y));
          const el=hit?.closest(PC.cardSelector);
          if(!el||!records.get(el)?.post||el.parentElement!==host||points.some(p=>p.el===el))continue;
          const part=hit.closest('.story-block,p,.story__header,.story__footer');
          const node=part&&el.contains(part)?part:el;
          points.push({el,node,id:records.get(el).storyId,top:node.getBoundingClientRect().top,cardTop:el.getBoundingClientRect().top});
          if(points.length===2)return;
        }
      }
    }
    function schedule(){
      if(enabled&&!frame)frame=requestAnimationFrame(capture);
    }
    function scroll(){
      // Another picture can finish loading on the very next frame.
      // Our compensation is not a request to stop stabilizing.
      if(correctedY!==null){
        const own=scrollY===correctedY;
        correctedY=null;
        if(own)return;
      }
      moving=2;schedule();
    }
    function resized(){
      if(!enabled||moving||document.hidden)return;
      if(lastY!==scrollY||innerWidth!==lastWidth||!points.length){schedule();return}
      for(const p of points){
        const e=records.get(p.el);
        if(!e?.post||e.hidden||!p.el.isConnected||e.storyId!==p.id||!p.el.getClientRects().length)continue;
        const same=p.el.contains(p.node)&&p.node.getClientRects().length;
        const delta=same?p.node.getBoundingClientRect().top-p.top:p.el.getBoundingClientRect().top-p.cardTop;
        if(Math.abs(delta)<=1&&same)return;
        if(Math.abs(delta)>1){
          scrollBy({top:delta,behavior:'instant'});adjustments++;
          correctedY=lastY=scrollY;
          if(same)return;
        }
        break;
      }
      schedule();
    }
    const sizes=new ResizeObserver(resized);
    function reset(){
      points=[];hosts.clear();sizes.disconnect();cancelAnimationFrame(frame);frame=moving=0;correctedY=null;
    }
    function sync(active){
      if(active===enabled)return;
      enabled=active;
      if(active){
        window.addEventListener('scroll',scroll,{passive:true});
        window.addEventListener('resize',schedule,{passive:true});
        document.addEventListener('visibilitychange',schedule);
      }else{
        reset();
        window.removeEventListener('scroll',scroll);
        window.removeEventListener('resize',schedule);
        document.removeEventListener('visibilitychange',schedule);
      }
    }
    function watch(host){
      if(!enabled||!host||hosts.has(host))return;
      hosts.add(host);sizes.observe(host);
      if(document.body)sizes.observe(document.body);
      schedule();
    }
    return {sync,reset,watch,report:()=>enabled?'Исправлено сдвигов ленты — '+adjustments+'.':'Стабилизация прокрутки выключена.'};
  }

  // Only release already loaded, ordinary large images of previously visited
  // posts. Never replace the image element, player, srcset or lazy loader.
  function pictures(){
    const selector='.story__content-inner .story-block_type_image img';
    const rows=new Map(),sleeping=new Map();
    let enabled=false;
    const camera=new IntersectionObserver(entries=>{
      for(const {target:el,isIntersecting,boundingClientRect:r} of entries){
        const row=rows.get(el);
        if(!row)continue;
        if(isIntersecting){
          restore(el);row.seen=true;
        }else if(row.seen&&r.height&&r.bottom<0&&!el.contains(document.activeElement)&&
          !document.documentElement.matches('[data-pc-gallery-open],[data-pc-reader-open]')){
          row.seen=false;
          park(el);
        }
      }
    },{rootMargin:'2400px 0px'});
    function park(el){
      if(sleeping.has(el))return;
      const list=[];
      for(const img of el.querySelectorAll(selector)){
        if(!img.complete||img.naturalWidth*img.naturalHeight<250000||
          !img.hasAttribute('src')||img.hasAttribute('srcset')||img.currentSrc!==img.src||
          img.closest('picture,video,form,button,[contenteditable=true],.comment,[data-pc-ui]'))continue;
        const url=new URL(img.src);
        if(url.protocol!=='https:'||!/(^|\.)pikabu\.ru$/i.test(url.hostname))continue;
        const {width,height}=img.getBoundingClientRect();
        if(width<100||height<100)continue;
        list.push({img,src:img.getAttribute('src'),width,height});
      }
      // Group dimensions before any layout-changing writes.
      for(const {img,width,height} of list){
        img.style.setProperty('--pc-image-w',width+'px');
        img.style.setProperty('--pc-image-h',height+'px');
        img.setAttribute('data-pc-parked','');
        img.removeAttribute('src');
      }
      if(list.length)sleeping.set(el,list);
    }
    function restore(el){
      const list=sleeping.get(el);
      if(!list)return;
      sleeping.delete(el);
      for(const {img,src} of list){
        if(img.hasAttribute('data-pc-parked')&&!img.hasAttribute('src')&&!img.hasAttribute('srcset'))
          img.setAttribute('src',src);
        img.removeAttribute('data-pc-parked');
        img.style.removeProperty('--pc-image-w');
        img.style.removeProperty('--pc-image-h');
      }
    }
    function forget(el){
      if(!rows.delete(el))return;
      camera.unobserve(el);restore(el);
    }
    function track(el,e){
      if(!enabled)return;
      if(!e.post||e.hidden||e.mode==='collapse'){forget(el);return}
      const row=rows.get(el);
      if(row&&row.key===e.key)return;
      if(row)forget(el);
      if(el.querySelector(selector)){
        rows.set(el,{key:e.key,seen:false});camera.observe(el);
      }
    }
    function reset(){
      camera.disconnect();
      for(const el of sleeping.keys())restore(el);
      rows.clear();
    }
    function sync(active){
      if(active===enabled)return;
      enabled=active;if(!enabled)reset();
    }
    return {sync,reset,track,forget,report:()=>enabled?'Постов с выгруженными изображениями — '+sleeping.size+'.':'Выгрузка изображений выключена.'};
  }

  // Remember only the specific exceptions the reader made before opening
  // a post. A new matching rule invalidates the old exception. No raw phrases,
  // author names, titles or text from posts enter this tab's session storage.
  function reopened(records,getSettings){
    const key='PikaClean.opened.v4';
    const enabled=()=>getSettings().enabled&&getSettings().returnPosition;
    let route=location.pathname;
    const waiting=new Map(),expanded=new Set();
    let expiry=0;
    function signature(e){
      let n=0;
      for(const char of [e.action,...e.keys].join('\0'))n=(Math.imul(n,31)+char.codePointAt(0))|0;
      return n;
    }
    function clear(){
      waiting.clear();expanded.clear();clearTimeout(expiry);
      try{sessionStorage.removeItem(key)}catch{}
    }
    function save(ev){
      if(!enabled()||ev.button!==0||ev.ctrlKey||ev.shiftKey||ev.metaKey)return;
      const a=ev.target.closest?.('a[href]');
      if(!a||a.target==='_blank'||!a.closest(PC.cardSelector)||!/^\/story\//.test(PC.localPath(a))||!PC.isFeedPage())return;
      clear();
      const values=[],compact=[];
      for(const [el,e] of records){
        if(e.post&&el.dataset.pcShort==='open'&&PC.validStoryId(e.storyId)&&compact.length<100)compact.push(e.storyId);
        if(e.post&&e.revealed&&e.keys.length&&PC.validStoryId(e.storyId))values.push([e.storyId,signature(e)]);
        if(values.length===100)break;
      }
      if(values.length||compact.length)try{sessionStorage.setItem(key,JSON.stringify({route:location.pathname,values,compact}))}catch{}
    }
    function load(){
      if(!enabled()||/^\/story\//.test(location.pathname))return;
      waiting.clear();
      try{
        const data=JSON.parse(sessionStorage.getItem(key));
        if(data?.route!==location.pathname||!Array.isArray(data.values))return;
        expanded.clear();
        if(Array.isArray(data.compact))for(const id of data.compact.slice(0,100))if(PC.validStoryId(id))expanded.add(id);
        for(const v of data.values.slice(0,100)){
          if(Array.isArray(v)&&PC.validStoryId(v[0])&&Number.isSafeInteger(v[1]))waiting.set(v[0],v[1]);
        }
        sessionStorage.removeItem(key);
        clearTimeout(expiry);expiry=setTimeout(()=>{waiting.clear();expanded.clear()},7000);
      }catch{}
    }
    function change(){
      const prev=route;route=location.pathname;
      waiting.clear();expanded.clear();
      if(/^\/story\//.test(prev))load();
    }
    function reopen(e){
      if(!waiting.has(e.storyId)||!enabled()||waiting.get(e.storyId)!==signature(e))return false;
      waiting.delete(e.storyId);return true;
    }
    document.addEventListener('click',save,true);
    if(performance.getEntriesByType('navigation')[0]?.type==='back_forward')load();
    window.addEventListener('pageshow',ev=>{if(ev.persisted)load()});
    return {change,reopen,restoreCompact:id=>expanded.delete(id),sync(){if(!enabled())clear()}};
  }

  PC.createFlow=(records,getSettings)=>{
    const anchor=stabilizer(records),media=pictures(),opening=reopened(records,getSettings);
    return {
      sync(s){
        anchor.sync(!!(s.enabled&&s.stableScroll));
        media.sync(!!(s.enabled&&s.unloadMedia));
        opening.sync();
      },
      track(el,e){anchor.watch(el.parentElement);media.track(el,e)},
      forget:media.forget,
      route(){anchor.reset();media.reset();opening.change()},
      reopen:opening.reopen,restoreCompact:opening.restoreCompact,
      report:()=>anchor.report()+'\n'+media.report()
    };
  };
})();
