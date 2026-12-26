// Read explicit playlist references for a single loaded player. No page
// globals, scripts, request interception, URL construction from IDs or fetches.
(()=>{
  'use strict';
  const PC=globalThis.PC||={};
  const excluded=[
    '[data-pc-ui]','[data-pc-hidden]','[data-pc-parked]','[data-pc-mode="collapse"]','[hidden]','[inert]','[aria-hidden="true"]',
    '.comment','.comments','blockquote','aside','button','[contenteditable=true]','.story__header','.story__footer',
    '.story-block_type_fundraising','.story-block_type_ad','.story-block_type_ads','.story-block_type_advert',
    '.story-block_type_banner','.story-block_type_promo','.story-block_type_advertisement','.story_ad','.story_sponsored',
    '.advertisement','.advert','.ads','.ad','.promo','.banner','.adfox','.preroll','.video-player__ad','.player__ad',
    '[data-ad]','[data-ad-id]','[data-advertisement]','[data-role="ad"]','[data-role="advertisement"]','[data-role="promo"]',
    '[data-role="banner"]','[data-role="fundraising-widget"]','[data-player-state="ad"]','[data-type="ad"]',
    '.preview','.poster','.thumbnail','.video-player__poster','.player__poster','[data-preview="true"]',
    '.spoiler:not(.spoiler_open,.spoiler_opened,.spoiler_show,[aria-expanded=true])','details:not([open])',
    '.locked','.paywall','.blurred','.story-block_locked','.story-block_hidden','.story__content_hidden','.story__content_locked',
    '[data-role="paywall"]','[data-locked="true"]','[data-closed="true"]','[data-restricted="true"]','[data-drm="true"]'
  ].join(',');
  const fields=/^data-(?:(?:video|player)-)?(?:hls|dash|m3u8|mpd|manifest|playlist|source|sources|stream|streams|src|url|file|variants|qualities|config|options|player|video|media)(?:-url|-src)?$/i;
  const keys=/^(?:(?:video|player)[_-]?)?(?:hls|dash|m3u8|mpd|manifest|playlist|source|sources|stream|streams|src|url|file|variants|qualities|video|media|hd|sd|auto|master|\d{2,5}p?)(?:[_-]?(?:url|src))?$/i;
  const playlist=/\.(?:m3u8|mpd)$/i;
  const unwanted=/(?:^|[./_-])(?:ads?|advert(?:ising|isement)?|adfox|vast|vpaid|pre[-_]?roll|mid[-_]?roll|post[-_]?roll|promo|banners?|teaser|trailer|tracker|tracking|pixel|analytics|redirect|restricted|placeholder)(?:[./_-]|$)/i;
  const numeric=/^[1-9]\d{0,19}$/;
  function link(raw,base){
    if(typeof raw!=='string'||!raw||raw.length>4096)return;
    try{
      const u=new URL(PC.segmentURL(raw.trim(),base));
      if(u.protocol!=='https:'||u.port||u.username||u.password||!/^([a-z0-9-]+\.)*pikabu\.ru$/i.test(u.hostname)||
        unwanted.test(u.hostname+decodeURIComponent(u.pathname)))return;
      return u;
    }catch{}
  }
  function scope(video,card){
    const chain=[video];
    for(let n=video.parentElement;n&&n!==card&&chain.length<12;n=n.parentElement){
      if(n.matches('article,.story__main,.story__content,.story__content-inner,.story__content-wrapper'))break;
      // Do not associate a shared gallery's metadata with one of its videos.
      if(n.querySelectorAll('video').length!==1)break;
      chain.push(n);
      if(n.matches('.story-block,.story-block_type_video'))break;
    }
    return chain;
  }
  function variants(raw,id,add){
    if(!/^\s*[\[{]/.test(raw))return add(raw);
    let data,budget=160;
    try{data=JSON.parse(raw)}catch{return false}
    function visit(v,depth){
      if(--budget<0||depth>7)return false;
      if(typeof v==='string')return add(v);
      if(Array.isArray(v))return v.every(child=>visit(child,depth+1));
      if(!v||typeof v!=='object')return true;
      const kind=typeof v.kind==='string'?v.kind:typeof v.type==='string'?v.type:'';
      if(v.ad||v.isAd||v.drm||v.encrypted||/^(?:advertisement|ad|preroll|promo|preview|trailer)$/i.test(kind))return true;
      const owner=v.videoId??v.video_id;
      if(owner!=null&&!['string','number'].includes(typeof owner))return false;
      if(owner!=null&&id&&String(owner)!==id)return true;
      for(const [k,value] of Object.entries(v))if(keys.test(k)&&!visit(value,depth+1))return false;
      return true;
    }
    return visit(data,0);
  }
  function byId(path,id){
    if(!id)return false;
    const tokens=path.split('/').filter(Boolean);
    for(let i=0;i<tokens.length;i++){
      const part=tokens[i].replace(playlist,'');
      if(part===id&&(id.length>=6||/^(?:videos?|streams?|hls|dash|vod)$/i.test(tokens[i-1])))return true;
      if(/^video[-_]/i.test(part)&&part.slice(6)===id)return true;
    }
    return false;
  }
  function byPoster(media,poster){
    if(!poster||media.origin!==poster.origin)return false;
    const at=poster.pathname.lastIndexOf('/'),dir=poster.pathname.slice(0,at+1);
    if(!media.pathname.startsWith(dir))return false;
    const basename=poster.pathname.slice(at+1);
    if(!/\.(?:jpeg|jpg|webp|png|avif)$/i.test(basename))return false;
    const stem=basename.replace(/\.[^.]+$/,'').replace(/(?:[-_](?:poster|cover|thumb|preview|\d{2,5}x\d{2,5}))+$/i,'');
    const target=media.pathname.slice(dir.length).replace(playlist,'');
    // A generic shared directory, timestamp or 'poster.jpg' alone is not an ID.
    if(stem.length>=8&&/\d/.test(stem)&&/^[\w-]+$/.test(stem)&&
       (target===stem||target===stem+'_master'||target===stem+'/master'))return true;
    const folder=dir.split('/').at(-2);
    return /^(?:poster|cover|preview|thumb)(?:[._-]|$)/i.test(basename)&&
      /^(?:[1-9]\d{5,19}|[a-f0-9]{12,64})$/i.test(folder)&&/^(?:(?:hls|dash)\/)?(?:index|master|manifest|playlist)$/i.test(target);
  }
  function resource(chain,id,base){
    let poster;
    for(const node of chain){
      const raw=node.getAttribute('poster')||node.getAttribute('data-poster')||node.getAttribute('data-poster-url');
      if(raw){poster=link(raw,base);break}
    }
    if(!id&&!poster)return;
    // The browser's public resource timing list is used only as a last resort
    // for a blob player with an independently verifiable identity.
    let entries;
    try{entries=performance.getEntriesByType('resource')}catch{return}
    if(!entries||entries.length>4096)return;
    let found;
    for(const item of entries){
      if(!['fetch','xmlhttprequest','video'].includes(item.initiatorType)||item.responseStatus>=300||
         typeof item.name!=='string'||!/^https:\/\//i.test(item.name)||!playlist.test(item.name.split(/[?#]/,1)[0]))continue;
      const u=link(item.name,base);
      if(!u||!playlist.test(u.pathname)||!byId(u.pathname,id)&&!byPoster(u,poster))continue;
      if(found&&found!==u.href)return;
      found=u.href;
    }
    return found;
  }
  PC.videoManifest=video=>{
    if(!video?.isConnected||video.localName!=='video'||video.mediaKeys||video.srcObject||video.error||
       video.readyState<1||PC.protectedVideo?.(video)||video.closest(excluded))return;
    const card=video.closest('article');
    if(!card?.matches('article.story')||card.parentElement?.closest('article')||
       card.querySelector(':scope > .story__main > .story__header :is(.story__sponsor,.story__advertisement,.story__ad)'))return;
    const label=card.querySelector(':scope > .story__main > .story__header .story__labels')?.textContent.trim();
    if(/^(?:реклама|партн[её]рский материал|материал партн[её]ров)$/i.test(label||''))return;
    const base=video.baseURI,current=video.currentSrc||video.getAttribute('src')||'';
    const blob=/^blob:https:\/\/pikabu\.ru\//i.test(current);
    if(current&&!blob){
      const direct=link(current,base);
      if(!direct)return;
      if(playlist.test(direct.pathname))return direct.href;
      if(/\.(?:webm|mp4|mov|m4v|ogv)$/i.test(direct.pathname))return;
    }
    const chain=scope(video,card),ids=new Set(chain.map(n=>n.getAttribute('data-video-id')).filter(Boolean));
    if(ids.size>1)return;
    const [id]=ids;
    const urls=new Set();
    let advertised=false;
    function add(raw){
      if(!playlist.test(raw.trim().split(/[?#]/,1)[0]))return true;
      const u=link(raw,base);
      if(!u||!playlist.test(u.pathname))return false;
      urls.add(u.href);
      return urls.size===1;
    }
    if(!add(video.getAttribute('src')||''))return;
    const sources=video.querySelectorAll(':scope > source');
    if(sources.length>64)return;
    for(const node of [...sources,...chain]){
      if(node.matches('source')){
        if(node.matches(excluded)||/^(?:audio|image)\//i.test(node.type))continue;
        if(!add(node.getAttribute('src')||''))return;
      }
      for(const name of node.getAttributeNames()){
        if(!fields.test(name))continue;
        const value=node.getAttribute(name);
        if(!value)continue;
        if(value.length>65536)return;
        if(!/\.(?:m3u8|mpd)/i.test(value))continue;
        advertised=true;
        if(!variants(value,id,add))return;
      }
    }
    if(urls.size===1)return urls.values().next().value;
    if(blob&&!advertised)return resource(chain,numeric.test(id)?id:null,base);
  };
})();
