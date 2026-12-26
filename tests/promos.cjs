const {launch,fixtureURL,artifacts}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');

(async()=>{
  const {ctx,page:p,patch,errors,unexpected}=await launch();
  const card=p.locator('article[data-story-id="1000"]');
  const head=card.locator('.story__header');
  const byId=id=>p.locator('#'+id);
  const visible=async(id,expected=true)=>{
    const node=byId(id);
    await node.waitFor({state:'attached'});
    await node.waitFor({state:expected?'visible':'hidden'});
  };
  const flush=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  try {
    await patch({autoHover:false});
    await p.goto(fixtureURL);
    await head.locator('[data-pc-ui=card]').waitFor();
    // Widget hierarchy observed after paging down. Use fictional hash suffixes.
    await p.evaluate(()=>{
      const feed=document.querySelector('.stories-feed__container');
      feed.children[0].insertAdjacentHTML('afterend',
        '<div id="mount"><section id="coupons"><header><h2>Скидки в магазинах</h2><a href="https://promokod.pikabu.ru/">Все промокоды</a></header><div id="offers"></div></section></div>');
      document.querySelector('.sidebar-block__content_menu').insertAdjacentHTML('beforeend',
        '<div id="catalog" class="promocodes-menu"><a href="https://promokod.pikabu.ru/">Промокоды</a></div>');
      document.querySelector('.sidebar__inner').insertAdjacentHTML('beforeend',
        '<div class="sidebar-footer"><div class="sidebar-block-links__col"><a id="sideDeal" href="https://promokod.pikabu.ru/shops/shop">Промокоды</a><a id="sideHelp" href="#help">Помощь</a></div></div>');
      document.querySelector('.story__content-inner').insertAdjacentHTML('beforeend',
        '<div id="copy"><h3>Действия с Нейро</h3><span>Объяснить проще</span><span>Проверить факты</span><a href="https://promokod.pikabu.ru/">Скидки в магазинах</a></div>');
    });
    await visible('mount');
    await byId('offers').evaluate(el=>el.innerHTML='<div class="pkb-coupon-block__host--local">Показать промокод</div>');
    for (const id of ['mount','catalog','sideDeal']) await visible(id,false);
    for (const id of ['copy','sideHelp']) await visible(id);
    await patch({ads:false});
    for (const id of ['mount','catalog','sideDeal']) await visible(id);
    await patch({ads:true});
    await visible('mount',false);
    await byId('mount').evaluate(el=>el.insertAdjacentHTML('beforeend','<div id="other">Другой блок</div>'));
    await visible('other');await visible('coupons',false);
    assert.equal(await p.locator('article[data-pc-hidden]').count(),8);
    console.log('PASS lazy coupons, mixed wrapper and sidebar, no post or adjacent link removed');

    await p.evaluate(()=>{
      document.querySelector('.sidebar__inner').insertAdjacentHTML('beforeend',
        '<div id="gameBlock" class="sidebar-block"><div class="sidebar-block__content"><article class="sidebar-game" id="game">Пикабу Игры</article></div></div>');
      document.querySelector('.sidebar-block__content_menu').insertAdjacentHTML('beforeend',
        '<a id="gameLink" class="pkb-sidebar-item" href="https://games.pikabu.ru/">Игры</a>');
      document.querySelector('.stories-feed__container').insertAdjacentHTML('beforeend','<section id="carousel" class="feed-games-carousel">Игры</section>');
      document.querySelector('.story__tags').insertAdjacentHTML('beforeend','<a class="tags__tag" href="/tag/games" id="topic">Игры</a>');
    });
    for (const id of ['gameBlock','game','gameLink','carousel']) await visible(id,false);
    await visible('topic');
    await patch({sidebarGames:false});
    for (const id of ['gameBlock','game','gameLink']) await visible(id);
    await visible('carousel',false);
    await byId('game').evaluate(el=>el.insertAdjacentHTML('afterend','<div id="otherWidget">Соседняя ссылка</div>'));
    await patch({sidebarGames:true,games:false});
    await visible('otherWidget');await visible('carousel');await visible('game',false);await visible('gameLink',false);
    console.log('PASS game sidebar and carousel toggles are independent, ordinary games tag stays');

    // The floating control is based on the user's actual markup. A separate
    // blue button with the same star must not disappear.
    await p.addStyleTag({content:'.story__header .story__dots{right:23px;top:15px} .spark{position:absolute;top:19px;right:60px;width:24px;height:24px;border-radius:8px;background:linear-gradient(#4656ca,#4452bd)}'});
    await head.evaluate(el=>{
      el.querySelector('.story__user-link').textContent='Нейро';
      const star='<svg class="icon icon--ui-kit__star-new_s"><use xlink:href="#icon--ui-kit__star-new_s"></use></svg>';
      el.insertAdjacentHTML('beforeend',
        '<div id="fab" class="story-neuro-fab story-neuro-fab_sticky story-neuro-fab_stuck" style="--story-neuro-fab-top:31px;--story-neuro-fab-right:65px">'+
        '<div class="story-neuro-fab__sentinel"></div><button id="action" class="story-neuro-fab__btn spark">'+star+'</button></div>'+
        '<button id="native" class="spark">'+star+'</button>');
      el.querySelector('.story__dots').id='dots';
      document.body.insertAdjacentHTML('beforeend',
        '<div role="dialog" id="ask"><h3>Действия с Нейро</h3><input placeholder="Что хотите узнать об этом посте?"></div>'+
        '<div role="dialog" id="ordinary"><h3>Оставить отзыв</h3><input placeholder="Что хотите узнать об этом посте?"></div>');
    });
    await visible('action',false);await visible('ask',false);
    assert.equal(await byId('fab').evaluate(el=>getComputedStyle(el).display),'none');
    for(const id of ['native','ordinary','dots','copy']) await visible(id);
    assert.ok(await head.locator('.story__user-link').isVisible());
    const controls=await head.locator('[data-pc-ui=card]').boundingBox();
    const dots=await byId('dots').boundingBox();
    assert.ok(controls.x+controls.width<dots.x&&Math.abs(controls.y-dots.y)<1);
    await byId('ask').evaluate(n=>n.innerHTML='<p>Настройки сайта</p>');
    await visible('ask');
    await byId('ask').evaluate(n=>n.innerHTML='<h3>Действия с Нейро</h3><button>Объяснить проще</button><button>Проверить факты</button>');
    await visible('ask',false);
    await patch({neuro:false});
    await visible('action');await visible('ask');await visible('coupons',false);
    const enabledAction=await byId('action').boundingBox();
    const relocated=await head.locator('[data-pc-ui=card]').boundingBox();
    assert.ok(relocated.x+relocated.width<enabledAction.x);
    await byId('fab').evaluate(el=>{
      el.className='story-neuro-fab';
      el.after(el.querySelector('button'));
      document.body.append(el);
    });
    await patch({neuro:true});
    await visible('action',false);await visible('ask',false);
    assert.equal(await byId('fab').evaluate(el=>getComputedStyle(el).display),'none');
    await byId('action').evaluate(el=>{el.className='';el.setAttribute('aria-label','Действия с Нейро')});
    await visible('action',false);
    await byId('action').evaluate(el=>el.setAttribute('aria-label','Сохранить'));
    await visible('action');
    await byId('action').evaluate(el=>{el.remove();document.querySelector('#native').remove()});
    await head.evaluate(el=>el.insertAdjacentHTML('beforeend','<button id="symbol"><svg><use xlink:href="#icon--ui-kit__logo-neuro-outline_m"></use></svg></button>'));
    await visible('symbol',false);
    await patch({enabled:false});
    for(const id of ['symbol','ask','coupons','sideDeal','catalog','dots']) await visible(id);
    assert.equal(await p.locator('[data-pc-neuro-ui]').count(),0);
    await patch({enabled:true});
    await visible('ask',false);await visible('symbol',false);
    await p.evaluate(()=>{
      const portal=document.createElement('div');
      portal.id='portal';
      portal.innerHTML='<div id="savePanel" role="dialog">Сохранить в коллекцию</div>';
      document.body.append(portal);
      portal.insertAdjacentHTML('beforeend','<div id="floating"><h2>Действия с Нейро</h2><p>Откроется чат в Пикабу Нейро</p></div>');
    });
    await visible('floating',false);await visible('savePanel');
    await patch({neuro:false});await visible('floating');
    await patch({neuro:true});await visible('floating',false);await visible('savePanel');
    console.log('PASS supplied Neuro control, sticky and detached states, unrelated stars, popup reuse and restoration');

    await p.reload();
    await head.locator('[data-pc-ui=card]').waitFor();
    const up=card.locator('.story__rating-up'),down=card.locator('.story__rating-down');
    const palette=()=>card.locator('.story__rating-block').evaluate(el=>[...el.children].map(n=>{
      const s=getComputedStyle(n);return [s.color,s.backgroundColor];
    }));
    let standard;
    for(const theme of ['original','clean','minimal']) {
      await patch({theme});
      await p.waitForSelector('html[data-pc-skin="'+theme+'"]');
      await flush();
      const states=[await palette()];
      for (const [vote,value] of [[up,'483'],[down,'481'],[down,'482']]) {
        await vote.click();
        await p.mouse.move(8,10);
        assert.equal(await card.locator('.story__rating-count').innerText(),value);
        states.push(await palette());
        if(theme==='clean' && value==='483')
          await card.screenshot({path:path.join(artifacts,'vote.png')});
      }
      assert.notDeepEqual(states[0][0],states[1][0]);
      assert.notDeepEqual(states[0][2],states[2][2]);
      assert.deepEqual(states[0],states[3]);
      if(!standard) standard=states;
      else assert.deepEqual(states,standard);
    }
    console.log('PASS native vote colours and backgrounds for plus, minus and undo across three themes');
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
