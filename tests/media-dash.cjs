// Real XML parser in disposable Chromium. No remote page, playlist, key,
// segment or player is requested; the URLs below are local test data.
const {launch,ext}=require('./harness.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
  const {ctx,page,unexpected,errors}=await launch();
  try{
    await page.setContent('<!doctype html><meta charset="utf-8">');
    await page.addScriptTag({path:path.join(ext,'media-dash.js')});
    await page.evaluate(()=>{
      PC.segmentURL=(raw,base)=>{
        window.checked++;
        const url=new URL(raw,base);
        if(url.protocol!=='https:'||url.host!=='cs1.pikabu.ru'||url.username||url.password||url.hash)
          throw Error('unsupported');
        return url.href;
      };
    });
    const base='https://cs1.pikabu.ru/feed/clip.mpd';
    const parse=text=>page.evaluate(({text,base})=>{
      window.checked=0;
      try{return {data:PC.parseDASH(text,base),checked}}
      catch(e){return {error:e.message,checked}}
    },{text,base});
    async function read(text){
      const result=await parse(text);
      if(result.error)assert.fail(result.error+' '+text.slice(0,400));
      assert.ok(result.checked>0);
      return result.data;
    }
    const manifest=(body,duration='PT6S')=>'<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static"'+
      (duration?' mediaPresentationDuration="'+duration+'"':'')+'><Period>'+body+'</Period></MPD>';
    const one=(spec,duration='PT6S')=>manifest('<AdaptationSet mimeType="video/mp4"><Representation id="hi" bandwidth="725000">'+spec+
      '</Representation></AdaptationSet>',duration);
    const simple='<SegmentTemplate timescale="1000" duration="2000" media="clip-$Number$.m4s" initialization="init.mp4"/>';
    const hierarchy=manifest(
      '<BaseURL>streams/</BaseURL><AdaptationSet mimeType="video/mp4">'+
      '<BaseURL>video/</BaseURL><SegmentTemplate timescale="1000" startNumber="7" duration="2000" '+
      'initialization="init-$RepresentationID$.mp4" media="$Bandwidth$/seg-$Number%03d$-$$-$Time$.m4s?x=1&amp;y=2"/>'+
      '<Representation id="mid" width="1280" height="720" bandwidth="2500000"/>'+
      '<Representation id="low" width="640" height="480" bandwidth="5000000"/>'+
      '<Representation id="high" width="1920" height="1080" bandwidth="3500000"><BaseURL>hd/</BaseURL></Representation></AdaptationSet>'+
      '<AdaptationSet mimeType="audio/mp4"><Representation id="opus" bandwidth="8000"><BaseURL>low.m4a</BaseURL></Representation>'+
      '<Representation id="aac" bandwidth="128000"><BaseURL>sound.m4a</BaseURL></Representation></AdaptationSet>'+
      '<AdaptationSet mimeType="text/vtt"><Representation id="sub"><BaseURL>text.vtt</BaseURL></Representation></AdaptationSet>','PT0H0M5.5S');
    const data=await read(hierarchy);
    const prefix='https://cs1.pikabu.ru/feed/streams/';
    assert.deepEqual(data,{video:{duration:5.5,parts:[
      {url:prefix+'video/hd/init-high.mp4',init:true},
      ...[0,1,2].map(i=>({url:prefix+'video/hd/3500000/seg-00'+(7+i)+'-$-'+i*2000+'.m4s?x=1&y=2'}))
    ]},audio:{duration:5.5,parts:[{url:prefix+'sound.m4a'}]}});
    console.log('PASS nested BaseURL, highest MP4 quality, separate audio, padded numbering, XML escaping and literal $');

    const template=lines=>'<SegmentTemplate timescale="10" presentationTimeOffset="80" initialization="init.mp4" media="$Time$.m4s">'+
      '<SegmentTimeline>'+lines+'</SegmentTimeline></SegmentTemplate>';
    const urls=track=>track.parts.slice(1).map(p=>new URL(p.url).pathname.split('/').pop());
    const timed=await read(one(template('<S t="80" d="10" r="-1"/><S t="110" d="20" r="-1"/>')));
    assert.deepEqual(urls(timed.video),['80.m4s','90.m4s','100.m4s','110.m4s','130.m4s']);
    const finite=await read(one(template('<S t="80" d="10" r="1"/><S d="15" r="2"/>'),null));
    assert.equal(finite.video.duration,6.5);assert.equal(finite.video.parts.length,6);
    const inherited=await read(manifest('<SegmentTemplate timescale="10" initialization="base.mp4" media="part-$Number$.m4s"/>'+
      '<AdaptationSet contentType="video"><Representation bandwidth="44000"><SegmentTemplate startNumber="0">'+
      '<SegmentTimeline><S d="15" r="3"/></SegmentTimeline></SegmentTemplate></Representation></AdaptationSet>'));
    assert.deepEqual(urls(inherited.video),['part-0.m4s','part-1.m4s','part-2.m4s','part-3.m4s']);
    console.log('PASS inherited templates, exact timeline, offset, finite and open repeats and inferred duration');

    const list='<BaseURL>movie.mp4</BaseURL><SegmentList duration="3"><Initialization range="0-99"/>'+
      '<SegmentURL mediaRange="100-200"/><SegmentURL mediaRange="201-299"/></SegmentList>';
    const ranges=await read(one(list));
    const film='https://cs1.pikabu.ru/feed/movie.mp4';
    assert.deepEqual(ranges.video,{duration:6,parts:[
      {url:film,init:true,range:{start:0,end:99}},
      {url:film,range:{start:100,end:200}},
      {url:film,range:{start:201,end:299}}
    ]});
    const parts=await read(one('<SegmentList><Initialization sourceURL="init.mp4" range="0-93"/>'+
      '<SegmentURL media="a.m4s"/><SegmentURL media="b.m4s"/></SegmentList>'));
    assert.deepEqual(urls(parts.video),['a.m4s','b.m4s']);
    const whole=await read(one('<BaseURL>movie.mp4</BaseURL><SegmentBase indexRange="500-899"><Initialization range="0-499"/></SegmentBase>'));
    assert.deepEqual(whole.video.parts,[{url:film}]);
    console.log('PASS inclusive ranges within one MP4, explicit list URLs and complete MP4 with internal index');

    for(const text of [
      one('<ContentProtection/>'+simple),
      one('<x:ContentProtection xmlns:x="urn:demo"/>'+simple),
      one('<cenc:pssh xmlns:cenc="urn:mpeg:cenc:2013"/>'+simple),
      one('<SupplementalProperty schemeIdUri="urn:mpeg:dash:mp4protection:2011"/>'+simple),
      one(simple.replace('<SegmentTemplate ','<SegmentTemplate encrypted="true" ')),
      one('<SegmentBase cenc:default_KID="anything"/>'),
      one(simple).replace('</Period>','<AdaptationSet contentType="audio"><ContentProtection/></AdaptationSet></Period>'),
      '<MPD type="dynamic"><Period><ContentProtection/>'
    ])assert.deepEqual(await parse(text),{error:'protected',checked:0});
    console.log('PASS protection on any track stops parsing before resolving URLs');
    for(const text of [
      '<MPD/>','<notxml>','<!DOCTYPE x SYSTEM "https://external.test/ext">'+one(simple),
      one(simple).replace('type="static"','type="dynamic"'),one(simple).replace('</MPD>','<Period/></MPD>'),
      one(simple).replace('mimeType="video/mp4"','mimeType="video/webm"'),
      one(simple).replace('<Period>','<Period start="PT1S">'),one(simple,null),
      one(simple.replace('initialization="init.mp4"','')),one(simple.replace('$Number$','$Unknown$')),
      one(simple.replace('timescale="1000"','timescale="0"')),one(simple.replace('clip-','https://outside.test/clip-')),
      one('<BaseURL>//other.test/</BaseURL>'+simple),one('<BaseURL>javascript:bad</BaseURL>'),
      one(list.replace('201-299','200-299')),one(list.replace('100-200','200-100')),
      one(list.replace('201-299','201-9007199254740993')),one(list.replace('<SegmentURL mediaRange="201-299"/>','')),
      one(template('<S t="80" d="10" r="-1"/>'),null),
      one(template('<S t="80" d="10" r="9007199254740992"/>')),
      one(template('<S t="80" d="10" r="1"/>')),
      one(template('<S t="80" d="10"/><S t="120" d="10" r="1"/>')),
      one(template('<S t="80" d="10" r="-2"/>')),
      one(simple,'PT10000S'),one(simple,'PT0S'),one(simple,'PT5'),
      one(simple).replace('</Period>','<AdaptationSet mimeType="audio/mp4"/></Period>'),
      manifest('<AdaptationSet contentType="video"><Representation>'+simple+'</Representation></AdaptationSet>'+
        '<AdaptationSet contentType="audio"><Representation><BaseURL>audio.m4a</BaseURL></Representation></AdaptationSet>','PT9998S')
    ])assert.equal((await parse(text)).error,'unsupported',text.slice(0,240));
    assert.equal(await page.evaluate(({source,base})=>PC.parseDASH(source,base).video.parts.length,
      {source:one(simple,'PT9998S'),base}),5000);
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
    console.log('PASS exact 5000-part budget including init/audio, malformed, incomplete, live and off-site sources rejected, no network');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
