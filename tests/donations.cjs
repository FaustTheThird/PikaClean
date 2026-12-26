// Real unpacked extension, local fixture. No payment endpoint or live content.
const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');

(async()=>{
  const {ctx,page:p,patch,errors,unexpected,profiles}=await launch();
  const post=p.locator('article[data-story-id="1003"]');
  const body=post.locator('.story__content-inner');
  const slot=post.locator('#collection');
  const role=post.locator('#roleOnly');
  const mount=()=>body.evaluate(el=>{
    el.insertAdjacentHTML('beforeend',
      '<p id="copy">Пишу про донаты и кнопку «Поддержать».</p>'+
      '<div id="collection" class="story-block story-block_type_fundraising" data-id="71"><div data-v-app></div></div>'+
      '<div class="story-block"><div id="roleOnly" data-role="fundraising-widget">Второй сбор</div><button id="ordinary">Поддержать</button></div>'+
      '<blockquote><div class="story-block_type_fundraising" id="quote">Фрагмент примера</div></blockquote>'+
      '<div class="comment"><div data-role="fundraising-widget" id="comment">Пример из обсуждения</div></div>');
    return getComputedStyle(el.querySelector('#collection')).display;
  });
  const flush=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  try {
    await patch({autoHover:false,fragments:['цель сбора']});
    await p.goto(fixtureURL);
    await post.waitFor();
    assert.equal(await mount(),'none');
    await slot.locator('[data-v-app]').evaluate(el=>el.innerHTML=
      '<div class="fundraising-widget-app__host--local" data-role="fundraising-widget">'+
      '<h3>Цель сбора</h3><div data-label="19%">190 из 1000</div><button>Поддержать</button></div>');
    await flush();
    assert.equal(await slot.isVisible(),false);
    assert.equal(await role.isVisible(),false);
    for(const id of ['copy','ordinary','quote','comment']) assert.ok(await post.locator('#'+id).isVisible(),id);
    assert.equal(await p.locator('article[data-pc-hidden]').count(),8);
    await patch({ads:false,partners:false});
    await p.locator('html:not([data-pc-ads])').waitFor();
    assert.equal(await slot.isVisible(),false);
    await patch({donations:false,ads:true,partners:true});
    await slot.waitFor();
    assert.ok(await role.isVisible());
    assert.equal(await p.locator('article[data-pc-hidden]').count(),8);
    console.log('PASS default, empty mount, late widget, ordinary button, quote, comment and independent ad switch');

    await p.reload();await post.waitFor();
    await mount();await role.waitFor();
    await patch({donations:true});
    await role.waitFor({state:'hidden'});
    await role.evaluate(el=>el.removeAttribute('data-role'));
    await role.waitFor();
    await role.evaluate(el=>el.dataset.role='fundraising-widget');
    await role.waitFor({state:'hidden'});
    await slot.evaluate(el=>el.innerHTML='<button>Показать полностью</button><p>Цель сбора</p>');
    await body.evaluate(el=>el.querySelector('#collection').insertAdjacentHTML('beforebegin','<p id="ending">Кто пробовал? Как вам?</p>'));
    await post.waitFor({state:'hidden'});
    await post.locator('#ending').evaluate(el=>el.remove());
    await post.waitFor();
    assert.equal(await slot.isVisible(),false);
    console.log('PASS persistent opt-out, role changes and post text rules independent from widget copy');

    await p.goto(fixtureURL+'story/control');
    await p.locator('html[data-pc-donations]').waitFor();
    await post.evaluate(el=>{
      const container=document.createElement('div');
      container.className='page-story__story';
      document.querySelector('.main').prepend(container);
      container.append(el);
    });
    assert.equal(await mount(),'none');
    await slot.evaluate(el=>el.firstChild.textContent='Поддержать');
    assert.ok(await post.isVisible());
    assert.equal(await role.isVisible(),false);
    await patch({enabled:false});
    await slot.waitFor();
    assert.ok(await role.isVisible());
    await patch({enabled:true});
    await slot.waitFor({state:'hidden'});
    assert.ok(await post.locator('#copy').isVisible());
    console.log('PASS direct post and global off/on restore only the intended widget');
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(profiles,[]);
  } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
