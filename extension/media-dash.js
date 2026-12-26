// Read a single, static, unprotected MP4 presentation. The parser is inert:
// only the caller can fetch the validated, ordered list of parts it returns.
(()=>{
  'use strict';
  const PC=globalThis.PC||={};
  const maximum=5000;
  const reject=()=>{throw new Error('unsupported')};
  const protectedMedia=()=>{throw new Error('protected')};
  const children=(node,tag)=>Array.from(node.children).filter(el=>el.localName===tag);
  function child(node,tag){
    const hits=children(node,tag);
    if(hits.length>1)reject();
    return hits[0];
  }
  function attr(nodes,key){
    for(let i=nodes.length-1;i>=0;i--)if(nodes[i].hasAttribute(key))return nodes[i].getAttribute(key).trim();
  }
  function integer(raw,fallback,min=0){
    if(raw==null)return fallback;
    if(!/^\d+$/.test(raw)||!Number.isSafeInteger(+raw)||+raw<min)reject();
    return +raw;
  }
  function seconds(raw){
    if(raw==null)return;
    const match=/^P(?:0Y)?(?:0M)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?|\.\d+)S)?)?$/.exec(raw);
    if(!match||raw.endsWith('T')||!match.slice(1).some(Boolean))reject();
    const [d,h,m,s]=match.slice(1).map(n=>Number(n||0));
    const total=d*86400+h*3600+m*60+s;
    if(!(total>=0&&total<=Number.MAX_SAFE_INTEGER))reject();
    return total;
  }
  function parseDocument(text){
    if(typeof text!=='string')reject();
    // Reject protection signals anywhere, even in a representation we would
    // otherwise skip. In particular do not resolve a single URL first.
    if(/<\s*(?:[\w.-]+:)?(?:ContentProtection|pssh|Encryption|ContentEncryption|EncryptedData|DRM|ProtectionHeader)\b/i.test(text)||
       /\b(?:default_KID|encryptionScheme|keyId|keyUri|encryptionMethod)\s*=/i.test(text))protectedMedia();
    if(text.length>4*1024*1024||/<!\s*(?:doctype|entity)\b|<\?xml-stylesheet\b/i.test(text))reject();
    const doc=new DOMParser().parseFromString(text.trim(),'application/xml');
    const root=doc.documentElement;
    if(root?.localName!=='MPD'||doc.doctype||doc.getElementsByTagNameNS('*','parsererror').length)reject();
    let external=false;
    for(const node of doc.getElementsByTagName('*')){
      if(/^(?:ContentProtection|pssh|Encryption|ContentEncryption|EncryptedData|DRM|ProtectionHeader)$/i.test(node.localName))protectedMedia();
      for(const a of node.attributes){
        if(a.localName==='href'||a.name==='xml:base')external=true;
        if(/^(?:default_KID|encryptionScheme|keyId|keyUri|encryptionMethod|encryption|encrypted|isEncrypted|protectionSystem)$/i.test(a.localName)||
           /^(?:schemeIdUri|codecs|protectionScheme)$/i.test(a.localName)&&
           /\b(?:cenc|cens|cbc1|cbcs|mp4protection|encv|enca|widevine|playready|fairplay|drm|aes)\b/i.test(a.value))protectedMedia();
      }
    }
    if(external||!['static',null].includes(root.getAttribute('type'))||root.hasAttribute('minimumUpdatePeriod'))reject();
    return root;
  }
  function url(raw,base){
    if(typeof raw!=='string'||!raw||raw.length>4096)reject();
    const resolved=PC.segmentURL(raw,base);
    if(typeof resolved!=='string'||!resolved)reject();
    return resolved;
  }
  function baseOf(nodes,manifest){
    let base=manifest;
    for(const node of nodes){
      const options=children(node,'BaseURL');
      if(!options.length)continue;
      // The alternatives are mirrors. Never treat them as subsequent parts.
      base=options.map(el=>url(el.textContent.trim(),base))[0];
    }
    return base;
  }
  // An escaped $$ is literal. Values are substituted exactly once.
  function expand(template,values){
    if(!template||template.length>4096)reject();
    return template.replace(/\$([^$]*)\$|\$/g,(token,key)=>{
      if(token==='$$')return '$';
      const m=/^(RepresentationID|Bandwidth|Number|Time)(?:%0?(\d{1,2})?([diuoxX]))?$/.exec(key);
      if(!m)reject();
      const value=values[m[1]];
      if(m[1]==='RepresentationID'){
        if(m[3]||!value||!/^[\w.~-]{1,256}$/.test(value)||value==='.'||value==='..')reject();
        return value;
      }
      if(!Number.isSafeInteger(value)||value<0||+(m[2]||0)>32)reject();
      const digits=value.toString(m[3]==='o'?8:/[xX]/.test(m[3])?16:10);
      return (m[3]==='X'?digits.toUpperCase():digits).padStart(+(m[2]||0),'0');
    });
  }
  function part(address,range,init=false){
    if(!address||/\.(?:m3u8?|mpd|webm|ts|mkv|aac|mp3|vtt|srt)$|\/$/i.test(new URL(address).pathname))reject();
    const out={url:address};
    if(init)out.init=true;
    if(range!=null){
      const match=/^(\d+)-(\d+)$/.exec(range.trim());
      if(!match)reject();
      const start=integer(match[1]),end=integer(match[2]);
      if(end<start||end>=Number.MAX_SAFE_INTEGER)reject();
      out.range={start,end};
    }
    return out;
  }
  function uniqueParts(parts){
    const seen=new Map();
    for(const p of parts){
      if(!seen.has(p.url))seen.set(p.url,[]);
      const ranges=seen.get(p.url);
      if(ranges.length&&(!p.range||!ranges[0]))reject();
      if(p.range&&ranges.length&&ranges.at(-1).end>=p.range.start)reject();
      ranges.push(p.range);
    }
  }
  // All calculations stay in the representation's integer timescale until
  // duration is returned. Bound repeats before expanding potentially huge r.
  function timeline(spec,known,max,expected){
    const field=k=>attr(spec,k);
    const scale=integer(field('timescale'),1,1);
    const start=integer(field('startNumber'),1);
    const end=integer(field('endNumber'));
    const offset=integer(field('presentationTimeOffset'));
    if(end!=null){
      const count=end-start+1;
      if(count<1||count>max||expected!=null&&expected!==count)reject();
      expected=count;
    }
    const owner=spec.findLast(el=>child(el,'SegmentTimeline'));
    const lines=owner?children(child(owner,'SegmentTimeline'),'S'):[];
    const times=[];
    let first=offset,clock=0,duration=known;
    if(owner){
      if(!lines.length||lines.length>max)reject();
      for(let i=0;i<lines.length;i++){
        const s=lines[i],d=integer(s.getAttribute('d'),null,1);
        const t=integer(s.getAttribute('t'),clock);
        if(!d||s.hasAttribute('k')||i&&t!==clock)reject();
        if(!i){
          first??=t;
          if(t>first||t+d<=first)reject();
        }
        if(integer(s.getAttribute('n'),start+times.length)!==start+times.length)reject();
        const repeat=s.getAttribute('r');
        let count;
        if(repeat==='-1'){
          if(i+1<lines.length){
            const next=integer(lines[i+1].getAttribute('t'));
            if(next==null||next<=t||(next-t)%d)reject();
            count=(next-t)/d;
          }else if(expected!=null)count=expected-times.length;
          else if(known!=null)count=Math.ceil((first+known*scale-t)/d-1e-9);
          else reject();
        }else count=integer(repeat,0)+1;
        if(count<1||count>max-times.length||!Number.isSafeInteger(t+count*d))reject();
        for(let j=0;j<count;j++)times.push(t+j*d);
        clock=t+count*d;
      }
      const elapsed=(clock-first)/scale;
      if(!known)duration=elapsed;
      // Permit rounding at the boundary, but never a missing final segment.
      const lastStart=(times.at(-1)-first)/scale;
      if(elapsed+Math.min(.1,(elapsed-lastStart)/4)<duration||lastStart>=duration+.001)reject();
    }else{
      const d=integer(field('duration'),null,1);
      if(d){
        const count=known!=null?Math.ceil(known*scale/d-1e-9):expected;
        if(!count||count>max||!Number.isSafeInteger((offset||0)+count*d))reject();
        for(let i=0;i<count;i++)times.push((offset||0)+i*d);
        duration??=count*d/scale;
      }else if(spec[0].localName==='SegmentList'&&expected&&known!=null&&expected<=max){
        // A finite list may state only the total duration in the MPD.
        for(let i=0;i<expected;i++)times.push(null);
      }else reject();
    }
    if(!times.length||expected!=null&&times.length!==expected||!Number.isSafeInteger(start+times.length-1)||
       !Number.isFinite(duration)||duration<=0)reject();
    return {start,times,duration};
  }
  function build(entry,manifest,known,budget){
    const {nodes,rep,bandwidth}=entry;
    const base=baseOf(nodes,manifest);
    const spec=[];
    for(const node of nodes){
      const defined=['SegmentTemplate','SegmentList','SegmentBase'].map(tag=>child(node,tag)).filter(Boolean);
      if(!defined.length)continue;
      if(defined.length!==1||spec.length&&spec[0].localName!==defined[0].localName)reject();
      spec.push(defined[0]);
    }
    const mode=spec[0]?.localName;
    if(!mode||mode==='SegmentBase'){
      // A byte index in a self-contained MP4 is unnecessary when saving the
      // complete file. An external initialization or index is a different case.
      if(!known||budget<1||base===manifest||spec.some(el=>child(el,'Initialization')?.hasAttribute('sourceURL')||
          child(el,'RepresentationIndex')?.hasAttribute('sourceURL')))reject();
      return {duration:known,parts:[part(base)]};
    }
    const template=mode==='SegmentTemplate';
    const list=template?null:spec.findLast(el=>children(el,'SegmentURL').length);
    const clips=list?children(list,'SegmentURL'):null;
    if(!template&&!clips?.length)reject();
    const {times,start,duration}=timeline(spec,known,budget-1,clips?.length);
    const tags={RepresentationID:rep.getAttribute('id'),Bandwidth:bandwidth};
    const parts=[];
    function append(raw,range,init){
      if(!raw&&(!range||base===manifest))reject();
      parts.push(part(raw?url(raw,base):base,range,init));
    }
    for(let i=spec.length-1;i>=0;i--){
      const node=spec[i],source=child(node,'Initialization');
      if(node.hasAttribute('initialization')){
        if(!template||source)reject();
        append(expand(node.getAttribute('initialization'),tags),null,true);break;
      }
      if(source){
        append(source.getAttribute('sourceURL'),source.getAttribute('range'),true);break;
      }
    }
    if(!parts.length)reject();
    if(template){
      const media=attr(spec,'media');
      for(const [i,t] of times.entries())append(expand(media,{...tags,Number:start+i,Time:t}));
    }else{
      for(const clip of clips)append(clip.getAttribute('media'),clip.getAttribute('mediaRange'));
    }
    uniqueParts(parts);
    return {parts,duration};
  }
  function parseDASH(text,baseURL){
    try{
      const root=parseDocument(text),period=child(root,'Period');
      if(!period||seconds(period.getAttribute('start'))>0)reject();
      const full=seconds(root.getAttribute('mediaPresentationDuration'));
      const span=seconds(period.getAttribute('duration'));
      if(full===0||span===0||full!=null&&span!=null&&Math.abs(full-span)>.1)reject();
      const known=span??full;
      const manifest=url(baseURL,baseURL);
      const candidates={video:[],audio:[]};
      let audioExpected=false;
      for(const set of children(period,'AdaptationSet')){
        if(children(set,'EssentialProperty').some(n=>/trickmode/i.test(n.getAttribute('schemeIdUri'))))continue;
        const main=children(set,'Role').some(el=>el.getAttribute('value')==='main');
        const reps=children(set,'Representation');
        if(!reps.length&&/^(?:video|audio)(?:\/|$)/.test(set.getAttribute('contentType')||set.getAttribute('mimeType')))reject();
        for(const rep of reps){
          const nodes=[root,period,set,rep],attrs=[set,rep];
          const mime=attr(attrs,'mimeType')?.split(';')[0].toLowerCase();
          const type=attr(attrs,'contentType')||mime?.split('/')[0];
          if(type!=='video'&&type!=='audio')continue;
          if(type==='audio')audioExpected=true;
          if(mime&&mime!==type+'/mp4'&&mime!=='application/mp4')continue;
          if(rep.hasAttribute('dependencyId'))continue;
          const bandwidth=integer(attr(attrs,'bandwidth'));
          const width=integer(attr(attrs,'width'),0),height=integer(attr(attrs,'height'),0);
          candidates[type].push({nodes,rep,bandwidth,width,height,main});
        }
      }
      if(!candidates.video.length||audioExpected&&!candidates.audio.length)reject();
      const best=(a,b)=>Number(b.main)-Number(a.main)||b.height-a.height||b.width-a.width||(b.bandwidth||0)-(a.bandwidth||0);
      const video=build(candidates.video.sort(best)[0],manifest,known,maximum);
      if(!candidates.audio.length)return {video};
      const audio=build(candidates.audio.sort(best)[0],manifest,known,maximum-video.parts.length);
      if(Math.abs(audio.duration-video.duration)>.25)reject();
      return {video,audio};
    }catch(error){if(error?.message==='protected')throw error;reject()}
  }
  PC.parseDASH=parseDASH;
})();
