// Trusted UI clicks in a clean Chromium profile. Only the transport inside
// the temporary offscreen document is replaced. No site or user files.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {launch,fixtureURL,ext,artifacts}=require('./harness.cjs');
const root=fs.realpathSync(__dirname);
const tmp=fs.mkdtempSync(path.join(root,'.pc-fast-'));
const copy=path.join(tmp,'extension');
if(process.platform==='win32')process.env.TEMP=process.env.TMP=tmp;
const pathOf=name=>path.join(tmp,name);
const run=(exe,args)=>execFileSync(exe,args,{cwd:tmp,windowsHide:true,maxBuffer:40*1024*1024});
const ff=(...args)=>run('ffmpeg',['-hide_banner','-nostdin','-v','error','-xerror',...args]);
function setup(){
  const av=['-f','lavfi','-i','testsrc2=size=256x144:rate=25:duration=6'];
  ff(...av,'-f','lavfi','-i','anoisesrc=color=white:amplitude=0.01:sample_rate=48000:duration=6:seed=9711',
    '-map','0:v:0','-map','1:a:0','-c:v','libx264','-threads:v','2','-preset','veryfast','-g','50','-bf','3',
    '-sc_threshold','0','-c:a','aac','-b:a','96k','-ar','48000','-t','6','clip.mp4');
  ff(...av,'-an','-c:v','libvpx-vp9','-threads','2','-speed','6','-g','25','player.webm');
  ff('-i','clip.mp4','-c','copy','-f','hls','-hls_time','2','-hls_playlist_type','vod',
    '-hls_segment_filename','video-%d.ts','video.m3u8');
  ff('-i','clip.mp4','-c','copy','-f','hls','-hls_time','2','-hls_playlist_type','vod','-hls_segment_type','fmp4',
    '-hls_segment_filename','frag-%d.m4s','frag.m3u8');
  ff('-i','clip.mp4','-c','copy','-f','dash','-seg_duration','2','-use_timeline','1','-use_template','1',
    '-adaptation_sets','id=0,streams=v id=1,streams=a','stream.mpd');
  fs.writeFileSync(pathOf('master.m3u8'),'#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=600000,CODECS="avc1.4d401e,mp4a.40.2"\nvideo.m3u8');
  fs.writeFileSync(pathOf('secret-stream.m3u8'),'#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="ignored.key"\n#EXTINF:6,\npart.ts\n#EXT-X-ENDLIST');
  const bytes={};
  for(const name of fs.readdirSync(tmp))if(/\.(?:m3u8|mpd|m4s|ts|mp4)$/.test(name))
    bytes[name]=fs.readFileSync(pathOf(name)).toString('base64');
  fs.cpSync(ext,copy,{recursive:true});
  // Grant downloads only in the temporary profile. The real package keeps it optional.
  const pathManifest=path.join(copy,'manifest.json');
  const spec=JSON.parse(fs.readFileSync(pathManifest,'utf8'));
  spec.optional_permissions=spec.optional_permissions.filter(p=>p!=='downloads');
  spec.permissions.push('downloads');
  fs.writeFileSync(pathManifest,JSON.stringify(spec));
  // Record requests in the disposable document only. Abort every other I/O.
  const owner=path.join(copy,'media-object.html');
  fs.writeFileSync(owner,fs.readFileSync(owner,'utf8').replace('<head>','<head><script src="test-fixture.js"></script>'));
  fs.writeFileSync(path.join(copy,'test-fixture.js'),'const fixture='+JSON.stringify(bytes)+';\n'+
    'self.fetch='+fixtureFetch.toString()+';');
}
async function fixtureFetch(url,options){
  const u=new URL(url),name=u.pathname.split('/').pop();
  if(u.origin!=='https://cs5.pikabu.ru'||options.redirect!=='error'||options.credentials!=='include'||!fixture[name])throw Error('Unexpected request');
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(resolve,u.pathname.includes('/slow/')?1600:name==='video-2.ts'?950:name.endsWith('ts')?140:60);
    options.signal.addEventListener('abort',()=>{clearTimeout(timer);reject(Error('aborted'))},{once:true});
  });
  return new Response(Uint8Array.fromBase64(fixture[name]));
}
(async()=>{
  let ctx;
  try{
    setup();
    const browser=await launch(copy);ctx=browser.ctx;
    const {page,sw,patch,get,unexpected,errors}=browser;
    const config=await ctx.newPage(),post=page.locator('article[data-story-id="1000"]');
    const footer=post.locator('[data-pc-ui=media]'),hover=page.locator('[data-pc-ui=media-item]');
    const transfer=page.locator('[data-pc-ui=video-transfer]'),record=page.locator('[data-pc-ui=video-copy]');
    const cdp=await ctx.newCDPSession(page);
    async function status(){
      const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});
      const messages=[];
      const text=n=>(n.nodeValue||'')+(n.children||[]).map(text).join('');
      function visit(n){
        if(n.attributes?.includes('notice')||n.attributes?.includes('video-copy'))messages.push(text(n));
        for(const child of [...n.children||[],...n.shadowRoots||[]])visit(child);
      }
      visit(root);return messages.join(' ');
    }
    const count=async()=>((await get()).pcMediaSaved||[]).length;
    const docs=()=>sw.evaluate(async()=>(await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length);
    async function until(fn){
      for(let i=0;i<80;i++){if(await fn())return;await page.waitForTimeout(80)}
      throw Error('Timed out: '+fn+' '+await status()+' docs='+await docs()+' marks='+await count());
    }
    await patch({autoHover:false});
    await config.addInitScript(()=>{
      window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('Video',{create:true});
      chrome.permissions.contains=async req=>!!req.origins;
    });
    await config.goto(new URL('center.html#media',sw.url()).href);
    await config.getByRole('button',{name:'Выбрать папку на диске…'}).click();
    await until(async()=>(await get()).pcMediaMode==='directory');
    await sw.evaluate(()=>{
      self.grants=0;
      chrome.permissions.contains=async req=>!!req.origins&&!!self.grants;
      chrome.permissions.request=async req=>{
        if(req.origins?.[0]!=='https://*.pikabu.ru/*')return false;
        self.grants++;return true;
      };
    });
    await page.bringToFront();await page.goto(fixtureURL);await footer.waitFor();
    await post.evaluate(async(card,data)=>{
      const area=card.querySelector('.story-block_type_image');card.dataset.adult='true';
      area.className='story-block story-block_type_video';area.style.cssText='display:block;width:480px;height:270px;background:none';
      const video=document.createElement('video');video.muted=true;video.preload='auto';
      video.width=480;video.height=270;area.replaceChildren(video);area.dataset.role='player';
      const event=(el,type)=>new Promise(resolve=>el.addEventListener(type,resolve,{once:true}));
      const loaded=event(video,'loadeddata'),media=new MediaSource();window.testMedia=media;
      const open=event(media,'sourceopen');video.src=URL.createObjectURL(media);await open;
      const buffer=media.addSourceBuffer('video/webm; codecs="vp9"'),ready=event(buffer,'updateend');
      buffer.appendBuffer(Uint8Array.fromBase64(data));await ready;media.endOfStream();await loaded;
      const done=event(video,'seeked');video.currentTime=1.25;await done;
    },fs.readFileSync(pathOf('player.webm')).toString('base64'));
    const player=post.locator('video');
    async function mount(name,id){
      await page.mouse.move(2,2);
      await player.evaluate((v,{name,id})=>{
        v.parentNode.dataset.videoId=id;
        v.parentNode.dataset.hls='https://cs5.pikabu.ru/s/'+name;
      },{name,id});
      await player.hover();await hover.waitFor();
    }
    const listed=()=>config.evaluate(async()=>{
      const names=[];for await(const [name] of await PCMediaDirectory.read())names.push(name);
      return names.sort();
    });
    async function verify(n){
      await until(async()=>await count()===n);
      await until(async()=>!(await docs())&&!(await transfer.count()));
      assert.equal(await record.count(),0);
      assert.deepEqual(await player.evaluate(v=>[v.paused,v.currentTime]),[true,1.25]);
      const name='pikabu-1000-001'+(n>1?' ('+(n-1)+')':'')+'.mp4';
      assert.ok((await listed()).includes(name));
      const data=await config.evaluate(async name=>{
        const file=await (await (await PCMediaDirectory.read()).getFileHandle(name)).getFile();
        return new Uint8Array(await file.arrayBuffer()).toBase64();
      },name);
      fs.writeFileSync(pathOf(name),Buffer.from(data,'base64'));
      const info=JSON.parse(run('ffprobe',['-v','error','-show_entries','stream=codec_name,codec_type:format=duration','-of','json',name]));
      assert.ok(Math.abs(+info.format.duration-6)<.08);
      assert.deepEqual(info.streams.map(x=>x.codec_name).sort(),['aac','h264']);
      ff('-i',name,'-f','null','-');
    }
    await mount('master.m3u8','8111');
    await hover.click();
    await until(async()=>await transfer.count()===1);
    await until(async()=>/Доступ к видео Пикабу/.test(await status()));
    await page.keyboard.press('Enter');
    await until(async()=>/2 из 3 частей/.test(await status()));
    assert.equal(await sw.evaluate(()=>self.grants),1);
    await page.screenshot({path:path.join(artifacts,'video-parts.png'),clip:{x:1116,y:770,width:420,height:254}});
    await verify(1);
    await footer.click();await until(async()=>/уже скачано/i.test(await status()));
    assert.equal((await listed()).length,1);
    console.log('PASS real HLS manifest → parallel TS → dedicated worker → MP4 with sound, playback unchanged and no duplicate');
    await mount('stream.mpd','8222');
    await footer.click();await verify(2);
    console.log('PASS real DASH XML → video/audio fragments → single MP4 by footer click');
    await mount('slow/video.m3u8','8333');await hover.click();
    await until(async()=>await transfer.count()===1);
    await until(async()=>await docs()===1);
    await page.keyboard.press('Escape');
    await until(async()=>!(await transfer.count())&&!(await docs()));
    await mount('secret-stream.m3u8','8444');await hover.click();
    await until(async()=>/поток защищён/i.test(await status()));
    await until(async()=>!(await docs()));
    assert.equal(await count(),2);assert.equal((await listed()).length,2);
    assert.equal(await record.count(),0);
    await mount('frag.m3u8','8445');await hover.click();
    await until(async()=>await transfer.count()===1);
    await config.bringToFront();
    await verify(3);
    await page.bringToFront();
    console.log('PASS HLS fragmented MP4 with initialization segment after switching tabs');
    const files=pathOf('downloads');
    fs.mkdirSync(files);
    await cdp.send('Browser.setDownloadBehavior',{behavior:'allowAndName',downloadPath:files});
    await patch({pcMediaMode:'downloads'});
    await mount('master.m3u8','8555');await hover.click();
    await until(async()=>await count()===4);
    await until(async()=>!(await docs())&&!(await transfer.count()));
    const native=await sw.evaluate(async()=>{
      const [row]=await chrome.downloads.search({state:'complete'});
      return {file:row.filename,mime:row.mime,ours:row.byExtensionId===chrome.runtime.id};
    });
    assert.ok(native.ours&&native.mime==='video/mp4');
    const actual=fs.realpathSync(native.file);
    assert.equal(path.dirname(actual),fs.realpathSync(files));
    assert.deepEqual(await player.evaluate(v=>[v.paused,v.currentTime]),[true,1.25]);
    ff('-i',actual,'-f','null','-');
    assert.equal(fs.statSync(actual).size,fs.statSync(pathOf('pikabu-1000-001.mp4')).size);
    console.log('PASS native Chromium downloads receives a complete MP4 after stream assembly and releases the temporary document');
    assert.doesNotMatch(JSON.stringify(await get()),/m3u8|stream\.mpd|video-\d\.ts|cs5\.pikabu\.ru/);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS cancellation and protected playlist stop before writing, no URLs stored and no offscreen document left');
  }finally{
    await ctx?.close();
    const actual=fs.realpathSync(tmp);
    assert.ok(actual===tmp&&path.dirname(actual)===root&&/^\.pc-fast-[A-Za-z0-9]+$/.test(path.basename(tmp)));
    fs.rmSync(actual,{recursive:true,maxRetries:5,retryDelay:120});
  }
})().catch(err=>{console.error(err);process.exitCode=1});
