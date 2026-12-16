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
// 1) strip fills the whole bar
console.log('strip size:', await page.evaluate(() => {
  const p = document.getElementById('player').getBoundingClientRect();
  const c = document.getElementById('p-viz');
  return { h: c.clientHeight, w: c.clientWidth, playerH: p.height };
}));
// 2) adjust without opening lyrics
await page.click('#p-viz-toggle');
await page.waitForTimeout(400);
console.log('popover open:', await page.evaluate(() => !document.getElementById('viz-pop').hidden));
await page.click('#viz-pop [data-viz-style="wave"]');
await page.waitForTimeout(300);
console.log('style now:', await page.evaluate(() => localStorage.getItem('efmdVizStyle')));
await page.evaluate(() => { const r = document.getElementById('viz-pop-sens'); r.value = '1.8'; r.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(300);
console.log('sens label:', await page.textContent('#viz-pop-sens-value'), '| stored:', await page.evaluate(() => localStorage.getItem('efmdVizSens')));
await page.screenshot({ path: 'docs/screens/198-viz-popover.png' });
// 3) open lyrics: spectrum must keep running on both surfaces
await page.click('#p-viz-toggle'); // close popover
await page.waitForTimeout(200);
await page.click('#player-title');
await page.waitForTimeout(1600);
const both = await page.evaluate(() => {
  const inkOf = (id) => {
    const c = document.getElementById(id);
    if (!c || c.hidden) return 'hidden';
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 30) n++;
    return n;
  };
  return { strip: inkOf('p-viz'), np: inkOf('np-viz') };
});
console.log('with lyrics open:', JSON.stringify(both));
await page.screenshot({ path: 'docs/screens/199-lyrics-strip-live.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
