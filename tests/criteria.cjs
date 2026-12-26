// Isolated renderer only. Fake profiles use membership and comment elements
// with the same structure as the public counter and registration controls.
const {launch,fixtureURL,demo,pathToFileURL,profileHTML}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const article='В субботу городские власти объявили о строительстве первой линии скоростного трамвая между вокзалом и центральной площадью. Новый маршрут пройдёт вдоль набережной через промышленный район, затем повернёт возле парка и закончится около университета. Работы начнутся весной будущего года. Перевозчик планирует купить двенадцать современных вагонов и подготовить новые остановки.';
const similar=article.replace('городские власти','работники мэрии').replace('центральной','главной').replace('закончится','завершится');
const other='Вчера вечером геологи продолжили исследования близ северного берега озера. Пробы древней породы собраны во время продолжительной экспедиции летом. Следующим шагом будет лабораторная проверка образцов, которую организует столичный университет после завершения полевых работ. Учёные надеются установить возраст отложений независимо от прежних оценок.';
(async()=>{
  const {ctx,page:p,patch,sw,profiles,errors,unexpected}=await launch();
  const post=n=>p.locator('[data-story-id="'+n+'"]');
  const visible=(n,on=true)=>post(n).waitFor({state:on?'visible':'hidden'});
  const blocked=n=>p.locator('[data-story-id="'+n+'"][data-pc-hidden]').waitFor({state:'attached'});
  const settle=()=>p.waitForTimeout(150);
  try{
    await p.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    });
    await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const panel=p.locator('[data-pc-ui=panel]');
    const button=(area,title)=>area.getByRole('button',{name:title,exact:true});
    const section=name=>panel.locator('details').filter({has:p.locator('summary',{hasText:name})});
    const saved=()=>p.evaluate(()=>chrome.storage.local.get(null));
    await panel.waitFor();
    const results=await p.evaluate(([article,similar,other])=>{
      const profile=html=>{
        const el=document.createElement('div');el.className='profile';el.innerHTML=html;return PC.accountAge(el);
      };
      const signature=t=>PC.similarData({body:t});
      const index=PC.similarIndex(),ref={id:1};
      index.add(signature(article),ref);
      const test=(body,s={},extra={})=>{
        const found=[];
        PC.evaluateCriteria({...PC.criteriaDefaults,...s},{body,title:'',...extra},null,(k,t)=>found.push(k));
        return found;
      };
      return {
        days:profile('<div class="profile__digital"><b>18 дней</b><span>на Пикабу</span></div>'),
        weeks:profile('<div class="profile__digital">На Пикабу 2 недели 4 дня</div>'),
        invalid:profile('<time class="profile__registration-date" datetime="2022-02-31"></time>'),
        birthday:profile('<time class="profile__date" datetime="2024-01-03">День рождения</time>'),
        unrelated:profile('<div class="profile__about"><div class="profile__digital">На Пикабу 1 день</div></div>'),
        unknown:profile('<div class="profile__digital">1 подписчик</div>'),
        explicit:profile('<div data-registration-date="2022-05-01"></div>')?.accountDays>100,
        matched:index.find(signature(similar))===ref,rejected:index.find(signature(other))===null,
        skipShort:signature('Облака')===null,skipCut:PC.similarData({body:article,truncated:true})===null,
        promo:['Друзья! Ссылка в профиле.','Продолжение в ТГ','Пишите мне в личку','По промокоду TEST30']
          .map(body=>test(body,{promoCalls:true}).length),
        clean:['«Ссылка в профиле»','Не пишите в личку','Продолжение в ТГ?','Ссылка в профиле не открывается.']
          .map(body=>test(body,{promoCalls:true}).length),
        length:[test('🔧Я',{textMin:2,textMax:2}),test('Коротко',{textMin:400},{truncated:true}),test('А',{textMin:2})],
        debate:[null,200,201].map(comments=>test('',{debateScore:50,debateComments:200},{score:49,comments})),
        allowed:PC.exceptTag({tagExceptions:[{id:'25',path:'/@test',tag:'ёж'}]},{author:{id:'/@test'}},'ЕЖ'),
        conflict:PC.exceptTag({tagExceptions:[{id:'25',path:'/@test',tag:'ёж'}]},{author:{id:'28',path:'/@test'}},'ЕЖ')
      };
    },[article,similar,other]);
    assert.deepEqual(results,{
      days:{accountDays:18},weeks:{accountDays:18},invalid:null,birthday:null,unrelated:null,unknown:null,explicit:true,
      matched:true,rejected:true,skipShort:true,skipCut:true,promo:[1,1,1,1],clean:[0,0,0,0],length:[[],[],['textLength']],
      debate:[[],[],['debate']],allowed:true,conflict:false
    });
    console.log('PASS profile dates and periods, unrelated fields, narrow promotional phrases, Unicode length, similar text and tag IDs');
    await button(panel,'Все настройки').click();
    const criteria=section('Текст и обсуждения');
    await criteria.locator('summary').click();
    const form=name=>criteria.getByRole('form',{name,exact:true});
    const length=form('Длина текста');
    await length.locator('[name=textMin]').fill('500');
    await button(length,'Проверить').click();
    assert.match(await length.locator('.status').innerText(),/Совпадений.*[1-9]/);
    assert.equal((await saved()).textMin,undefined);
    await button(length,'Сохранить').click();await blocked(1003);
    await button(length,'Сбросить').click();await visible(1003);
    const debate=form('Активные споры');
    await debate.locator('[name=debateScore]').fill('128');
    await button(debate,'Сохранить').click();await debate.locator('.error').waitFor();
    await debate.locator('[name=debateComments]').fill('35');
    await button(debate,'Сохранить').click();await blocked(1003);
    await post(1003).locator('.story__footer a').first().evaluate(el=>el.textContent='35 комментариев');
    await visible(1003);
    await button(debate,'Сбросить').click();
    await criteria.locator('[data-key="promoCalls"]').click();
    const copy=post(1003).locator('.story__content-inner p');
    await copy.evaluate(el=>el.innerHTML='Обзор. <blockquote>Продолжение в ТГ</blockquote>');
    await settle();await visible(1003);
    await copy.evaluate(el=>el.textContent='Обзор. Продолжение в ТГ');
    await blocked(1003);
    await criteria.locator('[data-key="promoCalls"]').click();await visible(1003);
    const age=form('Возраст аккаунта');
    await age.locator('[name=authorDays]').fill('30');
    await button(age,'Сохранить').click();
    assert.equal((await saved()).authorDays,30);
    await button(panel,'Назад').click();
    await post(1003).locator('[data-pc-ui="card"] button').click();
    await button(p,'Разрешить тег этому автору…').click();
    const exc=section('Исключения по тегам');
    await exc.locator('select').selectOption({label:'Радио'});
    await button(exc,'Разрешить тег').click();
    assert.equal((await saved()).tagExceptions[0].tag,'Радио');
    console.log('PASS length preview and reset, debate pair and exact boundaries, ad toggle, age input, author-tag menu');
    await patch({autoHover:false,similar:true,protectReading:false,debateScore:128,debateComments:200});
    await p.goto(fixtureURL);
    await visible(1003);
    await p.evaluate(([article,similar,other])=>{
      const text=(n,t)=>document.querySelector('[data-story-id="'+n+'"] .story__content-inner p').textContent=t;
      text(1000,article);text(1003,similar);text(1007,other);
    },[article,similar,other]);
    await post(1003).locator('[data-pc-ui=reason]').waitFor();
    assert.match(await post(1003).locator('[data-pc-ui=reason]').innerText(),/Похожий текст/);
    await post(1000).evaluate(el=>el.remove());
    await post(1003).locator('.story__content-inner').waitFor();
    await post(1003).locator('.story__footer').evaluate(f=>{
      f.innerHTML='<a class="story__comments-link story__to-comments"><span class="story__comments-link-count">201</span></a>';
    });
    await blocked(1003);
    await post(1003).locator('.story__comments-link-count').evaluate(el=>el.textContent='1.2K');
    await visible(1003);
    const exception={id:'4003',name:'Мастерская',path:'/@sample4003',tag:'Радио'};
    await patch({blockedTags:['Радио'],tagExceptions:[exception]});await settle();await visible(1003);
    await patch({blockedTags:['Радио','Ремонт']});await blocked(1003);
    await patch({blockedTags:['Радио']});await visible(1003);
    await patch({tagExceptions:[]});await blocked(1003);
    await patch({tagExceptions:[{id:'4004',name:'Генератор',tag:'Контент нейросетей'}]});await visible(1004);
    assert.deepEqual(profiles,[]);
    console.log('PASS near-duplicate collapse, re-evaluation after removal, live-shaped comments, exact personal tag exception');
    const requests=[];
    const day=new Date();
    day.setDate(day.getDate()-12);
    const date=[day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');
    const registration='<div class="profile__section profile__section_non-border"><div class="profile__user-information">'+
      '<time class="hint" datetime="'+date+'T10:45:28+03:00">1 неделя 5 дней</time></div></div>';
    await p.route(fixtureURL+'@sample4000',r=>{
      requests.push('4000');
      return r.fulfill({contentType:'text/html',body:profileHTML(4000,12640).replace('</div></div></div>','</div>'+registration+'</div></div>')});
    });
    // Retain a single card for a precise check of the cached profile count.
    await patch({enabled:false,blockedTags:[],tagExceptions:[],similar:false,authorDays:13,autoHover:true});
    await p.goto(fixtureURL);
    await post(1000).evaluate(el=>el.parentElement.replaceChildren(el));
    await patch({enabled:true});
    await blocked(1000);
    const cache=await sw.evaluate(async()=> (await chrome.storage.session.get('pc-rating-cache'))['pc-rating-cache']);
    assert.equal(cache[0][1].accountDays,12);
    await patch({authorDays:12});await visible(1000);
    await patch({authorDays:13});await blocked(1000);
    await settle();assert.deepEqual(requests,['4000']);
    assert.deepEqual(profiles,[]);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS explicit registration date from existing profile queue, strict age boundary and one profile request');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
