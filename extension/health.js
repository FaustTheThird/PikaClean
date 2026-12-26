// Track only card sizes and short timing samples. Never serialize page data.
(() => {
  'use strict';
  function createHealth(records){
    let active=false,reads=0,updates=0,slow=0,worst=0,skipped=0;
    const bodies=new Map(),sample=[];
    const near=new IntersectionObserver(entries=>{
      for(const {target, isIntersecting} of entries){
        const info=bodies.get(target);
        if(!info)continue;
        if(isIntersecting){
          show(target,info);measure.observe(target);info.near=true;
        }else{
          measure.unobserve(target);info.near=false;
          if(!info.height||target.contains(document.activeElement)||target.querySelector('video,iframe,form,[contenteditable=true]'))continue;
          if(!info.auto){
            info.auto=true;skipped++;
            target.style.setProperty('--pc-block-size',info.height+'px');
            target.setAttribute('data-pc-distant','');
          }
        }
      }
    },{rootMargin:'1200px 0px'});
    const measure=new ResizeObserver(entries=>{
      for(const entry of entries){
        const info=bodies.get(entry.target);
        if(info?.near&&entry.contentRect.height>0)info.height=entry.contentRect.height;
      }
    });
    function show(target,info){
      if(!info.auto)return;
      info.auto=false;skipped--;
      target.removeAttribute('data-pc-distant');
      target.style.removeProperty('--pc-block-size');
    }
    const byStory=new Map();
    function forget(el){
      const body=byStory.get(el);
      if(!body)return;
      show(body,bodies.get(body));
      measure.unobserve(body);near.unobserve(body);
      bodies.delete(body);byStory.delete(el);
    }
    function track(el,e,changed){
      if(!active)return;
      if(!e.post||e.hidden||e.mode==='collapse'){forget(el);return}
      const old=byStory.get(el);
      if(old&&!changed&&old.isConnected)return;
      const body=el.querySelector(':scope > .story__main > .story__content-wrapper > .story__content');
      if(old&&old===body){
        const info=bodies.get(old);
        if(changed&&!info.near){show(old,info);info.height=0}
        return;
      }
      if(old)forget(el);
      if(!body)return;
      byStory.set(el,body);bodies.set(body,{height:0,near:false,auto:false});near.observe(body);
    }
    function resetSizes(){
      if(!active)return;
      for(const [target,info] of bodies){
        show(target,info);info.height=0;
        if(info.near){measure.unobserve(target);measure.observe(target)}
      }
    }
    function sync(s){
      const enabled=s.enabled&&s.fastFeed&&CSS.supports('content-visibility','auto');
      if(enabled===active)return;
      active=enabled;
      document.documentElement.toggleAttribute('data-pc-fast',active);
      if(active)window.addEventListener('resize',resetSizes,{passive:true});
      else{
        window.removeEventListener('resize',resetSizes);
        for(const el of byStory.keys())forget(el);
        near.disconnect();measure.disconnect();
      }
    }
    function batch(ms,n,read){
      if(!n)return;
      reads+=read;updates+=n;worst=Math.max(worst,ms);
      if(ms>16.7)slow++;
      if(sample.length===80)sample.shift();
      sample.push(ms);
    }
    function report(s,status){
      // These DOM checks only run after an explicit diagnostic request.
      const all=document.querySelectorAll('.stories-feed__container > article, .page-story__story > article');
      let cards=0,names=0,rated=0,bars=0,native=0,known=0,unknown=0,missing=0,painted=0,eligible=0;
      for(const [el,e] of records)if(e.post||e.direct){
        cards++;if(e.author)names++;
        if(el.querySelector('[data-pc-ui="rating"]'))rated++;
        if(!el.querySelector('.story__emotions,.story__reactions,.story-reactions,[data-role="reactions"],[class*="reactions-widget"]'))continue;
        bars++;
        const counts=PC.readReactions(el),r=PC.reactionInfo(counts);
        if(r){native++;unknown+=r.unknown;missing+=r.missing;eligible+=r.substitutions}
        if(Object.keys(counts).length)known++;
        painted+=el.querySelectorAll('[data-pc-reaction-native]').length;
      }
      const warnings=[];
      if(!s.enabled)warnings.push('Фильтры выключены.');
      else{
        if(all.length&&!cards)warnings.push('Статьи найдены, но разметка карточек не распознана.');
        if(cards>2&&!names)warnings.push('Не удалось найти ни одного автора.');
        if(bars>known)warnings.push('Есть полоски без распознанных чисел. Возможно, на них ещё нет голосов.');
        if(unknown)warnings.push('Неизвестных значков — '+unknown+'. Их голоса учтены в общей сумме.');
        if(missing)warnings.push('Кнопок без точного числа — '+missing+'. Проценты по этим постам пропускаются.');
        if(s.alternateEmoji&&eligible!==painted)warnings.push('Число подмен не совпадает с числом подходящих SVG.');
        if(sample.length>=5&&sample.filter(t=>t>16.7).length>sample.length/4)warnings.push('Частые долгие пересчёты. Сравните с отключённым поиском похожих текстов.');
      }
      const average=sample.reduce((a,b)=>a+b,0)/Math.max(1,sample.length);
      return [
        'PikaClean '+(chrome.runtime.getManifest?.().version||'демо')+' · '+(PC.sections[PC.sectionKey()]||'другая страница'),
        'Статьи в разметке — '+all.length+'. Распознано — '+cards+'.',
        'Авторы — '+names+'. Рейтинги рядом с ником — '+rated+'.',
        'Полоски реакций — '+bars+'. С числами — '+known+'. Из них в формате Пикабу — '+native+'.',
        s.alternateEmoji?'Замены на кнопках Пикабу — '+painted+' из '+eligible+'.':'Замена эмодзи выключена.',
        'Обработано карточек с повторами — '+updates+'. Чтений текста — '+reads+'.',
        'Пересчёт · среднее за '+sample.length+' порций — '+average.toFixed(1)+' мс. Максимум — '+worst.toFixed(1)+' мс. Дольше 16,7 мс — '+slow+'.',
        active?'Оптимизировано дальних блоков — '+skipped+'.':'Оптимизация дальних блоков выключена.',
        status,...warnings
      ].filter(Boolean).join('\n');
    }
    return {sync,track,batch,report,forget};
  }
  PC.createHealth=createHealth;
})();
