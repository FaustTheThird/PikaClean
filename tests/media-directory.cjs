// Real handles, real IndexedDB and streaming writes inside the disposable
// browser's Origin Private File System. Never open a native picker.
const assert=require('node:assert/strict');
// Long sandbox prefixes can push the extension IndexedDB path past MAX_PATH.
// Playwright creates its own unique temporary folder and removes it on close.
if(process.platform==='win32'&&(process.env.TEMP?.length||0)>80)process.env.TEMP=process.env.TMP=__dirname;
const {launch}=require('./harness.cjs');

(async()=>{
  const {ctx,page,sw,errors,unexpected}=await launch();
  try{
    await page.addInitScript(()=>{
      window.showDirectoryPicker=async options=>{
        if(options.mode!=='readwrite')throw new Error('Expected readwrite');
        return (await navigator.storage.getDirectory()).getDirectoryHandle('Тест',{create:true});
      };
    });
    const center=new URL('center.html',sw.url()).href;
    async function open(){
      await page.goto(center);
      if(!await page.evaluate(()=>!!globalThis.PCMediaDirectory))
        await page.addScriptTag({url:new URL('media-directory.js',center).href});
    }
    await open();
    const first=await page.evaluate(async()=>{
      const m=PCMediaDirectory;
      const before=await m.read(),name=await m.choose();
      const handle=await m.read();
      window.showDirectoryPicker=async()=>{throw new DOMException('Cancel','AbortError')};
      let cancelled=false;
      try{await m.choose()}catch(e){cancelled=e.name==='AbortError'}
      const denied=await m.grant({kind:'directory',requestPermission:async()=> 'denied'});
      return [before,name,await m.grant(handle),cancelled,denied];
    });
    assert.deepEqual(first,[null,'Тест',true,true,false]);
    await open();
    const result=await page.evaluate(async()=>{
      const m=PCMediaDirectory,root=await m.read();
      const nested=await root.getDirectoryHandle('Пост 123',{create:true});
      await nested.getFileHandle('Файл.jpg',{create:true}); // empty user-owned file
      await nested.getDirectoryHandle('Файл (1).jpg',{create:true});
      const original=await nested.getFileHandle('Файл (2).jpg',{create:true});
      const writer=await original.createWritable();await writer.write('keep');await writer.close();
      const text=async name=>(await (await nested.getFileHandle(name)).getFile()).text();
      const write=i=>m.write(root,['Пост 123','Файл.jpg'],new Response('данные '+i).body);
      const paths=await Promise.all([write(1),write(2),write(3)]);
      return [root.name,await text('Файл.jpg'),await text('Файл (2).jpg'),paths.slice().sort(),await Promise.all(paths.map(p=>text(p.split('/')[1])))];
    });
    assert.deepEqual(result,['Тест','','keep',['Пост 123/Файл (3).jpg','Пост 123/Файл (4).jpg','Пост 123/Файл (5).jpg'],['данные 1','данные 2','данные 3']]);
    console.log('PASS picker stub, persisted OPFS handle, canceled selection and three concurrent duplicate writes');
    const invalid=await page.evaluate(async()=>{
      const m=PCMediaDirectory,root=await m.read();
      const bad=[[],[''],['..'],['a/b'],['.'],['a\\b'],['X:'],['CON.jpg'],['a\0b'],['LPT2.png'],['aux.avi'],['name.'],['a '],['a\u202eb'],['z'.repeat(256)],['new','..','p.mp4']];
      for(const path of bad){
        try{await m.write(root,path,new Response('no').body);return path}
        catch(e){if(!(e instanceof TypeError))throw e}
      }
      const denied={kind:'directory',queryPermission:async()=> 'prompt',requestPermission(){throw new Error('Should never prompt')}};
      const errors=[];
      for(const [handle,stream] of [[denied,new Response('no').body],[root,new Response('').body]]){
        try{await m.write(handle,['new','bad.jpg'],stream)}
        catch(e){errors.push(e.name)}
      }
      return [errors,await Array.fromAsync(root.keys())];
    });
    assert.deepEqual(invalid,[['NotAllowedError','Error'],['Пост 123']]);
    const streaming=await page.evaluate(async()=>{
      const m=PCMediaDirectory,root=await m.read();
      const bytes=new Uint8Array(64*1024);bytes.fill(51);
      let i=0;
      const stream=new ReadableStream({pull(c){if(i++<64)c.enqueue(bytes);else c.close()}});
      const name=await m.write(root,['video.mp4'],stream);
      const size=(await (await root.getFileHandle(name)).getFile()).size;
      let j=0,noticed=false;
      const failed=new ReadableStream({async pull(c){
        if(!j++){c.enqueue(bytes);return}
        if(j===2){c.enqueue(bytes);return}
        // With backpressure the first chunk is already being written.
        noticed=(await Array.fromAsync(root.keys())).includes('video (1).mp4');
        c.error(new Error('interrupted'));
      }});
      let reason;
      try{await m.write(root,['video.mp4'],failed)}catch(e){reason=e.message}
      const preserved=(await (await root.getFileHandle(name)).getFile()).size;
      return [size,reason,preserved,noticed,(await Array.fromAsync(root.keys())).sort()];
    });
    assert.deepEqual(streaming,[4194304,'interrupted',4194304,true,['video.mp4','Пост 123'].sort()]);
    console.log('PASS invalid paths, empty stream, denied worker permission without prompting, streamed 4 MiB and interrupted duplicate');
    if(await sw.evaluate(()=>!!globalThis.PCMediaDirectory)){
      const answer=await sw.evaluate(async()=>{
        const handle=await PCMediaDirectory.read();
        return PCMediaDirectory.write(handle,['worker.jpg'],new Response('worker').body);
      });
      assert.equal(answer,'worker.jpg');
      console.log('PASS extension service worker opened the same IndexedDB directory and saved a file');
    }
    const forgotten=await page.evaluate(async()=>{
      const m=PCMediaDirectory,dir=await m.read();
      await m.forget();
      return [await m.read(),(await (await dir.getFileHandle('video.mp4')).getFile()).size];
    });
    assert.deepEqual(forgotten,[null,4194304]);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS forgetting the directory leaves media intact, no external requests');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
