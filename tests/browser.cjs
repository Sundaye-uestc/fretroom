// Optional end-to-end test. Supply Playwright and a browser with H.264 support.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({headless:true, channel:process.env.BROWSER_CHANNEL || 'chrome',
    args:['--mute-audio']});
  try {
    const page = await browser.newPage({viewport:{width:1400, height:960}});
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    page.on('requestfailed', r=>{
      if (!r.failure().errorText.includes('ABORTED')) errors.push(r.url());
    });
    page.setDefaultTimeout(6500);
    const url = pathToFileURL(path.resolve(__dirname,'../dist/index.html')).href;
    const click = q=>page.locator(q).click();
    const shot = name=>process.env.OUT_DIR && page.screenshot({path:path.join(process.env.OUT_DIR, name+'.png')});
    await page.goto(url);
    await page.locator('.hero').waitFor();
    assert.equal(await page.locator('article.song').count(), 1);
    await shot('library');
    await click('.hero [data-act="play"]');
    await page.waitForFunction(()=>document.querySelector('video')?.readyState >= 2);
    await click('.pr-play');
    await click('.pr-next');
    await page.waitForFunction(()=>document.querySelector('video')?.currentTime >= 4.5);
    await page.locator('.pr-speed').selectOption('0.5');
    await click('.pr-loop');
    assert.equal(await page.locator('.pr-loop').getAttribute('aria-pressed'),'true');
    await click('[data-act="guide"]');
    await page.locator('dialog .primer').evaluate(e=>e.decode());
    await click('dialog [data-act="cue"]');
    await page.waitForFunction(()=>document.querySelector('video')?.currentTime>=7.5 &&
      document.querySelector('video').readyState>=2);
    await shot('player');
    await click('[data-act="score"]');
    assert.equal(await page.locator('.sheet').count(), 4);
    await page.locator('.sheet img').evaluateAll(a=>Promise.all(a.map(el=>el.decode())));
    await click('#phrase-4');
    await page.waitForFunction(()=>document.querySelector('video')?.currentTime>=10.5);
    await click('[data-act="files"]');
    await click('dialog [data-act="text"]');
    assert.match(await page.locator('dialog pre').innerText(), /预推/);
    await page.keyboard.press('Escape');
    await click('[data-act="home"]');
    await click('.add');
    await page.locator('input[type=file]').setInputFiles({
      name:'Local study.txt',mimeType:'text/plain',buffer:Buffer.from('G |--5--7--|')
    });
    await page.locator('#import button[type=submit]').click();
    await page.locator('article.custom').waitFor();
    await page.reload();
    await click('article.custom .hit');
    assert.match(await page.locator('#stage pre').innerText(), /5--7/);
    await click('[data-act="files"]');
    await click('[data-act="remove"]');
    await click('#delete');
    await page.locator('.hero').waitFor();
    assert.equal(await page.locator('article.song').count(), 1);
    await page.setViewportSize({width:390,height:830});
    await shot('mobile');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await click('.hero [data-act="play"]');
    await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors, []);
    console.log('OK: offline playback, loop, guide, score, storage, removal and mobile layout');
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1});
