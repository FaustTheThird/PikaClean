// Keep a viewport of readable posts available. Only Pikabu loads more pages.
(() => {
  'use strict';
  const hidden=':is([data-pc-hidden],[data-pc-neuro-ui="feed"])';
  const loader=':scope > .story__main > .story-skeleton';
  const retryDelays=[1700,2200,3200];
  const visible=el=>!!el && el.getBoundingClientRect().height>0 && getComputedStyle(el).visibility==='visible';

  // Walk backwards so a long feed normally needs just a few layout reads.
  // A fixed last-story placeholder may stay in place as posts arrive before it.
  function measure(container,records,goal) {
    let pixels=0, tail=null, post=null, marker=null, filtered=false, pending=false;
    for(let el=container.lastElementChild;el;el=el.previousElementSibling) {
      const entry=records.get(el);
      // Some batches end in a bare loader with no author or header.
      if(!marker && el.matches('article.story.last-story') && (entry?.card||el.querySelector(loader))) marker=el;
      if(!entry?.card) continue;
      const id=entry.storyId || el;
      tail??=id;
      const rejected=el.matches(hidden);
      if(rejected||entry.mode==='collapse') filtered=true;
      if(!entry.post) continue;
      const skeleton=el.querySelector(loader);
      if(skeleton && ((el===marker && rejected) || visible(skeleton))) continue;
      post??=id;
      if(rejected || entry.mode==='collapse' || el.hidden || el.getAttribute('aria-hidden')==='true') continue;
      if(el.hasAttribute('data-pc-pending')) {pending=true;continue}
      const rect=el.getBoundingClientRect();
      if(!rect.width || !rect.height) continue;
      if(rect.bottom<=0) break;
      const style=getComputedStyle(el);
      if(style.visibility!=='visible' || style.opacity==='0') continue;
      // Include whatever remains below the fold. Skip already-read pixels,
      // the site header, gaps, controls, ads and loading placeholders.
      pixels+=rect.bottom-Math.max(0,rect.top);
      if(pixels>=goal) break;
    }
    return {pixels,tail,post,marker,filtered,pending};
  }

  function watch(container,ui,records,getSettings) {
    const shell=container.parentElement.matches('.stories-feed')?container.parentElement:container;
    let tail=null, post=null, attempts=0, next=0, lastWake=0;
    let emptyBatches=0, previousPixels=0, busySince=0;
    let timer=0, due=0, frame=0, rearming=null;
    const notice=ui.feedNotice(()=>{
      attempts=emptyBatches=next=0;
      check();
    });
    const sizes=new ResizeObserver(()=>schedule());
    sizes.observe(container);
    if(shell!==container) sizes.observe(shell);

    function schedule(delay=250) {
      if(document.hidden) return;
      const when=Date.now()+delay;
      if(timer && due<=when) return;
      clearTimeout(timer);
      due=when;
      timer=setTimeout(check,delay);
    }
    function restore() {
      cancelAnimationFrame(frame);
      rearming?.removeAttribute('data-pc-rearm');
      rearming?.style.removeProperty('--pc-marker-shift');
      rearming=null;
    }
    function wake(marker) {
      // The header, ads or gaps can push the hidden loading marker beyond
      // the fold. Move only that invisible marker, never the reader's scroll.
      const rect=marker?.getBoundingClientRect();
      const movable=marker && (marker.matches(hidden) ||
        (rect.top>=innerHeight && visible(marker.querySelector(loader))));
      const offset=movable && (rect.bottom>innerHeight || rect.top<0)
        ? innerHeight-rect.bottom-1 : 0;
      if(movable && (offset || attempts===2)) {
        rearming=marker;
        if(offset) marker.style.setProperty('--pc-marker-shift',offset+'px');
        marker.setAttribute('data-pc-rearm','');
        frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(restore)});
        if(!offset) return; // Re-enter on the next frame for native observers.
      }
      document.dispatchEvent(new Event('scroll',{bubbles:true}));
    }
    function reset() {
      notice.remove();
      tail=post=null;
      attempts=emptyBatches=previousPixels=busySince=0;
    }
    function check() {
      clearTimeout(timer);timer=0;
      if(document.hidden || !container.isConnected || document.readyState==='loading') return;
      const box=container.getBoundingClientRect();
      if(!box.width || box.top>=innerHeight || !PC.isFeedPage()) {reset();return}
      const goal=innerHeight*(1+getSettings().feedReserve);
      const result=measure(container,records,goal);
      const {pixels,marker,filtered}=result;
      if(!result.tail || pixels>=goal) {reset();return}
      // A reserve is optional. Only wake a real native loader and do not
      // display a "retry" banner while there is still a full screen to read.
      const ahead=pixels>=innerHeight;
      if(ahead&&!marker){reset();return}
      // main.js schedules another measurement when a staged card is released.
      if(result.pending) return;
      const spinner=shell.querySelector(':scope > .stories-feed__spinner');
      const finished=visible(shell.querySelector(':scope > .stories-feed__message'));
      const busy=visible(spinner) || shell.ariaBusy==='true' || container.ariaBusy==='true';
      const empty=pixels===0 && filtered;
      if(finished || (!marker && !spinner && (!filtered || shell===container))) {
        reset();
        if(empty) notice.show(shell,'Подходящих постов больше нет.',false);
        return;
      }
      if(busy) {
        busySince ||= Date.now();
        if(ahead)notice.remove();
        else if(Date.now()-busySince>=12000) notice.show(shell,'Пикабу долго не отвечает. Проверьте скрытые посты или обновите страницу.',false);
        else if(empty) notice.show(shell,'Пикабу загружает посты…',false,false,true);
        else notice.remove();
        if(Date.now()-busySince<12000)schedule(12000-(Date.now()-busySince));
        return;
      }
      busySince=0;
      const overMarker=marker?.matches(hidden) &&
        Math.abs(shell.getBoundingClientRect().bottom-marker.getBoundingClientRect().bottom)<2;
      if(tail!==result.tail || post!==result.post) {
        // A fresh batch is progress even when every post was filtered out.
        // Slow down on long dry stretches instead of requiring a click.
        if(attempts) emptyBatches=pixels>previousPixels ? 0 : Math.min(11,emptyBatches+1);
        tail=result.tail;post=result.post;attempts=0;
        const gap=Math.min(30000,800*2**Math.max(0,emptyBatches-5));
        next=Math.max(Date.now()+350,lastWake+gap);
      }
      if(Date.now()>=next) {
        if(ahead&&(attempts>=1||emptyBatches>=4)){
          notice.remove();
          return;
        }
        if(attempts>=retryDelays.length) {
          notice.show(shell,'Пикабу пока не загрузил новые посты.',true,overMarker);
          return;
        }
        lastWake=Date.now();previousPixels=pixels;
        next=lastWake+retryDelays[attempts++];
        wake(marker);
      }
      if(empty) notice.show(shell,'Ищем посты по вашим фильтрам…',false,overMarker,true);
      else notice.remove();
      schedule(Math.max(1,next-Date.now()));
    }
    function scroll(event) {if(event.isTrusted) schedule()}
    function resume() {
      if(document.hidden) restore();
      else schedule();
    }
    window.addEventListener('scroll',scroll,{passive:true});
    window.addEventListener('resize',resume);
    document.addEventListener('visibilitychange',resume);
    return {
      schedule,
      valid:()=>container.isConnected && container.matches('.stories-feed__container') && shell.contains(container),
      stop() {
        clearTimeout(timer);restore();
        sizes.disconnect();notice.remove();
        window.removeEventListener('scroll',scroll);
        window.removeEventListener('resize',resume);
        document.removeEventListener('visibilitychange',resume);
      }
    };
  }
  PC.feedRecovery=(ui,records,getSettings)=>{
    const feeds=new Map();
    return {
      track(container) {
        if(!feeds.has(container)) feeds.set(container,watch(container,ui,records,getSettings));
      },
      sync(enabled,refresh) {
        for(const [container,feed] of feeds) {
          if(!enabled || !feed.valid()) {feed.stop();feeds.delete(container)}
          else if(refresh) feed.schedule();
        }
      }
    };
  };
})();
