// MV3 serializes tab updates into at most 30 daily aggregate rows.
// Only allow built-in rule names and pairs of nonnegative integer counters.
(() => {
  'use strict';
  const key='pc-audit-history',storage=chrome.storage.local;
  const allowed=new Set(('partners blockedAuthors blockedCommunities blockedTags ai assist illustrations hideLowRating plus blogs '+
    'doubleQuestions postRange authorRange hideNoAuthor fragments endings reactionLimits domains combos shortVideo verticalVideo '+
    'polls authorLimit communityLimit unread snoozed hiddenIds duplicates authorDays promoCalls similar textLength debate '+
    'bait smm repeatAuthors topicGroups dynamicScore weightedReactions reputation reactionGroups').split(' '));
  let queue=Promise.resolve();
  function enqueue(fn){
    queue=queue.then(fn).catch(()=>{});
    return queue;
  }
  async function update(batch){
    const data=await storage.get(['auditHistory',key]);
    if(data.auditHistory!==true){
      if(data[key])await storage.remove(key);
      return;
    }
    const now=new Date(),date=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000;
    const history=data[key]||{};
    let changed=false;
    for(const d of Object.keys(history))if(!Number.isInteger(+d)||+d>date||+d<=date-30){
      delete history[d];changed=true;
    }
    const counts=history[date]||{},seen=new Set();
    for(const row of batch.slice(0,allowed.size)){
      if(!Array.isArray(row))continue;
      const [k,n,solo]=row;
      if(!allowed.has(k)||seen.has(k)||!Number.isSafeInteger(n)||n<1||n>100000||
         !Number.isSafeInteger(solo)||solo<0||solo>n)continue;
      seen.add(k);
      const old=counts[k]||[0,0];
      counts[k]=[old[0]+n,old[1]+solo];changed=true;
    }
    if(!changed)return;
    if(seen.size)history[date]=counts;
    await storage.set({[key]:history});
  }
  chrome.runtime.onMessage.addListener((message,sender,answer)=>{
    if(message?.type!=='pc-audit-counts'||sender.id!==chrome.runtime.id||sender.frameId!==0||
      sender.tab?.incognito||!sender.url?.startsWith('https://pikabu.ru/')||!Array.isArray(message.counts))return;
    enqueue(()=>update(message.counts)).then(()=>answer(true));
    return true;
  });
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes.auditHistory&&changes.auditHistory.newValue!==true)enqueue(()=>storage.remove(key));
  });
  chrome.runtime.onStartup.addListener(()=>enqueue(()=>update([])));
})();
