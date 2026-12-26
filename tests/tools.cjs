// Isolated extension for the real stylesheet and observer. Inspect the panel
// only in the local demo, where the shadow root can be opened by the harness.
const {launch,fixtureURL,demo,pathToFileURL}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
  const {ctx,page:p,patch,errors,unexpected}=await launch();
  try {
    await patch({autoHover:false,blockedAuthors:[{id:'78',path:'/@muted',name:'Muted'}]});
    await p.goto(fixtureURL+'story/control');
    await p.locator('html[data-pc-on]').waitFor();
    await p.evaluate(()=>document.querySelector('.main').insertAdjacentHTML('beforeend',
      '<div class="comments"><div id="parent" class="comment" data-author-id="78">'+
      '<div class="comment__header"><a class="user__nick" href="/@muted">Muted</a></div>'+
      '<div class="comment__body"><div id="body" class="comment__content">Hidden</div>'+
      '<form><textarea id="draft">Draft</textarea></form></div>'+
      '<div class="comment__children"><div id="reply" class="comment" data-author-id="79">'+
      '<div class="comment__header"><a class="user__nick" href="/@other">Other</a></div>'+
      '<div class="comment__content"><a href="/@muted" class="user__nick">Mention</a></div></div></div></div>'+
      '<div id="other" class="comment"><a class="comment__user" href="/@muted">Muted</a>'+
      '<div class="comment__content">Two</div></div></div>'));
    const body=p.locator('#body'), other=p.locator('#other .comment__content');
    const toggle=p.locator('#parent [data-pc-ui=comment-toggle]');
    await body.waitFor();
    await patch({hideComments:true});
    await toggle.waitFor();
    for(const el of [body,other]) assert.equal(await el.isVisible(),false);
    assert.ok(await p.locator('#reply .comment__content').isVisible());
    assert.ok(await p.locator('#draft').isVisible());
    await toggle.click();
    assert.ok(await body.isVisible());
    assert.equal(await other.isVisible(),false);
    await toggle.click();
    assert.equal(await body.isVisible(),false);
    await body.evaluate(el=>el.contentEditable='true');
    await body.waitFor();
    await body.evaluate(el=>el.removeAttribute('contenteditable'));
    await body.waitFor({state:'hidden'});
    await patch({allowedAuthors:[{id:'78',path:'/@muted'}]});
    await body.waitFor();
    await patch({allowedAuthors:[]});
    await body.waitFor({state:'hidden'});
    await p.locator('#reply').evaluate(el=>el.insertAdjacentHTML('beforeend',
      '<div class="comment" data-user-id="78"><div id="nested" class="comment__body">New</div></div>'));
    const nested=p.locator('#nested');
    await nested.waitFor({state:'hidden'});
    assert.ok(await p.locator('#reply .comment__content').isVisible());
    await nested.evaluate(el=>el.parentElement.remove());
    await p.locator('#parent').evaluate(el=>el.dataset.authorId='79');
    await body.waitFor();
    await p.locator('#parent').evaluate(el=>el.dataset.authorId='78');
    await body.waitFor({state:'hidden'});
    await p.locator('#other a').evaluate(el=>el.href='/@other');
    await other.waitFor();
    await patch({enabled:false});
    await body.waitFor();
    assert.equal(await toggle.count(),0);
    assert.equal(await p.locator('#draft').inputValue(),'Draft');
    await patch({enabled:true,hideComments:true,blockedAuthors:[],snoozed:[
      {type:'author',id:'78',path:'/@muted',until:Date.now()+3600000,name:'Muted'}]});
    await toggle.waitFor();
    await patch({hideComments:false});
    await body.waitFor();
    console.log('PASS comment opt-in, nested reply, editor, ID reuse, path match, temporary ignore, independent reveal');

    const rule='feed:class:winter-promo';
    await patch({elementRules:[rule,'feed:class:winter-promo,body','feed:class:story','bogus:class:promo','feed:class:promo{display:none}']});
    await p.goto(fixtureURL);
    await p.locator('html[data-pc-on]').waitFor();
    await p.locator('.stories-feed__container').evaluate(el=>{
      el.insertAdjacentHTML('afterbegin','<section id="ok" class="winter-promo">Hide</section>'+
        ['<nav>Navigation</nav>','<form>Form</form>','<article>Post</article>','<div class="comment">Comment</div>',
          '<div contenteditable>Draft</div>','<div data-pc-ui="protected">UI</div>']
          .map(c=>'<div class="winter-promo safe">'+c+'</div>').join(''));
    });
    const ok=p.locator('#ok');
    assert.equal(await ok.isVisible(),false);
    assert.equal(await p.locator('.safe:visible').count(),6);
    await ok.evaluate(el=>el.innerHTML='<textarea>Input</textarea>');
    await ok.waitFor();
    await ok.evaluate(el=>el.textContent='Widget again');
    assert.equal(await ok.isVisible(),false);
    await patch({enabled:false});await ok.waitFor();
    await patch({enabled:true});await ok.waitFor({state:'hidden'});
    await patch({elementRules:[]});await ok.waitFor();
    console.log('PASS strict widget selectors, dynamic form protection, pause and restore in unpacked extension');

    await p.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    });
    await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const panel=p.locator('[data-pc-ui=panel]');
    await panel.waitFor();
    await p.locator('.stories-feed__container').evaluate(el=>{
      el.insertAdjacentHTML('afterbegin','<section id="one" style="height:80px"><div class="promo-data__host--dfqu3Q0">Ad</div></section>'+
        '<div id="two" class="promo-data__host--6tegMW2" style="height:80px">Similar ad</div>'+
        '<div class="spring-banner" style="height:80px">Different ad</div>');
      document.querySelector('#one').addEventListener('click',()=>document.body.dataset.unexpected='yes');
    });
    const click=name=>panel.getByRole('button',{name,exact:true}).click();
    const picker=p.locator('[data-pc-ui=picker]');
    await click('Все настройки');
    await panel.locator('summary').filter({hasText:'Виджеты и комментарии'}).click();
    const start=()=>click('Выбрать виджет');
    const select=async locator=>{
      await locator.scrollIntoViewIfNeeded();
      const box=await locator.boundingBox();
      await p.mouse.click(box.x+20,box.y+Math.min(100,box.height/2));
    };
    const first=p.locator('#one');
    await start();
    await picker.waitFor();
    await select(p.locator('article.story:visible').first());
    assert.equal(await p.locator('[data-pc-preview]').count(),0);
    await select(first);
    assert.equal(await p.locator('[data-pc-preview]').count(),2);
    await picker.getByRole('button',{name:/Дальше/}).click();
    assert.equal(await p.locator('[data-pc-preview]').count(),2);
    await p.keyboard.press('Escape');
    assert.equal(await picker.count(),0);
    assert.equal(await p.locator('[data-pc-preview]').count(),0);
    assert.equal(await p.locator('body[data-unexpected]').count(),0);
    await start();await select(first);
    const hide=()=>picker.getByRole('button',{name:'Скрыть',exact:true}).click();
    await first.evaluate(el=>el.after(el.cloneNode(true)));
    await hide();
    assert.equal(await p.locator('[data-pc-preview]').count(),3);
    await picker.getByText('Страница изменилась.',{exact:false}).waitFor();
    await p.evaluate(()=>document.querySelectorAll('#one')[1].remove());
    await hide();
    assert.equal(await p.locator('[data-pc-preview]').count(),2);
    await hide();
    await first.waitFor({state:'hidden'});
    assert.equal(await p.locator('#two').isVisible(),false);
    await click('Вернуть «Лента · promo-data»');
    await first.waitFor();
    await start();await select(first);await hide();
    await start();await select(p.locator('.spring-banner'));await hide();
    await click('Вернуть все виджеты');await click('Вернуть все');
    assert.ok(await first.isVisible());
    assert.ok(await p.locator('.spring-banner').isVisible());
    console.log('PASS pick, match all module suffixes, scoped preview, protected article, Escape, restore one/all');
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
