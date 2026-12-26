// A backup contains only validated preferences. Reading history stays on
// this device even on a full replace or when undoing an import.
(() => {
  'use strict';
  const record=value=>value!==null && typeof value==='object' && !Array.isArray(value);
  function same(a,b) {
    if(a===b) return true;
    if(Array.isArray(a)) return Array.isArray(b) && a.length===b.length && a.every((v,i)=>same(v,b[i]));
    if(!record(a)||!record(b)) return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
  }
  function preferences(settings) {
    const {readUntil,readLater,authorNotes,trials,...out}=PC.settings(settings);
    return out;
  }
  const exportData=settings=>({app:'PikaClean',version:1,settings:preferences(settings)});
  function parse(text) {
    const data=JSON.parse(text);
    if(!record(data)||data.app!=='PikaClean'||data.version!==1||!record(data.settings)||Object.keys(data).length!==3)
      throw new Error('format');
    const raw=data.settings;
    // Expired temporary bans are harmless in an old, otherwise valid backup.
    if(Array.isArray(raw.snoozed))
      raw.snoozed=raw.snoozed.filter(v=>!Number.isSafeInteger(v?.until)||v.until>Date.now());
    const clean=preferences(raw);
    // Fill only the fields introduced since the original 2.0 schema.
    const additions=[...Object.keys(PC.smartDefaults||{}),...Object.keys(PC.reputationDefaults||{}),...Object.keys(PC.v4Defaults||{}),...Object.keys(PC.criteriaDefaults),...Object.keys(PC.readerValidators),...Object.keys(PC.libraryDefaults).filter(k=>k!=='authorNotes'&&k!=='readLater'),
      'readerKeys','pauseVideos','blindVote','reactionGroups','fastFeed','localStats'];
    for(const k of additions)if(!Object.hasOwn(raw,k))raw[k]=clean[k];
    if(record(raw.profiles))for(const [id,p] of Object.entries(raw.profiles))
      if(record(p)&&Object.hasOwn(clean.profiles,id))for(const k of additions)
        if(!Object.hasOwn(p,k)&&Object.hasOwn(clean.profiles[id],k))p[k]=clean.profiles[id][k];
    // Reject the whole file if validation coerced a value, dropped a rule,
    // injected a default, or stripped an unrecognised key, including nested CSS.
    if(!same(clean,raw)) throw new Error('invalid');
    return clean;
  }
  function itemKey(key,v) {
    if(key==='tagExceptions')return v.id+':'+PC.fold(v.tag);
    if(key==='reactionGroups')return PC.groupId(v);
    if(typeof v==='string') return PC.fold(v);
    if(key==='domains') return v.host;
    if(key==='combos') return PC.comboLabel(v);
    if(key==='snoozed') return v.type+':'+v.id;
    return v.id;
  }
  function merge(before,incoming) {
    const out={...before};
    for(const [key,value] of Object.entries(incoming)) {
      if(key==='profiles') {
        out.profiles={...before.profiles};
        for(const [section,profile] of Object.entries(value)) {
          const old=before.profiles[section];
          out.profiles[section]=old?merge(old,profile):profile;
        }
      } else if(Array.isArray(value)) {
        const entries=new Map(before[key].map(v=>[itemKey(key,v),v]));
        const opposite=key==='blockedAuthors'?before.allowedAuthors:key==='allowedAuthors'?before.blockedAuthors:null;
        for(const item of value) {
          if(opposite && PC.matchesAuthor(opposite,item)) continue;
          const id=itemKey(key,item);
          if(!entries.has(id)) entries.set(id,item);
        }
        out[key]=[...entries.values()];
      } else if(record(value)) out[key]={...value,...before[key]};
    }
    return out;
  }
  const names={
    enabled:'PikaClean',theme:'Тема',autoHover:'Автозагрузка рейтингов',alternateEmoji:'Альтернативные эмодзи',
    sidebarGames:'Игры в боковой панели',games:'Игры в ленте',donations:'Донаты',oneTap:'Вход Яндекса',
    festive:'Украшения',hideComments:'Комментарии',elementRules:'Виджеты',allowedAuthors:'Разрешённые авторы',
    profiles:'Разделы',phraseOptions:'Условия фраз',ruleActions:'Действия правил',returnPosition:'Возврат к посту',
    protectReading:'Сохранение места чтения',authorMin:'Рейтинг автора от',authorMax:'Рейтинг автора до',
    postMin:'Рейтинг поста от',postMax:'Рейтинг поста до'
  };
  const display=v=>v==null?'без ограничения':typeof v==='boolean'?(v?'вкл.':'выкл.'):
    ({clean:'PikaClean',minimal:'Минимализм',original:'Как на Пикабу'})[v]??String(v);
  function difference(before,after) {
    const rows=[];
    for(const [key,value] of Object.entries(after)) {
      const old=before[key];
      if(same(old,value)) continue;
      const label=names[key]||PC.ruleNames[key]||key;
      if(!Array.isArray(value) && !record(value)) {
        rows.push(label+' · '+display(old)+' → '+display(value));
        continue;
      }
      const map=items=>new Map(Array.isArray(items)?items.map(v=>[itemKey(key,v),v]):Object.entries(items));
      const prev=map(old),next=map(value);
      let added=0,removed=0,changed=0;
      for(const [id,item] of next) {
        if(!prev.has(id)) added++;
        else if(!same(item,prev.get(id))) changed++;
      }
      for(const id of prev.keys()) if(!next.has(id)) removed++;
      const counts=[];
      if(added) counts.push('+'+added);
      if(removed) counts.push('−'+removed);
      if(changed) counts.push('изменено '+changed);
      rows.push(label+' · '+(counts.join(', ')||'изменится порядок'));
    }
    return rows;
  }

  PC.mountBackup=function mountBackup({section,button,node,sync,getBase,replaceBase,notify}) {
    const {body}=section('Резервная копия','reset');
    let loaded,request=0,preview;
    const file=node('input');
    file.type='file';
    file.accept='.json,application/json';
    file.hidden=true;
    const download=button('link','Скачать JSON',()=>{
      const content=JSON.stringify(exportData(getBase()),null,2);
      const link=node('a');
      link.download='PikaClean.json';
      link.href=URL.createObjectURL(new Blob([content],{type:'application/json'}));
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    });
    const error=node('p','error');
    error.setAttribute('role','alert');
    const controls=node('div','row');
    controls.append(download,button('link','Открыть файл',()=>file.click()));
    const area=node('div');
    const modeRow=node('label','row theme','Импорт');
    const mode=node('select');
    for(const [value,title] of [['merge','Объединить списки'],['replace','Заменить настройки']]) {
      const option=node('option','',title);
      option.value=value;
      mode.append(option);
    }
    modeRow.append(mode);
    const help=node('p','hint'),summary=node('p','status'),diff=node('ul','hint');
    summary.setAttribute('role','status');
    const actions=node('div','row');
    const apply=button('link','Применить',()=>{
      const old=preferences(getBase());
      if(!preview || !same(preview.old,old)) {render();return}
      const updated=preview.next;
      clear();
      replaceBase({...getBase(),...updated});
      notify('Настройки импортированы',()=>{
        if(!same(preferences(getBase()),preferences(updated))) {
          notify('Настройки уже изменились. Отмена недоступна.');
          return;
        }
        replaceBase({...getBase(),...old});
      });
    });
    actions.append(apply,button('link','Отмена',clear));
    area.append(modeRow,help,summary,diff,actions);
    body.append(node('p','hint','В файле будут правила и списки авторов. Заметки, закладки, пробные режимы, статистика, история и кеш рейтингов останутся в браузере.'),
      controls,file,error,area);

    function clear() {
      request++;
      loaded=preview=null;
      area.hidden=error.hidden=true;
      file.value='';
      diff.replaceChildren();
    }
    function render() {
      if(!loaded) return;
      const replace=mode.value==='replace';
      const old=preferences(getBase());
      const incoming=preferences(loaded);
      const next=replace?incoming:merge(old,incoming);
      preview=null;
      help.textContent=replace?'Все настройки и личные списки будут заменены. История чтения сохранится.':
        'Добавятся новые записи, правила и разделы. При совпадении сохранятся ваши значения и переключатели.';
      diff.replaceChildren();
      apply.disabled=true;
      if(!same(next,preferences(next))) {
        summary.textContent='При объединении будет превышен лимит записей. Сократите списки перед импортом.';
        return;
      }
      const rows=difference(old,next);
      summary.textContent=rows.length?'Изменений в настройках · '+rows.length:
        replace?'Все настройки уже совпадают.':'В файле нет новых записей для добавления.';
      if(!rows.length) return;
      diff.append(...rows.map(text=>node('li','',text)));
      preview={old,next};
      apply.disabled=false;
    }
    file.addEventListener('change',async()=>{
      const selected=file.files[0];
      if(!selected) return;
      clear();
      const token=request;
      try {
        if(selected.size>10*1024*1024) throw new Error('size');
        const text=await selected.text();
        if(token!==request) return;
        loaded=parse(text);
        mode.value='merge';
        area.hidden=false;
        render();
        mode.focus();
      } catch {
        if(token!==request) return;
        clear();
        error.textContent='Выберите целую резервную копию PikaClean в формате JSON до 10 МБ.';
        error.hidden=false;
      }
    });
    clear();
    mode.addEventListener('change',render);
    sync.push(render);
  };
})();
