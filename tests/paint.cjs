// Observe the offline fixture at rendering boundaries, not only after loading.
const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');
(async()=>{
  const {ctx,page:p,patch,unexpected,errors}=await launch();
  const card=id=>p.locator('[data-story-id="'+id+'"]');
  const visible=(id,yes=true)=>p.locator('#'+id).waitFor({state:yes?'visible':'hidden'});
  try {
    await patch({autoHover:false});
    await p.addInitScript(()=>{
      if(location.pathname!=='/') return;
      window.flashes=new Set();
      window.framesRead=0;
      const forbidden=new Set(['1001','1002','1004','1005','1006','1008','1009','1010','late','added']);
      window.sample=()=>{
        for(const el of document.querySelectorAll('article.story')) {
          if(!forbidden.has(el.dataset.storyId)) continue;
          window.framesRead++;
          const s=getComputedStyle(el);
          if(s.display!=='none'&&s.visibility==='visible'&&s.opacity!=='0'&&el.getClientRects().length)
            window.flashes.add(el.dataset.storyId);
        }
      };
      requestAnimationFrame(function tick() {window.sample();requestAnimationFrame(tick)});
    });
    await p.goto(fixtureURL);
    await card(1000).waitFor();
    await p.evaluate(()=>new Promise(done=>{
      const feed=document.querySelector('.stories-feed__container');
      function copy(id,newId) {
        const clone=feed.querySelector('[data-story-id="'+id+'"]').cloneNode(true);
        clone.dataset.storyId=newId;
        clone.removeAttribute('data-pc-hidden');
        for(const n of clone.querySelectorAll('[data-pc-ui]')) n.remove();
        return clone;
      }
      const added=copy('1004','added'),late=copy('1000','late');
      requestAnimationFrame(()=>{
        feed.prepend(added,late);
        feed.querySelector('[data-story-id="1001"]').removeAttribute('data-pc-hidden');
        setTimeout(()=>late.querySelector('.story__tags').insertAdjacentHTML('beforeend',
          '<a class="tags__tag">Контент нейросетей</a>'),60);
      });
      requestAnimationFrame(()=>{window.sample();done()});
    }));
    await p.waitForSelector('[data-story-id="late"][data-pc-hidden]',{state:'attached'});
    await p.waitForTimeout(170);
    assert.ok(await p.evaluate(()=>window.framesRead>8));
    assert.deepEqual(await p.evaluate(()=>[...window.flashes]),[]);
    for (const id of ['late','added','1001']) assert.equal(await card(id).getAttribute('data-pc-hidden'),'');
    await card('late').evaluate(el=>{
      el.dataset.storyId='changed';
      el.querySelector('.story__tags').replaceChildren();
    });
    await card('changed').waitFor();
    assert.equal(await p.locator('[data-pc-pending]').count(),0);
    console.log('PASS initial and same-frame inserts, 60ms delayed tag, stripped hide marker, recycled story');

    await patch({autoHover:true,authorRange:true,authorMin:50000});
    await p.addInitScript(()=>{
      if(location.hash!=='#author') return;
      window.authorFlash=false;
      requestAnimationFrame(function tick() {
        const card=document.querySelector('[data-story-id="1000"]');
        if(card && card.getClientRects().length && getComputedStyle(card).visibility==='visible')
          window.authorFlash=true;
        requestAnimationFrame(tick);
      });
    });
    await p.goto(fixtureURL+'#author');
    await p.reload();
    await p.waitForSelector('[data-story-id="1000"][data-pc-hidden]',{state:'attached'});
    assert.equal(await p.evaluate(()=>window.authorFlash),false);
    console.log('PASS short wait for a filtered author, no visible frame before a fast score');
    await p.goto(fixtureURL+'story/control');
    await p.evaluate(()=>{
      const main=document.querySelector('.main__inner');
      const article=main.querySelector('[data-story-id="1000"]');
      main.innerHTML='<div class="page-story"><div class="page-story__story"></div>'+
        '<div class="page-story__before-comments"><div id="nav" class="comments__nav-point">Обсуждение</div>'+
        '<div id="wrapper" style="margin-top:16px"></div>'+
        '<div id="ad" class="ads-under-post ads-placeholder">Реклама</div></div>'+
        '<div class="story-comments"><div class="comment"><a id="commentLink" href="https://neuro.pikabu.ru/">Попробовать в Нейро</a></div></div></div>';
      main.querySelector('.page-story__story').append(article);
      document.querySelector('#wrapper').innerHTML='<div id="promo" class="try-neuro__host--demo"><h4>Генератор видео ИИ</h4></div>';
    });
    await visible('wrapper',false);
    await p.locator('#promo').evaluate(el=>el.insertAdjacentHTML('beforeend',
      '<a class="try-neuro__button--demo" href="https://neuro.pikabu.ru/">Попробовать в Нейро</a>'));
    for(const id of ['wrapper','promo','ad']) await visible(id,false);
    for(const id of ['commentLink','nav']) await visible(id);
    await card(1000).locator('.story__user-link + [data-pc-ui=rating]').waitFor();
    assert.ok(await card(1000).isVisible());
    assert.equal(await card(1000).locator('[data-pc-ui=card]').count(),0);
    await patch({neuro:false});
    await visible('promo');await visible('ad',false);
    await patch({ads:false,neuro:true});
    await visible('ad');await visible('wrapper',false);
    await patch({enabled:false});
    await visible('promo');
    assert.equal(await p.locator('[data-pc-ui=rating],[data-pc-hidden],[data-pc-pending]').count(),0);
    console.log('PASS direct author score without filtering, late generator, independent ad and comments');
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
