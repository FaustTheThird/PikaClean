// Resolve only explicit HTTPS media references on Pikabu. The caller also
// validates whether a URL is a manifest, an initializer or a media part.
(()=>{
  'use strict';
  const PC=globalThis.PC||={};
  PC.segmentURL=(raw,base)=>{
    try{
      if(typeof raw!=='string'||!raw||raw.length>4096||/[\s\\\x00-\x1f<>"#]/.test(raw))throw Error();
      const u=new URL(raw,base),path=decodeURIComponent(u.pathname);
      if(u.protocol!=='https:'||u.port||u.username||u.password||u.href.length>4096||
        !/^(?:[a-z\d-]+\.)*pikabu\.ru$/.test(u.hostname)||/[\\\x00-\x1f<>]/.test(path)||
        /%(?:2f|5c|00|25)/i.test(u.pathname)||
        /(?:^|[./_-])(?:tracker|analytics|ads?|adfox|redirect|pixel|beacon|promo|banners?|placeholder)(?:[./_-]|$)/i.test(u.hostname+path)||
        [...u.searchParams.keys()].some(k=>/^(?:url|redirect(?:_url)?|return_to|callback|target|dest)$/i.test(k)))throw Error();
      return u.href;
    }catch{throw Error('unsupported')}
  };
  PC.isPlaylist=url=>{
    try{return typeof url==='string'&&PC.segmentURL(url,url)===url&&/\.(?:m3u8|mpd)$/i.test(new URL(url).pathname)}
    catch{return false}
  };
})();
