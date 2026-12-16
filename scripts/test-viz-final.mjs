import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const lib = await (await fetch('http://127.0.0.1:8787/api/library')).json();
const ac = lib.collections.find((c) => c.counts.tracks > 0);
await page.goto('http://127.0.0.1:8787/folder/' + encodeURIComponent(ac.id), { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.click('[data-track-index]');
await page.waitForTimeout(1500);
// player strip back with bars (inverse)
const strip = await page.evaluate(() => {
  const c = document.getElementById('p-viz');
  if (!c || c.hidden) return 'hidden';
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0, light = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 30) n++;
    if (d[i + 3] > 30 && d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200) light++;
  }
  return { ink: n, lightBars: light };
});
console.log('player strip:', JSON.stringify(strip));
await page.click('#player-title');
await page.waitForTimeout(1500);
console.log('style buttons:', await page.evaluate(() => [...document.querySelectorAll('[data-viz-style]')].map(b => b.dataset.vizStyle).join(',')));
await page.click('[data-viz-style="wave"]');
await page.waitForTimeout(700);
const waveTail = await page.evaluate(() => {
  const c = document.getElementById('np-viz');
  const ctx = c.getContext('2d');
  const h = c.height, w = c.width;
  const tail = ctx.getImageData(Math.round(w * 0.8), 0, Math.round(w * 0.2), h).data;
  let n = 0;
  for (let i = 3; i < tail.length; i += 4) if (tail[i] > 30) n++;
  return n;
});
console.log('wave tail ink (last 20%):', waveTail);
await page.screenshot({ path: 'docs/screens/195-viz-final-wave.png' });
await page.click('[data-viz-style="bars"]');
await page.waitForTimeout(400);
// toggle off hides both
await page.click('#p-viz-toggle');
await page.waitForTimeout(400);
console.log('after off:', await page.evaluate(() => ({ strip: document.getElementById('p-viz').hidden, np: document.getElementById('np-viz').hidden })));
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
