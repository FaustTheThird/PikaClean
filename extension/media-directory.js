// Shared by the extension's options page and MV3 worker. A directory handle
// is a structured clone, never a path which can be copied into an export.
(() => {
  'use strict';
  const database='PikaClean.media-directory',table='directories',key='destination';
  const access={mode:'readwrite'};

  function transaction(mode,run){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open(database,1);
      open.onupgradeneeded=()=>open.result.createObjectStore(table);
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result;
        try{
          const tx=db.transaction(table,mode);
          const request=run(tx.objectStore(table));
          tx.oncomplete=()=>resolve(request.result);
          tx.onabort=()=>reject(tx.error||new Error('Не удалось сохранить выбор папки.'));
        }catch(error){reject(error)}
        finally{db.close()}
      };
    });
  }
  async function read(){
    const handle=await transaction('readonly',store=>store.get(key));
    return handle?.kind==='directory'?handle:null;
  }
  async function forget(){
    await transaction('readwrite',store=>store.delete(key));
  }
  async function choose(){
    if(typeof globalThis.showDirectoryPicker!=='function')
      throw new DOMException('Выбор папки недоступен в этом браузере.','NotSupportedError');
    // Call the picker before yielding the user gesture to any IndexedDB work.
    const handle=await globalThis.showDirectoryPicker(access);
    if(handle?.kind!=='directory'||await handle.queryPermission(access)!=='granted')
      throw new DOMException('Нет права записи в эту папку.','NotAllowedError');
    await transaction('readwrite',store=>store.put(handle,key));
    return handle.name;
  }
  async function grant(handle){
    try{return handle?.kind==='directory'&&await handle.requestPermission(access)==='granted'}
    catch{return false}
  }

  // Reject, rather than rewriting, invalid input. In particular no drive
  // prefixes, alternate data streams, reserved Windows devices or traversal.
  const device=/^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|(?:com|lpt)[\d¹²³]) *(?:\.|$)/i;
  const unsafe=/[\\/:*?"<>|\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u;
  function validate(parts){
    if(!Array.isArray(parts)||!parts.length||parts.length>16)throw new TypeError('Неверный путь к файлу.');
    for(const name of parts){
      if(typeof name!=='string'||!name.length||name.length>255||name!==name.trim()||
         name.endsWith('.')||unsafe.test(name)||device.test(name))throw new TypeError('Недопустимое имя файла или подпапки.');
    }
    return parts.slice();
  }
  function numbered(name,n){
    if(!n)return name;
    const dot=name.lastIndexOf('.');
    const suffix=' ('+n+')'+(dot>0?name.slice(dot):'');
    if(suffix.length>=255)throw new TypeError('Слишком длинное расширение файла.');
    const stem=name.slice(0,dot>0?dot:name.length).slice(0,255-suffix.length).replace(/[\ud800-\udbff]$/,'');
    if(!stem)throw new TypeError('Слишком длинное имя файла.');
    return stem+suffix;
  }

  // Keep the lock only while reserving a unique empty file. Other downloads
  // can stream concurrently, including from another extension context.
  let serial=Promise.resolve();
  function reserve(dir,name){
    async function find(){
      for(let n=0;n<10000;n++){
        const candidate=numbered(name,n);
        try{
          await dir.getFileHandle(candidate);
          continue; // An existing zero-byte file is still a user's file.
        }catch(error){
          if(error.name==='TypeMismatchError')continue; // a directory
          if(error.name!=='NotFoundError')throw error;
        }
        const file=await dir.getFileHandle(candidate,{create:true});
        const entry=await file.getFile();
        if(entry.size)continue;
        return {file,name:candidate,time:entry.lastModified};
      }
      throw new Error('В папке слишком много файлов с таким именем.');
    }
    if(navigator.locks?.request)return navigator.locks.request('PikaClean.reserve-media',find);
    const task=serial.then(find);serial=task.catch(()=>{});return task;
  }
  async function unchanged(dir,slot){
    const current=await dir.getFileHandle(slot.name);
    if(!await current.isSameEntry(slot.file))return false;
    const entry=await current.getFile();
    return !entry.size&&entry.lastModified===slot.time;
  }
  async function write(handle,parts,stream){
    const reader=stream.getReader();
    let dir=handle,out,slot;
    try{
      const path=validate(parts);
      const leaf=path.pop();
      if(handle?.kind!=='directory'||await handle.queryPermission(access)!=='granted')
        throw new DOMException('Папка недоступна для записи.','NotAllowedError');
      while(true){
        const {value,done}=await reader.read();
        if(done)break;
        if(!(value instanceof Uint8Array))throw new TypeError('Ожидался поток байтов.');
        if(!value.byteLength)continue;
        // Don't create even a placeholder for a failed or empty response.
        if(!out){
          for(const name of path)dir=await dir.getDirectoryHandle(name,{create:true});
          slot=await reserve(dir,leaf);
          out=await slot.file.createWritable({mode:'exclusive'});
        }
        await out.write(value);
      }
      if(!out)throw new Error('Пикабу вернул пустой файл.');
      if(!await unchanged(dir,slot))throw new Error('Файл изменился во время загрузки.');
      await out.close();
      return [...path,slot.name].join('/');
    }catch(error){
      try{await reader.cancel(error)}catch{}
      try{await out?.abort()}catch{}
      // Never delete a parent directory or an existing, modified or replaced
      // file. Revoked permissions can prevent cleaning up our empty slot.
      if(slot)try{if(await unchanged(dir,slot))await dir.removeEntry(slot.name)}catch{}
      throw error;
    }finally{reader.releaseLock()}
  }
  function folderParts(value='PikaClean'){
    if(typeof value!=='string'||value.length>120)throw new TypeError('Неверное имя папки.');
    const parts=validate(value.split(/[\\/]/));
    if(parts.length>12)throw new TypeError('Слишком много подпапок.');
    return parts;
  }
  const accessToMedia={origins:['https://*.pikabu.ru/*']};
  const accessToDownloads={permissions:['downloads']};
  globalThis.PCMediaDirectory=Object.freeze({choose,read,forget,grant,validate,write,folderParts,accessToMedia,accessToDownloads});
})();
