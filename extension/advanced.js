// Drafts stay in the panel. Only «Добавить» writes a rule to the active profile.
(() => {
  'use strict';
  PC.mountAdvanced = function ({section,button,node,sync,change,getSettings,toggle,preview}) {
    function select(name,label,options) {
      const field=node('select');
      field.name=name;
      field.setAttribute('aria-label',label);
      for (const [value,title] of options) {
        const item=node('option','',title);
        item.value=value;
        field.append(item);
      }
      return field;
    }
    function input(label,example) {
      const field=node('input','entry');
      field.setAttribute('aria-label',label);
      field.placeholder=example;
      field.autocomplete='off';
      field.spellcheck=false;
      return field;
    }
    function removeButton(label,run) {
      const remove=button('icon-button','',run);
      remove.title=label;
      remove.setAttribute('aria-label',label);
      remove.append(PC.uiIcon('close'));
      return remove;
    }
    const formats=section('Форматы и лимиты','filters');
    formats.body.append(
      toggle('shortVideo','Короткие видео'),
      toggle('verticalVideo','Вертикальные видео'),
      toggle('polls','Опросы'),
      node('p','hint','Короткие видео определяются по отметке Пикабу или длительности до минуты.'),
      node('h3','','Сколько постов оставлять из каждых 20')
    );
    const limits=[['','Без лимита'],...Array.from({length:20},(_,i)=>[i+1,String(i+1)])];
    for (const [key,label] of [['authorLimit','От автора'],['communityLimit','От сообщества']]) {
      const row=node('label','row item',label);
      const field=select(key,label,limits);
      field.addEventListener('change',()=>change({[key]:Number(field.value)||null}));
      row.append(field);
      formats.body.append(row);
      sync.push(()=>{field.value=getSettings()[key]??''});
    }

    function editor(group,key,label,describe,read,reset) {
      const {details,body,total}=group;
      const form=node('form','composer');
      form.setAttribute('aria-label',label);
      const fields=node('div');
      const actions=node('div','row');
      const status=node('p','status');
      status.style.whiteSpace='pre-line';
      status.setAttribute('role','status');
      status.hidden=true;
      const rows=node('ul');
      rows.setAttribute('aria-label',label);
      const check=button('link','Проверить в ленте',()=>run(false));
      const add=node('button','link','Добавить');
      add.type='submit';
      actions.append(check,add);
      form.append(fields,actions,status);
      body.append(form,rows);
      function clear() {
        status.hidden=true;
        for(const el of fields.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
      }
      function run(save) {
        clear();
        const result=read(getSettings()[key]);
        if (result.error) {
          status.className='error';
          status.textContent=result.error;
          status.hidden=false;
          result.field.setAttribute('aria-invalid','true');
          result.field.focus();
        } else if (save) {
          change({[key]:result.items});
          reset();
        } else {
          status.className='status';
          status.textContent=preview({[key]:result.items},key+':'+result.id);
          status.hidden=false;
          // Keep the result in view without scrolling the feed behind the panel.
          const surface=form.closest('.surface');
          const delta=status.getBoundingClientRect().bottom+12-surface.getBoundingClientRect().bottom;
          if (delta>0) surface.scrollTop+=delta;
        }
      }
      form.addEventListener('submit',e=>{e.preventDefault();run(true)});
      form.addEventListener('input',clear);
      let previous='';
      function render() {
        const items=getSettings()[key];
        total.hidden=!items.length;
        total.textContent=items.length;
        if (!details.open) return;
        const current=JSON.stringify(items);
        if(current===previous) return;
        previous=current;
        clear();
        rows.replaceChildren(...items.map((item,index)=>{
          const row=node('li','row item');
          const text=describe(item);
          row.append(node('span','',text),removeButton('Удалить «'+text+'»',()=>{
            change({[key]:getSettings()[key].filter((_,i)=>i!==index)});
            (rows.children[Math.min(index,rows.children.length-1)]?.lastChild||fields.querySelector('input,select')).focus();
          }));
          return row;
        }));
      }
      details.addEventListener('toggle',render);
      sync.push(render);
      return {fields,clear};
    }

    const sites=section('Ссылки на сайты','search');
    const site=input('Домен сайта','example.org');
    const subs=button('switch','Включая поддомены',()=>{
      subs.setAttribute('aria-checked',String(subs.getAttribute('aria-checked')!=='true'));
      domains.clear();
    });
    subs.setAttribute('role','switch');
    subs.setAttribute('aria-checked','false');
    subs.append(node('span','track'));
    function readDomain(items) {
      let value=PC.clean(site.value);
      if (/^https?:\/\//i.test(value)) {
        try {
          const url=new URL(value);
          if (!url.username&&!url.password) value=url.hostname;
        } catch { /* PC.domain rejects malformed URLs. */ }
      }
      const host=PC.domain(value);
      if (!host||/(^|\.)pikabu\.ru$/.test(host))
        return {field:site,error:'Введите домен внешнего сайта или ссылку на него.'};
      const rule={host,subs:subs.getAttribute('aria-checked')==='true'};
      const old=items.find(v=>v.host===host);
      if (old?.subs===rule.subs) return {field:site,error:'Этот домен уже в списке.'};
      if (!old&&items.length>=100) return {field:site,error:'Уже добавлено 100 доменов. Удалите один, чтобы добавить новый.'};
      return {id:host,items:[...items.filter(v=>v.host!==host),rule]};
    }
    sites.body.append(node('p','hint','Ищем ссылки в тексте поста. Можно вставить адрес целиком. Сохранится только домен.'));
    const domains=editor(sites,'domains','Ссылки на сайты',v=>v.host+(v.subs?' и поддомены':''),readDomain,()=>{
      site.value='';
      subs.setAttribute('aria-checked','false');
      site.focus();
    });
    domains.fields.append(site,subs);

    const group=section('Сочетания условий','templates');
    group.body.append(node('p','hint','Должны совпасть все условия. Исключение действует только внутри этого правила. Выключите отдельный фильтр, если он скрывает те же посты.'));
    const parts=[],conditions=Object.entries(PC.conditions);
    const addCondition=button('link','+ Условие',()=>append(false));
    const addException=button('link','+ Исключение',()=>append(true));
    const extra=node('div','row');
    extra.append(addCondition,addException);
    const all=node('div'),except=node('div');
    function refresh() {
      const required=parts.filter(p=>!p.exception);
      required.forEach(({select},i)=>select.setAttribute('aria-label','Условие '+(i+1)));
      addCondition.hidden=required.length>=3;
      addException.hidden=parts.some(p=>p.exception);
      extra.hidden=addCondition.hidden&&addException.hidden;
      combos.clear();
    }
    function append(exception,focus=true) {
      const label=exception?'Исключение':'Условие';
      const wrap=node('div');
      const row=node('div','row');
      const options=select('condition',label,[['','Выберите условие'],...conditions]);
      options.style.maxWidth='100%';
      options.style.width='100%';
      const field=input('Значение условия','');
      field.hidden=true;
      const part={select:options,field,exception};
      row.append(options);
      if (parts.length) {
        row.append(removeButton(exception?'Убрать исключение':'Убрать условие',()=>{
          parts.splice(parts.indexOf(part),1);
          wrap.remove();
          refresh();
          (exception?addException:addCondition).focus();
        }));
      }
      options.addEventListener('change',()=>{
        const kind=options.value;
        const number=kind.endsWith('Below');
        field.value='';
        field.hidden=!number&&kind!=='text'&&kind!=='tag';
        field.inputMode=number?'numeric':'text';
        field.placeholder=number?'Целое число':kind==='tag'?'Название тега':'Слово или фраза';
        field.setAttribute('aria-label',label+' · '+(PC.conditions[kind]||'значение'));
      });
      field.style.marginBottom='8px';
      if (exception) wrap.append(node('h3','','Исключение'));
      wrap.append(row,field);
      if (exception) except.append(wrap); else all.append(wrap);
      parts.push(part);
      refresh();
      if (focus) options.focus();
    }
    function readCombo(items) {
      const draft={all:[]};
      const seen=new Set();
      for(const {select,field,exception} of parts) {
        const kind=select.value;
        if (!kind) return {field:select,error:'Выберите условие.'};
        const value=PC.clean(field.value);
        if (kind.endsWith('Below')&&PC.num(value)===null) return {field,error:'Для рейтинга нужно целое число.'};
        if ((kind==='tag'||kind==='text')&&(!value||value.length>140))
          return {field,error:'Введите от 1 до 140 символов.'};
        const condition={kind,value};
        const id=kind+':'+(kind.endsWith('Below')?PC.num(value):PC.fold(value));
        if (seen.has(id)) return {field:select,error:'Это условие уже выбрано.'};
        seen.add(id);
        if (exception) draft.except=condition; else draft.all.push(condition);
      }
      const rule=PC.cleanCombo(draft);
      const id=PC.comboLabel(rule);
      if (items.some(c=>PC.fold(PC.comboLabel(c))===PC.fold(id))) return {field:parts[0].select,error:'Такое сочетание уже есть.'};
      if (items.length>=40) return {field:parts[0].select,error:'Уже есть 40 сочетаний. Удалите одно, чтобы добавить новое.'};
      return {id,items:[...items,rule]};
    }
    const combos=editor(group,'combos','Сочетания условий',PC.comboLabel,readCombo,()=>{
      all.replaceChildren();
      except.replaceChildren();
      parts.length=0;
      append(false);
    });
    combos.fields.append(all,except,extra);
    append(false,false);
  };
})();
