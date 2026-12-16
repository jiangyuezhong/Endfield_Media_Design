import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await page.waitForSelector('#stage[data-mode="archive"]');
await page.waitForTimeout(3000);
const idx = await page.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  let i = 0;
  for (const c of lib.collections) {
    const d = await (await fetch('/api/collections/' + encodeURIComponent(c.id))).json();
    for (const it of d.collection.items) { if (it.kind === 'audio') return i; i++; }
  }
  return -1;
});
await page.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, idx);
await page.waitForTimeout(2500);
console.log('viz wrap visible:', await page.isVisible('.detail-viz-wrap'));
await page.click('#dp-play');
await page.waitForTimeout(1800);
const stats = await page.evaluate(() => {
  const c = document.getElementById('detail-viz');
  const ctx = c.getContext('2d');
  const img = ctx.getImageData(0, 0, c.width, c.height).data;
  let ink = 0;
  for (let i = 3; i < img.length; i += 4) if (img[i] > 40) ink++;
  return { w: c.width, h: c.height, inkPixels: ink, paused: document.getElementById('detail-audio').paused };
});
console.log('canvas:', JSON.stringify(stats));
await page.screenshot({ path: 'docs/screens/180-terminal-visualizer.png' });

// toggle off via settings
await page.click('[data-action="settings"]');
await page.waitForTimeout(800);
await page.evaluate(() => {
  const box = document.querySelector('input[data-pref="visualizer"]');
  box.checked = false;
  box.dispatchEvent(new Event('change', { bubbles: true }));
});
await page.waitForTimeout(500);
console.log('after toggle wrap hidden:', await page.evaluate(() => {
  const wrap = document.querySelector('.detail-viz-wrap');
  return wrap ? wrap.hidden : 'no wrap';
}));
await page.screenshot({ path: 'docs/screens/181-terminal-visualizer-off.png' });
await page.evaluate(() => document.querySelector('[data-action="close-modal"]')?.click());
await page.waitForTimeout(500);
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
