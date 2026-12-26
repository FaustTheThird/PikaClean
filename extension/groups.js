// Sum distinct reaction types on the same post. Native data-count wins over
// the visible abbreviation. The "more" button is never a reaction.
(() => {
  'use strict';
  const icon=k=>PC.reactionTypes.find(t=>t.key===k)?.emoji||k;
  const groupId=g=>[g.kind,g.keys.join(','),g.n,g.min].join('/');
  const groupLabel=g=>g.keys.map(icon).join(' + ')+' > '+g.n+(g.kind==='percent'?'%':'')+(g.min?' · от '+g.min+' всего':'');
  function cleanReactionGroups(raw){
    const map=new Map();
    for(const g of Array.isArray(raw)?raw:[]){
      if(!['sum','percent'].includes(g?.kind)||!Array.isArray(g.keys))continue;
      const keys=[...new Set(g.keys.map(PC.reactionKey).filter(Boolean))].sort();
      const n=PC.num(g.n),min=PC.num(g.min??0);
      if(!keys.length||keys.length>12||keys.join(',').length>540||n==null||n<0||min==null||min<0||
        (g.kind==='percent'&&n>=100))continue;
      const group={kind:g.kind,keys,n,min};
      map.set(groupId(group),group);
      if(map.size>=40)break;
    }
    return [...map.values()];
  }
  function groupResult(g,counts){
    const total=Object.values(counts||{}).reduce((a,b)=>a+b,0);
    const sum=g.keys.reduce((n,k)=>n+(counts?.[k]||0),0);
    const percent=g.kind==='percent';
    const value=percent&&total?(sum/total*100).toLocaleString('ru-RU',{maximumFractionDigits:2})+'%':String(sum);
    if(!total)return {met:false,detail:'нет точных счётчиков'};
    if(percent&&PC.reactionInfo(counts)?.missing)return {met:false,detail:'нет части чисел для процента'};
    if(total<g.min)return {met:false,detail:'всего '+total+' из '+g.min+' необходимых'};
    return {met:percent?sum*100>g.n*total:sum>g.n,detail:percent?value+' ('+sum+' из '+total+')':sum+' из '+total};
  }
  function evaluateGroups(s,counts,put){
    for(const g of s.reactionGroups){
      const {met,detail}=groupResult(g,counts);
      if(met)put('reactionGroups:'+groupId(g),'Реакции · '+groupLabel(g)+' · '+detail);
    }
  }
  function mountGroups({node,button,section,change,getSettings,sync,preview},after){
    const {details,body,total}=section('Суммы и проценты','ratings');
    after.after(details);
    const tip=t=>node('p','hint',t);
    const bar=node('div','pc-choice'),grid=node('div','pc-select'),form=node('form','composer pc-form');
    const chosen=new Set(['skull','party','tree']),buttons=new Map();
    let kind='percent';
    const pair=(v,t)=>button('',t,()=>{
      if(v===kind)return;
      kind=v;threshold.value=v==='sum'?'10':'50';refresh();
    });
    const sum=pair('sum','Сумма'),percent=pair('percent','Доля, %');
    bar.append(sum,percent);
    function refresh(){
      sum.setAttribute('aria-pressed',String(kind==='sum'));
      percent.setAttribute('aria-pressed',String(kind==='percent'));
      label.textContent=kind==='sum'?'Сумма больше':'Доля больше, %';
      for(const [k,b] of buttons)b.setAttribute('aria-pressed',String(chosen.has(k)));
      status.hidden=true;
    }
    for(const t of PC.reactionTypes.slice(0,6)){
      const b=button('',t.emoji+' '+(t.alt?'→ '+t.alt:t.label),()=>{
        if(chosen.has(t.key))chosen.delete(t.key);else chosen.add(t.key);
        refresh();
      });
      b.setAttribute('aria-label',t.label);grid.append(b);buttons.set(t.key,b);
    }
    const threshold=node('input','entry'),minimum=node('input','entry'),other=node('input','entry');
    threshold.id='pc-group-n';threshold.value='50';minimum.id='pc-group-min';minimum.value='10';
    threshold.inputMode=minimum.inputMode='numeric';
    threshold.setAttribute('aria-label','Порог группы');minimum.setAttribute('aria-label','Минимум всех реакций');
    other.placeholder='Ещё эмодзи через пробел';other.setAttribute('aria-label',other.placeholder);other.maxLength=180;
    const label=node('label'),minLabel=node('label','','Минимум всех реакций');
    label.htmlFor=threshold.id;minLabel.htmlFor=minimum.id;
    const status=node('p','status'),actions=node('div','row'),list=node('ul');
    status.setAttribute('role','status');
    function draft(save){
      const extra=other.value.trim().split(/\s+/).filter(Boolean).map(v=>PC.reactionTypes.find(t=>t.alt===v)?.key||PC.reactionKey(v));
      const [rule]=cleanReactionGroups([{kind,keys:[...chosen,...extra],n:threshold.value,min:minimum.value.trim()||'0'}]);
      status.hidden=false;
      if(!rule||extra.includes('')){
        status.textContent='Выберите 1–12 реакций и целый порог от 0. Для доли допустимо до 99%.';
        return;
      }
      const s=getSettings(),key=groupId(rule);
      if(s.reactionGroups.some(r=>groupId(r)===key)){status.textContent='Такое правило уже есть.';return}
      if(s.reactionGroups.length>=40){status.textContent='Сохранено уже 40 правил.';return}
      const patch={reactionGroups:[...s.reactionGroups,rule]};
      if(!save){status.textContent=preview(patch,'reactionGroups:'+key);return}
      change(patch);status.hidden=false;status.textContent='Добавлено · '+groupLabel(rule);
    }
    actions.append(button('link','Проверить в ленте',()=>draft(false)),button('link','Добавить',()=>draft(true)));
    form.onsubmit=ev=>{ev.preventDefault();draft(true)};
    form.oninput=()=>{status.hidden=true};
    form.append(grid,other,bar,label,threshold,minLabel,minimum,tip('Учитываются и реакции под кнопкой «Ещё». При равенстве порогу пост остаётся.'),actions,status);
    body.append(tip('Отметьте несколько значков. Можно сравнить их сумму или долю от всех реакций поста.'),form,list);
    function render(){
      const s=getSettings();
      total.hidden=!s.reactionGroups.length;total.textContent=String(s.reactionGroups.length);
      if(!details.open)return;
      list.replaceChildren(...s.reactionGroups.map(g=>{
        const row=node('li','row item');
        const id=groupId(g);
        const del=button('link','Удалить',()=>{
          const now=getSettings(),key='reactionGroups:'+id,ruleActions={...now.ruleActions},trials={...now.trials};
          delete ruleActions[key];delete trials[key];
          change({reactionGroups:now.reactionGroups.filter(r=>groupId(r)!==id),ruleActions,trials});
        });
        row.append(node('span','',groupLabel(g)),del);return row;
      }));
    }
    details.ontoggle=render;sync.push(render);refresh();
  }
  Object.assign(PC,{groupId,groupLabel,groupResult,cleanReactionGroups,evaluateGroups,mountGroups,reactionIcon:icon});
})();
