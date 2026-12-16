import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE:', m.text()); });
await page.goto('http://127.0.0.1:8790/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await page.waitForTimeout(5000);
const idx = await page.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  let i = 0;
  for (const c of lib.collections) {
    const d = await (await fetch('/api/collections/' + encodeURIComponent(c.id))).json();
    for (const it of d.collection.items) { if (it.kind === 'video') return i; i++; }
  }
  return -1;
});
await page.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, idx);
await page.waitForTimeout(3000);
const info = await page.evaluate(() => {
  const figs = [...document.querySelectorAll('.video-card-frames figure')];
  return figs.map((f) => ({
    display: getComputedStyle(f).display,
    html: f.innerHTML.slice(0, 120),
    img: f.querySelector('img') ? { complete: f.querySelector('img').complete, nw: f.querySelector('img').naturalWidth, err: f.querySelector('img').getAttribute('onerror') } : null,
  }));
});
console.log(JSON.stringify(info, null, 1));
const resp = await page.evaluate(async () => (await fetch('/api/poster/MDgg6KeG6aKR?frame=mid&w=1200')).status);
console.log('poster status:', resp);
await browser.close();
