// Hand-written, entirely fictional offline fixtures. No live site resources.
(() => {
  const local=location.protocol==='file:';
  const base=document.querySelector('.stories-feed__container');
  const data=[
    ['Северный лис','Ночь на берегу Баренцева моря','Выехали из Териберки за полночь. Через десять минут небо стало зелёным.',482,'Фотография|Северное сияние|Териберка',12640],
    ['Студия','Спецпроект','Партнёрская запись.',24,'Новинки',10000,'partner'],
    ['Беседа','Финал с вопросами','Уже выбрали маршрут? А вы любите путешествовать?',140,'Маршруты',222],
    ['Мастерская','Как я вернул к жизни старый радиоприёмник','Нашёл на чердаке дедовский приёмник. После замены проводов он снова ловит местную станцию.',127,'Ремонт|Радио',8230],
    ['Генератор','Фотография из будущего','Здесь могло быть видео или аудио.',140,'Контент нейросетей|Видео',723],
    ['Партнёр','Публикация с подпиской','Служебное объявление.',0,'Новости',null,'plus'],
    ['Ботаник','Весна на подоконнике','Вырастил лимон из косточки.',95,'При участии ИИ',11780],
    ['Редактор','Как отличить рекламу от заметки','Метка «Материал партнёров» подсказывает, что перед нами реклама. А слово «нейросеть» часто встречается в дискуссиях.',65,'Обсуждения',18500],
    ['Наблюдатель','Новости науки','Иллюстрация сгенерирована нейросетью.',26,'Наука',6500],
    ['Собеседник','Спорный вопрос','Думаете, пора??',101,'Опрос',30],
    ['Садовод','Лето в саду','Оставил старую яблоню. А у вас?',25,'Дача',300]
  ];
  const people=new Map();
  function insert(item,index) {
    const [name,title,copy,points,tags,authorScore,kind]=item;
    const id=String(4000+index);
    const card=document.createElement('article');
    card.className='story'; card.dataset.storyId=String(1000+index);
    card.dataset.authorId=id;card.dataset.rating=points;
    card.innerHTML=`<div class="story__left"><div class="story__scroll"><div class="story__rating-block">
      <button class="story__rating-up" aria-label="Плюс" aria-pressed="false"></button><div class="story__rating-count hint"></div>
      <button class="story__rating-down" aria-label="Минус" aria-pressed="false"></button>
    </div></div></div><div class="story__main"><header class="story__header">
      <div class="story__user user"><span class="avatar"></span>
        <div class="story__user-info-group"><a class="story__user-link user__nick"></a><span class="story__user-labels"></span>
        <time></time></div></div>
      <h2 class="story__title"><a class="story__title-link" href="#story"></a></h2>
      <button class="story__dots" aria-label="Ещё">•••</button></header>
      <div class="story__content-wrapper"><div class="story__content"><div class="story__content-inner"><p></p></div></div>
        <div class="story__tags tags"><div class="story__collapsed-tags-container"></div></div>
        <footer class="story__footer">
          <a href="#comments"><svg><use href="#comment"/></svg>36 комментариев</a>
          <a href="#share"><svg><use href="#share"/></svg>Поделиться</a>
          <button class="save" aria-label="Сохранить" aria-pressed="false"><svg><use href="#save"/></svg></button>
        </footer></div></div>`;
    const find=q=>card.querySelector(q);
    find('time').textContent='·  '+(index===0?'2 часа':'4 часа')+' назад';
    find('.story__title-link').textContent=title;
    find('p').textContent=copy;
    find('.story__rating-count').textContent=points;
    const link=find('.story__user-link');
    link.dataset.id=id;link.href='/@sample'+id;link.textContent=name;
    people.set(link.pathname,{name,authorScore});
    if (kind==='partner') {
      const label=document.createElement('div');label.className='story__labels';
      label.innerHTML='<a href="#partner" class="story__sponsor">Партнёрский материал</a>';
      find('header').prepend(label);
    }
    if(kind==='plus') find('.story__user-labels').innerHTML='<span class="user__label" data-type="pikabu-plus">+</span>';
    for(const text of tags.split('|')) {
      const tag=document.createElement('a');tag.href='#tag';tag.textContent=text;
      tag.className='tags__tag'+(text==='Контент нейросетей'?' tags__tag_ai':'');
      find('.story__collapsed-tags-container').append(tag);
    }
    find('.avatar').textContent=name.split(' ').map(word=>word[0]).join('').slice(0,2).toUpperCase();
    if(index===0) {
      const photo=document.createElement('div');
      photo.className='story-block story-block_type_image';
      photo.setAttribute('role','img');photo.setAttribute('aria-label','Северное сияние над зимней бухтой');
      find('p').after(photo); find('.avatar').classList.add('fox');
    } else if(index===3) find('.avatar').classList.add('radio');
    base.append(card);
  }
  data.forEach(insert);
  document.addEventListener('click',e=>{
    if(e.target.closest('a')) e.preventDefault();
    const vote=e.target.closest('.story__rating-up,.story__rating-down');
    if(vote) {
      // Local demo only. Chrome leaves both the vote and its state to Pikabu.
      const current=vote.parentElement.querySelector('button[aria-pressed="true"]');
      const next=current===vote?null:vote;
      const value=b=>b?(b.matches('.story__rating-up')?1:-1):0;
      current?.setAttribute('aria-pressed','false');
      next?.setAttribute('aria-pressed','true');
      const count=vote.parentElement.querySelector('.story__rating-count');
      count.textContent=Number(count.textContent)+value(next)-value(current);
    }
    const save=e.target.closest('.save');
    if(save) save.setAttribute('aria-pressed',String(save.getAttribute('aria-pressed')!=='true'));
  });
  document.addEventListener('mouseover',e=>{
    const a=e.target.closest?.('a.story__user-link');
    if(!a || !people.has(a.pathname)) return;
    if(!e.isTrusted) document.body.dataset.probes=String(1+Number(document.body.dataset.probes||0));
    const {name,authorScore}=people.get(a.pathname);
    const box=document.createElement('div');
    box.className='popup popup_show';
    box.innerHTML='<div class="popup__content"><div class="mini-profile"><div class="mini-profile__username"><a></a></div><span class="pkb-profile-rating-counter"></span></div></div>';
    box.querySelector('a').textContent=name;
    box.querySelector('a').href=a.href;
    const count=box.querySelector('span');
    count.textContent=authorScore==null?'-':(authorScore/1000).toFixed(1)+'K';
    if(authorScore!=null) count.setAttribute('aria-label',authorScore.toLocaleString('ru-RU'));
    const timer=setTimeout(()=>document.body.append(box),90);
    a.addEventListener('mouseout',()=>{clearTimeout(timer);box.remove()},{once:true});
  });
  if(!local) return;
  // Demo-only Chrome facade. Changes live until the demo is reloaded.
  const saved={};
  const noop=()=>{};
  const chrome=window.chrome ??= {};
  chrome.storage={local:{get:async()=>saved,set:async patch=>Object.assign(saved,patch)},onChanged:{addListener:noop}};
  chrome.runtime={onMessage:{addListener:noop}};
  for(const file of ['site','reading','reactions','tools','library','reader','discussion','flow','look']){
    const css=document.createElement('link');
    css.rel='stylesheet';css.href='../extension/'+file+'.css';document.head.append(css);
  }
  for(const name of ['rules','cards','neuro','ratings','tools','reactions','criteria','library','reader','discussion','smart','reputation','filters','design','audit','advanced','backup','features','health','groups','insights','reading','flow','media-inline','media-video','media-record','media-video-ui','media-segment-url','media-manifest','media-stream-ui','media-sources','media-marks','media-hover','media','panel','controls','feed','main']) {
    const script=document.createElement('script');script.async=false;
    if(name==='ratings') script.onload=()=>{
      PC.loadPublicRating=async author=>{
        const person=people.get(author.link.pathname);
        return person?{value:person.authorScore,hidden:person.authorScore===null}:null;
      };
    };
    script.src='../extension/'+name+'.js';document.head.append(script);
  }
})();
