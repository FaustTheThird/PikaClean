// Real extension on local pages. No account, external assets or real authors.
const {launch,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');

(async()=>{
  const {ctx,page:p,patch,unexpected,errors,profiles}=await launch();
  const post=id=>p.locator('article[data-story-id="'+id+'"]');
  const copy=id=>post(id).locator('.story__content-inner p');
  const button=(id,name)=>post(id).getByRole('button',{name,exact:true});
  const mode=(id,value)=>p.locator('article[data-story-id="'+id+'"][data-pc-mode="'+value+'"]');
  const blocked=id=>p.locator('article[data-story-id="'+id+'"][data-pc-hidden]').waitFor({state:'attached'});
  const collapsed=()=>p.locator('article[data-pc-mode=collapse]').evaluateAll(nodes=>nodes.map(el=>Number(el.dataset.storyId)));
  async function seed(rows) {
    await p.evaluate(rows=>{
      const feed=document.querySelector('.stories-feed__container');
      if(!window.readingTemplate) {
        const el=document.querySelector('article[data-story-id="1003"]').cloneNode(true);
        for(const node of el.querySelectorAll('[data-pc-ui]'))node.remove();
        el.removeAttribute('data-pc-pending');
        window.readingTemplate=el;
      }
      const fragment=document.createDocumentFragment();
      for(const row of rows) {
        const {id,author=id,community,title='Пост '+id,body='Текст '+id,link,ai,shortened}=row;
        const card=readingTemplate.cloneNode(true);
        const byline=card.querySelector('.story__user-link');
        card.dataset.storyId=id;
        card.dataset.authorId=author;
        byline.dataset.id=author;
        byline.href='/@sample'+author;
        byline.textContent='Автор '+author;
        if(community) {
          const group=document.createElement('a');
          group.className='story__community-link';
          group.textContent=community;
          group.href='/community/'+community;
          byline.after(group);
        }
        card.querySelector('.story__title-link').textContent=title;
        const text=card.querySelector('.story__content-inner p');
        text.textContent=body;
        if(link) {
          const url=document.createElement('a');
          url.href=link;
          url.textContent='Подробнее';
          text.append(url);
        }
        if(shortened) {
          const more=document.createElement('button');
          more.textContent='Показать полностью';
          text.append(more);
        }
        if(ai)card.querySelector('.tags__tag').textContent='Контент нейросетей';
        fragment.append(card);
      }
      feed.replaceChildren(fragment);
    },rows);
    await copy(rows[0].id).waitFor();
  }
  const tag=id=>post(id).locator('.tags__tag').first().evaluate(el=>el.textContent='Контент нейросетей');
  try {
    await patch({autoHover:false,protectReading:false,authorLimit:1});
    await p.goto(fixtureURL);
    await post(1003).waitFor();
    const author=5700;
    await seed([{id:7010,author},{id:7011,ai:true},{id:7012,author},
      ...Array.from({length:18},(_,i)=>({id:7100+i})),{id:7013,author},{id:7014},{id:7015,author}]);
    await blocked(7011);
    assert.deepEqual(await collapsed(),[7012,7013]);
    assert.equal(await post(7012).locator('.story__title-link').isVisible(),true);
    assert.equal(await copy(7012).isVisible(),false);
    await button(7012,'Раскрыть').click();
    await copy(7012).waitFor();
    assert.deepEqual(await collapsed(),[7013]);
    await post(7010).evaluate(el=>el.remove());
    await post(7012).evaluate(el=>el.querySelector('.story__title-link').textContent='Изменённый заголовок');
    assert.deepEqual(await collapsed(),[7013]);
    await patch({authorLimit:2});
    await copy(7013).waitFor();
    assert.deepEqual(await collapsed(),[]);
    console.log('PASS author limit over 20 accepted posts, omitted filtered rows, reveal and live recalculation');

    await patch({authorLimit:null,communityLimit:1});
    await seed([{id:7200,community:'hiking'},{id:7201,community:'hiking'},{id:7202,community:'music'}]);
    await mode(7201,'collapse').waitFor();
    assert.deepEqual(await collapsed(),[7201]);
    await post(7200).evaluate(el=>el.remove());
    await copy(7201).waitFor();
    assert.deepEqual(await collapsed(),[]);
    console.log('PASS community limit across distinct authors and reset after original disappears');

    const article='Летом мы отправились исследовать северный берег озера. '.repeat(4);
    const long=article.repeat(50);
    const edited=long.slice(0,5000)+'!'+long.slice(5001);
    const link='https://example.org/notes/42';
    await patch({communityLimit:null,duplicates:true});
    await seed([{id:7300,body:article},{id:7301,body:article},{id:7302,body:article},
      {id:7303,link},{id:7304,link},{id:7305,link:link+'?edition=2'},
      {id:7306,body:'Облака',title:'Закат'},{id:7307,body:'Облака',title:'Закат'},
      {id:7308,body:article,shortened:true},
      {id:7310,body:long},{id:7311,body:long},{id:7312,body:long},{id:7313,body:edited},
      {id:7314,body:long+'Другая запись.',link}]);
    await blocked(7301);
    await blocked(7302);
    await button(7300,'Показать повторы · 2').waitFor();
    await patch({ruleActions:{duplicates:'collapse'}});
    await mode(7301,'collapse').waitFor();
    assert.deepEqual(await collapsed(),[7301,7302,7304,7311,7312,7314]);
    assert.match(await post(7301).locator('[data-pc-ui=reason]').textContent(),/Пост 7300/);
    await button(7300,'Показать повторы · 2').click();
    await copy(7301).waitFor();
    await copy(7302).waitFor();
    assert.equal(await post(7300).locator('[data-pc-ui=reason] button').count(),0);
    await button(7311,'Раскрыть').click();
    await copy(7311).waitFor();
    await button(7310,'Показать повторы · 1').click();
    await copy(7312).waitFor();
    assert.equal(await post(7310).locator('[data-pc-ui=reason] button').count(),0);
    assert.deepEqual(await collapsed(),[7304,7314]);
    await post(7303).evaluate(el=>el.remove());
    await copy(7304).waitFor();
    await post(7305).locator('.story__content-inner a').evaluate((el,href)=>el.href=href,link);
    await mode(7305,'collapse').waitFor();
    assert.match(await post(7305).locator('[data-pc-ui=reason]').textContent(),/Пост 7304/);
    await patch({duplicates:false});
    await copy(7305).waitFor();
    assert.equal(await p.locator('[data-pc-ui=reason]').count(),0);
    console.log('PASS long exact text, one external URL, distinct titles, excluded previews, short text, reveal and regroup');

    await patch({protectReading:true});
    await p.reload();
    await post(1003).waitFor();
    await seed(Array.from({length:14},(_,i)=>({id:7400+i})));
    await copy(7400).hover();
    await tag(7400);
    await mode(7400,'later').waitFor();
    assert.ok(await copy(7400).isVisible());
    await tag(7408);
    await blocked(7408);
    await post(7413).scrollIntoViewIfNeeded();
    await blocked(7400);
    await copy(7401).hover();
    await tag(7401);
    await button(7401,'Оставить').click();
    await mode(7401,'later').waitFor({state:'detached'});
    await post(7413).scrollIntoViewIfNeeded();
    await copy(7402).hover();
    await patch({hiddenIds:['7402']});
    await blocked(7402);
    assert.ok(await copy(7401).isVisible());
    assert.equal(await post(7400).isVisible(),false);
    console.log('PASS late tag while reading, hide outside viewport, keep once, immediate manual hide');
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(profiles,[]);
  } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
