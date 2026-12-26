const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');

(async()=>{
  const {ctx,page,patch,get,profiles,errors,unexpected}=await launch();
  const story=page.locator('[data-story-id="1000"]');
  const badge='<span class="hint" aria-label="Блог компании" data-type="blogs">'+
    '<svg class="icon icon--ui__blogs-circle icon--ui__blogs-circle_user-badge">'+
    '<use href="#icon--ui__blogs-circle"></use></svg></span>';
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const shown=async visible=>{await settle();await story.waitFor({state:visible?'visible':'hidden'})};
  try {
    await patch({autoHover:false,partners:false,ads:false,plus:false});
    await page.goto(fixtureURL);
    await shown(true);
    await story.evaluate((el,html)=>{
      el.querySelector('.story__title-link').textContent='Блог компании';
      el.querySelector('.story__content-inner').insertAdjacentHTML('beforeend',
        '<blockquote>'+html+'</blockquote><div class="comment">'+html+'</div>');
      el.querySelector('header').insertAdjacentHTML('beforeend',
        '<div class="story__user-info-group"><a href="/@other" class="story__user-link" data-id="5000">Другой</a>'+html+'</div>');
    },badge);
    await shown(true);
    const sameFrame=await story.evaluate((el,html)=>new Promise(resolve=>{
      const link=el.querySelector('.story__user-link');
      link.removeAttribute('data-id');
      requestAnimationFrame(()=>link.insertAdjacentHTML('afterend',html));
      requestAnimationFrame(()=>resolve(getComputedStyle(el).display));
    }),badge);
    assert.equal(sameFrame,'none');
    await shown(false);
    await patch({blogs:false});
    await shown(true);
    assert.equal((await get()).blogs,false);
    await patch({blogs:true,allowedAuthors:[{id:'4000',name:'Демо'}]});
    await shown(true);
    await patch({allowedAuthors:[]});
    await shown(false);
    const badgeOfAuthor=story.locator('.story__user .story__user-info-group > .hint');
    await badgeOfAuthor.evaluate(n=>n.dataset.type='approved');
    await shown(true);
    await badgeOfAuthor.evaluate(n=>n.dataset.type='blogs');
    await shown(false);
    await badgeOfAuthor.evaluate(n=>n.remove());
    await shown(true);
    console.log('PASS blog badge beside the author, late insert, settings, allow list, unrelated badges and text');

    await story.evaluate((el,html)=>{
      el.querySelector('header > .story__user-info-group').remove();
      el.removeAttribute('data-author-id');
      el.querySelector('.story__user-link').insertAdjacentHTML('afterend',html);
    },badge);
    await shown(false);
    await page.evaluate(()=>history.pushState(null,'','/story/control'));
    await shown(true);
    await page.evaluate(()=>history.back());
    await shown(false);
    await patch({enabled:false});
    await shown(true);
    assert.deepEqual(profiles,[]);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS link-only byline, direct page, feed return and disable');
  } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
