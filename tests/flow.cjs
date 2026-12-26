// Real unpacked extension, local feed with Chromium's scroll compensation off.
const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');

(async()=>{
  const {ctx,page:p,patch,profiles,errors,unexpected}=await launch();
  const post=id=>p.locator('article[data-story-id="'+id+'"]');
  const top=id=>post(id).evaluate(el=>el.getBoundingClientRect().top);
  const settle=()=>p.evaluate(()=>new Promise(done=>{
    let n=7;function tick(){if(--n)requestAnimationFrame(tick);else done()}requestAnimationFrame(tick);
  }));
  const seek=async id=>{
    await post(id).evaluate(el=>scrollBy({top:el.getBoundingClientRect().top-135,behavior:'instant'}));
    await settle();
    return top(id);
  };
  const still=async(id,value)=>{
    await settle();const now=await top(id);
    assert.ok(Math.abs(value-now)<2,'Expected '+id+' at '+value+'px. Actual '+now+'px');
  };
  async function seed(){
    await p.evaluate(()=>{
      document.documentElement.style.overflowAnchor='none';
      history.scrollRestoration='manual';
      const root=document.querySelector('.stories-feed__container');
      const source=document.querySelector('[data-story-id="1003"]');
      const chunk=document.createDocumentFragment();
      for(let id=6000;id<6080;id++){
        const card=source.cloneNode(true);
        for(const node of card.querySelectorAll('[data-pc-ui]'))node.remove();
        for(const attr of [...card.attributes])if(attr.name.startsWith('data-pc-'))card.removeAttribute(attr.name);
        card.dataset.storyId=id;
        const link=card.querySelector('.story__title-link');
        link.href='/story/control';link.textContent='Материал '+id;
        card.querySelector('.story__content-inner p').textContent='Запись '+id;
        if(id===6001){
          const image=document.createElement('div');
          image.className='story-block story-block_type_image';
          image.style.cssText='background:none;aspect-ratio:auto';
          image.innerHTML='<img id="photo" src="/concept.png" style="display:block;width:380px;height:auto">'+
            '<picture><img id="other" src="/concept.png" style="width:160px"></picture><video muted></video>';
          card.querySelector('.story__content-inner').append(image);
        }
        if(id===6042||id===6044)card.querySelector('.tags__tag').textContent='Контент нейросетей';
        chunk.append(card);
      }
      root.replaceChildren(chunk);scrollTo(0,0);
    });
    await post(6001).waitFor();
    await p.waitForFunction(()=>document.querySelector('#photo')?.naturalWidth>0);
    await settle();
  }
  const memory=()=>p.evaluate(()=>JSON.parse(sessionStorage.getItem('PikaClean.opened.v4')));
  try{
    await patch({autoHover:false,protectReading:false,ruleActions:{ai:'collapse'}});
    await p.goto(fixtureURL);
    await seed();
    const first=await seek(6041);
    await post(6010).evaluate(async el=>{
      for(let i=1;i<=5;i++){
        await new Promise(requestAnimationFrame);
        el.style.paddingBottom=68*i+'px';
      }
    });
    await still(6041,first);
    await patch({fragments:['Запись 6003','Запись 6006']});
    await post(6003).waitFor({state:'hidden'});
    await still(6041,first);
    await patch({fragments:[]});await post(6003).waitFor();
    await still(6041,first);
    assert.equal(await p.locator('#photo').getAttribute('src'),'/concept.png');
    console.log('PASS content resize, hidden/restored articles above viewport and default media opt-out');
    await p.mouse.move(350,480);await p.mouse.wheel(0,270);await settle();
    assert.ok((await top(6041))<first-235);
    await patch({stableScroll:false});await settle();
    const before=await top(6041);
    await post(6010).evaluate(el=>el.style.paddingBottom='560px');
    await still(6041,before+220);
    await patch({stableScroll:true,unloadMedia:true});await settle();
    await seek(6001);
    const photoHeight=await p.locator('#photo').evaluate(el=>el.getBoundingClientRect().height);
    await seek(6041);
    await p.locator('#photo[data-pc-parked]').waitFor({state:'attached'});
    assert.equal(await p.locator('#photo').getAttribute('src'),null);
    assert.equal(await p.locator('#other').getAttribute('src'),'/concept.png');
    assert.equal(await post(6001).locator('video').count(),1);
    assert.ok(Math.abs(await p.locator('#photo').evaluate(el=>el.getBoundingClientRect().height)-photoHeight)<1);
    await seek(6001);
    await p.waitForFunction(()=>document.querySelector('#photo')?.naturalWidth>0);
    assert.equal(await p.locator('#photo').getAttribute('src'),'/concept.png');
    await seek(6041);
    await p.locator('#photo[data-pc-parked]').waitFor({state:'attached'});
    await patch({unloadMedia:false});
    await p.locator('[data-pc-parked]').waitFor({state:'detached'});
    assert.equal(await p.locator('#photo').getAttribute('src'),'/concept.png');
    assert.equal(await p.locator('[style*="--pc-image-"]').count(),0);
    console.log('PASS manual scroll wins, stabilizer opt-out, only large simple images released, return and opt-out restore originals');
    const expand=async id=>{
      await post(id).locator('[data-pc-ui=reason] button').click();
      await post(id).locator('.story__content-inner').waitFor();
    };
    await expand(6044);await expand(6042);
    const dest=await seek(6042);
    await post(6042).locator('.story__title-link').click();
    const saved=await memory();
    assert.equal(saved.values.length,2);
    assert.ok(saved.values.every(([id,n])=>/^\d+$/.test(id)&&Number.isInteger(n)));
    await p.goto(fixtureURL+'story/control');
    await patch({fragments:['Запись 6044']});
    await p.goBack();await seed();
    await post(6044).waitFor({state:'hidden'});
    await post(6042).locator('.story__content-inner').waitFor();
    await p.waitForFunction(y=>Math.abs(document.querySelector('[data-story-id="6042"]').getBoundingClientRect().top-y)<2,dest);
    assert.equal(await memory(),null);
    await post(6042).locator('.story__title-link').click();
    assert.ok(await memory());
    await patch({returnPosition:false});
    await p.waitForFunction(()=>!sessionStorage.getItem('PikaClean.opened.v4'));
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(profiles,[]);
    console.log('PASS back restores explicit expansions at matching position, new rules still win, opt-out clears session');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
