// Synthetic reaction bars in an isolated Chromium page, with no network.
const {launch,fixtureURL,demo,pathToFileURL}=require('./harness.cjs');
const path=require('node:path');
const assert=require('node:assert/strict');
const asset=name=>path.resolve(__dirname,'..','extension',name);
(async()=>{
  const {ctx,page:p,patch,errors,unexpected,profiles}=await launch();
  try {
    await p.setContent(`<style>button{display:inline-flex;align-items:center;gap:6px;padding:8px;font-size:16px}</style>
      <article class="story"><div class="story__main">
      <header class="story__header"><button>🎄 900</button></header>
      <div class="story__content-wrapper">
        <div class="story__content-inner"><p>🎄 800</p><button class="reaction">🤖 99</button></div>
        <div class="story__tags"><a class="emoji">💀 70</a></div>
        <div class="story__reactions">
          <button id="tree"><span class="emoji"><img width="16" height="16" alt="🎄"></span><span>27</span></button>
          <button id="skull"><span>💀</span><span>3</span></button>
          <button id="dove">🕊️ 15</button>
          <button id="party">🎉<span>7</span></button>
          <button data-emoji="🤖" data-count="2"><i class="icon"></i></button>
          <button><svg width="16" height="16"><use href="#emoji-1fa97"></use></svg>1</button>
          <button><i title="💯"></i>10</button>
          <button aria-label="Реакция 🐱, 11 пользователей"></button>
          <button aria-label="Реакция «Смех», 6"></button>
          <button aria-label="Реакция 😡, 1.2K"></button>
          <button data-reaction-type="fire">1&nbsp;200</button>
          <button><span>❤️</span>1.3K</button>
          <button class="reaction__add">🎄</button>
          <button><span>👩🏽‍🚀</span>4</button>
          <div class="emoji-picker"><button>🪗 127</button></div>
          <div role="menu"><button>💀 150</button></div>
        </div>
        <footer class="story__footer"><div class="reaction-item"><img alt="🎄">26</div></footer>
        <div class="comments"><button data-reaction="🤖">220</button></div>
        <article class="story"><button class="reaction">🎉 90</button></article>
      </div></div></article>`);
    await p.addStyleTag({path:asset('reactions.css')});
    for (const name of ['rules.js','reactions.js','filters.js']) await p.addScriptTag({path:asset(name)});
    const result=await p.evaluate(()=>{
      const story=document.querySelector('article');
      window.original=story.outerHTML;
      window.clicked=[];
      document.querySelector('#tree img').addEventListener('click',e=>clicked.push(e.target.alt));
      document.querySelector('#skull').addEventListener('click',e=>clicked.push(e.currentTarget.textContent));
      const data=PC.readReactions(story,true);
      const change=new MutationObserver(()=>{});
      change.observe(story,{subtree:true,attributes:true,childList:true,characterData:true});
      PC.decorateReactions(story,true);
      const attrs=change.takeRecords().length;
      change.disconnect();
      const content=(selector,pseudo='::after')=>getComputedStyle(story.querySelector(selector),pseudo).content.split(' / ')[0];
      const painted=[content('#tree .emoji'),content('#skull span'),content('#dove'),content('#party','::before')];
      const keys=['✋','💀','🕊️','🐈‍⬛','👍🏽','👩🏽‍🚀','🇦🇲','1️⃣','🤖🤖','1','__proto__',null].map(PC.reactionKey);
      const limits=PC.settings({reactionLimits:{'🎄':'26',skull:3,'👩🏽‍🚀':0,fire:-1,heart:'',like:1.5,bad:2}}).reactionLimits;
      const check=(reactionLimits,alternateEmoji=false)=>PC.compile(PC.settings({reactionLimits,alternateEmoji}))
        .evaluate({tags:[],title:'',body:'',reactions:data}).reasons;
      return {data,attrs,painted,keys,limits,at:check({skull:3,robot:2,tree:27}),
        over:check({skull:2,robot:1,accordion:0,'🐱':10},true)};
    });
    assert.deepEqual(result.data,{tree:27,skull:3,dove:15,party:7,robot:2,accordion:1,hundred:10,'🐱':11,laugh:6,fire:1200,'👩🏽‍🚀':4});
    assert.deepEqual(result.keys,['✋','skull','dove','🐈‍⬛','👍🏽','👩🏽‍🚀','🇦🇲','1⃣','','','','']);
    assert.equal(result.attrs,0);
    assert.deepEqual(result.painted,['"💩"','"🤡"','"🐓 15"','"🤮"']);
    assert.equal(await p.getByRole('button',{name:'🕊️ 15',exact:true}).count(),1);
    console.log('PASS multiple chip layouts, isolated post counters, four local paint substitutions and no repeated mutations');
    assert.deepEqual(result.limits,{tree:26,skull:3,'👩🏽‍🚀':0});
    assert.deepEqual(result.at,[]);
    assert.equal(result.over.length,4);
    assert.ok(result.over.some(item=>item.includes('🤡')));
    console.log('PASS arbitrary emoji, strict > thresholds, invalid and empty limits ignored');
    await p.locator('#tree img').click();
    await p.locator('#skull').click();
    assert.deepEqual(await p.evaluate(()=>clicked),['🎄','💀3']);
    const restored=await p.evaluate(()=>{
      const story=document.querySelector('article');
      PC.decorateReactions(story,false);
      return story.outerHTML===original;
    });
    assert.equal(restored,true);
    const changed=await p.evaluate(()=>{
      const story=document.querySelector('article');
      PC.decorateReactions(story,true);
      document.querySelector('#skull span').textContent='🤖';
      document.querySelector('#tree img').alt='🎉';
      document.querySelector('[data-count]').dataset.count='88';
      const data=PC.readReactions(story,true);
      return [data.robot,data.tree,data.party,data.skull||0,
        document.querySelector('#skull span').hasAttribute('data-pc-reaction-text'),
        document.querySelector('#tree .emoji').getAttribute('data-pc-reaction-overlay')];
    });
    assert.deepEqual(changed,[88,26,27,0,false,'🤮']);
    console.log('PASS native icon and button events, complete restoration and reused chip updates');

    await patch({alternateEmoji:true,reactionLimits:{skull:3},protectReading:false,autoHover:false});
    await p.goto(fixtureURL);
    const story=p.locator('article[data-story-id="1003"]');
    const mount=()=>story.evaluate(el=>el.querySelector('.story__footer').insertAdjacentHTML('beforebegin',
      '<div class="story__reactions"><button data-reaction="skull" data-count="3"><span>💀</span></button></div>'));
    const symbol=story.locator('[data-pc-reaction-text="🤡"]');
    const chip=story.locator('[data-reaction="skull"]');
    await story.waitFor();
    await mount();
    await symbol.waitFor();
    await chip.evaluate(el=>el.dataset.count='4');
    await story.waitFor({state:'hidden'});
    await chip.evaluate(el=>el.dataset.count='2');
    await story.waitFor();
    await patch({alternateEmoji:false});
    await symbol.waitFor({state:'detached'});
    await chip.evaluate(el=>el.dataset.count='5');
    await story.waitFor({state:'hidden'});
    await patch({reactionLimits:{}});
    await story.waitFor();
    await chip.evaluate(el=>el.dataset.count='1');
    await patch({reactionLimits:{skull:3},alternateEmoji:true});
    await symbol.waitFor();
    await patch({enabled:false});
    await symbol.waitFor({state:'detached'});
    await patch({enabled:true});
    await symbol.waitFor();
    console.log('PASS actual extension responds to data-count updates, hidden rows, independent switches and global reset');

    await p.goto(fixtureURL+'story/control');
    await p.locator('html[data-pc-on]').waitFor();
    await story.evaluate(el=>{
      const wrapper=document.createElement('div');
      wrapper.className='page-story__story';
      document.querySelector('.main').prepend(wrapper);
      wrapper.append(el);
    });
    await mount();
    await chip.evaluate(el=>el.dataset.count='999');
    await symbol.waitFor();
    assert.ok(await story.isVisible());
    console.log('PASS a direct post stays visible above threshold with the new icon');

    // The local demo exposes PC, which lets us count reader calls without
    // injecting instrumentation into the user's browser or any site.
    await p.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      document.addEventListener('load',event=>{
        if(event.target?.src?.endsWith('/rules.js'))chrome.storage.local.get=async()=>({
          protectReading:false,autoHover:false,reactionLimits:{skull:999},alternateEmoji:true
        });
      },true);
    });
    await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
    await p.locator('html[data-pc-on]').waitFor();
    await mount();
    await symbol.waitFor();
    await p.waitForTimeout(300);
    const stats=await chip.evaluate(async el=>{
      const card=PC.readCard,read=PC.readReactions;
      let cards=0,bars=0;
      PC.readCard=(...args)=>{cards++;return card(...args)};
      PC.readReactions=(...args)=>{bars++;return read(...args)};
      const start=performance.now();
      try {
        for(let i=0;i<10;i++) {
          for(let j=1;j<=100;j++)el.dataset.count=String(i*100+j);
          await Promise.resolve();
          await Promise.resolve();
        }
        return {bars,cards,ms:Math.round((performance.now()-start)*10)/10};
      } finally {PC.readCard=card;PC.readReactions=read}
    });
    console.log('1000 counter updates in ten batches',stats);
    await story.waitFor({state:'hidden'});
    assert.ok(stats.bars>0&&stats.bars<=10);
    assert.equal(stats.cards,0);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(profiles,[]);
  } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
