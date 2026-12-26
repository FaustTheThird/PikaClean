// Standalone Node test of the actual dedicated-worker bundle. All media comes
// from FFmpeg's moving pattern and seeded white noise. No remote inputs.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=fs.realpathSync(__dirname);
const dir=fs.mkdtempSync(path.join(root,'.pc-remux-'));
const duration=6,rate=25,sampleRate=48000,frameBytes=256*144*3/2;
const file=name=>path.join(dir,name);
const read=name=>fs.readFileSync(file(name));
const run=(exe,args)=>execFileSync(exe,args,{cwd:dir,windowsHide:true,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']});
const ff=(...args)=>run('ffmpeg',['-hide_banner','-nostdin','-v','error','-xerror',...args]);
const probe=name=>JSON.parse(run('ffprobe',['-v','error','-of','json','-show_entries',
  'format=duration,format_name:stream=index,codec_name,codec_type,start_time,duration,has_b_frames:packet=stream_index,pts_time,dts_time,duration_time,flags',name]));
const video=name=>ff('-err_detect','explode','-i',name,'-map','0:v:0','-fps_mode','passthrough','-pix_fmt','yuv420p','-f','rawvideo','pipe:1');
const audio=name=>ff('-err_detect','explode','-i',name,'-map','0:a:0','-ar',String(sampleRate),'-ac','1','-f','s16le','pipe:1');
function fixture(){
  ff('-f','lavfi','-i','testsrc2=size=256x144:rate='+rate+':duration='+duration,
    '-f','lavfi','-i','anoisesrc=color=white:amplitude=0.02:sample_rate='+sampleRate+':duration='+duration+':seed=9711',
    '-map','0:v:0','-map','1:a:0','-c:v','libx264','-threads:v','2','-preset','veryfast','-pix_fmt','yuv420p',
    '-g','50','-keyint_min','50','-bf','3','-sc_threshold','0','-x264-params','b-adapt=0:open-gop=0',
    '-c:a','aac','-b:a','96k','-ar',String(sampleRate),'-t',String(duration),'source.mp4');
  ff('-i','source.mp4','-map','0:v:0','-map','0:a:0','-c','copy','-f','hls','-hls_time','2',
    '-hls_playlist_type','vod','-hls_segment_type','mpegts','-hls_segment_filename','hls-%03d.ts','video.m3u8');
  ff('-i','source.mp4','-map','0:v:0','-map','0:a:0','-c','copy','-f','dash','-seg_duration','2',
    '-use_timeline','1','-use_template','1','-adaptation_sets','id=0,streams=v id=1,streams=a',
    '-init_seg_name','init-$RepresentationID$.mp4','-media_seg_name','part-$RepresentationID$-$Number%03d$.m4s','stream.mpd');
  const files=fs.readdirSync(dir).sort();
  const chunks=read('video.m3u8').toString().split(/\r?\n/).filter(s=>/^hls-\d+\.ts$/.test(s));
  assert.equal(chunks.length,3);
  const ts=a=>new Blob(a.map(read),{type:'video/mp2t'});
  function dash(id,omitMiddle=false){
    const parts=files.filter(name=>name.startsWith('part-'+id+'-')&&name.endsWith('.m4s'));
    assert.ok(parts.length>=3);
    if(omitMiddle)parts.splice(1,1);
    return new Blob(['init-'+id+'.mp4',...parts].map(read),{type:id?'audio/mp4':'video/mp4'});
  }
  return {hls:{video:ts(chunks)},shortHls:{video:ts(chunks.slice(0,2))},gapHls:{video:ts([chunks[0],chunks[2]])},
    dash:{video:dash(0),audio:dash(1),audioDuration:duration},gapDash:{video:dash(0,true),audio:dash(1,true)}};
}
async function remux(input){
  const messages=[];
  self.postMessage=m=>messages.push(m);
  await self.onmessage({data:{...input,duration,expectAudio:true}});
  assert.equal(messages.length,1);
  return messages[0];
}
function inspect(track,packets){
  const list=packets.filter(p=>p.stream_index===track.index);
  assert.ok(list.length>0);
  assert.ok(list.every((p,i)=>Number.isFinite(+p.dts_time)&&(!i||+p.dts_time>+list[i-1].dts_time)),'DTS must increase');
  const times=list.map(p=>+p.pts_time).sort((a,b)=>a-b);
  const span=track.codec_type==='video'?1/rate:1024/sampleRate;
  const gaps=times.slice(1).map((t,i)=>Math.abs(t-times[i]-span));
  return {first:times[0],end:times.at(-1)+span,count:list.length,maxGap:Math.max(...gaps),
    keys:list.filter(p=>p.flags.includes('K')).length};
}
function verify(label,out,sourceVideo,sourceAudio){
  const {format,streams,packets}=probe(out);
  const v=streams.find(s=>s.codec_type==='video'),a=streams.find(s=>s.codec_type==='audio');
  assert.equal(streams.length,2);assert.equal(v?.codec_name,'h264');assert.equal(a?.codec_name,'aac');
  assert.ok(format.format_name.includes('mp4'));assert.ok(v.has_b_frames>0);
  const visual=inspect(v,packets),sound=inspect(a,packets);
  const frames=video(out),pcm=audio(out);
  const drifts=[1,3,5].map(t=>{
    const ref=t*sampleRate*2;
    const pos=pcm.indexOf(sourceAudio.subarray(ref,ref+2048));
    return pos<0?null:(pos-ref)/2/sampleRate;
  });
  const sought=[1.2,3.2,5.2].map(sec=>{
    const data=ff('-err_detect','explode','-ss',String(sec),'-i',out,'-map','0:v:0','-frames:v','1','-pix_fmt','yuv420p','-f','rawvideo','pipe:1');
    assert.equal(data.length,frameBytes);
    return sourceVideo.indexOf(data)/frameBytes;
  });
  console.log(label,{duration:+format.duration,visual,sound,exactFrames:frames.equals(sourceVideo),drifts,sought});
  assert.ok(Math.abs(+format.duration-duration)<.08,'duration');
  assert.equal(visual.count,duration*rate);assert.equal(visual.keys,3);
  assert.ok(visual.maxGap<.001&&sound.maxGap<.003,'packet continuity');
  assert.ok(Math.abs(visual.first-sound.first)<.05&&Math.abs(visual.end-sound.end)<.05,'track endpoints');
  assert.ok(frames.equals(sourceVideo),'decoded frame order or content changed');
  assert.ok(drifts.every(n=>n!==null&&Math.abs(n)<.05),'audio timing or content changed');
  assert.ok(Math.max(...drifts)-Math.min(...drifts)<.001,'audio clock drift');
  assert.ok(drifts.every(n=>Math.abs(n+sound.first-visual.first)<.002),'A/V mismatch after AAC priming');
  assert.ok(sought.every((n,i)=>Number.isInteger(n)&&Math.abs(n-(1.2+2*i)*rate)<=1),'seeking to a non-key frame');
  console.log('PASS',label,'AVC and AAC decode, timing, B-frame order and random access');
}
async function runTests(){
  global.self=globalThis;
  require('../extension/media-remux.js');
  const {hls,shortHls,gapHls,dash,gapDash}=fixture();
  const sourceVideo=video('source.mp4'),sourceAudio=audio('source.mp4');
  const failures=[];
  for(const [label,data] of [['HLS',hls],['DASH',dash]]){
    try{
      const payload=await remux(data);
      assert.ok(payload.file instanceof Blob,'expected an output Blob, got '+JSON.stringify(payload));
      assert.equal(payload.file.type,'video/mp4');
      const out=label+'.mp4';
      fs.writeFileSync(file(out),new Uint8Array(await payload.file.arrayBuffer()));
      verify(label,out,sourceVideo,sourceAudio);
    }catch(err){console.error(label,err.message.slice(0,600));failures.push(label)}
  }
  const short=blob=>blob.slice(0,Math.floor(blob.size*.58),blob.type);
  const tail=blob=>blob.slice(0,-1,blob.type);
  for(const [label,data] of [
    ['missing expected audio',{video:dash.video}],
    ['HLS missing final segment',shortHls],
    ['HLS interrupted inside media packet',{video:short(hls.video)}],
    ['DASH interrupted video',{...dash,video:short(dash.video)}],
    ['DASH interrupted audio',{...dash,audio:short(dash.audio)}],
    ['HLS missing middle segment',gapHls],
    ['DASH missing middle video segment',{...dash,video:gapDash.video}],
    ['DASH missing middle audio segment',{...dash,audio:gapDash.audio}],
    ['HLS incomplete last TS packet',{video:tail(hls.video)}],
    ['DASH incomplete last video box',{...dash,video:tail(dash.video)}],
    ['DASH incomplete last audio box',{...dash,audio:tail(dash.audio)}]
  ]){
    const value=await remux(data);
    if(value.error&&!value.file)console.log('PASS rejected',label);
    else{console.error('ERROR returned file for',label,value.file?.size);failures.push(label)}
  }
  assert.deepEqual(failures,[]);
}
runTests().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  const actual=fs.realpathSync(dir);
  assert.ok(actual===dir&&path.dirname(actual)===root&&/^\.pc-remux-[a-zA-Z0-9]+$/.test(path.basename(actual)));
  fs.rmSync(actual,{recursive:true,maxRetries:5,retryDelay:120});
});
