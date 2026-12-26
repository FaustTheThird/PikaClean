// Optional post criteria. The parser sees only the current article and its own public profile.
(() => {
  'use strict';
  const {clean,fold,num}=PC;
  const criteriaDefaults={
    authorDays:null,promoCalls:false,similar:false,textMin:null,textMax:null,
    debateScore:null,debateComments:null,tagExceptions:[]
  };
  const criteriaNames={
    authorDays:'Возраст аккаунта',promoCalls:'Рекламные призывы',similar:'Похожие тексты',
    textLength:'Длина поста',debate:'Рейтинг и комментарии'
  };
  const natural=x=>{const n=num(x);return n>=0?n:null};
  const criteriaValidators={
    authorDays:x=>{const n=num(x);return n>0&&n<=36500?n:null},
    textMin:natural,textMax:natural,debateComments:natural,
    tagExceptions(raw){
      const seen=new Map(),path=/^\/@[^/?#]{1,120}$/u;
      for(const row of Array.isArray(raw)?raw:[]){
        if(typeof row?.id!=='string'||(!/^[1-9]\d{0,19}$/.test(row.id)&&!path.test(row.id)))continue;
        const tag=typeof row.tag==='string'?clean(row.tag):'';
        if(!tag||tag.length>140)continue;
        const item={id:row.id,name:clean(row.name||row.id).slice(0,100),tag};
        if(typeof row.path==='string'&&path.test(row.path))item.path=row.path.toLowerCase();
        seen.set(item.id+':'+fold(tag),item);
        if(seen.size===500)break;
      }
      return [...seen.values()];
    }
  };

  // Cache the small per-tag list for the current immutable settings snapshot.
  const exceptionIndex=new WeakMap();
  function exceptTag(s,c,tag){
    if(!s.tagExceptions?.length||!c.author)return false;
    let index=exceptionIndex.get(s.tagExceptions);
    if(!index){
      index=new Map();
      for(const item of s.tagExceptions){
        const id=fold(item.tag);
        if(!index.has(id))index.set(id,[]);
        index.get(id).push(item);
      }
      exceptionIndex.set(s.tagExceptions,index);
    }
    return !!index.get(fold(tag))?.some(row=>PC.sameAuthor(row,c.author));
  }

  function commentNumber(value){
    const text=fold(value);
    if(!text||text.length>90)return null;
    const match=/^(?:комментарии\s*[:·]?\s*)?(\d[\d ]*)(?:\s*комментар(?:ий|ия|иев))?$/u.exec(text);
    return match?num(match[1]):null;
  }
  function criteriaCard(el){
    const direct=commentNumber(el.dataset.commentsCount??el.dataset.commentCount);
    if(direct!==null)return {comments:direct};
    const controls=el.querySelectorAll('.story__comments,.story__comments-count,.story__comments-link,.story__comments-link-count,'+
      '[data-role="story-comments-count"],.story__footer a[href$="#comments"],.story__footer [data-comments-count]');
    for(const ctrl of controls){
      if(ctrl.closest('article')!==el||ctrl.closest('.story__content-inner,.comment,.comments,blockquote,[data-pc-ui]'))continue;
      for(const raw of [ctrl.dataset.commentsCount,ctrl.dataset.commentCount,ctrl.dataset.count,
        ctrl.getAttribute('aria-label'),ctrl.getAttribute('title'),ctrl.textContent]){
        const count=commentNumber(raw);
        if(count!==null)return {comments:count};
      }
    }
    return {comments:null};
  }

  // Text in HTML blockquotes, code and donation widgets is already excluded by cards.js.
  const advert=/(?:^|[.!…,:;—]\s+|\s[-–—]\s+)((?:все |подробности )?ссылк[аи] в (?:(?:моем|нашем) )?(?:шапке )?профил[ея]|(?:продолжение|полная версия|подробности) (?:читайте )?в (?:(?:моем|нашем) )?(?:тг|telegram|телеграм(?:е)?)(?:[- ]канале)?|(?:напишите|пишите) (?:мне |нам )?в (?:личку|лс|директ)|(?:скидка(?: до)?(?: \d{1,2}\s*%)? |(?:купите|покупайте|закажите|заказывайте) )?по промокоду [\p{L}\d_-]{3,30}|используйте (?:мой |наш )?промокод)(?=$|[\s.!…,:;()])/u;
  function promoCall(text){
    if(!text||!/ссылк|продолжение|полная версия|подробности|пишите|промокод/iu.test(text))return '';
    const copy=fold(text).replace(/(?:https?:\/\/|www\.)\S+|«[^»]*»|“[^”]*”|„[^“]*“|"[^"]*"|‘[^’]*’/gu,' # ');
    const hit=advert.exec(copy);
    if(!hit)return '';
    const after=copy.slice(hit.index+hit[0].length).split(/[.!…]/u,1)[0];
    if(after.includes('?')||/^\s+(?:не|нет|недоступна|никогда|запрещен[аы]?)(?!\p{L})/u.test(after))return '';
    return hit[1];
  }
  const computed=new WeakMap();
  function evaluateCriteria(s,c,rating,put){
    if(!c.header&&c.ad)return;
    const days=rating?.accountDays;
    if(s.authorDays&&Number.isSafeInteger(days)&&days>=0&&(rating.accountMaxDays??days)<s.authorDays)
      put('authorDays','Аккаунту меньше '+s.authorDays+' дн. · '+days+(rating.accountMaxDays?'–'+rating.accountMaxDays:'')+' дн.');
    if(s.debateScore!=null&&s.debateComments!=null&&Number.isSafeInteger(c.score)&&Number.isSafeInteger(c.comments)&&
       c.score<s.debateScore&&c.comments>s.debateComments)
      put('debate','Рейтинг '+c.score+' < '+s.debateScore+' · комментариев '+c.comments+' > '+s.debateComments);
    const lengthRule=!c.truncated&&(s.textMin!=null||s.textMax!=null);
    if(!lengthRule&&!s.promoCalls)return;
    let data=computed.get(c);
    if(!data){data={};computed.set(c,data)}
    if(s.promoCalls){
      data.call??=promoCall(c.title)||promoCall(c.body);
      if(data.call)put('promoCalls','Рекламный призыв «'+data.call+'»');
    }
    if(lengthRule&&(s.textMin===null||s.textMax===null||s.textMin<=s.textMax)){
      if(data.size==null){
        const body=c.body||'';
        data.size=body.length;
        if(/[\ud800-\udbff]/.test(body))for(const char of body)if(char.length===2)data.size--;
      }
      if((s.textMin!=null&&data.size<s.textMin)||(s.textMax!=null&&data.size>s.textMax))
        put('textLength','Длина текста · '+data.size+' зн.');
    }
  }

  // Compare word and word-pair overlap only for candidates sharing rare-looking
  // anchors. Cap each posting list and verify the full sets before grouping.
  const signatures=new WeakMap();
  function similarData(item){
    if(!item||item.truncated||!item.body||item.body.length<160)return null;
    if(signatures.has(item))return signatures.get(item);
    const words=fold(item.body).replace(/(?:https?:\/\/|www\.)\S+/gu,' ').match(/[\p{L}\p{N}]{3,}/gu)||[];
    let result=null;
    if(words.length>=24){
      const terms=new Set(),pairs=new Set();
      // Sample equally spaced windows of very long articles, including the end.
      const window=160,count=Math.min(8,Math.ceil(words.length/window));
      for(let j=0;j<count;j++){
        const start=words.length<=8*window?j*window:Math.round((words.length-window)*j/(count-1));
        const end=Math.min(words.length,start+window);
        for(let i=start;i<end;i++){
          terms.add(words[i]);
          if(i>start)pairs.add(words[i-1]+' '+words[i]);
        }
      }
      if(terms.size>=20&&pairs.size>=20){
        const anchors=[...terms].sort((a,b)=>b.length-a.length||(a<b?-1:1)).slice(0,14);
        result={terms,pairs,anchors,size:words.length};
      }
    }
    signatures.set(item,result);
    return result;
  }
  function similarIndex(){
    const bins=new Map();
    function add(item,entry){
      if(!item)return;
      const link={item,entry};
      for(const key of item.anchors){
        let bucket=bins.get(key);
        if(!bucket){bucket=[];bins.set(key,bucket)}
        if(bucket.length<8)bucket.push(link);
      }
    }
    function overlap(a,b,threshold){
      if(a.size>b.size)return overlap(b,a,threshold);
      const target=(a.size+b.size)*threshold;
      let same=0,left=a.size;
      for(const token of a){
        if(b.has(token))same++;
        if(same*2>=target)return true;
        left--;
        if((same+left)*2<target)return false;
      }
      return false;
    }
    function find(item){
      if(!item)return null;
      const votes=new Map();
      for(const key of item.anchors){
        const bucket=bins.get(key);
        if(bucket)for(const link of bucket)votes.set(link,(votes.get(link)||0)+1);
      }
      const candidates=[...votes].filter(([,n])=>n>=3).sort((a,b)=>b[1]-a[1]).slice(0,8);
      for(const [{item:other,entry}] of candidates){
        if(item.size<other.size*.72||other.size<item.size*.72)continue;
        if(overlap(item.terms,other.terms,.78)&&overlap(item.pairs,other.pairs,.46))return entry;
      }
      return null;
    }
    return {add,find};
  }
  function mountCriteria({section,button,node,sync,change,getSettings,toggle,preview,show,notify}){
    const rules=section('Текст и обсуждения','templates');
    const hint=text=>node('p','hint',text);
    rules.body.append(toggle('promoCalls','Рекламные призывы'),
      hint('Отдельные призывы вроде «Ссылка в профиле» или «Продолжение в ТГ».'),
      toggle('similar','Похожие тексты'),
      hint('Сравниваем слова и их порядок в полных текстах от 160 знаков. Короткие фразы и совпавшие заголовки пропускаем.'));
    function fields(key,title,description,defs){
      const form=node('form','composer');
      form.setAttribute('aria-label',title);
      const group=node('div','row'),actions=node('div','row'),message=node('p','status');
      message.setAttribute('role','status');
      message.style.whiteSpace='pre-line';message.hidden=true;
      group.style.alignItems='end';
      actions.style.flexWrap='wrap';
      const controls=defs.map(([k,label,placeholder])=>{
        const wrap=node('label','',label);
        wrap.style.flex='1';wrap.style.minWidth='0';
        const field=node('input','entry');
        field.inputMode='numeric';field.name=k;
        field.autocomplete='off';field.placeholder=placeholder;
        field.setAttribute('aria-label',title+' · '+label.toLowerCase());
        field.style.marginTop='5px';wrap.append(field);group.append(wrap);
        return field;
      });
      const check=button('link','Проверить',()=>run(false));
      const submit=node('button','link','Сохранить');submit.type='submit';
      const clear=button('link','Сбросить',()=>{
        change(Object.fromEntries(controls.map(f=>[f.name,null])));refresh(true);
      });
      actions.append(check,submit,clear);
      const header=node('h3','pc-sub',title);
      form.append(header,hint(description),group,actions,message);
      rules.body.append(form);
      function report(text,error=false){
        message.className=error?'error':'status';
        message.hidden=false;message.textContent=text;
      }
      function run(save){
        const patch={};
        for(const field of controls){
          const value=clean(field.value),n=num(value);
          if(value&&(n===null||((field.name!=='debateScore')&&n<0)||field.name==='authorDays'&&(n<1||n>36500))){
            report(field.name==='authorDays'?'Введите от 1 до 36 500 дней.':
              field.name==='debateScore'?'Введите целое число.':'Нужно целое число от нуля.',true);
            field.setAttribute('aria-invalid','true');field.focus();return;
          }
          patch[field.name]=n;
        }
        if(key==='debate'&&((patch.debateScore===null)!==(patch.debateComments===null))){
          report('Заполните оба поля или очистите оба.',true);return;
        }
        if(patch.textMin!=null&&patch.textMax!=null&&patch.textMin>patch.textMax){
          report('Нижняя граница больше верхней.',true);return;
        }
        if(!save){report(preview(patch,key));return}
        change(patch);refresh(true);
        report(Object.values(patch).some(n=>n!=null)?'Правило сохранено.':'Правило выключено.');
      }
      form.addEventListener('input',()=>{
        for(const el of controls)el.removeAttribute('aria-invalid');
        message.hidden=true;
      });
      form.onsubmit=ev=>{ev.preventDefault();run(true)};
      let previous='';
      function refresh(force=false){
        const s=getSettings(),next=JSON.stringify(controls.map(f=>s[f.name]));
        if(!force&&previous===next)return;
        previous=next;
        for(const el of controls){el.value=s[el.name]??'';el.removeAttribute('aria-invalid')}
        message.hidden=true;clear.hidden=controls.every(el=>!el.value);
      }
      sync.push(refresh);
    }
    fields('textLength','Длина текста','Число знаков с пробелами без заголовка. Пустое поле снимает границу. Свёрнутые сайтом тексты пропускаем.',
      [['textMin','От','0'],['textMax','До','∞']]);
    fields('debate','Активные споры','Оба условия должны выполниться. Равенство порогу не считается.',
      [['debateScore','Рейтинг ниже','50'],['debateComments','Ответов больше','200']]);
    fields('authorDays','Возраст аккаунта','Используем данные из уже запрошенного профиля. При неизвестной дате или сроке пост останется.',
      [['authorDays','Меньше дней','30']]);
    sync.push(()=>{
      const s=getSettings(),n=[s.promoCalls,s.similar,s.authorDays!=null,s.textMin!=null||s.textMax!=null,s.debateScore!=null&&s.debateComments!=null].filter(Boolean).length;
      rules.total.hidden=!n;rules.total.textContent=String(n);
    });
    const tags=section('Исключения по тегам','tag');
    const rows=node('ul'),editor=node('div','composer'),author=node('h3'),select=node('select');
    let selected=null,previous='';
    editor.hidden=true;
    select.setAttribute('aria-label','Разрешить тег этому автору');
    select.style.maxWidth='100%';select.style.width='100%';select.style.marginBlock='8px';
    const note=node('p','error');note.hidden=true;
    const add=button('link','Разрешить тег',()=>{
      if(!selected||!select.value)return;
      const s=getSettings(),tag=select.value;
      if(exceptTag(s,{author:selected},tag)){
        note.textContent='Такое исключение уже есть.';note.hidden=false;return;
      }
      if(s.tagExceptions.length>=500){
        note.textContent='Сохранено уже 500 исключений. Удалите одно, чтобы продолжить.';note.hidden=false;return;
      }
      const updated={...selected,tag};
      change({tagExceptions:[...s.tagExceptions,updated]});
      editor.hidden=true;selected=null;
      notify?.('Тег «'+tag+'» разрешён для '+updated.name,()=>remove(updated));
      show?.('home',true);
    });
    const cancel=button('link','Отмена',()=>{editor.hidden=true;selected=null;tags.header.focus()});
    const buttons=node('div','row');buttons.append(add,cancel);
    select.onchange=()=>{note.hidden=true};
    editor.append(author,select,buttons,note);
    tags.body.append(hint('Выберите «Разрешить тег этому автору…» в меню поста. Отменяется только фильтр выбранного тега, включая теги ИИ. Другие правила действуют.'),editor,rows);
    function remove(item){
      change({tagExceptions:getSettings().tagExceptions.filter(v=>v.id!==item.id||fold(v.tag)!==fold(item.tag))});
    }
    function render(){
      const items=getSettings().tagExceptions;
      tags.total.hidden=!items.length;tags.total.textContent=String(items.length);
      if(!tags.details.open)return;
      const next=JSON.stringify(items);
      if(previous===next)return;
      previous=next;
      rows.replaceChildren(...items.map(item=>{
        const title=item.name+' · '+item.tag;
        const row=node('li','row item');
        const del=button('icon-button','',()=>remove(item));
        del.setAttribute('aria-label','Удалить «'+title+'»');del.append(PC.uiIcon('close'));
        row.append(node('span','',title),del);
        return row;
      }));
    }
    sync.push(render);
    tags.details.addEventListener('toggle',render);
    function except(current){
      if(!current?.author||!current.tags?.length)return;
      const {id,path,name}=current.author;
      selected={id,path,name};author.textContent=name;
      select.replaceChildren(...current.tags.map(tag=>{const option=node('option','',tag);option.value=tag;return option}));
      editor.hidden=false;tags.details.open=true;note.hidden=true;
      requestAnimationFrame(()=>{
        tags.details.scrollIntoView({block:'start',container:'nearest'});
        select.focus({preventScroll:true});
      });
    }
    return {except};
  }
  Object.assign(PC,{criteriaDefaults,criteriaValidators,criteriaNames,criteriaCard,evaluateCriteria,exceptTag,similarData,similarIndex,mountCriteria});
})();
