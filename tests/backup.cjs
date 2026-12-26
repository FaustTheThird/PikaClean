// File demo with the real controls and a seeded local storage facade.
const {launch,demo,pathToFileURL}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');

(async()=>{
  const {ctx,page:p,errors,unexpected}=await launch();
  try {
    await p.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
      const chrome=window.chrome??={};
      let area;
      Object.defineProperty(chrome,'storage',{configurable:true,get(){return area},set(value){
        area=value;
        value.local.set({
          autoHover:false,blockedTags:['Первый'],reactionLimits:{tree:1},readUntil:{12345:Date.now()+3600000},
          blockedAuthors:[{id:'78',name:'Кто-то',path:'/@someone'}],
          profiles:{new:{postRange:true,postMin:15,fragments:['АБВ']}}
        });
      }});
    });
    await p.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const panel=p.locator('[data-pc-ui=panel]');
    const section=panel.locator('details').filter({hasText:'Резервная копия'});
    const click=name=>section.getByRole('button',{name,exact:true}).click();
    const settings=()=>p.evaluate(()=>chrome.storage.local.get(null));
    await panel.getByRole('button',{name:'Все настройки'}).click();
    await section.locator('summary').click();
    const download=async()=>{
      const [file]=await Promise.all([p.waitForEvent('download'),click('Скачать JSON')]);
      assert.equal(file.suggestedFilename(),'PikaClean.json');
      return JSON.parse(await fs.readFile(await file.path(),'utf8'));
    };
    const file=await download();
    const before=await settings();
    assert.ok(before.readUntil[12345]>Date.now());
    assert.equal(file.app,'PikaClean');
    assert.equal(file.version,1);
    assert.ok(!('readUntil' in file.settings));
    assert.equal(file.settings.autoHover,false);
    assert.equal(file.settings.profiles.new.postMin,15);
    assert.deepEqual(file.settings.blockedTags,['Первый']);
    assert.equal(JSON.stringify(file).includes('12345'),false);
    console.log('PASS JSON download includes lists and profiles, excludes reading history');
    const changed=await p.evaluate(raw=>{
      const out=PC.settings({...raw.settings,postRange:true,postMin:5,blockedTags:['Второй'],
        allowedAuthors:[{id:'78',name:'Кто-то'}],blockedAuthors:[],reactionLimits:{tree:12,skull:2},
        elementRules:['feed:class:winter-promo'],profiles:{
          new:{postMin:45,postRange:true,fragments:['АБВ','ГДЕ']},best:{shortVideo:true}},
        snoozed:[{type:'tag',id:'topic',name:'Тема',until:Date.now()+3600000}]});
      for(const k of ['readUntil','readLater','authorNotes','trials']){
        assertAbsent(raw.settings,k);
        delete out[k];
      }
      function assertAbsent(obj,key){if(key in obj)throw Error('Exported private data: '+key)}
      return {...raw,settings:out};
    },file);
    const load=data=>section.locator('input[type=file]').setInputFiles({
      name:'test.json',mimeType:'application/json',buffer:Buffer.from(typeof data==='string'?data:JSON.stringify(data))
    });
    const undo=()=>p.locator('[data-pc-ui=flyout]').getByRole('button',{name:'Отменить'}).click();
    // A real 3.x file has no 4.x fields in the global or per-feed objects.
    const legacy=await p.evaluate(raw=>{
      const added=Object.keys({...PC.v4Defaults,...PC.reputationDefaults,...PC.smartDefaults});
      for(const row of [raw.settings,...Object.values(raw.settings.profiles)])
        for(const key of added)delete row[key];
      return raw;
    },changed);
    await load(legacy);
    await section.getByText('Теги · +1',{exact:true}).waitFor();
    assert.deepEqual(await settings(),before);
    console.log('PASS 3.x schema accepted without modifying current settings');
    await load(changed);
    await section.getByText('Теги · +1',{exact:true}).waitFor();
    assert.deepEqual(await settings(),before);
    await click('Применить');
    const merged=await settings();
    assert.deepEqual(merged.blockedTags,['Первый','Второй']);
    assert.deepEqual(merged.reactionLimits,{tree:1,skull:2});
    assert.equal(merged.postMin,null);
    assert.equal(merged.profiles.new.postMin,15);
    assert.deepEqual(merged.profiles.new.fragments,['АБВ','ГДЕ']);
    assert.equal(merged.profiles.best.shortVideo,true);
    assert.deepEqual(merged.allowedAuthors,[]);
    assert.deepEqual(merged.readUntil,before.readUntil);
    await undo();
    assert.deepEqual(await download(),file);
    await load(changed);
    await section.locator('select').selectOption('replace');
    await section.getByText('Теги · +1, −1',{exact:true}).waitFor();
    await click('Применить');
    assert.deepEqual(await download(),changed);
    assert.deepEqual((await settings()).readUntil,before.readUntil);
    await undo();
    assert.deepEqual(await download(),file);
    console.log('PASS merge conflict handling, replace, preview, undo, preserving local history');
    for(const bad of [
      '{',{}, {...file,version:2},
      {...file,settings:{...file.settings,readUntil:{99:123}}},
      {...file,settings:{...file.settings,elementRules:['feed:class:promo,body']}},
      {...file,settings:{...file.settings,enabled:'yes'}},
      {...file,settings:{...file.settings,profiles:{hot:{profiles:{}}}}},
      {...file,settings:{...file.settings,blockedTags:[42]}}
    ]) {
      await load(bad);
      await section.locator('[role=alert]').waitFor();
      assert.equal(await section.getByRole('button',{name:'Применить'}).count(),0);
    }
    await load(changed);await click('Отмена');
    assert.deepEqual(await download(),file);
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
    console.log('PASS bad JSON, schema, version, history, CSS, nested profile and type rejection, cancel');
  } finally {await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
