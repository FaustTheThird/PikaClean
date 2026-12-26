// Real browser handlers against a local, fictional feed and a temporary Chrome profile.
const {launch,demo,pathToFileURL,fixtureURL}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
(async()=>{
  const {ctx,page:p,patch,unexpected,errors}=await launch();
  try{
    await p.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    });
    await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const card=n=>p.locator('[data-story-id="'+n+'"]');
    const first=card(1000),second=card(1003);
    const panel=p.locator('[data-pc-ui=panel]');
    const fly=p.locator('[data-pc-ui=flyout]');
    const dialog=p.locator('[data-pc-ui=library] dialog');
    const selection=p.locator('[data-pc-ui=library-selection]');
    const btn=(name,area=panel)=>area.getByRole('button',{name,exact:true});
    const menu=async(el,name)=>{
      await el.locator('[data-pc-ui=card] button').click();
      await btn(name,fly).click();
      await dialog.waitFor();
    };
    const storage=()=>p.evaluate(()=>chrome.storage.local.get(null));
    const submit=async value=>{
      await dialog.locator('input,textarea').fill(value);
      await btn('Сохранить',dialog).click();
      await dialog.waitFor({state:'hidden'});
    };
    const note=first.locator('[data-pc-ui=note]');
    await first.waitFor();
    await menu(first,'Заметка об авторе');
    await dialog.locator('textarea').fill('д'.repeat(250));
    assert.equal((await dialog.locator('textarea').inputValue()).length,240);
    await submit('Пишет про природу');
    await note.locator('button').waitFor();
    assert.equal(await note.locator('button').innerText(),'Пишет про природу');
    assert.equal(await first.evaluate(el=>el.textContent.includes('Пишет про природу')),false);
    assert.equal((await storage()).authorNotes[0].id,'4000');
    await note.locator('button').click();
    await submit('Север');
    await btn('Отменить',fly).click();
    assert.equal((await storage()).authorNotes[0].note,'Пишет про природу');
    await note.locator('button').click();await p.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await first.evaluate(el=>{
      el.dataset.authorId='4080';el.querySelector('.story__user-link').dataset.id='4080';
    });
    await note.waitFor({state:'detached'});
    await first.evaluate(el=>{
      el.dataset.authorId='4000';el.querySelector('.story__user-link').dataset.id='4000';
      el.querySelector('.story__title-link').href='/story/post_1000?ref=tracker#comments';
    });
    await note.waitFor();
    console.log('PASS private notes, editing, Escape, undo and different numeric account at the same path');
    await menu(first,'Читать позже');
    await submit('Россия');
    await menu(second,'Читать позже');
    await submit('Техника');
    const saved=(await storage()).readLater;
    assert.equal(saved.length,2);
    assert.equal(saved[1].path,'/story/post_1000');
    assert.equal(saved[1].folder,'Россия');
    assert.equal(saved[0].id,'1003');
    await btn('Все настройки').click();
    const area=panel.locator('details').filter({has:p.locator('summary',{hasText:'Читать позже и заметки'})});
    await area.locator('summary').click();
    const backup=panel.locator('details').filter({hasText:'Резервная копия'});
    await backup.locator('summary').click();
    const [download]=await Promise.all([p.waitForEvent('download'),btn('Скачать JSON',backup).click()]);
    const prefs=JSON.parse(await fs.readFile(await download.path(),'utf8'));
    assert.ok(!('readLater' in prefs.settings)&&!('authorNotes' in prefs.settings));
    prefs.settings.blockedTags=['Тестовые новости'];
    await backup.locator('input[type=file]').setInputFiles({
      name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(prefs))
    });
    await backup.locator('select').selectOption('replace');
    await btn('Применить',backup).click();
    const after=await storage();
    assert.equal(after.authorNotes[0].note,'Пишет про природу');
    assert.equal(after.readLater.length,2);
    await btn('Отменить',fly).click();
    assert.deepEqual((await storage()).readLater,saved);
    await backup.locator('summary').click();
    console.log('PASS private library excluded from JSON and preserved across replacement and undo');
    const folder=area.locator('select'),search=area.locator('input[type=search]');
    const links=area.locator('a');
    assert.equal(await links.count(),2);
    await folder.selectOption({label:'Россия'});
    assert.equal(await links.count(),1);
    assert.equal(await links.getAttribute('href'),'https://pikabu.ru/story/post_1000');
    await folder.selectOption({label:'Все папки'});
    await search.fill('МАСТЕРСКАЯ');
    assert.equal(await links.count(),1);
    await area.locator('li button').click();
    await dialog.locator('select').selectOption({label:'Россия'});
    await btn('Сохранить',dialog).click();
    assert.equal((await storage()).readLater[0].folder,'Россия');
    await area.locator('li button').click();
    await btn('Удалить',dialog).click();
    assert.equal((await storage()).readLater.length,1);
    await area.getByRole('button',{name:/Заметки · 1/}).click();
    const show=area.locator('[data-key=showAuthorNotes]');
    await show.click();await note.waitFor({state:'detached'});
    assert.equal((await storage()).authorNotes.length,1);
    await show.click();await note.waitFor();
    await search.fill('природу');
    await area.locator('li button').click();
    await btn('Удалить',dialog).click();
    await note.waitFor({state:'detached'});
    assert.equal((await storage()).authorNotes.length,0);
    const filtered=await p.evaluate(()=>PC.libraryValidators.readLater([
      {id:'9',path:'https://outside.invalid/story/post_9'},
      {id:'9',path:'/story/%2Foutside_9'},{id:'9',path:'/story/a_8'},
      {id:'9',path:'/story/abc_9?x=3'},{id:'9',path:'javascript:alert(1)'},
      {id:'9',path:'/story/abc_9'}
    ]));
    assert.deepEqual(filtered.map(v=>v.path),['/story/abc_9']);
    console.log('PASS bookmark folders, local path validation, searching by author, moving and deleting records');
    await btn('Назад').click();
    const select=async(el,word)=>{
      await el.scrollIntoViewIfNeeded();
      const bounds=await el.evaluate((el,word)=>{
        const node=el.firstChild,range=document.createRange(),i=node.data.indexOf(word);
        range.setStart(node,i);range.setEnd(node,i+word.length);
        const {x,y,width,height}=range.getBoundingClientRect();
        return [x+1,x+width-1,y+height/2];
      },word);
      await p.mouse.move(bounds[0],bounds[2]);await p.mouse.down();
      await p.mouse.move(bounds[1],bounds[2],{steps:6});await p.mouse.up();
    };
    const paragraph=first.locator('.story__content-inner p');
    await select(paragraph,'Териберки');
    await selection.waitFor();
    assert.deepEqual((await storage()).fragments||[],[]);
    await btn('В фильтры',selection).click();
    await first.waitFor({state:'hidden'});
    assert.deepEqual((await storage()).fragments,['Териберки']);
    await btn('Отменить',fly).click();
    await first.waitFor();
    assert.deepEqual((await storage()).fragments,[]);
    await paragraph.evaluate(el=>el.setAttribute('contenteditable','true'));
    await select(paragraph,'Териберки');
    assert.equal(await selection.count(),0);
    await paragraph.evaluate(el=>el.removeAttribute('contenteditable'));
    await btn('Все настройки').click();
    await area.locator('[data-key=selectionFilter]').click();
    await btn('Назад').click();
    await select(paragraph,'Териберки');
    assert.equal(await selection.count(),0);
    console.log('PASS real selection, explicit phrase action and undo, editor exclusion and switch');
    await first.evaluate(el=>{
      const wrapper=document.createElement('div');
      wrapper.className='page-story';
      wrapper.innerHTML='<div class="page-story__story"></div>';
      wrapper.firstElementChild.append(el);
      document.querySelector('.main__inner').prepend(wrapper);
    });
    await btn('Все настройки').click();
    await btn('Заметка об авторе',area).click();
    await submit('Прямой пост');
    await note.waitFor();
    await area.getByRole('button',{name:/Закладки · 1/}).click();
    await btn('Изменить закладку',area).click();
    await submit('На потом');
    assert.equal((await storage()).readLater[0].folder,'На потом');
    console.log('PASS direct post editor and moving an existing bookmark');
    await patch({autoHover:false,authorNotes:[{id:'4000',path:'/@sample4000',name:'Автор',note:'Не отдавать сайту'}]});
    await p.goto(fixtureURL);
    await note.waitFor();
    assert.equal(await first.evaluate(el=>el.textContent.includes('Не отдавать сайту')),false);
    await p.reload();await note.waitFor();
    await patch({enabled:false});
    await note.waitFor({state:'detached'});
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
    console.log('PASS MV3 closed root, local profile persisted, cleanup on disable, no third-party requests');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
