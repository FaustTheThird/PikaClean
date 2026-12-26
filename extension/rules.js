// Shared by the isolated content scripts and the offline tests. No page code.
(() => {
  'use strict';
  const PC = globalThis.PC = {};
  const defaults = {
    enabled: true, theme: 'clean', ads: true, partners: true, neuro: true,
    ai: true, assist: true, illustrations: true, plus: true, games: true, sidebarGames: true,
    hideLowRating: true, blogs: true, donations: true,
    oneTap: true, festive: true, doubleQuestions: true, autoHover: true,
    authorRange: false, postRange: false, hideNoAuthor: false,
    authorMin: null, authorMax: null, postMin: null, postMax: null,
    blockedAuthors: [], allowedAuthors: [], blockedCommunities: [],
    blockedTags: [], endings: ['А у вас?', 'Что думаете?', 'Как считаете?', 'А вы как поступили бы?',
      'Делитесь в комментариях!', 'Напишите в комментариях.'], fragments: []
  };
  const clean = s => String(s ?? '').replace(/[\u200b\u200c\u2060\ufeff\u00ad]/gu,'')
    .replace(/\s+/gu,' ').trim();
  const fold = s => clean(s).toLowerCase().replace(/ё/g,'е');
  const num = raw => {
    const text = clean(raw).replace(/−/g,'-');
    if (!/^[+-]?(?:\d+|\d{1,3}(?: \d{3})+)$/u.test(text)) return null;
    const n = Number(text.replace(/ /g,''));
    return Number.isSafeInteger(n) ? n : null;
  };
  function settings(raw = {}) {
    const out = {};
    for (const [k,v] of Object.entries(defaults)) {
      const value = raw[k];
      if (PC.validators && Object.hasOwn(PC.validators,k)) out[k]=PC.validators[k](value);
      else if (typeof v === 'boolean') out[k] = typeof value === 'boolean' ? value : v;
      else if (k === 'theme') out[k] = ['clean','original','minimal'].includes(value) ? value : v;
      else if (v === null) out[k] = num(value);
      else if (!Array.isArray(v)) out[k]=v;
      else {
        const entities = ['blockedAuthors','allowedAuthors','blockedCommunities'].includes(k);
        const list = new Map();
        for (const item of Array.isArray(value) ? value : v) {
          if (entities) {
            if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 200) continue;
            const entry={id:item.id,name:clean(item.name || item.id).slice(0,100)};
            if(typeof item.path==='string' && /^\/@[^/?#]{1,120}$/u.test(item.path)) entry.path=item.path.toLowerCase();
            list.set(item.id,entry);
          } else if (typeof item === 'string') {
            const text = clean(item).slice(0,140);
            if (text && !list.has(fold(text))) list.set(fold(text),text);
          }
          if (list.size >= (entities ? 2000 : 100)) break;
        }
        out[k]=[...list.values()];
      }
    }
    return out;
  }

  // Look at the final two sentences, never count question marks inside URLs
  // or quoted speech. Only a literal double mark can match a single sentence.
  function questionEnding(body) {
    const s = clean(body).slice(-6000)
      .replace(/(?:https?:\/\/|www\.)\S+/giu,' link ')
      .replace(/«[^»]*»|“[^”]*”|„[^“]*“|"[^"]*"/gu,' цитата ')
      .replace(/[？]/gu,'?')
      .replace(/[ \uFE0F\p{Extended_Pictographic}\p{Emoji_Modifier})\]]+$/gu,'');
    if (/\?{2,}[!…]*$/u.test(s)) return true;
    if (!/\?[!…]*$/u.test(s)) return false;
    const tail = s.replace(/[!?…]+$/u,'');
    const prev = Math.max(...['?','!','.','…'].map(ch=>tail.lastIndexOf(ch)));
    if (prev < 0 || !/[\p{L}\d]/u.test(tail.slice(prev+1))) return false;
    const earlier = tail.slice(0,prev+1);
    if (!/\?[!…]*$/u.test(earlier)) return false;
    return /[\p{L}\d][^.!?…]*[!?…]+$/u.test(earlier);
  }

  // Narrow, affirmative attribution. Technology discussions, generic hashtags,
  // quoted statements and denials are not evidence of generation.
  function attribution(raw) {
    const text = fold(raw).replace(/«[^»]*»|“[^”]*”|"[^"]*"/gu,' ').trim();
    if (!/нейро|ии|ai|gpt|midjourney|suno|stable diffusion|dall|kandinsky/u.test(text)) return false;
    return text.split(/(?<=[.!?？…])\s+/u).some(attributedSentence);
  }
  function attributedSentence(s) {
    if (!/нейро|ии|ai|gpt|midjourney|suno|stable diffusion|dall|kandinsky/u.test(s)) return false;
    if (!s || s.length > 420 || /[?？]|(?:^|[^\p{L}])(?:не|нет|без|если|будто|возможно|якобы|пример|цитата)(?!\p{L})/u.test(s)) return false;
    const object='(?:иллюстраци[яиюй]|изображени[еяй]|картинк[аиу]|рисун(?:ок|ки)|обложк[аиу]|фото|мемы?|текст[аы]?|стать[яию]|пост[аы]?|стих\\p{L}*|видео|ролик[аи]?|анимаци[яию]|аудио|музык[аиу]|песн[яию]|озвучк[аиу]|голос|звук)';
    const tool='(?:нейро(?:сет[ьи]|сетью|сетей|сетями|нк(?:а|и|у|ой))|ии|ai|chatgpt|midjourney|suno|stable diffusion|dall[ -]?e|kandinsky|gpt(?:-\\d+)?)';
    const verb='(?:сгенерирова|нарисова|написа|созда|сдела|озвуче|анимирова)\\p{L}*';
    const atStart='(?:^|[.!;\\n]\\s*)(?:(?:все|эта|этот|только|для|моя|мой|данная|я)\\s+)?';
    const gap='[\\p{L}\\p{N}\\s,()\\-—:]{0,40}';
    return [
      atStart+object+gap+verb+gap+tool+'(?!\\p{L})',
      '^для '+object+' (?:я )?попросил[аи]? '+tool+' (?:написать|создать|нарисовать|сделать|сгенерировать)(?!\\p{L})',
      atStart+object+'\\s*(?:от|—|:|-)\\s*'+tool+'(?!\\p{L})',
      atStart+object+gap+tool+'\\s+'+verb,
      atStart+verb+gap+object+gap+tool+'(?!\\p{L})',
      atStart+tool+'\\s+'+verb+gap+object,
      '^'+verb+'\\s+(?:(?:с помощью|при помощи|в)\\s+)?'+tool+'(?!\\p{L})',
      atStart+tool+'\\s+(?:использовал|применял)\\p{L}*\\s+(?:только )?для (?:создания )?'+object,
      atStart+'(?:использовал|применял)\\p{L}*\\s+'+tool+'\\s+(?:только )?для (?:создания )?'+object
    ].some(pattern=>new RegExp(pattern,'u').test(s));
  }
  const activeRange = (s,k) => s[k+'Range'] && (s[k+'Min']!==null || s[k+'Max']!==null);
  function outside(s,k,score) {
    if (!Number.isSafeInteger(score) || !activeRange(s,k)) return false;
    const lo=s[k+'Min'], hi=s[k+'Max'];
    if (lo!==null && hi!==null && lo>hi) return false;
    return (lo!==null && score<lo) || (hi!==null && score>hi);
  }
  const knownPaths=new Map();
  function rememberAuthor(a) {
    if(!a?.path || !/^\d+$/.test(a.id) || knownPaths.get(a.id)===a.path) return false;
    knownPaths.set(a.id,a.path);
    if(knownPaths.size>2500) knownPaths.delete(knownPaths.keys().next().value);
    return true;
  }
  function sameAuthor(a,b) {
    if(!a?.id||!b?.id) return false;
    if(a.id===b.id) return true;
    if(!a.id.startsWith('/@')&&!b.id.startsWith('/@')) return false;
    const path=x=>x.id.startsWith('/@')?x.id:knownPaths.get(x.id)||x.path;
    return !!path(a)&&path(a)===path(b);
  }
  const matchesAuthor=(list,author)=>list.some(a=>sameAuthor(a,author));
  function compile(s) {
    const ids=k=>new Set(s[k].map(a=>a.id));
    const matches=k=>{
      const set=ids(k);
      return a=>!!a&&(set.has(a.id)||set.has(a.path)||(a.id.startsWith('/@')&&matchesAuthor(s[k],a)));
    };
    const blocked=matches('blockedAuthors'), allowed=matches('allowedAuthors'), communities=ids('blockedCommunities');
    const blockedTags=new Set(s.blockedTags.map(fold));
    const endings=s.endings.map(fold), fragments=s.fragments.map(fold);
    function evaluate(c, rating) {
      const reasons=[];
      const allow=allowed(c.author);
      if (!s.enabled) return {reasons};
      if (s.ads && c.ad) reasons.push('Реклама');
      if (s.partners && c.partner) reasons.push('Партнёрский материал');
      if (s.neuro && c.neuro) reasons.push('Продвижение «Нейро»');
      if (blocked(c.author) && !allow) reasons.push('Автор в чёрном списке');
      if (communities.has(c.community?.id)) reasons.push('Заблокированное сообщество');
      for (const tag of c.tags) {
        if(PC.exceptTag?.(s,c,tag))continue;
        const t=fold(tag);
        if (s.ai && t==='контент нейросетей') reasons.push('Контент нейросетей');
        if (s.assist && t==='при участии ии') reasons.push('При участии ИИ');
        if (blockedTags.has(t)) reasons.push('Тег «'+tag+'»');
      }
      if (s.illustrations && c.disclosure) reasons.push('Указано использование ИИ');
      if (allow) return {reasons};
      if (s.hideLowRating && c.lowRating) reasons.push('Плашка «Низкий рейтинг»');
      if (s.plus && c.plus) reasons.push('Автор с Пикабу+');
      if (s.blogs && c.blog) reasons.push('Блог компании');
      if (s.doubleQuestions && !c.truncated && questionEnding(c.body || c.title)) reasons.push('Два вопроса в конце');
      if (endings.length && !c.truncated) {
        const text=fold(c.body || c.title);
        const word=endings.find(w=>text.endsWith(w) &&
          (!/^[\p{L}\d]/u.test(w) || !/[\p{L}\d]$/u.test(text.slice(0,-w.length))));
        if (word) reasons.push('Концовка «'+word+'»');
      }
      if (fragments.length) {
        const text=fold(c.title+' '+c.body);
        const word=fragments.find(w=>text.includes(w));
        if (word) reasons.push('Фраза «'+word+'»');
      }
      if (outside(s,'post',c.score)) reasons.push('Рейтинг поста '+c.score);
      if (rating?.hidden && s.hideNoAuthor) reasons.push('Рейтинг автора скрыт');
      if (outside(s,'author',rating?.value)) reasons.push('Рейтинг автора '+rating.value);
      const awaitingRating=!rating && !!c.author && (s.hideNoAuthor || activeRange(s,'author'));
      return {reasons,awaitingRating};
    }
    return {evaluate};
  }
  Object.assign(PC,{defaults,settings,compile,clean,fold,num,questionEnding,attribution,activeRange,outside,matchesAuthor,sameAuthor,rememberAuthor});
})();
