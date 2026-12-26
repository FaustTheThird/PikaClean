const {launch,demo,pathToFileURL}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const {ctx,page:p,unexpected,errors}=await launch();
 try{
  await p.addInitScript(()=>{
   if(location.protocol!=='file:')return;
   const attach=Element.prototype.attachShadow;
   Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
  });
  await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
  await p.locator('[data-pc-ui=panel]').waitFor();
  await p.waitForTimeout(500);
  const stats=await p.evaluate(async()=>{
    const root=document.querySelector('[data-pc-ui=panel]').shadowRoot;
    const frame=()=>new Promise(requestAnimationFrame),box=document.querySelector('.stories-feed__container');
    const card=box.querySelector('[data-story-id="1003"]').cloneNode(true);
    for(const node of card.querySelectorAll('[data-pc-ui]'))node.remove();
    card.querySelector('.story__footer').insertAdjacentHTML('beforebegin','<div class="story__emotions"><div class="emotions"><button class="emotion-btn" data-id="27" data-count="1"><svg class="icon icon--ui-kit__skull_m"></svg></button></div></div>');
    root.querySelector('[data-key="alternateEmoji"]').click();await frame();
    const startCount=box.querySelectorAll('article.story').length;
    const cost=[],toggles=[],frames=[],first=performance.now();
    const cards=[];
    const read=PC.readCard,bar=PC.readReactions;
    let reads=0,bars=0;
    PC.readCard=el=>{reads++;return read(el)};
    PC.readReactions=(...a)=>{bars++;return bar(...a)};
    for(let i=0;i<1000-startCount;){
      const f=document.createDocumentFragment();
      for(let j=0;j<40&&i<1000-startCount;j++,i++){
       const c=card.cloneNode(true);
       c.dataset.storyId=String(8000+i);
       c.querySelector('.story__title-link').textContent='Лента '+(i+1);
       if(i%2)c.querySelector('.tags__tag').textContent='Контент нейросетей';
       f.append(c);cards.push(c);
      }
      const start=performance.now();box.append(f);await Promise.resolve();await Promise.resolve();
      cost.push(performance.now()-start);await frame();
    }
    await new Promise(r=>setTimeout(r,500));
    const total=box.querySelectorAll('article.story').length,init=reads,initialHidden=box.querySelectorAll('article[data-pc-hidden]').length;
    reads=bars=0;
    let t=await frame();
    for(let i=0;i<100;i++){
      scrollBy(0,125);
      const c=cards[2*i];
      c.querySelector('.story__rating-count').textContent=String(i+1);
      c.querySelector('.emotion-btn').dataset.count=String(i+2);
      const next=await frame();frames.push(next-t);t=next;
    }
    const reread=reads,buttons=bars;reads=0;
    const btn=root.querySelector('[data-key="ai+assist+illustrations"]');
    for(let i=0;i<4;i++){
      const start=performance.now();btn.click();await Promise.resolve();
      toggles.push([performance.now()-start,box.querySelectorAll('article[data-pc-hidden]').length]);
      await new Promise(r=>setTimeout(r,160));
    }
    function metrics(a){
     a.sort((a,b)=>a-b);
     return {median:+a[Math.floor(a.length*.5)].toFixed(1),p95:+a[Math.floor(a.length*.95)].toFixed(1)};
    }
    return {total,initialHidden,init,reread,buttons,scroll:scrollY,settingsReads:reads,hidden:toggles.map(x=>x[1]),
      insert:metrics(cost),frame:metrics(frames),toggle:metrics(toggles.map(x=>x[0]))};
  });
  console.log(stats);
  assert.equal(stats.total,1000);assert.equal(stats.initialHidden,502);
  assert.ok(stats.scroll>11000);assert.equal(stats.reread,0);assert.equal(stats.buttons,100);
  assert.equal(stats.settingsReads,0);assert.deepEqual(stats.hidden,[5,502,5,502]);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
 }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
