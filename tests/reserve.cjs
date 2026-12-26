const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const {ctx,page:p,patch,errors,unexpected}=await launch();
 try{
  await patch({autoHover:false});
  await p.goto(fixtureURL);
  await p.locator('[data-pc-ui=panel]').waitFor();
  await p.evaluate(()=>{
    const box=document.querySelector('.stories-feed__container');
    const card=box.querySelector('[data-story-id="1003"]').cloneNode(true);
    card.querySelectorAll('[data-pc-ui]').forEach(n=>n.remove());
    card.style.cssText='height:550px!important; min-height:0!important; overflow:clip!important';
    const end=box.querySelector('[data-story-id="1004"]').cloneNode(true);
    end.classList.add('last-story');
    end.querySelector('.story__main').insertAdjacentHTML('beforeend','<div class="story-skeleton" style="height:140px"></div>');
    box.replaceChildren(end);
    window.signals=0;window.arrivals=0;
    function append(){
      const item=card.cloneNode(true);item.dataset.storyId=String(8000+(++arrivals));box.insertBefore(item,end);
    }
    append();append();
    window.addEventListener('scroll',ev=>{
      if(!ev.isTrusted){
        signals++;
        if(end.getBoundingClientRect().bottom<=innerHeight+1)append();
      }
    });
  });
  const stat=()=>p.evaluate(()=>[arrivals,signals,scrollY]);
  await p.waitForFunction(()=>arrivals>=6,null,{timeout:10000});
  await p.waitForTimeout(1400);assert.deepEqual(await stat(),[6,4,0]);
  await p.evaluate(()=>scrollBy(0,760));
  await p.waitForFunction(()=>arrivals>6);await p.waitForTimeout(1000);
  const ahead=await stat();assert.equal(ahead[2],760);
  await patch({feedReserve:0});await p.waitForTimeout(900);
  await p.evaluate(()=>scrollBy(0,500));await p.waitForTimeout(1300);
  assert.equal((await stat())[1],ahead[1]);
  assert.equal(await p.locator('[data-pc-ui=continuation]').count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log('PASS two extra screens, current viewport preserved, stops at goal, refill after scroll, opt-out');
 }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
