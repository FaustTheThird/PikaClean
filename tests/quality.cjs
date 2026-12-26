// Separate illustrative examples for the content rules, never used for training.
// Evaluate only the AI category, excluding other personal preferences.
require('../extension/rules.js');
const {compile,settings,attribution}=PC;
const filter=compile(settings({doubleQuestions:false,endings:[],plus:false}));
const positives=[
  ...['рассказ','картинка','мем','звук','видео'].map(body=>({tags:['Контент нейросетей'],body})),
  {caption:'Рисунок создан с помощью нейросети.'},
  {body:'Обложку сделал в Midjourney.'},
  {body:'Для обложки я попросил нейронку нарисовать дом.'},
  {body:'Я проверил новый маршрут.',tags:['При участии ИИ']},
  {body:'Вечереет над заливом.'} // unmarked generated text, by construction
];
const negatives=[
  {body:'Я разбираюсь в принципах генеративных нейросетей.',tags:['Разработка','ИИ']},
  {body:'Редакция обсуждает новый тег «Контент нейросетей».'},
  {body:'Ни один рисунок не создан с помощью нейросети.'},
  {body:'Интересно, можно ли обучить нейросеть на таких снимках?'},
  {body:'Цитата из правил «Сгенерировано в Midjourney».'},
  {caption:'Моя акварель, февраль.'},
  {body:'«При участии ИИ» теперь выделяют отдельно.'},
  {body:'Разбираем термин «нейросетевой контент».',tags:['Нейросети']},
  {body:'Статья о том, как люди читают книги.'},
  {body:'Так выглядит моя картина после реставрации.'}
];
function hidden(ex) {
  const post={title:'',body:'',tags:[],...ex,disclosure:attribution(ex.body)||attribution(ex.caption)};
  return filter.evaluate(post,null).reasons.length>0;
}
console.log({wantedHidden:positives.length,missed:positives.filter(x=>!hidden(x)).length,
  wantedShown:negatives.length,wronglyHidden:negatives.filter(hidden).length});
