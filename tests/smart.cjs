// Real unpacked extension and a local shadow-root demo, using only fake content.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch,fixtureURL,demo,pathToFileURL,artifacts}=require('./harness.cjs');
for(const name of ['rules','reactions','criteria','smart','filters'])require('../extension/'+name+'.js');
const now=Date.now(),before=h=>now-3600000*h;
function evaluate(data,settings,paused){
  return PC.compile(PC.settings({endings:[],doubleQuestions:false,...settings}),new Set(paused)).evaluate(
    {title:'',body:'',tags:[],author:{id:'17'},...data},null).keys;
}
const spam={bait:true,smm:true};
for(const body of ['Что скажете?','Жду ваших историй!','Всем спасибо. А что вы думаете об этом?','Одному мне кажется, что это реклама?'])
  assert.deepEqual(evaluate({body},spam),['bait'],body);
for(const body of ['«Что скажете?»','Он говорил, что думаете?','Не подписывайтесь на этот канал.','Если увидите фразу «Купите по промокоду», сообщите мне.','Скидка на бензин составит 3%.'])
  assert.deepEqual(evaluate({body,links:['https://example.test']},spam),[],body);
assert.deepEqual(evaluate({body:'Что скажете?',truncated:true},spam),[]);
assert.deepEqual(evaluate({title:'Что скажете?',truncated:true},spam),['bait']);
assert.deepEqual(evaluate({body:'Подпишитесь на нас!'},spam),[]);
assert.deepEqual(evaluate({body:'Подпишитесь на нас!',links:['https://example.test']},spam),['smm']);
assert.deepEqual(evaluate({body:'Закажите сейчас по промокоду WINTER.'},spam),['smm']);
assert.deepEqual(evaluate({body:'Закажите сейчас по промокоду WINTER.'},{...spam,allowedAuthors:[{id:'17'}]}),[]);
assert.deepEqual(evaluate({body:'Жду ваших историй!'},spam,['bait']),[]);
const dynamic={dynamicScore:true,scoreHour:12,scoreDay:120};
for(const [age,n] of [[0,0],[.5,6],[1,12],[12.5,66],[24,120],[100,120]])assert.equal(PC.ageLimit(dynamic,before(age),now),n);
for(const publishedAt of [null,NaN,before(-1)])assert.deepEqual(evaluate({score:0,publishedAt},dynamic),[]);
assert.deepEqual(evaluate({score:12,publishedAt:before(1)},dynamic),[]);
assert.deepEqual(evaluate({score:11,publishedAt:before(1)},dynamic),['dynamicScore']);
const w={weightedReactions:true,weightMin:10,weightLimit:10};
for(const [reactions,expected] of [[{robot:8},[]],[{skull:5,laugh:5},[]],[{skull:6,laugh:4},['weightedReactions']],[{skull:6,heart:2,laugh:2},[]]])
  assert.deepEqual(evaluate({reactions},w),expected);
assert.deepEqual(evaluate({reactions:{skull:6,laugh:6}},{...w,weightPerTen:true}),[]);
assert.deepEqual(evaluate({reactions:{skull:6,laugh:5}},{...w,weightPerTen:true}),['weightedReactions']);
assert.deepEqual(evaluate({reactions:{skull:6,laugh:4}},{...w,reactionWeights:{skull:0}}),[]);
const unsafe=PC.settings({reactionWeights:{skull:'x',evil:100},scoreHour:-1,weightMin:'bad'});
assert.deepEqual(unsafe.reactionWeights,PC.smartDefaults.reactionWeights);assert.equal(unsafe.scoreHour,10);assert.equal(unsafe.weightMin,10);
const prof=PC.settings({profiles:{hot:{...w,...dynamic}}});
assert.equal(PC.effective(prof,'hot').scoreHour,12);assert.equal(PC.effective(prof,'best').weightedReactions,false);
console.log('PASS bait, commercial cues, quotes and negation, age interpolation, custom weights, minimum, percentages and local profiles');
(async()=>{
  const {ctx,page:p,patch,unexpected,errors}=await launch();
  const post=id=>p.locator('article[data-story-id="'+id+'"]');
  const visible=id=>post(id).waitFor({state:'visible'});
  const blocked=id=>p.locator('article[data-story-id="'+id+'"][data-pc-hidden]').waitFor({state:'attached'});
  const action=(area,text)=>area.getByRole('button',{name:text,exact:true});
  try{
    await patch({autoHover:false,topicGroups:true,repeatAuthors:true,...spam,...w,...dynamic,protectReading:false});
    await p.goto(fixtureURL);await visible(1003);
    const title='В Казани открыли новый мост через реку Казанку';
    await p.evaluate(title=>{
      const template=document.querySelector('[data-story-id="1003"]').cloneNode(true);
      for(const node of template.querySelectorAll('[data-pc-ui]'))node.remove();
      const chunk=document.createDocumentFragment();
      function add(id,headline,author=id,body='',hours=2,score=300){
        const el=template.cloneNode(true),link=el.querySelector('.story__user-link');
        el.dataset.storyId=id;el.dataset.authorId=author;
        link.dataset.id=author;link.textContent='Автор '+author;link.href='/@sample'+author;
        el.querySelector('.story__title-link').textContent=headline;
        el.querySelector('.story__content-inner p').textContent=body;
        el.querySelector('.story__rating-count').textContent=score;
        el.querySelector('.tags__tag').textContent='Новости';
        el.querySelector('time').dateTime=new Date(Date.now()-hours*3600000).toISOString();
        chunk.append(el);return el;
      }
      add(7001,title);add(7002,'Новый мост через Казанку открыли в Казани');add(7003,'Мост через реку Казанку открыли в Казани');
      add(7004,title,7004,'',70);
      add(7005,'Авторский пост с вопросом',7005,'Жду ваших историй!');
      add(7006,'Предложение',7006,'Подписывайтесь на мой канал. Только сегодня скидка!');
      add(7007,'Клуб начинающих механиков',7007,'',24,119);
      const el=add(7008,'Как я провёл лето');
      el.querySelector('.story__footer').insertAdjacentHTML('beforebegin','<div class="story__emotions"><div class="emotions"><button class="emotion-btn" data-id="27" data-count="6"></button><button class="emotion-btn" data-id="16" data-count="4"></button></div></div>');
      const repeated='Путешествие среди горных ручьёв показало насколько незабываемыми бывают северные пейзажи вдали больших городов зимой вечером';
      add(7009,'Первая прогулка',7777,repeated);add(7010,'Вторая прогулка',7777);add(7011,'Третья прогулка',7777,repeated);
      document.querySelector('.stories-feed__container').replaceChildren(chunk);
    },title);
    await visible(7001);for(const n of [7002,7003,7005,7006,7007,7008])await blocked(n);
    for(const n of [7004,7009,7010])await visible(n);
    await p.locator('[data-story-id="7011"][data-pc-mode="collapse"]').waitFor();
    await action(post(7001),'Ещё по теме · 2').click();
    await visible(7002);await visible(7003);
    await action(post(7001),'Свернуть по теме').click();
    await blocked(7002);await blocked(7003);
    await post(7001).evaluate(el=>el.remove());
    await visible(7002);await blocked(7003);
    await post(7007).locator('time').evaluate(el=>el.setAttribute('datetime','2025-02-31T12:00:00Z'));
    await visible(7007);
    await post(7008).locator('[data-id="27"]').evaluate(el=>el.dataset.count='5');
    await visible(7008);
    await patch({allowedAuthors:[{id:'7777'},{id:'7003'}]});
    await visible(7003);await post(7011).locator('.story__content-inner').waitFor();
    console.log('PASS repeat author collapse, topic expand and fold, removed primary, exact date, live reaction update, allowed authors');
    await p.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    });
    await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const panel=p.locator('[data-pc-ui=panel]');
    const section=name=>panel.locator('details').filter({has:p.locator('summary',{hasText:name})});
    const saved=()=>p.evaluate(()=>chrome.storage.local.get(null));
    await action(panel,'Все настройки').click();
    const smart=section('Умные фильтры');await smart.locator('summary').click();
    await smart.locator('[name=scoreHour]').fill('90');await smart.locator('[name=scoreDay]').fill('70');
    await action(smart,'Сохранить').click();await smart.locator('.error').waitFor();assert.equal((await saved()).scoreHour,undefined);
    await smart.locator('[name=scoreDay]').fill('150');await action(smart,'Сохранить').click();assert.equal((await saved()).scoreDay,150);
    await smart.locator('[data-key=bait]').click();assert.equal((await saved()).bait,true);
    const weights=section('Вес реакций');await weights.locator('summary').click();
    await weights.locator('[name=skull]').fill('8');await action(weights,'Проверить').click();
    assert.match(await weights.locator('.status').innerText(),/Совпадений в ленте/);assert.equal((await saved()).reactionWeights,undefined);
    await action(weights,'Сохранить').click();assert.equal((await saved()).reactionWeights.skull,8);
    await weights.locator('[data-key=weightedReactions]').click();assert.equal((await saved()).weightedReactions,true);
    await weights.locator('summary').evaluate(e=>e.scrollIntoView({block:'start',container:'nearest'}));
    await weights.screenshot({path:path.join(artifacts,'weighted.png')});
    const benchmark=await p.evaluate(()=>{
      // Adversarial set of headlines with shared terms. Every second post is
      // about the preceding one. Unrelated pairs have different numbers.
      const feed=document.createElement('div'),records=new Map(),paused=new Set();
      const s=PC.settings({topicGroups:true,repeatAuthors:true,similar:true,duplicates:true});
      feed.hidden=true;feed.className='stories-feed__container';
      for(let i=0;i<1000;i++){
        const id=String(i+1),n=i>>1;
        const title='Открытие новой станции метро около парка в районе '+n;
        const card={title,body:'Объявили о запуске станции метро в новом районе '+n,tags:['Новости']};
        const el=document.createElement('article');el.className='story';feed.append(el);
        records.set(el,{post:true,key:id,title,author:id,storyId:id,baseKeys:[],baseReasons:[],
          similarData:PC.similarData(card),smartInfo:PC.smartInfo(card)});
      }
      document.body.append(feed);
      const times=[];
      for(let j=0;j<12;j++){
        const t=performance.now();PC.groupFeed(records,s,paused);times.push(performance.now()-t);
      }
      const entries=[...records.values()];
      // The second post belongs to the first topic, so it must never become
      // the invisible parent for an unrelated later post with a repeated URL.
      entries[1].duplicateLink=entries[2].duplicateLink='https://example.test/one';
      PC.groupFeed(records,s,paused);
      feed.remove();times.sort((a,b)=>a-b);
      return {cards:records.size,grouped:[...records.values()].filter(e=>e.action==='hide').length,
        hiddenParent:entries[2].keys.includes('duplicates'),
        medianMs:+times[6].toFixed(1),worstMs:+times[11].toFixed(1)};
    });
    console.log('Topic index across 1000 local elements',benchmark);
    assert.equal(benchmark.grouped,500);assert.equal(benchmark.cards,1000);assert.equal(benchmark.hiddenParent,false);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS field validation, preview before save, activation, visual weight editor');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
