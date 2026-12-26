// Serialize private actions across tabs. Forget a mapping once its last
// contributing bookmark, manual hide or vote has been removed.
(()=>{
 const key='pcRelations';
 let work=Promise.resolve();
 function commit(rows=[]){
  work=work.catch(()=>{}).then(async()=>{
    const s=await chrome.storage.local.get(['personalHistory',key,'hiddenIds','readLater']);
    if(s.personalHistory!==true)return chrome.storage.local.remove(key);
    const list=new Map(Object.entries(s[key]||{}));
    const valid=x=>typeof x==='string'&&/^[1-9]\d{0,19}$/.test(x);
    const keep=new Set([...(s.hiddenIds||[]),...(s.readLater||[]).map(t=>t.id)]);
    for(const {id,author,plus,inherit} of rows){
      if(!valid(id)||!valid(author)||typeof plus!=='boolean')continue;
      if(inherit&&list.has(id))continue;
      list.delete(id);list.set(id,{author,plus});
    }
    for(const [id,v] of list)if(!v.plus&&!keep.has(id))list.delete(id);
    while(list.size>3000)list.delete(list.keys().next().value);
    await chrome.storage.local.set({[key]:Object.fromEntries(list)});
  });
  return work;
 }
 chrome.runtime.onMessage.addListener((msg,sender,answer)=>{
  if(msg?.type==='pc-center'&&sender.id===chrome.runtime.id&&sender.url?.startsWith('https://pikabu.ru/')&&sender.frameId===0){
    chrome.tabs.create({url:chrome.runtime.getURL('center.html?tab='+sender.tab.id+(msg.page==='media'?'#media':''))}).then(()=>answer(true),()=>answer(false));
    return true;
  }
  if(msg?.type!=='pc-relations'||sender.id!==chrome.runtime.id||sender.tab?.incognito||sender.frameId!==0||
   !sender.url?.startsWith('https://pikabu.ru/')||!Array.isArray(msg.rows))return;
  commit(msg.rows.slice(-3000)).then(()=>answer(true),()=>answer(false));return true;
 });
 chrome.storage.onChanged.addListener((diff,area)=>{
   if(area==='local'&&diff.newComments&&!diff.newComments.newValue)chrome.storage.local.remove('pcCommentVisits');
   if(area==='local'&&(diff.personalHistory||diff.hiddenIds||diff.readLater))commit();
 });
})();
