// The timings describe a local Chromium renderer. Gate on avoidable work,
// rather than frame timing, which depends on the machine and other processes.
const {launch,demo,pathToFileURL}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
  const {ctx,page,errors,unexpected}=await launch();
  try{
    await page.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    });
    await page.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const panel=page.locator('[data-pc-ui=panel]');
    await panel.waitFor();
    await panel.getByRole('button',{name:'Все настройки'}).click();
    await panel.locator('summary').filter({hasText:'Реакции на пост'}).click();
    await panel.locator('[data-key="alternateEmoji"]').click();
    await panel.locator('summary').filter({hasText:'Текст и обсуждения'}).click();
    await panel.locator('[data-key="similar"]').click();
    await page.evaluate(()=>{
      const feed=document.querySelector('.stories-feed__container');
      const el=feed.querySelector('[data-story-id="1003"]').cloneNode(true);
      for(const node of el.querySelectorAll('[data-pc-ui]'))node.remove();
      el.querySelector('.story__footer').insertAdjacentHTML('beforebegin',
        '<div class="story__reactions"><button data-reaction="skull" data-count="1"><span>💀</span></button></div>');
      el.querySelector('.story__content-inner').insertAdjacentHTML('beforeend',
        '<div class="story-block_type_video"><div class="video-player"><span class="video-player__time">0</span></div></div>');
      const chunk=document.createDocumentFragment();
      for(let i=0;i<240;i++){
        const card=el.cloneNode(true);
        card.dataset.storyId=String(8000+i);
        card.querySelector('.story__title-link').textContent='Лента '+i;
        chunk.append(card);
      }
      feed.append(chunk);
    });
    await page.waitForTimeout(500);
    const result=await page.evaluate(async()=>{
      const frame=()=>new Promise(requestAnimationFrame);
      let reads=0,bars=0,regroups=0;
      const oldGroup=PC.groupFeed;
      PC.groupFeed=(...args)=>{regroups++;return oldGroup(...args)};
      const old=PC.readCard,read=PC.readReactions;
      PC.readCard=el=>{reads++;return old(el)};
      PC.readReactions=el=>{bars++;return read(el)};
      const sample=Array.from(document.querySelectorAll('article[data-story-id^="8"]')).map(el=>({
        score:el.querySelector('.story__rating-count'),
        button:el.querySelector('[data-reaction]'),
        time:el.querySelector('.video-player__time'),
        player:el.querySelector('.video-player')
      }));
      let tick=await frame();
      const elapsed=[];
      for(let i=0;i<90;i++){
        scrollBy(0,120);
        const t=sample[i>>1];
        t.player.classList.toggle('playing');
        t.time.firstChild.data=String(i);
        t.button.dataset.count=String(i+2);
        t.score.textContent=String(i+1);
        const next=await frame();
        elapsed.push(next-tick);tick=next;
      }
      elapsed.sort((a,b)=>a-b);
      return {cards:document.querySelectorAll('article.story').length,frames:elapsed.length,reads,bars,regroups,
        scroll:scrollY,p50:elapsed[45].toFixed(1),p95:elapsed[85].toFixed(1)};
    });
    console.log(result);
    assert.ok(result.scroll>=10000);
    assert.equal(result.reads,0);
    assert.equal(result.regroups,0);
    assert.equal(result.bars,90);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS scrolling, active video class, timer, vote and reaction changes without rereading article text');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
