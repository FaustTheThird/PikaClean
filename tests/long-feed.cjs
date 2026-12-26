// Use the offline demo so card-read counts can be measured without instrumenting
// a user's browser. No timing threshold depends on the speed of the test machine.
const {launch,demo,pathToFileURL}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
  const {ctx,page:p,unexpected,errors}=await launch();
  try {
    await p.addInitScript(()=>{
      if(location.protocol!=='file:') return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    });
    await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const panel=p.locator('[data-pc-ui=panel]');
    await panel.waitFor();
    await p.evaluate(()=>{
      const box=document.querySelector('.stories-feed__container');
      const chunk=document.createDocumentFragment();
      for(let i=0;i<240;i++){
        const c=box.querySelector('[data-story-id="1003"]').cloneNode(true);
        c.querySelectorAll('[data-pc-ui]').forEach(x=>x.remove());
        c.dataset.storyId=String(8000+i);
        c.querySelector('.story__title-link').textContent='Лента '+(i+1);
        if(i%2)c.querySelector('.tags__tag').textContent='Контент нейросетей';
        chunk.append(c);
      }
      box.append(chunk);
    });
    await p.waitForTimeout(500);
    const runs=await p.evaluate(async()=>{
      let reads=0;
      const read=PC.readCard;
      PC.readCard=el=>{reads++;return read(el)};
      const btn=document.querySelector('[data-pc-ui=panel]').shadowRoot.querySelector('[data-key="ai+assist+illustrations"]');
      const timings=[];
      for(let i=0;i<6;i++) {
        reads=0;
        const start=performance.now();
        btn.click();
        await Promise.resolve();
        const ms=Math.round((performance.now()-start)*10)/10;
        timings.push({reads,ms,hidden:document.querySelectorAll('article[data-pc-hidden]').length});
        await new Promise(resolve=>setTimeout(resolve,200));
      }
      PC.readCard=read;
      return timings;
    });
    console.log(runs);
    assert.deepEqual(runs.map(r=>r.hidden),[5,128,5,128,5,128]);
    assert.ok(runs.every(r=>r.reads===0));
    console.log('PASS six rule changes on unchanged feed of 251 cards with no repeat text extraction');

    // Simulate a tag change *in the same task* as changing an unrelated filter.
    // The undelivered observer record must invalidate the old card data.
    const changed=p.locator('[data-story-id="8000"]');
    await changed.evaluate(el=>{
      el.querySelector('.tags__tag').textContent='Контент нейросетей';
      document.querySelector('[data-pc-ui=panel]').shadowRoot.querySelector('[data-key=blogs]').click();
    });
    await changed.waitFor({state:'hidden'});
    await changed.evaluate(el=>{el.querySelector('.tags__tag').textContent='Радио'});
    await changed.waitFor();
    await panel.locator('.quick [data-key=blogs]').click();
    assert.equal(await changed.isVisible(),true);
    console.log('PASS in-flight tag update and subsequent rule change do not reuse stale card data');

    const button=name=>panel.getByRole('button',{name,exact:true});
    await button('Показать список скрытых постов').click();
    const rows=panel.locator('.story');
    assert.equal(await rows.count(),40);
    await button('Показать ещё').click();
    assert.equal(await rows.count(),80);
    await panel.getByRole('searchbox').fill('Лента 240');
    assert.equal(await rows.count(),1);
    await button('Показать найденные').click();
    assert.equal(await p.locator('[data-story-id="8239"]').isVisible(),true);
    assert.equal(await p.locator('article[data-pc-hidden]').count(),127);
    console.log('PASS bounded hidden list, search and restore beyond the rendered rows');
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
