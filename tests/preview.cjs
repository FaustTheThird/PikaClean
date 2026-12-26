const {launch,fixtureURL,artifacts,demo,pathToFileURL}=require('./harness.cjs');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const {ctx,page,sw,unexpected,errors}=await launch();
 try {
  console.log('Manifest',await sw.evaluate(()=>chrome.runtime.getManifest().version));
  await page.goto(fixtureURL);
  await page.waitForSelector('[data-pc-ui="panel"]');
  await page.locator('[data-pc-ui="rating"]').nth(1).waitFor();
  const stats=()=>page.evaluate(()=>({
    cards:document.querySelectorAll('article.story').length,hidden:document.querySelectorAll('article[data-pc-hidden]').length,
    votes:document.querySelectorAll('[data-pc-ui="rating"]').length,probes:document.body.dataset.probes,
    width:document.documentElement.scrollWidth,
    panel:document.querySelector('[data-pc-ui="panel"]')?.getBoundingClientRect().toJSON()
  }));
  console.log('Extension',await stats());
  await page.screenshot({path:path.join(artifacts,'PikaClean.png')});
  await page.goto(pathToFileURL(path.join(demo,'index.html')).href);
  await page.locator('[data-pc-ui="rating"]').first().waitFor();
  console.log('File demo',await stats());
  await page.screenshot({path:path.join(artifacts,'demo.png')});
  assert.equal((await stats()).hidden,8);
  assert.deepEqual(errors,[]);
  assert.deepEqual(unexpected,[]);
 }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
