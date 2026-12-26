// Measure the actual SVGs inside the controls, not just their flex items.
// Open the extension's shadow roots only in the local, offline demo.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch,demo,pathToFileURL,artifacts}=require('./harness.cjs');

(async()=>{
  const {ctx,page,unexpected,errors}=await launch();
  try{
    await page.addInitScript(()=>{
      if(location.protocol!=='file:')return;
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(options){return attach.call(this,{...options,mode:'open'})};
    });
    await page.goto(pathToFileURL(path.join(demo,'index.html')).href);
    const card=page.locator('article[data-story-id="1000"]');
    const footer=card.locator('.story__footer');
    const media=footer.locator('.story__tools > [data-pc-ui=media]');
    await card.locator('[data-pc-ui=media]').waitFor();
    await page.addStyleTag({content:
      '.story__footer{padding:0 24px;gap:0;display:flex;align-items:center;border-top:1px solid #474f54}'+
      '.story__footer .story__tools{display:flex;align-items:stretch;height:var(--row);gap:0}'+
      '.story__tools :is(.story__save,.story__share){display:flex;align-items:center;color:#757880}'+
      '.story__tools .story__save{align-self:center;padding:8px}'+
      '.story__tools .story__share{padding:8px 16px}'+
      '.story__tools .story__comments-link{padding:8px 16px 8px 0;gap:8px;align-items:center;font-size:13px;color:#8f939d}'+
      '.story__tools :is(.story__save,.story__share,.story__comments-link) svg{display:block;width:20px;height:21px}'
    });
    await footer.evaluate(node=>{
      node.innerHTML='<div class="story__tools" style="--row:40px">'+
        '<a class="story__comments-link" href="#comments"><svg><use href="#comment"/></svg>36</a>'+
        '<button type="button" class="story__save" aria-label="Сохранить"><svg><use href="#save"/></svg></button>'+
        '<button type="button" class="story__share" aria-label="Поделиться"><svg><use href="#share"/></svg></button></div>';
    });
    await media.getByRole('button',{name:'Скачать медиа из поста'}).waitFor();
    await footer.scrollIntoViewIfNeeded();
    const results=[];
    for(const height of [40,48]){
      const metrics=await footer.locator('.story__tools').evaluate(async(bar,height)=>{
        bar.style.setProperty('--row',height+'px');
        await document.fonts.ready;
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
        const row=bar.getBoundingClientRect();
        const measure=n=>{
          const rect=n.getBoundingClientRect();
          return {x:rect.x-row.x+rect.width/2,y:rect.y-row.y+rect.height/2,w:rect.width,h:rect.height};
        };
        const host=bar.querySelector('[data-pc-ui=media]');
        const items=[bar.querySelector('.story__save'),bar.querySelector('.story__share'),host.shadowRoot.querySelector('button')];
        return {height:row.height,footer:bar.parentElement.getBoundingClientRect().height,host:measure(host),
          buttons:items.map(measure),icons:items.map(b=>measure(b.querySelector('svg')))};
      },height);
      results.push(metrics);
    }
    for(const [index,{height,buttons,icons,host,footer}] of results.entries()){
      assert.equal(height,[40,48][index]);
      assert.equal(footer,height+1);
      assert.deepEqual(buttons.slice(0,2).map(b=>[b.w,b.h]),[[36,37],[52,height]]);
      const state=JSON.stringify({height,buttons,icons,host});
      for(const row of [buttons,icons]){
        assert.ok(row.every(n=>n.w>0&&n.h>0&&Math.abs(n.y-height/2)<=.5),'Vertical centres differ '+state);
        assert.ok(Math.abs((row[2].x-row[1].x)-(row[1].x-row[0].x))<=.5,'Uneven horizontal spacing '+state);
        assert.ok(Math.abs((row[1].x-row[0].x)-44)<=.5,'Native controls shifted '+state);
      }
      assert.equal(host.w,36,'Incorrect width of media slot '+state);
      assert.ok(Math.abs(buttons[2].x-icons[2].x)<=.5,'Download icon outside the button centre '+state);
      console.log('PASS footer '+height+'px, centres '+icons.map(n=>n.x+','+n.y).join(' · '));
    }
    assert.equal(await media.count(),1);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    const box=await card.boundingBox(),rows=await footer.boundingBox();
    const top=Math.floor(rows.y-87),bottom=Math.ceil(box.y+box.height);
    assert.ok(top>=0&&bottom<=page.viewportSize().height,'Post footer not in view');
    await page.screenshot({path:path.join(artifacts,'media-align.png'),animations:'disabled',
      clip:{x:Math.floor(box.x),y:top,width:Math.ceil(box.width),height:bottom-top}});
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
