const test=require('node:test');
const assert=require('node:assert/strict');
require('../extension/rules.js');
require('../extension/reactions.js');
require('../extension/criteria.js');
require('../extension/reader.js');
require('../extension/filters.js');
const {compile,settings,effective,localFilters,domain}=PC;
const post=(props,opts={},rating,paused)=>compile(settings(opts),paused).evaluate(
  {storyId:'901',title:'Жизнь',body:'',tags:[],author:{id:'17'},...props},rating);
test('Целое слово, область и старые фрагменты',()=>{
  const opt={fragments:['бот'],phraseOptions:{'fragments:бот':{whole:true,scope:'body'}}};
  assert.equal(post({title:'Бот',body:'Работа'},opt).action,'');
  assert.equal(post({body:'Работа'}, {fragments:['бот']}).action,'hide');
  assert.equal(post({body:'Но он же БОТ!'},opt).action,'hide');
  for(const body of ['боты','Бот1','2бот','бот_молчун','абот'])assert.equal(post({body},opt).action,'');
});
test('Концовка по выбору допускает эмодзи, смайл и повторы, исключает URL и цитаты',()=>{
  const opts={endings:['А у вас?'],doubleQuestions:false,phraseOptions:{'endings:а у вас?':{loose:true}}};
  for(const body of ['А у вас? 🙂','Как-то так. А у вас???','А у вас? :)','А у вас!!!'])assert.equal(post({body},opts).action,'hide',body);
  for(const body of ['«А у вас?»','А у вас? https://example.org','Я у вас? 🙂','“А у вас?” 🙂'])assert.equal(post({body},opts).action,'',body);
  assert.equal(post({body:'А у вас? 😄'},{endings:['А у вас?']}).action,'');
  assert.equal(post({body:'А у вас? 😄',truncated:true},opts).action,'');
});
test('Строгие пороги, приоритет действий, временная пауза одного правила',()=>{
  const c={reactions:{party:1,skull:4,robot:2,accordion:3}};
  const opts={reactionLimits:{'🎉':0,skull:3,robot:2,accordion:5},ruleActions:{reactionLimits:'mark','reactionLimits:skull':'collapse'}};
  assert.equal(post(c,opts).action,'collapse');
  assert.deepEqual(post(c,opts).keys,['reactionLimits:party','reactionLimits:skull']);
  assert.equal(post({...c,partner:true},opts).action,'hide');
  assert.equal(post(c,opts,null,new Set(['reactionLimits:skull'])).action,'mark');
  assert.equal(post({},opts).action,'');
  assert.equal(post(c,{...opts,enabled:false}).action,'');
});
test('Исключение в сочетании не отменяет независимую блокировку',()=>{
  const opts={doubleQuestions:false,endings:[],combos:[{all:[{kind:'questions'}],except:{kind:'tag',value:'Помощь'}}]};
  const c={body:'Что? Где?',tags:['помощь']};
  assert.equal(post(c,opts).action,'');
  assert.equal(post(c,{...opts,blockedAuthors:[{id:'17'}]}).action,'hide');
  assert.equal(post({...c,tags:[]},opts).action,'hide');
  const combine={...opts,plus:false,combos:[{all:[{kind:'plus'},{kind:'external'}]}]};
  assert.equal(post({plus:true},combine).action,'');
  assert.equal(post({plus:true,links:['https://example.org']},combine).action,'hide');
});
test('Границы доменов, настройки разделов и общие запреты',()=>{
  const opts={domains:[{host:'example.org',subs:true}]};
  assert.equal(post({hosts:['notexample.org','example.org.com']},opts).action,'');
  assert.equal(post({hosts:['one.example.org']},opts).action,'hide');
  assert.equal(domain('пример.рф'),'xn--e1afmkfd.xn--p1ai');
  assert.equal(domain('example.org@bad.com'),'');
  const base=settings({blockedTags:['Промо'],profiles:{new:{...localFilters(settings()),postMin:200,postRange:true,blockedTags:[]}}});
  assert.equal(effective(base,'new').postMin,200);assert.equal(effective(base,'best').postMin,null);
  assert.deepEqual(effective(base,'new').blockedTags,['Промо']);
  assert.deepEqual(settings(base),base);
});
