// No site scripts, remote assets, real user profile or network requests.
// The GIF and AVIF fixtures are tiny, single-colour synthetic rasters.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch,ext}=require('./harness.cjs');
require('../extension/media-inline.js');
const gif='data:image/gif;base64,R0lGODlhAgACAIAAAExpcRgyRiH5BAUAAAAALAAAAAACAAIAAAICjFMAOw==';
const avif='data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAACEAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAApbWRhdBIACgc4ADaQENBpMhQZQmMEwAA0AACQQMkcYUWwf6I3BA==';
const pixelAvif='data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAACEAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAApbWRhdBIACgc4AAaQENBpMhQZQmMEwAA0AACQQMkcYUWwf6I3BA==';
const pixel='data:image/gif;base64,R0lGODlhAQABAIAAAExpcRgyRiH5BAUAAAAALAAAAAABAAEAAAICTAEAOw==';
const prefix='R0lGODdh7gLoA8QAAP////76+f749//9/P3v7fGkmvbBuvnW0elyYvrg3f308uE6JPzq6P39/fz8/Pv7+/r6+vj4+Pb29vPz8/Dw8Ozs7ejo6JudorGyt4SHjsHDxmxv';
const placeholder='data:image/gif;base64,'+prefix;
const objectURL='blob:https://pikabu.ru/12345678-9abc-4def-b123-123456789abc';

(async()=>{
  const header=Buffer.from(prefix,'base64');
  assert.equal(header.length,96);
  assert.equal(PC.placeholderBytes(header),true);
  assert.equal(PC.placeholderBytes(header.subarray(0,95)),false);
  header[71]^=1;
  assert.equal(PC.placeholderBytes(header),false,'Do not reject ordinary GIFs with the same dimensions');
  assert.deepEqual(PC.inlineImage(gif.replace('image/gif','IMAGE/GIF').slice(0,-2)),{url:gif,kind:'image'});
  assert.equal(PC.imageExt(gif),'gif');
  assert.deepEqual(PC.blobImage(objectURL),{url:objectURL,kind:'image'});
  for(const raw of [objectURL+'#x',objectURL+'?x',objectURL.replace('pikabu.ru','pikabu.ru.evil.test'),
    objectURL.replace('https:','http:'),'blob:null/123','blob:https://pikabu.ru/../a'])assert.equal(PC.blobImage(raw),undefined);
  for(const raw of [pixel,placeholder,gif.replace('gif','svg+xml'),gif.replace('gif','png'),gif.replace('gif','webp'),gif.replace('gif','jpeg'),
    gif.replace('base64,','charset=UTF-8;base64,'),gif.slice(0,-3)+'x==',gif.slice(0,-8)+'@/?#==',gif+'A',
    'data:image/gif;base64,PHN2Zy8+',null,42,'','https://pikabu.ru/demo.gif']){
    assert.equal(PC.inlineImage(raw),undefined);
    await assert.rejects(PC.readInlineImage(raw));
  }
  const cap=16*1024*1024;
  const bytes=Buffer.alloc(cap+1);
  Buffer.from(gif.split(',')[1],'base64').copy(bytes);
  const old=global.atob;
  let maxRead=0;
  try{
    global.atob=value=>{maxRead=Math.max(maxRead,value.length);return old(value)};
    assert.ok(PC.inlineImage('data:image/gif;base64,'+bytes.subarray(0,cap).toString('base64')));
    assert.equal(PC.inlineImage('data:image/gif;base64,'+bytes.toString('base64')),undefined);
    assert.ok(maxRead<=128);
  }finally{global.atob=old}
  console.log('PASS 96-byte placeholder signature, palette distinction, URL types, strict syntax, 16 MiB limit and bounded prefix reads');

  const {ctx,page,unexpected,errors}=await launch();
  try{
    // An inert locally fulfilled document gives object URLs their real origin.
    const dest='https://pikabu.ru/inline-fixture';
    await page.route(dest,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><title>Fixture</title>'}));
    await page.goto(dest);
    await page.addScriptTag({path:path.join(ext,'media-inline.js')});
    const result=await page.evaluate(async({gif,avif,pixel,pixelAvif,placeholder})=>{
      const canvas=document.createElement('canvas');
      const raster=(type,n)=>{
        canvas.width=n;canvas.height=n;
        const c=canvas.getContext('2d');c.fillStyle='#267862';c.fillRect(0,0,n,n);
        return canvas.toDataURL('image/'+type);
      };
      const rejected=async fn=>{try{await fn();return false}catch{return true}};
      const types=['png','jpeg','webp'],out=[];
      const fetchBlob=window.fetch.bind(window);
      let reads=0;
      window.fetch=(url,options)=>{
        if(!url.startsWith('blob:https://pikabu.ru/'))throw Error('Non-local fetch');
        reads++;return fetchBlob(url,options);
      };
      for(const src of [...types.map(t=>raster(t,20)),gif,avif]){
        const before=reads;
        const inline=PC.inlineImage(src);
        if(!inline||inline.url!==src)throw new Error('Rejected '+src.slice(0,30));
        const data=await PC.readInlineImage(src);
        const object=URL.createObjectURL(new Blob([data],{type:src.slice(5,src.indexOf(';'))}));
        try{
          if(PC.blobImage(object)?.url!==object)throw new Error('Unrecognized object URL');
          const canonical=await PC.blobToInline(object);
          if(canonical!==src||reads!==before+1)throw new Error('Object URL roundtrip changed data or read twice');
          const back=await PC.readInlineImage(object);
          if(data.length!==back.length||!data.every((v,i)=>v===back[i]))throw new Error('Bytes changed');
        }finally{URL.revokeObjectURL(object)}
        out.push(PC.imageExt(src));
      }
      const jpeg=raster('jpeg',64);
      if(PC.inlineImage(jpeg.replace('image/jpeg','image/jpg'))?.url!==jpeg)throw Error('JPEG alias rejected');
      for(const type of ['','application/octet-stream','image/jpg']){
        const object=URL.createObjectURL(new Blob([await PC.readInlineImage(jpeg)],{type}));
        try{if(await PC.blobToInline(object)!==jpeg)throw Error('Missing JPEG signature')}
        finally{URL.revokeObjectURL(object)}
      }
      for(const x of [pixel,pixelAvif,placeholder,...types.map(t=>raster(t,1))]){
        if(PC.inlineImage(x))throw Error('Pixel offered on hover '+x.slice(0,30));
        if(!await rejected(()=>PC.readInlineImage(x)))throw Error('Accepted pixel '+x.slice(0,30));
      }
      for(const [src,type] of [[gif,'image/webp'],[gif,'image/svg+xml'],[pixel,'image/gif'],[placeholder,'image/gif']]){
        const buf=Uint8Array.from(atob(src.split(',')[1]),ch=>ch.charCodeAt(0));
        const object=URL.createObjectURL(new Blob([buf],{type}));
        try{if(!await rejected(()=>PC.blobToInline(object)))throw new Error('Accepted invalid object URL')}
        finally{URL.revokeObjectURL(object)}
      }
      const wrong=new Blob([new Uint8Array(16*1024*1024+1)],{type:'image/png'});
      const large=URL.createObjectURL(wrong);
      try{if(!await rejected(()=>PC.blobToInline(large)))throw new Error('Oversize blob accepted')}
      finally{URL.revokeObjectURL(large)}
      return out;
    },{gif,avif,pixel,pixelAvif,placeholder});
    assert.deepEqual(result,['png','jpg','webp','gif','avif']);
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
    console.log('PASS five decoded formats, exact bytes and MIME from a single blob read, all 1x1 rasters and unsafe blobs rejected');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
