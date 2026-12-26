// Recreate the visible labels from the screenshot without relying on class names.
const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');

(async()=>{
  const {ctx,page:p,patch,errors,unexpected}=await launch();
  const byId=id=>p.locator('#'+id);
  const visible=async(id,show=true)=>{
    await byId(id).waitFor({state:'attached'});
    await byId(id).waitFor({state:show?'visible':'hidden'});
  };
  const heading='<div>Создай фото с Нейро</div>';
  const carousel='<section><div>Нейро Пикабу</div>'+heading+
    '<div><div>Портрет</div><button><span>Сгенерировать</span></button>'+
    '<div>Рисунок</div><button>Сгенерировать</button></div></section>';
  try {
    await patch({autoHover:false});
    await p.goto(fixtureURL);
    await p.locator('[data-story-id="1000"] [data-pc-ui=card]').waitFor();
    const firstFrame=await p.evaluate(({heading,carousel})=>new Promise(resolve=>{
      const feed=document.querySelector('.stories-feed__container');
      const card=feed.querySelector('[data-story-id="1000"]');
      feed.insertAdjacentHTML('beforeend','<section id="late"><h3>Создай фото с <span>Нейро</span></h3><button>Далее</button></section>');
      requestAnimationFrame(()=>{
        card.insertAdjacentHTML('afterend',
          '<div id="mount">'+carousel+'</div>'+
          '<article id="placeholder" class="story"><div class="story__main story__placeholder placeholder-hidden">'+carousel+'</div></article>'+
          '<section id="linked">'+heading+'<a href="https://neuro.pikabu.ru/example">Открыть</a></section>'+
          '<div id="byAction"><a href="//neuro.pikabu.ru/example">Нейро</a><button>Сгенерировать</button></div>');
        document.querySelector('#late button').firstChild.data='Сгенерировать';
        document.querySelector('.sidebar__inner').insertAdjacentHTML('beforeend','<div id="side" class="sidebar-block_placeholder">'+carousel+'</div>');
      });
      requestAnimationFrame(()=>resolve(['mount','late','placeholder','linked','byAction','side'].filter(id=>
        getComputedStyle(document.getElementById(id)).display!=='none')));
    }),{heading,carousel});
    assert.deepEqual(firstFrame,[]);
    await p.evaluate(({heading,carousel})=>{
      const feed=document.querySelector('.stories-feed__container');
      const card=feed.querySelector('[data-story-id="1000"]');
      card.querySelector('.story__content-inner').insertAdjacentHTML('beforeend','<div id="post">'+carousel+'</div>');
      feed.insertAdjacentHTML('beforeend',
        '<div id="tag" class="story__tags">'+carousel+'</div>'+
        '<div id="discussion" class="comment">'+carousel+'</div>'+
        '<nav id="navigation">'+carousel+'</nav>'+
        '<div id="imitation">'+heading+'<a href="https://neuro.pikabu.ru.example.org/">Открыть</a></div>'+
        '<div id="ordinary"><p>Фото</p><button>Сгенерировать</button></div>'+
        '<div id="headOnly">'+heading+'</div>'+
        '<div id="linkOnly"><a href="https://neuro.pikabu.ru/">Нейро</a></div>'+
        '<div id="actionOnly"><a href="https://neuro.pikabu.ru/">Сгенерировать</a></div>');
      document.querySelector('#mount').insertAdjacentHTML('beforeend','<a id="neighbor" href="#help">Помощь</a>');
      document.querySelector('#placeholder').classList.add('last-story');
    },{heading,carousel});
    for(const id of ['post','tag','discussion','navigation','imitation','ordinary','headOnly','linkOnly','actionOnly','neighbor']) await visible(id);
    await byId('mount').locator('section').waitFor({state:'hidden'});
    assert.deepEqual(await byId('placeholder').evaluate(n=>[n.offsetHeight>=64,getComputedStyle(n).visibility]),[true,'hidden']);
    await byId('placeholder').evaluate(n=>n.classList.remove('last-story'));
    await patch({neuro:false,ads:true});
    for(const id of ['late','linked','placeholder','side','byAction']) await visible(id);
    assert.equal(await p.locator('[data-pc-neuro-ui=feed]').count(),0);
    await patch({neuro:true,ads:false});
    for(const id of ['late','linked','placeholder','side','byAction']) await visible(id,false);
    await visible('neighbor');
    await byId('late').evaluate(el=>el.removeAttribute('data-pc-neuro-ui'));
    await visible('late',false);
    await byId('late').evaluate(el=>el.innerHTML='<button>Другой раздел</button>');
    await visible('late');
    await byId('linked').evaluate(el=>el.querySelector('a').href='https://pikabu.ru/');
    await visible('linked');
    await byId('placeholder').evaluate(el=>el.firstElementChild.className='story__main');
    await visible('placeholder');
    await byId('byAction').evaluate(el=>document.querySelector('[data-story-id="1000"] .story__content-inner').append(el));
    await visible('byAction');
    await byId('mount').evaluate(el=>document.querySelector('[data-story-id="1000"] .story__content-inner').append(el));
    await byId('mount').locator('section').waitFor({state:'visible'});
    await p.evaluate(()=>document.body.insertAdjacentHTML('beforeend',
      '<div role="dialog" id="panel"><h3>Действия с Нейро</h3><input placeholder="Что хотите узнать об этом посте?"></div>'));
    await visible('panel',false);
    await byId('panel').evaluate(el=>el.removeAttribute('data-pc-neuro-ui'));
    await visible('panel',false);
    await byId('panel').evaluate(el=>el.innerHTML='<h3>Другое окно</h3>');
    await visible('panel');
    await patch({enabled:false});
    await visible('side');
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
    console.log('PASS photo promotion, same-frame and lazy inserts, mixed mounts, safe links, settings, recycled nodes');
  } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
