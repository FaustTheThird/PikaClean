// Real MV3 content scripts, worker and OPFS. FFmpeg generates two
// moving test patterns and low-level noise in memory. Nothing is requested from a live site.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
if(process.platform==='win32'&&(process.env.TEMP?.length||0)>80)process.env.TEMP=process.env.TMP=__dirname;
const {launch,fixtureURL,artifacts}=require('./harness.cjs');
const path=require('node:path');
function sample(ext){
  return execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-f','lavfi','-i',
    'testsrc2=s=240x144:r=20:d=1.6','-an','-c:v','libvpx-vp9','-threads','2','-speed','6','-g','10',
    ...(ext==='mp4'?['-movflags','frag_keyframe+empty_moov']:[]),'-f',ext,'pipe:1'],{windowsHide:true});
}
const hash=v=>createHash('sha256').update(v).digest('hex');
(async()=>{
  const mp4=sample('mp4'),webm=sample('webm');
  const noise=execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-f','lavfi','-i',
    'anoisesrc=color=pink:amplitude=0.01:sample_rate=48000:duration=1.6','-c:a','libopus',
    '-f','webm','pipe:1'],{windowsHide:true}).toString('base64');
  const {ctx,page,sw,get,patch,unexpected,errors}=await launch();
  const post=page.locator('article[data-story-id="1000"]');
  const footer=post.locator('[data-pc-ui=media]');
  const hover=page.locator('[data-pc-ui=media-item]');
  const prompt=page.locator('[data-pc-ui=video-copy]');
  const config=await ctx.newPage();
  const cdp=await ctx.newCDPSession(page);
  async function report(){
    const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});
    const result={};
    const text=n=>(n.nodeValue||'')+(n.children||[]).map(text).join('');
    function scan(n){
      if(n.attributes?.includes('notice')||n.attributes?.includes('video-copy'))result.status=text(n)||result.status;
      if(n.attributes?.includes('download-item'))result.marked=n.attributes.includes('data-pc-saved');
      for(const child of [...n.children||[],...n.shadowRoots||[]])scan(child);
    }
    scan(root);return result;
  }
  async function files(){
    return config.evaluate(async()=>{
      const rows=[];
      async function list(dir,prefix=''){
        for await(const [name,item] of dir){
          if(item.kind==='directory'){await list(item,prefix+name+'/');continue}
          const entry=await item.getFile();
          const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',await entry.arrayBuffer()));
          rows.push([prefix+name,Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')]);
        }
      }
      await list(await PCMediaDirectory.read());return rows.sort();
    });
  }
  const count=async()=>((await get()).pcMediaSaved||[]).length;
  async function until(fn){
    for(let i=0;i<80;i++){
      if(await fn())return;
      await page.waitForTimeout(80);
    }
    throw Error('Timed out: '+fn+'\n'+JSON.stringify(await report())+' '+JSON.stringify(await files()));
  }
  async function mount(source,kind,id){
    await footer.waitFor();
    const meta=await post.evaluate(async(card,{data,kind,id,noise})=>{
      const area=card.querySelector('.story-block_type_image,.story-block_type_video');
      card.dataset.adult='true';area.dataset.id=id;area.className='story-block story-block_type_video';
      area.style.cssText='display:block;width:480px;height:288px;background:none';
      const video=document.createElement('video');video.muted=true;video.preload='auto';
      video.width=480;video.height=288;
      const player=document.createElement('div');player.dataset.role='player';player.append(video);
      area.replaceChildren(player);
      const event=(el,type)=>new Promise((resolve,reject)=>{
        el.addEventListener(type,resolve,{once:true});
        el.addEventListener('error',()=>reject(Error('Failed '+type+' '+el.error?.message)),{once:true});
      });
      const bytes=Uint8Array.fromBase64(data),loaded=event(video,'loadeddata');
      if(kind==='mse'){
        const media=new MediaSource();window.testMedia=media;
        const open=event(media,'sourceopen');video.src=URL.createObjectURL(media);await open;
        const buffer=media.addSourceBuffer('video/webm; codecs="vp9"');
        const audio=media.addSourceBuffer('audio/webm; codecs="opus"');
        const ready=event(buffer,'updateend'),sound=event(audio,'updateend');
        buffer.appendBuffer(bytes);audio.appendBuffer(Uint8Array.fromBase64(noise));
        await Promise.all([ready,sound]);
        media.endOfStream();
      }else if(kind==='large'){
        const padding=new Uint8Array(66*1024*1024);
        new DataView(padding.buffer).setUint32(0,padding.length);
        padding.set([102,114,101,101],4);
        video.src=URL.createObjectURL(new Blob([bytes,padding],{type:'video/mp4'}));
      }else if(kind==='data')video.src='data:video/mp4;base64,'+data;
      else video.src=URL.createObjectURL(new Blob([bytes],{type:'video/'+kind}));
      await loaded;
      if(!Number.isFinite(video.duration)){
        const seek=event(video,'seeked');video.currentTime=1e5;await seek;
        const home=event(video,'seeked');video.currentTime=0;await home;
      }
      return [video.videoWidth,video.videoHeight,video.duration];
    },{data:source.toString('base64'),kind,id,noise});
    assert.deepEqual(meta.slice(0,2),[240,144]);assert.ok(meta[2]>1);
    await page.mouse.move(5,5);
    await post.locator('video').hover();
    await hover.waitFor();
  }
  try{
    await patch({autoHover:false});
    await config.addInitScript(()=>{
      window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('Video',{create:true});
      chrome.permissions.contains=async req=>!!req.origins;
    });
    await config.goto(new URL('center.html#media',sw.url()).href);
    await config.getByRole('button',{name:'Выбрать папку на диске…'}).click();
    await until(async()=>(await get()).pcMediaMode==='directory');
    await sw.evaluate(()=>{
      self.requests=0;
      self.fetch=async()=>{self.requests++;throw Error('Network attempt')};
    });
    await page.bringToFront();await page.goto(fixtureURL);
    await mount(mp4,'mp4','9001');
    await hover.click();
    await until(async()=>await count()===1);
    assert.deepEqual(await files(),[['pikabu-1000-001.mp4',hash(mp4)]]);
    await until(async()=>(await report()).marked);
    await footer.click();await page.waitForTimeout(270);
    assert.equal((await files()).length,1);
    await mount(mp4,'mp4','9001');await until(async()=>(await report()).marked);
    console.log('PASS exact MP4 bytes, no post subfolder, hover mark survives a fresh blob URL, footer skips duplicate');
    await mount(webm,'webm','9002');await footer.click();
    await until(async()=>await count()===2);
    assert.ok((await files()).some(([name,d])=>name==='pikabu-1000-001.webm'&&d===hash(webm)));
    console.log('PASS opaque WebM object URL via whole-post button without any worker fetch');
    await patch({mediaByPost:true});
    await mount(mp4,'data','9003');await hover.click();
    await until(async()=>await count()===3);
    assert.ok((await files()).some(([name,d])=>name==='Пост 1000/pikabu-1000-001.mp4'&&d===hash(mp4)));
    console.log('PASS inline data video, grouping on, source bytes preserved');
    await mount(webm,'mse','9004');await hover.click();
    await until(async()=>await prompt.count()===1);
    assert.equal(await post.locator('video').evaluate(v=>v.paused),true);
    await page.keyboard.press('Escape');
    await prompt.waitFor({state:'detached'});
    assert.equal(await count(),3);assert.equal((await files()).length,3);
    await footer.click();await until(async()=>await prompt.count()===1);
    assert.match((await report()).status,/Записать с начала/);
    await page.screenshot({path:path.join(artifacts,'video-stream.png'),clip:{x:1116,y:770,width:420,height:254},animations:'disabled'});
    await page.keyboard.press('Enter');
    await until(async()=>await count()===4);
    assert.equal((await files()).length,4);
    assert.ok((await files()).some(([name,d])=>name==='Пост 1000/pikabu-1000-001.webm'&&d!==hash(webm)));
    const recording=await config.evaluate(async()=>{
      const folder=await (await PCMediaDirectory.read()).getDirectoryHandle('Пост 1000');
      const file=await (await folder.getFileHandle('pikabu-1000-001.webm')).getFile();
      return new Uint8Array(await file.arrayBuffer()).toBase64();
    });
    const recorded=Buffer.from(recording,'base64');
    const audio=execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-i','pipe:0','-vn','-map','0:a:0',
      '-ac','1','-ar','16000','-f','s16le','pipe:1'],{input:recorded,windowsHide:true});
    assert.ok(audio.length>32000&&audio.some(x=>x>1&&x<254),'Recorded audio missing or silent');
    assert.equal(await prompt.count(),0);
    assert.equal(await post.locator('video').evaluate(v=>v.paused),true);
    await mount(mp4,'large','9005');
    await footer.click();await until(async()=>await count()===5);
    const padding=Buffer.alloc(66*1024*1024);padding.writeUInt32BE(padding.length);padding.write('free',4);
    const large=createHash('sha256').update(mp4).update(padding).digest('hex');
    assert.ok((await files()).some(([name,d])=>name.endsWith('.mp4')&&d===large));
    console.log('PASS >64 MiB video through real content/worker messaging and OPFS with byte identity');
    assert.equal(await sw.evaluate(()=>self.requests),0);
    assert.doesNotMatch(JSON.stringify(await get()),/pc-video:|data:video|blob:|pikabu-1000/);
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
    console.log('PASS MSE explicit prompt, Escape saves nothing, confirmed recording includes video and non-silent audio, player restored');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
