// Read the evaluator's snapshot, never the DOM. Only built-in category labels
// can leave this file. Suffixes can contain user phrases, tags and domains.
(() => {
  'use strict';
  const storeKey='pc-audit-history';
  let history={};
  const day=()=>{
    const now=new Date();
    return Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000;
  };
  const names=PC.ruleNames;
  const label=k=>names[k];
  function active(s,paused){
    const checked=[];
    for(const k of Object.keys(names)){
      if(paused?.has(k)||k==='ads'||k==='neuro')continue; // not ordinary posts
      let value=s[k];
      switch(k){
        case 'textLength':value=s.textMin!=null||s.textMax!=null;break;
        case 'authorRange':value=value&&(s.authorMin!=null||s.authorMax!=null);break;
        case 'postRange':value=value&&(s.postMin!=null||s.postMax!=null);break;
        case 'debate':value=s.debateScore!=null&&s.debateComments!=null;break;
        case 'reactionLimits':value=Object.keys(value||{}).length;break;
        case 'reputation':value=value&&s.personalHistory;break;
        case 'unread':value=value&&Object.keys(s.readUntil||{}).length;break;
      }
      if(Array.isArray(value)?value.length:value)checked.push(k);
    }
    return checked;
  }
  function reasons(e,s,matches){
    const blocked=new Set();
    for(const key of e.keys||[]){
      const k=key.split(':',1)[0];
      if(!Object.hasOwn(names,k))continue;
      matches?.add(k);
      if(PC.actionFor(s,key)!=='mark')blocked.add(k);
    }
    return blocked;
  }
  const clipped=keys=>keys.slice(0,5).map(k=>'«'+label(k)+'»').join(', ')+(keys.length>5?' и ещё '+(keys.length-5):'');
  function conflicts(s,notes){
    for(const [k,text] of [['text','Длина текста'],['post','Рейтинг поста'],['author','Рейтинг автора']]){
      if(k!=='text'&&!s[k+'Range'])continue;
      if(s[k+'Min']!=null&&s[k+'Max']!=null&&s[k+'Max']<s[k+'Min'])
        notes.push(text+' — нижняя граница выше верхней. Проверьте числа.');
    }
    if(s.dynamicScore&&s.scoreHour>s.scoreDay)notes.push('Порог за час выше суточного. Фильтр по возрасту поста пропускает публикации.');
    if(s.reputation&&!s.personalHistory)notes.push('Личная оценка автора включена без сбора оценок. Фильтр не действует.');
    if((s.debateScore==null)!==(s.debateComments==null))notes.push('Для правила «Рейтинг и комментарии» нужны оба порога.');
    if(s.weightedReactions&&Object.values(s.reactionWeights||{}).every(w=>w<=0))
      notes.push('Задан только нулевой или отрицательный вес. Порог реакций не может быть превышен.');
    if(s.weightedReactions&&s.weightPerTen&&Math.max(...Object.values(s.reactionWeights||{}))*10<=s.weightLimit&&
      Object.values(s.reactionWeights||{}).some(w=>w>0))notes.push('Порог на десять реакций недостижим даже при максимальном весе каждой реакции.');
    const allowed=new Set((s.allowedAuthors||[]).flatMap(a=>[a.id,a.path]).filter(Boolean));
    const both=(s.blockedAuthors||[]).filter(a=>allowed.has(a.id)||allowed.has(a.path)).length;
    if(both)notes.push('Совпадений в списках разрешённых и заблокированных авторов — '+both+'. Уберите дубли.');
    for(const [i,g] of (s.combos||[]).entries()){
      if(g.except&&g.all.some(t=>t.kind===g.except.kind&&
        (t.kind.endsWith('Below')?t.value<=g.except.value:PC.fold(t.value)===PC.fold(g.except.value)))){
        notes.push('Сочетание №'+(i+1)+' само себя исключает. Сравните условия и исключение.');
        break;
      }
    }
  }
  function reportHistory(s,enabled,notes){
    if(!s.auditHistory)return;
    const totals=new Map(),today=day();
    for(const [d,counts] of Object.entries(history)){
      if(!(+d<=today&&+d>today-30))continue;
      for(const k of enabled){
        const row=counts?.[k];
        if(!Array.isArray(row)||!Number.isSafeInteger(row[0])||!Number.isSafeInteger(row[1]))continue;
        const cell=totals.get(k)||[0,0];cell[0]+=row[0];cell[1]+=row[1];totals.set(k,cell);
      }
    }
    const zero=[...totals].filter(([,v])=>v[0]>=30&&!v[1]).sort((a,b)=>b[1][0]-a[1][0]);
    if(zero.length){
      const samples=zero.slice(0,4).map(([k,v])=>'«'+label(k)+'» ('+v[0]+')');
      notes.push('За последние 30 дней не скрыли ни одного поста самостоятельно — '+samples.join(', ')+'. В скобках число наблюдений при включённом правиле.');
    }else if(![...totals.values()].some(v=>v[0]>=30))
      notes.push('Для сравнения за 30 дней нужно хотя бы 30 наблюдений по одному правилу.');
    else notes.push('За последние 30 дней у каждой проверенной категории с 30 наблюдениями были самостоятельные срабатывания.');
  }
  function auditRules(records,s,paused){
    const ids=new Set(),matches=new Set(),hits=new Map(),singles=new Set(),notes=[];
    let hidden=0,shared=0;
    for(const [el,e] of records){
      const id=e.storyId||el;
      if(!e.post||ids.has(id)||el?.isConnected===false)continue;
      ids.add(id);
      const keys=reasons(e,s,matches);
      if(!e.hidden&&e.mode!=='collapse')continue;
      hidden++;
      if(keys.size>1)shared++;
      for(const k of keys){
        hits.set(k,(hits.get(k)||0)+1);
        if(keys.size===1)singles.add(k);
      }
    }
    const total=ids.size;
    const sorted=[...hits].sort((a,b)=>b[1]-a[1]);
    const counts=sorted.map(([k,n])=>[label(k),n]);
    const checked=active(s,paused);
    if(!s.enabled)notes.push('Фильтры выключены. Включите их для проверки ленты.');
    else if(!total)notes.push('Откройте ленту Пикабу и дождитесь загрузки постов.');
    conflicts(s,notes);
    if(s.enabled&&total){
      const strict=sorted.filter(([,n])=>n*5>4*total);
      if(strict.length){
        for(const [k,n] of strict.slice(0,3))
          notes.push('«'+label(k)+'» — больше 80% ленты ('+n+' из '+total+'). Попробуйте пометку на сутки.');
      }else if(hidden*5>total*4)notes.push('Вместе правила скрыли больше 80% ленты. Проверьте самые частые причины.');
      if(shared)notes.push('Под несколько категорий одновременно попало постов — '+shared+'. Сумма причин может превышать число скрытых.');
      const overlap=sorted.filter(([k])=>!singles.has(k)).map(([k])=>k);
      if(overlap.length)notes.push('На этой странице срабатывали только вместе с другими правилами — '+clipped(overlap)+'.');
      const none=checked.filter(k=>!matches.has(k));
      if(none.length)notes.push('Пока нет совпадений в этой ленте — '+clipped(none)+'.');
      if(!notes.length)notes.push('Противоречий в настройках и полного перекрытия правил не обнаружено.');
    }
    reportHistory(s,checked,notes);
    return {total,hidden,counts,notes};
  }

  // A short batching delay absorbs tags and ratings arriving with the story.
  // Neither IDs nor user-defined keys are sent to the worker or persisted.
  function auditTracker(saved){
    history=saved?.[storeKey]||{};
    const seen=new Set(),pending=new Map();
    let timer=0,enabled=false,s,checked=[];
    function flush(){
      clearTimeout(timer);timer=0;
      if(!enabled||!pending.size)return;
      const solo=new Map(),n=pending.size;
      for(const e of pending.values()){
        if(!e.hidden&&e.mode!=='collapse')continue;
        const keys=reasons(e,s);
        if(keys.size===1){
          const k=keys.values().next().value;
          solo.set(k,(solo.get(k)||0)+1);
        }
      }
      pending.clear();
      if(!checked.length)return;
      const counts=checked.map(k=>[k,n,solo.get(k)||0]);
      try{chrome.runtime.sendMessage({type:'pc-audit-counts',counts}).catch(()=>{})}catch{}
    }
    function sync(next,paused){
      if(next.enabled&&next.auditHistory)flush();
      else{clearTimeout(timer);timer=0;pending.clear();if(!next.auditHistory){history={};seen.clear()}}
      s=next;
      enabled=s.enabled&&s.auditHistory&&!chrome.extension?.inIncognitoContext;
      checked=enabled?active(s,paused).filter(k=>PC.actionFor(s,k)!=='mark'):[];
    }
    function record(e){
      if(!enabled||!e.post||!PC.validStoryId(e.storyId))return;
      const id=e.storyId;
      if(seen.has(id)&&!pending.has(id))return;
      if(!seen.has(id)){
        seen.add(id);
        if(seen.size>10000)seen.delete(seen.values().next().value);
      }
      pending.set(id,e);
      if(!timer)timer=setTimeout(flush,1500);
    }
    chrome.storage.onChanged.addListener((diff,area)=>{
      if(area==='local'&&diff[storeKey])history=diff[storeKey].newValue||{};
    });
    window.addEventListener('pagehide',flush);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
    return {record,sync};
  }
  Object.assign(PC,{auditRules,auditTracker});
})();
