// Read marks locally. Only the button inside a closed shadow root changes,
// so the page cannot read the user's download history from host attributes.
(()=>{
  'use strict';
  const PC=globalThis.PC;
  PC.createMediaMarks=({initial,urlsOf,refreshHover})=>{
    const privateTab=!!chrome.extension?.inIncognitoContext;
    const set=value=>new Set(Array.isArray(value)?value:[]);
    const pendingSet=value=>new Set(Object.values(value||{}));
    let saved=set(privateTab?null:initial?.pcMediaSaved);
    let pending=pendingSet(privateTab?null:initial?.pcMediaPending);
    const entries=new WeakMap(),visible=new Set(),versions=new WeakMap();
    const cache=new Map(),dirty=new Set();
    let frame=0;
    function key(url){
      // Only a digest can outlive an inline photo. Blob URLs are unique to
      // the page, so hash the file they represent, not their temporary UUID.
      if(url.startsWith('data:'))return PC.mediaKey(url);
      const path=url.split('?')[0];
      if(!cache.has(path)){
        if(cache.size>=400)cache.delete(cache.keys().next().value);
        const hash=path.startsWith('blob:')?PC.blobToInline(path).then(PC.mediaKey):PC.mediaKey(path);
        cache.set(path,hash.catch(()=>{cache.delete(path);return ''}));
      }
      return cache.get(path);
    }
    async function keysFor(urls,button,token){
      if(!urls.some(url=>url.startsWith('blob:')||url.startsWith('data:')))return Promise.all(urls.map(key));
      // Large images can each occupy several MiB. Never allocate buffers for
      // the entire gallery at once, and stop if this control has moved on.
      const keys=[];
      for(const url of urls){
        if(versions.get(button)!==token)return [];
        keys.push(await key(url));
      }
      return keys;
    }
    function icon(button,state,title){
      const before=button.hasAttribute('data-pc-saved')?'check':
        button.hasAttribute('data-pc-pending')?'clock':'download';
      if(before!==state){
        button.toggleAttribute('data-pc-saved',state==='check');
        button.toggleAttribute('data-pc-pending',state==='clock');
        button.replaceChildren(PC.uiIcon(state));
      }
      if(button.title!==title){button.title=title;button.setAttribute('aria-label',title)}
    }
    function paint(button,urls,title,all=false,reset=false){
      const token={};
      versions.set(button,token);
      if(reset||!urls.length||(!saved.size&&!pending.size))icon(button,'download',title);
      if(!urls.length||!saved.size&&!pending.size)return;
      keysFor(urls,button,token).then(keys=>{
        // The same hover button can move to another photo before digest resolves.
        if(versions.get(button)!==token)return;
        let done=0,waiting=0;
        for(const k of keys){
          if(saved.has(k))done++;
          else if(pending.has(k))waiting++;
        }
        if(done===keys.length){
          icon(button,'check',(all?'Все файлы уже скачаны':'Файл уже скачан')+'. Shift + клик — скачать ещё раз');
        }else if(done+waiting===keys.length){
          icon(button,'clock','Загрузка ещё идёт');
        }else{
          icon(button,'download',all&&done+waiting?'Скачать оставшиеся файлы · '+(keys.length-done-waiting):title);
        }
      }).catch(()=>{if(versions.get(button)===token)icon(button,'download',title)});
    }
    function flush(){
      frame=0;
      for(const row of dirty){
        if(!visible.has(row)||!row.element.isConnected)continue;
        const urls=saved.size||pending.size?urlsOf(row.card):[];
        paint(row.button,urls,'Скачать медиа из поста',true);
      }
      dirty.clear();
    }
    function update(row){
      if(!row||!visible.has(row))return;
      dirty.add(row);
      if(!frame)frame=requestAnimationFrame(flush);
    }
    // Never scan the whole feed on a completion. Only visible footers need
    // the aggregate state. An individual hover resolves just its own URL.
    const observer=new IntersectionObserver(changes=>{
      for(const change of changes){
        const row=entries.get(change.target);
        if(!row)continue;
        if(change.isIntersecting){
          visible.add(row);
          if(saved.size||pending.size||row.button.hasAttribute('data-pc-saved')||row.button.hasAttribute('data-pc-pending'))update(row);
        }else visible.delete(row);
      }
    },{rootMargin:'180px'});
    function watch(row){
      if(privateTab)return;
      entries.set(row.element,row);observer.observe(row.element);
    }
    function forget(row){
      if(!row)return;
      observer.unobserve(row.element);entries.delete(row.element);
      dirty.delete(row);visible.delete(row);versions.delete(row.button);
    }
    chrome.storage.onChanged.addListener((diff,area)=>{
      if(privateTab||area!=='local'||!(diff.pcMediaSaved||diff.pcMediaPending))return;
      if(diff.pcMediaSaved)saved=set(diff.pcMediaSaved.newValue);
      if(diff.pcMediaPending)pending=pendingSet(diff.pcMediaPending.newValue);
      if(!saved.size&&!pending.size)cache.clear();
      refreshHover();
      for(const row of visible)update(row);
    });
    return {watch,forget,update,paint};
  };
})();
