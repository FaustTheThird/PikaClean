// No site code. Local canvas video → WebM object URL or MSE → actual
// HTMLVideoElement.captureStream and MediaRecorder in disposable Chromium.
const {launch,ext}=require('./harness.cjs');
const assert=require('node:assert/strict');
(async()=>{
  const {ctx,page,unexpected,errors}=await launch();try{
  const path='https://pikabu.ru/fixture';
  await page.route(path,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><body><article class="story" data-story-id="123"><video playsinline></video></article></body>'}));
  await page.goto(path);
  await page.addScriptTag({path:require('node:path').join(ext,'media-record.js')});
  await page.evaluate(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    const event=window.eventFor=(o,k)=>new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Timeout waiting for '+k)),4000);
      o.addEventListener(k,()=>{clearTimeout(timer);resolve()},{once:true});
    });
    async function draw(black,audio=false){
      const canvas=document.createElement('canvas');canvas.width=240;canvas.height=144;
      const g=canvas.getContext('2d');
      const stream=canvas.captureStream(24);
      let context;
      if(audio){
        // An entirely silent test track. No sound output or hardware input.
        context=new AudioContext();await context.resume();
        const destination=context.createMediaStreamDestination();
        const source=context.createConstantSource();
        source.offset.value=0;source.connect(destination);source.start();
        stream.addTrack(destination.stream.getAudioTracks()[0]);
      }
      const rec=new MediaRecorder(stream,{mimeType:audio?'video/webm;codecs=vp8,opus':'video/webm;codecs=vp8'}),chunks=[];
      rec.ondataavailable=ev=>chunks.push(ev.data);
      const frame=i=>{
        g.fillStyle=black?'black':'hsl('+i*5+'deg 90% 60%)';g.fillRect(0,0,canvas.width,canvas.height);
        if(!black){g.fillStyle='white';g.fillRect(5+i*4,50,45,34)}
      };
      frame(0);rec.start();
      for(let i=0;i<32;i++){frame(i);await wait(42)}
      const stopped=event(rec,'stop');rec.stop();await stopped;
      stream.getTracks().forEach(t=>t.stop());
      await context?.close();
      return new Blob(chunks,{type:rec.mimeType});
    }
    const [clip,black,withAudio]=await Promise.all([draw(false),draw(true),draw(false,true)]);
    const v=window.player=document.querySelector('video');
    v.muted=true;v.volume=.24;
    window.url=URL.createObjectURL(clip);window.other=URL.createObjectURL(black);
    window.seek=async time=>{v.currentTime=time;await event(v,'seeked')};
    window.prepare=async(source=url)=>{
      v.pause();v.loop=false;v.playbackRate=1;
      const loaded=event(v,'loadeddata');
      if(source==='mse'){
        const media=new MediaSource();
        const open=event(media,'sourceopen');
        v.src=URL.createObjectURL(media);await open;
        const buffer=media.addSourceBuffer(withAudio.type);
        const update=event(buffer,'updateend');
        buffer.appendBuffer(await withAudio.arrayBuffer());await update;media.endOfStream();
      }else v.src=source;
      await loaded;
      if(!Number.isFinite(v.duration))await seek(1e8);
      await seek(.28);v.loop=true;v.playbackRate=1.25;
      return [v.duration,v.seekable.length?v.seekable.start(0):null];
    };
    window.statusOf=()=>[v.paused,v.loop,v.playbackRate,v.volume,v.muted,v.currentTime];
    window.result=async()=>{
      const values=[];
      const blob=await PC.recordVideo(v,{onProgress:(elapsed,total)=>values.push([elapsed,total])});
      const test=document.createElement('video');test.muted=true;
      const data=event(test,'loadeddata');test.src=URL.createObjectURL(blob);await data;
      const tracks=test.captureStream();
      const props=[blob.type,blob.size,test.duration,test.videoWidth,test.videoHeight,v.duration,tracks.getAudioTracks().length];
      for(const track of tracks.getTracks())track.stop();
      URL.revokeObjectURL(test.src);
      return {props,values,status:statusOf()};
    };
  });
  for(const kind of ['file','mse']){
    const row=await page.evaluate(async kind=>{
      await prepare(kind==='mse'?'mse':url);
      const old=statusOf();
      const output=await result();
      return {old,...output};
    },kind);
    const [mime,bytes,duration,width,height,total,audio]=row.props;
    assert.equal(mime,'video/webm');assert.ok(bytes>128);
    assert.deepEqual([width,height],[240,144]);
    assert.equal(audio,kind==='mse'?1:0);
    assert.ok(Math.abs(duration-total)<.45,[duration,total].join(' vs '));
    assert.deepEqual(row.status,row.old);
    assert.deepEqual(row.values[0],[0,total]);
    assert.deepEqual(row.values.at(-1),[total,total]);
    assert.ok(row.values.length>=3&&row.values.every(([n,t],i)=>n>=0&&n<=t&&t===total&&(!i||n>=row.values[i-1][0])));
    console.log('PASS '+kind+' → '+mime+' '+bytes+' bytes, duration '+duration.toFixed(2)+'s, progress and initial paused state restored');
  }
  const playing=await page.evaluate(async()=>{
    await prepare();await player.play();
    const before=statusOf();await PC.recordVideo(player);
    const after=statusOf();player.pause();
    return {before,after};
  });
  assert.equal(playing.before[0],false);
  assert.deepEqual(playing.after.slice(0,5),playing.before.slice(0,5));
  assert.ok(Math.abs(playing.after[5]-playing.before[5])<.15);
  console.log('PASS playing video resumes at original time, rate, loop, volume and mute unchanged');
  const preflight=await page.evaluate(async()=>{
    const reject=async fn=>{try{await fn();return ''}catch(e){return e.name+': '+e.message}};
    const blank=document.createElement('video');document.body.append(blank);
    const before=await reject(()=>PC.recordVideo(blank));blank.remove();
    await prepare();
    const original=statusOf(),v=player;
    const c=new AbortController();c.abort();
    const cancelled=await reject(()=>PC.recordVideo(v,{signal:c.signal}));
    v.parentElement.dataset.locked='true';
    const locked=await reject(()=>PC.recordVideo(v));delete v.parentElement.dataset.locked;
    Object.defineProperty(v,'mediaKeys',{configurable:true,value:{}});
    const drm=await reject(()=>PC.recordVideo(v));delete v.mediaKeys;
    return {before,cancelled,locked,drm,old:original,after:statusOf()};
  });
  assert.ok(preflight.before&&preflight.locked);
  assert.match(preflight.cancelled,/AbortError/);
  assert.match(preflight.drm,/Защищ/);
  assert.deepEqual(preflight.old,preflight.after);
  console.log('PASS inert until explicit request, unavailable media, pre-aborted, locked and mediaKeys refusal');
  for(const kind of ['cancel','pause','seek','rate','encrypted','hidden','timeout','swap','black']){
    const row=await page.evaluate(async kind=>{
      await prepare(kind==='black'?other:url);
      const c=new AbortController(),v=player,original=statusOf();
      let fired=false,reason='',duplicate='';
      const now=performance.now.bind(performance);
      try{
        await PC.recordVideo(v,{signal:c.signal,onProgress:elapsed=>{
          if(fired||!elapsed||v.ended)return;
          fired=true;
          switch(kind){
            case 'cancel':c.abort();break;
            case 'pause':v.pause();break;
            case 'seek':v.currentTime=.85;break;
            case 'rate':v.playbackRate=1.75;break;
            case 'encrypted':v.dispatchEvent(new Event('encrypted'));break;
            case 'hidden':v.parentElement.setAttribute('data-pc-hidden','');break;
            case 'timeout':Object.defineProperty(performance,'now',{configurable:true,value:()=>now()+90000});break;
            case 'swap':v.src=other;break;
            case 'black':PC.recordVideo(v).catch(e=>{duplicate=e.message});break;
          }
        }});
      }catch(e){reason=e.name+': '+e.message}
      finally{v.parentElement.removeAttribute('data-pc-hidden');delete performance.now}
      return {fired,reason,duplicate,original,after:statusOf(),source:v.src===other};
    },kind);
    assert.ok(row.fired&&row.reason,kind+' '+JSON.stringify(row));
    if(kind==='swap')assert.ok(row.source&&row.after[0]);
    else assert.deepEqual(row.after,row.original,kind+' · '+row.reason);
    if(kind==='cancel')assert.match(row.reason,/AbortError/);
    if(kind==='encrypted')assert.match(row.reason,/Защищ/);
    if(kind==='timeout')assert.match(row.reason,/перестало/);
    if(kind==='black'){
      assert.match(row.reason,/нет изображения/);
      assert.match(row.duplicate,/уже записывается/);
    }
    console.log('PASS '+kind+' · '+row.reason);
  }
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  console.log('PASS no requests or page errors');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
