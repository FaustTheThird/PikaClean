importScripts('statistics.js','events.js','audit-worker.js','media-inline.js','media-video.js','media-segment-url.js','media-sources.js','media-offscreen.js','media-directory.js','media-history.js','media-worker.js');
// No tabs permission. Outside Pikabu, the toolbar opens the extension's own options page.
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'pc-panel' });
  } catch {
    await chrome.runtime.openOptionsPage().catch(()=>{});
  }
});

// Each tab offers its nearest visible byline. Only the head of the queue may
// fetch, and the tab can withdraw its request by disconnecting the port.
// The rating queue never requests profiles, reads a page or enumerates tabs.
(() => {
  'use strict';
  const interval=1800, ttl=30*60*1000;
  const cacheKey='pc-rating-cache', limitKey='pc-rating-limit';
  const waiting=new Set();
  let active=null, wake=0, watchdog=0;
  let cache, limit;
  const ready=chrome.storage.session.get([cacheKey,limitKey]).then(data=>{
    cache=new Map(data[cacheKey]);
    limit=data[limitKey]||{next:0,misses:0,pause:0,blocked:false};
  }).catch(()=>{}); // If coordination fails, do not allow unthrottled fetches.
  const saveLimits=()=>chrome.storage.session.set({[limitKey]:limit});
  const saveCache=()=>chrome.storage.session.set({[cacheKey]:[...cache]});

  function release(job) {
    waiting.delete(job);
    if (active===job) {
      clearTimeout(watchdog);
      active=null;
    }
  }
  function reply(job,message) {
    release(job);
    try {job.port.postMessage(message)} catch { /* tab closed */ }
  }
  function advance() {
    clearTimeout(wake);
    const now=Date.now();
    // Serve hits immediately, even while another profile is loading.
    for (const job of waiting) {
      const score=cache.get(job.key);
      if (limit.blocked) reply(job,{denied:limit.blocked});
      else if (score?.until>now) reply(job,{score,cached:true});
      else if (limit.pause>now) reply(job,{pause:limit.pause-now});
    }
    if (active || !waiting.size) return;
    if (limit.next>now) {
      wake=setTimeout(advance,limit.next-now);
      return;
    }
    active=waiting.values().next().value;
    waiting.delete(active);
    limit.next=now+interval;
    saveLimits();
    // A frozen renderer must not hold up the whole browser. The tab itself
    // aborts its read after 8 s and never starts an expired grant.
    watchdog=setTimeout(()=>{
      reply(active,{unavailable:true});
      advance();
    },11000);
    try {active.port.postMessage({load:true,expires:now+2000})}
    catch {release(active);advance()}
  }
  function block(status) {
    limit.blocked=[401,403,429].includes(status)?status:true;
    saveLimits();
    if (active) reply(active,{denied:limit.blocked});
    advance();
  }
  function finish(job,result) {
    if (result?.denied) {block(result.denied);return}
    const now=Date.now();
    const age=Number.isSafeInteger(result?.accountDays)&&result.accountDays>=0&&result.accountDays<=36500;
    if (result && (result.hidden===true && result.value===null ||
                   result.hidden===false && (Number.isSafeInteger(result.value)||age&&result.value===null))) {
      limit.misses=0;
      const score={value:result.value,hidden:result.hidden,until:now+ttl};
      if(age){
        score.accountDays=result.accountDays;
        if(Number.isSafeInteger(result.accountMaxDays)&&result.accountMaxDays>result.accountDays)
          score.accountMaxDays=result.accountMaxDays;
      }
      if (job.key) {
        for (const [k,v] of cache) if (v.until<=now) cache.delete(k);
        cache.set(job.key,score);
        if (cache.size>500) cache.delete(cache.keys().next().value);
        saveCache();
      }
      reply(job,{score});
    } else {
      if (++limit.misses>=2) {
        limit.misses=0;
        limit.pause=now+60000;
      }
      // One unavailable profile repeated in two tabs still counts as one miss.
      const miss={miss:true,pause:Math.max(0,limit.pause-now)};
      reply(job,miss);
      if (job.key) for (const other of waiting) if (other.key===job.key) reply(other,miss);
    }
    saveLimits();
    advance();
  }
  chrome.runtime.onConnect.addListener(port=>{
    const sender=port.sender;
    if (port.name!=='pc-rating' || sender?.id!==chrome.runtime.id ||
        sender.frameId!==0 || !sender.tab || !sender.url?.startsWith('https://pikabu.ru/')) return;
    const job={port};
    port.onDisconnect.addListener(()=>ready.then(()=>{
      release(job);
      advance();
    }));
    port.onMessage.addListener(message=>ready.then(()=>{
      if (!limit) {reply(job,{unavailable:true});return}
      if (message.stop) {block(message.stop);return}
      if (active===job && 'result' in message) {finish(job,message.result);return}
      const {id,path}=message;
      if ('key' in job || !/^\/@[\p{L}\p{N}_.-]{1,120}$/u.test(path) ||
          !(id===path||/^[1-9]\d{0,19}$/.test(id))) {reply(job,{unavailable:true});return}
      // Keep private-window identifiers out of the regular session cache.
      job.key=sender.tab.incognito?null:JSON.stringify([id,path]);
      waiting.add(job);
      advance();
    }));
  });
  chrome.storage.onChanged.addListener((diff,area)=>{
    if (area!=='local' || !(diff.autoHover?.newValue===false || diff.enabled?.newValue===false)) return;
    ready.then(()=>{
      if (!cache) return;
      for (const job of waiting) reply(job,{cancelled:true});
      if (active) reply(active,{cancelled:true});
      cache.clear();
      chrome.storage.session.remove(cacheKey);
    });
  });
})();
