// An extension page. All settings controls share the same validators, profile
// rules, editor implementations and storage keys as the in-page panel.
(async()=>{
 'use strict';
 const $=q=>document.querySelector(q);
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
 const button=(title,symbol,fn)=>{
   const b=el('button',title);b.type='button';b.onclick=fn;
   if(symbol)b.prepend(PC.uiIcon(symbol));return b;
 };
 const store=chrome.storage.local;
 let base=PC.settings(await store.get(null)),section='',current='Обзор',choice=null,timer,source,version=0;
 const tab=Number(new URLSearchParams(location.search).get('tab'));
 const send=async message=>{
   if(!Number.isSafeInteger(tab)||tab<=0)return null;
   try{return await chrome.tabs.sendMessage(tab,message)}catch{return null}
 };
 function notify(t,undo){
   const toast=$('#toast');toast.replaceChildren(el('span',t));toast.hidden=false;
   if(undo)toast.append(button('Отменить','',()=>{toast.hidden=true;undo()}));
   clearTimeout(timer);timer=setTimeout(()=>toast.hidden=true,5500);
 }
 const setting=()=>PC.effective(base,section);
 PC.sectionKey=()=>section;
 const groups=[
   ['Обзор','sliders',[]],
   ['Лента','eye',['Вид ленты','Чтение ленты','Форматы и лимиты']],
   ['Фильтры','filters',['Что скрывать','Умные фильтры','Рейтинги','Текст и обсуждения','Шаблоны постов','Ссылки на сайты','Теги','Сочетания условий','Действия фильтров','Правила раздела']],
   ['Реакции','ai',['Реакции на пост','Суммы и проценты','Вес реакций']],
   ['Авторы','users',['Личная оценка авторов','Скрытые авторы','Разрешённые авторы','Скрытые сообщества','Исключения по тегам','Временный игнор']],
   ['Чтение','templates',['Читалка и управление','Виджеты и комментарии']],
   ['Медиа','download',['Скачивание медиа']],
   ['Закладки','tag',['Читать позже и заметки']],
   ['Скорость','settings',['Скорость и диагностика']],
   ['Статистика','ratings',['Статистика за сегодня']],
   ['Данные','reset',['Резервная копия']]
 ];
 const nav=new Map();
 $('#brand').prepend(PC.uiIcon('sliders'));$('#lookup').prepend(PC.uiIcon('search'));
 const input=$('#lookup input'),scope=$('#scope select'),master=$('#state button'),area=$('#settings');
 for(const [k,v] of Object.entries(PC.sections)){const o=el('option',v);o.value=k;scope.append(o)}
 scope.onchange=()=>{section=scope.value;base={...base};render()};
 master.onclick=()=>change({enabled:!base.enabled});
 for(const [name,icon] of groups){
   const b=button(name,icon,()=>navigate(name));nav.set(name,b);
   if(name==='Скорость')$('nav').append(el('hr'));
   $('nav').append(b);
 }
 const hint=el('div',null,'scope-note'),own=button('Настроить отдельно','',()=>{
   if(!section)return;
   change({profiles:{...base.profiles,[section]:PC.localFilters(base)}});
 });
 hint.append(el('span','Здесь действуют общие правила. Правки затронут и другие разделы.'),own);
 $('#top').after(hint);
 const fast=new Map();
 for(const [key,name] of [['ai','Тег «Контент нейросетей»'],['ads','Реклама'],['alternateEmoji','Альтернативные эмодзи'],
   ['compactFeed','Компактные посты'],['cleanFocus','Чистый Пикабу'],['stableScroll','Стабилизация прокрутки']]){
   const b=button(name,'',()=>change({[key]:!setting()[key]}));
   b.setAttribute('role','switch');b.dataset.option=key;fast.set(key,b);$('#quick').append(b);
 }
 const shadow=area.attachShadow({mode:'open'});
 const library=PC.createLibrary({getSettings:setting,change,notify});
 const goToSite=async()=>{
   if(!tab||!await chrome.tabs.update(tab,{active:true}).catch(()=>null))notify('Это действие доступно на странице Пикабу.');
 };
 let request=0;
 function preview(patch,key){
   if(!tab||!source)return 'Для предпросмотра откройте центр из панели на Пикабу.';
   if((base.profiles[source.section]&&section!==source.section)||(base.profiles[section]&&section!==source.section))return 'Предпросмотр доступен для правил открытой ленты.';
   const label='Проверяем ленту… ('+(++request)+')';
   send({type:'pc-preview',patch,key}).then(answer=>{
     const iter=document.createTreeWalker(shadow,NodeFilter.SHOW_TEXT);
     for(let t=iter.nextNode();t;t=iter.nextNode())if(t.data.includes(label))t.data=t.data.replace(label,typeof answer==='string'?answer:'Лента недоступна.');
   });
   return label;
 }
 const pane=PC.createPanel(shadow,{change,getBase:()=>base,replaceBase:save,notify,library,preview,
   reveal(){},close(){},openPanel(){},read:goToSite,comments:goToSite,pick:goToSite,gallery:goToSite,
   diagnostics:()=>({pass:0,total:0,waiting:0,list:[],paused:[]}),
   daily:op=>chrome.runtime.sendMessage({type:'pc-daily',op}).catch(()=>null),
   report:()=>source?.report||'Откройте центр из панели на Пикабу, чтобы проверить вкладку.',
   explainCard:()=>null});
 const theme=shadow.querySelector('.subview > .theme');
 const css=new CSSStyleSheet();
 css.replaceSync([
   '.panel .surface{font:15px/1.48 "Segoe UI",sans-serif;max-height:none;overflow:visible;border:none;background:none;box-shadow:none}',
   '.panel .surface > header,.pc-find-pref,.pc-find-pref+p,.panel .home{display:none!important}',
   '.panel .view{padding:0}',
   '.panel details,.panel .view > .theme{background:#191e21;border-radius:16px;border:1px solid #30383c;margin:0 0 14px;padding:8px 24px}',
   '.panel .view > .theme{padding-block:15px}',
   '.panel .body{padding:16px 0 20px;max-width:820px;border-top:1px solid #333b40;margin-top:6px}',
   '.panel summary{font-size:17px;font-weight:600;min-height:48px}',
   '.panel details .switch:not(.solo){min-height:43px}',
   '.panel .body>.theme{max-width:560px}',
   '.panel .ranges{grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:22px}',
   '.panel .pc-pin{font-size:13px}.panel .entry{max-width:100%}',
   '.panel .hint{max-width:76ch}',
   '@container (max-width:460px){.panel details,.panel .view>.theme{padding-inline:14px}}'
 ].join('\n'));
 shadow.adoptedStyleSheets=[...shadow.adoptedStyleSheets,css];
 pane.settings();
 const areas=pane.areas;
 function category(title){return groups.find(g=>g[2].includes(title))?.[0]||'Данные'}
 for(const a of areas){
   if(a.title==='Читалка и управление'){
     for(const b of a.details.querySelectorAll('button'))if(['Читать текущий пост','Комментарии сбоку','Открыть галерею'].includes(b.textContent))b.remove();
   }
   if(a.title==='Виджеты и комментарии')for(const b of a.details.querySelectorAll('button'))if(b.textContent==='Выбрать виджет')b.hidden=true;
 }
 function navigate(name,target,query=''){
   if(!query){current=name;choice=target||null;input.value=''}
   const overview=name==='Обзор'&&!query;
   $('#overview').hidden=!overview;area.hidden=overview;$('#empty').hidden=true;
   $('h1').textContent=query?'Результаты поиска':name;
   for(const [n,b] of nav)b.toggleAttribute('aria-current',n===name&&!query);
   if(!overview){
     const names=groups.find(g=>g[0]===name)?.[2]||[];
     const list=areas.filter(a=>query?PC.fold(a.title+' '+(PC.searchTerms[a.title]||'')+' '+a.details.querySelector('.body').textContent).includes(query):category(a.title)===name);
     list.sort((a,b)=>names.indexOf(a.title)-names.indexOf(b.title));
     const parent=theme.parentNode;
     theme.hidden=query?!'тема ленты'.includes(query):name!=='Лента';
     for(const a of areas){a.details.hidden=!list.includes(a);if(a.details.hidden)a.details.open=false}
     for(const a of list){
       parent.append(a.details);
       a.details.open=!!query||a.title===(target||list[0]?.title);
     }
     $('#empty').hidden=!!list.length||!theme.hidden;
     if(target){
       const hit=list.find(a=>a.title===target);
       if(hit)parent.insertBefore(hit.details,list[0].details);
     }
     pane.update(setting(),[]);
   }
   window.scrollTo({top:0,behavior:'instant'});
 }
 input.oninput=()=>{const q=PC.fold(input.value);navigate(current,choice,q)};
 document.addEventListener('keydown',e=>{
   if(e.target===input&&e.key==='Escape'){e.preventDefault();navigate(current,choice);input.blur()}
   if(e.key==='/'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.composedPath().some(n=>n.matches?.('input,textarea,select,[contenteditable=true]'))){
     e.preventDefault();input.focus();input.select();
   }
 });
 function render(){
   hint.hidden=!section||!!base.profiles[section];
   const s=setting();master.setAttribute('aria-checked',String(s.enabled));
   $('#state span').textContent=s.enabled?'Расширение включено':'На паузе';
   for(const [k,b] of fast)b.setAttribute('aria-checked',String(s[k]));
   library.sync(s);pane.update(s,[]);
   for(const o of scope.options)if(o.value)o.textContent=PC.sections[o.value]+(base.profiles[o.value]?' · свои':' · общие');
   const links=$('#favorites div');links.replaceChildren();
   for(const title of s.quickSections){
     const a=areas.find(x=>x.title===title);if(!a)continue;
     const b=button(title,a.symbol,()=>navigate(category(title),title));
     b.append(PC.uiIcon('next'));links.append(b);
   }
   if(!links.childElementCount)links.append(el('p','Откройте любой раздел и нажмите «Закрепить в панели».'));
 }
 let later;
 function save(patch){
   const updated=PC.settings({...base,...patch}),diff={};
   for(const k of Object.keys(patch))if(Object.hasOwn(PC.defaults,k)&&JSON.stringify(updated[k])!==JSON.stringify(base[k]))diff[k]=updated[k];
   if(!Object.keys(diff).length)return;
   base=updated;render();
   store.set(diff).then(()=>{clearTimeout(later);later=setTimeout(refresh,400)}).catch(async()=>{
     base=PC.settings(await store.get(null));render();notify('Изменения не сохранились. Проверьте доступное место в Chrome.');
   });
 }
 function change(patch){
   if(!section||!base.profiles[section]||patch.profiles)return save(patch);
   const scoped={},shared={};
   for(const [k,v] of Object.entries(patch))(PC.profileKeys.includes(k)?scoped:shared)[k]=v;
   if(Object.keys(scoped).length)shared.profiles={...base.profiles,[section]:{...base.profiles[section],...scoped}};
   save(shared);
 }
 chrome.storage.onChanged.addListener((diff,where)=>{
   if(where!=='local')return;
   const patch={};
   for(const [k,v] of Object.entries(diff))if(Object.hasOwn(PC.defaults,k)&&JSON.stringify(base[k])!==JSON.stringify(v.newValue))patch[k]=v.newValue;
   if(Object.keys(patch).length){base=PC.settings({...base,...patch});render();refresh()}
 });
 function display(stats,where){
   const {total,hidden,counts,notes}=stats||{total:0,hidden:0,counts:[],notes:[]};
   $('#where').textContent=where;
   const metrics=$('#metrics'),graph=$('#graph'),advice=$('#advice');metrics.replaceChildren();graph.replaceChildren();advice.replaceChildren();
   const format=n=>stats?n.toLocaleString('ru-RU'):'—';
   for(const [label,n] of [['Загружено',total],['Скрыто и свёрнуто',hidden],['Осталось',Math.max(0,total-hidden)]]){
     const d=el('div');d.append(el('span',label),el('strong',format(n)));metrics.append(d);
   }
   if(total){
     const percent=Math.max(0,Math.round((total-hidden)*100/total))+'%',ring=el('div','','ring');
     ring.style.setProperty('--ratio',percent);ring.title='Осталось в ленте · '+percent;ring.append(el('b',percent));metrics.append(ring);
   }
   for(const [label,n] of counts.slice(0,5)){
     const row=el('div','','data'),track=el('b'),bar=el('i');
     bar.style.width=Math.min(100,n*100/Math.max(1,counts[0][1]))+'%';track.append(bar);
     row.append(el('span',label),el('strong',format(n)),track);graph.append(row);
   }
   if(!counts.length)graph.append(el('p',stats?'Пока нет срабатываний.':'Нажмите «Центр» в панели на Пикабу, чтобы увидеть статистику открытой ленты.'));
   for(const text of notes)advice.append(el('p',text));
   if(!notes.length)advice.append(el('p','Чтобы проверить совпадения и пересечения, откройте центр со страницы ленты.'));
 }
 async function refresh(){
   const seq=++version;
   const reportOpen=diagnostics.details.open&&!area.hidden;
   const reply=await send({type:'pc-overview',report:reportOpen});
   if(seq!==version)return;
   source=reply;
   if(seq===1&&source?.section&&base.profiles[source.section]){section=source.section;scope.value=section;render()}
   if(reply?.stats){
     display(reply.stats,'Открытая лента'+(PC.sections[reply.section]?' · '+PC.sections[reply.section]:''));
   }else{
     const s=await store.get('pc-daily'),d=s['pc-daily'];
     if(base.localStats&&d?.date===new Date().toLocaleDateString('sv-SE')){
       display({total:d.seen,hidden:d.filtered,counts:Object.entries(d.rules).map(([k,v])=>[PC.ruleNames[k]||k,v]).sort((a,b)=>b[1]-a[1]),notes:[]},'Сегодня · все вкладки');
     }else display(null,'Лента не подключена');
   }
   const report=shadow.querySelector('.pc-report');
   if(report)report.textContent=source?.report||'Откройте центр из панели на Пикабу, чтобы проверить вкладку.';
 }
 $('#refresh').prepend(PC.uiIcon('reset'));$('#refresh').onclick=refresh;
 $('#tune').onclick=()=>navigate('Фильтры','Действия фильтров');
 const diagnostics=areas.find(x=>x.title==='Скорость и диагностика');
 diagnostics.details.addEventListener('toggle',()=>{if(diagnostics.details.open)refresh()});
 diagnostics.details.querySelector('.pc-diagnostic-actions button').addEventListener('click',refresh);
 window.addEventListener('focus',refresh);
 render();navigate(location.hash==='#media'?'Медиа':'Обзор');await refresh();
})();
