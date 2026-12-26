// Public DOM structure, fictional users. All network traffic intercepted.
const {launch,fixtureURL,demo,pathToFileURL,artifacts}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
function comment(id,uid,name,text,score,pid=0,replies=''){
  return '<div class="comment" id="comment_'+id+'" data-id="'+id+'" data-author-id="'+uid+'" data-meta="pid='+pid+';aid='+uid+'">'+
    '<div class="comment__body"><div class="comment__header"><div class="comment__rating"><div class="comment__rating-count">'+score+'</div></div>'+
    '<div class="comment__user"><a class="user" href="/@sample'+uid+'"><span class="avatar"></span></a>'+
    '<a href="/@sample'+uid+'"><span class="user__nick">'+name+'</span></a></div></div>'+
    '<div class="comment__content">'+text+'</div></div><div class="comment__children">'+replies+'</div></div>';
}
const notes=comment(853,76,'Маяк','Какая выдержка была на этом кадре? У меня звёзды смазываются.',7,0,
  comment(857,4000,'Северный лис','Четыре секунды, ISO 1600. Ветер в тот вечер почти стих.',28,853))+
  comment(855,79,'Снег','Как раз собираемся в Териберку. Сколько дней вы ждали сияния?',13)+
  comment(851,75,'Морошка','Какие цвета! Это конец февраля?',3);
const added=comment(858,4000,'Северный лис','Здесь уже начало марта. Накануне был сильный снегопад.',15,851);
async function direct(p){
  await p.evaluate(notes=>{
    const article=document.querySelector('[data-story-id="1000"]');
    const page=document.createElement('div');page.className='page-story';
    page.innerHTML='<div class="page-story__story"></div><div class="story-comments section-group"><div class="story-comments__all section-group"><div class="comments"><div class="comments__container">'+notes+'</div></div></div></div>';
    page.firstElementChild.append(article);document.querySelector('.main__inner').prepend(page);
  },notes);
}
async function images(p){
  await p.evaluate(async()=>{
    const card=document.querySelector('[data-story-id="1000"]');
    const area=card.querySelector('.story-block_type_image');
    area.style.cssText='background:none;aspect-ratio:auto';
    const make=async (parent,name,color)=>{
      const img=document.createElement('img');img.className='story-image__image';img.alt=name;
      img.style.cssText='width:120px;height:80px';
      img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="760"><defs><linearGradient y1="0%" x1="20%" x2="60%" y2="100%" id="s"><stop stop-color="#131a37"/><stop offset="60%" stop-color="'+color+'"/><stop offset="100%" stop-color="#ffce91"/></linearGradient></defs><rect width="1240" height="760" fill="url(#s)"/><circle cx="850" cy="248" r="95" fill="#ffffdd"/><path d="M0 400L256 315L387 453L621 280L1000 500L1240 433V760H0Z" fill="#305965"/><path d="M0 468L256 411L630 542L1016 380L1240 454V760H0Z" fill="#0c2533"/><path d="M0 580H1240L1130 760H0Z" fill="#46747d"/></svg>');
      parent.append(img);await img.decode();
    };
    await make(area,'Полуночное солнце','#419da6');
    await make(area,'После заката','#b07b9a');
    const comment=document.createElement('blockquote');area.append(comment);
    await make(comment,'Из цитаты','#fff');
  });
}
(async()=>{
  const {ctx,page:p,patch,get,unexpected,errors}=await launch();
  const photo=p.locator('.story-block_type_image img').first();
  const opened=p.locator('html[data-pc-gallery-open]'),nav=p.locator('[data-pc-ui=thread-nav]').first();
  const visit=async id=>{for(let i=0;i<30;i++){
    if(Object.values((await get()).pcCommentVisits||{}).includes(String(id)))return;
    await p.waitForTimeout(70);
  }throw Error('Missing local high water mark '+id)};
  try{
    await patch({autoHover:false});
    await p.goto(fixtureURL);await images(p);
    await photo.waitFor();await photo.click({modifiers:['Alt']});assert.equal(await opened.count(),0);
    await patch({gallery:true,newComments:true,commentNav:true});await p.waitForTimeout(120);
    await photo.click();assert.equal(await opened.count(),0);
    await photo.click({modifiers:['Alt']});await opened.waitFor({state:'attached'});
    await p.keyboard.press('Escape');await opened.waitFor({state:'detached'});
    await direct(p);await nav.waitFor();await visit(857);
    assert.equal(await p.locator('[data-pc-new-comment]').count(),0);
    await p.reload();await direct(p);
    await p.locator('#comment_851 .comment__children').evaluate((node,extra)=>node.insertAdjacentHTML('beforeend',extra),added);
    await p.locator('#comment_858[data-pc-new-comment]').waitFor();await visit(858);
    assert.equal(await p.locator('[data-pc-new-comment]').count(),1);
    const saved=JSON.stringify((await get()).pcCommentVisits);
    assert.doesNotMatch(saved,/Север|Морошк|4000|снегопад/);
    await patch({newComments:false,commentNav:false});await nav.waitFor({state:'detached'});
    assert.equal(await p.locator('[data-pc-new-comment]').count(),0);
    assert.equal(Object.keys((await get()).pcCommentVisits||{}).length,0);
    console.log('PASS MV3 photo opt-in, untouched ordinary click, direct visits, new replies, local ID only, cleanup');
    await p.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    });
    await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const panel=p.locator('[data-pc-ui=panel]');
    await panel.getByRole('button',{name:'Все настройки'}).click();
    await panel.locator('summary').filter({hasText:'Читалка и управление'}).click();
    for(const k of ['gallery','commentNav','newComments'])await panel.locator('[data-key='+k+']').first().click();
    await images(p);await photo.click({modifiers:['Alt']});
    const album=p.locator('[data-pc-ui=gallery] dialog');
    await album.waitFor();
    assert.equal(await album.locator('output').innerText(),'1 из 2');
    await p.keyboard.press('ArrowRight');assert.equal(await album.locator('strong').innerText(),'После заката');
    await p.keyboard.press('ArrowLeft');await album.locator('canvas').hover();await p.mouse.wheel(0,-150);
    await album.getByText('120%').waitFor();
    await p.keyboard.press('0');await album.getByText('100%').waitFor();
    await album.screenshot({path:path.join(artifacts,'gallery.png')});
    await p.keyboard.press('Escape');await album.waitFor({state:'detached'});
    const menuButton=p.locator('[data-story-id="1000"] [data-pc-ui=card] button');
    await menuButton.scrollIntoViewIfNeeded();
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await menuButton.click();
    await p.locator('[data-pc-ui=flyout]').getByRole('button',{name:'Галерея поста'}).click();
    await album.waitFor();await album.getByRole('button',{name:'Закрыть галерею'}).click();
    await album.waitFor({state:'detached'});
    console.log('PASS post menu, native photo class, ignored quoted image, cycling, zoom, reset and Escape');
    await p.evaluate(()=>chrome.storage.local.set({pcCommentVisits:{s1000:'857'}}));
    await direct(p);await nav.waitFor();await p.waitForTimeout(100);
    const choose=nav.locator('select');
    await choose.selectOption('author');await p.locator('#comment_857[data-pc-selected-comment]').waitFor();
    await choose.selectOption('roots');await p.locator('#comment_853[data-pc-selected-comment]').waitFor();
    await nav.getByRole('button',{name:'Свернуть ветку'}).click();await p.locator('#comment_857').waitFor({state:'hidden'});
    await nav.getByRole('button',{name:'Развернуть ветку'}).click();await p.locator('#comment_857').waitFor();
    await nav.getByRole('button',{name:'Следующий комментарий'}).click();
    await p.locator('#comment_855[data-pc-selected-comment]').waitFor();
    await choose.selectOption('best');await p.locator('#comment_857[data-pc-selected-comment]').waitFor();
    await p.locator('#comment_851 .comment__children').evaluate((node,extra)=>node.insertAdjacentHTML('beforeend',extra),added);
    await p.locator('#comment_858[data-pc-new-comment]').waitFor();
    await choose.selectOption('fresh');await p.locator('#comment_858[data-pc-selected-comment]').waitFor();
    await p.locator('#comment_858').evaluate(node=>node.insertAdjacentHTML('beforeend','<form><textarea>Черновик</textarea></form>'));
    await nav.getByRole('button',{name:'Свернуть все ответы'}).click();
    await p.locator('#comment_858 textarea').waitFor();
    await nav.getByRole('button',{name:'Развернуть все ответы'}).click();
    await p.locator('#comment_858 form').evaluate(el=>el.remove());
    await p.evaluate(()=>scrollTo(0,0));
    await panel.getByRole('button',{name:'Комментарии сбоку'}).click();
    const side=p.locator('[data-pc-ui=reader] dialog');
    await side.locator('select').waitFor();
    assert.equal(await side.locator('section b').first().innerText(),'Маяк');
    assert.equal(await side.locator('section').count(),5);
    assert.equal(await side.locator('.pc-new').count(),1);
    assert.equal(await side.locator('.pc-author').count(),2);
    assert.equal(await side.locator('.pc-score').nth(1).innerText(),'+28');
    await side.locator('select').selectOption('author');
    await side.locator('section[data-pc-selected-comment]').waitFor();
    await side.screenshot({path:path.join(artifacts,'thread-nav.png')});
    await side.getByRole('button',{name:'Свернуть все ответы'}).click();
    assert.equal(await side.locator('section:visible').count(),3);
    await side.getByRole('button',{name:'Развернуть все ответы'}).click();
    assert.equal(await side.locator('section:visible').count(),5);
    await p.setViewportSize({width:320,height:560});
    assert.ok(await side.evaluate(d=>d.scrollWidth<=d.clientWidth));
    await p.keyboard.press('Escape');
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS branch navigation and folding, author ID, numeric ratings, avatar vs. nickname, nested replies, narrow sidebar');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
