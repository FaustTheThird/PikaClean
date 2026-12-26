// Neutral local fixtures. Native source and image markup from Pikabu with
// fictional URLs in an inert template. Loaded fixtures use local bytes only.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch,ext}=require('./harness.cjs');
(async()=>{
  const {ctx,page,unexpected,errors}=await launch();
  try{
    await page.setContent('<!doctype html><meta charset="utf-8"><style>.secret{display:none}</style>');
    await page.addScriptTag({path:path.join(ext,'media-sources.js')});
    const extract=(content,header='',connected=false)=>page.evaluate(({content,header,connected})=>{
      const t=document.createElement('template');
      t.innerHTML='<article class="story" data-story-id="1234"><div class="story__main">'+
        '<header class="story__header">'+header+'</header><div class="story__content-wrapper">'+
        '<div class="story__content"><div class="story__content-inner">'+content+'</div></div></div></div></article>';
      const node=t.content.firstElementChild;
      if(connected)document.body.append(node);
      const html=node.outerHTML,result=PC.mediaSources(node);
      if(node.outerHTML!==html)throw Error('Extraction mutated article');
      node.remove();return result;
    },{content,header,connected});
    const picture=inside=>'<div class="story-block story-block_type_image">'+inside+'</div>';
    const movie=inside=>'<div class="story-block story-block_type_video">'+inside+'</div>';
    const img=(url,attrs='')=>picture('<img class="story-image__image" src="'+url+'" '+attrs+'>');
    const hit=(url,kind='image')=>({url:url.startsWith('/')?'https://pikabu.ru'+url:url,kind});
    const full='https://cs5.pikabu.ru/s/2026/01/01/22/example_lg.jpg',preview=full.replace('_lg.jpg','.webp');
    const clip='https://cs17.pikabu.ru/s/2026/01/01/22/abc_1080x1920_hslp.mp4';
    assert.deepEqual(await page.evaluate(url=>PC.directMediaURL(url),clip),hit(clip,'video'));
    const native=picture('<div class="story-image"><div class="story-image__content image-lazy">'+
      '<a class="image-link" href="'+preview+'"><img class="story-image__image image-lazy-processed image-loaded" '+
      'src="'+preview+'" data-large-image="'+full+'" data-src="'+preview+'"></a></div></div>')+
      movie('<div data-v-app><div data-role="player" data-type="video-file">'+
      '<video preload="none" poster="/cover.jpg"><source src="'+clip+'" type="video/mp4"></video>'+
      '<img src="/cover.jpg"></div></div>');
    assert.deepEqual(await extract(native+img(full+'#copy')), [hit(full),hit(clip,'video')]);
    assert.deepEqual(await extract('<div class="story-block_type_gif"><img src="/animated.gif"></div>'),[hit('/animated.gif')]);
    console.log('PASS guest-style data-large-image and file player, exact order, no preview, no duplicate');
    const variants=picture('<picture><source srcset="/a.avif 1280w, /big.avif 2560w"><img src="/low.jpg" data-srcset="/small.webp 320w, /medium.webp 800w"></picture>')+
      picture('<a class="image-link" href="//i.pikabu.ru/s/full.png?abc=12"><img src="/sm.webp"></a>')+
      movie('<div class="player" data-source=\'{"poster":"/still.jpg","mp4":{"480":"/low.mp4","1080":"/best.mp4"}}\'></div>')+
      movie('<video src="blob:https://pikabu.ru/1234"><source label="360p" src="/c.mp4"><source label="720p" src="/b.webm"></video>')+
      '<div class="story-block story-block_type_gif"><video poster="/still.jpg"><source src="/loop.mp4"></video></div>'+
      img('/loop.gif')+'<div class="story-block story-block_type_audio"><audio><source src="/record.ogg"></audio></div>'+
      movie('<div data-source="/z.mp4?token=sample&amp;expires=567"></div>');
    assert.deepEqual(await extract(variants),[hit('/big.avif'),hit('https://i.pikabu.ru/s/full.png?abc=12'),
      hit('/best.mp4','video'),hit('/b.webm','video'),hit('/loop.mp4','video'),hit('/loop.gif'),
      hit('/record.ogg','audio'),hit('/z.mp4?token=sample&expires=567','video')]);
    console.log('PASS largest srcset and player quality, lazy data-source, signed URL, GIF as MP4, native GIF and audio');
    const wrappers='<div class="story-image__content"><img data-lazy="/s/one.jpg"></div>'+
      '<div class="story-image__image"><img data-lazy="/s/two.gif"></div>'+
      '<img class="story-image__image" data-lazy="/s/three.png" data-large-image="/assets/nsfw.gif">'+
      '<img class="story-image__image" src="/s/nsfw/forest.webp" data-src="/assets/nsfw-placeholder.gif">'+
      '<img data-lazy="/s/unrelated.png">';
    assert.deepEqual(await extract(wrappers),['/s/one.jpg','/s/two.gif','/s/three.png','/s/nsfw/forest.webp'].map(url=>hit(url)));
    const covers=['/static/nsfw.gif','/images/nsfw.GIF?ver=8','/static/%6esfw.gif','/s/nsfw-placeholder.jpg',
      '/s/image_blur.webp','/s/image-blurred.jpg','/s/censored.png','/icons/placeholder.gif','/s/a_placeholder.jpg'];
    assert.deepEqual(await extract(covers.map(url=>img(url)).join('')),[]);
    assert.deepEqual(await extract(img('/static/nsfw.gif','data-large-image="/s/not-opened.jpg"')),[]);
    assert.deepEqual(await page.evaluate(urls=>urls.filter(url=>PC.directMediaURL(url)),covers),[]);
    console.log('PASS placeholder assets excluded, regular labelled path accepted, standalone wrappers and data-lazy');
    const bad=['http://pikabu.ru/a.png','https://pikabu.ru.evil.invalid/a.jpg','//fakepikabu.ru/a.jpg',
      'https://cs5.pikabu.ru:9001/a.jpeg','https://user:pass@pikabu.ru/a.webp','https://ads.pikabu.ru/u.jpg',
      'https://cs5.pikabu.ru/%74racker/a.gif','https://pikabu.ru/redirect/h.png','/video.m3u8','/hello.svg',
      '/x.png?url=https://invalid.invalid','/a.zip','/s/fake.jpg.exe','/s/a%2fb.jpg','/s/a.jpg%00.png','/pixel.gif',
      'data:image/gif;base64,abc','javascript:alert(1)','blob:https://pikabu.ru/b.jpg'];
    const unsafe=bad.map(v=>img(v)).join('')+img('/small.gif','width="1" height="1"')+
      img('/tiny.gif','style="width:1px"')+'<a data-video-url="/hidden.mp4">link</a>'+
      '<a href="/news.png">news</a><p><img src="/inline.jpg"></p>'+
      '<div class="comment">'+native+'</div><article class="story">'+native+'</article>'+
      '<div class="avatar">'+native+'</div><blockquote>'+native+'</blockquote><div class="story-block_type_ad">'+native+'</div>'+
      '<div class="story-block_type_fundraising">'+native+'</div>'+
      movie('<video poster="/still.jpg"><source src="/stream.m3u8"></video>')+
      movie('<iframe src="https://video.pikabu.ru/incorrect.mp4"></iframe><img src="/poster.jpg">');
    assert.deepEqual(await extract(unsafe),[]);
    assert.deepEqual(await extract(native,'<a class="story__sponsor">Партнёрский материал</a>'),[]);
    assert.deepEqual(await extract(native,'<div class="story__labels">Реклама</div>'),[]);
    assert.deepEqual(await extract('<div hidden>'+native+'</div><div class="spoiler">'+native+'</div><details>'+native+'</details>'),[]);
    const photo=picture('<img data-large-image="/visible.jpg">');
    const closed=attrs=>'<div '+attrs+'>'+picture('<img data-large-image="/secret.png">')+'</div>';
    assert.deepEqual(await extract(closed('class="secret"')+closed('data-locked="true"')+closed('aria-hidden="true"')+
      closed('style="filter:blur(8px)"')+'<div data-adult="true">'+photo+'</div>','<span>18+</span>',true),[hit('/visible.jpg')]);
    console.log('PASS locked content, hidden surfaces, ads, trackers, comments, external hosts, opened labelled post, no DOM writes or requests');
    // Create real decoded HTMLImageElements and a same-origin object URL in
    // a synthetic page. Neither network requests nor real user media are used.
    const local='https://pikabu.ru/story/offline_media_123';
    await page.route(local,route=>route.fulfill({contentType:'text/html',body:
      '<!doctype html><meta charset="utf-8"><article class="story"><div class="story__content-inner"></div></article>'}));
    await page.goto(local);
    await page.addScriptTag({path:path.join(ext,'media-inline.js')});
    await page.addScriptTag({path:path.join(ext,'media-sources.js')});
    // Only the known error header is needed. No image content or external request.
    const header=Buffer.from(
      '474946383761ee02e803c40000fffffffefaf9fef8f7fffdfcfdefedf1a49af6'+
      'c1baf9d6d1e97262fae0ddfdf4f2e13a24fceae8fdfdfdfcfcfcfbfbfbfafafa'+
      'f8f8f8f6f6f6f3f3f3f0f0f0ececede8e8e89b9da2b1b2b784878ec1c3c66c6f','hex');
    const blocked='data:image/gif;base64,'+header.toString('base64');
    assert.deepEqual(await extract(img(blocked,'data-large-image="/s/hidden.jpg"')+
      '<div class="story-block_type_gif"><img src="'+blocked+'" data-src="/s/hidden.gif"></div>'),[]);
    const result=await page.evaluate(async()=>{
      const card=document.querySelector('article.story'),root=card.firstElementChild;
      const canvas=document.createElement('canvas');canvas.width=220;canvas.height=170;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#459f90';ctx.fillRect(0,0,220,170);
      ctx.fillStyle='#d3e6ee';ctx.fillRect(20,20,180,120);
      const inline=canvas.toDataURL(),blob=URL.createObjectURL(await new Promise(resolve=>canvas.toBlob(resolve)));
      const tiny=document.createElement('canvas');tiny.width=tiny.height=1;
      const pixel=tiny.toDataURL();
      const make=async (src,wrapper='story-image__content',set='')=>{
        const host=document.createElement('div'),image=document.createElement('img');
        host.className=wrapper;root.append(host);host.append(image);
        image.dataset.largeImage='/static/nsfw.gif';image.dataset.src='/assets/nsfw-placeholder.jpg';
        if(set)image.srcset=set;
        image.src=src;await image.decode();
        return image;
      };
      try{
        const first=await make(inline);
        const second=await make(blob,'story-image__image');
        const selected=await make(blob,'story-image__content',inline+' 1x');
        selected.dataset.largeImage='/s/stale.jpg';
        const direct=PC.mediaSources(card).map(v=>v.url===inline?'inline':v.url===blob?'blob':'other');
        const pointed=PC.mediaItemAt(card,selected);
        const state={
          direct,
          inline:PC.directMediaURL(inline)?.url===inline,
          key:await PC.mediaKey(inline)===Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(inline))),
            n=>n.toString(16).padStart(2,'0')).join(''),
          validBlob:await PC.blobToInline(blob)===inline,
          blobReject:!PC.directMediaURL(blob),
          current:selected.currentSrc===inline&&pointed?.url===inline&&pointed.anchor===selected,
          hover:PC.mediaItemAt(card,first)?.url===inline&&PC.mediaItemAt(card,second)?.url===blob
        };
        const single=document.createElement('img');single.src=inline;
        root.append(single);await single.decode();
        if(PC.mediaItemAt(card,single)?.url!==inline)throw Error('Missing unwrapped inline image');
        single.remove();
        const gifBlock=await make(inline,'story-block_type_gif');
        gifBlock.parentNode.dataset.src='/s/stale.gif';
        if(PC.mediaItemAt(card,gifBlock)?.url!==inline)throw Error('Wrong source in GIF wrapper');
        gifBlock.parentNode.remove();
        first.parentElement.hidden=true;second.style.filter='blur(8px)';selected.parentElement.dataset.locked='true';
        await make(pixel);await make(blob,'story-image__content preview');
        const small=await make(inline);small.style.width='2px';
        const inactive=document.createElement('div');inactive.className='story-image__content';
        inactive.innerHTML='<img><img><video preload="none"></video>';
        inactive.children[0].dataset.largeImage=inline;
        inactive.children[1].dataset.lazy=blob;
        inactive.children[2].dataset.source=blob;root.append(inactive);
        state.hidden=PC.mediaSources(card).length;
        return state;
      }finally{URL.revokeObjectURL(blob)}
    });
    assert.deepEqual(result,{direct:['inline','blob'],inline:true,key:true,validBlob:true,blobReject:true,current:true,hover:true,hidden:0});
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS displayed inline and blob images, currentSrc over stale metadata, hover matching, no hidden or inactive local sources');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
