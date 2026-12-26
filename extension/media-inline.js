// Only raster data URLs and object URLs belonging to the current Pikabu
// origin. Hover reads a 96-byte prefix and, for JPEG/AVIF, small metadata
// windows only. Full decoding is deferred until the user asks for a file.
(()=>{
  'use strict';
  const PC=globalThis.PC||={};
  const maxBytes=16*1024*1024,maxChars=4*Math.ceil(maxBytes/3);
  const pattern=/^data:image\/(jpe?g|png|gif|webp|avif);base64,/i;
  const extensions={jpeg:'jpg',png:'png',gif:'gif',webp:'webp',avif:'avif'};
  // GIF87a, 750 x 1000, packed screen descriptor and the first 83 palette
  // bytes of the known error graphic. Dimensions alone are not a signature.
  const signature=Uint8Array.from((
    '474946383761ee02e803c40000fffffffefaf9fef8f7fffdfcfdefedf1a49af6'+
    'c1baf9d6d1e97262fae0ddfdf4f2e13a24fceae8fdfdfdfcfcfcfbfbfbfafafa'+
    'f8f8f8f6f6f6f3f3f3f0f0f0ececede8e8e89b9da2b1b2b784878ec1c3c66c6f'
  ).match(/../g),p=>parseInt(p,16));
  function placeholderBytes(bytes){
    if(bytes instanceof ArrayBuffer)bytes=new Uint8Array(bytes);
    if(!bytes||bytes.length<signature.length)return false;
    for(let i=0;i<signature.length;i++)if(bytes[i]!==signature[i])return false;
    return true;
  }
  const eq=(b,p,s)=>{
    for(let j=0;j<s.length;j++)if(b[p+j]!==s.charCodeAt(j))return false;
    return true;
  };
  const lower=(b,i)=>b[i]+256*b[i+1];
  const upper=(b,i)=>256*b[i]+b[i+1];
  const word=(b,i)=>upper(b,i)*65536+upper(b,i+2);
  const sizeOK=(w,h)=>w>0&&h>0&&(w>1||h>1);

  function windowAt(b,body,offset,size){
    if(!body||offset+size<=b.length)return b.subarray(offset,offset+size);
    const piece=body.slice(Math.floor(offset/3)*4,Math.ceil((offset+size)/3)*4);
    return bytesOf(piece).subarray(offset%3,offset%3+size);
  }
  function jpeg(b,n,body){
    if(!eq(b,0,'\xff\xd8\xff'))return false;
    // Skip EXIF and colour profiles by their declared segment lengths.
    let pos=2,steps=0;
    while(pos+4<=n){
      if(body&&++steps>64)return true;
      const piece=windowAt(b,body,pos,9);
      if(piece[0]!==255)return false;
      const marker=piece[1];
      if(marker===255){pos++;continue}
      if(marker===0xda||marker===0xd9)return false;
      const len=upper(piece,2);
      if(len<2||pos+len+2>n)return false;
      if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker))
        return len>=8&&sizeOK(upper(piece,7),upper(piece,5));
      pos+=len+2;
    }
    return false;
  }
  function webp(b,n){
    if(b.length<30||!eq(b,0,'RIFF')||!eq(b,8,'WEBP')||lower(b,4)+lower(b,6)*65536+8!==n)return false;
    if(eq(b,12,'VP8X'))return sizeOK(1+lower(b,24)+65536*b[26],1+lower(b,27)+65536*b[29]);
    if(eq(b,12,'VP8L')&&b[20]===47)return sizeOK(1+(lower(b,21)&16383),1+((lower(b,22)>>6)|((b[24]&15)<<10)));
    return eq(b,12,'VP8 ')&&eq(b,23,'\x9d\x01\x2a')&&sizeOK(lower(b,26)&16383,lower(b,28)&16383);
  }
  function avif(b,n,body){
    if(!eq(b,4,'ftyp')||word(b,0)<16||word(b,0)>n)return false;
    let brand=false;
    for(let i=8;i+4<=Math.min(b.length,word(b,0));i+=4)
      if(i!==12&&(eq(b,i,'avif')||eq(b,i,'avis'))){brand=true;break}
    if(!brand)return false;
    // Visit only the property boxes, not the intervening encoded pictures.
    // Some AVIFs contain more than one ispe (thumbnail and main image).
    let steps=0;
    function boxes(i,end,depth){
      while(i+8<=end){
        if(body&&++steps>64)return true;
        const part=windowAt(b,body,i,20);
        const len=word(part,0)||end-i;
        if(len<8||i+len>end)return false;
        if(eq(part,4,'ispe')&&len>=20&&sizeOK(word(part,12),word(part,16)))return true;
        if(depth<3&&eq(part,4,['meta','iprp','ipco'][depth])&&
           boxes(i+(depth===0?12:8),i+len,depth+1))return true;
        i+=len;
      }
      return false;
    }
    return boxes(word(b,0),n,0);
  }
  function header(b,type,n,body){
    if(n>maxBytes||placeholderBytes(b))return false;
    switch(type){
      case 'gif':return n>=27&&(eq(b,0,'GIF87a')||eq(b,0,'GIF89a'))&&sizeOK(lower(b,6),lower(b,8));
      case 'png':return n>=45&&eq(b,0,'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR')&&sizeOK(word(b,16),word(b,20));
      case 'jpeg':return n>=32&&jpeg(b,n,body);
      case 'webp':return webp(b,n);
      case 'avif':return avif(b,n,body);
      default:return false;
    }
  }
  function bytesOf(data){
    if(Uint8Array.fromBase64)return Uint8Array.fromBase64(data);
    const decoded=atob(data),bytes=new Uint8Array(decoded.length);
    for(let i=0;i<bytes.length;i++)bytes[i]=decoded.charCodeAt(i);
    return bytes;
  }
  function encode(bytes){
    if(bytes.toBase64)return bytes.toBase64();
    let result='';
    // A multiple of three avoids padding in all but the last chunk.
    for(let i=0;i<bytes.length;i+=24576)result+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));
    return result;
  }
  function parse(raw){
    if(typeof raw!=='string'||raw.length>maxChars+24)return;
    const match=pattern.exec(raw);
    if(!match)return;
    const type=match[1].toLowerCase().replace(/^jpg$/,'jpeg');
    let body=raw.slice(match[0].length);
    if(!body||body.length>maxChars||body.length%4===1)return;
    if(body.length%4){
      if(body.endsWith('='))return;
      body+='='.repeat(4-body.length%4);
    }
    const pad=body.endsWith('==')?2:body.endsWith('=')?1:0,n=body.length/4*3-pad;
    if(!n||n>maxBytes||/[^A-Za-z0-9+/]/.test(body.slice(0,body.length-pad)))return;
    if(pad){
      const last='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.indexOf(body[body.length-pad-1]);
      if(last<0||(last&(pad===2?15:3)))return;
    }
    try{if(!header(bytesOf(body.slice(0,128)),type,n,body))return}
    catch{return}
    return {type,body,url:match[0]==='data:image/'+type+';base64,'&&raw.length===match[0].length+body.length?
      raw:'data:image/'+type+';base64,'+body};
  }
  function inlineImage(raw){
    const value=parse(raw);
    if(value)return {url:value.url,kind:'image'};
  }
  function imageExt(url){
    const type=typeof url==='string'&&pattern.exec(url)?.[1].toLowerCase();
    if(type)return extensions[type==='jpg'?'jpeg':type];
  }
  function blobImage(raw){
    if(typeof raw==='string'&&/^blob:https:\/\/pikabu\.ru\/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(raw))
      return {url:raw,kind:'image'};
  }
  const invalid=()=>new TypeError('Изображение повреждено, слишком велико или недоступно.');
  async function localBlob(url){
    if(!blobImage(url))throw invalid();
    // Blob URLs are local to the page. No ordinary HTTP(S) URL can reach fetch.
    const response=await fetch(url,{mode:'same-origin',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
    const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase().replace(/^image\/jpg$/,'image/jpeg');
    const unspecified=!type||type==='application/octet-stream';
    if(!response.ok||!response.body||(!unspecified&&!/^image\/(?:jpeg|png|gif|webp|avif)$/.test(type))||
        Number(response.headers.get('content-length'))>maxBytes){
      await response.body?.cancel().catch(()=>{});throw invalid();
    }
    const reader=response.body.getReader(),pieces=[];
    let size=0;
    try{
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.byteLength;
        if(size>maxBytes){await reader.cancel();throw invalid()}
        pieces.push(value);
      }
    }finally{reader.releaseLock()}
    const bytes=new Uint8Array(size);
    let offset=0;
    for(const chunk of pieces){bytes.set(chunk,offset);offset+=chunk.length}
    const format=unspecified?Object.keys(extensions).find(t=>header(bytes,t,bytes.length)):type.slice(6);
    if(!format)throw invalid();
    return {bytes,type:format};
  }
  async function verified(url,blobOnly=false){
    const data=blobOnly?null:parse(url);
    const {bytes,type}=data?{bytes:bytesOf(data.body),type:data.type}:await localBlob(url);
    if(!header(bytes,type,bytes.length))throw invalid();
    if(typeof createImageBitmap==='function'){
      const image=await createImageBitmap(new Blob([bytes],{type:'image/'+type}));
      try{if(!sizeOK(image.width,image.height))throw invalid()}
      finally{image.close()}
    }
    return {bytes,type};
  }
  async function readInlineImage(url){return (await verified(url)).bytes}
  async function blobToInline(url){
    const {bytes,type}=await verified(url,true);
    return 'data:image/'+type+';base64,'+encode(bytes);
  }
  Object.assign(PC,{inlineImage,blobImage,imageExt,readInlineImage,placeholderBytes,blobToInline});
})();
