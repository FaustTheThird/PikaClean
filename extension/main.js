// Content script. Chrome supplies storage and toolbar events, no server required.
(async () => {
  'use strict';
  if(!document.documentElement) await new Promise(resolve=>{
    const startup=new MutationObserver(()=>{
      if(document.documentElement) {startup.disconnect();resolve()}
    });
    startup.observe(document,{childList:true});
  });
  const pc=globalThis.PC, root=document.documentElement;
  const store=chrome.storage.local;
  if(pc.isFeedPage()) root.setAttribute('data-pc-starting','');
  const releaseStart=()=>root.removeAttribute('data-pc-starting');
  const fallback=setTimeout(releaseStart,1200);
  let saved;
  try {saved=await store.get(null)}
  finally {clearTimeout(fallback);releaseStart()}
  let base=pc.settings(saved),s=pc.effective(base),rules,expire=0,grouped=false,needReactions=false,aliases,aliasChanged=false;
  const paused=new Set(),cached=new Set(),originals=new Map();
  let status='', sequence=0, queued=false, render=false, rescan=false, updateLayout=false;
  let settingsOnly=false,interfaceChanged=false,mediaChanged=false;
  let page=location.pathname, feedPage=pc.isFeedPage();
  const records=new Map(), dirty=new Set(), added=new Set();
  const health=pc.createHealth(records);
  const counters=pc.localCounters();
  const audit=pc.auditTracker?.(saved);
  const personal=pc.personal?.(saved,()=>{
    if(!s.enabled||!s.reputation)return;
    for(const [el,e] of records)if(e.post)cached.add(el);
    if(cached.size)schedule();
  });
  let batchReads=0,regroup=false;
  const pending=new Map(),reactionUpdates=new Set(),scoreUpdates=new Set();
  let releaseTimer=0,releaseDue=0;
  const selector=pc.targets, related=selector+', article.story';
  const neuro=pc.neuroActions();
  const reader=pc.reading(records,()=>s,el=>{cached.add(el);schedule()});
  const positions=pc.returnToPost(records,()=>s);
  const flow=pc.createFlow?.(records,()=>s);
  const layout=pc.createLayout?.(flow);
  let ratingClock=0;
  function refreshAge(){
    if(!s.enabled||!s.dynamicScore||!feedPage||document.hidden)return;
    const now=Date.now();
    for(const [el,e] of records)if(e.post&&e.snapshot?.publishedAt&&now-e.snapshot.publishedAt<25*3600000)cached.add(el);
    if(cached.size)schedule();
  }
  document.addEventListener('visibilitychange',refreshAge);
  const tools=pc.createTools({change,getSettings:()=>s,notify:(...args)=>ui.notify(...args)});
  const library=pc.createLibrary({change,getSettings:()=>s,notify:(...args)=>ui.notify(...args)});
  const readingUI=pc.createReader({change,getSettings:()=>s,notify:(...args)=>ui.notify(...args),hidePost(el){
    const id=records.get(el)?.storyId;
    if(!pc.validStoryId(id)||s.hiddenIds.includes(id))return;
    change({hiddenIds:[...s.hiddenIds,id]});
    ui.notify('Пост скрыт во всех лентах',()=>change({hiddenIds:s.hiddenIds.filter(x=>x!==id)}));
  }});
  const ui=pc.controls({
    pick:()=>tools.pick(),getBase:()=>base,replaceBase:save,preview,diagnostics,
    pause:key=>{if(paused.has(key))paused.delete(key);else paused.add(key);apply({...base})},
    change, reveal, getSettings:()=>s,library,mediaMode:saved.pcMediaMode,
    mediaMarks:{pcMediaSaved:saved.pcMediaSaved,pcMediaPending:saved.pcMediaPending},
    report:()=>health.report(s,status)+(flow?'\n'+flow.report():'')+'\nОтложенные обновления панели — '+deferred+'.',
    explainCard:el=>{
      const e=records.get(el),a=e?.authorInfo;
      return pc.explain(el,e,s,ratings.lookup(a),ratings.describe(a),paused);
    },
    daily:op=>counters.daily(op),
    gallery:el=>readingUI.gallery(el),read:el=>readingUI.read(el),comments:el=>readingUI.comments(el),
    ratingStatus:el=>ratings.describe(records.get(el)?.authorInfo),
    cardFor:el=>pc.validCard(el)&&feedPage&&s.enabled?pc.readCard(el):null
  });
  const recovery=pc.feedRecovery(ui,records,()=>s);
  const ratings=pc.ratingQueue(id=>{
    for(const [el,entry] of records) if (entry.author===id) cached.add(el);
    schedule();
  },message=>{status=message;ui.updateStatus(message)});

  function schedule() {
    // A site may insert posts inside its own animation frame. Waiting for
    // the next frame would expose them for a paint.
    if(!queued) {queued=true;queueMicrotask(flush)}
  }
  function releaseCard(el) {
    if(pending.delete(el)||el.hasAttribute('data-pc-pending'))el.removeAttribute('data-pc-pending');
  }
  function unstage(){
    releaseTimer=0;
    const now=performance.now()+4;
    let next=Infinity;
    for(const [el,wait] of pending){
      if(wait.due<=now){
        if(wait.extend&&records.get(el)?.awaitingRating&&ratings.checking(el)){
          wait.extend=false;
          wait.due+=1600; // 2.5 seconds total, even on a stalled profile.
        }
        if(wait.due<=now){releaseCard(el);continue}
      }
      next=Math.min(next,wait.due);
    }
    if(s.enabled&&feedPage)recovery.sync(true,true);
    if(Number.isFinite(next))armRelease(next);
  }
  function armRelease(due){
    if(releaseTimer&&releaseDue<=due)return;
    clearTimeout(releaseTimer);releaseDue=due;
    releaseTimer=setTimeout(unstage,Math.max(1,due-performance.now()));
  }
  function stageCard(el,awaitingRating) {
    if(pending.has(el)) return;
    el.setAttribute('data-pc-pending','');
    // Never wait indefinitely for tags or for a network response.
    const due=performance.now()+(awaitingRating?900:120);
    pending.set(el,{due,extend:awaitingRating});armRelease(due);
  }
  function diagnostics() {
    const reasons=new Map(),posts=new Set();
    let pass=0,waiting=0;
    for(const [el,e] of records)if(e.post&&!posts.has(e.storyId||el)){
      posts.add(e.storyId||el);
      if(!e.hidden&&e.mode!=='collapse'){pass++;if(pending.has(el))waiting++;continue}
      for(const k of new Set(e.keys))reasons.set(k,(reasons.get(k)||0)+1);
    }
    const list=[...reasons].sort((a,b)=>b[1]-a[1]);
    return {pass,waiting,total:posts.size,list,paused:[...paused]};
  }
  function preview(patch,key) {
    const next=pc.settings({...s,...patch}),test=pc.compile(next,paused);
    let matches=0,extra=0;
    const examples=[];
    for(const [el,e] of records)if(e.post && el.isConnected) {
      let item=e.snapshot||pc.readCard(el);
      if((key.startsWith('reaction')||key==='weightedReactions')&&!item.reactions)item={...item,reactions:pc.readReactions(el)};
      const r=test.evaluate(item,ratings.lookup(item.author));
      if(!r.keys.includes(key))continue;
      matches++;
      if(!e.hidden&&e.mode!=='collapse'&&['hide','collapse'].includes(r.action))extra++;
      if(examples.length<3)examples.push(e.title.slice(0,90));
    }
    return 'Совпадений в ленте — '+matches+'. Скроются или свернутся ещё '+extra+'.'+(examples.length?'\n• '+examples.join('\n• '):'');
  }
  // Never delay filtering or user commands. Batch background UI work only
  // while a burst of expensive mutations is occupying the main thread.
  let pressureUntil=0, deferred=0, idle=0;
  function renderLater(){
    if(idle)return;
    deferred++;
    idle=requestIdleCallback(()=>{idle=0;if(render)showState()},{timeout:180});
  }
  function showState() {
    if(idle){cancelIdleCallback(idle);idle=0}
    const hidden=[];
    for(const e of records.values()) if(e.card && e.reasons.length && e.action!=='mark'&&e.mode!=='later')
      hidden.push({key:e.key,title:e.title,reasons:e.reasons,revealed:e.revealed});
    ui.update(s,hidden,status);
    render=false;
  }
  function reveal(key,on) {
    for(const [el,e] of records) {
      const selected=key instanceof Set ? key.has(e.key) : key==='*' || key===e.key;
      if(!selected||!e.card||!e.reasons.length||e.revealed===on) continue;
      e.revealed=on;
      regroup=true;
      reader.stop(el);
      cached.add(el);
    }
    if(cached.size){render=true;schedule()}
  }
  function forget(el) {
    releaseCard(el);
    const old=records.get(el);
    if(!old) {el.removeAttribute('data-pc-hidden');return}
    if(old.card) render=true;
    records.delete(el);
    health.forget(el);flow?.forget(el);layout?.forget(el);ui.media.forget(el);
    library.forget(el);
    ratings.track(el,null);
    el.removeAttribute('data-pc-hidden');
    if(old.card||old.direct){
      reader.stop(el);old.notice?.remove();
      delete el.dataset.pcMode;
      if(old.decorated)pc.decorateReactions(el,false);
      for(const own of el.querySelectorAll('[data-pc-ui="card"],[data-pc-ui="rating"]'))own.remove();
    }
  }
  function markOpen(id) {
    const tracking=()=>s.unread||Object.values(base.profiles).some(v=>v.unread);
    if(!tracking()||!pc.validStoryId(id)||s.readUntil[id])return;
    queueMicrotask(()=>{if(s.enabled&&tracking()&&!s.readUntil[id])change({readUntil:{...s.readUntil,[id]:Date.now()+7*pc.day}})});
  }
  function process(el) {
    let previous=records.get(el);
    const known=previous?.card&&(settingsOnly||cached.has(el)&&!dirty.has(el));
    if(!el.isConnected||!s.enabled||!known&&!el.matches(selector)) {forget(el);return}
    const card=!!known||el.matches(pc.cardSelector);
    if(card&&previous&&!previous.card){forget(el);previous=undefined}
    if(!known&&el.matches(pc.directSelector)) {
      readingUI.direct?.(el);
      if(previous?.card)forget(el);
      const head=el.querySelector(':scope > .story__main > .story__header');
      const author=head ? pc.authorOf(el,head) : null;
      if(head)markOpen(el.dataset.storyId||location.pathname.match(/_(\d+)\/?$/)?.[1]);
      if(s.alternateEmoji||previous?.decorated)pc.decorateReactions(el,s.alternateEmoji);
      records.set(el,{direct:true,author:author?.id,reasons:[],decorated:s.alternateEmoji});
      el.removeAttribute('data-pc-hidden');
      releaseCard(el);
      ratings.track(el,author);
      ui.decorateRating(el,author,ratings.lookup(author));
      ui.media.track(el,true);
      library.decorate(el,author);
      if(s.personalHistory)personal?.track(el,records.get(el));
      return;
    }
    if(!card){
      const why=pc.interfaceReason(el,s,feedPage);
      if(!why){forget(el);return}
      records.set(el,{reasons:[why],hidden:true});
      el.toggleAttribute('data-pc-hidden',true);return;
    }
    if(!feedPage||!known&&!pc.validCard(el)) {forget(el);return}
    const unchanged=(settingsOnly||cached.has(el)&&!dirty.has(el))&&previous?.snapshot;
    const item=unchanged||pc.readCard(el);
    if(!unchanged)batchReads++;
    if(unchanged&&scoreUpdates.has(el)){
      item.score=pc.ratingOf(el);
      item.lowRating=pc.hasLowRatingNotice(el);
    }
    const {author,identity,storyId,header}=item;
    if(pc.rememberAuthor(author)&&aliases.has(author.id))aliasChanged=true;
    if(needReactions&&(!item.reactions||reactionUpdates.has(el)))item.reactions=pc.readReactions(el);
    if(!needReactions&&item.reactions)delete item.reactions;
    if((s.alternateEmoji||previous?.decorated)&&(!unchanged||reactionUpdates.has(el)||s.alternateEmoji!==previous?.decorated))
      pc.decorateReactions(el,s.alternateEmoji,item.reactions);
    const rating=ratings.lookup(author),result=rules.evaluate(item,rating);
    const reuse=!!previous?.card&&previous.identity===identity&&previous.storyId===(storyId||el.dataset.storyId);
    const e={card,smartInfo:(s.repeatAuthors||s.topicGroups)?pc.smartInfo(item):null,post:unchanged?previous.post:!!header&&!item.ad&&!item.neuro&&!el.querySelector(':scope > .story__main.story__placeholder'),
      storyId:storyId||el.dataset.storyId,title:item.title||item.body.slice(0,95)||'Пост без заголовка',
      snapshot:item.body.length<=8192?item:undefined,author:author?.id,community:item.community?.id,
      authorInfo:author,duplicateBody:s.duplicates&&!item.truncated&&item.body.length>=100?item.body:null,
      similarData:s.similar?(unchanged&&previous.similarData||pc.similarData(item)):null,
      duplicateLink:s.duplicates&&item.links?.length===1?item.links[0]:null,
      header,key:reuse?previous.key:String(++sequence),identity,
      awaitingRating:!!result.awaitingRating&&ratings.canProbe(author),
      decorated:s.alternateEmoji,notice:previous?.notice,signature:previous?.signature,
      reasons:result.reasons,keys:result.keys,baseReasons:result.reasons,baseKeys:result.keys,
      action:result.action,revealed:!!(reuse&&previous.revealed)};
    if(!unchanged||previous?.rating!==rating)ui.decorate(el,item,rating);
    if(!unchanged||rescan)library.decorate(el,author);
    e.rating=rating;
    records.set(el,e);
    if(!previous||!unchanged||e.storyId!==previous.storyId)recovery.track(el.parentElement);
    if(!grouped)finish(el,e,previous,author);
    else {
      if(!unchanged||!reuse||previous.baseKeys.length!==e.baseKeys.length||
        previous.baseKeys.some((k,i)=>e.baseKeys[i]!==k))regroup=true;
      if(!originals.has(el))originals.set(el,previous);
    }
  }
  function finish(el,e,previous,author){
    const sameKeys=previous&&e.keys.length===previous.keys.length&&e.keys.every((k,i)=>k===previous.keys[i]);
    e.revealed=!!(e.revealed&&e.keys.length&&(sameKeys||e.keys.every(k=>previous.keys.includes(k))));
    if(!e.revealed&&e.keys.length&&flow?.reopen(e))e.revealed=true;
    const held=reader.hold(el,previous,e,rescan&&(!sameKeys||!s.protectReading));
    e.hidden=!held&&!e.revealed&&e.action==='hide';
    const oldMode=previous?.mode;
    e.mode=e.revealed||e.hidden?'':held?'later':e.action;
    if(e.mode||oldMode||e.copies?.length||e.topicCopies?.length||e.notice)pc.decorateState(el,e,e.mode,reveal);
    if(e.action||(previous?.awaitingRating&&!e.awaitingRating))releaseCard(el);
    else if(!previous||previous.storyId!==e.storyId||(!rescan&&previous.hidden))stageCard(el,e.awaitingRating);
    if(el.hasAttribute('data-pc-hidden')!==e.hidden)el.toggleAttribute('data-pc-hidden',e.hidden);
    if(s.fastFeed)health.track(el,e,dirty.has(el)&&!settingsOnly);
    flow?.track(el,e);
    layout?.track(el,e,previous);
    if(!previous||dirty.has(el)&&(!settingsOnly||mediaChanged)||e.hidden!==previous.hidden||e.mode!==oldMode)
      ui.media.track(el,e.post&&!e.hidden&&e.mode!=='collapse');
    if(s.personalHistory&&e.post)personal?.track(el,e);
    if(s.localStats)counters.record(e);
    if(s.auditHistory)audit?.record(e);
    if(author!==undefined||e.hidden!==previous?.hidden)ratings.track(el,e.hidden?null:author||e.snapshot?.author);
    if(!sameKeys||oldMode!==e.mode||e.reasons.length&&(e.reasons.join('\n')!==previous.reasons.join('\n')||e.title!==previous.title))render=true;
  }
  function collect(node) {
    if(!node.isConnected || node.closest('[data-pc-ui]')) return;
    if(node.matches(selector)) dirty.add(node);
    if(node.childElementCount) for(const el of node.querySelectorAll(selector)) dirty.add(el);
  }
  function flush() {
    const start=performance.now();batchReads=0;
    queued=false;
    if(page!==location.pathname) {
      page=location.pathname;rescan=true;settingsOnly=false;
      paused.clear();setRules();positions.route();flow?.route();render=true;
      recovery.sync(false);
      for(const entry of records.values()) entry.revealed=false;
      ui.closeMenu();
    }
    if(updateLayout||rescan) {
      const now=pc.isFeedPage();
      if(now!==feedPage) {rescan=true;settingsOnly=false}
      feedPage=now;
      ui.place();
      updateLayout=false;
    }
    if(s.enabled) {
      if(rescan) {
        ratings.checkProfile();
        for(const el of records.keys()) dirty.add(el);
        if(!settingsOnly||interfaceChanged)for(const el of document.querySelectorAll(selector)) dirty.add(el);
      } else {
        for(const parent of added) collect(parent);
      }
      for(const el of dirty) process(el);
      for(const el of cached)if(!dirty.has(el)&&records.has(el))process(el);
      if(aliasChanged){
        aliasChanged=false;
        for(const [el,e] of records)if(e.card&&e.author?.startsWith('/@'))process(el);
      }
      if(grouped&&(rescan||dirty.size||cached.size)){
        if(regroup||rescan||dirty.size){
          for(const [el,e] of records)if(e.post&&!originals.has(el))originals.set(el,{...e});
          pc.groupFeed(records,s,paused);
        }else{
          // A byline or counter changed without changing which rules matched.
          // Reuse group membership instead of rebuilding the whole feed index.
          for(const [el,before] of originals){
            const e=records.get(el);
            if(!e?.post||!before)continue;
            e.copies=before.copies;e.topicCopies=before.topicCopies;
            e.keys=before.keys;
            e.action=before.action;
            e.reasons=e.baseReasons.concat(before.reasons.slice(before.baseReasons.length));
          }
        }
        for(const [el,before] of originals){
          const e=records.get(el);
          if(e?.card)finish(el,e,before,e.authorInfo);
        }
        originals.clear();
      }
      if(s.neuro) neuro.flush(rescan&&(!settingsOnly||interfaceChanged));
    }
    recovery.sync(s.enabled&&feedPage,rescan||dirty.size>0||cached.size>0);
    const batchCount=dirty.size+cached.size;
    regroup=false;
    cached.clear();reactionUpdates.clear();scoreUpdates.clear();
    const canDefer=s.enabled&&s.adaptive&&!rescan&&batchCount>0&&records.size>=120;
    rescan=settingsOnly=false;dirty.clear();added.clear();
    if(canDefer&&performance.now()-start>10)pressureUntil=performance.now()+800;
    if(render){
      if(canDefer&&performance.now()<pressureUntil)renderLater();else showState();
    }
    health.batch(performance.now()-start,batchCount,batchReads);
  }
  function clearSubtree(node) {
    if (node.nodeType!==1) return;
    if(records.has(node)) dirty.add(node);
    if(node.childElementCount)
      for(const el of node.querySelectorAll('[data-pc-hidden],article.story,[data-pc-ui="card"]')) {
        const card=el.matches('[data-pc-ui]')?el.closest('article'):el;
        if(card && records.has(card)) dirty.add(card);
      }
  }
  function localPopup(node) {
    const box=node.closest('.mini-profile');
    if(box) {ratings.stopIfDenied(box);ratings.inspect(box)}
    else if (node.matches('.popup, .popup__content, [role="alert"]')) {
      ratings.stopIfDenied(node);
      for(const b of node.querySelectorAll('.mini-profile')) ratings.inspect(b);
    }
  }
  const structural='body,.app__inner,.sidebar_right,.sidebar__inner,.page-story,.page-story__story,.stories-feed,.stories-feed__container,.page-profile,.main__inner';
  const observer=new MutationObserver(changes=>{
    if(!s.enabled) return;
    settingsOnly=false;
    for(const m of changes) {
      const target=m.target.nodeType===1?m.target:m.target.parentElement;
      if(!target||target.closest('[data-pc-ui]')) continue;
      if(m.type==='attributes'){
        if(!needReactions&&pc.reactionAttributes.includes(m.attributeName)&&!target.closest('.story__comments-link'))continue;
        if(m.attributeName==='src'&&(!needReactions||target.tagName!=='IMG'||target.closest('.story__content-inner')))continue;
        if(s.personalHistory&&['class','aria-pressed','data-user-vote','data-my-vote'].includes(m.attributeName)&&target.matches('article.story,.story__rating-block,.story__rating-up')){
          const el=target.closest('article.story'),e=records.get(el);
          if(e)personal?.track(el,e);
        }
        if(['aria-pressed','data-user-vote','data-my-vote'].includes(m.attributeName))continue;
        if(m.attributeName==='class'&&target.matches('.story__rating-up,.story__rating-down,.story__rating-up *,.story__rating-down *'))continue;
        if(m.attributeName==='class'&&target.closest('.player,.video-player,.story-block_type_video')&&!target.matches('.story-block_type_video,video')&&!m.oldValue?.includes('story-block_type_video'))continue;
      }
      if(m.attributeName==='data-pc-hidden') {
        const entry=records.get(target);
        if(entry && target.isConnected && target.hasAttribute('data-pc-hidden')!==
          entry.hidden) dirty.add(target);
        continue;
      }
      if(target.closest('.story__rating-count')&&m.attributeName!=='class'){
        const story=target.closest(pc.cardSelector);
        if(story&&records.get(story)?.snapshot){
          scoreUpdates.add(story);cached.add(story);continue;
        }
      }
      if(m.type==='characterData'&&target.closest('.story__header time,.story__views,.player__time,.video-player__time'))continue;
      if(target.closest('.story__emotions,.story__reactions,.story-reactions,[data-role="story-reactions"],[data-role="reactions"],[class*="reactions-widget"]')){
        const story=target.closest(pc.cardSelector);
        if(story&&records.get(story)?.snapshot){
          if(needReactions){reactionUpdates.add(story);cached.add(story)}
          continue;
        }
      }
      if(target.matches('.stories-feed,.stories-feed__container,.stories-feed__message,.stories-feed__spinner'))
        recovery.sync(feedPage,true);
      if(m.type==='childList') {
        let own=true;
        for(const n of m.removedNodes) {
          if(n.nodeType===1&&n.hasAttribute('data-pc-ui')) {
            if(n.dataset.pcUi==='panel') updateLayout=true;
            if(['rating','card','note','media'].includes(n.dataset.pcUi)) {
              const article=target.closest('article.story');
              if(article && records.has(article)) dirty.add(article);
            }
            continue;
          }
          own=false;clearSubtree(n);
          if(n.nodeType===1&&n.matches(structural)) updateLayout=true;
        }
        for(const n of m.addedNodes) {
          if(n.nodeType===1&&n.hasAttribute('data-pc-ui')) continue;
          own=false;
          if(n.nodeType!==1) continue;
          localPopup(n);
          if(s.neuro) neuro.add(n);
          if(n.matches(structural)||n.querySelector(structural)) updateLayout=true;
          if(n.childElementCount && !n.closest(pc.cardSelector))
            for(const b of n.querySelectorAll('.mini-profile')) ratings.inspect(b);
          if(n.matches(selector)||n.childElementCount&&!n.closest(related)) added.add(n);
        }
        if(own) continue;
      }
      localPopup(target);
      if(s.neuro) neuro.change(target,m.attributeName);
      if (target.closest('.profile__digitals')) ratings.checkProfile();
      if(records.has(target)) dirty.add(target);
      const parent=target.closest(related);
      if(parent) dirty.add(parent);
      if(m.type==='attributes'&&m.attributeName==='class') {
        if(target.matches(structural)) updateLayout=true;
        if(target.matches('.stories-feed__container') || m.oldValue?.split(/\s+/).includes('stories-feed__container')) {
          for(const el of target.children) if(records.has(el)||el.matches(selector)) dirty.add(el);
        }
      }
    }
    if(dirty.size||cached.size||added.size||updateLayout||neuro.pending()||page!==location.pathname) schedule();
  });
  function listen() {
    observer.observe(root,{childList:true,subtree:true,characterData:true,attributes:true,attributeOldValue:true,
      attributeFilter:[...pc.reactionAttributes,'aria-pressed','data-my-vote','data-user-vote','datetime','src','data-comments-count','data-comment-count','data-height','data-width','data-duration','data-short','data-vertical','data-pc-hidden','data-pc-neuro-ui','data-story-id','data-author-id','data-id','data-rating','data-type','data-role','href','aria-label','aria-hidden','aria-busy','title','data-hint','data-title','placeholder','class','hidden']});
  }
  function setRules(){
    s={...pc.effective(base)};
    rules=pc.compile(s,paused);
    aliases=new Set([...s.allowedAuthors,...s.blockedAuthors,...s.snoozed.filter(t=>t.type==='author')].map(t=>t.id));
    grouped=!!(s.authorLimit||s.communityLimit||s.duplicates||s.similar||s.repeatAuthors||s.topicGroups);
    needReactions=s.alternateEmoji||!!Object.keys(s.reactionLimits).length||!!s.reactionGroups.length||s.weightedReactions;
    clearInterval(ratingClock);
    if(s.enabled&&s.dynamicScore)ratingClock=setInterval(refreshAge,60000);
  }
  function apply(next) {
    const old=s;
    base=next;setRules();
    mediaChanged=old.mediaButton!==s.mediaButton;
    interfaceChanged=old.ads!==s.ads||old.games!==s.games||old.neuro!==s.neuro;
    settingsOnly=records.size>0&&old.enabled&&s.enabled&&
      !rescan&&!updateLayout&&!dirty.size&&!added.size&&!observer.takeRecords().length;
    observer.disconnect();
    clearTimeout(expire);
    const soon=Math.min(...base.snoozed.map(t=>t.until),...Object.values(base.readUntil),...Object.values(base.trials));
    if(Number.isFinite(soon))expire=setTimeout(()=>change({snoozed:s.snoozed,readUntil:s.readUntil,trials:s.trials}),Math.max(1,Math.min(2147483000,soon-Date.now()+10)));
    root.toggleAttribute('data-pc-on',s.enabled);
    for(const option of ['ads','donations','festive','oneTap','neuro','sidebarGames'])
      root.toggleAttribute('data-pc-'+option.toLowerCase(),s.enabled&&s[option]);
    if(!s.enabled||!s.neuro) neuro.clear();
    if(s.enabled) root.dataset.pcSkin=s.theme;
    else root.removeAttribute('data-pc-skin');
    ratings.configure(s);
    tools.sync(s);
    ui.media.sync(s);
    library.sync(s);
    readingUI.sync(s);
    health.sync(s);flow?.sync(s);layout?.sync(s);
    counters.sync(s);personal?.sync(s);audit?.sync(s,paused);
    if(!s.enabled||!s.returnPosition)positions.clear();
    if(!s.enabled) {
      recovery.sync(false);ui.closeMenu();
      for(const el of records.keys())forget(el);
      dirty.clear();added.clear();cached.clear();
    }
    ui.place();
    showState();
    if(s.enabled) {listen();rescan=true;schedule()}
  }
  function save(values) {
    const updated=pc.settings({...base,...values});
    apply(updated);
    const patch={};
    for(const k of Object.keys(values))if(Object.hasOwn(pc.defaults,k))patch[k]=updated[k];
    store.set(patch).catch(()=>ui.notify('Не удалось сохранить настройки в Chrome.'));
  }
  function change(patch) {
    const key=pc.sectionKey();
    if(!base.profiles[key]||patch.profiles)return save(patch);
    const local={},shared={};
    for(const [k,v] of Object.entries(patch))(pc.profileKeys.includes(k)?local:shared)[k]=v;
    if(Object.keys(local).length)shared.profiles={...base.profiles,[key]:{...base.profiles[key],...local}};
    save(shared);
  }
  chrome.storage.onChanged.addListener((diff,area)=>{
    if(area!=='local')return;
    const next={...base};
    let different=false;
    for(const [k,v] of Object.entries(diff)){
      if(!Object.hasOwn(pc.defaults,k))continue;
      if(JSON.stringify(base[k])!==JSON.stringify(v.newValue)){next[k]=v.newValue;different=true}
    }
    if(different)apply(pc.settings(next));
  });
  chrome.runtime.onMessage.addListener((message,sender,answer)=>{
    if(message?.type==='pc-preview'&&sender.id===chrome.runtime.id&&sender.url?.startsWith(chrome.runtime.getURL('center.html'))){
      answer(preview(message.patch,message.key));return;
    }
    if(message?.type==='pc-overview'&&sender.id===chrome.runtime.id&&sender.url?.startsWith(chrome.runtime.getURL('center.html'))){
      answer({stats:pc.auditRules?.(records,s,paused),section:pc.sectionKey(),
        report:message.report?health.report(s,status)+'\n'+(flow?.report()||''):''});
      return;
    }
    if(message?.type==='pc-panel' && sender.id===chrome.runtime.id) {ui.showPanel();answer(true)}
  });
  function route() {if(page!==location.pathname||!document.body?.isConnected) schedule()}
  window.navigation?.addEventListener('currententrychange',route);
  window.addEventListener('popstate',route);
  document.addEventListener('DOMContentLoaded',()=>{updateLayout=true;schedule()},{once:true});
  window.addEventListener('pageshow',e=>{if(s.enabled){updateLayout=true;if(e.persisted)rescan=true;schedule()}});
  document.addEventListener('loadedmetadata',ev=>{
    const el=ev.target.closest?.(pc.cardSelector);
    if(s.enabled&&el){dirty.add(el);schedule()}
  },true);
  apply(base);
  for(const name of ['readUntil','snoozed'])if(saved[name]&&Object.keys(saved[name]).length>Object.keys(base[name]).length)
    store.set({[name]:base[name]}).catch(()=>{});
})();
