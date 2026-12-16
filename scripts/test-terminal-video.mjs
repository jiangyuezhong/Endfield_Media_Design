import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await page.waitForSelector('#stage[data-mode="archive"]');
await page.waitForTimeout(3200);

const videoIndex = await page.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  let idx = 0;
  for (const c of lib.collections) {
    const d = await (await fetch('/api/collections/' + encodeURIComponent(c.id))).json();
    for (const item of d.collection.items) {
      if (item.kind === 'video') return idx;
      idx++;
    }
  }
  return -1;
});
console.log('video index:', videoIndex);
await page.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, videoIndex);
await page.waitForTimeout(3000);
await page.screenshot({ path: 'docs/screens/152-terminal-video-detail.png' });
console.log('kind:', await page.textContent('#album-zone-kind'));
console.log('frames in panel:', await page.locator('.frames-strip img').count());

await page.click('[data-action="play-video"]');
await page.waitForTimeout(900);
console.log('overlay hidden:', await page.evaluate(() => document.getElementById('video-stage').hidden));
console.log('video src:', await page.getAttribute('#video-el', 'src'));
await page.screenshot({ path: 'docs/screens/153-terminal-video-playing.png' });
await page.waitForTimeout(1200);
console.log('video playing:', await page.evaluate(() => { const v = document.getElementById('video-el'); return v && !v.paused && v.currentTime > 0; }));

await page.keyboard.press('Escape');
await page.waitForTimeout(900);
console.log('overlay closed:', await page.evaluate(() => document.getElementById('video-stage').hidden));
await page.screenshot({ path: 'docs/screens/154-terminal-video-closed.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
