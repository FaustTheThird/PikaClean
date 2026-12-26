// Isolated offscreen loader. All responses and the remux worker are synthetic.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const path=require('node:path');
const fs=require('node:fs');
const modules=['media-segment-url.js','media-hls.js','media-segments.js'].map(filename=>
  new vm.Script(fs.readFileSync(path.resolve(__dirname,'../extension',filename),'utf8'),{filename}));
const base='https://cs22.pikabu.ru/s/demo/';
const file=new Blob(['synthetic output'],{type:'video/mp4'});
const playlist=(...urls)=>'#EXTM3U\n#EXT-X-TARGETDURATION:1\n'+urls.map(u=>'#EXTINF:1,\n'+u+'\n').join('')+'#EXT-X-ENDLIST';
const many=Array.from({length:10},(_,i)=>i+'.ts');
const one=playlist('one.ts');
const master='#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="sound",DEFAULT=YES,URI="sound.m3u8"\n'+
  '#EXT-X-STREAM-INF:BANDWIDTH=2500,AUDIO="sound",CODECS="avc1.640028,mp4a.40.2"\nmain.m3u8';
const blockedUntilAbort=signal=>new Promise((resolve,reject)=>{
  signal.throwIfAborted();
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
});
function setup(manifest,respond,remux=worker=>worker.onmessage({data:{file}})){
  const events={calls:[],progress:[],messages:[],started:0,stopped:0,active:0,peak:0,aborted:[],finished:[]};
  const controller=new AbortController();
  class Worker{
    constructor(name){assert.equal(name,'media-remux.js');events.started++}
    postMessage(data){
      events.messages.push(data);
      queueMicrotask(()=>remux(this,controller));
    }
    terminate(){events.stopped++}
  }
  async function fetch(url,options){
    const name=url.startsWith(base)?url.slice(base.length):url;
    const {signal,headers,redirect,referrerPolicy,cache}=options;
    events.calls.push({name,range:headers.Range,redirect,referrerPolicy,cache});
    events.peak=Math.max(events.peak,++events.active);
    try{
      signal.throwIfAborted();
      const response=name==='list.m3u8'?manifest:await respond(name,signal);
      events.finished.push(name);
      return response instanceof Response?response:new Response(response);
    }catch(error){
      if(signal.aborted)events.aborted.push(name);
      throw error;
    }finally{events.active--}
  }
  const ctx=vm.createContext({Worker,fetch,AbortController,AbortSignal,URL,Blob,TextDecoder,setTimeout,clearTimeout});
  for(const script of modules)script.runInContext(ctx);
  const run=(duration=1,url=base+'list.m3u8')=>ctx.PC.assembleSegments({url,duration},
    item=>events.progress.push({...item}),controller.signal);
  return {run,controller,events,PC:ctx.PC};
}
const names=job=>job.events.calls.map(c=>c.name);
async function fails(job,message,duration=1,url){
  await assert.rejects(job.run(duration,url),{message});
  assert.equal(job.events.started,0,'no partial data may reach the remux worker');
}

test('only HTTPS Pikabu playlists are accepted and media query signatures are preserved',async()=>{
  const {PC}=setup();
  assert.equal(PC.segmentURL('../a.ts?sig=X%2BY+Z&exp=123',base),'https://cs22.pikabu.ru/s/a.ts?sig=X%2BY+Z&exp=123');
  assert.equal(PC.isPlaylist(base+'index.MPD?sig=ok'),true);
  for(const bad of ['https://pikabu.ru.example.test/a.m3u8','https://pikabu.ru@evil.test/a.m3u8',
    'https://name@cs2.pikabu.ru/a.m3u8','https://pikabu.ru:9000/a.m3u8','http://pikabu.ru/a.m3u8',
    base+'%2fother.m3u8',base+'%255Cfile.m3u8',base+'ad/a.m3u8',base+'a.m3u8?redirect_url=other',
    base+'plain.mp4',base+'file.ts?x=a.m3u8',base+'a.m3u8#fragment','blob:https://pikabu.ru/id']){
    const job=setup();
    await fails(job,'unsupported',1,bad);
    assert.deepEqual(names(job),[]);
  }
});

test('four concurrent lanes, independent completion order, stable video/audio order and progress',async()=>{
  const release=Promise.withResolvers();
  const job=setup(master,async name=>{
    if(name==='main.m3u8')return playlist('v1.m4s?sig=ok','v2.m4s','v3.m4s','v4.m4s')
      .replace('#EXTINF:1,','#EXT-X-MAP:URI="vi.mp4"\n#EXTINF:1,');
    if(name==='sound.m3u8')return playlist('a1.aac','a2.aac','a3.aac','a4.aac');
    // Keep the first response pending until all other requests were issued.
    if(name==='vi.mp4')await release.promise;
    if(name==='a4.aac')release.resolve();
    return name.slice(0,2);
  });
  assert.equal(await job.run(4),file);
  const e=job.events;
  assert.equal(e.peak,4);
  assert.equal(e.active,0);
  assert.deepEqual(names(job),['list.m3u8','main.m3u8','sound.m3u8','vi.mp4','v1.m4s?sig=ok',
    'v2.m4s','v3.m4s','v4.m4s','a1.aac','a2.aac','a3.aac','a4.aac']);
  assert.ok(e.finished.indexOf('v2.m4s')<e.finished.indexOf('vi.mp4'));
  assert.ok(e.calls.every(c=>c.redirect==='error'&&c.referrerPolicy==='no-referrer'&&c.cache==='no-store'));
  assert.deepEqual(e.progress.map(p=>p.done),[0,1,2,3,4,5,6,7,8,9]);
  assert.deepEqual(e.progress.at(-1),{done:9,total:9,used:18});
  assert.equal(e.messages.length,1);
  const [{video,audio,duration,audioDuration}]=e.messages;
  assert.equal(await video.text(),'viv1v2v3v4');
  assert.equal(await audio.text(),'a1a2a3a4');
  assert.equal(duration,4);assert.equal(audioDuration,4);
  assert.equal(e.stopped,1);
});

test('muxed audio declared in master is required by remux, 502 retries exactly once',async()=>{
  let attempts=0;
  const job=setup('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800,CODECS="avc1.4d401f,mp4a.40.2"\nv.m3u8',
    name=>name==='v.m3u8'?one:++attempts===1?new Response('temporary',{status:502}):'valid');
  assert.equal(await job.run(),file);
  assert.deepEqual(names(job),['list.m3u8','v.m3u8','one.ts','one.ts']);
  assert.equal(job.events.messages[0].expectAudio,true);
  assert.equal(job.events.messages[0].audio,null);
  assert.equal(await job.events.messages[0].video.text(),'valid');
  assert.deepEqual(job.events.progress.at(-1),{done:1,total:1,used:5});
  const unavailable=setup(one,()=>new Response('still unavailable',{status:502}));
  await fails(unavailable,'network');
  assert.deepEqual(names(unavailable),['list.m3u8','one.ts','one.ts']);
});

test('range requests require a matching 206, Content-Range and exact byte count',async()=>{
  const body=playlist('asset.mp4').replace('asset.mp4','#EXT-X-BYTERANGE:4@8\nasset.mp4');
  function response(status,range,data='abcd'){
    return new Response(data,{status,headers:range?{'Content-Range':range}:{}});
  }
  const job=setup(body,()=>response(206,'bytes 8-11/16'));
  assert.equal(await job.run(),file);
  assert.equal(job.events.calls[1].range,'bytes=8-11');
  assert.equal(await job.events.messages[0].video.text(),'abcd');
  for(const [status,header,bytes] of [[200,'bytes 8-11/16'],[206],[206,'bytes 7-10/16'],[206,'bytes 8-12/16'],
    [206,'bytes 8-11/11'],[206,'bytes 8-11/16','abc'],[206,'bytes 8-11/16','abcde'],[416]]){
    await fails(setup(body,()=>response(status,header,bytes)),'network');
  }
  await fails(setup(one,()=>response(206,'bytes 0-3/4')),'network');
});

test('protected manifests never trigger a key request, protected data never reaches remux',async()=>{
  for(const marker of ['#EXT-X-KEY:METHOD=AES-128,URI="key.bin"','#EXT-X-SESSION-KEY:METHOD=SAMPLE-AES,URI="key.bin"']){
    const job=setup(one.replace('#EXTINF:1,',marker+'\n#EXTINF:1,'));
    await fails(job,'protected');
    assert.deepEqual(names(job),['list.m3u8']);
  }
  const job=setup(playlist('init.mp4'),()=>Buffer.from('00000008667479700000000870737368','hex'));
  await fails(job,'protected');
  assert.deepEqual(names(job),['list.m3u8','init.mp4']);
});

test('preflight rejects bad part URLs, unsupported paths and inconsistent durations before fetching parts',async()=>{
  for(const bad of ['https://other.invalid/file.ts','../analytics/part.m4s','index.html','script.js','test.ts?url=outside']){
    const job=setup(playlist('ok.ts',bad));
    await fails(job,'unsupported',2);
    assert.deepEqual(names(job),['list.m3u8']);
  }
  const mismatched=setup(master,name=>name==='main.m3u8'?one:playlist('a1.m4s','a2.m4s'));
  await fails(mismatched,'unsupported');
  assert.deepEqual(names(mismatched),['list.m3u8','main.m3u8','sound.m3u8']);
  const truncated=setup(one);
  await fails(truncated,'unsupported',10);
  assert.deepEqual(names(truncated),['list.m3u8']);
});

test('401/403/429 are terminal, abort siblings and leave remaining parts unscheduled',async()=>{
  for(const status of [401,403,429]){
    const cleanup=Promise.withResolvers();
    const refused=new Response(new ReadableStream({cancel:()=>cleanup.promise}),{status});
    const job=setup(playlist(...many),(name,signal)=>name==='0.ts'?refused:blockedUntilAbort(signal));
    await fails(job,'blocked',10);
    cleanup.resolve();
    assert.deepEqual(names(job),['list.m3u8',...many.slice(0,4)]);
    assert.deepEqual(job.events.aborted.sort(),many.slice(1,4));
    assert.equal(job.events.active,0);
    const manifest=setup(new Response('denied',{status}));
    await fails(manifest,'blocked');
    assert.deepEqual(names(manifest),['list.m3u8']);
  }
});

test('user abort before start, during downloads and during remux returns no file',async()=>{
  const idle=setup(one);
  idle.controller.abort(Error('cancelled'));
  await fails(idle,'cancelled');
  assert.deepEqual(names(idle),[]);
  const ready=Promise.withResolvers();
  const active=setup(playlist(...many),(name,signal)=>{
    if(name==='3.ts')ready.resolve();
    return blockedUntilAbort(signal);
  });
  const result=active.run(10);
  await ready.promise;
  active.controller.abort();
  await assert.rejects(result,err=>err.name==='AbortError'||err.message==='cancelled');
  assert.deepEqual(active.events.aborted.sort(),many.slice(0,4));
  assert.equal(active.events.started,0);
  assert.deepEqual(names(active),['list.m3u8',...many.slice(0,4)]);
  const joining=setup(one,()=>'ok',(_,controller)=>controller.abort());
  await assert.rejects(joining.run(),{message:'cancelled'});
  assert.equal(joining.events.stopped,1);
});

test('unavailable, substituted, oversized and truncated data cannot produce a partial file',async()=>{
  for(const response of [new Response('missing',{status:404}),new Response(null,{status:302}),
    new Response(''),new Response('data',{headers:{'Content-Type':'text/html'}}),
    new Response('  <html>denied'),new Response('GIF89a'),new Response('abc',{headers:{'Content-Length':'4'}})]){
    const job=setup(playlist('good.ts','bad.ts'),name=>name==='good.ts'?'ok':response);
    await fails(job,'network',2);
    assert.deepEqual(names(job),['list.m3u8','good.ts','bad.ts']);
  }
  await fails(setup(one,()=>new Response('data',{headers:{'Content-Length':String(1024**3+1)}})),'size');
  await fails(setup(new Response(one,{headers:{'Content-Length':String(2*1024**2+1)}})),'size');
});

test('remux error, invalid result and crash stop the worker and return no file',async()=>{
  for(const [remux,message] of [[w=>w.onerror(),'unsupported'],[w=>w.onmessage({data:{file:'wrong'}}),'unsupported'],
    [w=>w.onmessage({data:{file:new Blob([],{type:'video/mp4'})}}),'unsupported'],
    [w=>w.onmessage({data:{file:new Blob(['png'],{type:'image/png'})}}),'unsupported'],
    [w=>w.onmessage({data:{error:'size'}}),'size']]){
    const job=setup(one,()=>'data',remux);
    await assert.rejects(job.run(),{message});
    assert.equal(job.events.started,1);
    assert.equal(job.events.stopped,1);
  }
});
