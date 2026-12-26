const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');
const {once}=require('node:events');
(async()=>{
 const {ctx,page:p,patch,profiles,unexpected,errors}=await launch();
 const settle=()=>p.waitForTimeout(140);
 const ok=label=>console.log('PASS',label);
 const c=i=>p.locator('[data-story-id="'+i+'"]');
 const hidden=async(i,yes=true)=>assert.equal(await c(i).isVisible(),!yes,String(i));
 const attrCount=()=>p.locator('article[data-pc-hidden]').count();
 try {
  await patch({autoHover:false});
  await p.goto(fixtureURL);
  await p.waitForSelector('[data-pc-ui="panel"]');
  await settle();
  assert.equal(await attrCount(),8);
  await hidden(1000,false);await hidden(1001);await hidden(1007,false);
  for(const name of ['#branding_ad_header','#ya-one-tap-container','.pkb-sidebar-item','.ny27-countdown','.promo-button__marked'])
    assert.equal(await p.locator(name).isVisible(),false,name);
  assert.equal(await p.locator('.header__wrapper').isVisible(),true);
  assert.equal(await p.evaluate(()=>document.body.dataset.probes),undefined);
  assert.deepEqual(profiles,[]);
  ok('UI, explicit labels, protected ordinary article, autoHover disabled');
  // The actual MV3 extension uses a closed shadow root. Click relative to its
  // visible surface, then check persistent storage and reload an offline page.
  const panel=p.locator('[data-pc-ui=panel]');
  const rect=await panel.boundingBox();
  const adsRow=302; // below search, hidden count and pinned sections in 4.0
  await p.mouse.click(rect.x+rect.width-55,rect.y+adsRow);
  await settle();
  assert.equal((await p.locator('#branding_ad_header').isVisible()),true);
  await p.reload();
  await panel.waitFor();
  await settle();
  assert.equal(await p.locator('#branding_ad_header').isVisible(),true);
  const withBanner=await panel.boundingBox();
  await p.mouse.click(withBanner.x+withBanner.width-55,withBanner.y+adsRow);
  await p.mouse.move(8,10);
  await settle();
  assert.equal(await p.locator('#branding_ad_header').isVisible(),false);
  ok('real extension panel writes to chrome.storage.local and survives reload');
  await p.evaluate(()=>{
    document.querySelector('.sidebar-block__content_menu').insertAdjacentHTML('beforeend','<a class="pkb-sidebar-item" href="#work">Работа</a>');
    document.querySelector('.main').insertAdjacentHTML('beforeend','<div class="comment"><a href="https://neuro.pikabu.ru/">Нейро: чат с ИИ</a> Два? Вопроса?</div>');
    document.querySelector('.main').insertAdjacentHTML('beforeend','<div class="stories-search_tags-page"><div class="try-neuro__host--test"><a href="https://neuro.pikabu.ru/">Попробовать в Нейро</a></div></div>');
    const container=document.querySelector('.stories-feed__container');
    container.insertAdjacentHTML('beforeend','<div id="unknown"><a class="tags__tag tags__tag_ai">Контент нейросетей</a></div><article class="story" data-story-id="899"><div class="story__main story__placeholder"><div class="yandex_rtb_demo">Реклама</div></div></article>');
  });
  await settle();
  for(const sel of ['.pkb-sidebar-item[href="#work"]','.comment a','#unknown','.stories-feed__container'])
    assert.equal(await p.locator(sel).isVisible(),true,sel);
  assert.equal(await p.locator('.try-neuro__host--test').isVisible(),false);
  await hidden(899);
  ok('ad slot, dynamic promo, unknown container stays visible, comment and menu are independent');
  await c(1000).locator('.story__rating-up').click();
  assert.equal(await c(1000).locator('.story__rating-count').innerText(),'483');
  await c(1000).locator('.save').click();
  assert.equal(await c(1000).locator('.save').getAttribute('aria-pressed'),'true');
  await patch({postRange:true,postMax:482});
  await settle();await hidden(1000);
  await patch({postMax:483});
  await settle();await hidden(1000,false);
  await c(1000).locator('.story__rating-count').evaluate(el=>el.innerHTML='<progress></progress>');
  await patch({postMin:200});
  await settle();await hidden(1000,false);await hidden(1003);
  await patch({postRange:false});await settle();await hidden(1003,false);
  ok('native voting and saving, inclusive limits, no visible number treated as unknown');
  await c(1003).locator('.story__tags').evaluate(el=>el.insertAdjacentHTML('beforeend','<a class="tags__tag" id="late">Контент нейросетей</a>'));
  await settle();await hidden(1003);await hidden(1000,false);
  await c(1003).evaluate(el=>{el.dataset.storyId='900';el.querySelector('#late').remove()});
  await settle();await hidden(900,false);
  await c(900).evaluate(el=>el.querySelector('.story__content-inner').insertAdjacentHTML('beforeend','<blockquote>Где? Кто?</blockquote><div class="comment">Что думаете?</div>'));
  await settle();await hidden(900,false);
  await c(900).evaluate(el=>el.querySelector('.story__content-inner').insertAdjacentHTML('beforeend','<div class="story-block_type_image"><p class="story-block__title">Изображение сгенерировано нейросетью</p></div>'));
  await settle();await hidden(900);
  await c(900).locator('.story-block_type_image').evaluate(el=>el.remove());
  await settle();await hidden(900,false);
  ok('late tag and caption, recycled story, no matching text from quotes or comments');
  await c(900).evaluate(el=>{
    el.querySelector('header').insertAdjacentHTML('beforeend','<div class="story__user-info-group"><a href="/@other" class="story__user-link" data-id="99001">Другой</a><span class="user__label" data-type="pikabu-plus">+</span></div>');
    el.querySelector('header').insertAdjacentHTML('beforeend','<a class="story__community-link" href="/community/workshop">Ремонт</a>');
  });
  await settle();await hidden(900,false);
  await patch({blockedCommunities:[{id:'/community/workshop',name:'Ремонт'}]});await settle();await hidden(900);
  await patch({blockedCommunities:[],blockedAuthors:[{id:'4003',name:'Мастерская'}]});
  await settle();await hidden(900);
  await patch({blockedAuthors:[]});await settle();await hidden(900,false);
  ok('ignore a different user’s badge, community and author filtering');
  await p.evaluate(()=>history.pushState(null,'','/story/control'));
  await settle();assert.equal(await attrCount(),0);
  await p.evaluate(()=>history.pushState(null,'','/'));
  await settle();await hidden(1001);
  await patch({enabled:false});
  await settle();
  assert.equal(await attrCount(),0);
  assert.equal(await p.locator('[data-pc-hidden],[data-pc-probe],[data-pc-ui=card]').count(),0);
  for(const sel of ['#branding_ad_header','#ya-one-tap-container','.ny27-countdown','.promo-button__marked','.try-neuro__host--test'])
    assert.equal(await p.locator(sel).isVisible(),true,sel);
  await patch({enabled:true});await settle();await hidden(1001);
  ok('SPA, direct post navigation, restoration without reloading');
  await p.mouse.move(8,10);
  await p.evaluate(()=>{
    window.seenPopup=false;
    const frame=()=>{
      const mini=document.querySelector('.mini-profile');
      if(mini&&getComputedStyle(mini).visibility!=='hidden') window.seenPopup=true;
      requestAnimationFrame(frame);
    };frame();
    const card=document.querySelector('[data-story-id="1000"]').cloneNode(true);
    card.dataset.storyId='910';
    for (const e of card.querySelectorAll('[data-pc-ui]'))e.remove();
    document.querySelector('.stories-feed__container').prepend(card);
  });
  await patch({authorRange:true,authorMin:13000,autoHover:true});
  await p.waitForFunction(()=>document.querySelector('[data-story-id="1000"]').hasAttribute('data-pc-hidden'),null,{timeout:5000});
  await hidden(910);await hidden(1007,false);
  assert.equal(await p.evaluate(()=>window.seenPopup),false);
  assert.equal(await p.evaluate(()=>document.body.dataset.probes),undefined);
  assert.deepEqual(profiles,['/@sample4000']);
  await patch({authorMin:100});await settle();
  await hidden(910,false);await hidden(1000,false);
  await c(910).locator('.story__user-link').hover();
  await p.waitForSelector('.mini-profile',{state:'visible'});
  assert.equal(await p.locator('[data-pc-probe]').count(),0);
  await p.mouse.move(10,10);
  ok('identical authors share one profile request, only real hover shows a popup');
  await patch({autoHover:false});
  await p.goto(fixtureURL+'story/control');
  await settle();
  assert.equal(await attrCount(),0);
  ok('direct URL on full load');

  await p.goto(fixtureURL);
  await p.waitForSelector('[data-pc-ui=panel]');
  const misses=[];
  await p.route(fixtureURL+'@sample*',r=>{
    misses.push(new URL(r.request().url()).pathname);
    return r.fulfill({contentType:'text/html; charset=utf-8',body:'<p>Профиль недоступен</p>'});
  });
  await Promise.all([
    p.waitForResponse(fixtureURL+'@sample4003'),
    patch({autoHover:true})
  ]);
  await settle();
  assert.deepEqual(misses,['/@sample4000','/@sample4003']);
  await c(1007).scrollIntoViewIfNeeded();
  // Chromium virtual time includes the extension's isolated world. Probe just
  // before the minute expires without making the offline suite wait a minute.
  const session=await ctx.newCDPSession(p);
  try {
    const elapsed=once(session,'Emulation.virtualTimeBudgetExpired',{signal:AbortSignal.timeout(6000)});
    await session.send('Emulation.setVirtualTimePolicy',{policy:'advance',budget:59000});
    await elapsed;
  } finally {await session.detach()}
  await settle();
  assert.deepEqual(misses,['/@sample4000','/@sample4003']);
  assert.equal(await p.locator('[data-pc-ui=rating]').count(),0);
  await hidden(1000,false);await hidden(1003,false);await hidden(1007,false);
  assert.equal(await p.evaluate(()=>document.body.dataset.probes),undefined);
  ok('two invalid profiles pause requests for a minute and leave unknown ratings visible');
  assert.deepEqual(errors,[]);
  assert.deepEqual(unexpected,[]);
  ok('no unexpected request or page exception');
 } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
