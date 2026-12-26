const {launch,demo,pathToFileURL,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const {ctx,page:p,patch,get,unexpected,errors}=await launch();
 try{
  await p.addInitScript(()=>{
    if(location.protocol!=='file:')return;
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
  });
  await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
  const panel=p.locator('[data-pc-ui=panel]');
  await panel.waitFor();
  const input=panel.getByLabel('Быстрый поиск настроек');
  const pin=panel.locator('details[open] .pc-pin');
  const back=panel.getByRole('button',{name:'Назад',exact:true});
  await input.fill('вес реакций');await input.press('Enter');
  await panel.locator('[data-key=weightedReactions]').waitFor();
  await pin.click();await back.click();
  const link=panel.locator('.pc-shortcuts').getByText('Вес реакций',{exact:true});
  await link.click();
  assert.equal(await pin.getAttribute('aria-pressed'),'true');
  await pin.click();await back.click();
  assert.equal(await link.count(),0);
  await input.fill('стабилизация');
  assert.equal(await panel.locator('.pc-matches').getByText('Скорость и диагностика',{exact:true}).count(),1);
  await input.press('Escape');
  assert.equal(await input.inputValue(),'');
  await input.fill('донаты');await input.press('Enter');
  await panel.locator('details[open] [data-key=donations]').click();
  assert.equal(await p.locator('html[data-pc-donations]').count(),0);
  console.log('PASS command search, keyboard, search reset, add/remove and use a panel shortcut');
  await patch({compactFeed:true,autoHover:false});
  await p.goto(fixtureURL);
  const first=p.locator('article[data-story-id="1000"]');
  await first.locator('.story-block_type_image').evaluate(box=>{
    const photo=document.createElement('img');photo.className='story-image__image';box.append(photo);
    setTimeout(()=>photo.src='/concept.png',200);
  });
  await first.locator('[data-pc-ui=excerpt] canvas').waitFor();
  await first.locator('[data-pc-ui=excerpt] button').click();
  assert.equal(await first.locator('[data-pc-ui=excerpt] canvas').isVisible(),false);
  await first.locator('.story__title-link').evaluate(a=>a.href='/story/control');
  await first.locator('.story__title-link').click();
  await p.goto(fixtureURL+'story/control');await p.goBack();
  await first.locator('.story__content').waitFor();
  assert.equal(await first.getAttribute('data-pc-short'),'open');
  await patch({compactFeed:false});
  await first.locator('[data-pc-ui=excerpt]').waitFor({state:'detached'});
  assert.equal(await first.getAttribute('data-pc-short'),null);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log('PASS compact expansion on browser back, settings and restoration');
 }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
