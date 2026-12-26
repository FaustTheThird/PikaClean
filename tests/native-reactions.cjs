// Public Pikabu feed markup observed on 2026-12-26. Synthetic numbers,
 // abbreviated labels and inert SVGs. No third-party assets or posts.
const {launch,fixtureURL,demo,pathToFileURL,artifacts}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const cases=[[35,'christmastree',3],[11,'dove',2],[27,'skull',2],[34,'party',1],[43,'ai',1],[39,'accordion',1],[16,'lol',6]];
const row='<div class="story__emotions" data-nosnippet><div class="emotions" data-showed-count="4">'+
  cases.map(([id,name,count],i)=>'<button data-id="'+id+'" data-count="'+count+'" class="emotion-btn'+(i>=4?' emotion-btn_collapsed':'')+'">'+
  '<svg xmlns="http://www.w3.org/2000/svg" class="icon icon--ui-kit__'+name+'_m"><use xlink:href="#icon--ui-kit__'+name+'_m"></use></svg>'+
  '<span class="emotion-btn__count">'+count+'</span></button>').join('')+
  '<button class="emotion-btn emotion-btn_expand" data-count="3">Ещё 3</button>'+
  '<button data-id="15" class="emotion-btn emotion-btn_like" hidden></button><button class="emotion-btn emotion-btn_add"></button></div></div>';
(async()=>{
  const {ctx,page:p,patch,unexpected,errors}=await launch();
  try{
    await patch({alternateEmoji:true,autoHover:false,protectReading:false});
    const card=p.locator('[data-story-id="1000"]');
    const insert=async()=>{
      await card.waitFor();
      await card.locator('.story__footer').evaluate((el,html)=>el.insertAdjacentHTML('beforebegin',html),row);
    };
    const btn=id=>card.locator('.emotion-btn[data-id="'+id+'"]');
    const hidden=()=>card.waitFor({state:'hidden'});
    await p.goto(fixtureURL);await insert();
    await p.addStyleTag({content:'.emotion-btn{display:inline-flex;align-items:center;color:#ddd;padding:8px;gap:4px;background:#282c30;border:0;border-radius:20px;margin:6px}.emotion-btn_collapsed,.emotion-btn_like,.emotion-btn_add{display:none}.emotion-btn svg{width:16px;height:16px}'});
    await card.locator('[data-pc-reaction-native]').first().waitFor();
    assert.deepEqual(await card.locator('[data-pc-reaction-native]').evaluateAll(list=>list.map(node=>node.dataset.pcReactionNative)),['💩','🐓','🤡','🤮']);
    for(const [id] of cases.slice(0,4)){
      assert.equal(await btn(id).locator('svg').isVisible(),false);
      assert.ok(await btn(id).evaluate(el=>getComputedStyle(el,'::before').content.includes(el.dataset.pcReactionNative)));
    }
    await card.locator('.emotions').screenshot({path:path.join(artifacts,'native-reactions.png')});
    await btn(35).evaluate(el=>el.addEventListener('click',()=>el.dataset.clicked=el.getAttribute('data-id')));
    await btn(35).click();assert.equal(await btn(35).getAttribute('data-clicked'),'35');
    await patch({alternateEmoji:false});await btn(35).locator('svg').waitFor();
    assert.equal(await btn(35).locator('use').getAttribute('xlink:href'),'#icon--ui-kit__christmastree_m');
    console.log('PASS native emotion-btn SVG replacement, original ID, same button click and restoration');
    const group={kind:'percent',keys:['tree','dove','skull','party'],n:50,min:16};
    await patch({reactionGroups:[group]});await p.waitForTimeout(140);await card.waitFor();
    await btn(35).evaluate(el=>el.dataset.count='4');await hidden();
    await patch({reactionGroups:[{...group,min:18}]});await card.waitFor();
    await patch({reactionGroups:[{kind:'sum',keys:['robot','accordion'],n:1,min:0}]});await hidden();
    await patch({reactionGroups:[],reactionLimits:{robot:1}});await card.waitFor();
    await btn(43).evaluate(el=>{el.dataset.count='5067';el.querySelector('span').textContent='5.1K'});
    await hidden();await patch({reactionLimits:{robot:5067}});await card.waitFor();
    await patch({reactionLimits:{robot:5066}});await hidden();
    await patch({reactionLimits:{},alternateEmoji:true});await card.waitFor();
    await btn(27).evaluate(el=>{el.dataset.id='34';el.querySelector('use').setAttribute('xlink:href','#icon--ui-kit__party_m')});
    await p.waitForTimeout(100);
    assert.equal(await btn(34).first().getAttribute('data-pc-reaction-native'),'🤮');
    console.log('PASS exact 50%, minimum, collapsed counters, sum, exact 5067 despite 5.1K, recycled button');
    await p.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    });
    await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
    await insert();
    const panel=p.locator('[data-pc-ui=panel]');
    const click=(name,root=panel)=>root.getByRole('button',{name,exact:true}).click();
    await click('Все настройки');
    const section=panel.locator('details').filter({has:p.locator('summary',{hasText:'Суммы и проценты'})});
    await section.locator('summary').click();
    await section.getByLabel('Порог группы').fill('35');
    await click('Проверить в ленте',section);
    assert.match(await section.locator('.status').innerText(),/Совпадений в ленте — 1/);
    await card.waitFor();
    await section.evaluate(el=>el.scrollIntoView({block:'start',container:'nearest'}));
    await panel.screenshot({path:path.join(artifacts,'groups.png'),animations:'disabled'});
    await click('Добавить',section);await hidden();
    await click('Удалить',section);await card.waitFor();
    await click('Назад');
    await card.locator('[data-pc-ui=card] button').click();
    await click('Почему я это вижу?',p);
    const explanation=panel.locator('.insight');
    await explanation.first().waitFor();
    assert.match(await explanation.last().innerText(),/Распознано кнопок · 7.*«Ещё» · 3/);
    await panel.screenshot({path:path.join(artifacts,'why.png'),animations:'disabled'});
    console.log('PASS group editor, preview, removal and explanation with folded reactions');
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
