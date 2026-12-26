// An isolated Chromium feed. Disable native scroll anchoring so measuring
// an offscreen story cannot silently move the reader to compensate.
const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');

(async()=>{
  const {ctx,page:p,patch,profiles,errors,unexpected}=await launch();
  const post=id=>p.locator('[data-story-id="'+id+'"]');
  const body=id=>post(id).locator('.story__content');
  const offscreen=id=>body(id).evaluate(el=>({
    auto:getComputedStyle(el).contentVisibility,
    flag:el.hasAttribute('data-pc-distant'),
    reserved:el.style.getPropertyValue('--pc-block-size')
  }));
  const distant=async(id,on=true)=>{
    const selector='[data-story-id="'+id+'"] .story__content[data-pc-distant]';
    await p.locator(selector).waitFor({state:on?'attached':'detached'});
  };
  const settle=()=>p.evaluate(()=>new Promise(done=>{
    let n=8;function next(){if(--n)requestAnimationFrame(next);else done()}requestAnimationFrame(next);
  }));
  const height=id=>post(id).evaluate(el=>el.getBoundingClientRect().height);
  const close=(a,b,where)=>assert.ok(Math.abs(a-b)<2,where+' · '+a+' vs '+b);
  const scrollTo=async id=>post(id).evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const y=window.scrollY+rect.top-170;
    window.scrollTo({top:y,behavior:'instant'});
    return {y,top:el.getBoundingClientRect().top};
  });
  const position=id=>post(id).evaluate(el=>({y:window.scrollY,top:el.getBoundingClientRect().top}));
  try{
    await patch({fastFeed:true,autoHover:false,protectReading:false});
    await p.goto(fixtureURL);
    await post(1003).waitFor();
    await p.evaluate(()=>{
      document.documentElement.style.overflowAnchor='none';
      const source=document.querySelector('[data-story-id="1003"]');
      const feed=source.parentElement,list=document.createDocumentFragment();
      for(let i=0;i<105;i++){
        const card=source.cloneNode(true);
        card.querySelectorAll('[data-pc-ui]').forEach(x=>x.remove());
        card.querySelectorAll('[data-pc-distant]').forEach(x=>{
          x.removeAttribute('data-pc-distant');x.style.removeProperty('--pc-block-size');
        });
        card.dataset.storyId=String(8000+i);
        card.querySelector('.story__title-link').textContent='Лента '+i;
        const text=card.querySelector('.story__content-inner p');
        text.textContent='Длинный пост '+i+'. '+('Прогулка по набережной. '.repeat(12+i%9));
        if(i===1)text.insertAdjacentHTML('afterend','<form><input placeholder="Не пропускать"></form>');
        if(i===2)text.insertAdjacentHTML('afterend','<video></video>');
        list.append(card);
      }
      feed.replaceChildren(list);
      window.scrollTo(0,0);
    });
    await body(8000).waitFor();await settle();
    assert.equal(await p.locator('article.story').count(),105);
    const original=await height(8000);
    const total=await p.evaluate(()=>document.documentElement.scrollHeight);
    assert.deepEqual(await offscreen(8000),{auto:'visible',flag:false,reserved:''});
    const target=await scrollTo(8052);
    await distant(8000);await settle();
    const sizing=await offscreen(8000);
    assert.equal(sizing.auto,'auto');assert.ok(parseFloat(sizing.reserved)>0);
    assert.equal((await offscreen(8052)).flag,false);
    assert.equal((await offscreen(8001)).flag,false);
    assert.equal((await offscreen(8002)).flag,false);
    const current=await position(8052);
    close(current.y,target.y,'scroll offset');
    close(current.top,target.top,'viewport anchor');
    close(await height(8000),original,'distant story height');
    close(await p.evaluate(()=>document.documentElement.scrollHeight),total,'whole feed height');
    console.log('PASS 105 cards, intrinsic size retained, viewport stable and no skipped form or video');
    await p.evaluate(()=>window.scrollTo(0,0));
    await distant(8000,false);await distant(8052);await settle();
    assert.deepEqual(await offscreen(8000),{auto:'visible',flag:false,reserved:''});
    close(await height(8000),original,'restored story height');
    await patch({fragments:['Длинный пост 52.']});
    await post(8052).waitFor({state:'hidden'});
    assert.equal((await offscreen(8052)).flag,false);
    await patch({fragments:[]});await post(8052).waitFor();
    await scrollTo(8052);await distant(8000);
    await post(8000).locator('.tags__tag').first().evaluate(el=>el.textContent='Контент нейросетей');
    await post(8000).waitFor({state:'hidden'});
    assert.equal((await offscreen(8000)).reserved,'');
    console.log('PASS distant stories still filtered by rule changes and arriving tags, return restores content');
    await p.evaluate(()=>window.scrollTo(0,0));
    await distant(8052);
    await patch({fastFeed:false});
    await distant(8052,false);await settle();
    assert.equal(await p.locator('[data-pc-distant],[style*="--pc-block-size"]').count(),0);
    await patch({fastFeed:true});await settle();await scrollTo(8052);
    await p.locator('[data-pc-distant]').first().waitFor({state:'attached'});
    await patch({enabled:false});
    await p.locator('[data-pc-distant]').first().waitFor({state:'detached'});
    assert.equal(await p.locator('[data-pc-distant],[style*="--pc-block-size"]').count(),0);
    assert.deepEqual(profiles,[]);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS optimization opt-out and global disable clear every measurement');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
