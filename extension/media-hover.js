// A single floating control for the entire feed, outside the site's links
// and player controls. Never wrap or reparent a photo, video or player.
(()=>{
  'use strict';
  const PC=globalThis.PC;
  PC.createMediaHover=({host,idOf,download,busy,notify,marks})=>{
    const tracked=new WeakSet();
    let enabled=false,active=null,frame=0;
    const {element,shadow}=host('span','media-item');
    const button=document.createElement('button');
    button.type='button';button.className='download-item';
    button.append(PC.uiIcon('download'));shadow.append(button);
    const resize=new ResizeObserver(schedule);
    function hide(){
      if(!active)return;
      if(frame)cancelAnimationFrame(frame);
      frame=0;active=null;resize.disconnect();element.remove();
    }
    function refresh(reset=false){
      if(!active)return;
      const loading=busy.has(active.id);
      button.disabled=loading;
      button.setAttribute('aria-busy',String(loading));
      marks.paint(button,[active.url],active.label,false,reset);
    }
    function place(){
      frame=0;
      if(!active)return;
      const {card,anchor,id}=active;
      if(!anchor.isConnected||!card.contains(anchor)||idOf(card)!==id||
        card.matches('[data-pc-hidden],[data-pc-mode="collapse"],[data-pc-short="folded"]'))return hide();
      const rect=anchor.getBoundingClientRect();
      const left=Math.max(rect.left,0),right=Math.min(rect.right,innerWidth);
      const top=Math.max(rect.top,0),bottom=Math.min(rect.bottom,innerHeight);
      if(right-left<62||bottom-top<62)return hide();
      // Keep the button on screen for long pictures scrolled past their top.
      const y=Math.min(Math.max(86,top+10),bottom-50);
      element.style.left=Math.round(left+10)+'px';
      element.style.top=Math.round(y)+'px';
      if(!element.isConnected)document.body.append(element);
    }
    function schedule(){
      if(active&&!frame)frame=requestAnimationFrame(place);
    }
    function over(e){
      if(!e.isTrusted||!document.body)return;
      if(e.pointerType==='touch'||e.buttons)return hide();
      const target=e.target;
      if(target===element)return;
      if(!target.closest||target.closest('[data-pc-ui]'))return hide();
      const card=target.closest('article.story');
      if(!tracked.has(card))return hide();
      const id=idOf(card);
      if(!PC.validStoryId(id))return hide();
      const item=PC.mediaItemAt(card,target,e.clientX,e.clientY);
      if(!item)return hide();
      if(active?.anchor===item.anchor&&active.url===item.url&&active.id===id)return;
      active={...item,id,card};
      active.label=item.kind==='video'?'Скачать это видео':/^(?:data:image\/gif;)|\.gif(?:\?|$)/i.test(item.url)?'Скачать GIF':'Скачать это фото';
      refresh(true);
      resize.disconnect();resize.observe(item.anchor);place();
    }
    function ready(e){
      if(e.isTrusted&&!active&&e.target?.localName==='video'&&e.target.matches(':hover'))over(e);
    }
    function out(e){
      if(active&&e.isTrusted&&!e.relatedTarget)hide();
    }
    function escape(e){if(e.key==='Escape')hide()}
    function sync(s){
      const on=s.enabled&&s.mediaHover;
      if(enabled===on)return;
      enabled=on;
      const method=on?'addEventListener':'removeEventListener';
      document[method]('pointerover',over,true);
      document[method]('loadeddata',ready,true);
      document[method]('pointerout',out,true);
      document[method]('pointercancel',hide,true);
      document[method]('keydown',escape,true);
      document[method]('fullscreenchange',hide,true);
      window[method]('blur',hide);
      window[method]('pagehide',hide);
      window[method]('scroll',schedule,true);
      window[method]('resize',schedule);
      if(!on)hide();
    }
    function track(card,show){
      if(show)tracked.add(card);else tracked.delete(card);
      if(active?.card===card){
        if(!show||!card.contains(active.anchor)||idOf(card)!==active.id)hide();
        else schedule();
      }
    }
    button.onclick=e=>{
      e.preventDefault();e.stopPropagation();
      if(!e.isTrusted||!active||!enabled)return;
      const {card,anchor,url,id}=active;
      // The site can recycle a post or replace a lazy player's source.
      if(!tracked.has(card)||!card.isConnected||idOf(card)!==id||
         PC.mediaItemAt(card,anchor)?.url!==url){
        hide();notify('Медиа изменилось. Наведите курсор ещё раз.');return;
      }
      if(button.hasAttribute('data-pc-saved')&&!e.shiftKey){
        notify('Файл уже скачан. Для повторной загрузки нажмите Shift и кликните по галочке.');return;
      }
      download(card,url,e.shiftKey);
    };
    return {track,sync,refresh};
  };
})();
