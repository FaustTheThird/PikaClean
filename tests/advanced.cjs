const assert=require('node:assert/strict');
const path=require('node:path');
const {launch,demo,pathToFileURL}=require('./harness.cjs');

(async()=>{
  const {ctx,page,unexpected,errors}=await launch();
  try {
    // Let Playwright exercise the real panel only in our offline demo.
    await page.addInitScript(()=>{
      if (location.protocol!=='file:') return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    });
    await page.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const panel=page.locator('[data-pc-ui=panel]');
    const card=page.locator('[data-story-id="1003"]');
    const saved=()=>page.evaluate(()=>chrome.storage.local.get(null));
    const btn=(area,name)=>area.getByRole('button',{name,exact:true});
    const section=name=>panel.locator('details').filter({has:page.locator('summary',{hasText:name})});
    const open=area=>area.locator('summary').click();
    const preview=async(area,count)=>{
      await btn(area,'Проверить в ленте').click();
      const text=await area.locator('.status:visible').innerText();
      assert.match(text,new RegExp('Совпадений в ленте — '+count+'\\.'));
      if (count) assert.match(text,/радиоприёмник/);
      assert.equal(await card.isVisible(),true);
    };
    await btn(panel,'Все настройки').click();
    const formats=section('Форматы и лимиты');
    await open(formats);
    await card.locator('.story__content-inner').evaluate(el=>el.insertAdjacentHTML('beforeend',
      '<a href="https://docs.example.org/post?tag=7">Схема</a>'+
      '<div class="story-block_type_video" data-width="720" data-height="1280" data-duration="59"></div>'+
      '<div data-role="poll"></div>'));
    for (const key of ['shortVideo','verticalVideo','polls']) {
      const control=formats.locator('[data-key="'+key+'"]');
      await control.click();
      await card.waitFor({state:'hidden'});
      assert.equal((await saved())[key],true);
      await control.click();
      await card.waitFor({state:'visible'});
    }
    for(const key of ['authorLimit','communityLimit']) {
      const field=formats.locator('select[name="'+key+'"]');
      await field.selectOption('4');
      assert.equal((await saved())[key],4);
      await field.selectOption('');
      assert.equal((await saved())[key],null);
    }
    await open(formats);
    console.log('PASS formats, limits and resetting both limits');

    const sites=section('Ссылки на сайты');
    await open(sites);
    const domain=sites.getByRole('textbox');
    await domain.fill('https://pikabu.ru/@author');
    await domain.press('Enter');
    assert.equal(await domain.getAttribute('aria-invalid'),'true');
    await domain.fill('https://EXAMPLE.org/section?private=1');
    await preview(sites,0);
    await sites.getByRole('switch').click();
    assert.equal(await sites.locator('.status:visible').count(),0);
    await preview(sites,1);
    assert.deepEqual((await saved()).domains||[],[]);
    await btn(sites,'Добавить').click();
    await card.waitFor({state:'hidden'});
    assert.deepEqual((await saved()).domains,[{host:'example.org',subs:true}]);
    await btn(sites,'Удалить «example.org и поддомены»').click();
    await card.waitFor({state:'visible'});
    await open(sites);
    console.log('PASS external links, opt-in subdomains, preview without saving, removal');

    const combo=section('Сочетания условий');
    await open(combo);
    await combo.getByLabel('Условие 1').selectOption('tag');
    await combo.getByLabel('Условие · Тег').fill('ремонт');
    await btn(combo,'+ Условие').click();
    await combo.getByLabel('Условие 2').selectOption('scoreBelow');
    const threshold=combo.getByLabel('Условие · Рейтинг поста ниже');
    await threshold.fill('не число');
    await btn(combo,'Добавить').click();
    assert.equal(await threshold.getAttribute('aria-invalid'),'true');
    await threshold.fill('127');
    await preview(combo,0);
    await threshold.fill('128');
    await btn(combo,'+ Условие').click();
    await combo.getByLabel('Условие 3').selectOption('external');
    assert.equal(await btn(combo,'+ Условие').isVisible(),false);
    await preview(combo,1);
    await btn(combo,'+ Исключение').click();
    await combo.getByLabel('Исключение',{exact:true}).selectOption('text');
    const exception=combo.getByLabel('Исключение · Фраза');
    await exception.fill('станцию');
    await preview(combo,0);
    await exception.fill('граммофон');
    await preview(combo,1);
    assert.deepEqual((await saved()).combos||[],[]);
    await btn(combo,'Добавить').click();
    await card.waitFor({state:'hidden'});
    assert.deepEqual((await saved()).combos,[{all:[{kind:'tag',value:'ремонт'},
      {kind:'scoreBelow',value:128},{kind:'external'}],except:{kind:'text',value:'граммофон'}}]);
    await card.locator('.story__content-inner').evaluate(el=>el.append(' Граммофон.'));
    await card.waitFor({state:'visible'});
    await combo.locator('li button').click();
    assert.deepEqual((await saved()).combos,[]);
    await page.setViewportSize({width:306,height:610});
    if (!await panel.isVisible()) await page.locator('[data-pc-ui=launcher] button').click();
    await combo.getByLabel('Условие 1').selectOption('tag');
    await combo.getByLabel('Условие · Тег').fill('ремонт');
    await btn(combo,'+ Условие').click();
    await combo.getByLabel('Условие 2').selectOption('external');
    const scroll=await page.evaluate(()=>scrollY);
    await preview(combo,1);
    assert.ok(await combo.locator('.status').evaluate(el=>{
      const box=el.closest('.surface');
      return box.scrollWidth===box.clientWidth&&el.getBoundingClientRect().bottom<=box.getBoundingClientRect().bottom;
    }));
    assert.equal(await page.evaluate(()=>scrollY),scroll);
    assert.deepEqual([...errors,...unexpected],[]);
    console.log('PASS three conditions, strict threshold, exception, live re-evaluation, compact panel');
  } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
