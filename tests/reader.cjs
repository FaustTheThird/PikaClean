// Read-only views, synthetic video events and fully intercepted public pages.
const {launch,fixtureURL,demo,pathToFileURL,artifacts}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
  const {ctx,page:p,patch,get,unexpected,errors}=await launch();
  const post=n=>p.locator('[data-story-id="'+n+'"]');
  const opened=p.locator('html[data-pc-reader-open]');
  const waitOpen=()=>opened.waitFor({state:'attached'});
  const dismiss=async()=>{await p.keyboard.press('Escape');await opened.waitFor({state:'detached'})};
  try{
    await patch({autoHover:false,readerKeys:true,pauseVideos:true,blindVote:true});
    await p.goto(fixtureURL);
    const first=post(1000),score=first.locator('.story__rating-count');
    await first.waitFor();
    await first.locator('.story__footer').evaluate(f=>{
      f.insertAdjacentHTML('beforebegin','<div class="story__emotions"><div class="emotions"><button class="emotion-btn" data-id="7" data-count="15"><span class="emotion-btn__count">15</span></button></div></div>');
      f.insertAdjacentHTML('afterend','<div class="comment"><div class="story__emotions">In a reply</div><button class="story__rating-up" aria-pressed="true"></button></div>');
    });
    const emotions=first.locator('.story__content-wrapper > .story__emotions');
    const up=first.locator('.story__left .story__rating-up');
    const down=first.locator('.story__left .story__rating-down');
    await score.waitFor({state:'hidden'});await emotions.waitFor({state:'hidden'});
    await first.locator('.comment .story__emotions').waitFor();
    await up.hover();assert.equal(await score.isVisible(),false);
    await up.click();await score.waitFor();await emotions.waitFor();
    await down.click();await score.waitFor();await emotions.waitFor();
    await down.click();await score.waitFor({state:'hidden'});await emotions.waitFor({state:'hidden'});
    await up.evaluate(el=>el.classList.add('story__rating-up_active'));
    await score.waitFor();
    await up.evaluate(el=>el.classList.remove('story__rating-up_active'));
    await score.waitFor({state:'hidden'});
    await patch({blindVote:false});await score.waitFor();await emotions.waitFor();
    console.log('PASS native vote, undo, class state, no reaction/comment crossover');
    await p.evaluate(async()=>{
      const body=document.querySelector('.story__content-inner');
      const video=document.createElement('video');video.id='playing';
      video.style.cssText='display:block;width:160px;height:60px;background:#888';
      const source=document.createElement('canvas');
      source.width=160;source.height=60;
      video.srcObject=source.captureStream(10);
      video.muted=true;video.playsInline=true;
      video.onpause=()=>{video.dataset.state='pause'};
      body.prepend(video);source.getContext('2d').fillRect(0,0,160,60);
      await video.play();
      const spacer=document.createElement('div');spacer.style.height='2400px';
      document.querySelector('.main__inner').append(spacer);
    });
    await p.waitForTimeout(100);
    assert.equal(await p.locator('#playing').getAttribute('data-state'),null);
    await p.evaluate(()=>scrollBy(0,800));
    await p.locator('#playing[data-state="pause"]').waitFor({state:'attached'});
    await p.evaluate(()=>scrollTo(0,0));await p.waitForTimeout(100);
    assert.equal(await p.locator('#playing').getAttribute('data-state'),'pause');
    await patch({pauseVideos:false});await p.waitForTimeout(60);
    await p.locator('#playing').evaluate(async el=>{el.dataset.state='play';await el.play();scrollTo(0,800)});
    await p.waitForTimeout(120);
    assert.equal(await p.locator('#playing').getAttribute('data-state'),'play');
    await p.locator('#playing').evaluate(el=>{el.srcObject.getTracks().forEach(t=>t.stop());el.remove()});
    console.log('PASS pauses off-screen story video, no auto-resume, opt-out');
    await p.evaluate(()=>{
      scrollTo(0,0);document.querySelector('.comment').remove();
      document.querySelector('.story__title-link').href='/story/post_1000?promo=9';
      const text=document.createElement('textarea');document.body.prepend(text);text.focus({preventScroll:true});
    });
    await p.keyboard.type('jhck');
    assert.equal(await p.locator('textarea').inputValue(),'jhck');
    assert.equal(await p.locator('[data-pc-key-target]').count(),0);
    assert.equal(await opened.count(),0);
    await p.locator('textarea').evaluate(el=>{el.blur();el.remove();scrollTo(0,0)});
    await p.keyboard.press('j');await p.locator('[data-pc-key-target][data-story-id="1003"]').waitFor();
    await p.keyboard.press('k');await p.locator('[data-pc-key-target][data-story-id="1000"]').waitFor();
    await p.keyboard.press('h');await first.waitFor({state:'hidden'});
    assert.deepEqual((await get()).hiddenIds,['1000']);
    await patch({hiddenIds:[]});await first.waitFor();
    console.log('PASS J K skip rejected posts, H hides just one, typing untouched');

    const requests=[];
    let denied=false;
    await p.route('https://pikabu.ru/story/post_1000',async route=>{
      const req=route.request();
      requests.push({url:req.url(),headers:await req.allHeaders()});
      return route.fulfill({contentType:'text/html;charset=utf-8',status:denied?403:200,
        body:'<div class="comments"><div class="comment"><b>A</b><div class="comment__content">Есть ответ<img src="https://invalid.invalid/pixel"></div></div></div>'});
    });
    await p.evaluate(()=>{scrollTo(0,0);document.cookie='fixture=private'});
    assert.equal(requests.length,0);
    await p.keyboard.press('c');await waitOpen();await p.waitForTimeout(120);await dismiss();
    assert.equal(requests.length,1);
    assert.equal(requests[0].headers.cookie,undefined);assert.equal(requests[0].headers.referer,undefined);
    denied=true;
    for(let i=0;i<2;i++){
      await p.keyboard.press('c');await waitOpen();await p.waitForTimeout(120);await dismiss();
    }
    assert.equal(requests.length,2);
    await p.keyboard.press('c');await waitOpen();await patch({enabled:false});
    await opened.waitFor({state:'detached'});
    await p.keyboard.press('j');assert.equal(await p.locator('[data-pc-key-target]').count(),0);
    console.log('PASS explicit comments request only, no cookies, query, referrer or embeds, denial and global off');

    await p.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    });
    await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const panel=p.locator('[data-pc-ui=panel]');
    const dialog=p.locator('[data-pc-ui=reader] dialog');
    await first.waitFor();
    await first.locator('.story__content-inner').evaluate(el=>{
      el.insertAdjacentHTML('beforeend',
        '<p><b>Первыми заметили рыбаки.</b> <a href="javascript:void(0)">Один из них</a> отложил термос и показал нам на горизонт. Оттуда над бухтой уже тянулась светлая полоса.</p>'+
        '<blockquote>Пока я ставил штатив, сияние успело три раза сменить форму.</blockquote>'+
        '<p>К двум часам ночи мы остались на берегу одни. Было слышно, как на гальку набегает вода. Из посёлка донёсся короткий гудок.</p><aside>Скрыть виджет</aside>');
      el.closest('.story').insertAdjacentHTML('beforeend','<div class="comments">'+
        '<div class="comment"><a href="/@first" class="comment__user-link">Совёнок</a><div class="comment__content">Какая у тебя была выдержка? У меня звёзды всегда смазываются.</div>'+
        '<div class="comment__children"><div class="comment"><a href="/@second" class="comment__user-link">Северный лис</a><div class="comment__text">На этом кадре — четыре секунды. Снимал со штатива.</div></div></div></div>'+
        '<div class="comment"><a href="/@third" class="comment__user-link">Маяк</a><div class="comment__text">Узнал бухту. Мы ходили туда в феврале, но три дня подряд небо было затянуто.</div></div></div>');
    });
    await panel.getByRole('button',{name:'Все настройки'}).click();
    await panel.locator('summary').filter({hasText:'Читалка и управление'}).click();
    await panel.getByRole('button',{name:'Читать текущий пост'}).click();
    await dialog.waitFor();
    assert.match(await dialog.innerText(),/Ночь на берегу/);
    assert.match(await dialog.innerText(),/Первыми заметили рыбаки/);
    assert.doesNotMatch(await dialog.innerText(),/Скрыть виджет/);
    assert.equal(await dialog.locator('a').count(),0);
    await dialog.getByRole('button',{name:'Шрифт'}).click();
    await dialog.locator('[name=readerFamily]').selectOption('serif');
    await dialog.locator('[name=readerWidth]').selectOption('600');
    await dialog.locator('[name=readerFont]').selectOption('24');
    await dialog.locator('[name=readerLine]').selectOption('1.9');
    const style=await dialog.locator('.body').evaluate(el=>{
      const s=getComputedStyle(el);return [s.fontFamily,s.fontSize,s.lineHeight];
    });
    assert.match(style[0],/Georgia/);
    assert.equal(style[1],'24px');assert.equal(style[2],'45.6px');
    await dialog.screenshot({path:path.join(artifacts,'reading-mode.png'),animations:'disabled'});
    await dismiss();
    assert.equal(await panel.locator('[name=readerFont]').inputValue(),'24');
    await panel.getByRole('button',{name:'Комментарии сбоку'}).click();
    await dialog.waitFor();
    const replies=await dialog.locator('section p').allTextContents();
    assert.equal(replies.length,3);
    assert.match(replies[0],/^Какая у тебя была выдержка/);
    assert.match(replies[1],/^На этом кадре/);
    assert.match(replies[2],/^Узнал бухту/);
    await dialog.screenshot({path:path.join(artifacts,'comment-pane.png'),animations:'disabled'});
    await p.setViewportSize({width:320,height:560});
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
    await dialog.getByRole('button',{name:'Вернуться'}).click();
    await opened.waitFor({state:'detached'});
    await p.setViewportSize({width:1400,height:900});
    await p.evaluate(()=>{
      const page=document.createElement('div');page.className='page-story';
      page.innerHTML='<div class="page-story__story"></div><div class="page-story__comments"><div class="comment"><div class="comment__content">Ответ в самом посте</div></div></div>';
      page.firstElementChild.append(document.querySelector('article.story'));document.querySelector('.main__inner').prepend(page);
    });
    await p.locator('.page-story__story > article').waitFor();
    await panel.getByRole('button',{name:'Комментарии сбоку'}).click();
    await dialog.getByText('Ответ в самом посте').waitFor();
    await dismiss();
    console.log('PASS clean structured reader, typography, nested local replies, direct page and narrow panel');
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
