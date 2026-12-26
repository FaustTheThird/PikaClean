const test=require('node:test');
const assert=require('node:assert/strict');
require('../extension/rules.js');
const {settings,compile,attribution,questionEnding,num}=globalThis.PC;
const evalPost=(props,options={},rating)=>compile(settings(options)).evaluate(
  {title:'Размышления',body:'',tags:[],author:{id:'17'},...props},rating);
const filtered=(...args)=>!!evalPost(...args).reasons.length;
test('Отрицание в другой фразе не отменяет подпись, чужой ID не совпадает',()=>{
  assert.ok(attribution('Обложку нарисовал ChatGPT. Нет времени на редактуру.'));
  assert.ok(!attribution('Обложку не рисовал ChatGPT. Это моя работа.'));
  const author={id:'25',name:'Ира',path:'/@ira'};
  assert.ok(filtered({author:{id:'/@ira'}},{blockedAuthors:[author]}));
  assert.ok(!filtered({author:{id:'26',path:'/@ira'}},{blockedAuthors:[author]}));
  assert.ok(filtered({author},{blockedAuthors:[{id:'/@ira'}]}));
});

test('Два вопроса или двойной знак, включая пробелы, переносы, эмодзи и «?!»',()=>{
  for(const s of ['А у вас? Вы согласны?', 'Правда??', 'Что случилось???', 'Кто там?! И зачем?!',
    'Вы бы смогли?\nА что в итоге? 🙂','Когда？ Зачем？','У вас? А у нас?!!'])
    assert.equal(questionEnding(s),true,s);
});
test('Один вопрос, кавычки и URL не считаются двумя',()=>{
  for(const s of ['Два? Нет. Зачем?', 'Да?!', 'Ну и как?', 'Что? Было хорошо! Точно?',
    'Он спросил «Почему? А зачем?»', 'https://test.invalid/?q=test?a?', '?? Текст после', 'Что? Кто? Завтра расскажу.'])
    assert.equal(questionEnding(s),false,s);
});
test('Шаблоны отдельно от вопросительного правила, в том числе одиночные приглашения',()=>{
  assert.equal(filtered({body:'Есть ли жизнь? У меня получилось. А у вас?'}),true);
  assert.equal(filtered({body:'Есть ли жизнь? У меня получилось. А у вас?'},{endings:[]}),false);
  assert.equal(filtered({body:'Сколько молока у вас?'}),false);
  assert.equal(filtered({body:'Давайте обсудим!'},{endings:['ДАВАЙТЕ обсудим!']}),true);
  assert.equal(filtered({body:'Для примера. Пример дальше'},{endings:['Для примера.']}),false);
  assert.equal(filtered({title:'Слёзы радости'},{fragments:['слезы']}),true);
  assert.equal(filtered({body:'Звезда'},{fragments:['.*']}),false);
  assert.equal(filtered({body:'Зачем? Когда?',truncated:true}),false);
  assert.equal(filtered({body:'Финал??'},{doubleQuestions:false}),false);
});
test('Упоминание технологии, отрицание и цитата не равны генерации',()=>{
  for(const s of ['Обсуждаем нейросети','Использовал ли автор ИИ?','Пост не создан нейросетью.',
    '«Изображение сгенерировано нейросетью»','Что, если картинку создал ИИ?', 'Пост о нейросети'])
    assert.equal(attribution(s),false,s);
});
test('Однозначные авторские указания даже только у картинки',()=>{
  for(const s of ['Картинка сгенерирована ИИ','Изображение сгенерировано нейросетью ideogram',
    'ИИ использовал только для иллюстрации','Я использовал ИИ только для иллюстраций.',
    'Текст написан ChatGPT','Музыка создана в Suno','Видео сгенерировано нейросетью','Иллюстрация — Midjourney'])
    assert.equal(attribution(s),true,s);
});
test('Метки, подписка, рекламодатель и свои теги не зависят друг от друга',()=>{
  assert.equal(filtered({tags:['Контент нейросетей']}),true);
  assert.equal(filtered({tags:['Нейросети','Искусственный интеллект']}),false);
  assert.equal(filtered({tags:['При участии ИИ']},{assist:false}),false);
  assert.equal(filtered({tags:['Дача']},{blockedTags:['дача']}),true);
  assert.equal(filtered({plus:true}),true);
  assert.equal(filtered({partner:true},{partners:false}),false);
  assert.equal(filtered({partner:true},{ads:false}),true);
  assert.equal(filtered({ad:true},{partners:false}),true);
  assert.equal(filtered({neuro:true},{partners:false}),true);
  assert.equal(evalPost({plus:true,partner:true, tags:['Контент нейросетей']}).reasons.length,3);
  assert.equal(filtered({plus:true,partner:true},{enabled:false}),false);
});
test('Блоги компаний, реклама и подписка управляются независимо',()=>{
  assert.deepEqual(evalPost({blog:true},{partners:false,ads:false,plus:false}).reasons,['Блог компании']);
  assert.equal(filtered({blog:true},{blogs:false}),false);
  assert.equal(filtered({blog:true},{allowedAuthors:[{id:'17',name:'А'}]}),false);
  assert.equal(filtered({blog:true,partner:true},{blogs:false}),true);
  assert.equal(filtered({blog:true,plus:true},{blogs:false}),true);
  assert.equal(filtered({title:'Блог компании',body:'Блог компании',tags:['Блог компании']}),false);
});
test('Ноль, типографский минус, пробелы и неизвестные значения',()=>{
  for(const [x,n] of [['−5',-5],['0',0],['+400',400],['1\u2005000',1000],['123 400',123400],
    ['',null],['1.2K',null],['-',null],[null,null],['3 5',null],[0,0]])assert.equal(num(x),n);
});
test('Включительные диапазоны, отключение, пустые поля, прочерк и отсутствие',()=>{
  const opts={authorRange:true,authorMin:1,authorMax:1000,postRange:true,postMin:-2,postMax:20};
  assert.equal(filtered({score:-2},opts,{value:1000}),false);
  assert.equal(filtered({score:20},opts,{value:1}),false);
  assert.equal(filtered({score:21},opts,{value:1}),true);
  assert.equal(filtered({score:-3},opts),true);
  assert.equal(filtered({score:12},opts,{value:0}),true);
  assert.equal(filtered({score:null},opts),false);
  assert.equal(filtered({score:12},{...opts,hideNoAuthor:true}),false);
  assert.equal(filtered({score:12},{...opts,hideNoAuthor:true},{hidden:true}),true);
  assert.equal(filtered({score:21},{...opts,postRange:false}),false);
  assert.equal(filtered({score:9000},{...opts,postMax:null}),false);
  assert.equal(filtered({score:22},{...opts,postMin:25}),false);
  assert.equal(filtered({plus:true},opts),true);
  assert.equal(filtered({score:11},opts),false);
});
test('Плашка Пикабу независима от чисел и загрузки рейтинга автора',()=>{
  assert.equal(settings({}).autoHover,true);
  assert.equal(filtered({score:null,lowRating:true}),true);
  assert.equal(filtered({score:50,lowRating:true},{hideLowRating:false}),false);
  assert.equal(filtered({score:-7,body:'Низкий рейтинг'},{},{value:0}),false);
  assert.equal(filtered({score:-7},{postRange:true,postMin:0,hideLowRating:false}),true);
  assert.equal(filtered({lowRating:true},{allowedAuthors:[{id:'17',name:'A'}]}),false);
});
test('Разрешение автора сохраняет явные запреты по содержимому',()=>{
  const allow={allowedAuthors:[{id:'17',name:'A'}]};
  assert.equal(filtered({plus:true,body:'Когда? Где?'},allow),false);
  assert.equal(filtered({partner:true},allow),true);
  assert.equal(filtered({tags:['Контент нейросетей']},allow),true);
  assert.equal(filtered({},{blockedAuthors:[{id:'17',name:'A'}]}),true);
});
test('Локальные списки нечувствительны к регистру и не допускают повторов',()=>{
  assert.deepEqual(settings({blockedTags:[' ДОМ ','дом',3,'']}).blockedTags,['ДОМ']);
  assert.deepEqual(settings({endings:[]}).endings,[]);
  assert.equal(settings({theme:'invalid'}).theme,'clean');
});
