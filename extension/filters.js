// Optional feed rules. All inputs are plain data, never expressions or CSS.
(() => {
  'use strict';
  const {num,clean,fold}=PC;
  const day=86400000;
  const id=x=>typeof x==='string' && /^[1-9]\d{0,19}$/.test(x);
  const items=x=>Array.isArray(x)?x:[];
  const pairs=x=>x&&typeof x==='object'&&!Array.isArray(x)?Object.entries(x):[];
  const validTime=x=>Number.isSafeInteger(x)&&x>Date.now()&&x<8640000000000000;
  const finiteLimit=x=>num(x)>0&&num(x)<=20?num(x):null;
  const scope=x=>['title','body'].includes(x)?x:'both';
  const actions=['mark','collapse','hide'];
  const sections={hot:'Горячее',best:'Лучшее',new:'Свежее',subs:'Подписки'};
  const sectionKey=()=>{
    const k=location.pathname.split('/')[1];
    if(k===''||k==='hot'||location.protocol==='file:') return 'hot';
    if(['subscriptions','subs','feed'].includes(k)) return 'subs';
    return Object.hasOwn(sections,k)?k:'';
  };
  const names={
    ...PC.criteriaNames,...PC.smartNames,...PC.reputationNames,reactionGroups:'Группы реакций',
    ads:'Реклама',partners:'Партнёрские материалы',neuro:'Промопосты «Нейро»',blockedAuthors:'Авторы',
    blockedCommunities:'Сообщества',blockedTags:'Теги',ai:'Контент нейросетей',assist:'При участии ИИ',
    illustrations:'Указано использование ИИ',hideLowRating:'Плашка «Низкий рейтинг»',plus:'Пикабу+',blogs:'Блоги',
    doubleQuestions:'Два вопроса',postRange:'Рейтинг поста',authorRange:'Рейтинг автора',hideNoAuthor:'Рейтинг скрыт',
    fragments:'Фразы',endings:'Концовки',reactionLimits:'Реакции',domains:'Ссылки',combos:'Сочетания',
    shortVideo:'Короткие видео',verticalVideo:'Вертикальные видео',polls:'Опросы',
    authorLimit:'Лимит автора',communityLimit:'Лимит сообщества',unread:'Прочитанные',
    snoozed:'Временный игнор',hiddenIds:'Отдельные посты',duplicates:'Повторы'
  };
  const standard={
    'Реклама':'ads','Партнёрский материал':'partners','Продвижение «Нейро»':'neuro',
    'Автор в чёрном списке':'blockedAuthors','Заблокированное сообщество':'blockedCommunities',
    'Контент нейросетей':'ai','При участии ИИ':'assist','Указано использование ИИ':'illustrations',
    'Плашка «Низкий рейтинг»':'hideLowRating','Автор с Пикабу+':'plus','Блог компании':'blogs',
    'Два вопроса в конце':'doubleQuestions','Рейтинг автора скрыт':'hideNoAuthor'
  };
  function standardKey(reason){
    return standard[reason] || (reason.startsWith('Тег «')?'blockedTags:'+fold(reason.slice(5,-1)):
      reason.startsWith('Рейтинг поста')?'postRange':'authorRange');
  }
  const actionFor=(s,key)=>{
    const base=key.split(':')[0];
    if((s.trials?.[key]||s.trials?.[base])&&Math.max(s.trials[key]||0,s.trials[base]||0)>Date.now())return 'mark';
    return s.ruleActions[key]||s.ruleActions[base]||(['similar','repeatAuthors','authorLimit','communityLimit','unread'].includes(base)?'collapse':'hide');
  };
  const actionOf=(s,keys)=>{
    let index=-1;
    for(const k of keys) {
      index=Math.max(index,actions.indexOf(actionFor(s,k)));
      if(index===2) break;
    }
    return actions[index]||'';
  };
  const profiles=['ai','assist','illustrations','plus','blogs','hideLowRating','doubleQuestions','authorRange','postRange',
    'authorMin','authorMax','postMin','postMax','hideNoAuthor','fragments','endings','phraseOptions','reactionLimits',
    'domains','combos','ruleActions','shortVideo','verticalVideo','polls','authorLimit','communityLimit','duplicates','unread',
    'authorDays','promoCalls','textMin','textMax','debateScore','debateComments','similar','reactionGroups',
    ...Object.keys(PC.smartDefaults||{}),...(PC.reputationProfileKeys||[])];
  function localFilters(s) {return Object.fromEntries(profiles.map(k=>[k,s[k]]))}
  function effective(base,key=sectionKey()){return base.profiles[key]?{...base,...base.profiles[key]}:base}
  function domain(input){
    const text=clean(input).toLowerCase().replace(/\.$/,'');
    if(!text||text.length>253||/[\s\\/:@?#%*]/.test(text)) return '';
    try{
      const h=new URL('https://'+text).hostname;
      return h.includes('.') && h.split('.').every(t=>/^[a-z0-9][a-z0-9-]{0,62}$/.test(t)&&!t.endsWith('-'))?h:'';
    }catch{return ''}
  }
  const conditions={plus:'Пикабу+',blog:'Пост из блога компании',external:'Внешняя ссылка',questions:'Два вопроса',
    tag:'Тег',text:'Фраза',lowRating:'Низкий рейтинг',shortVideo:'Короткое видео',verticalVideo:'Вертикальное видео',
    polls:'Опрос',scoreBelow:'Рейтинг поста ниже',authorBelow:'Рейтинг автора ниже'};
  function condition(c){
    if(!c||!Object.hasOwn(conditions,c.kind))return null;
    const kind=c.kind;
    if(['tag','text'].includes(kind))return typeof c.value==='string'&&clean(c.value)?{kind,value:clean(c.value).slice(0,140)}:null;
    if(kind.endsWith('Below'))return num(c.value)!==null?{kind,value:num(c.value)}:null;
    return {kind};
  }
  const describe=c=>conditions[c.kind]+(c.value!=null?' '+c.value:'');
  const comboLabel=c=>c.all.map(describe).join(' + ')+(c.except?' кроме «'+describe(c.except)+'»':'');
  function cleanCombo(c){
    if(!Array.isArray(c?.all)||!c.all.length||c.all.length>3)return null;
    const all=c.all.map(condition),except=condition(c.except);
    return all.includes(null)||(c.except&&!except)?null:{all,except};
  }
  const unique=(list,key,limit=100)=>[...new Map(list.map(t=>[key(t),t])).values()].slice(-limit);
  const reactionKey=k=>PC.reactionKey?.(k)||'';
  Object.assign(PC.defaults,{
    ...PC.criteriaDefaults,...PC.libraryDefaults,...PC.smartDefaults,...PC.reputationDefaults,
    readerWidth:740,readerFont:20,readerLine:1.65,readerFamily:'sans',readerKeys:false,pauseVideos:false,blindVote:false,
    reactionGroups:[],trials:{},fastFeed:false,localStats:false,
    alternateEmoji:false,reactionLimits:{},ruleActions:{},phraseOptions:{},domains:[],combos:[],
    hideComments:false,elementRules:[],shortVideo:false,verticalVideo:false,polls:false,duplicates:false,
    authorLimit:null,communityLimit:null,unread:false,readUntil:{},hiddenIds:[],snoozed:[],profiles:{},
    protectReading:true,returnPosition:true
  });
  const validators=PC.validators={
    ...PC.criteriaValidators,...PC.libraryValidators,...PC.readerValidators,...PC.smartValidators,...PC.reputationValidators,
    reactionGroups:x=>PC.cleanReactionGroups?.(x)||[],
    trials:x=>Object.fromEntries(pairs(x).filter(([k,v])=>k.length<=700&&Object.hasOwn(names,k.split(':')[0])&&validTime(v)).slice(-200)),
    authorLimit:finiteLimit,communityLimit:finiteLimit,
    hiddenIds:x=>[...new Set(items(x).filter(id))].slice(-2000),
    readUntil:x=>Object.fromEntries(pairs(x).filter(([k,v])=>id(k)&&validTime(v)&&v<=Date.now()+8*day).slice(-3000)),
    elementRules:x=>PC.cleanElementRules?.(x)||[],
    domains:x=>unique(items(x).map(v=>({host:domain(v?.host),subs:v?.subs===true})).filter(v=>v.host),v=>v.host),
    combos:x=>unique(items(x).map(cleanCombo).filter(Boolean),comboLabel,40),
    snoozed:x=>unique(items(x).filter(t=>t&&validTime(t.until)&&['author','community','tag'].includes(t.type)
      &&typeof t.id==='string'&&t.id.length<=200&&t.id).map(t=>({type:t.type,id:t.id,
      name:clean(t.name||t.id).slice(0,140),path:clean(t.path).slice(0,130),until:t.until})),t=>t.type+':'+t.id,500),
    reactionLimits:x=>Object.fromEntries(pairs(x).map(([k,v])=>[reactionKey(k),num(v)])
      .filter(([k,v])=>k&&v!==null&&v>=0).slice(0,100)),
    ruleActions:x=>Object.fromEntries(pairs(x).filter(([k,v])=>k.length<=700&&Object.hasOwn(names,k.split(':')[0])&&actions.includes(v)).slice(-600)),
    phraseOptions:x=>Object.fromEntries(pairs(x).filter(([k,v])=>v&&/^(fragments|endings):.{1,140}$/u.test(k))
      .slice(-200).map(([k,v])=>[k,{scope:scope(v.scope),whole:v.whole===true,loose:v.loose===true}])),
    profiles:x=>Object.fromEntries(pairs(x).filter(([k,v])=>Object.hasOwn(sections,k)&&v&&typeof v==='object').map(([k,v])=>{
      // Pick only section-local fields before validation. Profiles cannot nest.
      return [k,localFilters(PC.settings(localFilters(v)))];
    }))
  };
  function extraCard(content,card,tags){
    const urls=new Set(),formats={};
    if(content)for(const el of content.querySelectorAll('a[href],video,.story-block_type_video,.story-block_type_poll,.story-block_type_vote,[data-role="poll"],[data-type="poll"]')){
      if(el.closest('blockquote,q,code,pre,footer,.story__tags,.story-block_type_fundraising,[data-role="fundraising-widget"],.comment,[data-pc-ui]')||
        el.closest('article')!==card)continue;
      if(el.matches('a')){
        try{
          const u=new URL(el.getAttribute('href'),location.href);
          if(!['http:','https:'].includes(u.protocol)||u.username||u.password||/(^|\.)pikabu\.ru$/.test(u.hostname))continue;
          if(urls.size<100&&u.href.length<=4096)urls.add(u.href);
        }catch{}
      }else if(el.matches('video,.story-block_type_video')){
        const w=Number(el.videoWidth||el.dataset.width||el.getAttribute('width'));
        const h=Number(el.videoHeight||el.dataset.height||el.getAttribute('height'));
        const duration=Number(el.duration||el.dataset.duration);
        if(h>w&&w>0||el.matches('[data-vertical="true"],.story-block_vertical'))formats.verticalVideo=true;
        if(duration>0&&duration<=60||el.dataset.short==='true')formats.shortVideo=true;
      }else formats.polls=true;
    }
    for(const t of tags){
      if(fold(t)==='короткие видео')formats.shortVideo=true;
      if(fold(t)==='вертикальное видео')formats.verticalVideo=true;
    }
    const links=[...urls];
    return {formats,links,hosts:links.map(v=>new URL(v).hostname.replace(/\.$/,''))};
  }
  const looseEnd=s=>s.replace(/(?:[:;=]-?[)(Dд]|[\s.!?！？…\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f\u200d])+$/gu,'');
  const wordChar=/[\p{L}\p{M}\p{N}_]/u;
  function wholeWord(text,word){
    for(let i=text.indexOf(word);i!==-1;i=text.indexOf(word,i+1)){
      if(!wordChar.test(text[i-1]||'')&&!wordChar.test(text[i+word.length]||''))return true;
    }
    return false;
  }
  const folded=new WeakMap();
  function phraseMatch(c,kind,word,opt){
    let textParts=folded.get(c);
    if(!textParts){textParts={title:fold(c.title),body:fold(c.body)};folded.set(c,textParts)}
    const {title,body}=textParts;
    if(kind==='fragments'){
      const test=t=>opt?.whole?wholeWord(t,word):t.includes(word);
      return (opt?.scope!=='body'&&test(title))||(opt?.scope!=='title'&&test(body));
    }
    if(c.truncated)return false;
    let text=body||title;
    if(opt?.loose){
      text=looseEnd(text.replace(/(?:https?:\/\/|www\.)\S+|«[^»]*»|“[^”]*”|"[^"]*"/gu,' # '));
      word=looseEnd(word);
    }
    return !!word&&text.endsWith(word)&&(!wordChar.test(word[0])||!wordChar.test(text[text.length-word.length-1]||''));
  }
  function testCondition(t,c,rating){
    switch(t.kind){
      case 'tag':return c.tags.some(v=>fold(v)===fold(t.value));
      case 'text':return fold(c.title+' '+c.body).includes(fold(t.value));
      case 'questions':return !c.truncated&&PC.questionEnding(c.body||c.title);
      case 'external':return !!c.links?.length;
      case 'scoreBelow':return c.score!=null&&c.score<t.value;
      case 'authorBelow':return rating?.value==null?null:rating.value<t.value;
      default:return !!(c[t.kind]||c.formats?.[t.kind]);
    }
  }
  const original=PC.compile;
  function compile(s,paused=new Set()){
    const base=original({...s,fragments:[],endings:[]});
    const thresholds=pairs(s.reactionLimits),ids=new Set(s.hiddenIds);
    const allowed=new Set(s.allowedAuthors.map(a=>a.id));
    const phrases=['endings','fragments'].flatMap(kind=>s[kind].map(fold).map(word=>({kind,word,key:kind+':'+word})));
    const needAuthor=s.authorDays>0||s.combos.some(g=>[...g.all,g.except].some(t=>t?.kind==='authorBelow'));
    function evaluate(c,rating){
      const res=base.evaluate(c,rating),reasons=[],keys=[];
      const put=(key,text)=>{
        if(paused.has(key)||paused.has(key.split(':')[0]))return;
        reasons.push(text);keys.push(key);
      };
      if(s.enabled){
        for(const r of res.reasons)put(standardKey(r),r);
        if(ids.has(c.storyId))put('hiddenIds','Скрыт вручную');
        if(s.unread&&s.readUntil[c.storyId]>Date.now())put('unread','Уже прочитано');
        for(const t of s.snoozed){
          if(t.until<=Date.now())continue;
          const match=t.type==='author'?PC.sameAuthor(t,c.author):t.type==='community'?t.id===c.community?.id:c.tags.some(x=>fold(x)===fold(t.id));
          if(match)put('snoozed','Временно скрыто · '+t.name);
        }
        if(!allowed.size||!c.author||(!allowed.has(c.author.id)&&!allowed.has(c.author.path)&&
          (!c.author.id.startsWith('/@')||!PC.matchesAuthor(s.allowedAuthors,c.author)))){
          PC.evaluateCriteria?.(s,c,rating,put);
          PC.evaluateSmart?.(s,c,put);
          PC.evaluateReputation?.(s,c,put);
          if(s.reactionGroups.length)PC.evaluateGroups(s,c.reactions,put);
          for(const {kind,word,key} of phrases)if(phraseMatch(c,kind,word,s.phraseOptions[key]))
            put(key,(kind==='endings'?'Концовка':'Фраза')+' «'+word+'»');
          for(const [key,n] of thresholds){
            const count=c.reactions?.[key];
            if(count>n){
              const icon=PC.reactionTypes.find(t=>t.key===key);
              put('reactionLimits:'+key,'Реакция '+((s.alternateEmoji&&icon?.alt)||icon?.emoji||key)+' · '+count+' > '+n);
            }
          }
          for(const k of ['shortVideo','verticalVideo','polls'])if(s[k]&&c.formats?.[k])put(k,names[k]);
          for(const d of s.domains)if(c.hosts?.some(h=>h===d.host||(d.subs&&h.endsWith('.'+d.host))))put('domains:'+d.host,'Ссылка · '+d.host);
          for(const g of s.combos)if(g.all.every(t=>testCondition(t,c,rating))&&(!g.except||testCondition(g.except,c,rating)===false))
            put('combos:'+comboLabel(g),'Совпали условия · '+comboLabel(g));
        }
      }
      return {reasons,keys,action:actionOf(s,keys),awaitingRating:res.awaitingRating||(!rating&&needAuthor&&!!c.author)};
    }
    return {evaluate};
  }
  Object.assign(PC,{compile,extraCard,actionOf,actionFor,ruleNames:names,conditions,cleanCombo,comboLabel,
    sections,sectionKey,effective,localFilters,profileKeys:profiles,validStoryId:id,domain,day});
})();
