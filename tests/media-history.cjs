// Real worker scripts and SHA-256, with local-only storage and download events.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {webcrypto,createHash}=require('node:crypto');
const scripts=['media-sources.js','media-history.js'].map(filename=>
  new vm.Script(fs.readFileSync(path.resolve(__dirname,'..','extension',filename),'utf8'),{filename}));
const a='https://cs5.pikabu.ru/s/demo/mountains_lg.jpg';
const b='https://cs17.pikabu.ru/s/demo/ocean.mp4';
const c='https://cs6.pikabu.ru/s/demo/birds.ogg';
const hash=value=>createHash('sha256').update(value).digest('hex');
const waitTurn=()=>new Promise(resolve=>setImmediate(resolve));

function event(){
  const handlers=new Set();
  return {
    addListener(fn){handlers.add(fn)},
    removeListener(fn){handlers.delete(fn)},
    emit(data){for(const fn of handlers)fn(data)},
    count:()=>handlers.size
  };
}
function start(data={},options={}){
  const writes=[],queries=[],items=new Map(options.items);
  const permissions={onAdded:event(),onRemoved:event()};
  const downloads={
    onChanged:event(),onErased:event(),
    async search(query){
      queries.push(structuredClone(query));
      if(options.search)return options.search(query.id);
      if(!items.has(query.id))return [];
      return [{id:query.id,...items.get(query.id)}];
    }
  };
  const chrome={runtime:{id:'local-pikaclean'},permissions,storage:{local:{
    async get(keys){
      if(options.beforeGet)await options.beforeGet();
      return Object.fromEntries(keys.map(key=>[key,structuredClone(data[key])]));
    },
    async set(patch){
      if(options.beforeSet)await options.beforeSet();
      writes.push(structuredClone(patch));Object.assign(data,structuredClone(patch));
    }
  }}};
  if(!options.off)chrome.downloads=options.partial||downloads;
  const context=vm.createContext({chrome,crypto:webcrypto,TextEncoder,URL,Uint8Array});
  for(const s of scripts)s.runInContext(context);
  const history=context.PCMediaHistory;
  return {history,data,writes,queries,items,downloads,permissions,chrome,
    inspect:async(...urls)=>[...await history.inspect(urls)],
    grant(){
      chrome.downloads=downloads;
      permissions.onAdded.emit({permissions:['downloads']});
    },
    revoke(){
      delete chrome.downloads;
      permissions.onRemoved.emit({permissions:['downloads']});
    },
    change(id,state,error){
      downloads.onChanged.emit({id,state:{current:state},error:error?{current:error}:undefined});
    }
  };
}

test('directory marks survive restart as bounded, token-independent fingerprints only',async()=>{
  const keys=Array.from({length:5000},(_,i)=>hash(String(i)));
  const w=start({pcMediaSaved:keys.slice(),other:'untouched'});
  await w.history.completed(a+'?token=private#section');
  await w.history.completed(a+'?token=second');
  assert.equal(w.data.pcMediaSaved.length,5000);
  assert.equal(w.data.pcMediaSaved[0],keys[1]);
  assert.equal(w.data.pcMediaSaved.at(-1),hash(a));
  assert.ok(w.data.pcMediaSaved.every(k=>/^[a-f0-9]{64}$/.test(k)));
  assert.doesNotMatch(JSON.stringify(w.writes),/token|private|second|pikabu|https|mountains/);
  const next=start(w.data);
  assert.deepEqual(await next.inspect(a,a+'?expires=99',b,a.replace('cs5','cs6'),a.replace('jpg','webp')),['saved','saved','','','']);
  await next.history.clear();
  assert.equal(w.data.other,'untouched');assert.deepEqual(w.data.pcMediaSaved,[]);
  assert.deepEqual(await next.inspect(a),['']);assert.deepEqual(next.queries,[]);
});

test('Chrome starts pending, finishes only on success and publishes changes without private metadata',async()=>{
  const w=start({}, {items:[[81,{state:'in_progress',url:a,filename:'D:/Private/demo.jpg'}]]});
  await w.history.started(a+'?token=signed',81);
  assert.deepEqual(w.data.pcMediaPending,{'81':hash(a)});
  assert.deepEqual(await w.inspect(b,a,a+'?token=new'),['','pending','pending']);
  w.change(999,'complete');w.downloads.onErased.emit(999);w.change(81,'in_progress');
  assert.deepEqual(await w.inspect(a),['pending']);
  assert.deepEqual(w.queries,[{id:81}]);assert.equal(w.writes.length,1);
  w.change(81,'complete');w.change(81,'complete');w.downloads.onErased.emit(81);
  assert.deepEqual(await w.inspect(a),['saved']);
  assert.deepEqual(w.writes,[{pcMediaPending:{'81':hash(a)}},{pcMediaSaved:[hash(a)],pcMediaPending:{}}]);
  assert.doesNotMatch(JSON.stringify(w.writes),/pikabu|token|signed|Private|https/);
});

test('early completion before tracking, during registration or during a stale search result',async()=>{
  const fast=start({},{items:[[20,{state:'complete',url:a+'?v=2'}]]});
  fast.change(20,'complete');
  await fast.history.started(a,20);
  assert.deepEqual(await fast.inspect(a),['saved']);
  assert.deepEqual(fast.queries,[{id:20}]);
  const early=start();
  const task=early.history.started(b,21);
  early.change(21,'complete');
  await task;
  assert.deepEqual(await early.inspect(b),['saved']);
  await early.history.started(c,23);
  assert.deepEqual(await early.inspect(c),['pending']);
  early.change(23,'complete');
  assert.deepEqual(await early.inspect(c),['saved']);
  let entered;
  const searchStarted=new Promise(resolve=>{entered=resolve});
  const flight=start({},{search:()=>new Promise(resolve=>entered(resolve))});
  const running=flight.history.started(c,22);
  const resume=await searchStarted;
  assert.deepEqual(flight.data.pcMediaPending,{22:hash(c)});
  flight.change(22,'interrupted','USER_CANCELED');
  resume([{id:22,state:'complete'}]);await running;
  assert.deepEqual(await flight.inspect(c),['']);assert.deepEqual(flight.data.pcMediaPending,{});
});

test('cancelled, failed and erased jobs never create a saved mark, even with repeated URLs',async()=>{
  const w=start({},{items:[30,31,32,33].map(id=>[id,{state:'in_progress'}])});
  await Promise.all([w.history.started(a,30),w.history.started(a,31),w.history.started(b,32),w.history.started(c,33)]);
  w.change(30,'interrupted','USER_CANCELED');w.downloads.onErased.emit(32);
  w.downloads.onChanged.emit({id:33,error:{current:'NETWORK_FAILED'}});
  assert.deepEqual(await w.inspect(a,b,c),['pending','','']);
  assert.deepEqual(w.data.pcMediaPending,{31:hash(a)});
  w.change(31,'interrupted');w.change(31,'complete');
  assert.deepEqual(await w.inspect(a,b,c),['','','']);
  assert.equal(w.data.pcMediaSaved,undefined);
});

test('worker restart queries only its own pending IDs, handles missing items and recovers a successful one',async()=>{
  const jobs=[a,b,c,a,b,c,a];
  const one=start({},{items:jobs.map((url,i)=>[100+i,{state:'in_progress',url}])});
  await Promise.all(jobs.map((url,i)=>one.history.started(url,100+i)));
  const two=start(one.data,{items:[
    [100,{state:'complete',url:a+'?token=refreshed',byExtensionId:'local-pikaclean'}],
    [101,{state:'interrupted',url:b}],[102,{state:'in_progress',url:c}],
    [104,{state:'complete',url:b,byExtensionId:'another-extension'}],
    [105,{state:'complete',url:b}],[106,{state:'complete',error:'FILE_FAILED'}],
    [777,{state:'complete',url:b}]
  ]});
  assert.deepEqual(await two.inspect(b,a,c),['','saved','pending']);
  assert.deepEqual(two.queries,jobs.map((_,i)=>({id:100+i})));
  assert.deepEqual(two.data.pcMediaPending,{'102':hash(c)});
  assert.deepEqual(two.data.pcMediaSaved,[hash(a)]);
  two.change(102,'complete');
  assert.deepEqual(await two.inspect(c),['saved']);
});

test('only our completed image job may have a shortened 1024-character data URL',async()=>{
  const full='data:image/png;base64,'+'a'.repeat(2048),url=full.slice(0,1024);
  const data={pcMediaPending:{30:hash(full),31:hash('other'),32:hash('missing'),33:hash('wrong')}};
  const own={state:'complete',byExtensionId:'local-pikaclean',url};
  const w=start(data,{items:[[30,own],[31,{...own,byExtensionId:'foreign'}],
    [32,{...own,byExtensionId:undefined}],[33,{...own,url:url.slice(0,-1)}]]});
  await w.inspect(a);
  assert.deepEqual(data.pcMediaSaved,[hash(full)]);
  assert.deepEqual(data.pcMediaPending,{});
  assert.doesNotMatch(JSON.stringify(w.writes),/data:image/);
});

test('a concurrent cancellation wins over a stale restart search result',async()=>{
  let release;
  const waiting=new Promise(resolve=>{release=resolve});
  const w=start({pcMediaPending:{15:hash(a),16:hash(b)}},{search:async id=>{
    await waiting;
    return [{id,state:'complete'}];
  }});
  w.change(15,'interrupted','USER_CANCELED');
  await waitTurn();w.downloads.onErased.emit(16);release();
  assert.deepEqual(await w.inspect(a,b),['','']);
  assert.deepEqual(w.data.pcMediaPending,{});
  assert.equal(w.data.pcMediaSaved,undefined);
});

test('optional permission can be granted later, revoked, then granted again without duplicate listeners',async()=>{
  const w=start({pcMediaPending:{11:hash(a)}},{off:true,items:[[11,{state:'complete'}],[12,{state:'in_progress'}]]});
  assert.deepEqual(await w.inspect(a),['pending']);assert.deepEqual(w.queries,[]);
  w.grant();
  assert.deepEqual(await w.inspect(a),['saved']);
  assert.equal(w.downloads.onChanged.count(),1);assert.equal(w.downloads.onErased.count(),1);
  await w.history.started(b,12);
  w.revoke();w.items.set(12,{state:'complete'});
  assert.equal(w.downloads.onChanged.count(),0);assert.equal(w.downloads.onErased.count(),0);
  w.change(12,'complete');assert.deepEqual(await w.inspect(b),['pending']);
  w.grant();w.grant();
  assert.deepEqual(await w.inspect(a,b),['saved','saved']);
  assert.equal(w.downloads.onChanged.count(),1);assert.equal(w.downloads.onErased.count(),1);
  assert.ok(w.queries.every(q=>Object.keys(q).length===1&&[11,12].includes(q.id)));
});

test('old mocks, invalid IDs and untrusted links do not initiate download tracking',async()=>{
  for(const partial of [{download(){}},{onChanged:event()},{search(){throw Error('must not run')}}]){
    const w=start({},{partial});
    await w.history.started(a,5);
    assert.deepEqual(await w.inspect(a),['']);
    assert.deepEqual(w.writes,[]);
    await w.history.completed(b);
    assert.deepEqual(await w.inspect(b),['saved']);
  }
  const w=start();
  for(const id of ['1',undefined,null,-1,1.1,NaN,2**40])await w.history.started(a,id);
  await w.history.started('https://outside.invalid/x.jpg',8);
  await w.history.completed('file:///D:/private.jpg');
  assert.deepEqual(w.writes,[]);assert.deepEqual(w.queries,[]);
});

test('clear affects only saved keys and later success can become saved again',async()=>{
  const w=start({},{items:[[71,{state:'in_progress'}],[72,{state:'in_progress'}]]});
  await Promise.all([w.history.started(a,71),w.history.completed(a),w.history.started(b,72)]);
  assert.deepEqual(await w.inspect(a,b),['saved','pending']);
  const clear=w.history.clear();w.change(71,'complete');
  await clear;
  assert.deepEqual(await w.inspect(a,b),['saved','pending']);
  assert.deepEqual(w.data.pcMediaPending,{72:hash(b)});
  await w.history.clear();
  assert.deepEqual(await w.inspect(a,b),['','pending']);
  w.change(72,'complete');await w.history.completed(c);
  assert.deepEqual(w.data.pcMediaSaved,[hash(b),hash(c)]);
});

test('storage failure does not poison later operations, transient search failure is not completion',async()=>{
  let failed=false;
  const w=start({},{beforeSet(){if(!failed){failed=true;throw Error('storage error')}}});
  await assert.rejects(w.history.completed(a),/storage error/);
  await w.history.completed(b);
  assert.deepEqual(await w.inspect(a,b),['','saved']);
  const offline=start({},{search(){throw Error('access unavailable')}});
  await offline.history.started(c,98);
  assert.deepEqual(await offline.inspect(c),['pending']);
  const retry=start(offline.data,{items:[[98,{state:'complete',url:c}]]});
  assert.deepEqual(await retry.inspect(c),['saved']);
});
