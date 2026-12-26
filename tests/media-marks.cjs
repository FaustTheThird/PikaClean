// Real extension and a disposable OPFS directory. CDP inspects only the
// extension's own closed-shadow buttons and toast in this test fixture.
const assert=require('node:assert/strict');
const path=require('node:path');
if(process.platform==='win32'&&(process.env.TEMP?.length||0)>80)process.env.TEMP=process.env.TMP=__dirname;
const {launch,fixtureURL,artifacts}=require('./harness.cjs');

(async()=>{
  const {ctx,page,sw,patch,get,unexpected,errors}=await launch();
  const post=page.locator('article[data-story-id="1000"]');
  const hover=page.locator('[data-pc-ui="media-item"]');
  const footer=post.locator('[data-pc-ui="media"]');
  const photo=post.locator('#north-photo');
  const first='https://cs5.pikabu.ru/s/demo/north_lg.jpg';
  const second='https://cs7.pikabu.ru/s/demo/river.gif';
  const dialogs=[];
  page.on('dialog',async dialog=>{dialogs.push(dialog.type());await dialog.dismiss()});
  const config=await ctx.newPage();config.setDefaultTimeout(4500);
  const cdp=await ctx.newCDPSession(page);
  const log=()=>sw.evaluate(()=>self.mediaRequests);
  const files=()=>config.evaluate(async()=>{
    const directory=await PCMediaDirectory.read(),out=[];
    for await(const [name,handle] of directory)out.push([name,await (await handle.getFile()).text()]);
    return out.sort(([a],[b])=>a.localeCompare(b));
  });
  const expected=[
    ['pikabu-1000-001.jpg','photo'],['pikabu-1000-002.gif','gif'],['pikabu-1000-001 (1).jpg','photo']
  ];
  const listed=n=>expected.slice(0,n).sort(([a],[b])=>a.localeCompare(b));
  async function check(fn){
    const until=Date.now()+5000;
    do{
      if(await fn())return;
      await page.waitForTimeout(70);
    }while(Date.now()<until);
    throw new Error('Timed out: '+fn+'\nState '+JSON.stringify(await controls())+
      '\nRequests '+JSON.stringify(await log())+'\nFiles '+JSON.stringify(await files()));
  }
  async function controls(){
    const {root}=await cdp.send('DOM.getDocument',{depth:-1,pierce:true});
    const result={};
    const attr=(node,key)=>{
      const pairs=node.attributes||[];
      for(let i=0;i<pairs.length;i+=2)if(pairs[i]===key)return pairs[i+1];
    };
    function inspect(node,kind){
      if(kind==='flyout'&&attr(node,'role')==='status'&&attr(node,'hidden')===undefined){
        const text=n=>n.nodeType===3?n.nodeValue:(n.children||[]).map(text).join('');
        result.toast=text(node);
      }else if(kind!=='flyout'&&node.localName==='button'){
        result[kind]={saved:attr(node,'data-pc-saved')==='',busy:attr(node,'aria-busy')==='true'};
      }
      for(const child of node.children||[])inspect(child,kind);
    }
    function visit(node,id){
      if(node.localName==='article')id=attr(node,'data-story-id');
      const kind=attr(node,'data-pc-ui');
      if(kind==='flyout'||kind==='media-item'||kind==='media'&&id==='1000'){
        assert.equal(attr(node,'data-pc-saved'),undefined,'The public host exposes the saved state');
        for(const shadow of node.shadowRoots||[]){
          assert.equal(shadow.shadowRootType,'closed');
          inspect(shadow,kind);
        }
      }
      for(const child of node.children||[])visit(child,id);
    }
    visit(root);
    return result;
  }
  async function marked(kind,yes){
    await check(async()=>{
      const state=(await controls())[kind];
      return state&&!state.busy&&state.saved===yes;
    });
  }
  async function afterWrite(n){
    await check(async()=>JSON.stringify(await files())===JSON.stringify(listed(n)));
    assert.deepEqual(await log(),[first,second,first].slice(0,n));
  }
  async function fingerprints(count){
    await check(async()=>((await get()).pcMediaSaved||[]).length===count);
    const data=await get();
    assert.equal(new Set(data.pcMediaSaved||[]).size,count);
    for(const mark of data.pcMediaSaved||[])assert.match(mark,/^[a-f0-9]{64}$/);
    assert.doesNotMatch(JSON.stringify(data),/north_lg|river\.gif|pikabu-1000-00|cs[57]\.pikabu\.ru/);
  }
  async function point(target){
    await page.mouse.move(8,8);
    await target.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await target.hover();
    await hover.waitFor();
    await check(async()=>{
      const a=await target.boundingBox(),b=await hover.boundingBox();
      return a&&b&&b.x>=a.x&&b.y>=a.y&&b.x+b.width<=a.x+a.width+1&&b.y+b.height<=a.y+a.height+1;
    });
  }
  async function fixture(){
    await footer.waitFor();
    await post.evaluate((article,{first,second})=>{
      const area=article.querySelector('.story-block_type_image');
      area.style.height=(area.clientWidth/1.73)+'px';
      area.innerHTML='<img id="north-photo" class="story-image__image" alt="" style="display:block;width:100%;height:100%" data-large-image="'+first+'">';
      area.insertAdjacentHTML('afterend','<div class="story-block_type_image" style="background:none;aspect-ratio:auto">'+
        '<img id="river" alt="" style="display:block;width:360px;height:120px;background:#215568" data-large-image="'+second+'"></div>');
    },{first,second});
    await point(photo);
  }
  try{
    await patch({autoHover:false,mediaByPost:false});
    await config.addInitScript(()=>{
      window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('Saved',{create:true});
      chrome.permissions.contains=async req=>!!req.origins;
      chrome.permissions.request=async()=>{throw Error('Unexpected permission prompt')};
    });
    await config.goto(new URL('center.html#media',sw.url()).href);
    await config.getByRole('button',{name:'Выбрать папку на диске…'}).click();
    await check(async()=>(await get()).pcMediaMode==='directory');
    await sw.evaluate(({first,second})=>{
      self.mediaRequests=[];
      chrome.permissions.contains=async req=>!!req.origins;
      chrome.permissions.request=async()=>{throw Error('Unexpected permission prompt')};
      self.fetch=async url=>{
        self.mediaRequests.push(url);
        if(url!==first&&url!==second)throw Error('Unexpected URL');
        return new Response(url===first?'photo':'gif',{headers:{'Content-Type':url===first?'image/jpeg':'image/gif'}});
      };
    },{first,second});
    await page.bringToFront();await page.goto(fixtureURL);await fixture();
    await marked('media-item',false);await marked('media',false);
    assert.deepEqual(await log(),[]);
    await hover.click();
    await afterWrite(1);await marked('media-item',true);await marked('media',false);await fingerprints(1);
    await page.waitForTimeout(280);
    await post.locator('.story-block_type_image').first().screenshot({path:path.join(artifacts,'media-saved.png'),animations:'disabled'});
    await hover.click();
    await check(async()=>/уже|повтор|shift/i.test((await controls()).toast||''));
    await page.waitForTimeout(160);
    await afterWrite(1);assert.deepEqual(dialogs,[]);
    console.log('PASS saved marker inside closed shadow, ordinary click shows toast without duplicate or prompt');
    await page.reload();await fixture();
    await marked('media-item',true);await marked('media',false);
    await point(post.locator('#river'));await marked('media-item',false);
    await footer.click();
    await afterWrite(2);await marked('media',true);
    await point(post.locator('#river'));await marked('media-item',true);
    await point(photo);await marked('media-item',true);
    await hover.click({modifiers:['Shift']});
    await afterWrite(3);await marked('media-item',true);await marked('media',true);await fingerprints(2);
    console.log('PASS marks after reload, footer downloads only missing GIF with original index, Shift creates a copy');
    await config.bringToFront();
    await config.getByRole('button',{name:'Очистить отметки',exact:true}).click();
    await page.bringToFront();await marked('media',false);await fingerprints(0);
    await point(photo);await marked('media-item',false);
    await point(post.locator('#river'));await marked('media-item',false);
    await afterWrite(3);
    await page.reload();await fixture();await marked('media-item',false);await marked('media',false);
    await afterWrite(3);
    assert.deepEqual(dialogs,[]);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS clearing marks updates open tabs without deleting the three saved files, reload stays clear');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
