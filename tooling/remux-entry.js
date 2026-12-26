// No URL inputs or decoders. Only already-downloaded clear media is passed to
// this dedicated worker, which copies encoded packets to a seekable MP4.
import {Input,BlobSource,MP4,MPEG_TS,ADTS,MP3,Output,Mp4OutputFormat,StreamTarget,
  EncodedVideoPacketSource,EncodedAudioPacketSource,EncodedPacketSink} from 'mediabunny';

const limit=1024**3;
const fail=()=>{throw new Error('unsupported')};
const input=file=>new Input({source:new BlobSource(file),formats:[MP4,MPEG_TS,ADTS,MP3]});
function target(){
  // Non-fragmented MP4 with moov at the end. StreamTarget can seek back to
  // patch the mdat length. Blob.slice keeps prior blocks out of the JS heap.
  let file=new Blob([],{type:'video/mp4'});
  const sink=new StreamTarget(new WritableStream({
    write({position,data}){
      if(position+data.length>limit)throw new Error('size');
      if(position>file.size)fail();
      file=new Blob([file.slice(0,position),data,file.slice(position+data.length)],{type:'video/mp4'});
    }
  }),{chunked:true,chunkSize:4*1024*1024});
  return {sink,result:()=>file};
}
// Demuxers often accept a truncated tail. Reject incomplete TS packets or
// ISO BMFF boxes before copying. Read headers, not whole media-data boxes.
async function complete(file){
  let start=0,bytes=new Uint8Array(await file.slice(0,4096).arrayBuffer());
  if(bytes[0]===0x47&&bytes[188]===0x47){
    if(file.size%188)fail();
    return;
  }
  if(!['ftyp','moov','styp','moof','sidx'].includes(String.fromCharCode(...bytes.slice(4,8))))return;
  let count=0;
  for(let pos=0;pos<file.size;){
    if(++count>50000)fail();
    if(pos+16>start+bytes.length){
      start=pos;bytes=new Uint8Array(await file.slice(pos,pos+4096).arrayBuffer());
    }
    const view=new DataView(bytes.buffer,pos-start);
    if(view.byteLength<8)fail();
    let n=view.getUint32(0);
    if(n===1){if(view.byteLength<16)fail();n=Number(view.getBigUint64(8));if(n<16)fail()}
    if(n<8||pos+n>file.size)fail();
    pos+=n;
  }
}
async function remux({video,audio,duration,audioDuration,expectAudio}){
  await complete(video);
  if(audio)await complete(audio);
  const files=[input(video)];
  if(audio)files.push(input(audio));
  try{
    const v=await files[0].getPrimaryVideoTrack(),a=await files.at(-1).getPrimaryAudioTrack();
    if(!v||(!a&&(audio||expectAudio||(await files[0].getAudioTracks()).length)))fail();
    const t=target(),out=new Output({format:new Mp4OutputFormat({fastStart:false}),target:t.sink});
    const tracks=[];
    for(const track of [v,a].filter(Boolean)){
      const codec=await track.getCodec(),decoderConfig=await track.getDecoderConfig();
      if(!codec||!decoderConfig)fail();
      const visual=track===v;
      const source=visual?new EncodedVideoPacketSource(codec):new EncodedAudioPacketSource(codec);
      if(visual)out.addVideoTrack(source,{rotation:await track.getRotation()});
      else out.addAudioTrack(source);
      const first=await track.getFirstTimestampOrNull();
      if(!Number.isFinite(first))fail();
      tracks.push({source,track,first,decoderConfig,expected:visual?duration:audioDuration||duration});
    }
    const base=Math.min(...tracks.map(t=>t.first));
    await out.start();
    await Promise.all(tracks.map(async({track,source,decoderConfig,first,expected})=>{
      const sink=new EncodedPacketSink(track);
      // TS and separately packaged ADTS audio may use different clock origins.
      const offset=audio&&first-base>1?first:base;
      let end=0,count=0;
      // Packets are in decoding order. Keep a window of presentation times
      // so B-frames cannot be mistaken for a missing segment.
      const times=[];
      function continuity(){
        times.sort((a,b)=>a-b);
        for(let i=1;i<times.length;i++)if(times[i]-times[i-1]>(track===v ? .65 : .28))fail();
        times.splice(0,Math.max(0,times.length-32));
      }
      for await(const packet of sink.packets()){
        if(!count&&track===v&&packet.type!=='key')fail();
        if(++count>3000000)fail();
        times.push(packet.timestamp);
        if(times.length===512)continuity();
        end=Math.max(end,packet.timestamp+packet.duration-first);
        await source.add(packet.clone({timestamp:packet.timestamp-offset}),count===1?{decoderConfig}:undefined);
      }
      source.close();
      continuity();
      if(!count||end<=0||Math.abs(end-expected)>Math.max(.45,expected*.015))fail();
    }));
    await out.finalize();
    return t.result();
  }finally{for(const file of files)file.dispose()}
}
self.onmessage=async({data})=>{
  try{self.postMessage({file:await remux(data)})}
  catch(e){self.postMessage({error:e.message==='size'?'size':'unsupported'})}
};
