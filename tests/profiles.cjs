// Only synthetic pages. The harness aborts any unrecognised network request.
const assert=require('node:assert/strict');
const {launch,fixtureURL}=require('./harness.cjs');

function card(story,id=story,href='/@sample'+id) {
  return '<article class="story" data-story-id="'+story+'" data-author-id="'+id+'">'+
    '<div class="story__main"><header class="story__header">'+
    '<div class="story__user"><div class="story__user-info-group">'+
    '<a class="story__user-link user__nick" data-id="'+id+'" href="'+href+'">sample'+id+'</a>'+
    '</div></div><h2 class="story__title">Прогулка '+story+'</h2></header>'+
    '<div class="story__content-wrapper"><div class="story__content-inner">У озера.</div></div>'+
    '</div></article>';
}
function profile(id,text,label) {
  const aria=label===undefined?'':' aria-label="'+label+' рейтинг"';
  return '<!doctype html><meta charset="utf-8">'+
    '<script>window.profileScriptRan=true</script><img src="/profile-probe.png">'+
    '<div class="page-profile"><div class="profile" data-user-id="'+id+'">'+
    '<div class="profile__digitals"><span class="profile__digital hint" aria-label="175 постов">'+
    '<b>175</b><span>постов</span></span><span class="profile__digital hint"'+aria+'>'+
    '<b>'+text+'</b><span>рейтинг</span></span></div></div></div>';
}

async function suite(deniedStatus) {
  const {ctx,page,patch,get,unexpected,errors}=await launch();
  const requests=[],leaks=[];
  const contentType='text/html; charset=utf-8';
  const chip=story=>page.locator('[data-story-id="'+story+'"] .story__user-link + [data-pc-ui=rating]');
  const score=async(story,value)=>{
    await chip(story).waitFor({timeout:6500});
    assert.equal((await chip(story).innerText()).replace(/\s/g,''),'☆'+value);
  };
  let feed,responses;
  async function open(cards,replies) {
    requests.length=0;
    feed=cards.join('');
    responses=replies;
    await page.goto(fixtureURL);
    await page.locator('article.story [data-pc-ui=card]').first().waitFor();
  }
  try {
    await ctx.addCookies([{url:fixtureURL,name:'fixture',value:'offline'}]);
    await page.route(fixtureURL,r=>r.fulfill({contentType,body:
      '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">'+
      '<script>window.probes=0;document.addEventListener("mouseover",e=>{'+
      'if(!e.isTrusted && e.target.matches(".story__user-link")) window.probes++},true)</script>'+
      '<div role="dialog" aria-modal="true" hidden></div>'+
      '<main class="stories-feed__container">'+feed+'</main>'}));
    await page.route('https://pikabu.ru/@**',async r=>{
      const req=r.request(),path=new URL(req.url()).pathname;
      requests.push(path);
      if (req.method()!=='GET'||new URL(req.url()).search || await req.headerValue('cookie') || await req.headerValue('referer')) leaks.push(path);
      const reply=responses[path];
      if (typeof reply==='string') return r.fulfill({contentType,body:reply});
      return r.fulfill(reply||{status:404});
    });

    // Each denial now affects every tab until this Chrome session ends.
    if (deniedStatus) {
      await Promise.all([
        page.waitForResponse(r=>r.url()===fixtureURL+'@sample4400' && r.status()===deniedStatus),
        open([card(4400),card(4401)],{
          '/@sample4400':{status:deniedStatus},'/@sample4401':profile(4401,'8','8'),
          '/@sample4402':profile(4402,'9','9')
        })
      ]);
      await page.locator('main').evaluate((el,html)=>el.insertAdjacentHTML('beforeend',html),card(4402));
      await page.locator('[data-story-id="4402"] [data-pc-ui=card]').waitFor();
      await page.waitForTimeout(2300);
      assert.deepEqual(requests,['/@sample4400']);
      assert.equal(await page.locator('[data-pc-ui=rating]').count(),0);
      assert.deepEqual([...errors,...leaks,...unexpected],[]);
      console.log('PASS HTTP '+deniedStatus+' stops lookups for queued and newly inserted cards');
      return;
    }

    await open([
      card(4000,4000,'/@sample4000?ref=discard#ignore'),card(4100,4000),card(4110,4110,'https://elsewhere.invalid/@sample4110'),
      card(4111,4111,'/story/not-a-profile'),card(4001),card(4002)
    ],{
      '/@sample4000':profile(4000,'12.6К','12\u2005640'),
      '/@sample4001':profile(9001,'999','999'),
      '/@sample4002':profile(4002,'0','0')
    });
    await score(4000,12640);
    await score(4100,12640);
    await chip(4000).evaluate(el=>el.remove());
    await score(4000,12640);
    await page.locator('[data-story-id="4100"] .story__user-link').evaluate(a=>{
      const copy=a.cloneNode(true);
      a.hidden=true;
      a.parentElement.append(copy);
    });
    await page.locator('[data-story-id="4100"] .story__user-link:not([hidden]) + [data-pc-ui=rating]').waitFor();
    await score(4002,0);
    assert.equal(await chip(4001).count(),0);
    assert.deepEqual(requests,['/@sample4000','/@sample4001','/@sample4002']);
    assert.equal(await page.evaluate(()=>window.probes),0);
    assert.equal(await page.evaluate(()=>window.profileScriptRan),undefined);
    assert.deepEqual(await get(),{});
    console.log('PASS automatic public ratings, duplicate author, exact ID, full score and zero');

    await open([card(4200),card(4201)],{
      '/@sample4200':profile(4200,'12.6K'),
      '/@sample4201':profile(4201,'42','42')
    });
    await score(4201,42);
    assert.equal(await chip(4200).count(),0);
    assert.deepEqual(requests,['/@sample4200','/@sample4201']);
    await open([card(4300),card(4301)],{
      '/@sample4300':{status:302,headers:{location:'/@redirected'}},
      '/@redirected':profile(4300,'555','555'),
      '/@sample4301':profile(4301,'77','77')
    });
    await score(4301,77);
    assert.equal(await chip(4300).count(),0);
    assert.deepEqual(requests,['/@sample4300','/@sample4301']);
    console.log('PASS abbreviated scores ignored, no redirects or profile subresources');

    await patch({autoHover:false});
    await open([card(4500)],{'/@sample4500':profile(4500,'95','95')});
    await page.waitForTimeout(700);
    assert.deepEqual(requests,[]);
    await patch({autoHover:true});
    await score(4500,95);
    assert.deepEqual(await get(),{autoHover:true});
    assert.deepEqual(leaks,[]);
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS opt-out, no cookies or referrer, no persistent ratings or live requests');
  } finally {await ctx.close()}
}
(async()=>{
  await suite();
  for (const status of [403,429]) await suite(status);
})().catch(err=>{console.error(err);process.exitCode=1});
