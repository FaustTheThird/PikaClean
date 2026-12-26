// Read only the public profile linked from a byline or a naturally opened popup.
(() => {
  'use strict';
  const {clean,num,localPath}=PC;
  const mini='.mini-profile';
  const ttl=30*60*1000, deadline=8000, maxBytes=1024*1024;
  const demo=location.protocol==='file:';
  const profilePath=/^\/@[\p{L}\p{N}_.-]{1,120}$/u;
  const denied=/403\s*forbidden|429\s*too many requests|доступ (?:запрещ[её]н|ограничен)|слишком много запросов|access denied|проверка браузера|captcha|подтвердите,? что вы не робот/i;
  function readPublic(node, profile=false) {
    if (!node) return null;
    const label=clean(node.getAttribute('aria-label')).replace(/\s+рейтинг$/i,'');
    const text=clean(profile?node.querySelector('b')?.textContent:node.textContent);
    const value=num(label)??num(text);
    if (value!==null) return {value,hidden:false};
    if (/^[-—–]$/.test(text)) return {value:null,hidden:true};
    return null; // A rounded value such as 12.6K is insufficient.
  }
  // Accept only structured membership fields, never a post date, bio,
  // birthday or date of the most recent visit. Discard the calendar date.
  function calendarAge(raw) {
    const value=clean(raw).toLowerCase();
    let m=/^(\d{4})-(\d{2})-(\d{2})(?:[t ]\d{2}:\d{2}(?::[\d.]+)?(?:z|[+-]\d{2}:?\d{2})?)?$/i.exec(value);
    if(!m){
      const parts=/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(value);
      if(parts)m=[null,parts[3],parts[2],parts[1]];
    }
    if(!m){
      const parts=/^(\d{1,2}) ([а-я]+) (\d{4})(?: г\.?)?$/.exec(value);
      const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
      if(parts)m=[null,parts[3],months.indexOf(parts[2])+1,parts[1]];
    }
    if(!m)return null;
    const y=+m[1],month=+m[2]-1,d=+m[3];
    const date=new Date(Date.UTC(y,month,d)),today=new Date();
    if(y<2000||date.getUTCMonth()!==month||date.getUTCDate()!==d)return null;
    const accountDays=(Date.UTC(today.getFullYear(),today.getMonth(),today.getDate())-date.getTime())/86400000;
    return accountDays>=0?{accountDays}:null;
  }
  function agePeriod(raw) {
    const text=clean(raw).toLowerCase();
    if(!text)return null;
    const match=/^(?:(\d{1,2})\s*(?:год(?:а)?|лет)[, ]*)?(?:(\d{1,2})\s*(?:месяц(?:а|ев)?|мес\.?)[, ]*)?(?:(\d{1,3})\s*(?:неделя|недели|недель)[, ]*)?(?:(\d{1,4}(?: \d{3})?)\s*(?:день|дня|дней|дн\.?))?$/u.exec(text);
    if(!match)return null;
    const years=+match[1]||0,months=+match[2]||0,weeks=+match[3]||0,days=num(match[4])||0;
    if(years>50||months>600||days>36500)return null;
    // A profile may round its membership down to a month or year. Only
    // filter when even the upper end of that interval is below the limit.
    const accountDays=years*365+months*28+weeks*7+days;
    const max=years*366+months*31+weeks*7+days+(match[4]?0:match[3]?6:match[2]?30:365);
    if(max>36500)return null;
    return max===accountDays?{accountDays}:{accountDays,accountMaxDays:max};
  }
  function accountAge(profile) {
    const registration='[data-registration-date],[data-registered-at],.profile__registration-date,.profile__registration,'+
      '.mini-profile__registration-date,[data-role="registered-at"],[data-role="registration-date"]';
    const membership='.profile__section > .profile__user-information > time[datetime]';
    const fields=registration+','+membership+',.profile__digital,.profile__date,.profile__age,.mini-profile__age,.mini-profile__date,'+
      '.profile__user-date,.profile__user-stat,.mini-profile__digital,.profile__info-item';
    for(const n of [profile,...profile.querySelectorAll(fields)]){
      if(n.closest('article,.comment,blockquote,.profile__description,.profile__about,.mini-profile__description')||
        n.closest('.profile,.mini-profile')!==profile)continue;
      const direct=calendarAge(n.dataset.registrationDate||n.dataset.registeredAt);
      if(direct)return direct;
      if(n===profile)continue;
      const text=Array.from(n.childNodes,x=>x.textContent).join(' ');
      const labels=[n.title,n.getAttribute('aria-label'),n.dataset.hint,text].map(v=>clean(v).toLowerCase()).filter(v=>v&&v.length<110);
      const membershipTime=n.matches(membership)&&!/назад/iu.test(text)&&/^\d+\s*(?:год|лет|месяц|недел|день|дня|дней|час|минут)/iu.test(clean(text));
      const explicit=membershipTime||n.matches(registration)||labels.some(v=>/на пикабу|регистраци|зарегистрирован/u.test(v));
      if(!explicit)continue;
      const date=calendarAge(n.getAttribute('datetime')||n.querySelector('time[datetime]')?.getAttribute('datetime'));
      if(date)return date;
      for(const label of labels){
        const value=label.replace(/^(?:на пикабу|дата регистрации|регистрация|зарегистрирован[а]?(?: на пикабу)?)\s*[:·]?\s*(?:с )?/u,'')
          .replace(/\s*на пикабу$/u,'');
        const result=calendarAge(value)||agePeriod(value);
        if(result)return result;
      }
    }
    return null;
  }
  function readProfile(scope,expectedId) {
    const profile=scope.querySelector('.page-profile .profile[data-user-id]');
    const id=profile?.getAttribute('data-user-id');
    if (!id || !/^[1-9]\d{0,19}$/.test(id) || (expectedId && expectedId!==id)) return null;
    const age=accountAge(profile);
    for (const n of profile.querySelectorAll('.profile__digitals .profile__digital')) {
      if (n.closest('article,.comment,blockquote') || n.closest('.profile')!==profile) continue;
      if (clean(n.querySelector('span')?.textContent).toLowerCase()==='рейтинг'){
        const score=readPublic(n,true);
        if(score)return {id,score:{...score,...age}};
      }
    }
    return age?{id,score:{value:null,hidden:false,...age}}:null;
  }
  // Limit both parsing and bandwidth. The counter precedes the posts on a profile.
  async function profileHeader(response) {
    const reader=response.body.getReader();
    let decoder,html='',bytes=0;
    try {
      while (bytes<maxBytes) {
        const {done,value}=await reader.read();
        if (done) break;
        if (!decoder) {
          const meta=new TextDecoder().decode(value.subarray(0,4096));
          const encoding=/charset\s*=\s*["']?(?:windows-|cp)1251/i.test(response.headers.get('content-type')+' '+meta);
          decoder=new TextDecoder(encoding?'windows-1251':'utf-8');
        }
        const part=value.subarray(0,maxBytes-bytes);
        bytes+=part.byteLength;
        html+=decoder.decode(part,{stream:true});
        const start=html.indexOf('profile__digitals');
        if (start>=0&&/рейтинг\s*<\/span>\s*<\/span>/i.test(html)&&(
          /profile__user-information[^]*?<\/time>/i.test(html)||/<article[\s>]/i.test(html.slice(start))||
          html.length-start>=32768)) break;
      }
      return html+(decoder?.decode()||'');
    } finally {reader.cancel().catch(()=>{})}
  }
  async function loadPublicRating(author,signal) {
    const url=new URL(author.link.getAttribute('href'),location.href);
    if (url.origin!=='https://pikabu.ru' || url.origin!==location.origin || url.username || url.password ||
        !profilePath.test(author.path) || !/^\/@[^/]+\/?$/.test(url.pathname) ||
        /%2f|%5c/i.test(url.pathname) || localPath(author.link)!==author.path) return null;
    url.search='';url.hash='';
    const response=await fetch(url,{mode:'same-origin',credentials:'omit',referrerPolicy:'no-referrer',
      redirect:'manual',cache:'no-store',signal});
    if (response.status!==200 || !response.body || !/^text\/html\b/i.test(response.headers.get('content-type'))) {
      response.body?.cancel().catch(()=>{});
      return [401,403,429].includes(response.status)?{denied:response.status}:null;
    }
    const html=await profileHeader(response);
    // Detached template contents never enter the page or load profile resources.
    const template=document.createElement('template');
    template.innerHTML=html;
    const root=template.content;
    if (denied.test(root.querySelector('title')?.textContent||'') ||
        (!root.querySelector('.page-profile') && denied.test(root.textContent.slice(0,400)))) return {denied:true};
    const expected=author.id===author.path?null:author.id;
    return readProfile(root,expected)?.score||null;
  }
  // The worker grants one request at a time across tabs. The profile and
  // credentials never leave this content script, only ID, path and score do.
  async function request(author,signal,report,needed) {
    if (demo) return {score:await PC.loadPublicRating(author,signal)};
    return new Promise(resolve=>{
      const port=chrome.runtime.connect({name:'pc-rating'});
      const read=new AbortController();
      let timeout;
      function done(message) {
        signal.removeEventListener('abort',cancel);
        clearTimeout(timeout);
        read.abort();
        port.disconnect();
        resolve(message);
      }
      function cancel() {done({cancelled:true})}
      signal.addEventListener('abort',cancel,{once:true});
      port.onDisconnect.addListener(()=>done({unavailable:true}));
      port.onMessage.addListener(async message=>{
        if (!message.load) {done(message);return}
        if (signal.aborted || document.hidden || Date.now()>message.expires || !needed()) {cancel();return}
        report('Читаем рейтинг в открытом профиле.');
        timeout=setTimeout(()=>read.abort(),deadline);
        let result=null;
        try {result=await PC.loadPublicRating(author,read.signal)}
        catch { /* Offline, timeout or cancelled read. */ }
        if (!signal.aborted) {
          try {port.postMessage({result})}
          catch {done({unavailable:true})}
        }
      });
      port.postMessage({id:author.id,path:author.path});
    });
  }
  function ratingQueue(changed,onStatus) {
    const cache=new Map(), failed=new Set(), candidates=new Map(), nearby=new Set();
    let active=null, running=false, enabledAuto=false, blocked='';
    let timer=0, pauseUntil=0, status='';
    function report(text) {
      if (text!==status) {status=text;onStatus(text)}
    }
    const observer=new IntersectionObserver(entries=>{
      for (const e of entries) {
        if (e.isIntersecting && candidates.has(e.target)) nearby.add(e.target);
        else nearby.delete(e.target);
      }
      schedule();
    },{rootMargin:'500px 0px'});
    function lookup(author) {
      if (!author) return null;
      const r=cache.get(author.id+':'+author.path);
      if (r && r.until>Date.now()) return r;
      return null;
    }
    function remember(id,path,result) {
      if (!result || !id || !path) return;
      const key=id+':'+path;
      const old=cache.get(key);
      failed.delete(key);
      cache.delete(key);
      cache.set(key,{...result,path,until:result.until??Date.now()+ttl});
      if (cache.size>500) cache.delete(cache.keys().next().value);
      if (!old||old.value!==result.value||old.hidden!==result.hidden||old.accountDays!==result.accountDays||
        old.accountMaxDays!==result.accountMaxDays||old.until<=Date.now()) changed(id);
    }
    function checkProfile() {
      if (!running || !location.pathname.startsWith('/@')) return;
      const result=readProfile(document);
      if (!result?.score) return;
      const link=document.createElement('a');
      link.href=location.pathname.split('/').slice(0,2).join('/');
      remember(result.id,localPath(link),result.score);
    }
    function current(el,a) {
      return !!a && el.isConnected && candidates.get(el)===a && el.contains(a.link) &&
        localPath(a.link)===a.path && (!el.dataset.authorId||el.dataset.authorId===a.id) &&
        (!a.link.dataset.id||a.link.dataset.id===a.id) && !el.hasAttribute('data-pc-hidden');
    }
    function inspect(box) {
      const popup=box.closest('.popup');
      if (!running || !box.isConnected || box.hidden || (popup && !popup.classList.contains('popup_show'))) return;
      const path=localPath(box.querySelector('.mini-profile__username a'));
      const score=readPublic(box.querySelector('.pkb-profile-rating-counter'));
      if (!path || !score) return;
      const age=accountAge(box);
      for (const [el,a] of candidates)
        if (a.path===path && current(el,a)){
          const previous=lookup(a);
          const savedAge=previous?.accountDays==null?null:{accountDays:previous.accountDays,accountMaxDays:previous.accountMaxDays};
          remember(a.id,path,{...score,...(age||savedAge)});
        }
    }
    function stop(status) {
      const code=typeof status==='number'?' ('+status+')':'';
      blocked='Пикабу ограничил доступ'+code+'. Автозагрузка остановлена во всех вкладках до конца сеанса Chrome.';
      clearTimeout(timer);timer=0;
      active?.controller.abort();
      report(blocked);
    }
    function stopIfDenied(root) {
      if (!running || blocked || !root?.matches?.('[role="alert"],.popup__content,.mini-profile') ||
          !denied.test(root.textContent.slice(0,400))) return;
      stop();
      if (!demo) {
        try {
          const port=chrome.runtime.connect({name:'pc-rating'});
          port.postMessage({stop:true});
          port.disconnect();
        } catch { /* Extension reloaded */ }
      }
    }
    const canProbe=a=>enabledAuto && !blocked && Date.now()>=pauseUntil && a &&
      profilePath.test(a.path) && !failed.has(a.id+':'+a.path);
    function schedule() {
      if (!running||!enabledAuto||blocked||active||timer||!nearby.size||document.hidden) return;
      timer=setTimeout(run,Math.max(30,pauseUntil-Date.now()));
    }
    function nextCard() {
      let selected=null, nearest=Infinity;
      for (const el of nearby) {
        const a=candidates.get(el);
        if (!canProbe(a) || lookup(a) || !current(el,a)) continue;
        const rect=el.getBoundingClientRect();
        if (!rect.height || !rect.width) continue;
        const distance=Math.max(0,rect.top-innerHeight,-rect.bottom);
        if (distance<nearest) {nearest=distance;selected={el,author:a}}
        if (distance===0) break;
      }
      return selected;
    }
    async function run() {
      timer=0;
      if (!running||!enabledAuto||blocked||active||document.hidden) return;
      const item=nextCard();
      if (!item) return;
      const {author,el}=item;
      const controller=new AbortController();
      active={el,controller};
      if (!demo) report('Рейтинг в очереди. Во всех вкладках загружается по одному профилю.');
      try {
        const reply=await request(author,controller.signal,report,()=>nearby.has(el)&&current(el,author))
          .catch(()=>({unavailable:true}));
        if (blocked || !running || !enabledAuto || controller.signal.aborted || reply.cancelled) return;
        if (reply.denied) {stop(reply.denied);return}
        if (reply.unavailable) {
          pauseUntil=Date.now()+60000;
          report('Очередь рейтингов недоступна. Повторим через минуту.');
          return;
        }
        if (reply.pause) {
          pauseUntil=Date.now()+reply.pause;
          report('В двух профилях подряд нет точного рейтинга. Пауза до минуты во всех вкладках. Можно навести мышь на ник.');
        }
        if ((reply.pause && !reply.miss) || !current(el,author) || lookup(author)) return;
        if (reply.score) {
          remember(author.id,author.path,reply.score);
          report(reply.score.value==null&&!reply.score.hidden?'Из профиля получен только срок регистрации.':
            demo?'В демо показаны вымышленные рейтинги.':reply.cached?
            'Рейтинг уже загружен в другой вкладке или ранее в этом сеансе.':
            'Рейтинг получен. Кеш действует до 30 минут в этом сеансе.');
        } else {
          failed.add(author.id+':'+author.path);
          if (failed.size>500) failed.delete(failed.values().next().value);
          if (!reply.pause) report('В открытом профиле нет точного рейтинга. Можно навести мышь на ник.');
          changed(author.id);
        }
      } finally {
        active=null;
        schedule();
      }
    }
    function track(el,a) {
      const known=lookup(a);
      if (!running || known?.value!=null || known?.hidden) a=null;
      const old=candidates.get(el);
      if (old && old.id===a?.id && old.link===a.link && old.path===a.path) return;
      if (active?.el===el) active.controller.abort();
      if (old) {observer.unobserve(el);nearby.delete(el);candidates.delete(el)}
      if (a) {
        candidates.set(el,a);
        if (enabledAuto && !blocked && !known) observer.observe(el);
      }
    }
    function visibility() {
      if (document.hidden) active?.controller.abort();
      else schedule();
    }
    function clear() {
      running=false;
      active?.controller.abort();
      clearTimeout(timer);timer=0;
      observer.disconnect(); nearby.clear(); candidates.clear();
      document.removeEventListener('visibilitychange',visibility);
    }
    function configure(s) {
      // Preserve the saved opt-out from versions that simulated hover events.
      const auto=s.enabled && s.autoHover;
      if (s.enabled===running && auto===enabledAuto) return;
      clear();
      if (!s.enabled) cache.clear();
      if (!s.autoHover) failed.clear();
      running=s.enabled;
      enabledAuto=auto;
      if (!running) {report('');return}
      report(!enabledAuto?'Рейтинг берётся из подсказки при наведении на ник.':
        blocked||'Загружаем рейтинги авторов по мере прокрутки.');
      document.addEventListener('visibilitychange',visibility);
      checkProfile();
    }
    function describe(author) {
      if(!author)return '';
      const score=lookup(author);
      const age=score?.accountDays==null?'':' · На Пикабу '+(score.accountMaxDays?'от ':'')+score.accountDays+' дн.';
      if(score?.value!=null)return 'Рейтинг автора · '+score.value.toLocaleString('ru-RU')+age;
      if(score?.hidden)return 'Рейтинг автора скрыт'+age;
      if(score)return 'Рейтинг недоступен'+age;
      if(!enabledAuto)return 'Для загрузки рейтинга наведите на ник';
      if(blocked)return blocked;
      if(failed.has(author.id+':'+author.path))return 'Точного рейтинга в профиле нет';
      if(Date.now()<pauseUntil)return 'Загрузка рейтингов на паузе';
      if(active?.author.id===author.id)return 'Загружаем рейтинг автора';
      return canProbe(author)?'Рейтинг автора в очереди':'Рейтинг недоступен';
    }
    // Only a single selected card may need the remainder of the shared
    // profile throttle. A whole batch must never wait for the queue.
    const checking=el=>active?.el===el&&!active.controller.signal.aborted&&!blocked;
    return {configure,lookup,track,canProbe,inspect,stopIfDenied,checkProfile,clear,mini,describe,checking};
  }
  Object.assign(PC,{ratingQueue,readPublic,loadPublicRating,accountAge});
})();
