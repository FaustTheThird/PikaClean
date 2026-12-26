// Real extension tabs. The harness resolves every request to local HTML.
const assert=require('node:assert/strict');
const {launch,fixtureURL,profileHTML}=require('./harness.cjs');

async function open(page,id,path='sample'+id) {
  page.setDefaultTimeout(6500);
  const body='<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">'+
    '<main class="stories-feed__container"><article class="story" data-story-id="123" data-author-id="'+id+'">'+
    '<div class="story__main"><header class="story__header"><div class="story__user-info-group">'+
    '<a class="story__user-link user__nick" data-id="'+id+'" href="/@'+path+'">'+path+'</a>'+
    '</div><h2 class="story__title">Прогулка</h2></header><div class="story__content-inner">У озера.</div>'+
    '</div></article></main>';
  await page.route(fixtureURL,r=>r.fulfill({contentType:'text/html',body}),{times:1});
  await page.goto(fixtureURL);
  await page.waitForSelector('[data-pc-ui=card]');
}
async function score(page,value) {
  const chip=page.locator('.story__user-link + [data-pc-ui=rating]');
  await chip.waitFor();
  assert.equal((await chip.innerText()).replace(/\s/g,''),'☆'+value);
}
async function sharing() {
  const {ctx,page,sw,patch,get,profiles,errors,unexpected}=await launch();
  const other=await ctx.newPage(),third=await ctx.newPage();
  let release;
  const held=new Promise(resolve=>{release=resolve});
  try {
    await page.route(fixtureURL+'@sample4000',async route=>{
      profiles.push('/@sample4000');
      await held;
      await route.fulfill({contentType:'text/html',body:profileHTML(4000,12640)});
    });
    await Promise.all([page.waitForRequest(fixtureURL+'@sample4000'),open(page,4000)]);
    await Promise.all([open(other,4000),open(third,4001)]);
    // Keep the first profile in flight beyond the usual 1.8 s start interval.
    await page.waitForTimeout(2000);
    assert.deepEqual(profiles,['/@sample4000']);
    release();
    await Promise.all([score(page,12640),score(other,12640),score(third,10000)]);
    await open(other,4000);
    await score(other,12640);
    assert.deepEqual(profiles,['/@sample4000','/@sample4001']);
    assert.deepEqual(await get(),{});
    const stored=await sw.evaluate(()=>chrome.storage.session.get('pc-rating-cache'));
    assert.equal(stored['pc-rating-cache'].length,2);
    console.log('PASS three tabs, one in-flight request, coalesced byline and session-only cache');

    // A cached nickname with another ID must never be treated as that author.
    await other.route(fixtureURL+'@sample4000',async route=>{
      profiles.push('/@sample4000');
      await open(page,4009,'sample4000');
      await page.waitForTimeout(200);
      await route.fulfill({contentType:'text/html',body:profileHTML(4000,12640)});
    },{times:1});
    await Promise.all([other.waitForResponse(fixtureURL+'@sample4000'),open(other,4009,'sample4000')]);
    await other.waitForTimeout(180);
    assert.equal(await other.locator('[data-pc-ui=rating]').count(),0);
    assert.equal(await page.locator('[data-pc-ui=rating]').count(),0);
    // Same ID under a different nickname also needs validation.
    await Promise.all([third.waitForResponse(fixtureURL+'@sample4002'),open(third,4000,'sample4002')]);
    await third.waitForTimeout(180);
    assert.equal(await third.locator('[data-pc-ui=rating]').count(),0);
    const limits=await sw.evaluate(async()=> (await chrome.storage.session.get('pc-rating-limit'))['pc-rating-limit']);
    assert.ok(limits.pause>Date.now()+50000);
    await open(page,4003);
    await page.waitForTimeout(2100);
    assert.deepEqual(profiles,['/@sample4000','/@sample4001','/@sample4000','/@sample4002']);
    await patch({autoHover:false});
    await page.waitForTimeout(120);
    assert.deepEqual(await sw.evaluate(()=>chrome.storage.session.get('pc-rating-cache')),{});
    assert.deepEqual([...errors,...unexpected],[]);
    console.log('PASS exact ID and path, global pause after failures in two tabs, cache cleared on opt-out');
  } finally {release();await ctx.close()}
}
async function restriction(status) {
  const {ctx,page,sw,patch,profiles,errors,unexpected}=await launch();
  const other=await ctx.newPage();
  try {
    if (status===true) {
      await patch({autoHover:false});
      await open(page,4000);
      await page.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<div role="alert">Доступ ограничен</div>'));
    } else {
      await page.route(fixtureURL+'@sample4000',r=>r.fulfill({status}));
      await Promise.all([page.waitForResponse(fixtureURL+'@sample4000'),open(page,4000)]);
    }
    await page.waitForTimeout(220);
    const limit=await sw.evaluate(async()=> (await chrome.storage.session.get('pc-rating-limit'))['pc-rating-limit']);
    assert.equal(limit?.blocked,status);
    await patch({autoHover:false});
    await patch({autoHover:true});
    await Promise.all([open(other,4002),open(page,4003)]);
    await page.waitForTimeout(2100);
    assert.deepEqual(profiles,[]);
    assert.deepEqual([...errors,...unexpected],[]);
    console.log('PASS '+(status===true?'site denial':'HTTP '+status)+' stops automatic reads across tabs and navigation');
  } finally {await ctx.close()}
}
(async()=>{
  await sharing();
  await restriction(401);
  await restriction(true);
})().catch(err=>{console.error(err);process.exitCode=1});
