// Optional local heuristics. Scores use only the post's exact time and counts.
// Topic and author indexes live for a single pass in one feed container.
(() => {
  'use strict';
  const {num,fold}=PC;
  const smartNames={
    bait:'Призывы к обсуждению',smm:'Коммерческие призывы',repeatAuthors:'Повторяющиеся публикации автора',
    topicGroups:'Посты об одном событии',dynamicScore:'Рейтинг по возрасту поста',weightedReactions:'Вес реакций'
  };
  const weights={skull:2,tree:3,dove:2,party:3,robot:4,accordion:2,heart:-1,fire:-1};
  const smartDefaults={
    bait:false,smm:false,repeatAuthors:false,topicGroups:false,dynamicScore:false,scoreHour:10,scoreDay:100,
    weightedReactions:false,reactionWeights:weights,weightMin:10,weightLimit:20,weightPerTen:false
  };
  function bound(x,min,max,fallback){
    const value=num(x);
    return value!=null&&value>=min&&value<=max?value:fallback;
  }
  const smartValidators={
    reactionWeights:input=>Object.fromEntries(Object.entries(weights).map(([k,v])=>[k,bound(input?.[k],-99,99,v)])),
    ...Object.fromEntries(['scoreHour','scoreDay','weightMin','weightLimit'].map(k=>[k,x=>bound(x,0,1000000,smartDefaults[k])]))
  };

  const hour=3600000;
  function publishedAt(header,main){
    const time=header.querySelector('time[datetime]')||main.querySelector('time.story__datetime[datetime],.story__date time[datetime],time[itemprop="datePublished"][datetime]');
    if(!time||time.closest('.story-block,.comment,blockquote,[data-pc-ui],article')!==main.parentElement||
      time.closest('.story__content-inner,.comment,blockquote,[data-pc-ui]'))return null;
    const iso=time.dateTime||time.getAttribute('datetime');
    // No machine-local interpretation of ambiguous relative or date-only labels.
    if(!/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)$/iu.test(iso))return null;
    const ts=Date.parse(iso);
    if(!Number.isFinite(ts)||new Date(iso.slice(0,10)).toISOString().slice(0,10)!==iso.slice(0,10))return null;
    return ts;
  }
  function ageLimit(s,ts,now=Date.now()){
    if(!Number.isFinite(ts)||ts>now||s.scoreDay<s.scoreHour)return null;
    const age=(now-ts)/hour;
    // Whole minutes avoid threshold changes a few milliseconds past an hour.
    const minutes=Math.floor(age*60);
    return minutes<=60?Math.floor(s.scoreHour*minutes/60):
      s.scoreHour+Math.floor((s.scoreDay-s.scoreHour)*Math.min(minutes-60,1380)/1380);
  }
  function reactionScore(s,counts){
    if(!counts||PC.reactionInfo?.(counts)?.missing)return null;
    let total=0,sum=0;
    for(const [key,n] of Object.entries(counts)){
      if(!Number.isSafeInteger(n)||n<0)return null;
      total+=n;
      sum+=n*(s.reactionWeights[key]||0);
    }
    if(!total||total<s.weightMin||!Number.isSafeInteger(sum)||!Number.isSafeInteger(total))return null;
    const value=s.weightPerTen?sum*10/total:sum;
    return {sum,total,value,met:s.weightPerTen?sum*10>s.weightLimit*total:sum>s.weightLimit};
  }

  const quoted=/(?:https?:\/\/|www\.)\S+|«[^»]*»|“[^”]*”|„[^“]*“|"[^"]*"|‘[^’]*’/gu;
  const tail=/(?:^|[.!?…]\s+)((?:(?:ну |так )?а )?(?:что (?:вы )?(?:скажете|думаете)(?: об этом| по этому поводу)?|как (?:вы )?считаете|одн(?:ому|ой) мне кажется(?:,? что [^?!]{1,140})?|как бы вы поступили(?: на моем месте)?|согласны(?: со мной)?|у вас (?:как|так же|тоже так))\?|(?:(?:очень )?жду (?:ваши|ваших) (?:историй|истории|ответы|ответов|комментарии|комментариев)|(?:пишите|напишите|делитесь|поделитесь)(?: (?:своим мнением|своими историями|вашим мнением|мнением|ответом))? в (?:комментариях|комментах)))[?!…. )\p{Extended_Pictographic}\uFE0F]*$/u;
  const cues=[
    ['подписка',/(?:^|[^\p{L}])(?:подпишитесь|подписывайтесь|вступайте|присоединяйтесь)(?!\p{L})/u],
    ['покупка',/(?:^|[^\p{L}])(?:купите|покупайте|закажите|заказывайте|оформите заказ|запишитесь|записывайтесь|успейте купить)(?!\p{L})/u],
    ['переход',/(?:^|[^\p{L}])(?:(?:перейдите|переходите) по ссылке|ссылка в (?:шапке )?профиля|ссылка в профиле|(?:напишите|пишите) (?:нам |мне )?в (?:лс|директ|личку))(?!\p{L})/u],
    ['акция',/(?:^|[^\p{L}])(?:промокод(?:у|ом)?|скидк[аиу]|распродажа|только сегодня|бесплатная доставка|спецпредложение)(?!\p{L})/u]
  ];
  const copyCache=new WeakMap();
  function textSignals(c){
    let result=copyCache.get(c);
    if(result)return result;
    const clean=t=>fold(t).replace(quoted,' # ');
    const title=clean(c.title),body=clean((c.body||'').slice(-4000));
    const bait=tail.exec(title)?.[1]||(!c.truncated&&tail.exec(body)?.[1]);
    const hits=new Set();
    // Bound the text inspected, but include both the sales headline and footer.
    const parts=[title,body];
    if(c.body?.length>4000)parts.push(clean(c.body.slice(0,2500)));
    for(const part of parts)for(const sentence of part.split(/(?<=[.!?…])\s+/u)){
      if(!sentence||sentence.includes('?')||/(?:^|[^\p{L}])(?:не|нет|никогда|запрещено|мошенник[аи]?|обман|цитата)(?!\p{L})/u.test(sentence))continue;
      for(const [label,re] of cues)if(re.test(sentence))hits.add(label);
    }
    const active=hits.size&&!(hits.size===1&&hits.has('акция'));
    if(c.links?.length)hits.add('внешняя ссылка');
    if(c.blog||c.partner)hits.add('коммерческий аккаунт');
    result={bait,smm:active&&hits.size>=2?[...hits].join(', '):''};
    copyCache.set(c,result);return result;
  }
  function evaluateSmart(s,c,put){
    if(c.ad||c.neuro)return;
    if(s.dynamicScore&&Number.isSafeInteger(c.score)){
      const n=ageLimit(s,c.publishedAt);
      if(n!=null&&c.score<n)put('dynamicScore','С учётом возраста поста · '+c.score+' < '+n);
    }
    if(s.weightedReactions){
      const r=reactionScore(s,c.reactions);
      if(r?.met)put('weightedReactions','Вес реакций'+(s.weightPerTen?' на 10 голосов':'')+' · '+
        r.value.toLocaleString('ru-RU',{maximumFractionDigits:2})+' > '+s.weightLimit+' · всего '+r.total);
    }
    if(s.bait||s.smm){
      const signals=textSignals(c);
      if(s.bait&&signals.bait)put('bait','Приглашение к обсуждению «'+signals.bait+'»');
      if(s.smm&&signals.smm)put('smm','Коммерческие признаки · '+signals.smm);
    }
  }

  const stop=new Set('еще опять очень когда вчера сегодня будет этом снова только таком своим этой который которая после теперь уже новые новый новое видео фото через самый один одна была были было стало стали чтобы почему рассказываю просто тоже весь свои первый настоящая сейчас наши всем перед такой новость новости каждую словам'.split(' '));
  function stems(text,limit){
    const out=new Set();
    for(let word of fold(text).match(/[\p{L}]{4,}/gu)||[]){
      if(stop.has(word))continue;
      if(word.length>6)word=word.replace(/(?:иями|ами|ого|его|ему|ому|ыми|ими|ый|ий|ая|ое|ую|ые|ом|ов|ей|ах|ам|ях|ям|а|у|е|ы|и|я|ю)$/u,'');
      out.add(word);if(out.size===limit)break;
    }
    return out;
  }
  const infoCache=new WeakMap();
  function smartInfo(c){
    let value=infoCache.get(c);
    if(value)return value;
    const head=stems(c.title,18),lead=stems(c.body?.slice(0,650),32);
    const news=c.tags?.some(t=>/^(?:новости|происшествия|политика|события|срочно)$/u.test(fold(t)));
    const anchors=[...head].sort((a,b)=>b.length-a.length).slice(0,6);
    value={head,lead,anchors,news,ts:c.publishedAt,numbers:(c.title?.match(/\d+/g)||[]).sort().join(',')};
    infoCache.set(c,value);return value;
  }
  function overlap(a,b){
    if(a.size>b.size)return overlap(b,a);
    let common=0;
    for(const word of a)if(b.has(word))common++;
    return common;
  }
  function matching(a,b){
    if(a.ts&&b.ts&&Math.abs(a.ts-b.ts)>48*hour)return false;
    if(a.numbers&&b.numbers&&a.numbers!==b.numbers)return false;
    const n=overlap(a.head,b.head),size=Math.max(a.head.size,b.head.size);
    if(n<3||n<size*.5)return false;
    if(n>=4&&n>=size*.75)return true;
    if(a.news&&b.news&&n>=size*.6)return true;
    const shared=overlap(a.lead,b.lead);
    return shared>=4&&shared>=Math.min(a.lead.size,b.lead.size)*.4;
  }
  function repeated(a,b){
    const title=Math.max(a.head.size,b.head.size),body=Math.max(a.lead.size,b.lead.size);
    return title>=4&&overlap(a.head,b.head)>=title*.8||body>=12&&overlap(a.lead,b.lead)>=body*.83;
  }
  function smartIndex(s,paused){
    const authors=s.repeatAuthors&&!paused.has('repeatAuthors')?new Map():null;
    const topics=s.topicGroups&&!paused.has('topicGroups')?new Map():null;
    const allowed=new Set(s.allowedAuthors.map(a=>a.id));
    let index=0;
    return function visit(e,put){
      index++;
      if(allowed.size&&(allowed.has(e.author)||allowed.has(e.authorInfo?.path)||
        e.author?.startsWith('/@')&&PC.matchesAuthor(s.allowedAuthors,e.authorInfo)))return;
      const data=e.smartInfo;
      if(authors&&e.author){
        let rows=authors.get(e.author);
        if(!rows){rows=[];authors.set(e.author,rows)}
        if(!e.storyId||!rows.some(r=>r.id===e.storyId)){
          const recent=rows.filter(r=>data.ts&&r.data.ts?Math.abs(data.ts-r.data.ts)<=24*hour:index-r.index<30);
          if(recent.length>=2&&recent.some(r=>repeated(data,r.data))){
            put('repeatAuthors','Похожая публикация автора · '+(recent.length+1)+' за '+(data.ts&&recent.every(r=>r.data.ts)?'сутки':'последние 30 постов'));
          }
          rows.push({index,data,id:e.storyId});
          if(rows.length>30)rows.shift();
        }
      }
      if(!topics||data.head.size<3||e.action==='hide'||e.action==='collapse')return;
      const checked=new Set();
      for(const key of data.anchors){
        const bin=topics.get(key);
        if(!bin)continue;
        for(const other of bin){
          if(checked.has(other)||other.storyId&&other.storyId===e.storyId)continue;
          checked.add(other);
          if(!matching(data,other.smartInfo))continue;
          put('topicGroups','Ещё по теме · '+other.title.slice(0,90));
          if(PC.actionFor(s,'topicGroups')!=='mark'){
            (other.topicCopies??=[]).push({key:e.key,revealed:e.revealed});
          }
          return;
        }
      }
      for(const key of data.anchors){
        let bin=topics.get(key);
        if(!bin){bin=[];topics.set(key,bin)}
        bin.push(e);if(bin.length>8)bin.shift();
      }
    };
  }

  function mountSmart({section,toggle,node,button,sync,getSettings,change,preview}){
    const rules=section('Умные фильтры','filters'),reaction=section('Вес реакций','ratings');
    const tip=t=>node('p','hint',t);
    for(const [k,name,help] of [
      ['bait','Антибайт','Поиск фраз «А что скажете?», «Жду ваших историй» в заголовке или конце полного текста.'],
      ['smm','Анти-СММ','Призыв к подписке, переходу или покупке вместе с другим признаком продвижения.'],
      ['repeatAuthors','Повторы у частых авторов','Сворачивать повторяющиеся заголовки или тексты, начиная с третьего поста автора за сутки. Если дат нет, проверяем последние 30 постов.'],
      ['topicGroups','Группировать новости','Оставить первую публикацию о событии с кнопкой «Ещё по теме». Сравниваем ключевые слова заголовков и начала текста. Возможны ошибки.']
    ])rules.body.append(toggle(k,name),tip(help));
    rules.body.append(toggle('dynamicScore','Рейтинг по возрасту поста'),
      tip('Минимум растёт от нуля до двух указанных значений. После суток он постоянен. Без точного времени правило пропускает пост. Обычная граница действует отдельно.'));
    reaction.body.append(toggle('weightedReactions','Учитывать вес реакций'),
      tip('Умножаем число каждой реакции на её вес и складываем. Отрицательный вес уменьшает итог, ноль исключает реакцию из суммы.'),
      toggle('weightPerTen','Считать на 10 реакций'),
      tip('При включении делим сумму на общее число реакций и умножаем на 10. Учитываем и кнопки под «Ещё».'));
    function editor(parent,key,title,fields){
      const form=node('form','composer pc-form');
      form.setAttribute('aria-label',title);
      const grid=node('div','pc-select'),result=node('p','status'),actions=node('div','row');
      const inputs=fields.map(([name,caption,weight])=>{
        const label=node('label','',caption),el=node('input','entry');
        el.name=name;el.type='number';el.autocomplete='off';el.style.width='100%';
        el.style.minWidth='0';el.style.marginTop='4px';el.min=weight?'-99':'0';el.max=weight?'99':'1000000';
        el.setAttribute('aria-label',caption);
        label.style.minWidth='0';label.style.marginTop='0';label.append(el);grid.append(label);
        return {name,el,weight};
      });
      let previous='',active;
      const values=s=>inputs.map(({name,weight})=>weight?s.reactionWeights[name]:s[name]);
      function fill(s){
        const list=values(s);
        inputs.forEach(({el},i)=>{el.value=list[i];el.removeAttribute('aria-invalid')});
        result.hidden=true;
      }
      function run(save){
        const patch={};
        function error(el,text){
          result.className='error';result.textContent=text;result.hidden=false;
          el.setAttribute('aria-invalid','true');el.focus();
        }
        for(const {el,name,weight} of inputs){
          const n=num(el.value);
          if(n==null||n<+el.min||n>+el.max)return error(el,'Введите целое число от '+el.min+' до '+el.max+'.');
          if(weight)(patch.reactionWeights??={})[name]=n;
          else patch[name]=n;
        }
        if(key==='dynamicScore'&&patch.scoreDay<patch.scoreHour)
          return error(inputs[1].el,'Порог через сутки должен быть не ниже часового.');
        if(save)change(patch);
        result.className='status';result.hidden=false;
        result.textContent=save?(getSettings()[key]?'Настройки сохранены.':'Сохранено. Сам фильтр выключен.'):preview({...patch,[key]:true},key);
      }
      result.setAttribute('role','status');
      const submit=node('button','link','Сохранить');submit.type='submit';
      actions.append(button('link','Проверить',()=>run(false)),submit,button('link','Сбросить',()=>fill(smartDefaults)));
      form.noValidate=true;
      form.onsubmit=ev=>{ev.preventDefault();run(true)};
      form.oninput=ev=>{result.hidden=true;ev.target.removeAttribute('aria-invalid')};
      form.append(grid,actions,result);parent.body.append(form);
      sync.push(()=>{
        const s=getSettings(),next=values(s).join(',');
        const flag=key==='weightedReactions'?s[key]+'|'+s.weightPerTen:s[key];
        if(active!==flag){active=flag;result.hidden=true}
        if(next===previous)return;
        previous=next;fill(s);
      });
    }
    editor(rules,'dynamicScore','Рейтинг по возрасту поста',[['scoreHour','Через час'],['scoreDay','Через сутки']]);
    editor(reaction,'weightedReactions','Веса и порог',[
      ['weightLimit','Баллов больше'],['weightMin','Реакций от'],
      ...Object.keys(weights).map(k=>{
        const t=PC.reactionTypes.find(r=>r.key===k);
        return [k,t.emoji+' '+(t.alt?'→ '+t.alt:t.label),true];
      })
    ]);
    reaction.body.append(tip('Равенство порогу не срабатывает. Пропускаем посты с неполными счётчиками. После сброса нажмите «Сохранить», чтобы вернуть исходные веса.'));
    sync.push(()=>{
      const s=getSettings(),n=['bait','smm','topicGroups','repeatAuthors','dynamicScore'].filter(k=>s[k]).length;
      rules.total.hidden=!n;rules.total.textContent=String(n);
      reaction.total.hidden=!s.weightedReactions;reaction.total.textContent='> '+s.weightLimit;
    });
  }
  Object.assign(PC,{smartNames,smartDefaults,smartValidators,publishedAt,ageLimit,reactionScore,evaluateSmart,smartInfo,smartIndex,mountSmart});
})();
