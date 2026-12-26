// All site-specific DOM reads. No HTML from the site is copied into the panel.
(() => {
  'use strict';
  const {clean,fold,num,attribution}=PC;
  const cardSelector='.stories-feed__container > article.story';
  const directSelector='.page-story__story > article.story';
  const gamesSelector='.stories-feed__container > .feed-games-carousel';
  const excluded='.page-story__story, .page-story__before-comments, article.story article.story, [contenteditable="true"], blockquote, .comment, .comments';
  const promoSelector='.sidebar-block__content_menu a.pkb-sidebar-item, .header-right-menu .promo-button__marked';
  const targets=cardSelector+', '+directSelector+', '+gamesSelector+', '+promoSelector+', .sidebar__inner .sidebar-block_placeholder';
  const urlOf=a=>{
    try {return new URL(a.getAttribute('href'),location.href)}
    catch {return null}
  };
  function localPath(a) {
    const url=a && urlOf(a);
    if (!url || url.origin!==new URL(location.href).origin || url.username || url.password) return '';
    // The local demonstration has a Windows drive prefix on file URLs.
    const path=url.protocol==='file:'?url.pathname.replace(/^\/[A-Za-z]:\//,'/'):url.pathname;
    try {return decodeURIComponent(path).toLowerCase().replace(/\/$/,'')} catch {return ''}
  }
  const neuroLink=a=>urlOf(a)?.hostname==='neuro.pikabu.ru';
  const isFeedPage=()=> !/^\/story(?:\/|$)/.test(location.pathname) && !document.querySelector('.page-story > .page-story__story');
  function validCard(el) {
    if (!el.matches(cardSelector) || el.closest(excluded) || el.parentElement.closest('article,header,aside,.story__content')) return false;
    if (el.querySelector('.stories-feed__container, :scope > article.story')) return false;
    const main=el.querySelector(':scope > .story__main');
    return !!main && (!!main.querySelector(':scope > header.story__header') || main.matches('.story__placeholder'));
  }
  function authorOf(card,head) {
    const cardId=card.getAttribute('data-author-id');
    const candidates=[...card.querySelectorAll('.story__header .story__user-link, .story__author-panel .story__user-link')].filter(a=>{
      if (a.closest('article')!==card || a.closest('.comment,blockquote,.story__content-inner')) return false;
      if (!head.contains(a) && !a.closest('.story__author-panel')) return false;
      if (cardId && a.getAttribute('data-id') && cardId!==a.getAttribute('data-id')) return false;
      return /^\/@[^/?#]{1,120}$/u.test(localPath(a));
    });
    const primary=candidates.find(a=>cardId && a.getAttribute('data-id')===cardId) || candidates[0];
    if (!primary || candidates.some(a=>localPath(a)!==localPath(primary))) return null;
    // Some layouts keep a second, hidden copy of the byline.
    const link=candidates.length>1 ? candidates.find(a=>a.getClientRects().length)||primary : primary;
    const path=localPath(link), raw=cardId||primary.getAttribute('data-id')||'';
    const id=/^[1-9]\d{0,19}$/.test(raw)?raw:path;
    const name=clean(link.textContent).slice(0,90)||path.slice(2);
    // Both bylines can be present at once. Only read badges belonging to this
    // author, even when the rating chip separates the badge from the link.
    const groups=candidates.map(a=>a.closest('.story__user-info-group, .story__author-panel-info')).filter(Boolean);
    const plus=groups.some(g=>g.querySelector('span.user__label[data-type="pikabu-plus"]'));
    const blog=groups.some(g=>g.querySelector(':scope > span[data-type="blogs"], :scope > .story__user-labels > span[data-type="blogs"]'));
    return {link,id,path,name,plus,blog};
  }

  // The widget has its own copy and controls. It must not trip text filters
  // or replace the author's final sentence, even when donations are visible.
  const fundraising='.story-block_type_fundraising,[data-role="fundraising-widget"]';
  const skipText=fundraising+',blockquote, q, code, pre, script, style, noscript, template, svg, audio, video, iframe, button, footer, aside, form, article, header, .story__tags, .story__user, .story__author-panel, .story-block_type_image, .story-block__title, figcaption, .comment, .comments, [hidden], [aria-hidden="true"], [data-pc-ui]';
  function postText(content) {
    if (!content) return '';
    const out=[];
    let remaining=120000;
    function walk(node) {
      if (remaining<=0) return;
      if (node.nodeType===3) {
        out.push(node.data.slice(0,remaining));
        remaining-=node.length;
      } else if (node.nodeType===1 && !node.matches(skipText)) {
        const block=/^(P|DIV|SECTION|BR|LI|H[1-6])$/.test(node.tagName);
        if (block) out.push('\n');
        for(const child of node.childNodes) walk(child);
        if (block) out.push('\n');
      }
    }
    walk(content);
    return out.join('').trim();
  }
  function ratingOf(el) {
    const node=el.querySelector(':scope > .story__left .story__rating-block .story__rating-count');
    if (!node || node.querySelector('svg,progress') || node.closest('[hidden],[aria-hidden="true"]')) return null;
    return num(node.textContent);
  }
  // A site warning is separate from the numeric score. Prune authored text,
  // titles, names, tags and embeds before looking at any label.
  const skipNotice=fundraising+',article,.story__title,.story__content-inner,.story-block,.story__user-link,.story__community-link,.story__topic,.story__tags,.tags__tag,.comment,.comments,blockquote,q,code,pre,script,style,template,iframe,[hidden],[aria-hidden="true"],[data-pc-ui]';
  const lowLabel=value=>value && value.length<96 &&
    /^(?:низкий рейтинг(?: поста)?|пост с низким рейтингом|у (?:этого )?поста низкий рейтинг)[.!]?$/iu.test(clean(value));
  function hasLowRatingNotice(el) {
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
      acceptNode:n=>n.nodeType===1 && n.matches(skipNotice) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    for(let n=walker.nextNode();n;n=walker.nextNode()) {
      if(n.nodeType===3) {
        if(lowLabel(n.data) && !n.parentElement.matches('.story__content,.story__content-wrapper') &&
          !n.parentElement.closest('.story__content p,.story__content-wrapper > p')) return true;
      } else if((n.matches('.story__rating-count,.story__labels,[role="alert"],[role="status"]')&&lowLabel(n.textContent))||
          lowLabel(n.getAttribute('aria-label'))||lowLabel(n.getAttribute('title'))||
          lowLabel(n.getAttribute('data-hint'))||lowLabel(n.getAttribute('data-title'))) return true;
    }
    return false;
  }
  function adSignal(el) {
    return !!el.querySelector('[class*="yandex_rtb_"]') ||
      /(?:^|[\s·])реклама(?:$|[\s.·])/iu.test(el.textContent.slice(0,3000));
  }
  function readCard(el) {
    const main=el.querySelector(':scope > .story__main');
    const header=main.querySelector(':scope > .story__header');
    const base={header,title:'',tags:[],body:'',score:null,author:null,community:null};
    if (!header) return {...base,ad:adSignal(main),title:'Рекламная вставка'};
    const author=authorOf(el,header);
    const titleEl=header.querySelector('.story__title-link, .story__title > a')||header.querySelector('.story__title');
    const title=clean(titleEl?.textContent).slice(0,500);
    const group=header.querySelector('a.story__community-link');
    const groupPath=localPath(group);
    const community=/^\/community\/[^/]+$/.test(groupPath)?{id:groupPath,name:clean(group.textContent).slice(0,100)||groupPath}:null;
    const labels=header.querySelector(':scope > .story__labels');
    const sponsor=labels?.querySelector('a.story__sponsor');
    const kind=fold(sponsor?.textContent||labels?.textContent);
    const neuro=!!sponsor && (neuroLink(sponsor)||kind==='пикабу нейро');
    const partner=!neuro && (Boolean(sponsor) || ['партнерский материал','материал партнеров'].includes(kind));
    const ad=kind==='реклама';
    const tags=[...new Set(Array.from(main.querySelectorAll('.story__tags a.tags__tag'))
      .filter(t=>t.closest('article')===el&&!t.closest(fundraising+',.story__content-inner, .comment, blockquote'))
      .map(t=>clean(t.textContent).slice(0,140)).filter(Boolean))];
    const wrap=main.querySelector(':scope > .story__content-wrapper');
    const content=wrap?.querySelector('.story__content-inner') || wrap?.querySelector('.story__content') || wrap;
    const raw=postText(content);
    const body=clean(raw);
    const caption=[...content?.querySelectorAll('.story-block__title, figcaption')||[]]
      .some(p=>!p.closest(fundraising+',blockquote, .comment, pre, q') && p.closest('article')===el && attribution(p.textContent));
    const disclosure=caption || raw.split(/\n+/u).some(p=>p.length>3&&attribution(p));
    const truncated=body.length>=119990 || !!content && [...content.querySelectorAll('button,[role="button"]')]
      .some(b=>/^(показать полностью|читать далее|развернуть пост)$/i.test(clean(b.textContent)) && !b.closest(fundraising));
    const storyId=el.getAttribute('data-story-id') || localPath(titleEl).match(/_(\d+)$/)?.[1];
    const key=storyId || localPath(titleEl) || title;
    return {...base, title, author, community, neuro, partner, ad, plus:author?.plus, blog:author?.blog, tags,
      lowRating:hasLowRatingNotice(el),storyId,publishedAt:PC.publishedAt?.(header,main),
      ...PC.extraCard(content,el,tags),...PC.criteriaCard(el,content),
      body, disclosure, truncated, score:ratingOf(el), identity:[key,author?.id,title,body.slice(-150)].join('\n')};
  }
  function interfaceReason(el,s,feedPage) {
    if (el.matches(gamesSelector) && feedPage && s.games && !el.querySelector('article.story')) return 'Карусель игр';
    if (el.closest('article, .comment, .comments, blockquote, .story__content')) return '';
    if (el.matches('.sidebar__inner .sidebar-block_placeholder') && s.ads && !el.querySelector('article,form') && adSignal(el)) return 'Боковая реклама';
    if (el.matches('.header-right-menu .promo-button__marked') && s.ads) return 'Промокнопка в шапке';
    if (!s.neuro) return '';
    if (el.matches('.sidebar-block__content_menu a.pkb-sidebar-item') &&
        (neuroLink(el) || /^нейро(?:: чат с ии)?$/i.test(clean(el.textContent)))) return '«Нейро» в меню';
    return '';
  }
  Object.assign(PC,{cardSelector,directSelector,targets,validCard,readCard,authorOf,interfaceReason,isFeedPage,localPath,ratingOf,hasLowRatingNotice});
})();
