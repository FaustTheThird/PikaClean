// Detached browsing context, synthetic loaded videos and a stub resource list.
// No playlist requests or access to a real page's resource timing.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch,ext}=require('./harness.cjs');
(async()=>{
  const {ctx,page,unexpected,errors}=await launch();
  try{
    await ctx.setOffline(true);
    await page.setContent('<!doctype html><meta charset="utf-8">');
    await page.addScriptTag({path:path.join(ext,'media-manifest.js')});
    await page.evaluate(()=>{
      PC.segmentURL=(raw,base)=>{
        const u=new URL(raw,base);
        if(u.protocol!=='https:'||u.port||u.username||u.password||!/(^|\.)pikabu\.ru$/.test(u.hostname)||
           /forbidden/.test(u.pathname))throw Error('unsupported');
        u.hash='';return u.href;
      };
      window.probe=({html,index=0,src,header='',entries=[],protectedMedia=false,loaded=true})=>{
        const doc=document.implementation.createHTMLDocument();
        const base=doc.createElement('base');base.href='https://pikabu.ru/story/demo_456';doc.head.append(base);
        doc.body.innerHTML='<article class="story" data-story-id="456"><div class="story__main">'+
          '<header class="story__header">'+header+'</header><div class="story__content-wrapper"><div class="story__content-inner">'+
          html+'</div></div></div></article><article class="story"><div class="player" data-hls="/other.m3u8"><video></video></div></article>';
        const v=doc.querySelectorAll('video')[index];
        Object.defineProperties(v,{currentSrc:{value:src??'blob:https://pikabu.ru/deadbeef'},
          readyState:{value:loaded?3:0},videoWidth:{value:640},duration:{value:12},videoHeight:{value:360}});
        PC.protectedVideo=()=>protectedMedia;
        let calls=0;
        performance.getEntriesByType=kind=>{
          if(kind!=='resource')throw Error('Unexpected performance query');
          calls++;
          return entries.map(item=>typeof item==='string'?{name:item,initiatorType:'fetch',responseStatus:200}:item);
        };
        const before=doc.body.innerHTML;
        const value=PC.videoManifest(v);
        if(before!==doc.body.innerHTML)throw Error('manifest extraction mutated the post');
        return [value??null,calls];
      };
    });
    const check=async(html,expected,extra={},calls=0)=>{
      const result=await page.evaluate(opts=>probe(opts),{html,...extra});
      assert.deepEqual(result,[expected,calls],html);
    };
    const hls='https://cs42.pikabu.ru/s/video/123456/master.m3u8?auth=a%2Bb&z=2';
    const mpd='https://pikabu.ru/live/current.mpd?token=X';
    const v='<video></video>';
    const player=(body,attrs='')=>'<div class="story-block story-block_type_video"><div data-role="player" '+attrs+'>'+body+'</div></div>';
    const wrap=attrs=>player(v,attrs);
    await check(v,hls,{src:hls});
    await check(wrap('data-hls="/stale.m3u8"'),mpd,{src:mpd});
    await check('<video src="/live/current.mpd?token=X"></video>',mpd,{src:''});
    await check('<video><source src="/live/current.mpd?token=X" type="application/dash+xml"></video>',mpd);
    await check('<video><source src="/live/current.mpd?token=X" type="application/dash+xml"></video>',mpd,{src:''});
    await check('<video data-stream-url="/live/current.mpd?token=X"></video>',mpd);
    await check('<video data-hls-src="local/master.m3u8"></video>','https://pikabu.ru/story/local/master.m3u8');
    await check(wrap('data-video-hls-url="'+hls+'"'),hls);
    await check(wrap('data-sources=\''+JSON.stringify({poster:'/poster.m3u8',ads:{src:'/advert.m3u8'},
      variants:[{src:'/preview.webm'},{hls:{url:hls}}]})+'\''),hls);
    await check(wrap('data-video-id="123456" data-config=\''+JSON.stringify({sources:[
      {isAd:true,url:'/commercial.m3u8'},{videoId:'123457',url:'/other.mpd'},{videoId:123456,dashUrl:mpd}]})+'\''),mpd);
    console.log('PASS currentSrc, src, source, relative path, wrapper data attributes, signed HLS and nested DASH variants');

    const both='<div class="story-block story-block_type_video" data-hls="/shared.m3u8">'+
      '<div class="video-player" data-manifest="'+hls+'">'+v+'</div><div class="player">'+v+'</div></div>';
    await check(both,hls);
    await check(both,null,{index:1});
    await check(player(v+v,'data-hls="/shared.m3u8"'),null);
    await check('<video><source src="/first.m3u8"><source src="/second.mpd"></video>',null);
    await check(wrap('data-hls="/ok.m3u8" data-dash="/another.mpd"'),null);
    await check(player('<div data-video-id="654321">'+v+'</div>','data-video-id="123456" data-hls="/stale.m3u8"'),null);
    await check(wrap('data-hls="/stale.m3u8"'),null,{src:'https://cs2.pikabu.ru/playing.mp4'});
    await check(wrap('data-hls="/stale.m3u8"'),null,{src:'blob:https://unrelated.invalid/abc'});
    await check(player(v+'<a href="/news.m3u8"></a><script type="application/json">{"hls":"/other.m3u8"}</script>'),null);
    await check(wrap('data-source=\'{"ads":{"src":"/other.mpd"},"thumbnail":"/other.m3u8"}\''),null);
    console.log('PASS separate players, conflicting metadata, scripts and unrelated DOM ignored');

    const valid=wrap('data-manifest="/safe.m3u8"');
    for(const attr of ['class="story-block_type_ad"','data-ad-id="360"','class="preroll"','hidden','data-drm="true"',
      'class="paywall"','class="spoiler"','class="comment"','class="preview"','data-restricted="true"']){
      await check('<div '+attr+'>'+valid+'</div>',null);
    }
    await check(valid,null,{header:'<a class="story__sponsor">Партнёр</a>'});
    await check(valid,null,{header:'<div class="story__labels">Реклама</div>'});
    await check(valid,null,{protectedMedia:true});await check(valid,null,{loaded:false});
    for(const unsafe of ['http://pikabu.ru/a.m3u8','https://pikabu.ru.invalid/a.mpd','https://user@pikabu.ru/a.m3u8',
      'https://ads.pikabu.ru/a.m3u8','/promo/video.mpd','/preroll/index.m3u8','/forbidden/index.m3u8',
      '/a.mp4?path=/b.m3u8','javascript:foo.m3u8','/1080p.ts','/other.mpd.jpg']){
      await check(wrap('data-hls="'+unsafe+'"'),null);
    }
    console.log('PASS locked content, ads, protected and unready players, encoded links restricted by segmentURL');

    const id=wrap('data-video-id="123456"');
    await check(wrap('data-video-id="123456" data-player=\'{"sources":[{"isAd":true,"url":"/ad.m3u8"}]}\''),null,{entries:[hls]});
    await check(id,hls,{entries:['https://cs42.pikabu.ru/s/video/1234567/master.m3u8',hls,hls]},1);
    await check(id,null,{entries:['https://cs42.pikabu.ru/s/video/5123456/master.m3u8','https://cs42.pikabu.ru/video/a.mpd?video=123456']},1);
    await check(id,null,{entries:[hls,hls.replace('master','different')]},1);
    await check(id,null,{entries:[{name:hls,initiatorType:'script'},{name:hls,initiatorType:'fetch',responseStatus:403},
      'https://cs42.pikabu.ru/ads/123456/master.m3u8','https://external.invalid/video/123456/master.m3u8']},1);
    await check(v,null,{entries:[hls]});
    await check('<video poster="https://cs42.pikabu.ru/s/video/123456/poster.jpg"></video>',hls,{entries:[hls]},1);
    const signed='https://cs42.pikabu.ru/s/2026/12/14/a1234567.m3u8?token=test';
    const poster=wrap('data-poster="https://cs42.pikabu.ru/s/2026/12/14/a1234567_poster.jpg"');
    await check(poster,signed,{entries:[signed]},1);
    await check(poster,null,{entries:[signed.replace('cs42','cs45'),signed.replace('/14/','/13/'),signed.replace('a1234567','b1234567')]},1);
    await check('<video poster="https://cs42.pikabu.ru/s/poster.jpg"></video>',null,{entries:[hls]},1);
    await check(id,null,{src:'https://pikabu.ru/video/player',entries:[hls]});
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
    console.log('PASS resource timing fallback only for a local Blob with exact video ID or matching poster and one unambiguous playlist');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
