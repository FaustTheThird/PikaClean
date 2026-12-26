const test=require('node:test');
const assert=require('node:assert/strict');
for(const part of ['rules','reactions','criteria','smart','reputation','filters','design','groups','audit'])require('../extension/'+part+'.js');

const post=(id,keys=[],over={})=>({post:true,storyId:String(id),keys,hidden:!!keys.length,author:'PrivateUser',title:'PrivateStory',...over});
const run=(rows,o={},paused)=>PC.auditRules(new Map(rows.map(e=>[{},e])),PC.settings(o),paused);
test('Доли, перекрытия и строгая граница 80%, независимость от пометок и повторов',()=>{
  const keys=['ai','fragments:PrivatePhrase','fragments:AnotherPhrase','plus'];
  const list=Array.from({length:10},(_,i)=>post(i+1,i<3?keys:i<8?['ai']:[]));
  list.push(post(1,keys),post(99,['ai'],{post:false}));
  let report=run(list,{ruleActions:{plus:'mark'}});
  assert.deepEqual(Object.keys(report),['total','hidden','counts','notes']);
  assert.deepEqual([report.total,report.hidden],[10,8]);
  assert.deepEqual(report.counts,[['Контент нейросетей',8],['Фразы',3]]);
  assert.doesNotMatch(report.notes.join(' '),/80%/);
  assert.match(report.notes.join(' '),/только вместе.*Фразы/);
  assert.doesNotMatch(JSON.stringify(report),/Private|Another/);
  list[8]=post(9,['ai'],{hidden:false,mode:'collapse'});
  list[9]=post(10,['ai'],{hidden:false,revealed:true});
  report=run(list);
  assert.equal(report.hidden,9);
  assert.match(report.notes.join(' '),/80%.*9 из 10/);
});
test('Конфликты настроек, выключенный сбор оценок, пустая лента и пауза',()=>{
  const conflict={blockedAuthors:[{id:'4',name:'PrivateUser'}],allowedAuthors:[{id:'4',name:'PrivateUser'}],
    combos:[{all:[{kind:'scoreBelow',value:1}],except:{kind:'scoreBelow',value:4}}],
    reputation:true,dynamicScore:true,scoreHour:100,scoreDay:20,authorRange:true,authorMin:30,authorMax:1,
    weightedReactions:true,weightPerTen:true,weightLimit:40,debateScore:5};
  const notes=run([],conflict).notes.join(' ');
  for(const term of [/загрузки/,/дубли/,/само себя/,/без сбора/,/суточного/,/нижняя/,/недостижим/,/оба порога/])assert.match(notes,term);
  assert.doesNotMatch(notes,/Private/);
  assert.match(run([post(1)],{ai:true}).notes.join(' '),/Пока нет совпадений.*Контент нейросетей/);
  assert.doesNotMatch(run([post(1)],{ai:true},new Set(['ai'])).notes.join(' '),/Контент нейросетей/);
});
test('Первые наблюдения по вкладке, 30 дней, две вкладки, защита данных, отказ от сбора',async()=>{
  const key='pc-audit-history',storage={auditHistory:true},sent=[],calls=[];
  const now=new Date(),date=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000;
  storage[key]={[date-30]:{ai:[4100,0]},[date-29]:{ai:[4,0]}};
  const handlers={};
  global.window={addEventListener:(k,fn)=>handlers[k]=fn};
  global.document={addEventListener(){}};
  const sender={id:'self',url:'https://pikabu.ru/',frameId:0,tab:{incognito:false}};
  const listeners=[];
  let onMessage,writes=0;
  global.chrome={
    runtime:{id:'self',onMessage:{addListener:fn=>onMessage=fn},onStartup:{addListener(){}},
      sendMessage(msg){
        sent.push(msg);
        const promise=new Promise(resolve=>onMessage(msg,sender,resolve));
        calls.push(promise);return promise;
      }},
    storage:{onChanged:{addListener:fn=>listeners.push(fn)},local:{
      get:async()=>structuredClone(storage),
      set:async v=>{Object.assign(storage,v);writes++;for(const fn of listeners)fn({[key]:{newValue:v[key]}},'local')},
      remove:async k=>{delete storage[k]}
    }}
  };
  require('../extension/audit-worker.js');
  const first=PC.auditTracker(storage),second=PC.auditTracker(storage);
  first.sync(PC.settings({}));
  first.record(post(100,['fragments:Private']));
  handlers.pagehide();
  assert.equal(sent.length,0);
  const fields={auditHistory:true,fragments:['Private']};
  const s=PC.settings(fields);
  first.sync(s);second.sync(s);
  for(let i=100;i<140;i++){
    const e=post(i,['ai','fragments:Private']);
    for(let n=0;n<10;n++)first.record(e);
    second.record(post(i,['fragments:Private']));
  }
  first.sync(s);second.sync(s);
  await Promise.all(calls);
  assert.equal(writes,2);
  assert.deepEqual(storage[key][date].ai,[80,0]);
  assert.deepEqual(storage[key][date].fragments,[80,40]);
  assert.ok(storage[key][date-29]&&!storage[key][date-30]);
  assert.doesNotMatch(JSON.stringify(sent),/Private|storyId|Another|title|author"/);
  assert.match(run([post(1)],fields).notes.join(' '),/30 дней.*Контент нейросетей.*84/);
  first.record(post(100,['ai']));first.sync(s);
  assert.equal(sent.length,2);
  const bad={type:'pc-audit-counts',counts:[['PrivateUser',99,99],['ai',2,3],['__proto__',1,1]]};
  await chrome.runtime.sendMessage(bad);
  assert.equal(writes,2);
  assert.equal(onMessage(bad,{...sender,tab:{incognito:true}},()=>{}),undefined);
  assert.equal(onMessage(bad,{...sender,url:'https://example.org/'},()=>{}),undefined);
  storage.auditHistory=false;
  for(const fn of listeners)fn({auditHistory:{newValue:false}},'local');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(storage[key],undefined);
});
