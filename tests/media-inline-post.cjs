// Real click → content script → worker → disposable OPFS directory. No
// external requests, no user media. Optionally replay only the known error GIF.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
if(process.platform==='win32'&&(process.env.TEMP?.length||0)>80)process.env.TEMP=process.env.TMP=__dirname;
const {launch,fixtureURL}=require('./harness.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex');
const prefix='R0lGODdh7gLoA8QAAP////76+f749//9/P3v7fGkmvbBuvnW0elyYvrg3f308uE6JPzq6P39/fz8/Pv7+/r6+vj4+Pb29vPz8/Dw8Ozs7ejo6JudorGyt4SHjsHDxmxv';
let stub=Buffer.from(prefix,'base64');
if(process.argv[2]){
  stub=fs.readFileSync(process.argv[2]);
  assert.equal(hash(stub),'dda7b6148d67d393a8e4127450e160375da1e5a6ec5877afb8d518de9e8184f8');
}
(async()=>{
  const {ctx,page,sw,get,patch,unexpected,errors}=await launch();
  const post=page.locator('article[data-story-id="1000"]');
  const area=post.locator('.story-block_type_image').first();
  const hover=page.locator('[data-pc-ui=media-item]');
  const footer=post.locator('[data-pc-ui=media]');
  const config=await ctx.newPage();
  const files=()=>config.evaluate(async()=>{
    const directory=await PCMediaDirectory.read(),out=[];
    for await(const [name,handle] of directory){
      const bytes=await (await handle.getFile()).arrayBuffer();
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      out.push([name,Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')]);
    }
    return out.sort(([a],[b])=>a.localeCompare(b));
  });
  const calls=()=>sw.evaluate(()=>self.requests);
  const cdp=await ctx.newCDPSession(page);
  async function toast(){
    const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});
    const read=n=>(n.nodeValue||'')+[...(n.children||[]),...(n.shadowRoots||[])].map(read).join('');
    return read(root);
  }
  async function until(fn){
    for(let i=0;i<60;i++){
      if(await fn())return;
      await page.waitForTimeout(70);
    }
    throw Error('Timed out: '+fn+'\nFiles '+JSON.stringify(await files())+'\nRequests '+JSON.stringify(await calls()));
  }
  try{
    await patch({autoHover:false,mediaByPost:false});
    await config.addInitScript(()=>{
      window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('Local',{create:true});
      chrome.permissions.contains=async req=>!!req.origins;
    });
    await config.goto(new URL('center.html#media',sw.url()).href);
    await config.getByRole('button',{name:'Выбрать папку на диске…'}).click();
    await until(async()=>(await get()).pcMediaMode==='directory');
    const remote='https://cs5.pikabu.ru/s/demo/replaced.gif';
    await sw.evaluate(({remote,stub})=>{
      self.requests=[];
      chrome.permissions.contains=async req=>!!req.origins;
      self.fetch=async url=>{
        self.requests.push(url);
        if(url!==remote)throw new Error('Unexpected request');
        const b=Uint8Array.from(atob(stub),c=>c.charCodeAt(0));
        return new Response(new ReadableStream({start(controller){
          for(const piece of [b.slice(0,7),b.slice(7,67),b.slice(67)])controller.enqueue(piece);
          controller.close();
        }}),{headers:{'Content-Type':'image/gif'}});
      };
    },{remote,stub:stub.toString('base64')});
    await page.bringToFront();await page.goto(fixtureURL);await footer.waitFor();
    const images=await area.evaluate(async(box,remote)=>{
      box.closest('article').dataset.adult='true';
      box.style.cssText='display:flex;gap:8px;align-items:center;height:220px;background:none';
      box.replaceChildren();
      const canvas=document.createElement('canvas');
      canvas.width=260;canvas.height=148;
      const c=canvas.getContext('2d');
      const images=[];
      for(const [index,color] of ['#227864','#4D569D','#AA6314'].entries()){
        c.fillStyle=color;c.fillRect(0,0,canvas.width,canvas.height);
        c.fillStyle='#FAF8FA';c.fillRect(90,36+index,75,60);
        const src=canvas.toDataURL();images.push(src);
        if(index===2)break;
        const img=new Image();
        img.id='image-'+index;
        img.style.cssText='display:block;width:220px;height:120px';
        img.dataset.largeImage=index?'/static/nsfw.gif':remote;
        img.src=index?URL.createObjectURL(await new Promise(resolve=>canvas.toBlob(resolve))):src;
        box.append(img);await img.decode();
      }
      return images;
    },remote);
    const digests=images.map(src=>hash(Buffer.from(src.split(',')[1],'base64')));
    const seen=async count=>((await get()).pcMediaSaved||[]).length===count;
    await post.locator('#image-0').hover();await hover.waitFor();await hover.click();
    await until(()=>seen(1));
    assert.deepEqual(await files(),[['pikabu-1000-001.png',digests[0]]]);
    await footer.click();await until(()=>seen(2));
    assert.deepEqual(await files(),[['pikabu-1000-001.png',digests[0]],['pikabu-1000-002.png',digests[1]]]);
    assert.deepEqual(await calls(),[]);
    assert.doesNotMatch(JSON.stringify(await get()),/data:image|blob:|replaced\.gif|nsfw\.gif/);
    console.log('PASS photo on hover and remaining blob via footer match both original PNGs byte-for-byte, no HTTP or raw data stored');
    await area.evaluate((box,remote)=>{
      const img=new Image();img.dataset.largeImage=remote;img.style.cssText='width:200px;height:140px';
      box.replaceChildren(img);
    },remote);
    await footer.click();await until(async()=>/прислал заглушку/i.test(await toast()));
    assert.deepEqual(await calls(),[remote]);
    assert.equal((await files()).length,2);assert.ok(await seen(2));
    console.log('PASS HTTP 200 with a split '+stub.length+' byte placeholder produced no file and no mark');
    await area.evaluate((box,src)=>{
      const img=box.querySelector('img');img.removeAttribute('data-large-image');
      box.closest('article').querySelector('[data-pc-ui=media]').addEventListener('click',()=>{
        setTimeout(()=>{img.src=src},210);
      },{capture:true,once:true});
    },images[2]);
    await footer.click();await until(()=>seen(3));
    assert.equal((await files()).length,3);assert.ok((await files()).some(([,d])=>d===digests[2]));
    assert.deepEqual(await calls(),[remote]);
    console.log('PASS image without a direct URL became available after the click, original bytes saved with no second click');
    const shown='https://cs5.pikabu.ru/s/demo/screen.png';
    await page.route(shown,r=>r.fulfill({contentType:'image/png',body:Buffer.from(images[0].split(',')[1],'base64')}));
    await sw.evaluate(({shown,source})=>{
      const previous=self.fetch;
      self.fetch=async url=>{
        if(url!==shown)return previous(url);
        self.requests.push(url);
        return new Response(Uint8Array.from(atob(source.split(',')[1]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/png'}});
      };
    },{shown,source:images[0]});
    await area.evaluate(async(box,{shown,remote})=>{
      delete box.closest('article').dataset.adult;
      const img=box.querySelector('img');img.src=shown;img.dataset.largeImage=remote;
      await img.decode();
    },{shown,remote});
    await footer.click();await until(()=>seen(4));
    assert.deepEqual(await calls(),[remote,remote,shown]);
    assert.equal((await files()).length,4);
    assert.equal((await files()).filter(([name,d])=>d===digests[0]&&name.endsWith('.png')).length,2);
    console.log('PASS public full-size URL returned the cover, only the PNG already displayed by that element was saved');
    await sw.evaluate(()=>{
      self.jobs=[];
      chrome.permissions.request=async()=>{
        const api={
          onChanged:{addListener(){}},
          search:async({id})=>self.jobs.filter(j=>j.id===id),
          download:async({url,filename})=>{
            self.jobs.push({id:42,state:'complete',url:url.slice(0,1024),filename,byExtensionId:chrome.runtime.id});
            return 42;
          }
        };
        Object.defineProperty(chrome,'downloads',{configurable:true,value:api});return true;
      };
    });
    await patch({pcMediaMode:'downloads'});
    await area.evaluate(async box=>{
      const canvas=document.createElement('canvas');
      canvas.width=320;canvas.height=170;
      const c=canvas.getContext('2d');c.fillStyle='#84934C';c.fillRect(0,0,320,170);
      const img=box.querySelector('img');
      img.src=URL.createObjectURL(await new Promise(resolve=>canvas.toBlob(resolve)));
      await img.decode();
    });
    await footer.click();await until(()=>seen(5));
    const jobs=await sw.evaluate(()=>self.jobs);
    assert.equal(jobs.length,1);assert.match(jobs[0].url,/^data:image\/png;base64,/);
    assert.equal(jobs[0].filename,'PikaClean/pikabu-1000-001.png');
    assert.deepEqual(await calls(),[remote,remote,shown]);
    assert.doesNotMatch(JSON.stringify(await get()),/data:image|blob:|replaced\.gif|screen\.png|nsfw\.gif/);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS blob in downloads mode prompted before conversion, acquired a saved mark and kept its filename');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
