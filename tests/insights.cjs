const {launch,demo,pathToFileURL,fixtureURL,artifacts}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
  const {ctx,page:p,patch,get,unexpected,errors}=await launch();
  try{
    await patch({autoHover:false});
    await p.goto(fixtureURL);
    const card=id=>p.locator('[data-story-id="'+id+'"]');
    await card(1000).waitFor();
    assert.equal((await get())['pc-daily'],undefined);
    await patch({localStats:true});
    const waitDaily=async count=>{
      for(let i=0;i<45;i++){
        const d=(await get())['pc-daily'];
        if((d?.seen??0)===count)return d;
        await p.waitForTimeout(100);
      }
      assert.fail('Unexpected daily stats '+JSON.stringify((await get())['pc-daily']));
    };
    const stats=await waitDaily(11);
    assert.equal(stats.rules.doubleQuestions,2);
    assert.equal(stats.authors['Северный лис'],1);
    assert.ok(!JSON.stringify(stats).includes('1000'));
    assert.ok(!JSON.stringify(stats).includes('Баренцева'));
    await patch({postRange:true,postMin:999});
    await card(1000).waitFor({state:'hidden'});
    await p.waitForTimeout(640);
    const filtered=(await waitDaily(11)).filtered;
    assert.ok(filtered>stats.filtered);
    await patch({postRange:false});await patch({postRange:true});
    await p.waitForTimeout(640);
    assert.equal((await waitDaily(11)).filtered,filtered);
    const second=await ctx.newPage();
    await second.goto(fixtureURL);await waitDaily(22);
    await second.close();
    await patch({localStats:false,postRange:false});
    assert.equal(await waitDaily(0),undefined);
    console.log('PASS daily stats opt-in, tab deduplication, cross-tab counts, no IDs or texts, opt-out deletes data');
    await patch({trials:{doubleQuestions:Date.now()+1500}});
    const example=card(1002);
    await example.locator('[data-pc-ui=reason]').waitFor();
    assert.equal(await example.getAttribute('data-pc-mode'),'mark');
    await card(1004).waitFor({state:'hidden'});
    await example.waitFor({state:'hidden'});
    assert.deepEqual((await get()).trials,{});
    console.log('PASS trial expiry without reload, independent rules remain enabled');
    await p.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    });
    await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const panel=p.locator('[data-pc-ui=panel]');
    const click=(name,root=panel)=>root.getByRole('button',{name,exact:true}).click();
    const section=name=>panel.locator('details').filter({has:p.locator('summary',{hasText:name})});
    await click('Все настройки');
    const find=panel.getByLabel('Найти настройку');
    await find.fill('диагностика');
    assert.equal(await panel.locator('details:visible').count(),1);
    const diag=section('Скорость и диагностика');
    await diag.locator('summary').click();await click('Проверить страницу',diag);
    const report=await diag.locator('.pc-report').innerText();
    assert.match(report,/Распознано — \d+/);
    assert.ok(!/https:|Баренцева|Северный лис|@sample/.test(report));
    await panel.screenshot({path:path.join(artifacts,'diagnostics.png'),animations:'disabled'});
    await click('Сбросить');
    const actions=section('Действия фильтров');
    await actions.locator('summary').click();
    await actions.locator('select').selectOption('doubleQuestions');
    await click('Проверять сутки',actions);await example.waitFor();
    assert.equal(await example.getAttribute('data-pc-mode'),'mark');
    await click('Завершить пробу',actions);await example.waitFor({state:'hidden'});
    console.log('PASS settings search, diagnostic privacy, 24-hour trial UI and rollback');
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
