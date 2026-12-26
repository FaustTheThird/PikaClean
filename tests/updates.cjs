const {launch,fixtureURL,profileHTML}=require('./harness.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const {ctx,page:p,patch,profiles,unexpected,errors}=await launch();
 const settle=()=>p.waitForTimeout(140);
 const first=p.locator('[data-story-id="1000"]');
 const ok=s=>console.log('PASS',s);
 try {
   await patch({autoHover:false});
   await p.goto(fixtureURL);
   await first.locator('[data-pc-ui=card]').waitFor();
   await first.locator('.story__user-link').hover();
   await p.locator('.mini-profile').waitFor();
   await first.locator('[data-pc-ui=rating]').waitFor();
   assert.equal(await p.locator('.mini-profile').isVisible(),true);
   assert.equal(await p.evaluate(()=>document.body.dataset.probes),undefined);
   assert.deepEqual(profiles,[]);
   await p.mouse.move(8,10);
   ok('normal hover supplies passive rating without any automatic probes');
   await p.evaluate(()=>{
     const feed=document.querySelector('.stories-feed__container');
     const last=feed.lastElementChild;
     last.classList.add('last-story');
     const card=feed.firstElementChild;
     const before=card.querySelector('.story__content-inner');
     const quote=document.createElement('blockquote');
     quote.innerHTML='<a class="tags__tag tags__tag_ai">Контент нейросетей</a><p>Кто? Что?</p>';
     before.append(quote);
   });
   await settle();
   const last=p.locator('.last-story');
   assert.equal(await last.isVisible(),false);
   assert.ok(await last.evaluate(el=>el.getBoundingClientRect().height>=64));
   assert.equal(await first.isVisible(),true);
   ok('quoted tags do not count and the last story retains a usable loading marker');
   await p.evaluate(()=>{
     const feed=document.querySelector('.stories-feed__container');
     feed.innerHTML='<div class="unknown"><p>Контент нейросетей</p></div>';
   });
   await settle();
   assert.equal(await p.locator('.unknown').isVisible(),true);
   assert.equal(await p.locator('[data-pc-ui=card]').count(),0);
   await p.reload();
   await p.waitForSelector('[data-pc-ui=card]');
   await first.evaluate(item=>item.parentElement.replaceChildren(item));
   // Keep the first response in flight until the site reuses this very node.
   let release;
   const delayed=new Promise(resolve=>{release=resolve});
   await p.route(fixtureURL+'@sample4000',async r=>{
     await delayed;
     await r.fulfill({contentType:'text/html; charset=utf-8',body:profileHTML(4000,12640)});
   },{times:1});
   try {
     await Promise.all([
       p.waitForRequest(fixtureURL+'@sample4000'),
       patch({authorRange:true,authorMin:13000,autoHover:true})
     ]);
     await first.evaluate(item=>{
       const link=item.querySelector('.story__user-link');
       item.dataset.authorId='4007';
       item.dataset.storyId='12345';
       link.dataset.id='4007';
       link.href='/@sample4007';
       link.textContent='Редактор';
       item.querySelector('.story__title-link').textContent='Другой пост';
       window.stale=false;
       new MutationObserver(()=>{
         const score=item.querySelector('[data-pc-ui=rating]')?.textContent.replace(/\s/g,'');
         if(item.hasAttribute('data-pc-hidden') || score==='☆12640') window.stale=true;
       }).observe(item,{subtree:true,childList:true,attributes:true,characterData:true});
     });
   } finally {release()}
   const replaced=p.locator('[data-story-id="12345"]');
   await replaced.waitFor({state:'visible'});
   const rating=replaced.locator('[data-pc-ui=rating]');
   await rating.waitFor();
   assert.equal((await rating.innerText()).replace(/\s/g,''),'☆18500');
   assert.equal(await replaced.isVisible(),true);
   assert.equal(await p.evaluate(()=>window.stale),false);
   assert.equal(await p.evaluate(()=>document.body.dataset.probes),undefined);
   assert.deepEqual(profiles,['/@sample4007']);
   ok('no previous author’s result on recycled elements');
   await patch({enabled:false});
   await settle();
   assert.equal(await p.locator('[data-pc-probe],[data-pc-hidden]').count(),0);
   await patch({enabled:true,authorRange:false,plus:false,hideNoAuthor:true});
   await p.reload();
   const sub=p.locator('[data-story-id="1005"]');
   await sub.scrollIntoViewIfNeeded();
   await p.waitForFunction(()=>document.querySelector('[data-story-id="1005"]')?.hasAttribute('data-pc-hidden'),null,{timeout:8500});
   assert.ok(profiles.includes('/@sample4005'));
   await patch({hideNoAuthor:false});await settle();
   assert.equal(await sub.isVisible(),true);
   ok('dash explicitly hidden only when requested');
   await p.evaluate(()=>{
     const sample=document.querySelector('[data-story-id="1003"]');
     const feed=sample.parentNode;
     const chunk=document.createDocumentFragment();
     for(let i=0;i<80;i++) {
       const el=sample.cloneNode(true);
       for(const ours of el.querySelectorAll('[data-pc-ui]'))ours.remove();
       el.dataset.storyId=String(7000+i);
       el.querySelector('.story__content-inner p').textContent=i%2?'Как вам? Согласны?':'Обычная публикация';
       chunk.append(el);
     }
     feed.append(chunk);
   });
   await settle();
   assert.equal(await p.locator('[data-story-id^="70"][data-pc-hidden]').count(),40);
   const mutations=await p.evaluate(async()=>{
     let n=0;const obs=new MutationObserver(records=>n+=records.length);
     obs.observe(document.querySelector('.stories-feed__container'),{childList:true,subtree:true,attributes:true,characterData:true});
     await new Promise(resolve=>setTimeout(resolve,300));obs.disconnect();return n;
   });
   assert.equal(mutations,0);
   ok('80 new cards, exactly 40 matches, no mutation loop when idle');
   assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
 }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
