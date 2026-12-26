// Real extension and an entirely local router. Browser scroll restoration and
// anchoring are off so they cannot make a missing extension restore look good.
const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');

(async()=>{
  const {ctx,page:p,patch,get,profiles,errors,unexpected}=await launch();
  const post=id=>p.locator('article[data-story-id="'+id+'"]');
  const state=()=>p.evaluate(()=>JSON.parse(sessionStorage.getItem('PikaClean.position.v2')));
  const top=id=>post(id).evaluate(el=>el.getBoundingClientRect().top);
  const waitTop=async(id,value)=>{
    try {
      await p.waitForFunction(([id,wanted])=>{
        const el=document.querySelector('article[data-story-id="'+id+'"]');
        return el && !el.hasAttribute('data-pc-pending') && Math.abs(el.getBoundingClientRect().top-wanted)<2;
      },[id,value],{timeout:3200});
    } catch {assert.fail('Expected post '+id+' at '+value+'px, saw '+await top(id)+'px')}
  };
  const makeFeed=async(start=7100)=>{
    await p.evaluate(start=>{
      history.scrollRestoration='manual';
      document.documentElement.style.overflowAnchor='none';
      const root=document.querySelector('.stories-feed__container');
      const template=document.querySelector('article[data-story-id="1003"]')||root.querySelector('article');
      const list=[];
      for(let id=start;id<7116;id++) {
        const card=template.cloneNode(true);
        for(const ui of card.querySelectorAll('[data-pc-ui]'))ui.remove();
        for(const k of Object.keys(card.dataset))if(k.startsWith('pc'))delete card.dataset[k];
        card.dataset.storyId=String(id);
        const title=card.querySelector('.story__title-link');
        title.href='/story/control';title.textContent='Чтение '+id;
        list.push(card);
      }
      root.replaceChildren(...list);
      scrollTo(0,0);
    },start);
    await post(7104).waitFor();
  };
  const clickStory=async id=>{
    await post(id).evaluate(el=>scrollBy(0,el.getBoundingClientRect().top-190));
    const offset=await top(id);
    await post(id).locator('.story__title-link').click();
    const saved=await state();
    assert.deepEqual(Object.keys(saved).sort(),['points','route']);
    assert.equal(saved.route,'/');
    assert.equal(saved.points[0][0],String(id));
    assert.ok(Math.abs(saved.points[0][1]-offset)<2);
    assert.ok(saved.points.every(pair=>pair.length===2 && /^\d+$/.test(pair[0]) && Number.isFinite(pair[1])));
    return saved.points;
  };
  const direct=async id=>{
    await p.evaluate(id=>{
      history.pushState(null,'','/story/control');
      const card=document.querySelector('article[data-story-id="'+id+'"]');
      const wrapper=document.createElement('div');
      wrapper.className='page-story';
      wrapper.innerHTML='<div class="page-story__story"></div>';
      wrapper.firstElementChild.append(card);
      document.querySelector('.main__inner').prepend(wrapper);
      scrollTo(0,0);
    },id);
    await p.locator('.page-story__story > article').waitFor();
  };
  const waitStored=async(ids)=>{
    const deadline=Date.now()+3200;
    let seen;
    do {
      seen=(await get()).readUntil||{};
      if(Object.keys(seen).sort().join()===ids.join())return seen;
      await p.waitForTimeout(35);
    } while(Date.now()<deadline);
    assert.deepEqual(Object.keys(seen),ids);
  };
  try {
    await patch({autoHover:false});
    await p.goto(fixtureURL);
    await makeFeed();
    await clickStory(7104);
    await direct(7104);
    await p.waitForTimeout(180);
    assert.deepEqual((await get()).readUntil||{},{});
    console.log('PASS default off, click stores only the path and numeric IDs with offsets in this tab');

    await p.goto(fixtureURL);
    await patch({unread:true});
    await makeFeed();
    await post(7111).scrollIntoViewIfNeeded();
    assert.deepEqual((await get()).readUntil||{},{});
    const origin=await clickStory(7104);
    await direct(7104);
    const history=await waitStored(['7104']);
    const ttl=history[7104]-Date.now();
    assert.ok(ttl>6*86400000 && ttl<=7*86400000);
    assert.ok(await post(7104).locator('.story__content-inner').isVisible());
    // Simulate a router finishing the DOM swap after the address has changed.
    await p.goBack();
    await p.waitForTimeout(110);
    await p.evaluate(()=>{
      const direct=document.querySelector('.page-story');
      const feed=document.querySelector('.stories-feed__container');
      feed.querySelector('[data-story-id="7105"]').before(direct.querySelector('article'));
      direct.remove();
      feed.insertAdjacentHTML('afterbegin','<div style="height:440px">New stories</div>');
      scrollTo(0,0);
    });
    const read=post(7104);
    await read.locator('[data-pc-ui=reason]').waitFor();
    assert.match(await read.locator('[data-pc-ui=reason]').innerText(),/Уже прочитано/);
    assert.equal(await read.locator('.story__content-inner').isVisible(),false);
    await waitTop(7104,origin[0][1]);
    console.log('PASS no reads from scrolling, seven-day ID only, full direct post and delayed SPA back');

    // New content above the article is compensated during the short restore
    // window. A trusted wheel gesture takes priority immediately afterwards.
    await p.locator('.stories-feed__container').evaluate(el=>el.firstElementChild.style.height='700px');
    await waitTop(7104,origin[0][1]);
    await p.mouse.move(160,450);
    await p.mouse.wheel(0,300);
    await p.waitForFunction(()=>document.querySelector('[data-story-id="7104"]').getBoundingClientRect().top<0);
    const moved=await top(7104);
    await p.waitForTimeout(440);
    assert.ok(Math.abs(await top(7104)-moved)<2);
    console.log('PASS late content above the post compensated, wheel cancels further corrections');

    await read.locator('[data-pc-ui=reason] button').click();
    await read.locator('.story__content-inner').waitFor();
    await patch({readUntil:{7104:Date.now()+900}});
    await p.reload();
    await makeFeed();
    await read.locator('[data-pc-ui=reason]').waitFor();
    await read.locator('.story__content-inner').waitFor();
    await waitStored([]);
    await post(7105).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await post(7105).locator('[data-pc-ui=card]').click();
    // The local fixture has no community. The keyboard menu starts on the
    // author and then offers the exception, hide-one and read-one actions.
    for(let i=0;i<3;i++)await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter');
    await waitStored(['7105']);
    await post(7105).locator('[data-pc-ui=reason]').waitFor();
    await patch({readUntil:{},unread:false});
    await post(7105).locator('.story__content-inner').waitFor();
    console.log('PASS individual reveal, expiration, explicit mark from the menu and history clear');

    // A real document navigation forces Chrome to re-inject the extension.
    const saved=await clickStory(7107);
    await p.goto(fixtureURL+'story/control');
    await p.goBack();
    await makeFeed(7098);
    await post(7107).evaluate(el=>el.remove());
    const [neighbor,y]=saved[1];
    await waitTop(neighbor,y);
    console.log('PASS cross-document Back falls back to the next visible neighbour by ID');

    await patch({returnPosition:false});
    await p.waitForFunction(()=>!sessionStorage.getItem('PikaClean.position.v2'));
    await post(7109).locator('.story__title-link').click();
    assert.equal(await state(),null);
    assert.deepEqual(profiles,[]);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS position opt-out clears the tab entry and prevents further captures');
  } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
