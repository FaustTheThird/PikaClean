// Simulate different ways a site can lay out its vote buttons. All assets
// come from the offline fixture, including the example used in the screenshot.
const assert = require('node:assert/strict');
const path = require('node:path');
const {launch, fixtureURL, artifacts} = require('./harness.cjs');

(async () => {
  const {ctx, page, patch, errors, unexpected} = await launch();
  const card = page.locator('[data-story-id="1000"]');
  const size = width => page.setViewportSize({width, height: 1275});
  const measure = () => card.evaluate(el => {
    const box = selector => (selector ? el.querySelector(selector) : el).getBoundingClientRect();
    const article = box(), main = box('.story__main'), rail = box('.story__left');
    const title = el.querySelector('.story__title');
    return {
      card: article.width, main: main.width, body: box('.story__content-inner').width,
      lines: Math.round(title.offsetHeight / parseFloat(getComputedStyle(title).lineHeight)),
      voteInside: rail.left >= article.left && rail.right <= main.left + 1,
      menuInside: el.querySelector('[data-pc-ui="card"]')?.getBoundingClientRect().left >= main.left,
      rail: rail.width, offset: rail.left - article.left
    };
  });
  try {
    await patch({autoHover:false});
    await size(2534);
    await page.goto(fixtureURL);
    await card.locator('[data-pc-ui=card]').waitFor();
    const inline = await measure();
    assert.ok(inline.voteInside && inline.body >= inline.card - 160);
    await page.addStyleTag({content: `
      article.story {position:relative;display:block}
      .story__left {position:absolute;inset:0 auto 0 -78px;width:68px;padding:0}
      .story__scroll {position:sticky;top:8px;width:68px;margin:auto}
      .story__content-inner {overflow-wrap:anywhere}
      .story__left[hidden] {display:none!important}
    `});
    for (const theme of ['clean', 'minimal']) {
      await patch({theme});
      await page.waitForSelector('html[data-pc-skin="' + theme + '"]');
      for (const width of [2534, 1536, 1080, 1024, 720]) {
        await size(width);
        const m = await measure();
        console.log(theme, width, m);
        assert.ok(m.main >= m.card - 100, 'post must fill the remaining width');
        assert.ok(m.body >= m.card - 160, 'text must not fall into the vote column');
        assert.equal(m.lines, 1, 'short headline should stay on one line');
        assert.ok(m.voteInside && m.menuInside, 'controls must stay inside the card');
        if (width === 2534 && theme === 'clean')
          await card.screenshot({path: path.join(artifacts, 'layout.png')});
      }
    }
    await card.locator('.story__left').evaluate(el => el.hidden = true);
    const hidden = await measure();
    assert.ok(hidden.main >= hidden.card - 2, 'no empty column when votes are hidden');
    await card.locator('.story__left').evaluate(el => el.hidden = false);
    await size(2534);
    await patch({theme: 'original'});
    await page.waitForSelector('html[data-pc-skin="original"]');
    const original = await measure();
    assert.equal(original.rail, 68);
    assert.ok(original.offset < 0 && original.main >= original.card - 2);
    await patch({theme: 'clean'});
    await page.waitForSelector('html[data-pc-skin="clean"]');
    await card.locator('.story__rating-up').click();
    assert.equal(await card.locator('.story__rating-count').innerText(), '483');
    await card.locator('.story__user-link').hover();
    await card.locator('[data-pc-ui=rating]').waitFor();
    await page.mouse.move(8, 10);
    assert.equal((await measure()).lines, 1);
    await card.locator('[data-pc-ui=card]').click();
    await page.waitForFunction(() => document.activeElement?.dataset.pcUi === 'flyout');
    await page.keyboard.press('Escape');
    await card.evaluate(el => {
      const wrapper = document.createElement('div');
      wrapper.className = 'page-story__story';
      el.before(wrapper);
      wrapper.append(el);
    });
    await card.locator('[data-pc-ui=card]').waitFor({state:'detached'});
    const standalone = await measure();
    assert.ok(standalone.voteInside && standalone.body >= standalone.card - 160);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS outside, hidden and restored vote controls, theme switching and author chip');
  } finally {await ctx.close()}
})().catch(err => {console.error(err); process.exitCode = 1});
