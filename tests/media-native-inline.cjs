// Real Chromium downloads API. No HTTP, existing user profiles or download folders.
// Only this temporary manifest promotes the optional downloads permission.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {launch,ext}=require('./harness.cjs');

async function run(){
  const root=fs.realpathSync(__dirname);
  const testDir=fs.mkdtempSync(path.join(root,'.pc-inline-'));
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
    // CDP's sandbox overrides preferred filenames on some Chromium builds.
    // Check the actual isolated file after each transfer, before the next.
    await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:files});
    assert.equal(page.url(),'about:blank');
    assert.equal(await sw.evaluate(()=>chrome.permissions.contains({permissions:['downloads']})),true);
    console.log('Chromium',ctx.browser().version());
    for(const [index,size] of [[1,10],[2,512],[3,850]]){
      const url=await page.evaluate(size=>{
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=size;
        const c=canvas.getContext('2d'),im=c.createImageData(size,size);
        let seed=1209;
        for(let i=0;i<im.data.length;i+=4){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          im.data[i]=seed>>>24;im.data[i+1]=(seed>>>16)&255;im.data[i+2]=(seed>>>8)&255;im.data[i+3]=255;
        }
        c.putImageData(im,0,0);
        return canvas.toDataURL('image/png');
      },size);
      assert.match(url,/^data:image\/png;base64,/);
      const bytes=Buffer.from(url.split(',')[1],'base64');
      const filename='PikaClean/pikabu-9001-00'+index+'.png';
      const report=await sw.evaluate(async({url,filename})=>{
        const id=await chrome.downloads.download({url,filename,conflictAction:'uniquify',saveAs:false});
        const snapshots=[];
        for(let n=0;n<100;n++){
          const [item]=await chrome.downloads.search({id});
          if(item){
            const {state,exists,bytesReceived,totalBytes,fileSize,mime,danger,error}=item;
            if(state!==snapshots.at(-1)?.state)snapshots.push({state,urlLength:item.url?.length,urlMatches:item.url===url,
              finalUrlLength:item.finalUrl?.length,finalMatches:item.finalUrl===url,
              prefix:item.url===url.slice(0,1024),suffix:item.url?.endsWith(url.slice(-64)),
              byExtension:item.byExtensionId===chrome.runtime.id,exists,bytesReceived,totalBytes,fileSize,mime,danger,error});
            if(state!=='in_progress')return {id,snapshots,actual:item.filename};
          }
          await new Promise(r=>setTimeout(r,80));
        }
        return {id,snapshots};
      },{url,filename});
      console.log(JSON.stringify({size,bytes:bytes.length,urlLength:url.length,id:report.id,search:report.snapshots}));
      const final=report.snapshots.at(-1);
      assert.equal(final?.state,'complete');
      assert.equal(final.byExtension,true);assert.equal(final.exists,true);
      assert.equal(final.mime,'image/png');assert.equal(final.fileSize,bytes.length);
      assert.equal(final.bytesReceived,bytes.length);assert.equal(final.error,undefined);
      // Chromium 151 keeps only the first 1024 characters of a completed
      // data URL. A build which preserves the original is also valid.
      assert.ok(final.urlMatches||final.prefix,'search returned an unrelated data URL');
      assert.equal(final.urlLength,final.finalUrlLength);
      const mark=await sw.evaluate(async({url,id})=>{
        await PCMediaHistory.started(url,id);
        return (await PCMediaHistory.inspect([url]))[0];
      },{url,id:report.id});
      assert.equal(mark,'saved','A shortened URL must not lose a successful download');
      const real=fs.realpathSync(report.actual);
      assert.ok(real.startsWith(fs.realpathSync(files)+path.sep));
      assert.ok(fs.readFileSync(real).equals(bytes),'PNG bytes changed');
      console.log('PASS native download identical to the generated PNG',size,bytes.length,path.relative(files,real));
    }
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  }finally{
    chromium.launchPersistentContext=realLaunch;
    await ctx?.close();
    const actual=fs.realpathSync(testDir);
    assert.ok(actual===testDir&&path.dirname(actual)===root&&/^\.pc-inline-[a-zA-Z0-9]+$/.test(path.basename(actual)));
    fs.rmSync(actual,{recursive:true,maxRetries:5,retryDelay:120});
  }
}
run().catch(e=>{console.error(String(e).slice(0,600));process.exitCode=1});
