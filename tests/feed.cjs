// Real extension, local fixture. Emulate the site's scroll listener and
// IntersectionObserver separately. No requests for live pages are allowed.
const {launch,fixtureURL,artifacts}=require('./harness.cjs');
const path=require('node:path');
const assert=require('node:assert/strict');

(async()=>{
  const {ctx,page:p,patch,errors,unexpected,profiles}=await launch();
  const notice=p.locator('[data-pc-ui=continuation]');
  const marker=p.locator('article.last-story');
  const feed=p.locator('.stories-feed');
  const calls=()=>p.evaluate(()=>window.signals);
  const none=()=>notice.waitFor({state:'detached'});
  const gotPost=()=>p.locator('article.new-content').waitFor();
  async function setup(mode) {
    await p.goto(fixtureURL);
    await p.locator('[data-story-id="1000"][data-pc-hidden]').waitFor({state:'attached'});
    await p.evaluate(mode=>{
      const box=document.querySelector('.stories-feed__container');
      const root=box.parentElement;
      root.insertAdjacentHTML('beforeend','<button class="stories-feed__load-before" hidden>Показать предыдущие</button>'+
        '<div class="stories-feed__spinner" hidden>Загрузка</div>'+
        '<section class="stories-feed__message" hidden>Отличная работа, все прочитано!</section>');
      const last=box.lastElementChild;
      last.classList.add('last-story');
      last.querySelector('.story__main').insertAdjacentHTML('beforeend','<div class="story-skeleton" style="height:148px"></div>');
      window.signals=0;window.arrivals=0;window.clicked=0;window.mode=mode;window.readable=0;
      root.addEventListener('click',()=>window.clicked++);
      function copyPost(id) {
        const item=box.querySelector('[data-story-id="1003"]').cloneNode(true);
        item.removeAttribute('data-pc-hidden');
        item.querySelectorAll('[data-pc-ui]').forEach(n=>n.remove());
        item.dataset.storyId=String(id);
        return item;
      }
      window.appendBatch=function(good) {
        const old=box.querySelector('.last-story')||box.lastElementChild;
        old.classList.remove('last-story');
        old.querySelector('.story-skeleton').remove();
        const item=copyPost(8000+(++window.arrivals));
        if(good) {
          item.querySelector('.story__rating-count').textContent='20000';
          item.classList.add('new-content');
          root.querySelector('.stories-feed__message').hidden=false;
        } else {
          item.classList.add('last-story');
          item.querySelector('.story__main').insertAdjacentHTML('beforeend','<div class="story-skeleton"></div>');
        }
        box.append(item);
      };
      if(mode==='fill') {
        // A widget and a native placeholder together take more than one
        // screen. Neither contributes anything to the reading budget.
        box.insertAdjacentHTML('afterbegin','<div style="height:600px"></div>'+
          '<article class="story" style="height:500px"><div class="story__main story__placeholder"></div></article>');
      }
      window.addEventListener('scroll',ev=>{
        if(ev.isTrusted) return;
        ++window.signals;
        if(window.mode==='scroll') window.appendBatch(window.signals===2);
        if(window.mode==='fill') {
          const marker=box.querySelector('.last-story');
          if(marker.getBoundingClientRect().bottom>innerHeight) return;
          if(window.arrivals<5) return window.appendBatch(false);
          // Keep the marker in place while adding short posts above it.
          const item=copyPost(9000+(++window.readable));
          item.querySelector('.story__rating-count').textContent='20000';
          item.classList.add('reader-post');
          item.style.cssText='height:360px!important; min-height:0!important; overflow:clip!important';
          box.insertBefore(item,marker);
        }
        if(window.mode==='ready') window.appendBatch(true);
      });
      if(mode==='observed') {
        window.crossings=0;
        const observer=new IntersectionObserver(entries=>{
          if(entries.some(e=>e.isIntersecting) && ++window.crossings===2) {
            observer.disconnect();window.appendBatch(true);
          }
        });
        observer.observe(last.querySelector('.story-skeleton'));
      }
      if(mode==='bare') {
        last.classList.remove('last-story');
        last.querySelector('.story-skeleton').remove();
        box.insertAdjacentHTML('beforeend','<section style="height:1120px"></section>'+
          '<article class="story last-story"><div class="story__main"><div class="story-skeleton" style="height:148px"></div></div></article>');
        const observer=new IntersectionObserver(entries=>{
          if(!entries.some(e=>e.isIntersecting)) return;
          observer.disconnect();
          window.loaderVisibility=getComputedStyle(box.lastElementChild).visibility;
          window.appendBatch(true);
        });
        observer.observe(box.lastElementChild.querySelector('.story-skeleton'));
      }
      if(mode==='busy') root.querySelector('.stories-feed__spinner').hidden=false;
      if(mode==='done') root.querySelector('.stories-feed__message').hidden=false;
    },mode);
  }
  async function selectFirstAction() {
    await feed.evaluate(el=>{el.tabIndex=-1;el.focus({preventScroll:true})});
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(()=>document.activeElement?.dataset.pcUi),'continuation');
    await p.keyboard.press('Enter');
  }
  try {
    await patch({postRange:true,postMin:10000,autoHover:false,feedReserve:0});
    await setup('scroll');
    assert.equal(await p.locator('article[data-pc-hidden]').count(),11);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollHeight-innerHeight),0);
    assert.equal(await marker.isVisible(),false);
    assert.ok(await marker.locator('.story-skeleton').evaluate(el=>el.offsetHeight>=64));
    await gotPost();await none();
    assert.equal(await calls(),2);
    assert.equal(await p.locator('article[data-pc-hidden]').count(),12);
    assert.equal(await p.evaluate(()=>scrollY),0);
    assert.equal(await p.evaluate(()=>window.clicked),0);
    console.log('PASS no scroll room, two filtered batches, next good card visible, no clicks or movement');

    await setup('observed');await gotPost();await none();
    assert.equal(await p.evaluate(()=>window.crossings),2);
    assert.equal(await p.evaluate(()=>scrollY),0);
    assert.equal(await p.locator('[data-pc-rearm]').count(),0);
    console.log('PASS native skeleton remains measurable and receives a second intersection without scrolling');

    await setup('bare');await gotPost();await none();
    assert.equal(await p.evaluate(()=>window.loaderVisibility),'hidden');
    assert.equal(await p.evaluate(()=>scrollY),0);
    console.log('PASS offscreen loader without a header reaches the native observer invisibly');

    await setup('ready');
    await p.evaluate(()=>{
      document.querySelector('.last-story').classList.remove('last-story');
      document.querySelector('.stories-feed__spinner').remove();
    });
    await gotPost();await none();
    assert.equal(await calls(),1);
    console.log('PASS fully collapsed feed without a last-story marker');

    await setup('busy');
    await p.waitForTimeout(1100);
    assert.equal(await calls(),0);
    await p.evaluate(()=>{window.mode='ready';document.querySelector('.stories-feed__spinner').hidden=true});
    await gotPost();await none();assert.equal(await calls(),1);
    await setup('done');await notice.waitFor();
    await p.waitForTimeout(800);
    assert.equal(await calls(),0);
    await selectFirstAction();
    assert.equal(await p.locator('article[data-pc-hidden]').count(),11);
    await patch({enabled:false});
    await none();
    assert.equal(await p.locator('article[data-pc-hidden]').count(),0);
    console.log('PASS no load while busy or after native end, hidden list stays optional, disable clears state');

    await patch({enabled:true});
    await setup('fill');
    const filled=async count=>{
      await p.waitForFunction(n=>window.readable>=n,count,{timeout:12000});
      await p.waitForTimeout(1350);
      assert.equal(await calls(),5+count);
      await none();
      assert.equal(await p.locator('[data-pc-rearm], [style*="--pc-marker-shift"]').count(),0);
    };
    await filled(3);
    assert.equal(await p.evaluate(()=>scrollY),0);
    assert.equal(await p.evaluate(()=>window.clicked),0);
    assert.equal(await p.locator('.reader-post:visible').count(),3);
    assert.equal(await p.locator('article[data-pc-hidden]').count(),16);
    console.log('PASS five rejected batches, then 3 x 360px fill 1024px despite tall filler and fixed marker, no clicks or movement');

    await p.locator('.reader-post .tags__tag').first().evaluate(el=>{el.textContent='Контент нейросетей'});
    await filled(4);
    assert.equal(await p.locator('.reader-post:visible').count(),3);
    await p.setViewportSize({width:1536,height:1200});
    await filled(5);
    await p.setViewportSize({width:1536,height:1024});
    const position=await p.locator('.reader-post:visible').first().evaluate(el=>{
      scrollTo(0,scrollY+el.getBoundingClientRect().top+600);
      return scrollY;
    });
    await filled(6);
    assert.equal(await p.evaluate(()=>scrollY),position);
    console.log('PASS late filtering, larger window and partially read cards each replenish the screen automatically');

    await setup('idle');
    await p.waitForTimeout(8300);
    assert.equal(await calls(),2); // plus one intersection retry
    await notice.waitFor();
    await p.screenshot({path:path.join(artifacts,'continuation.png')});
    await p.evaluate(()=>{window.mode='ready'});
    await selectFirstAction();
    await gotPost();await none();
    assert.equal(await calls(),3);
    console.log('PASS unchanged feed stops after three attempts and offers an explicit retry');

    await setup('idle');
    await p.waitForTimeout(8300);
    assert.equal(await calls(),2);
    // A very slow response can arrive even after the retry button appears.
    // It may itself be entirely filtered out.
    await p.evaluate(()=>{window.mode='ready';window.appendBatch(false)});
    await gotPost();await none();
    assert.equal(await calls(),3);
    assert.equal(await p.evaluate(()=>window.clicked),0);
    console.log('PASS delayed filtered response restarts loading without touching the retry button');

    await setup('idle');
    await p.waitForFunction(()=>window.signals===1);
    assert.equal(await calls(),1);
    await notice.waitFor();
    await p.evaluate(()=>history.pushState(null,'','/story/control'));
    await none();
    assert.equal(await p.locator('article[data-pc-hidden]').count(),0);
    await p.waitForTimeout(850);
    assert.equal(await calls(),1);
    console.log('PASS stalled page stops automatically, direct post navigation cancels recovery');

    await setup('idle');
    await patch({postMin:1});
    await p.waitForTimeout(900);
    assert.equal(await calls(),0);
    await none();
    await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
    await p.waitForFunction(()=>window.signals===1);
    await feed.evaluate(el=>el.remove());
    await none();
    await p.waitForTimeout(1800);
    assert.equal(await calls(),1);
    console.log('PASS long feed is left alone until near the hidden tail, removing it cancels the timer');
    assert.deepEqual(profiles,[]);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
