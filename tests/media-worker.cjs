// Run the actual MV3 listener and validators without Chrome, files or a network.
// The only directory functions replaced are IndexedDB lookup and streamed writes.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const photo='https://cs5.pikabu.ru/s/a_lg.jpg';
const clip='https://cs17.pikabu.ru/s/abc_1080x1920_hslp.mp4?quality=hd';
const audio='https://pikabu.ru/s/sound.ogg';
const sender={id:'local-extension',frameId:0,tab:{id:123},url:'https://pikabu.ru/story/demo_456'};
const message={type:'pc-media',id:'456',urls:[photo]};
const files=['media-video.js','media-sources.js','media-directory.js','media-worker.js'].map(name=>
  new vm.Script(fs.readFileSync(path.resolve(__dirname,'..','extension',name),'utf8'),{filename:name}));
function setup(options={}){
  const events={permissions:[],requests:[],downloads:[],fetches:[],writes:[],cancelled:[],storage:[],queries:[],reads:0};
  const timers=new Set();
  const prefs=options.prefs||{};
  const handle={kind:'directory',queryPermission:async access=>{
    events.queries.push(structuredClone(access));return options.grant??'granted';
  }};
  let listen;
  const chrome={
    runtime:{id:sender.id,onMessage:{addListener:fn=>{listen=fn}}},
    storage:{local:{get:async keys=>{events.storage.push([...keys]);return {...prefs}}}},
    permissions:{
      async contains(request){
        events.permissions.push(structuredClone(request));
        return options.permitted??true;
      },
      async request(request){
        events.requests.push(structuredClone(request));
        const granted=options.request?.()??false;
        if(granted)chrome.downloads=api;
        return granted;
      }
    },
    downloads:{async download(data){
      events.downloads.push(structuredClone(data));
      return options.download?options.download(data):events.downloads.length;
    }}
  };
  const api=chrome.downloads;
  if(options.permitted===false)delete chrome.downloads;
  const ctx=vm.createContext({
    chrome,URL,AbortSignal,DOMException,Uint8Array,Blob,PCMediaHistory:options.history,
    setInterval(fn,ms){timers.add(fn);return fn},
    clearInterval(fn){timers.delete(fn)},
    async fetch(url,init){
      events.fetches.push({url,init});
      const {status=200,mime='image/jpeg',empty=false}=options.reply?.(url)||{};
      return {status,headers:new Headers({'Content-Type':mime}),body:empty?null:{
        url,async cancel(){events.cancelled.push(url)}
      }};
    }
  });
  for(const script of files.slice(0,-1))script.runInContext(ctx);
  // Preserve the actual, frozen PCMediaDirectory for all validation.
  ctx.PCMediaDirectory={...ctx.PCMediaDirectory,
    read:async()=>{events.reads++;return options.missing?null:handle},
    async write(dir,parts,stream){
      events.writes.push({same:dir===handle,parts:[...parts],url:stream.url});
      if(options.write)return options.write(stream.url);
    }
  };
  files.at(-1).runInContext(ctx);
  assert.equal(typeof listen,'function');
  function send(patch={},who={}){
    return new Promise((resolve,reject)=>{
      let answered=false;
      const respond=value=>{
        if(answered)return reject(Error('Duplicate worker response'));
        answered=true;resolve(structuredClone(value));
      };
      const pending=listen({...message,mode:prefs.pcMediaMode||'downloads',...patch},{...sender,...who},respond);
      if(!answered&&pending!==true)resolve(undefined);
    });
  }
  return {events,send,timers};
}

test('invalid sender ignored and malformed input rejected before permission or I/O',async()=>{
  const {send,events}=setup();
  for(const who of [
    {id:'other-extension'},{frameId:2},{tab:undefined},{tab:{id:'3'}},{url:'http://pikabu.ru/'},
    {url:'https://pikabu.ru.bad.invalid/'},{url:'https://sub.pikabu.ru/story/item_456'},{url:'https://pikabu.ru@bad.invalid/'}
  ])assert.equal(await send({},who),undefined);
  assert.equal(await send({type:'another-message'}),undefined);
  for(const id of [null,0,456,'','0','01','-2','4/5','4..6','1'.repeat(21)])
    assert.deepEqual(await send({id}),{issue:'invalid'});
  for(const urls of [null,[],[{}],photo,Array(201).fill(photo),['/s/a.jpg'],[photo+'#x'],[photo,'https://evil.invalid/a.jpg'],
    ['https://cs5.pikabu.ru.evil.invalid/a.jpg'],['http://cs5.pikabu.ru/a.jpg'],['https://cs5.pikabu.ru/track.exe'],
    ['https://cs5.pikabu.ru/k.m3u8'],['https://cs5.pikabu.ru/redirect/test.mp4'],['blob:https://pikabu.ru/a.mp4']])
    assert.deepEqual(await send({urls}),{issue:'invalid'});
  assert.equal(events.storage.length+events.requests.length+events.reads+events.fetches.length+events.downloads.length,0);
});

test('video references require a matching post, a real blob, one attachment and its index',async()=>{
  const {events,send}=setup({prefs:{pcMediaMode:'directory'}});
  const ref='pc-video:456:1:320x200:1250:873';
  const video=new Blob(['Not a video'.repeat(10)],{type:'video/webm'});
  const data={urls:[ref],number:1,video};
  for(const patch of [{id:'457'},{urls:[photo]},{urls:[ref,ref]},{number:201},{number:0},{displayed:[photo]}]){
    assert.deepEqual(await send({...data,...patch}),{issue:'invalid'});
  }
  assert.deepEqual(await send({urls:[ref],video}),{issue:'invalid'});
  assert.deepEqual(await send({urls:[ref],number:1}),{issue:'invalid'});
  assert.deepEqual(await send({...data,video:{}}),{issue:'version'});
  assert.equal(events.storage.length,0);
  assert.deepEqual(await send(data),{mode:'directory',total:1,done:0,issue:'file'});
  assert.equal(events.downloads.length+events.requests.length+events.writes.length+events.fetches.length,0);
});

test('recording preflight skips saved videos, does not suppress Shift and checks directory access',async()=>{
  const check={type:'pc-video-check',ref:'pc-video:456:1:320x200:1250:873',probe:new Blob()};
  const prefs={pcMediaMode:'directory'};
  const a=setup({prefs,history:{inspect:async()=>['saved']}});
  assert.deepEqual(await a.send(check),{skipped:1});
  assert.equal(a.events.reads,0);
  assert.deepEqual(await a.send({...check,repeat:true}),{ready:true});
  assert.deepEqual(await setup({prefs,grant:'denied'}).send(check),{issue:'directory'});
  assert.deepEqual(await setup({prefs:{...prefs,enabled:false}}).send(check),{issue:'disabled'});
  assert.deepEqual(await a.send({...check,id:'404'}),{issue:'invalid'});
  assert.deepEqual(await a.send({...check,probe:{}}),{issue:'version'});
});

test('only a second Pikabu image may be used for a displayed alternative',async()=>{
  const {send,events}=setup({prefs:{pcMediaMode:'directory'}});
  for(const displayed of [1,{},[],[photo],['file:///C:/test.png'],[audio],[clip],['https://bad.invalid/x.png'],[null,null]])
    assert.deepEqual(await send({displayed}),{issue:'invalid'});
  assert.deepEqual(await send({urls:[clip],displayed:[photo]}),{issue:'invalid'});
  assert.equal(events.storage.length+events.requests.length+events.fetches.length+events.reads,0);
  const blocked=setup({prefs:{pcMediaMode:'directory'},reply:()=>({status:403})});
  assert.equal((await blocked.send({displayed:['https://cs5.pikabu.ru/s/a.jpg']})).issue,'blocked');
  assert.deepEqual(blocked.events.fetches.map(r=>r.url),[photo]);
});

test('disabled state, Windows folder validation and refusal stop before the first file',async()=>{
  assert.deepEqual(await setup({prefs:{enabled:false}}).send(),{issue:'disabled'});
  for(const pcMediaFolder of ['..','sub/./other','D:\\Archive','NUL','aux.png','/abs','a//b','bad?path','A'.repeat(121)]){
    const {events,send}=setup({prefs:{pcMediaFolder}});
    assert.deepEqual(await send(),{issue:'path'});
    assert.deepEqual(events.permissions,[]);assert.deepEqual(events.downloads,[]);
  }
  for(const request of [()=>false,()=>{throw Error('refused')}]){
    const {events,send}=setup({permitted:false,request});
    assert.deepEqual(await send(),{issue:'permission'});
    assert.deepEqual(events.requests,[{permissions:['downloads']}]);
    assert.deepEqual(events.downloads,[]);assert.deepEqual(events.fetches,[]);
  }
});

test('download grant, deduplication, deterministic file order and conflict handling',async()=>{
  const {send,events}=setup({prefs:{pcMediaFolder:'Архив\\Фото'},permitted:false,request:()=>true});
  assert.deepEqual(await send({urls:[photo,clip,photo,audio]}),{mode:'downloads',total:3,done:3});
  assert.deepEqual(events.requests,[{permissions:['downloads']}]);
  assert.deepEqual(events.downloads,[photo,clip,audio].map((url,i)=>({
    url,filename:'Архив/Фото/pikabu-456-00'+(i+1)+'.'+['jpg','mp4','ogg'][i],
    conflictAction:'uniquify',saveAs:false
  })));
  assert.equal(events.fetches.length+events.reads,0);
  const partial=setup({prefs:{mediaByPost:false},download:args=>args.url===clip?undefined:7});
  assert.deepEqual(await partial.send({urls:[photo,clip,audio]}),{mode:'downloads',total:3,done:2,issue:'file'});
  assert.equal(partial.events.downloads[2].filename,'PikaClean/pikabu-456-003.ogg');
  assert.deepEqual(partial.events.requests,[]);
});

test('individual download keeps the attachment number in optional post subfolders in both destinations',async()=>{
  for(const mode of ['downloads','directory']){
    const {events,send}=setup({prefs:{pcMediaMode:mode,mediaByPost:true},reply:()=>({mime:'video/mp4'})});
    for(const number of [1,3,200]){
      assert.deepEqual(await send({id:'123',urls:[clip],number}),{mode,total:1,done:1});
      const name='pikabu-123-'+String(number).padStart(3,'0')+'.mp4';
      if(mode==='downloads')assert.equal(events.downloads.at(-1).filename,'PikaClean/Пост 123/'+name);
      else assert.deepEqual(events.writes.at(-1).parts,['Пост 123',name]);
    }
    assert.deepEqual(await send({id:'123',urls:[clip]}),{mode,total:1,done:1});
    if(mode==='downloads')assert.equal(events.downloads.at(-1).filename,'PikaClean/Пост 123/pikabu-123-001.mp4');
    else assert.deepEqual(events.writes.at(-1).parts,['Пост 123','pikabu-123-001.mp4']);
  }
});

test('reject invalid attachment numbers and numbered batches before permission or I/O',async()=>{
  for(const mode of ['downloads','directory']){
    const {events,send}=setup({prefs:{pcMediaMode:mode},permitted:false});
    for(const number of [undefined,null,0,-1,201,2.5,NaN,Infinity,'3',true,{},[1]])
      assert.deepEqual(await send({number}),{issue:'invalid'});
    for(const urls of [[photo,clip],[photo,photo]])
      assert.deepEqual(await send({number:3,urls}),{issue:'invalid'});
    assert.equal(events.storage.length+events.requests.length+events.reads+events.fetches.length+events.downloads.length,0);
  }
});

test('a stale tab cannot silently select another destination',async()=>{
  for(const [mode,stored] of [['directory','downloads'],['downloads','directory']]){
    const {events,send}=setup({prefs:{pcMediaMode:stored}});
    assert.deepEqual(await send({mode}),{issue:'changed'});
    assert.equal(events.downloads.length+events.fetches.length+events.writes.length,0);
  }
});

test('duplicate in-flight submission and fourth concurrent post are refused, lock released afterwards',async()=>{
  let finish;
  const gate=new Promise(resolve=>{finish=resolve});
  const {send,events}=setup({download:()=>gate});
  const active=['41','42','43'].map(id=>send({id,urls:['https://cs5.pikabu.ru/s/'+id+'.jpg']}));
  assert.deepEqual(await send({id:'41'}),{issue:'busy'});
  assert.deepEqual(await send({id:'44'}),{issue:'busy'});
  finish(1);
  for(const result of await Promise.all(active))assert.equal(result.done,1);
  assert.equal((await send({id:'41'})).done,1);
  assert.equal(events.downloads.length,4);
});

const prefs={pcMediaMode:'directory',pcMediaFolder:'ignored'};
test('one transfer across posts despite different query tokens, unrelated attachments proceed',async()=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve});
  const {send,events}=setup({download:({url})=>url===photo?gate:3});
  const first=send();
  const other=await send({id:'765',urls:[photo+'?token=2',clip]});
  assert.deepEqual(other,{mode:'downloads',total:2,done:1,pending:1});
  assert.equal(events.downloads.at(-1).filename,'PikaClean/pikabu-765-002.mp4');
  release(2);assert.equal((await first).done,1);
  assert.equal(events.downloads.length,2);
});

test('a failed directory write stays retryable, successful writes are skipped, incognito ignores marks',async()=>{
  const saved=new Set(),history={
    inspect:async urls=>urls.map(url=>saved.has(url)?'saved':''),
    completed:async url=>saved.add(url)
  };
  let fail=true;
  const {events,send}=setup({prefs,history,reply:url=>({mime:url===clip?'video/mp4':'image/jpeg'}),
    write:url=>{if(url===clip&&fail)throw new Error('incomplete')}});
  const batch={urls:[photo,clip]};
  assert.deepEqual(await send(batch),{mode:'directory',total:2,done:1,issue:'file'});
  assert.deepEqual([...saved],[photo]);
  fail=false;
  assert.deepEqual(await send(batch),{mode:'directory',total:2,done:1,skipped:1});
  assert.equal(events.writes.at(-1).parts.at(-1),'pikabu-456-002.mp4');
  assert.deepEqual(await send(batch),{mode:'directory',total:2,done:0,skipped:2});
  assert.equal(events.writes.length,3);
  assert.equal((await send({...batch,repeat:true})).done,2);
  const privateURL='https://cs5.pikabu.ru/s/private.png';
  assert.equal((await send({urls:[photo,privateURL]},{tab:{id:99,incognito:true}})).done,2);
  assert.deepEqual([...saved],[photo,clip]);
});
test('custom directory requires a handle, write access and host permission with no fallback',async()=>{
  for(const [options,issue] of [[{missing:true},'directory'],[{grant:'prompt'},'directory'],
    [{grant:'denied'},'directory'],[{permitted:false},'host']]){
    const {send,events,timers}=setup({...options,prefs});
    assert.deepEqual(await send(),{issue});
    assert.equal(events.fetches.length+events.downloads.length+events.requests.length+timers.size,0);
    if(issue==='host')assert.deepEqual(events.permissions,[{origins:['https://*.pikabu.ru/*']}]);
  }
});

test('directory mode streams only matching media and rejects HTML, SVG, missing body and wrong MIME',async()=>{
  const good=setup({prefs,reply:url=>({mime:url===clip?'video/mp4':url===audio?'audio/ogg':'image/jpeg; charset=binary'})});
  assert.deepEqual(await good.send({urls:[photo,clip,photo,audio]}),{mode:'directory',total:3,done:3});
  assert.deepEqual(good.events.queries,[{mode:'readwrite'}]);
  assert.deepEqual(good.events.writes,[photo,clip,audio].map((url,i)=>({same:true,url,
    parts:['pikabu-456-00'+(i+1)+'.'+['jpg','mp4','ogg'][i]]})));
  assert.equal(good.events.downloads.length+good.events.requests.length+good.timers.size,0);
  for(const {init} of good.events.fetches){
    assert.equal(init.redirect,'error');assert.equal(init.referrerPolicy,'no-referrer');
    assert.equal(init.cache,'no-store');assert.ok(init.signal instanceof AbortSignal);
  }
  for(const bad of [{mime:'text/html; charset=UTF-8'},{mime:'IMAGE/SVG+XML'},{mime:'audio/mpeg'},{mime:''},{empty:true},{status:404}]){
    const {send,events,timers}=setup({prefs:{...prefs,mediaByPost:false},
      reply:url=>url===photo?bad:{mime:'video/mp4'}});
    assert.deepEqual(await send({urls:[photo,clip]}),{mode:'directory',total:2,done:1,issue:'file'});
    assert.deepEqual(events.writes,[{same:true,url:clip,parts:['pikabu-456-002.mp4']}]);
    assert.deepEqual(events.cancelled,bad.empty?[]:[photo]);assert.equal(timers.size,0);
  }
});

test('directory stops on HTTP 401/403/429 or revoked access and preserves earlier success',async()=>{
  for(const status of [401,403,429]){
    const {send,events,timers}=setup({prefs,reply:url=>url===clip?{status,mime:'text/html'}:{}});
    assert.deepEqual(await send({urls:[photo,clip,audio]}),{mode:'directory',total:3,done:1,issue:'blocked'});
    assert.deepEqual(events.fetches.map(r=>r.url),[photo,clip]);
    assert.deepEqual(events.cancelled,[clip]);assert.equal(events.writes.length,1);assert.equal(timers.size,0);
  }
  const revoked=setup({prefs,write(){throw new DOMException('Permission revoked','NotAllowedError')}});
  assert.deepEqual(await revoked.send({urls:[photo,clip]}),{mode:'directory',total:2,done:0,issue:'directory'});
  assert.equal(revoked.events.fetches.length,1);assert.equal(revoked.timers.size,0);
});
