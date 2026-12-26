// Real MV3 content scripts, worker and extension storage. Replace the download
// transport so cancellations and completions never touch the user's downloads.
const assert=require('node:assert/strict');
const {launch,fixtureURL}=require('./harness.cjs');
(async()=>{
  const {ctx,page,sw,get,patch,unexpected,errors}=await launch();
  const post=page.locator('article[data-story-id="1000"]');
  const footer=post.locator('[data-pc-ui=media]');
  const hover=page.locator('[data-pc-ui=media-item]');
  const cdp=await ctx.newCDPSession(page);
  const base='https://cs17.pikabu.ru/s/demo/cloud_1280x720.mp4';
  const recorded=()=>sw.evaluate(()=>self.jobs.map(j=>j.url));
  async function check(test){
    for(let i=0;i<60;i++){
      if(await test())return;
      await page.waitForTimeout(70);
    }
    throw Error('Timed out: '+test+' storage '+JSON.stringify(await get()));
  }
  async function state(){
    const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});
    const arr=[];
    function visit(node){
      if(node.localName==='button'&&node.attributes?.includes('download-item')){
        arr.push(node.attributes.includes('data-pc-saved')?'saved':
          node.attributes.includes('data-pc-pending')?'pending':'ready');
      }
      for(const kid of node.children||[])visit(kid);
      for(const kid of node.shadowRoots||[])visit(kid);
    }
    visit(root);
    return arr[0];
  }
  async function video(url,id){
    await footer.waitFor();
    await post.evaluate((card,{url,id})=>{
      card.dataset.storyId=id;
      const area=card.querySelector('.story-block_type_image');
      area.className='story-block_type_video';
      area.innerHTML='<video preload="none" style="width:480px;height:224px" data-src="'+url+'"></video>';
    },{url,id});
    await page.locator('article[data-story-id="'+id+'"] video').hover();
    await hover.waitFor();
  }
  try{
    await patch({autoHover:false});
    await sw.evaluate(()=>{
      self.jobs=[];self.searches=[];
      const listeners=new Set();
      const api={
        onChanged:{addListener:fn=>listeners.add(fn),removeListener:fn=>listeners.delete(fn)},
        async search({id}){self.searches.push(id);return self.jobs.filter(job=>job.id===id)},
        async download({url}){
          const id=101+self.jobs.length;
          self.jobs.push({url,id,byExtensionId:chrome.runtime.id,state:'in_progress'});
          return id;
        }
      };
      self.end=(id,state)=>{
        const job=self.jobs.find(job=>job.id===id);
        if(job)job.state=state;
        for(const listener of listeners)listener({id,state:{current:state}});
      };
      chrome.permissions.request=async()=>{
        Object.defineProperty(chrome,'downloads',{configurable:true,value:api});return true;
      };
    });
    await page.goto(fixtureURL);
    await video(base+'?token=short','1000');
    await hover.click();
    await check(async()=>await state()==='pending');
    assert.equal((await get()).pcMediaSaved,undefined);
    await hover.click();
    await page.waitForTimeout(200);
    assert.deepEqual(await recorded(),[base+'?token=short']);
    await sw.evaluate(()=>{self.end(999,'complete');self.end(101,'interrupted')});
    await check(async()=>await state()==='ready');
    assert.equal((await get()).pcMediaSaved,undefined);
    await hover.click();
    await check(async()=>await state()==='pending');
    await sw.evaluate(()=>self.end(102,'complete'));
    await check(async()=>await state()==='saved');
    assert.equal((await get()).pcMediaSaved.length,1);
    console.log('PASS pending, no duplicate, interrupted, retry, complete and unrelated Chrome events');
    await page.reload();await video(base+'?token=new','5001');
    await check(async()=>await state()==='saved');
    await page.locator('article[data-story-id="5001"] [data-pc-ui=media]').click();
    await page.waitForTimeout(240);
    assert.equal((await recorded()).length,2);
    assert.deepEqual(await sw.evaluate(()=>self.searches),[101,102]);
    assert.ok(!JSON.stringify(await get()).includes('cloud_1280'));
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS another story and changed token after reload, footer skips completed video, no foreign IDs');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
