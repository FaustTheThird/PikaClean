// Editors are mounted in the panel's private tree. Preview never saves a rule.
(() => {
  'use strict';
  function iconName(key){
    const type=PC.reactionTypes.find(t=>t.key===key);
    return type?type.emoji+' '+type.label:key;
  }
  function label(key){
    const [group,...rest]=key.split(':');
    const spec=rest.join(':');
    if(group==='reactionGroups'&&spec){
      const [kind,items,n,min]=spec.split('/');
      return PC.groupLabel({kind,keys:items.split(','),n,min:Number(min)});
    }
    return (PC.ruleNames[group]||group)+(spec?' · '+(group==='reactionLimits'?iconName(spec):spec):'');
  }
  const styles='\
    .pc-wide {display:block;width:100%;max-width:100%;margin-block:6px 10px}\
    .pc-form .row {gap:8px;flex-wrap:wrap;margin-block:7px}\
    .pc-form label {display:block;font-weight:550;margin-top:8px}\
    .pc-form .status,.pc-sample {white-space:pre-line}\
    .pc-form .entry {min-width:85px}\
    .pc-form .mini-key {font-size:1.2em;line-height:1.4;letter-spacing:1px}\
    .pc-choice {display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 16px}\
    .pc-choice button {flex:1;justify-content:center;padding:5px 8px;background:var(--raised);font-size:.92em}\
    .pc-choice button[aria-pressed=true] {background:var(--tint);box-shadow:inset 0 0 0 1px #90d47777;color:var(--accent)}\
    .pc-select {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin:10px 0 15px}\
    .pc-select button {font:inherit;gap:6px;background:var(--raised);padding:8px;border:1px solid transparent}\
    .pc-select button[aria-pressed=true] {background:var(--tint);border-color:#90d47777}\
    .pc-select small {margin-left:auto;color:var(--accent);font-weight:600}\
    .pc-select .pc-icon {font-size:1.15em}\
    .pc-flags {display:flex;gap:6px;flex-wrap:wrap;margin-block:6px}\
    .pc-flags select {max-width:100%;flex:auto;font-size:.92em}\
    .pc-info {background:var(--raised);padding:8px 12px;border-radius:10px;margin-bottom:12px}\
    .pc-info > button {width:100%;justify-content:space-between}\
    .pc-info .item {font-size:.91em}\
    .pc-caption {color:var(--accent);font-weight:600;font-size:.95em}\
    .pc-sub {border-top:1px solid var(--line);margin-top:10px;padding-top:10px}';
  function select(node,name,entries,cls='pc-wide'){
    const el=node('select',cls);el.setAttribute('aria-label',name);
    for(const [k,v] of entries){const opt=node('option','',v);opt.value=k;el.append(opt)}
    return el;
  }
  PC.phraseEditor=({node,key,form,field,getSettings,preview})=>{
    const options=node('div','pc-flags'),note=node('p','hint pc-sample');
    let where,mode;
    if(key==='fragments'){
      where=select(node,'Где искать',[['both','Везде'],['title','Заголовок'],['body','Текст']],'');
      mode=select(node,'Как искать',[['part','Фрагмент'],['whole','Слово целиком']],'');
      options.append(where,mode);
    }else if(key==='endings'){
      mode=select(node,'Как сверять концовку',[['strict','Точная концовка'],['loose','Без смайлов и лишних знаков']],'');
      options.append(mode);
    }
    const patch=value=>{
      const s=getSettings(),k=key+':'+PC.fold(value);
      const next={[key]:[...s[key],value]};
      if(mode)next.phraseOptions={...s.phraseOptions,[k]:{scope:where?.value,whole:mode.value==='whole',loose:mode.value==='loose'}};
      return next;
    };
    let timer;
    function refresh(){
      clearTimeout(timer);
      note.hidden=true;
      const v=PC.clean(field.value);
      if(v&&v.length<=140)timer=setTimeout(()=>{
        note.textContent=preview(patch(v),key+':'+PC.fold(v));note.hidden=false;
      },170);
    }
    field.addEventListener('input',refresh);
    options.addEventListener('change',refresh);
    note.hidden=true;
    form.append(options,note);
    return {patch,refresh};
  };
  PC.mountFeatures=function({node,button,section,change,getSettings:current,views,shadow,show,toggle,sync,preview,diagnostics,pause,notify}){
    const sheet=new CSSStyleSheet();sheet.replaceSync(styles);shadow.adoptedStyleSheets=[...shadow.adoptedStyleSheets,sheet];
    const hint=text=>node('p','hint',text);
    function row(name,title,fn){
      const li=node('li','row item');
      li.append(node('span','',name),button('link',title,fn));return li;
    }
    const first=views.settings.querySelector('details');
    const reactions=section('Реакции на пост','ai');
    first.before(reactions.details);
    const pane=node('div','pc-form');
    const grid=node('div','pc-select'),sample=node('p','status'),input=node('input','entry');
    const editor=node('form','composer'),line=node('div','row'),add=node('button','link','Сохранить');
    const custom=node('input','entry'),subtitle=node('label'),remove=button('link','Снять порог',()=>commit(true));
    const extra=node('ul'),keys=new Map();
    input.inputMode='numeric';input.name='reactionLimit';input.setAttribute('aria-label','Больше скольких реакций');
    input.placeholder='Число от 0';input.id='reactionLimit';input.autocomplete='off';subtitle.htmlFor=input.id;
    custom.placeholder='Другой эмодзи';custom.setAttribute('aria-label','Другой эмодзи');custom.maxLength=64;
    let active='skull',timer=0,last;
    function choose(key){
      active=key;custom.value=keys.has(key)?'':key;last=null;
      refresh();input.focus({preventScroll:true});
    }
    for(const t of PC.reactionTypes.slice(0,6)){
      const b=button('','',()=>choose(t.key));
      b.setAttribute('aria-label',t.label);
      const original=node('span','pc-icon',t.emoji),alt=node('span','pc-icon',t.alt?'→ '+t.alt:t.label);
      const value=node('small');
      b.append(original,alt,value);keys.set(t.key,{b,value});grid.append(b);
    }
    function refresh(){
      const s=current(),limits=s.reactionLimits;
      const n=Object.keys(limits).length;
      reactions.total.hidden=!n;reactions.total.textContent=String(n);
      for(const [k,{b,value}] of keys){
        b.setAttribute('aria-pressed',String(k===active));value.textContent=limits[k]!=null?'> '+limits[k]:'';
      }
      const signature=JSON.stringify([active,limits,PC.sectionKey()]);
      if(last===signature)return;
      last=signature;clearTimeout(timer);sample.hidden=true;
      input.value=limits[active]??'';
      subtitle.textContent=(active?iconName(active):'Реакция')+' · скрывать, если больше';
      remove.hidden=limits[active]==null;
      extra.replaceChildren(...Object.keys(limits).filter(k=>!keys.has(k)).map(k=>row(iconName(k)+' > '+limits[k],'Изменить',()=>choose(k))));
    }
    function draft(drop){
      const limits={...current().reactionLimits},n=PC.num(input.value);
      if(!active)return 'Введите один эмодзи.';
      if(drop)delete limits[active];
      else if(n===null||n<0)return 'Нужно целое число от нуля.';
      else if(!(active in limits)&&Object.keys(limits).length>=100)return 'Сохранено уже 100 порогов.';
      else limits[active]=n;
      return {reactionLimits:limits};
    }
    function commit(drop){
      clearTimeout(timer);
      const patch=draft(drop);
      if(typeof patch==='string'){sample.hidden=false;sample.textContent=patch;return}
      change(patch);sample.hidden=false;
      sample.textContent=drop?'Порог снят.':iconName(active)+' > '+patch.reactionLimits[active]+' · сохранено';
    }
    editor.onsubmit=ev=>{ev.preventDefault();commit(false)};
    input.oninput=()=>{
      clearTimeout(timer);sample.hidden=true;
      timer=setTimeout(()=>{
        const patch=draft(false);
        sample.textContent=typeof patch==='string'?patch:preview(patch,'reactionLimits:'+active);
        sample.hidden=false;
      },180);
    };
    custom.oninput=()=>{
      const key=PC.reactionKey(custom.value);
      active=(key&&PC.reactionTypes.find(t=>t.alt===key)?.key)||key;
      refresh();
    };
    line.append(input,add);editor.append(subtitle,line,remove,sample);
    pane.append(hint('Выберите реакцию. Например, порог 3 пропускает три голоса и скрывает пост с четвёртого.'),grid,custom,editor,extra);
    reactions.body.append(toggle('alternateEmoji','Альтернативные эмодзи'),hint('Меняется только вид счётчиков. На Пикабу остаётся исходная реакция.'),pane);
    PC.mountGroups({node,button,section,change,getSettings:current,sync,preview},reactions.details);
    sync.push(refresh);
    const flow=section('Чтение ленты','eye');
    first.before(flow.details);
    const resetRead=button('link','Очистить прочитанное',()=>change({readUntil:{}}));
    const hidden=node('ul'),readNote=hint(''),manual=hint('');
    flow.body.append(toggle('protectReading','Дать дочитать пост под курсором'),toggle('returnPosition','Вернуться к месту чтения'),
      toggle('duplicates','Объединять повторы'),hint('Одинаковый полный текст от 100 символов или одна и та же внешняя ссылка.'),
      toggle('unread','Только непрочитанное'),readNote,resetRead,node('h3','pc-sub','Скрыты вручную'),manual,hidden);
    function flowSync(){
      if(!flow.details.open)return;
      const s=current(),n=Object.keys(s.readUntil).length;
      readNote.textContent='После открытия поста или отметки вручную помним его номер 7 дней. Отмечено — '+n+'.';
      resetRead.hidden=!n;
      manual.textContent=s.hiddenIds.length?'Всего — '+s.hiddenIds.length:'В меню поста выберите «Скрыть только этот пост».';
      hidden.replaceChildren(...s.hiddenIds.slice().reverse().map(id=>row('Пост №'+id,'Вернуть',()=>change({hiddenIds:current().hiddenIds.filter(v=>v!==id)}))));
    }
    sync.push(flowSync);flow.details.ontoggle=flowSync;
    const actions=section('Действия фильтров','filters'),kind=select(node,'Для какого правила',[]);
    const actionsBar=node('div','pc-choice');
    const choices=[];
    for(const [v,title] of [['mark','Пометить'],['collapse','Свернуть'],['hide','Скрыть']]){
      const b=button('',title,()=>{
        const trials={...current().trials};delete trials[kind.value];
        change({ruleActions:{...current().ruleActions,[kind.value]:v},trials});
      });
      choices.push([v,b]);actionsBar.append(b);
    }
    const inherit=button('link','По умолчанию',()=>{
      const next={...current().ruleActions};delete next[kind.value];change({ruleActions:next});
    });
    const trial=button('link','',()=>{
      const trials={...current().trials},k=kind.value;
      if(trials[k])delete trials[k];else trials[k]=Date.now()+PC.day;
      change({trials});
    });
    const trialHint=hint('');
    function updateAction(){
      const s=current();
      for(const [v,b] of choices)b.setAttribute('aria-pressed',String(PC.actionFor(s,kind.value)===v));
      inherit.hidden=!Object.hasOwn(s.ruleActions,kind.value);
      const until=s.trials[kind.value];
      trial.textContent=until?'Завершить пробу':'Проверять сутки';
      trialHint.textContent=until?'До '+new Date(until).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})+' это правило только помечает посты.':'Проба на сутки временно заменяет действие меткой. Остальные правила продолжают работать.';
    }
    const actionSync=()=>{
      if(!actions.details.open)return;
      const at=kind.value,s=current(),keys=Object.keys(PC.ruleNames);
      for(const k of ['fragments','endings','blockedTags'])for(const word of s[k])keys.push(k+':'+PC.fold(word));
      for(const k of Object.keys(s.reactionLimits))keys.push('reactionLimits:'+k);
      const customLabels=new Map(s.reactionGroups.map(g=>['reactionGroups:'+PC.groupId(g),'Группа · '+PC.groupLabel(g)]));
      keys.push(...customLabels.keys());
      for(const {host} of s.domains)keys.push('domains:'+host);
      for(const combo of s.combos)keys.push('combos:'+PC.comboLabel(combo));
      kind.replaceChildren(...keys.map(k=>{const o=node('option','',customLabels.get(k)||label(k));o.value=k;return o}));
      if(keys.includes(at))kind.value=at;
      updateAction();
    };
    kind.onchange=updateAction;sync.push(actionSync);actions.details.ontoggle=actionSync;
    actions.body.append(hint('При нескольких совпадениях скрытие важнее сворачивания, сворачивание важнее метки.'),kind,actionsBar,inherit,trial,trialHint);
    first.before(actions.details);
    const sectionSettings=section('Правила раздела','settings');
    const profileHint=hint('');
    const enable=button('link','',()=>{
      const k=PC.sectionKey(),s=current(),profiles={...s.profiles};
      if(!k)return;
      if(profiles[k])delete profiles[k];else profiles[k]=PC.localFilters(s);
      change({profiles});notify('Правила раздела изменены',()=>change({profiles:s.profiles}));
    });
    const badge=node('p','pc-caption');views.home.append(badge);
    sectionSettings.body.append(profileHint,enable,hint('Отдельно сохраняются границы рейтинга, фильтры ИИ и Пикабу+, реакции, форматы, шаблоны, лимиты и действия. Блокировки авторов, сообществ, тегов и настройки интерфейса общие.'));
    sync.push(()=>{
      const k=PC.sectionKey(),s=current(),title=PC.sections[k];
      const active=!!s.profiles[k];
      badge.hidden=!active;badge.textContent=active?'Свои правила · '+title:'';
      enable.hidden=!k;
      profileHint.textContent=k?'«'+title+'» · '+(active?'свои правила':'общие правила'):'Откройте «Горячее», «Лучшее», «Свежее» или подписки.';
      enable.textContent=active?'Вернуть общие правила':'Настроить отдельно';
    });
    const temporary=section('Временный игнор','userOff'),editorTemp=node('div','pc-form'),list=node('ul');
    const target=select(node,'Кого или что временно скрыть',[]);
    const time=select(node,'Срок игнора',[['tomorrow','До завтра'],['week','На неделю'],['date','До даты…']]);
    const date=node('input','entry pc-wide');date.type='date';date.setAttribute('aria-label','Дата возврата');
    time.onchange=()=>{date.hidden=time.value!=='date'};
    const msg=hint('');let targets=[];
    const submit=button('link','Скрыть на время',()=>{
      const selected=targets[target.selectedIndex];if(!selected)return;
      const tomorrow=new Date();tomorrow.setHours(24,0,0,0);
      const until=time.value==='tomorrow'?+tomorrow:time.value==='week'?Date.now()+7*PC.day:+new Date(date.value+'T00:00:00');
      if(!Number.isFinite(until)||until<=Date.now()){msg.textContent='Выберите будущую дату.';return}
      const {snoozed}=current();
      change({snoozed:[...snoozed,{...selected,until}]});
      notify('Скрыто до '+new Date(until).toLocaleDateString('ru-RU'),()=>change({snoozed}));
      editorTemp.hidden=true;show('home',true);
    });
    editorTemp.hidden=date.hidden=true;
    editorTemp.append(target,time,date,msg,submit);
    temporary.body.append(editorTemp,hint('Добавляйте автора, тег или сообщество из меню поста.'),list);
    const renderTemp=()=>{
      const s=current();
      temporary.total.hidden=!s.snoozed.length;temporary.total.textContent=String(s.snoozed.length);
      if(!temporary.details.open)return;
      list.replaceChildren(...s.snoozed.map((v,i)=>row(v.name+' · до '+new Date(v.until).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'}),
        'Вернуть',()=>change({snoozed:current().snoozed.filter((_,idx)=>idx!==i)}))));
    };
    sync.push(renderTemp);temporary.details.ontoggle=renderTemp;
    function snooze(c){
      targets=[];
      if(c.author){const {name,id,path}=c.author;targets.push({type:'author',name,id,path})}
      if(c.community)targets.push({type:'community',...c.community});
      for(const tag of c.tags)targets.push({type:'tag',id:PC.fold(tag),name:tag});
      target.replaceChildren(...targets.map(t=>node('option','',({author:'Автор',community:'Сообщество',tag:'Тег'})[t.type]+' · '+t.name)));
      msg.textContent='';editorTemp.hidden=false;temporary.details.open=true;
      requestAnimationFrame(()=>{temporary.details.scrollIntoView({block:'nearest',container:'nearest'});target.focus({preventScroll:true})});
    }
    const stats=node('div','pc-info'),result=node('div'),why=button('link','Почему столько скрыто?',()=>{
      result.hidden=!result.hidden;why.setAttribute('aria-expanded',String(!result.hidden));refreshStats();
    });
    why.setAttribute('aria-expanded','false');result.hidden=true;
    stats.append(why,result);views.hidden.prepend(stats);
    let sig='';
    function refreshStats(){
      if(result.hidden||views.hidden.hidden)return;
      const data=diagnostics(),next=JSON.stringify(data);
      if(next===sig)return;sig=next;
      const {total,pass,waiting,list,paused}=data;
      const rows=node('ul');
      for(const [k,n] of list)rows.append(row(label(k)+' · '+n,'Пауза',()=>pause(k)));
      for(const k of paused)rows.append(row(label(k),'Включить',()=>pause(k)));
      result.replaceChildren(hint('Постов в ленте — '+total+'. Прошло фильтры — '+pass+'.'+(waiting?' Ожидают данных — '+waiting+'.':'')),
        hint('Один пост может совпасть с несколькими правилами. Пауза действует в этой вкладке до смены раздела или перезагрузки.'),rows);
    }
    return {snooze,refreshStats};
  };
})();
