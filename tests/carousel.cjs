// The hierarchy and stable parts of the module names were checked on the
// public feed. Use different suffixes and no real photo, campaign or post data.
const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');

(async()=>{
  const {ctx,page,patch,unexpected,errors}=await launch();
  const slot=page.locator('#photo-slot');
  const visible=(id,yes)=>page.locator('#'+id).waitFor({state:yes?'visible':'hidden'});
  const sample='<div class="app-c__host--offline">'+
    '<div class="header__host--obs"><a href="https://neuro.pikabu.ru/">Нейро Пикабу</a></div>'+
    '<h3 class="app-c__title--local">Создай фото с Нейро</h3>'+
    '<div class="Carousel__host--local carousel-c__host--fake">'+
    ('<div><a class="neuro-template-card__host--fixture carousel-c__card--local" href="https://neuro.pikabu.ru/example">Фото</a>'+
      '<a class="pkb-neuro-btn__host--example" href="https://neuro.pikabu.ru/demo"><span>Сгенерировать</span></a></div>').repeat(6)+
    '</div></div>';
  try {
    await patch({autoHover:false,ads:false,neuro:true});
    await page.goto(fixtureURL);
    await page.locator('[data-story-id="1000"] [data-pc-ui=card]').waitFor();
    const changed=sample.replaceAll('Сгенерировать','Открыть').replace('Создай фото с Нейро','Другой заголовок');
    const result=await page.evaluate(({sample,changed})=>{
      const story=document.querySelector('[data-story-id="1000"]');
      story.querySelector('.story__content-inner').insertAdjacentHTML('beforeend','<div id="copy">'+sample+'</div>');
      story.insertAdjacentHTML('afterend','<div id="photo-slot">'+sample+'</div>'+
        '<div id="renamed">'+changed+'</div>'+
        '<div id="other">'+changed.replaceAll('neuro.pikabu.ru','neuro.pikabu.ru.invalid')+'</div>');
      // Check inside the same task, before any mutation observer runs.
      return ['photo-slot','renamed','other','copy'].map(id=>document.getElementById(id).offsetHeight===0);
    },{sample,changed});
    assert.deepEqual(result,[true,true,false,false]);
    await visible('copy',true);
    await visible('other',true);
    await patch({neuro:false,ads:true});
    await visible('photo-slot',true);await visible('renamed',true);
    await patch({neuro:true});
    await visible('photo-slot',false);await visible('renamed',false);
    await slot.evaluate(el=>el.innerHTML='<a href="#demo">Обычная ссылка</a>');
    await visible('photo-slot',true);
    await patch({enabled:false});
    await visible('renamed',true);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS photo carousel CSS before observers, changed labels, unrelated domain, story, toggles, reuse');
  } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
