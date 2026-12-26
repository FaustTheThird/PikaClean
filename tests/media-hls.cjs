// Only synthetic playlists. No fetch, extension APIs or network in the VM.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const base='https://cs1.pikabu.ru/s/demo/list.m3u8?master=private';
const dir='https://cs1.pikabu.ru/s/demo/';
const checked=[];
const PC={segmentURL(raw,from){
  checked.push(raw);
  const u=new URL(raw,from);
  if(u.protocol!=='https:'||!u.hostname.endsWith('.pikabu.ru')||u.username||u.password||u.port||u.hash)
    throw new Error('unsupported');
  return u.href;
}};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../extension/media-hls.js'),'utf8'),{PC});
const parse=(body,from=base)=>structuredClone(PC.parseHLS('#EXTM3U\n'+body,from));
const reject=body=>assert.throws(()=>parse(body),{message:'unsupported'},body.slice(0,100));
const end='\n#EXT-X-ENDLIST';
const ts='#EXTINF:3.5,Segment 1\none.ts';

test('master selects AVC, then height and bandwidth, and only its matching audio group',()=>{
  const body=[
    '#EXT-X-VERSION:6','#EXT-X-INDEPENDENT-SEGMENTS',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="en",NAME="English",DEFAULT=YES,URI="/wrong.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="one",NAME="English",LANGUAGE="en",AUTOSELECT=YES,URI="en.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=20000000,RESOLUTION=3840x2160,CODECS="hvc1.1.6.L93.B0,mp4a.40.2",AUDIO="en"','4k.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"','1080a.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=3500000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2",AUDIO="one"',
    '../1080b.m3u8?token=x%2By+Z&exp=123',
    '#EXT-X-STREAM-INF:BANDWIDTH=4000000,RESOLUTION=1280x720,CODECS="avc3.640028,mp4a.40.2"','720.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=5000000,CODECS="mp4a.40.2"','only-audio.m3u8',
    '#EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=9000000,URI="frames.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="one",NAME="Дубляж, русский",LANGUAGE="ru-RU",URI="/a/ru.m3u8?sig=A,B"'
  ].join('\r\n');
  assert.deepEqual(parse(body),{variant:'https://cs1.pikabu.ru/s/1080b.m3u8?token=x%2By+Z&exp=123',
    audio:'https://cs1.pikabu.ru/a/ru.m3u8?sig=A,B'});
});

test('default audio, in-band audio and master without CODECS',()=>{
  const body='#EXT-X-STREAM-INF:BANDWIDTH=301,AUDIO="audio"\nmain.m3u8\n'+
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",LANGUAGE="ru",URI="alt.m3u8"\n'+
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",DEFAULT=YES';
  assert.deepEqual(parse(body),{variant:dir+'main.m3u8',audio:undefined});
  assert.equal(parse(body+',URI="def.m3u8"').audio,dir+'def.m3u8');
  const withAudio=body.replace('BANDWIDTH=301','BANDWIDTH=301,CODECS="avc1.640028,mp4a.40.2"');
  assert.deepEqual(parse(withAudio),{variant:dir+'main.m3u8',audio:undefined,expectAudio:true});
  assert.deepEqual(parse(withAudio+',URI="def.m3u8"'),{variant:dir+'main.m3u8',audio:dir+'def.m3u8'});
  assert.deepEqual(parse('#EXT-X-STREAM-INF:BANDWIDTH=21\nlow.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=43\nhi.m3u8'),
    {variant:dir+'hi.m3u8',audio:undefined});
});

test('complete TS playlist preserves order, signed query and relative paths without copying a parent query',()=>{
  const body=['\uFEFF#EXTM3U','#EXT-X-TARGETDURATION:5','#EXT-X-MEDIA-SEQUENCE:0','#EXT-X-PLAYLIST-TYPE:VOD',
    '# ignored comment','',ts,'#EXTINF:4.25,','//cs2.pikabu.ru/seg/b.ts?sig=C%2BD&key=x=y',
    '#EXTINF:0.25,','../last.ts','#EXT-X-ENDLIST',''].join('\n');
  assert.deepEqual(structuredClone(PC.parseHLS(body,base)),{parts:[
    {url:dir+'one.ts'},{url:'https://cs2.pikabu.ru/seg/b.ts?sig=C%2BD&key=x=y'},
    {url:'https://cs1.pikabu.ru/s/last.ts'}],duration:8});
});

test('fMP4 map and inclusive ranges support explicit and chained offsets',()=>{
  const url=dir+'video.mp4?token=1,2';
  const body=['#EXT-X-MAP:URI="video.mp4?token=1,2",BYTERANGE="512@0"',
    '#EXTINF:1.75,','#EXT-X-BYTERANGE:400@512','video.mp4?token=1,2',
    '#EXT-X-BYTERANGE:1','#EXTINF:2,','./video.mp4?token=1,2',
    '#EXTINF:2,','#EXT-X-BYTERANGE:50','video.mp4?token=1,2'].join('\n');
  assert.deepEqual(parse(body+end),{parts:[
    {url,init:true,range:{start:0,end:511}},{url,range:{start:512,end:911}},
    {url,range:{start:912,end:912}},{url,range:{start:913,end:962}}],duration:5.75});
  assert.deepEqual(parse('#EXT-X-MAP:URI="init.mp4"\n#EXTINF:1,\nv.m4s'+end),
    {parts:[{url:dir+'init.mp4',init:true},{url:dir+'v.m4s'}],duration:1});
});

test('all key declarations fail before resolving a single URI',()=>{
  checked.length=0;
  for(const key of ['#EXT-X-KEY:METHOD=AES-128,URI="key.bin"','#EXT-X-KEY:METHOD=NONE',
    '#EXT-X-SESSION-KEY:METHOD=SAMPLE-AES,URI="skd://protected"','  #ext-x-key:METHOD=AES-128'])
    assert.throws(()=>parse(ts+'\n'+key+end),{message:'protected'});
  assert.deepEqual(checked,[]);
});

test('validation applies to the base, variants, audio, map and segments',()=>{
  const out='https://example.test/a';
  assert.throws(()=>parse(ts+end,out),{message:'unsupported'});
  reject('#EXT-X-STREAM-INF:BANDWIDTH=10\n'+out);
  reject('#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",URI="'+out+'"\n#EXT-X-STREAM-INF:BANDWIDTH=10,AUDIO="a"\na.m3u8');
  reject('#EXT-X-MAP:URI="'+out+'"\n'+ts+end);
  for(const uri of [out,'http://cs1.pikabu.ru/x','//evil.test/x','data:,abc','blob:https://cs1.pikabu.ru/demo',
    'https://cs1.pikabu.ru@evil.test/x','{$token}/01.ts'])reject('#EXTINF:1,\n'+uri+end);
});

test('live, interrupted, mixed and incomplete playlists fail closed',()=>{
  for(const raw of [null,4,{},'<html>',ts+end,'#EXTM3U\n'])assert.throws(()=>PC.parseHLS(raw,base),{message:'unsupported'});
  for(const tag of ['#EXT-X-GAP','#EXT-X-DISCONTINUITY','#EXT-X-PART:DURATION=1,URI="piece.m4s"',
    '#EXT-X-SKIP:SKIPPED-SEGMENTS=3','#EXT-X-PLAYLIST-TYPE:EVENT','#EXT-X-I-FRAMES-ONLY'])
    reject(ts+'\n'+tag+'\n'+ts+end);
  for(const body of [ts,ts+end+'\n'+ts,'#EXT-X-MAP:URI="init.mp4"'+end,'a.ts'+end,ts+'\n#EXTINF:1,'+end,
    '#EXTINF:2,\n'+ts+end,'#EXTINF:0,\na.ts'+end,'#EXTINF:NaN,\na.ts'+end,
    '#EXT-X-MAP:BYTERANGE="10@0"\n'+ts+end,ts+'\n#EXT-X-MAP:URI="new.mp4"\n'+ts+end,
    '#EXT-X-STREAM-INF:BANDWIDTH=5\nx.m3u8\n'+ts+end,'#EXT-X-STREAM-INF:BANDWIDTH=2',
    '#EXT-X-STREAM-INF:BANDWIDTH=6,CODECS="mp4a.40.2"\na.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=10,CODECS="avc1\nbad.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=4,BANDWIDTH=5\nbad.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=10,AUDIO="missing"\nbad.m3u8'])reject(body);
});

test('malformed, dangling, implicit on a new resource and overflowing ranges fail',()=>{
  for(const value of ['','1','-1@0','1.2@0','0@1','3@-1','9007199254740992@0','2@9007199254740991'])
    reject('#EXT-X-BYTERANGE:'+value+'\n'+ts+end);
  reject(ts+'\n#EXT-X-BYTERANGE:1@1'+end);
  reject('#EXT-X-BYTERANGE:3@1\n'+ts+'\n#EXT-X-BYTERANGE:3\n#EXTINF:2,\ntwo.ts'+end);
});

test('5000 parts maximum including an initializer',()=>{
  const full=(ts+'\n').repeat(5000)+end;
  assert.equal(parse(full).parts.length,5000);
  reject(ts+'\n'+full);
  reject('#EXT-X-MAP:URI="init.mp4"\n'+full);
});
