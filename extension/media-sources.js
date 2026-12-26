// Read only media elements belonging to this post. Never follow a link,
// guess a URL from a video ID or extract scripts, embeds and page state.
(() => {
  'use strict';
  const PC=globalThis.PC||={};
  const formats=new Map();
  for(const [kind,list] of [
    ['image','jpg jpeg jfif png webp avif gif'],
    ['video','mp4 webm mov m4v ogv'],
    ['audio','mp3 wav ogg m4a aac opus flac']
  ])for(const ext of list.split(' '))formats.set(ext,kind);
  const omit=[
    '[data-pc-ui]','[data-pc-hidden]','[data-pc-neuro-ui]','[data-pc-mode="collapse"]','[data-pc-parked]',
    '.story__header','.story__footer','.story__user','.story__author-panel','.story__emotions','.story__tags',
    '.avatar','.userpic','.logo','.user','.emoji','.icon','.sticker','.comment','.comments','.story-comments','blockquote','aside',
    'button','form','[contenteditable=true]','noscript','script','template','iframe','[hidden]','[inert]',
    '[aria-hidden=true]','[data-locked=true]','[data-closed=true]','[data-restricted=true]','[data-role="paywall"]',
    '.story-block_type_fundraising','.story-block_type_ad','.story-block_type_ads','.story-block_type_banner',
    '.story-block_type_promo','.story-block_type_advertisement','.story-block_type_advert','.story-block_type_text',
    '.story-block_type_poll','.story-block_type_vote','.story-block_type_link','.story-block_type_quote',
    '.advertisement','.advert','.ads','.ad','.promo','.banner','.adfox','.story_ad','.story_sponsored',
    '[data-ad]','[data-ad-id]','[data-advertisement]','[data-role="ad"]','[data-role="advertisement"]','[data-role="fundraising-widget"]',
    '.tracking-pixel','[data-role="tracker"]','[data-role="banner"]','[data-role="promo"]',
    '.story-image_blurred','.story-image_closed','.story-image_hidden','.story-block_hidden','.story-block_locked',
    '.spoiler:not(.spoiler_open,.spoiler_show,.spoiler_opened,[aria-expanded=true])',
    'details:not([open])','.paywall','.locked','.blurred','.story__content_hidden','.story__content_locked'
  ].join(',');
  const mediaBlock='.story-block_type_video,.story-block_type_audio,.story-block_type_gif';
  const single=':is(.story__content-inner,.story__content-wrapper) > img:is([src^="data:image/" i],[src^="blob:"],[data-large-image])';
  const pictureBlock='.story-block_type_image,.story-image,.story-image__content,.story-image__image,'+single;
  PC.mediaPictureSelector=pictureBlock;
  const players='video,audio,.video-player,.player,.audio-player,.story-video,[data-role="player"]';
  const find=[mediaBlock,pictureBlock,players].join(',');
  const originals=['data-original','data-original-src','data-original-url','data-large-image','data-full','data-full-src','data-fullsize','data-full-url','data-big-image','data-zoom-image'];
  const sources=['data-source','data-sources','data-src','data-lazy','data-lazy-src','data-video-url','data-audio-url','data-mp4','data-webm','src'];
  const tracker=/(?:^|[/.])(?:ad|ads|adfox|banners?|promo|metrika|pixel|tracking|tracker|counter|redirect|go|beacon|analytics|avatars?|smiles?|icons?|emoji|stickers?|spacer|blank|placeholder)(?:[./_-]|$)/i;
  // Match explicit cover assets, not an adult tag or an arbitrary NSFW
  // directory. A currently displayed cover takes precedence over metadata.
  const cover=/(?:^|[./_-])(?:nsfw[-_]?(?:placeholder|stub|cover|mask)|blur(?:red)?|censored|censor|restricted|locked)(?:[./_-]|$)|(?:^|\/)nsfw(?:[._-]\d+)?\.(?:gif|png|jpe?g|webp|avif)$/i;
  const placeholder=/(?:^|[./_-])(?:place[-_]?holder|no[-_]?image|transparent|loading|stub|spacer|blank|unavailable)(?:[./_-]|$)/i;
  function remoteURL(raw){
    if(typeof raw!=='string'||raw.length>4096)return;
    const value=raw.trim();
    if(!/^(?:https:\/\/|\/(?!\/\/))/i.test(value)||/[\s\\\x00-\x1f<>"]/u.test(value))return;
    let url,path;
    try{url=new URL(value,'https://pikabu.ru/');path=decodeURIComponent(url.pathname)}
    catch{return}
    if(url.protocol!=='https:'||url.port||url.username||url.password||
      !/^(?:[a-z\d-]+\.)*pikabu\.ru$/.test(url.hostname)||tracker.test(url.hostname+path)||cover.test(path)||placeholder.test(path)||
      /[\\\x00-\x1f<>]/.test(path)||/%(?:2f|5c|00|25)/i.test(url.pathname)||
      /[?&](?:url|redirect(?:_url)?|return_to|callback|target|dest)=/i.test(url.search))return;
    const ext=url.pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase();
    const kind=formats.get(ext);
    if(!kind)return;
    url.hash='';
    return {url:url.href,kind};
  }
  PC.directMediaURL=raw=>typeof raw==='string'&&/^data:image\//i.test(raw)?PC.inlineImage?.(raw):remoteURL(raw);
  // The host and file path identify a Pikabu attachment. Signed query
  // parameters can expire and must never be copied into local history.
  PC.mediaKey=async value=>{
    let key=value;
    if(!/^data:/i.test(value)&&!PC.videoReference?.(value)){
      const url=new URL(value);
      key=url.origin+url.pathname;
    }
    const bytes=new TextEncoder().encode(key);
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  };
  // Inspect each applicable ancestor at most once per invocation. Detached
  // templates used by tests have no computed CSS, only explicit DOM state.
  function visible(article){
    const memo=new WeakMap();
    return function ok(node){
      if(!node||node.closest('article')!==article||node.closest(omit))return false;
      for(let p=node;p;p=p.parentElement){
        if(memo.has(p)){if(!memo.get(p))return false}
        else {
          const s=p.isConnected?getComputedStyle(p):p.style;
          const show=s.display!=='none'&&s.visibility!=='hidden'&&s.visibility!=='collapse'&&
            !(p.localName!=='img'&&s.height==='0px'&&['hidden','clip'].includes(s.overflowY))&&
            s.opacity!=='0'&&s.contentVisibility!=='hidden'&&!/\bblur\((?!0(?:px)?\))/.test(s.filter);
          memo.set(p,show);if(!show)return false;
        }
        if(p===article)break;
      }
      return true;
    };
  }
  const pixels=n=>{const m=String(n||'').match(/^(\d{2,5})(?:p|w|px)?$/i);return m?+m[1]:0};
  function resolution(raw){
    const text=String(raw||'');
    const size=text.match(/(?:^|[^\d])\d{2,5}x(\d{2,5})(?:\D|$)/i);
    if(size)return +size[1];
    return +(text.match(/(?:^|[\W_])(144|240|360|480|540|720|1080|1440|2160|4320)p?(?:[\W_]|$)/i)?.[1]||0);
  }
  function candidates(accept){
    let best=null,priority=-1;
    return {
      add(raw,rank,size=0){
        // Inline data is accepted from a decoded image only, never from
        // inactive srcsets, links, posters, player metadata or lazy fields.
        const media=remoteURL(raw);
        if(!media||!accept(media))return;
        const thumb=/(?:^|[./_-])(?:pre|preview|thumb(?:nail)?|poster|small)(?:[./_-]|$)/i.test(media.url.split('?')[0]);
        const score=rank+(size||resolution(media.url.split('?')[0]))-(thumb?900000:0);
        if(!best||score>priority){best=media;priority=score}
      },
      best:()=>best
    };
  }
  function srcset(node,add){
    for(const key of ['srcset','data-srcset']){
      const value=node.getAttribute(key);
      if(!value||value.length>65536)continue;
      for(const token of value.split(',').slice(0,100)){
        const pair=token.trim().match(/^(\S+)(?:\s+(\d{1,5}(?:\.\d{1,2})?)(w|x))?$/i);
        if(pair)add(pair[1],300000,Math.min(99999,Number(pair[2]||1)*(pair[3]==='x'?1000:1)));
      }
    }
  }
  function coveredGIF(raw){
    if(!PC.placeholderBytes)return false;
    const start=/^data:image\/gif;base64,/i.exec(raw)?.[0].length;
    if(!start||raw.length<start+128)return false;
    // The error graphic has a distinctive 96-byte header. Do not select
    // lazy metadata behind it, or decode the entire GIF on pointerover.
    const head=raw.slice(start,start+128);
    try{
      const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(head):Uint8Array.from(atob(head),c=>c.charCodeAt(0));
      return PC.placeholderBytes(bytes);
    }catch{return false}
  }
  function shownImage(img,raw){
    if(!img?.isConnected||!img.complete||Math.min(img.naturalWidth,img.naturalHeight)<32||
      img.closest('.thumbnail,.thumb,.preview,.story-image__thumbnail,.story-image__preview,[data-preview=true]'))return;
    const rect=img.getBoundingClientRect();
    if(Math.min(rect.width,rect.height)<12)return;
    if(/^data:image\//i.test(raw))return PC.inlineImage?.(raw);
    if(/^blob:/i.test(raw))return PC.blobImage?.(raw);
  }
  function image(block,img,ok){
    if(img&&(!ok(img)||['width','height'].some(k=>{
      const n=Number(img.getAttribute(k)),px=Number(img.style[k]?.match(/^([\d.]+)px$/)?.[1]);
      return n>0&&n<=4||px>0&&px<=4;
    })))return;
    const current=img?.currentSrc||img?.getAttribute('src')||'';
    if(/^(?:blob:|data:)/i.test(current)){
      if(coveredGIF(current))return;
      const local=shownImage(img,current);
      if(local)return local;
      // Do not race a decoding local image by using stale metadata. Tiny
      // lazy-loading pixels may still have a valid remote original.
      if(img?.isConnected&&(!img.complete||Math.min(img.naturalWidth,img.naturalHeight)>=32))return;
    }else if(current){
      try{
        if(cover.test(decodeURIComponent(new URL(current,'https://pikabu.ru/').pathname)))return;
      }catch{}
    }
    const result=candidates(v=>v.kind==='image'||v.kind==='video');
    result.add(img?.currentSrc,290000);
    const link=img?img.closest('a[href]'):block.querySelector('a.image-link[href]');
    if(link&&(block.contains(link)||img===block)&&ok(link)&&
      (link.matches('.image-link')||link.closest('.story-block_type_image')&&link.contains(img)))
      result.add(link.getAttribute('href'),650000);
    const picture=img?.closest('picture');
    if(picture)for(const source of picture.querySelectorAll(':scope > source:not([hidden],[aria-hidden=true])'))srcset(source,result.add);
    const own=img?.closest('.story-image');
    for(const node of new Set([img,picture,own,block,img?.closest('.story-image__content')])){
      if(!node||!ok(node))continue;
      for(const attr of originals)result.add(node.getAttribute(attr),attr==='data-large-image'?850000:750000);
      result.add(node.getAttribute('data-source'),500000);
      srcset(node,result.add);
      for(const attr of ['data-lazy','data-lazy-src','data-src','src'])result.add(node.getAttribute(attr),attr==='src'?100000:275000);
    }
    const best=result.best();
    // In a revealed adult block the fallback URL can still end in .gif
    // while the actual, non-thumbnail photo has a signed JPEG/WebP URL.
    if(best&&/\.gif(?:\?|$)/i.test(best.url)&&img?.isConnected&&img.complete&&
       Math.min(img.naturalWidth,img.naturalHeight)>=32&&
       img.closest('[data-adult=true],[data-nsfw=true],.story_adult,.story_nsfw,.nsfw-block')){
      const shown=remoteURL(img.currentSrc);
      if(shown?.kind==='image'&&!/(?:^|[./_-])(?:preview|thumb|small|poster)(?:[./_-]|$)/i.test(shown.url.split('?')[0]))
        return shown;
    }
    return best;
  }
  function variants(raw,add,rank,size){
    if(!raw||raw.length>65536)return;
    if(!/^\s*[\[{]/.test(raw)){add(raw,rank,size);return}
    let data,budget=100;
    try{data=JSON.parse(raw)}catch{return}
    function walk(node,height,depth){
      if(--budget<0||depth>5||!node)return;
      if(typeof node==='string'){add(node,rank,height);return}
      if(Array.isArray(node)){
        for(const row of node){if(budget<=0)break;walk(row,height,depth+1)}
      }else if(typeof node==='object'){
        const h=pixels(node.height)||pixels(node.quality)||pixels(node.label)||resolution(node.resolution)||height;
        for(const [key,val] of Object.entries(node)){
          if(budget<=0)break;
          if(/^(?:src|url|file|source|sources|variants|qualities|mp4|webm|original|hd|sd|\d{2,5}p?)$/i.test(key))
            walk(val,pixels(key)||h,depth+1);
        }
      }
    }
    walk(data,size,0);
  }
  function player(block,ok){
    const audio=block.matches('audio,.story-block_type_audio,.audio-player,[data-type="audio-file"],[data-audio-url]');
    const gif=block.matches('.story-block_type_gif');
    const gifImage=gif&&!block.querySelector('video')?block.querySelector('img'):null;
    if(gifImage){
      if(!ok(gifImage))return;
      const current=gifImage.currentSrc||gifImage.getAttribute('src')||'';
      if(coveredGIF(current))return;
      if(/^(?:blob:|data:)/i.test(current)){
        const shown=shownImage(gifImage,current);
        if(shown)return shown;
      }
    }
    const result=candidates(v=>audio?v.kind==='audio':v.kind==='video'||gif&&/\.gif(?:\?|$)/i.test(v.url));
    for(const node of [block,...block.querySelectorAll(players+',source,[data-source],[data-sources],[data-mp4],[data-webm],[data-video-url],[data-audio-url]')]){
      if(node.matches('source')){
        if(!node.closest('video,audio')||node.matches('[hidden],[aria-hidden=true]')||!ok(node.parentElement))continue;
      }else if(!ok(node))continue;
      if(node.closest('picture,.poster,.video-player__poster,.player__poster,.preview')||node.matches('a,img'))continue;
      const height=pixels(node.getAttribute('data-height'))||pixels(node.getAttribute('data-quality'))||
        pixels(node.getAttribute('label'))||pixels(node.getAttribute('size'))||resolution(node.getAttribute('res'));
      for(const key of originals)result.add(node.getAttribute(key),750000);
      for(const key of sources)variants(node.getAttribute(key),result.add,400000,height);
      if(node.matches('video,audio'))result.add(node.currentSrc,200000,height);
    }
    if(gifImage&&!result.best()){
      for(const key of [...originals,...sources])result.add(gifImage.getAttribute(key),100000);
    }
    return result.best();
  }
  function mediaRoot(article){
    if(!article?.matches?.('article.story')||article.closest(omit)||
      article.querySelector(':scope > .story__main > .story__header :is(.story__sponsor,.story__advertisement,.story__ad)'))return;
    const label=article.querySelector(':scope > .story__main > .story__header .story__labels')?.textContent.trim();
    if(/^(?:реклама|партн[её]рский материал|материал партн[её]ров)$/i.test(label||''))return;
    return article.querySelector(':scope > .story__main > .story__content-wrapper .story__content-inner')||
      article.querySelector(':scope > .story__main > .story__content-wrapper')||article;
  }

  // A gallery can contain several images in one block. Keep their DOM identity
  // until after selection, even if a different image points to the same URL.
  function inspect(block,ok,emit,pointed){
    if(!ok(block))return;
    if(block.matches(pictureBlock+',img')&&!block.querySelector('video,.video-player,.player')){
      if(pointed?.matches('img')){emit(image(block,pointed,ok),pointed);return}
      const list=block.matches('img')?[block]:block.querySelectorAll('img');
      if(!list.length&&block.matches('.story-block_type_image,.story-image'))emit(image(block,null,ok),block);
      else for(const img of list)emit(image(block,img,ok),img);
      return;
    }
    const videos=block.matches('video')?[block]:block.querySelectorAll('video');
    function playable(unit,video){
      if(!ok(video)||PC.protectedVideo?.(video))return;
      emit(player(unit,ok)||PC.playingVideo?.(video),video);
    }
    if(videos.length>1){
      for(const video of videos){
        const owner=video.closest('[data-role="player"],.video-player,.player');
        const unit=owner&&block.contains(owner)&&owner.querySelectorAll('video').length===1?owner:video;
        playable(unit,video);
      }
    }else if(videos.length)playable(block,videos[0]);
    else emit(player(block,ok),block);
  }

  // On hover only inspect the block under the pointer. The complete post is
  // needed for its file numbering only if the user actually clicks.
  PC.mediaItemAt=(article,node,x,y)=>{
    let block=node?.closest?.(find);
    if(!block)return;
    const root=mediaRoot(article);
    if(!root?.contains(block))return;
    for(let ancestor; (ancestor=block.parentElement?.closest(find))&&root.contains(ancestor);)block=ancestor;
    let selected,underlay;
    inspect(block,visible(article),(media,anchor)=>{
      if(!media||media.kind==='audio'||selected)return;
      if(anchor===node||anchor.contains(node)){
        selected={...media,anchor};return;
      }
      // The site's controls may cover the underlying image or video.
      if(x==null||y==null||underlay)return;
      const r=anchor.getBoundingClientRect();
      if(x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom)underlay={...media,anchor};
    },node);
    return selected||underlay;
  };
  PC.mediaSources=(article,displayed,playersByUrl)=>{
    const root=mediaRoot(article);
    if(!root)return [];
    const ok=visible(article),seen=new Set(),out=[];
    function emit(media,anchor){
      if(!media||seen.has(media.url))return;
      seen.add(media.url);out.push(media);
      if(playersByUrl&&PC.videoReference?.(media.url))
        playersByUrl.set(media.url,{video:anchor,src:anchor.currentSrc,object:anchor.srcObject});
      // The larger version can still point at an access notice. Remember
      // only a decoded alternative already displayed by this very image.
      if(displayed&&media.kind==='image'&&media.url.startsWith('https:')&&
         anchor?.matches('img')&&anchor.isConnected&&anchor.complete&&
         Math.min(anchor.naturalWidth,anchor.naturalHeight)>=32){
        const current=remoteURL(anchor.currentSrc);
        if(current?.kind==='image'&&current.url!==media.url)displayed.set(media.url,current.url);
      }
    }
    for(const block of root.querySelectorAll(find)){
      if(block.parentElement.closest(find))continue;
      inspect(block,ok,emit);
    }
    return out;
  };
})();
