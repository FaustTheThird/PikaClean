// Hover the actual closed-shadow control in a disposable Chromium profile.
// Test URLs never leave the browser. The browser download sink is a recorder.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch,fixtureURL,artifacts}=require('./harness.cjs');
(async()=>{
  const {ctx,page,sw,patch,unexpected,errors}=await launch();
  const post=page.locator('article[data-story-id="1000"]');
  const hover=page.locator('[data-pc-ui="media-item"]');
  const footer=post.locator('[data-pc-ui="media"]');
  const log=()=>sw.evaluate(()=>self.downloaded);
  async function check(fn){
    for(let i=0;i<60;i++){if(await fn())return;await page.waitForTimeout(70)}
    throw Error('Timed out: '+fn);
  }
  async function point(target){
    await target.hover();
    await hover.waitFor();
    await check(async()=>{
      const a=await target.boundingBox(),b=await hover.boundingBox();
      return a&&b&&b.x>=a.x&&b.x+b.width<=a.x+a.width+1&&b.y>=a.y&&b.y+b.height<=a.y+a.height+1;
    });
  }
  async function leave(){
    await page.mouse.move(8,8);
    await hover.waitFor({state:'detached'});
  }
  async function save(index,url,name){
    const before=(await log()).length;
    const rect=await hover.boundingBox();
    await page.mouse.move(rect.x+19,rect.y+19,{steps:10});
    await hover.click();
    await check(async()=>(await log()).length>before);
    const list=await log();
    assert.equal(list.length,before+1);
    assert.deepEqual(list.at(-1),[url,'Коллекция/pikabu-1000-'+String(index).padStart(3,'0')+'.'+name]);
  }
  try{
    await patch({autoHover:false,pcMediaFolder:'Коллекция'});
    await page.goto(fixtureURL);
    await footer.waitFor();
    await sw.evaluate(()=>{
      self.downloaded=[];
      Object.defineProperty(chrome,'downloads',{configurable:true,value:{
        download:async o=>self.downloaded.push([o.url,o.filename])
      }});
      chrome.permissions.request=async()=>{throw Error('Unexpected permission prompt')};
    });
    const first='https://cs5.pikabu.ru/s/demo/north_lg.jpg',second='https://cs7.pikabu.ru/s/demo/north.gif';
    const video='https://cs17.pikabu.ru/s/demo/clip_1920x1080.mp4';
    await post.evaluate((article,{first,second,video})=>{
      const area=article.querySelector('.story-block_type_image');
      article.dataset.adult='true';
      area.innerHTML='<a href="#zoom" class="image-link" style="display:block;width:100%;height:100%"><img id="first" class="story-image__image" '+
        'alt="" style="display:block;width:100%;height:100%" data-large-image="'+first+'" data-src="/demo/preview.webp"></a>';
      area.style.height=(area.clientWidth/1.73)+'px';
      area.querySelector('a').onclick=e=>{e.preventDefault();window.zoomCount=(window.zoomCount||0)+1};
      area.insertAdjacentHTML('afterend',
        '<div class="story-block_type_image" id="pair" style="display:flex;gap:12px;background:none;aspect-ratio:auto">'+
          '<img id="duplicate" style="width:45%;height:145px;background:#224444" data-large-image="'+first+'">'+
          '<img id="second" style="width:45%;height:145px;background:#335566" data-large-image="'+second+'">'+
        '</div><div class="story-block_type_video"><div data-role="player" style="position:relative;width:400px;height:230px">'+
          '<video preload="none" style="width:100%;height:100%"><source src="/demo/low_640x360.mp4"><source src="'+video+'"></video>'+
          '<div id="cover" style="position:absolute;inset:0;background:#191d2055"></div>'+
        '</div></div><div data-locked="true" class="story-block_type_image" id="locked" style="height:100px;background:#333" data-large-image="/hidden.jpg"></div>');
      article.querySelector('#cover').onclick=()=>window.playCount=(window.playCount||0)+1;
    },{first,second,video});
    await leave();
    const photo=post.locator('#first'),gif=post.locator('#second'),cover=post.locator('#cover');
    await point(photo);await page.waitForTimeout(250);
    await post.locator('.story-block_type_image').first().screenshot({path:path.join(artifacts,'media-hover.png')});
    assert.deepEqual(await log(),[]);
    await photo.click();assert.equal(await page.evaluate(()=>window.zoomCount),1);
    await save(1,first,'jpg');
    assert.equal(await page.evaluate(()=>window.zoomCount),1);
    await leave();
    await point(gif);await save(2,second,'gif');
    await point(post.locator('#duplicate'));await save(1,first,'jpg');
    console.log('PASS photo, GIF, exact selection within one grid, original quality and unique numbering, normal zoom');
    await point(cover);await cover.click();assert.equal(await page.evaluate(()=>window.playCount),1);
    await save(3,video,'mp4');assert.equal(await page.evaluate(()=>window.playCount),1);
    await post.locator('#locked').hover();await hover.waitFor({state:'detached'});
    await point(cover);await page.keyboard.press('Escape');await hover.waitFor({state:'detached'});
    await leave();
    console.log('PASS native player overlay, best video, no play click from download, no locked content, Escape');
    await patch({mediaButton:false});await footer.waitFor({state:'detached'});
    await point(gif);
    await patch({mediaHover:false});await hover.waitFor({state:'detached'});
    await patch({mediaButton:true});await footer.waitFor();
    await leave();await photo.hover();assert.equal(await hover.count(),0);
    await patch({mediaHover:true});await page.waitForTimeout(150);await leave();
    await photo.evaluate(img=>img.scrollIntoView({block:'center',behavior:'instant'}));
    await point(photo);
    const beforeScroll=await photo.boundingBox();
    await page.evaluate(()=>window.scrollBy({top:40,behavior:'instant'}));
    await check(async()=>Math.abs((await hover.boundingBox()).y-(await photo.boundingBox()).y-10)<2);
    assert.ok(beforeScroll.y-(await photo.boundingBox()).y>35);
    await photo.evaluate(img=>img.dataset.largeImage='/s/replaced.jpg');
    await hover.click();await page.waitForTimeout(160);
    assert.equal((await log()).length,4);
    await leave();
    await point(photo);await save(1,'https://pikabu.ru/s/replaced.jpg','jpg');
    await photo.evaluate(img=>{
      img.closest('.story-block_type_image').style.height='1800px';
      img.scrollIntoView({block:'start',behavior:'instant'});
      window.scrollBy({top:500,behavior:'instant'});
    });
    await page.mouse.move(8,8);
    await page.mouse.move((await photo.boundingBox()).x+200,350);
    await hover.waitFor();
    await check(async()=>Math.abs((await hover.boundingBox()).y-86)<2);
    assert.ok((await photo.boundingBox()).y<-400);
    await photo.evaluate(el=>el.remove());
    await hover.waitFor({state:'detached'});
    console.log('PASS independent settings, scroll tracking, replacement and removal of the source');
    await post.evaluate(article=>{
      const direct=document.createElement('div');direct.className='page-story__story';
      article.parentElement.before(direct);direct.append(article);
    });
    await footer.waitFor();
    await point(gif);await save(2,second,'gif');
    await post.locator('.story-block_type_video').evaluate(block=>{
      block.insertAdjacentHTML('beforeend','<video id="other" preload="none" style="width:315px;height:165px"><source src="/s/different.webm"></video>');
    });
    await point(post.locator('#other'));await save(4,'https://pikabu.ru/s/different.webm','webm');
    await patch({enabled:false});
    await hover.waitFor({state:'detached'});await footer.waitFor({state:'detached'});
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS direct post, master off, no unexpected request');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
