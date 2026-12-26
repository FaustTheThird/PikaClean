// A static, unencrypted HLS presentation only. The worker owns all I/O and
// supplies the same URL policy for manifests, initializers and segments.
(()=>{
  'use strict';
  const PC=globalThis.PC||={};
  const reject=()=>{throw new Error('unsupported')};
  const integer=(value,min=0)=>{
    const n=Number(value);
    if(!/^\d+$/.test(value)||!Number.isSafeInteger(n)||n<min)reject();
    return n;
  };
  // CODECS, rendition names and signed URIs may themselves contain commas.
  function attributes(text){
    const values=Object.create(null),pair=/([A-Z0-9-]+)=(?:"([^"]*)"|([^",\s]+))\s*(,|$)\s*/y;
    let pos=0;
    while(pos<text.length){
      pair.lastIndex=pos;
      const m=pair.exec(text);
      if(!m||m[1] in values||m[4]&&pair.lastIndex===text.length)reject();
      values[m[1]]=m[2]??m[3];
      pos=pair.lastIndex;
    }
    return values;
  }
  function master(lines,url){
    const groups=new Map();
    let pending,best;
    for(const line of lines){
      if(pending){
        const variant=url(line),a=pending;
        pending=null;
        const size=a.RESOLUTION?.match(/^(\d+)x(\d+)$/i);
        if(a.RESOLUTION!==undefined&&!size)reject();
        if(size)integer(size[1],1);
        const height=size?integer(size[2],1):0,rate=integer(a.BANDWIDTH,1);
        const codecs=a.CODECS?.toLowerCase().split(',').map(s=>s.trim());
        const avc=codecs?.some(s=>/^(avc1|avc3|h264)(\.|$)/.test(s));
        if(codecs&&!avc&&!codecs.some(s=>/^(hvc1|hev1|av01)(\.|$)/.test(s)))continue;
        const rank=avc?1:0;
        if(!best||rank>best.rank||rank===best.rank&&(height>best.height||height===best.height&&rate>best.rate))
          best={rank,height,rate,variant,group:a.AUDIO,expectAudio:codecs?.some(s=>/^(mp4a|ac-3|ec-3|opus)(\.|$)/.test(s))};
      }else if(line.startsWith('#EXT-X-STREAM-INF:')){
        pending=attributes(line.slice(line.indexOf(':')+1));
      }else if(line.startsWith('#EXT-X-MEDIA:')){
        const a=attributes(line.slice(line.indexOf(':')+1));
        const uri=a.URI===undefined?undefined:url(a.URI);
        if(a.TYPE!=='AUDIO')continue;
        const group=a['GROUP-ID'];
        if(!group)reject();
        // A default rendition without a URI is already muxed into the video.
        const score=(a.DEFAULT==='YES'?4:0)+(/^ru(?:s)?(?:-|$)/i.test(a.LANGUAGE)?2:0)+(a.AUTOSELECT==='YES'?1:0);
        if(!groups.has(group)||groups.get(group).score<score)groups.set(group,{score,uri});
      }else if(line.startsWith('#EXT-X-I-FRAME-STREAM-INF:')){
        url(attributes(line.slice(line.indexOf(':')+1)).URI);
      }else reject();
    }
    if(!best||pending||best.group!==undefined&&!groups.has(best.group))reject();
    const selected={variant:best.variant,audio:groups.get(best.group)?.uri};
    if(best.expectAudio&&!selected.audio)selected.expectAudio=true;
    return selected;
  }
  function byteRange(text,previous,url){
    const match=/^(\d+)(?:@(\d+))?$/.exec(text);
    if(!match)reject();
    const length=integer(match[1],1);
    let start;
    if(match[2]!==undefined)start=integer(match[2]);
    else{
      if(!previous?.range||previous.url!==url)reject();
      start=previous.range.end+1;
    }
    const end=start+(length-1);
    if(!Number.isSafeInteger(end))reject();
    return {start,end};
  }
  function media(lines,url){
    const parts=[];
    let duration=0,seconds,range,ended=false;
    function append(uri,bytes,init=false){
      if(parts.length>=5000)reject();
      const part={url:url(uri)};
      if(bytes!==undefined)part.range=byteRange(bytes,parts.at(-1),part.url);
      if(init)part.init=true;
      parts.push(part);
    }
    for(const line of lines){
      if(ended)reject();
      if(line[0]!=='#'){
        if(seconds===undefined)reject();
        append(line,range);
        duration+=seconds;
        seconds=range=undefined;
      }else if(line.startsWith('#EXTINF:')){
        const m=/^#EXTINF:(\d+(?:\.\d*)?)(?:,.*)?$/.exec(line);
        if(seconds!==undefined||!m)reject();
        seconds=Number(m[1]);
        if(!(seconds>0&&seconds<=Number.MAX_SAFE_INTEGER-duration))reject();
      }else if(line.startsWith('#EXT-X-BYTERANGE:')){
        if(range!==undefined)reject();
        range=line.slice(line.indexOf(':')+1);
      }else if(line.startsWith('#EXT-X-MAP:')){
        // A changed initialization section would require a separate timeline.
        if(parts.length||range!==undefined||seconds!==undefined)reject();
        const a=attributes(line.slice(line.indexOf(':')+1));
        append(a.URI,a.BYTERANGE,true);
      }else if(line==='#EXT-X-ENDLIST')ended=true;
      else if(line.startsWith('#EXT-X-TARGETDURATION:'))integer(line.slice(line.indexOf(':')+1),1);
      else if(!/^#EXT-X-(?:PLAYLIST-TYPE:VOD|(?:MEDIA-SEQUENCE|DISCONTINUITY-SEQUENCE|BITRATE):\d+|ALLOW-CACHE:(?:YES|NO)|PROGRAM-DATE-TIME:.+)$/.test(line))reject();
    }
    if(!ended||!duration||seconds!==undefined||range!==undefined)reject();
    return {parts,duration};
  }
  PC.parseHLS=(text,baseURL)=>{
    if(typeof text!=='string'||text.length>8*1024*1024)reject();
    // Fail before resolving any URI, even if a key first appears late.
    if(/^[ \t]*#EXT-X-(?:SESSION-)?KEY(?:[: \t]|$)/im.test(text))throw new Error('protected');
    const raw=text.replace(/^\uFEFF/,'').split(/\r?\n/,50001);
    if(raw.length>50000||raw[0]?.trim()!=='#EXTM3U')reject();
    const lines=[];
    for(let i=1;i<raw.length;i++){
      const s=raw[i].trim();
      if(s.length>16384||/[\x00-\x1f\x7f]/.test(s))reject();
      if(!s||s[0]==='#'&&!/^#EXT/i.test(s)||/^#EXT-X-(?:VERSION:\d+|INDEPENDENT-SEGMENTS)$/.test(s))continue;
      lines.push(s);
    }
    const base=PC.segmentURL(baseURL,baseURL);
    const url=uri=>{
      if(!uri||uri.startsWith('#')||/\s|\\|\{\$/.test(uri))reject();
      return PC.segmentURL(uri,base);
    };
    return lines.some(s=>s.startsWith('#EXT-X-STREAM-INF:'))?master(lines,url):media(lines,url);
  };
})();
