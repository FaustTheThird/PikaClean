// Only deliberate actions count. Both IDs are numeric. The score never uses
// the author's public karma, a hover, a downvote or an automatic filter.
(()=>{
 'use strict';
 const scores=new Map();
 let remembered={},hidden=new Set(),books=new Set(),active=false;
 const valid=x=>typeof x==='string'&&/^[1-9]\d{0,19}$/.test(x);
 const up=':scope > .story__left :is(.story__rating-up[aria-pressed="true"],.story__rating-up_active,.story__rating-up.active,.story__rating-up_selected,.story__rating-block_voted-up,.story__rating-block[data-user-vote="1"])';
 const positive=el=>el.dataset.userVote==='1'||el.dataset.myVote==='1'||!!el.querySelector(up);
 function calculate(){
   scores.clear();
   if(!active)return;
   for(const [id,p] of Object.entries(remembered)){
     if(!valid(id)||!valid(p?.author))continue;
     const h=hidden.has(id),b=books.has(id);
     const o=scores.get(p.author)||{plus:0,save:0,hide:0,score:0};
     if(p.plus)o.plus++;
     if(b)o.save++;
     if(h)o.hide++;
     o.score=o.plus+o.save-o.hide;
     scores.set(p.author,o);
   }
 }
 function describe(author){
   if(!active||!valid(author?.id))return '';
   const o=scores.get(author.id);
   return o?'Личная оценка '+(o.score>0?'+':'')+o.score+' · плюсов '+o.plus+', закладок '+o.save+', скрытий '+o.hide:'';
 }
 function evaluateReputation(s,c,put){
   if(!s.personalHistory||!s.reputation)return;
   const o=scores.get(c.author?.id);
   if(o&&o.score<=-s.reputationLimit)put('reputation',describe(c.author));
 }
 function personal(saved,refresh){
   remembered=saved.pcRelations||{};
   const queue=new Map();
   let observed=new WeakMap();
   let timeout=0;
   function send(){
     clearTimeout(timeout);timeout=0;
     if(!active||!queue.size)return;
     const rows=[...queue.values()];queue.clear();
     chrome.runtime.sendMessage?.({type:'pc-relations',rows}).catch(()=>{});
   }
   function track(el,e){
     if(!active)return;
     const id=e.storyId||el.dataset.storyId,author=e.author;
     if(!valid(id)||!valid(author))return;
     const old=queue.get(id)||remembered[id],before=observed.get(el),plus=positive(el);
     const same=before?.id===id&&before.author===author;
     if(!same||before.plus!==plus)observed.set(el,{id,author,plus});
     // A storage update is not a vote. Older pages and uninitialised controls
     // must never undo a vote just recorded in a different tab.
     const changed=same?before.plus!==plus:plus;
     const link=hidden.has(id)||books.has(id);
     if(!changed&&!link)return;
     if(old?.author===author&&(!changed||old.plus===plus))return;
     queue.set(id,{id,author,plus,inherit:!changed});
     if(!timeout)timeout=setTimeout(send,140);
   }
   window.addEventListener('pagehide',send);
   chrome.storage.onChanged.addListener((diff,area)=>{
     if(area!=='local'||!diff.pcRelations)return;
     remembered=diff.pcRelations.newValue||{};calculate();
     if(active)refresh();
   });
   return {track,sync(s){
     active=!!(s.enabled&&s.personalHistory&&!chrome.extension?.inIncognitoContext);
     if(!active){queue.clear();observed=new WeakMap()}
     hidden=new Set(s.hiddenIds);books=new Set(s.readLater.map(v=>v.id));
     calculate();
   }};
 }
 Object.assign(PC,{personal,reputationDescription:describe,evaluateReputation,
   reputationNames:{reputation:'Личная оценка автора'},
   reputationDefaults:{personalHistory:false,reputation:false,reputationLimit:3},
   reputationValidators:{reputationLimit:x=>Number.isInteger(x)&&x>=1&&x<=100?x:3},
   reputationProfileKeys:['reputation','reputationLimit']});
})();
