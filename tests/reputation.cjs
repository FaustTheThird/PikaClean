// Real MV3 content scripts and worker, synthetic posts and votes only.
const assert=require('node:assert/strict');
const {launch,fixtureURL}=require('./harness.cjs');
(async()=>{
  const {ctx,page,patch,get,sw,unexpected,errors}=await launch();
  const post=(id,p=page)=>p.locator('article[data-story-id="'+id+'"]');
  const first=post(1000),second=post(1003),other=post(1007);
  const up=second.locator('.story__rating-up'),down=second.locator('.story__rating-down');
  const hidden=(id)=>page.locator('article[data-story-id="'+id+'"][data-pc-hidden]').waitFor({state:'attached'});
  async function check(test,description){
    const until=Date.now()+4200;
    do{
      const data=await get();
      if(test(data))return data;
      await page.waitForTimeout(50);
    }while(Date.now()<until);
    assert.fail(description+' '+JSON.stringify(await get()));
  }
  const bookmark={id:'1003',path:'/story/sample_1003',title:'Радиоприёмник',author:'Северный лис',folder:'Почитать'};
  try{
    await patch({readerKeys:true,autoHover:false,protectReading:false,reputationLimit:2,reputation:true});
    await page.goto(fixtureURL);
    await first.waitFor();
    await second.evaluate(el=>{
      const link=el.querySelector('.story__user-link');
      link.href='/@sample4000';link.textContent='Северный лис';el.dataset.authorId=link.dataset.id='4000';
    });
    await up.click();await page.waitForTimeout(300);
    assert.equal((await get()).pcRelations,undefined,'history is opt-in');
    await up.click();
    await patch({personalHistory:true});
    await page.waitForTimeout(180);
    await up.click();
    const recorded=await check(d=>d.pcRelations?.['1003']?.plus===true,'positive vote not recorded');
    assert.deepEqual(recorded.pcRelations,{'1003':{author:'4000',plus:true}});
    await up.click();
    await check(d=>!d.pcRelations?.['1003'],'positive vote not undone');
    await down.click();await page.waitForTimeout(250);
    assert.deepEqual((await get()).pcRelations||{},{});await down.click();
    console.log('PASS opt-in, positive vote, undo, no credit for a negative vote or a filtered post');
    await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0)});
    await page.keyboard.press('h');await hidden(1000);
    const manually=await check(d=>d.pcRelations?.['1000']?.author==='4000','manual hide not recorded');
    assert.deepEqual(manually.hiddenIds,['1000']);
    assert.deepEqual(manually.pcRelations,{'1000':{author:'4000',plus:false}});
    await second.waitFor();
    await patch({reputationLimit:1});await hidden(1003);
    await other.waitFor();
    assert.deepEqual((await get()).hiddenIds,['1000'],'automatic filtering must not count as another manual hide');
    console.log('PASS manual hide affects one post, exact author threshold affects a second post by that author only');
    // Simulate a change in the extension library from another tab. The menu
    // and bookmark editor themselves have separate UI coverage in library.cjs.
    await patch({readLater:[bookmark]});await second.waitFor();
    await check(d=>d.pcRelations?.['1003']?.author==='4000','bookmark not associated');
    await hidden(1000);
    await up.click();await check(d=>d.pcRelations?.['1003']?.plus===true,'plus with a bookmark');
    await patch({readLater:[]});await page.waitForTimeout(300);await second.waitFor();
    await up.click();await hidden(1003);
    await check(d=>!d.pcRelations?.['1003'],'last positive action must be removed');
    await patch({allowedAuthors:[{id:'4000',name:'Северный лис'}]});
    await second.waitFor();await hidden(1000);
    await patch({allowedAuthors:[]});await hidden(1003);
    console.log('PASS bookmark and vote offset a hide, removing both restores the filter, allow list preserves manual hide');
    await patch({personalHistory:false});
    await check(d=>!Object.hasOwn(d,'pcRelations'),'history not cleared on opt-out');
    await second.waitFor();await hidden(1000);
    await page.waitForTimeout(300);
    assert.equal((await get()).pcRelations,undefined);assert.deepEqual((await get()).hiddenIds,['1000']);
    console.log('PASS opting out clears private relations and leaves explicit post bans untouched');

    // The second tab has older vote markup. A stale copy must not overwrite
    // a later click on the same post or trigger repeated worker writes.
    await patch({hiddenIds:[],personalHistory:true});
    await first.waitFor();
    const peer=await ctx.newPage();
    await peer.goto(fixtureURL);await post(1000,peer).waitFor();
    await sw.evaluate(()=>{
      self.relationWrites=0;
      chrome.storage.onChanged.addListener((diff,area)=>{if(area==='local'&&diff.pcRelations)self.relationWrites++});
    });
    await page.bringToFront();
    await first.locator('.story__rating-up').click();
    await check(d=>d.pcRelations?.['1000']?.plus===true,'vote not seen with two tabs');
    await page.waitForTimeout(1000);
    const writes=await sw.evaluate(()=>self.relationWrites);
    assert.equal(writes,1,'stale tab changed a newer vote, relation writes in one second');
    assert.deepEqual((await get()).pcRelations,{'1000':{author:'4000',plus:true}});
    await peer.reload();await post(1000,peer).waitFor();
    await page.waitForTimeout(500);
    assert.equal(await sw.evaluate(()=>self.relationWrites),1,'an unhydrated vote control on reload removed a saved vote');
    await page.bringToFront();
    await first.locator('.story__rating-up').click();
    await check(d=>!d.pcRelations?.['1000'],'undo not seen with two tabs');
    console.log('PASS stale second tab does not revert an explicit vote');
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
