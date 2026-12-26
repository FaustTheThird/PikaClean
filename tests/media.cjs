// Playwright runs the unpacked extension, not a copy of the page scripts.
// The files below exist only in the test profile. No real downloads or picker.
const assert=require('node:assert/strict');
const path=require('node:path');
if(process.platform==='win32'&&(process.env.TEMP?.length||0)>80)process.env.TEMP=process.env.TMP=__dirname;
const {launch,fixtureURL,artifacts}=require('./harness.cjs');
(async()=>{
  const {ctx,page,sw,patch,get,unexpected,errors}=await launch();
  const post=page.locator('article[data-story-id="1000"]');
  const media=post.locator('[data-pc-ui=media]');
  const check=async fn=>{
    for(let i=0;i<60;i++){if(await fn())return;await page.waitForTimeout(70)}
    throw new Error('Timed out: '+fn);
  };
  try{
    await patch({autoHover:false});
    await page.goto(fixtureURL);
    await page.locator('[data-pc-ui=panel]').waitFor();
    await post.evaluate(article=>{
      article.setAttribute('data-adult','true');
      const area=article.querySelector('.story-block_type_image');
      area.innerHTML='<img class="story-image__image" alt="" data-large-image="https://cs5.pikabu.ru/s/demo/full_lg.jpg" data-src="/demo/preview.webp">'+
        '<img data-large-image="https://cs5.pikabu.ru/s/demo/full_lg.jpg">';
      area.insertAdjacentHTML('afterend','<div class="story-block_type_video"><div data-role="player" data-type="video-file">'+
        '<video preload="none" style="width:2px;height:2px"><source src="https://cs17.pikabu.ru/s/demo/clip_1080x1920_hslp.mp4" type="video/mp4"></video>'+
        '</div></div><div class="story-block_type_image" data-locked="true" hidden><img data-original="/demo/hidden.png"></div>');
      const footer=article.querySelector('.story__footer'),bar=document.createElement('div');
      bar.className='story__tools';bar.style='display:flex;align-items:center;gap:12px';
      for(const child of [...footer.children])if(!child.hasAttribute('data-pc-ui'))bar.append(child);
      footer.replaceChildren(bar);
    });
    await post.locator('.story__footer .story__tools [data-pc-ui=media]').waitFor();
    await page.waitForTimeout(300);
    assert.equal(await media.count(),1);
    assert.equal(await page.locator('article[data-pc-hidden] [data-pc-ui=media]').count(),0);
    assert.equal(await page.locator('article[data-story-id="1003"] [data-pc-ui=media]').count(),0);
    await post.screenshot({path:path.join(artifacts,'media-post.png')});
    const config=await ctx.newPage();config.setDefaultTimeout(4500);
    await config.addInitScript(()=>{
      window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('Моя коллекция',{create:true});
    });
    await config.goto(new URL('center.html#media',sw.url()).href);
    assert.equal(await config.locator('h1').innerText(),'Медиа');
    const folder=config.locator('#pc-media-folder');
    const byPost=config.getByRole('switch',{name:'Создавать подпапку поста',exact:true});
    await folder.waitFor();
    await check(async()=>await folder.inputValue()==='PikaClean');
    assert.equal(await byPost.getAttribute('aria-checked'),'false');
    await config.getByText('PikaClean / pikabu-12345-001.jpg',{exact:true}).waitFor();
    await config.waitForTimeout(330);
    await config.screenshot({path:path.join(artifacts,'media.png')});
    await folder.fill('D:\\private');await folder.press('Enter');
    await config.locator('#pc-media-folder[aria-invalid=true]').waitFor();
    assert.equal((await get()).pcMediaFolder,undefined);
    await folder.fill('Посты\\Фото');await folder.press('Enter');
    await check(async()=>(await get()).pcMediaFolder==='Посты/Фото');
    await config.locator('[data-key=mediaButton]').click();
    await media.waitFor({state:'detached'});
    await config.locator('[data-key=mediaButton]').click();await media.waitFor();
    assert.equal((await get()).mediaByPost,undefined);
    await byPost.click();
    await check(async()=>(await get()).mediaByPost===true);
    await config.reload();
    await config.getByText('Посты/Фото / Пост 12345 / pikabu-12345-001.jpg',{exact:true}).waitFor();
    assert.equal(await byPost.getAttribute('aria-checked'),'true');
    console.log('PASS folder validation, toggle in both tabs, hidden and text posts, footer replacement');
    await sw.evaluate(()=>{
      self.log=[];self.writeLog=[];self.grants=[];
      chrome.permissions.contains=async req=>!!req.origins;
      chrome.permissions.request=async req=>{
        self.grants.push(req);
        const api={download:async o=>self.log.push(o)};
        Object.defineProperty(chrome,'downloads',{value:api,configurable:true});
        return true;
      };
      self.fetch=async (url,options)=>{
        self.writeLog.push([url,options.redirect]);
        return new Response(new Uint8Array([0,5,6]),{headers:{'Content-Type':url.endsWith('mp4')?'video/mp4':'image/jpeg'}});
      };
    });
    await page.bringToFront();
    await patch({compactFeed:true});
    await page.locator('article[data-story-id="1000"][data-pc-short="folded"]').waitFor();
    await media.evaluate(el=>el.click());
    assert.equal(await sw.evaluate(()=>self.log.length),0);
    await media.click();
    await check(async()=>await sw.evaluate(()=>self.log.length)===2);
    assert.deepEqual(await sw.evaluate(()=>self.grants),[{permissions:['downloads']}]);
    assert.deepEqual(await sw.evaluate(()=>self.log.map(x=>[x.url,x.filename,x.saveAs,x.conflictAction])),[
      ['https://cs5.pikabu.ru/s/demo/full_lg.jpg','Посты/Фото/Пост 1000/pikabu-1000-001.jpg',false,'uniquify'],
      ['https://cs17.pikabu.ru/s/demo/clip_1080x1920_hslp.mp4','Посты/Фото/Пост 1000/pikabu-1000-002.mp4',false,'uniquify']
    ]);
    assert.equal(await post.getAttribute('data-pc-short'),'folded');
    await patch({compactFeed:false});
    console.log('PASS one trusted click in compact mode on open 18+ labelled fixture sends two originals, no locked files');
    await config.bringToFront();
    await config.getByRole('button',{name:'Выбрать папку на диске…'}).click();
    await check(async()=>(await get()).pcMediaMode==='directory');
    await config.getByText('Моя коллекция',{exact:true}).waitFor();
    await byPost.click();
    await check(async()=>(await get()).mediaByPost===false);
    await config.reload();await config.getByText('Моя коллекция',{exact:true}).waitFor();
    assert.equal(await byPost.getAttribute('aria-checked'),'false');
    await config.getByText('Моя коллекция / pikabu-12345-001.jpg',{exact:true}).waitFor();
    console.log('PASS default flat folder and persistent explicit grouping choices with matching previews');
    await page.bringToFront();
    await post.evaluate(article=>{
      const direct=document.createElement('div');direct.className='page-story__story';
      article.parentElement.before(direct);direct.append(article);
    });
    await page.locator('.page-story__story [data-pc-ui=media]').waitFor();
    await media.click();
    const files=()=>config.evaluate(async()=>{
      const list=[];
      for await(const [name,handle] of await PCMediaDirectory.read())list.push([name,(await handle.getFile()).size]);
      return list.sort();
    });
    await check(async()=> (await files()).filter(x=>x[1]===3).length===2);
    assert.deepEqual(await files(),[['pikabu-1000-001.jpg',3],['pikabu-1000-002.mp4',3]]);
    assert.equal(await sw.evaluate(()=>self.log.length),2);
    assert.equal(await sw.evaluate(()=>self.writeLog.length),2);
    assert.equal(await sw.evaluate(()=>self.grants.length),1);
    await config.bringToFront();
    await config.getByRole('button',{name:'Вернуться к загрузкам Chrome'}).click();
    await check(async()=>(await get()).pcMediaMode===undefined);
    assert.equal(await config.evaluate(async()=>await PCMediaDirectory.read()),null);
    assert.equal(await config.evaluate(async()=>{
      const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('Моя коллекция');
      return (await (await d.getFileHandle('pikabu-1000-002.mp4')).getFile()).size;
    }),3);
    await patch({enabled:false});
    await media.waitFor({state:'detached'});
    console.log('PASS direct post → real worker → selected OPFS folder, persistent handle, grouping disabled, forget without deletion');
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
