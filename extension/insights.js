// Explanations use the current card and the same evaluator as the feed.
// Diagnostic text excludes names, URLs, post text and custom filters.
(() => {
  'use strict';
  function localCounters(){
    let enabled=false,queue=[],timer=0,dayEnds=0;
    const visited=new Set(),filtered=new Set();
    function send(op,rows){
      if(!chrome.runtime.sendMessage)return Promise.resolve(null);
      try{return chrome.runtime.sendMessage({type:'pc-daily',op,rows}).catch(()=>null)}
      catch{return Promise.resolve(null)}
    }
    function flush(){
      clearTimeout(timer);timer=0;
      const requests=[];
      if(enabled)while(queue.length)requests.push(send('batch',queue.splice(0,200)));
      return Promise.all(requests);
    }
    function sync(s){
      enabled=s.enabled&&s.localStats;
      if(!enabled){
        queue=[];clearTimeout(timer);timer=0;
        if(!s.localStats){visited.clear();filtered.clear()}
      }
    }
    function record(e){
      if(!enabled||!e.post)return;
      if(Date.now()>=dayEnds){
        visited.clear();filtered.clear();
        dayEnds=new Date().setHours(24,0,0,0);
      }
      const id=e.storyId||e.key,seen=!visited.has(id);
      const first=(e.hidden||e.mode==='collapse')&&!filtered.has(id);
      if(!seen&&!first)return;
      visited.add(id);if(first)filtered.add(id);
      if(visited.size>10000){
        const oldest=visited.values().next().value;
        visited.delete(oldest);filtered.delete(oldest);
      }
      queue.push({seen,name:seen?e.authorInfo?.name:undefined,filtered:first,rules:first?e.keys.map(k=>k.split(':')[0]):[]});
      if(!timer)timer=setTimeout(flush,450);
    }
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&queue.length)flush()});
    window.addEventListener('pagehide',flush);
    return {sync,record,async daily(op){
      if(op==='clear'){queue=[];clearTimeout(timer);timer=0}
      else await flush();
      return send(op);
    }};
  }
  function explain(el,e,s,rating,status,paused){
    if(!el?.isConnected||!e?.post)return null;
    const c=e.snapshot||PC.readCard(el);
    const counts=c.reactions||PC.readReactions(el),r=PC.reactionInfo(counts);
    const sections=[];
    const row=(head,lines)=>{if(lines.filter(Boolean).length)sections.push([head,lines.filter(Boolean)])};
    const live=PC.compile(s).evaluate({...c,reactions:counts},rating);
    const exceptions=c.tags.filter(t=>PC.exceptTag(s,c,t));
    const action=e.revealed?'Вы открыли этот пост вручную.':
      e.mode==='later'?'Пост останется, пока вы его читаете.':
      e.mode==='mark'?'Правило оставляет метку, текст доступен.':
      e.mode==='collapse'?'Правило свернуло текст до заголовка.':
      e.hidden?'Пост скрыт.':'Сейчас нет совпадений, которые скрывают этот пост.';
    const vote=el.querySelector('.story__left .story__rating-count');
    const blind=s.blindVote&&vote&&getComputedStyle(vote).visibility==='hidden';
    const info=[action];
    if(PC.matchesAuthor(s.allowedAuthors,c.author))info.push('Автор в разрешённых. Личные фильтры контента и рейтинга для него пропускаются.');
    for(const t of exceptions)info.push('Автору разрешён тег «'+t+'».');
    for(let i=0;i<live.keys.length;i++){
      const k=live.keys[i],base=k.split(':')[0];
      if(paused.has(k)||paused.has(base))info.push('На паузе · '+(blind?PC.ruleNames[base]:live.reasons[i]));
    }
    for(let i=0;i<e.keys.length;i++){
      const k=e.keys[i],base=k.split(':')[0];
      info.push((s.trials[k]||s.trials[base]?'Проба · ':'')+(blind?PC.ruleNames[base]:e.reasons[i]));
    }
    row('Результат',info);
    const range=(key,title,n)=>title+' · '+(n??'нет точного числа')+(PC.activeRange(s,key)?
      ' · допускается '+(s[key+'Min']??'−∞')+' … '+(s[key+'Max']??'∞'):' · без границ');
    row('Автор и пост',[
      c.author?.name||'Автор не распознан',rating?.value!=null?range('author','Рейтинг автора',rating.value):status,
      rating?.accountDays!=null?'Возраст аккаунта · '+rating.accountDays+' дн.':s.authorDays?'Дата регистрации неизвестна. Возраст не проверялся.':'',
      blind?'Рейтинг поста скрыт до голосования.':range('post','Рейтинг поста',c.score),'Комментариев · '+(c.comments??'число не видно'),
      'Текст · '+[...c.body].length+' зн.'+(c.truncated?' · показан отрывок, концовка не проверялась':''),
      c.tags.length?'Теги · '+c.tags.join(', '):'Теги отсутствуют',
      c.hosts?.length?'Внешние ссылки · '+[...new Set(c.hosts)].join(', '):'',
      [c.ad&&'Реклама',c.partner&&'Партнёрский пост',c.blog&&'Блог компании',c.plus&&'Пикабу+',c.lowRating&&'Плашка низкого рейтинга',
       c.disclosure&&'Упоминание генерации',...Object.keys(c.formats||{}).map(k=>PC.ruleNames[k])].filter(Boolean).join(' · ')
    ]);
    const score=Object.entries(counts).map(([k,n])=>PC.reactionIcon(k)+' '+n);
    const reactions=[score.join('   ')||'Точных счётчиков не видно.'];
    if(r)reactions.push('Распознано кнопок · '+r.buttons+'. В том числе под «Ещё» · '+r.collapsed+'.');
    if(r?.missing)reactions.push('Без точного числа · '+r.missing+'. Проценты не применяются.');
    for(const [k,n] of Object.entries(s.reactionLimits)){
      reactions.push(PC.reactionIcon(k)+' · '+(counts[k]==null?'нет числа':counts[k]+' '+(counts[k]>n?'>':'≤')+' '+n));
    }
    for(const g of s.reactionGroups){
      const res=PC.groupResult(g,counts);
      reactions.push(PC.groupLabel(g)+' · '+res.detail+(res.met?' · порог превышен':' · порог не сработал'));
    }
    if(!s.reactionGroups.length&&!Object.keys(s.reactionLimits).length)reactions.push('Пороги реакций не заданы.');
    row('Реакции',blind?['Скрыты до голосования.']:reactions);
    const test=PC.compile({...s,enabled:true,allowedAuthors:[],tagExceptions:[],blockedAuthors:[]}).evaluate({...c,reactions:counts},rating);
    const bypass=test.reasons.filter(t=>!live.reasons.includes(t));
    if(bypass.length&&!blind)row('Пропущено по исключению',bypass);
    const inactive=[];
    for(const [key,flag] of [['plus',c.plus],['blogs',c.blog],['partners',c.partner],['hideLowRating',c.lowRating],
      ['ai',c.tags.some(t=>PC.fold(t)==='контент нейросетей')],['assist',c.tags.some(t=>PC.fold(t)==='при участии ии')],
      ['illustrations',c.disclosure],['doubleQuestions',!c.truncated&&PC.questionEnding(c.body||c.title)],
      ...Object.entries(c.formats||{})])if(flag&&!s[key])inactive.push(PC.ruleNames[key]);
    if(inactive.length)row('Признаки с выключенным фильтром',inactive);
    return {title:e.title,sections};
  }
  function mountInsights({views,node,button,section,shadow,toggle,sync,change,report,explainCard,daily,getSettings}){
    const sheet=new CSSStyleSheet();
    sheet.replaceSync([
      '.insight {margin:12px 0;padding:14px 16px;border:1px solid var(--border);border-radius:12px;background:var(--raised);font-size:.92em}',
      '.insight:first-of-type{background:var(--tint)}',
      '.insight p {margin-top:7px;line-height:1.45;color:#d4dce1;overflow-wrap:anywhere}',
      '.insight h3 {color:var(--accent);font-size:.96em}',
      '.pc-report {white-space:pre-line;line-height:1.65;font-variant-numeric:tabular-nums;user-select:text}',
      '.pc-statline {display:flex;justify-content:space-between;font-size:.95em;gap:12px;margin:6px 0}',
      '.pc-statline b{color:var(--accent)}',
      '.pc-diagnostic-actions{flex-wrap:wrap;justify-content:space-between}',
      '.pc-find-pref {margin-bottom:14px}',
      '.pc-find-pref input {flex:1;min-width:0;width:100%;padding:4px 0}'
    ].join('\n'));
    shadow.adoptedStyleSheets=[...shadow.adoptedStyleSheets,sheet];
    const hint=t=>node('p','hint',t);
    const health=section('Скорость и диагностика','settings');
    const before=views.settings.querySelector('details');
    before.before(health.details);
    const text=node('p','status pc-report');
    const actions=node('div','row pc-diagnostic-actions'),confirmation=hint('');
    const refresh=()=>{if(health.details.open){text.textContent=report();confirmation.textContent=''}};
    actions.append(button('link','Проверить страницу',refresh),button('link','Скопировать отчёт',async()=>{
      refresh();
      try{
        await navigator.clipboard.writeText(text.textContent);
        confirmation.textContent='Отчёт скопирован без имён, текста постов и адресов.';
      }catch{confirmation.textContent='Выделите текст отчёта и нажмите Ctrl+C.'}
    }));
    health.body.append(toggle('fastFeed','Ускорить длинную ленту'),
      hint('Экспериментально. Для далёких частей уже просмотренных постов Chrome может отложить отрисовку, сохранив их высоту.'),
      actions,text,confirmation,hint('Время учитывает работу фильтров в этой вкладке. Отрисовка сайта и ожидание сети сюда не входят.'));
    PC.speedControls?.({node,toggle,sync,change,getSettings},health.body);
    health.details.ontoggle=refresh;
    const stats=section('Статистика за сегодня','ratings');
    health.details.after(stats.details);
    const area=node('div'),refreshStats=button('link','Обновить',()=>load());
    const clear=button('link','Очистить',async()=>{
      if(clear.textContent==='Очистить'){clear.textContent='Подтвердить очистку';return}
      clear.textContent='Очистить';await daily('clear');load();
    });
    let generation=0;
    async function load(){
      const seq=++generation;
      const active=getSettings().localStats&&getSettings().enabled;
      area.hidden=clear.hidden=refreshStats.hidden=!active;
      if(!active||!stats.details.open){area.replaceChildren();return}
      const data=await daily('get');
      if(seq!==generation)return;
      area.replaceChildren();
      if(!data){area.append(hint('Статистика доступна в обычном окне Chrome с установленным расширением.'));return}
      area.append(node('p','status','Постов — '+data.seen+' · скрыто или свёрнуто — '+data.filtered));
      for(const [what,title] of [['rules','Частые причины'],['authors','Частые авторы']]){
        const rows=Object.entries(data[what]).sort((a,b)=>b[1]-a[1]).slice(0,6);
        if(!rows.length)continue;
        area.append(node('h3','pc-sub',title));
        for(const [key,n] of rows){
          const li=node('div','pc-statline');
          li.append(node('span','',what==='rules'?PC.ruleNames[key]||key:key),node('b','',String(n)));area.append(li);
        }
      }
    }
    const row=node('div','row pc-diagnostic-actions');row.append(refreshStats,clear);
    stats.body.append(toggle('localStats','Вести статистику локально'),
      toggle('auditHistory','Проверять правила за 30 дней'),
      hint('Считаем загруженные посты и первые скрытия по вкладкам. Повторный визит учитывается заново. Храним числа по правилам и никам за день. Выключение удаляет статистику.'),area,row);
    stats.details.ontoggle=()=>{clear.textContent='Очистить';load()};
    sync.push(()=>{refresh();load()});
    const find=node('div','finder row pc-find-pref'),input=node('input'),empty=hint('Таких настроек нет.');
    input.placeholder='Найти настройку';input.setAttribute('aria-label','Найти настройку');input.autocomplete='off';
    empty.hidden=true;
    const reset=button('link','Сбросить',()=>{input.value='';filter();input.focus()});
    reset.hidden=true;
    find.append(PC.uiIcon('search'),input,reset);
    health.details.before(find,empty);
    function filter(){
      const term=PC.fold(input.value);let matches=0;
      for(const d of views.settings.querySelectorAll(':scope > details')){
        const titles=Array.from(d.querySelectorAll('summary,.switch,h3,.hint,label'),n=>n.textContent).join(' ');
        d.hidden=!!term&&!PC.fold(titles).includes(term);if(!d.hidden)matches++;
      }
      reset.hidden=!term;empty.hidden=!!matches;
    }
    input.oninput=filter;
    function clearFilter(){if(input.value){input.value='';filter()}}
    function inspect(el){
      const data=explainCard(el),view=views.inspect;
      view.replaceChildren();
      if(!data){view.append(hint('Пост больше не загружен.'));return}
      view.append(node('h3','pc-sub',data.title));
      for(const [heading,lines] of data.sections){
        const box=node('section','insight');
        box.append(node('h3','',heading),...lines.map(t=>node('p','',t)));
        view.append(box);
      }
      view.append(button('link','Проверить снова',()=>inspect(el)));
    }
    return {inspect,clearFilter};
  }
  Object.assign(PC,{localCounters,explain,mountInsights});
})();
