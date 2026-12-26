// Deliberately exceed the original 900 ms grace period for the first author.
// Other cards still have to appear without waiting for the serial profile queue.
const {launch,fixtureURL,profileHTML}=require('./harness.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const {ctx,page,patch,errors,unexpected}=await launch();
 let resume;
 const hold=new Promise(resolve=>{resume=resolve});
 try{
  await patch({authorRange:true,authorMin:50000,autoHover:true});
  await page.route(fixtureURL+'@sample4000',async r=>{
    await hold;
    await r.fulfill({contentType:'text/html; charset=utf-8',body:profileHTML(4000,12640)});
  });
  const first=page.locator('[data-story-id="1000"]');
  const second=page.locator('[data-story-id="1003"]');
  await Promise.all([page.waitForRequest(fixtureURL+'@sample4000'),page.goto(fixtureURL)]);
  await page.waitForTimeout(1150);
  assert.equal(await first.isVisible(),false);
  assert.equal(await first.getAttribute('data-pc-pending'),'');
  assert.equal(await second.isVisible(),true);
  resume();
  await page.locator('[data-story-id="1000"][data-pc-hidden]').waitFor({state:'attached'});
  assert.equal(await first.getAttribute('data-pc-pending'),null);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log('PASS active profile may use the remaining wait, other authors are never held for the queue');
 }finally{resume();await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
