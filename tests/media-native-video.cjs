// Real Chromium downloads API. No HTTP, existing user profiles or download folders.
// Only this temporary manifest promotes the optional downloads permission.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {launch,ext}=require('./harness.cjs');

async function run(){
  const root=fs.realpathSync(__dirname);
  const testDir=fs.mkdtempSync(path.join(root,'.pc-video-'));
  const copy=path.join(testDir,'extension'),profile=path.join(testDir,'profile');
  const files=path.join(testDir,'files');
  const realLaunch=chromium.launchPersistentContext;
  let ctx;
  try{
    fs.cpSync(ext,copy,{recursive:true});
    const manifestFile=path.join(copy,'manifest.json');
    const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
    assert.ok(manifest.optional_permissions.includes('downloads'));
    manifest.optional_permissions=manifest.optional_permissions.filter(k=>k!=='downloads');
    manifest.permissions.push('downloads');
    assert.ok(manifest.permissions.includes('offscreen'));
    fs.writeFileSync(manifestFile,JSON.stringify(manifest));
    fs.mkdirSync(files);
    fs.mkdirSync(path.join(profile,'Default'),{recursive:true});
    fs.writeFileSync(path.join(profile,'Default','Preferences'),JSON.stringify({
      download:{default_directory:files,prompt_for_download:false,directory_upgrade:true},
      savefile:{default_directory:files}
    }));
    // Reuse the normal isolated harness with the temporary profile, extension
    // and download paths. Restore the launcher immediately after launch.
    chromium.launchPersistentContext=async function(_unused,opts){
      assert.ok(opts.args.includes('--host-resolver-rules=MAP * ~NOTFOUND'));
      const args=opts.args.map(arg=>arg==='--disable-extensions-except='+ext?'--disable-extensions-except='+copy:
        arg==='--load-extension='+ext?'--load-extension='+copy:arg);
      ctx=await realLaunch.call(chromium,profile,{...opts,args,offline:true,downloadsPath:files,acceptDownloads:true});
      return ctx;
    };
    const {page,sw,errors,unexpected}=await launch();
    chromium.launchPersistentContext=realLaunch;
    const cdp=await ctx.newCDPSession(page);
    // Force per-transfer sandbox paths, including simultaneous downloads.
    await cdp.send('Browser.setDownloadBehavior',{behavior:'allowAndName',downloadPath:files});
    assert.equal(page.url(),'about:blank');
    assert.equal(await sw.evaluate(()=>chrome.permissions.contains({permissions:['downloads']})),true);
    console.log('Chromium',ctx.browser().version());
    const source=await page.evaluate(async()=>{
      const canvas=document.createElement('canvas');
      canvas.width=160;canvas.height=120;
      const paint=canvas.getContext('2d'),stream=canvas.captureStream(20);
      if(stream.getAudioTracks().length)throw Error('No audio expected');
      const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'}),chunks=[];
      const done=new Promise((resolve,reject)=>{
        recorder.ondataavailable=e=>chunks.push(e.data);
        recorder.onerror=e=>reject(e.error);
        recorder.onstop=resolve;
      });
      recorder.start();
      for(let n=0;n<12;n++){
        paint.fillStyle='#132741';paint.fillRect(0,0,160,120);
        paint.fillStyle='#8cddaa';paint.fillRect(n*10,50,24,24);
        await new Promise(resolve=>setTimeout(resolve,55));
      }
      recorder.stop();await done;
      stream.getTracks().forEach(t=>t.stop());
      return new Uint8Array(await new Blob(chunks).arrayBuffer()).toBase64();
    });
    const sample=Buffer.from(source,'base64');
    assert.equal(sample.readUInt32BE(),0x1a45dfa3);
    const start=multis=>sw.evaluate(async({source,multis})=>{
      const unit=new Blob([Uint8Array.fromBase64(source)],{type:'video/webm;codecs=vp8'});
      return Promise.all(multis.map(async(n,i)=>{
        const video=n===1?unit:new Blob(new Array(n).fill(unit),{type:'video/webm'});
        const id=await PC.downloadVideoBlob(video,'PikaClean/Пост 811/pikabu-811-00'+(i+1)+'.webm');
        const [item]=await chrome.downloads.search({id});
        return {id,initial:item?.state};
      }));
    },{source,multis});
    async function check(id,n){
      const report=await sw.evaluate(async id=>{
        for(let i=0;i<200;i++){
          const [job]=await chrome.downloads.search({id});
          if(job&&job.state!=='in_progress'){
            const {filename,mime,error,state,fileSize,bytesReceived,exists}=job;
            return {filename,mime,error,state,fileSize,bytesReceived,exists,
              native:job.byExtensionId===chrome.runtime.id,blob:job.url.startsWith('blob:'+chrome.runtime.getURL('')),
              finalSame:job.finalUrl===job.url};
          }
          await new Promise(resolve=>setTimeout(resolve,100));
        }
      },id);
      assert.ok(report,'Download timed out');
      assert.equal(report.state,'complete');assert.equal(report.error,undefined);
      assert.equal(report.native,true);assert.equal(report.blob,true);
      assert.equal(report.mime,'video/webm');assert.equal(report.finalSame,true);
      assert.equal(report.exists,true);assert.equal(report.bytesReceived,n*sample.length);
      assert.equal(report.fileSize,n*sample.length);
      const real=fs.realpathSync(report.filename);
      assert.ok(real.startsWith(fs.realpathSync(files)+path.sep));
      const chunk=Buffer.alloc(sample.length*Math.min(512,n));
      for(let start=0;start<chunk.length;start+=sample.length)sample.copy(chunk,start);
      const buffer=Buffer.alloc(chunk.length),fd=fs.openSync(real,'r');
      try{
        let left=n*sample.length;
        while(left>0){
          const take=Math.min(left,chunk.length);
          assert.equal(fs.readSync(fd,buffer,0,take),take);
          assert.ok(buffer.subarray(0,take).equals(chunk.subarray(0,take)),'Blob bytes changed');
          left-=take;
        }
      }finally{fs.closeSync(fd)}
      console.log('PASS byte-exact WebM transport',report.fileSize);
    }
    const closed=async()=>{
      for(let i=0;i<50;i++){
        if(await sw.evaluate(async()=>(await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length===0))return;
        await page.waitForTimeout(100);
      }
      throw Error('Offscreen document leaked');
    };
    const tab=await ctx.newPage();
    await tab.goto(new URL('media-object.html',sw.url()).href);
    await tab.evaluate(()=>chrome.runtime.sendMessage({type:'pc-object',op:'put',key:'tab',
      blob:new Blob(['tab'],{type:'video/webm'})}).catch(()=>{}));
    await closed();
    const [small]=await start([1]);
    console.log('single',small);await check(small.id,1);await closed();
    assert.deepEqual(await sw.evaluate(async id=>{
      const key='pc-video:1000:1:160x120:760:123';
      await PCMediaHistory.started(key,id);
      return PCMediaHistory.inspect([key]);
    },small.id),['saved'],'completed extension blob must be marked saved');
    console.log('PASS actual extension Blob URL recognised by the download history');
    const counts=[Math.ceil(66*1024*1024/sample.length),2];
    const jobs=await start(counts);
    console.log('concurrent',jobs);
    assert.notEqual(jobs[0].id,jobs[1].id);
    await Promise.all(jobs.map((job,i)=>check(job.id,counts[i])));await closed();
    const rejected=await sw.evaluate(async source=>{
      const api=chrome.downloads,native=api.download;
      try{
        api.download=async()=>{throw Error('rejected for test')};
        const blob=new Blob([Uint8Array.fromBase64(source)],{type:'video/webm'});
        await PC.downloadVideoBlob(blob,'rejected.webm');
      }catch(e){return e.message}
      finally{api.download=native}
    },source);
    assert.equal(rejected,'rejected for test');
    await closed();
    console.log('PASS isolated extension tab and offscreen cleanup after a rejected download');
    // Create a real transfer with only the offscreen record, as if a worker
    // had lost its in-memory map before observing a terminal event.
    const orphan=await sw.evaluate(async source=>{
      const url=chrome.runtime.getURL('media-object.html')+'?owner='+crypto.randomUUID();
      await chrome.offscreen.createDocument({url,reasons:['BLOBS'],justification:'Local recovery test'});
      const window=(await clients.matchAll({includeUncontrolled:true,type:'window'})).find(w=>w.url===url);
      const key=crypto.randomUUID();
      function ask(op,data){
        return new Promise((resolve,reject)=>{
          const ch=new MessageChannel(),timer=setTimeout(()=>reject(Error('Missing offscreen response')),3000);
          ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();resolve(e.data)};
          window.postMessage({type:'pc-object',op,key,...data},[ch.port2]);
        });
      }
      const blob=new Blob([Uint8Array.fromBase64(source)],{type:'video/webm'});
      const object=await ask('put',{blob});
      const id=await chrome.downloads.download({url:object.url,filename:'recovery.webm',saveAs:false});
      await ask('bind',{id});
      return id;
    },source);
    await check(orphan,1);
    const count=()=>tab.evaluate(async()=>(await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length);
    assert.equal(await count(),1,'offscreen record must still exist before restart');
    const observer=await ctx.newCDPSession(tab);
    let running;
    observer.on('ServiceWorker.workerVersionUpdated',({versions})=>{
      const found=versions.find(v=>v.scriptURL===sw.url()&&v.runningStatus==='running');
      if(found)running=found.versionId;
    });
    await observer.send('ServiceWorker.enable');
    await tab.waitForTimeout(100);
    if(running)await observer.send('ServiceWorker.stopWorker',{versionId:running});
    for(let i=0;i<100&&await count();i++)await tab.waitForTimeout(250);
    assert.equal(await count(),0,'worker did not recover and release the orphan');
    console.log('PASS recovery of an untracked local transfer, explicit worker stop',!!running);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  }finally{
    chromium.launchPersistentContext=realLaunch;
    await ctx?.close();
    const actual=fs.realpathSync(testDir);
    assert.ok(actual===testDir&&path.dirname(actual)===root&&/^\.pc-video-[a-zA-Z0-9]+$/.test(path.basename(actual)));
    fs.rmSync(actual,{recursive:true,maxRetries:5,retryDelay:120});
  }
}
run().catch(e=>{console.error(String(e).slice(0,600));process.exitCode=1});
