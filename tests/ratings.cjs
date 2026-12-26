const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');

(async()=>{
  const {ctx,page:p,patch,get,profiles,unexpected,errors}=await launch();
  const card=id=>p.locator('[data-story-id="'+id+'"]');
  const chip=id=>card(id).locator('.story__user-link + [data-pc-ui=rating]');
  const state=(id,visible)=>card(id).waitFor({state:visible?'visible':'hidden'});
  const probes=()=>p.evaluate(()=>Number(document.body.dataset.probes||0));
  const settle=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  try {
    // A brand new profile: no stored settings, no pointer over a nickname.
    await p.goto(fixtureURL);
    await chip(1000).waitFor();
    assert.equal((await chip(1000).innerText()).replace(/\s/g,''),'☆12640');
    assert.deepEqual(profiles,['/@sample4000']);
    assert.equal(await probes(),0);
    assert.deepEqual(await get(),{});
    assert.equal(await p.locator('.mini-profile:visible').count(),0);
    await patch({authorRange:true,authorMin:13000});
    await state(1000,false);
    await patch({authorRange:false,authorMin:null,allowedAuthors:[{id:'4003',name:'Мастерская'}]});
    await state(1000,true);
    await chip(1003).waitFor();
    assert.equal((await chip(1003).innerText()).replace(/\s/g,''),'☆8230');
    assert.deepEqual(profiles,['/@sample4000','/@sample4003']);
    assert.equal(await probes(),0);
    assert.equal(await chip(1001).count(),0);
    console.log('PASS automatic author scores on a fresh install and after clearing bounds, including allowed authors');

    await patch({autoHover:false});
    profiles.length=0;
    await p.reload();
    await card(1000).locator('[data-pc-ui=card]').waitFor();
    await p.waitForTimeout(650);
    assert.deepEqual(profiles,[]);
    assert.equal(await probes(),0);
    assert.equal(await chip(1000).count(),0);
    await patch({autoHover:true});
    await chip(1000).waitFor();
    await patch({autoHover:false});
    await settle();
    await chip(1000).waitFor();
    assert.deepEqual(profiles,['/@sample4000']);
    assert.equal(await probes(),0);
    console.log('PASS switch works without any numeric filter and preserves the loaded score');

    await card(1000).evaluate(el=>{
      el.querySelector('.story__title-link').textContent='Низкий рейтинг';
      el.querySelector('.story__content-inner').innerHTML='<p>Низкий рейтинг</p><span title="Низкий рейтинг">Пример</span>';
      el.querySelector('.story__tags').insertAdjacentHTML('beforeend','<a class="tags__tag">Низкий рейтинг</a>');
      el.querySelector('.story__rating-count').textContent='-7';
    });
    await settle();
    await state(1000,true);
    await card(1000).locator('header').evaluate(el=>el.insertAdjacentHTML('beforeend','<span id="notice">Низкий&nbsp;рейтинг</span>'));
    await state(1000,false);
    await patch({hideLowRating:false});
    await state(1000,true);
    await patch({postRange:true,postMin:0});
    await state(1000,false);
    await patch({postRange:false,hideLowRating:true});
    await p.locator('#notice').evaluate(el=>el.textContent='Новый пост');
    await state(1000,true);
    await p.locator('#notice').evaluate(el=>el.setAttribute('aria-label','Низкий рейтинг'));
    await state(1000,false);
    await p.locator('#notice').evaluate(el=>el.remove());
    await state(1000,true);
    console.log('PASS late site notice, normal title/text/tag and negative score, independent switches and removal');
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
