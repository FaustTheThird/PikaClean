// Only inspect reaction controls belonging to this story. Keep the original
// emoji, the site's counters, event targets and accessible names intact.
(() => {
  'use strict';
  const reactionTypes=[
    ['tree','🎄','💩','Ёлка','christmas tree','ёлочка'],
    ['skull','💀','🤡','Череп'],
    ['dove','🕊️','🐓','Голубь','dove of peace'],
    ['party','🎉','🤮','Хлопушка','party popper','tada'],
    ['robot','🤖','','Робот','robot face'],
    ['accordion','🪗','','Баян','bayan','аккордеон'],
    ['hundred','💯','','Сто баллов','hundred points'],
    ['fire','🔥','','Огонь'],
    ['like','👍','','Палец вверх','thumbs up'],
    ['heart','❤️','','Сердце','red heart'],
    ['laugh','😂','','Смех','joy','face with tears of joy'],
    ['angry','😡','','Злость','pouting face'],
    ['rage','🤬','','Ярость'],['facepalm','🤦','','Рука-лицо'],['applause','👏','','Аплодисменты'],
    ['thinking','🤔','','Раздумье'],['sad','😢','','Грусть'],['angel','😇','','Ангел'],
    ['omg','😱','','Испуг'],['popcorn','🍿','','Попкорн'],['stoneface','🗿','','Моаи'],
    ['strawberry','🍓','','Клубника'],['praying','🙏','','Спасибо'],['tears','🥹','','Слёзы'],
    ['smile','😄','','Улыбка'],['cute','🥰','','Умиление'],['ok','👌','','ОК'],['wtf','😳','','Удивление'],
    ['many','💯+','','Сто пятьсот']
  ];
  const names=new Map(),swaps=new Map();
  const strip=s=>s.replace(/[\ufe0e\ufe0f]/gu,'');
  const nameOf=s=>strip(s).toLowerCase().replace(/ё/gu,'е').replace(/[_-]/gu,' ').replace(/^:|:$/gu,'');
  for(const [key,emoji,alt,label,...aliases] of reactionTypes) {
    for(const name of [key,emoji,label,...aliases]) names.set(nameOf(name),key);
    if(alt) swaps.set(key,alt);
  }
  const pictograph=/(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)/gu;
  const oneEmoji=new RegExp('^'+pictograph.source+'$','u');
  function reactionKey(value) {
    if(typeof value!=='string' || value.length>64) return '';
    const text=value.trim();
    return names.get(nameOf(text)) || (oneEmoji.test(text)?strip(text):'');
  }
  // Some widgets use Unicode code points in image names or SVG fragment IDs.
  function assetKey(value) {
    if(!value || value.length>512) return '';
    const name=value.split('?')[0].split(/[/#]/).pop()
      .replace(/\.(?:png|webp|svg|gif)$/i,'').replace(/^(?:emoji[-_]|u\+)/i,'');
    if(!/^[a-f\d]{4,6}(?:[-_][a-f\d]{4,6})*$/i.test(name)) return reactionKey(name);
    const points=name.split(/[-_]/).map(code=>parseInt(code,16));
    return points.every(n=>n<=0x10ffff)?reactionKey(String.fromCodePoint(...points)):'';
  }
  const ids=['data-emoji','data-reaction','data-emoji-code','data-emoji-id','data-emoji-name','data-reaction-type'];
  const reactionAttributes=[...ids,'alt','data-count','data-reaction-count'];
  const attributes=ids.map(attr=>'['+attr+']').join(',');
  const hooks=attributes+
    ',[class*="reaction" i],[class*="emoji" i],[class*="emotion" i],[data-role*="reaction" i],[data-role*="emoji" i]';
  const controls='button,[role="button"],'+hooks+',:is('+hooks+') > *';
  const inside=hooks+',.story__footer,.story__content-wrapper,.story__main';
  const exclude='[data-pc-ui],.comment,.comments,[class*="comment__"],.story__content-inner,.story-block,'+
    '.story__title,.story__tags,.story__header,.story__left,.story__author-panel,.story__user,'+
    '.story__rating-block,blockquote,code,pre,form,[contenteditable=true],'+
    '[hidden],[role=menu],[role=listbox],[role=dialog],[role=tooltip],[popover],.popup,'+
    '[class*="picker" i],[class*="popover" i],[class*="dropdown" i],[class*="tooltip" i]';
  const icons='img,svg,i,[role="img"],[class*="icon" i],[class*="emoji" i],'+attributes;
  function labelKey(value) {
    if(!value || value.length>120) return '';
    const hits=value.match(pictograph);
    if(hits) return hits.length===1?reactionKey(hits[0]):'';
    const label=value.replace(/^(?:реакци[яю]|reaction)\s*[:—-]?\s*/iu,'')
      .replace(/[\s.,:·—-]+\d[\d\s]*(?:раз[а]?|человек|пользовател(?:я|ей))?\s*$/iu,'')
      .replace(/^["«]|["»]$/gu,'');
    return reactionKey(label);
  }
  function metadata(el) {
    for(const attr of ids) {
      const value=el.getAttribute(attr);
      if(value) {
        const key=reactionKey(value)||assetKey(value);
        if(key) return key;
      }
    }
    for(const attr of ['alt','aria-label','title','data-hint','data-title']) {
      const key=labelKey(el.getAttribute(attr));
      if(key) return key;
    }
    if(el.localName==='img') return assetKey(el.getAttribute('src'));
    if(el.localName==='svg') {
      const use=el.querySelector('use');
      return assetKey(use?.getAttribute('href')||use?.getAttribute('xlink:href'));
    }
    return '';
  }
  function counter(el,text) {
    // Do not infer an exact number from rounded displays such as "1.2K".
    for(const value of [el.getAttribute('data-reaction-count'),el.getAttribute('data-count'),text]) {
      const n=PC.num(value);
      if(n!==null && n>=0) return n;
    }
    const label=el.getAttribute('aria-label')||el.getAttribute('title')||'';
    if(labelKey(label)&&!/\d\s*(?:[kкмm]|тыс\.?)\s*$/iu.test(label)) {
      const match=label.replace(pictograph,'').match(/^[^\d]*?(\d[\d\s]*)(?:[^\d.,]|$)[^\d]*$/u);
      if(match) return PC.num(match[1]);
    }
    return null;
  }
  function chip(el) {
    const text=el.textContent.trim();
    if(text.length>96) return;
    const hits=text.match(pictograph);
    if(hits?.length>1) return;
    const value=counter(el,hits?text.replace(hits[0],''):text);
    if(value===null) return;
    if(hits) {
      const node=[el,...el.querySelectorAll('span,i,b,div')].find(n=>
        [...n.childNodes].some(c=>c.nodeType===3 && c.data.includes(hits[0])));
      if(!node || node.closest(exclude)) return;
      const attr=node.childElementCount?'leading':'text';
      return {key:reactionKey(hits[0]),value,node,attr,original:hits[0]};
    }
    const icon=el.querySelector(icons);
    const node=icon?.querySelector('img,svg')||icon;
    const hint=el.querySelector('[aria-label],[title]');
    const key=(node&&metadata(node))||(icon && node!==icon && metadata(icon))||metadata(el)||(hint&&metadata(hint));
    if(!key || node?.closest(exclude)) return;
    return {key,value,node,attr:'icon'};
  }
  // Retain targets only for the lifetime of the card snapshot. No second
  // walk of the reaction bar on a settings change or a new author rating.
  const targets=new WeakMap(),reports=new WeakMap();
  // Observed in the public feed. IDs are a fallback for an SVG sprite
  // which has not mounted yet. The icon name wins if Pikabu changes an ID.
  const pikabuIcons={
    1:['laugh','smile'],2:['angel'],3:['omg'],4:['sad'],5:['angry'],6:['100','hundred'],
    7:['applause'],10:['cute'],11:['dove'],12:['facepalm'],13:['fire'],15:['heartlike','heart'],
    16:['lol','laugh'],22:['popcorn'],23:['stoneface'],24:['strawberry'],25:['wtf'],
    27:['skull'],28:['holding-tears','tears'],29:['praying'],33:['rage'],34:['party'],
    35:['christmastree','tree'],36:['thinking'],39:['accordion'],41:['100500','many'],42:['ok'],43:['ai','robot']
  };
  const sprite=new Map(Object.values(pikabuIcons).map(([name,key])=>[name,key||name]));
  const nativeSelector='.story__emotions .emotions > button.emotion-btn[data-id],.story__emotions > button.emotion-btn[data-id]';
  function nativeCounts(story,counts,decorations){
    const buttons=story.querySelectorAll(nativeSelector);
    if(!buttons.length)return false;
    const report={buttons:0,unknown:0,missing:0,collapsed:0,substitutions:0};
    for(const b of buttons){
      if(b.matches('.emotion-btn_like,.emotion-btn_donated,.emotion-btn_add,.emotion-btn_expand')||
         b.closest(exclude)||b.closest('article')!==story)continue;
      const id=b.dataset.id;
      if(!/^\d{1,6}$/.test(id))continue;
      report.buttons++;
      const svg=b.querySelector('svg'),use=svg?.querySelector('use');
      const icon=(use?.getAttribute('xlink:href')||use?.getAttribute('href')||svg?.getAttribute('class')||'')
        .match(/icon--ui-kit__([\w-]+?)_(?:xs|s|m|l|xl)\b/)?.[1];
      const known=pikabuIcons[id];
      const key=(icon&&sprite.get(icon))||(known&&(known[1]||known[0]))||'pkb-'+id;
      if(key.startsWith('pkb-'))report.unknown++;
      if(b.classList.contains('emotion-btn_collapsed'))report.collapsed++;
      const count=PC.num(b.dataset.count)??PC.num(b.querySelector('.emotion-btn__count')?.textContent);
      if(count!==null&&count>=0)counts[key]=Math.max(counts[key]||0,count);
      else report.missing++;
      if(svg&&swaps.has(key)){decorations.push([b,'native',swaps.get(key)]);report.substitutions++}
    }
    reports.set(counts,report);
    return !!report.buttons;
  }
  function reactionInfo(counts){return reports.get(counts)||null}
  function readReactions(story,enabled) {
    const counts={},decorations=[],seen=new Set();
    const elements=nativeCounts(story,counts,decorations)?[]:story.querySelectorAll(controls);
    // Descend from the most specific chip. Never join separate chips to
    // manufacture a count, and never sum desktop/mobile copies of a bar.
    for(let i=elements.length-1;i>=0;i--) {
      const el=elements[i];
      // Icons and counter spans often have the same BEM class prefix as
      // the button. Parse these once, together, at the button boundary.
      if(el.localName!=='button' && el.parentElement?.closest('button,[role=button]')) continue;
      if(!el.childElementCount&&!el.hasAttribute('data-count')&&!el.hasAttribute('data-reaction-count') &&
        !/\d/.test(el.textContent) && !/\d/.test(el.getAttribute('aria-label')||el.title))continue;
      if(seen.has(el)||el.closest(exclude)||el.closest('article')!==story) continue;
      if(!el.closest(inside)||el.matches('[aria-hidden=true]')) continue;
      if(el.localName!=='button' && el.querySelector('button,[role=button],'+exclude)) continue;
      const item=chip(el);
      if(!item?.key) continue;
      const {key,value,node,attr,original}=item;
      for(let p=el.parentElement;p && p!==story;p=p.parentElement) seen.add(p);
      counts[key]=Math.max(counts[key]||0,value);
      const alt=swaps.get(key);
      if(!alt || !node) continue;
      if(attr==='icon') {
        if(!node.parentElement) continue;
        decorations.push([node,'origin',''],[node.parentElement,'overlay',alt]);
      } else decorations.push([node,attr,attr==='text'?node.textContent.replace(original,alt):alt]);
    }
    if(decorations.length) targets.set(counts,decorations);
    if(typeof enabled==='boolean') decorateReactions(story,enabled,counts);
    return counts;
  }
  const applied=new WeakMap(),prefix='data-pc-reaction-';
  function decorateReactions(story,enabled,counts) {
    const next=enabled?targets.get(counts||readReactions(story)):null;
    const previous=applied.get(story);
    if(previous===next) return;
    if(previous) for(const [node,attr] of previous) {
      if(!next?.some(([n,a])=>n===node && a===attr)) node.removeAttribute(prefix+attr);
    }
    if(!next) {applied.delete(story);return}
    for(const [node,attr,value] of next) {
      if(node.getAttribute(prefix+attr)!==value) node.setAttribute(prefix+attr,value);
    }
    applied.set(story,next);
  }
  Object.assign(PC,{reactionKey,readReactions,decorateReactions,reactionAttributes,reactionInfo,
    reactionTypes:reactionTypes.map(([key,emoji,alt,label])=>({key,emoji,alt,label}))});
})();
