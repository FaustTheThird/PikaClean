// An isolated Chromium test session. No live HTTP or public Pikabu requests.
const {chromium}=require('playwright');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const ext=path.join(root,'extension'),demo=path.join(root,'demo');
const artifacts=path.join(root,'verification');
const fixtureURL='https://pikabu.ru/';
const ownAssets=new Set(['sample.js','layout.css','concept.png']);
// Same fictional authors, in the same order, as demo/sample.js.
const scores=[12640,10000,222,8230,723,null,11780,18500,6500,30,300];
function profileHTML(id,score) {
  const value=score===null?'—':score.toLocaleString('ru-RU');
  return '<!doctype html><meta charset="utf-8"><div class="page-profile">'+
    '<div class="profile" data-user-id="'+id+'"><div class="profile__digitals">'+
    '<span class="profile__digital hint" aria-label="'+value+' рейтинг">'+
    '<b>'+value+'</b><span>рейтинг</span></span></div></div></div>';
}
async function launch(extensionDir=ext) {
  const ctx=await chromium.launchPersistentContext('',{
    channel:'chromium',headless:true,locale:'ru-RU',viewport:{width:1536,height:1024},
    args:['--disable-extensions-except='+extensionDir,'--load-extension='+extensionDir,
      '--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking','--no-default-browser-check']
  });
  fs.mkdirSync(artifacts,{recursive:true});
  const unexpected=[],errors=[],profiles=[];
  await ctx.route('**/*',async r=>{
    const url=new URL(r.request().url());
    if (url.protocol==='file:' || url.protocol==='chrome-extension:') return r.continue();
    if (url.origin===new URL(fixtureURL).origin) {
      if (url.pathname==='/'||url.pathname==='/story/control') return r.fulfill({path:path.join(demo,'index.html')});
      const match=/^\/@sample(400\d|4010)$/.exec(url.pathname);
      if (match && r.request().method()==='GET' && !url.search) {
        const id=Number(match[1]);
        profiles.push(url.pathname);
        return r.fulfill({contentType:'text/html; charset=utf-8',body:profileHTML(id,scores[id-4000])});
      }
      const name=url.pathname.replace(/^\/(?:story\/)?/,'');
      if(ownAssets.has(name)) return r.fulfill({path:path.join(demo,name)});
      if(name==='favicon.ico') return r.fulfill({status:204});
    }
    unexpected.push(url.hostname+url.pathname);
    await r.abort();
  });
  ctx.on('weberror',err=>{errors.push(err.error().message);console.error(err.error().stack)});
  const page=ctx.pages()[0]||await ctx.newPage();
  const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000});
  const patch=data=>sw.evaluate(v=>chrome.storage.local.set(v),data);
  const get=()=>sw.evaluate(()=>chrome.storage.local.get(null));
  page.setDefaultTimeout(4500);
  return {ctx,page,sw,patch,get,unexpected,errors,profiles};
}
module.exports={launch,fixtureURL,artifacts,demo,ext,pathToFileURL,profileHTML};
