import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];
const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
page.on('pageerror', (e) => errors.push(String(e)));
// phone server list page with audio
await page.goto('http://127.0.0.1:8790/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const href = await page.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  const c = lib.collections.find((c) => c.counts.tracks > 0);
  return c ? '/folder/' + encodeURIComponent(c.id) : null;
});
if (href) {
  await page.goto('http://127.0.0.1:8790' + href, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const row = await page.$('[data-track-index]');
  if (row) {
    await row.click();
    await page.waitForTimeout(1500);
    const ink = await page.evaluate(() => {
      const c = document.getElementById('p-viz');
      if (!c || c.hidden) return 'hidden';
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 30) n++;
      return n;
    });
    console.log('phone list viz ink:', ink, '| playing:', await page.evaluate(() => !document.getElementById('audio').paused));
    await page.screenshot({ path: 'docs/screens/183-phone-list-viz.png' });
  }
}
// terminal landscape visualizer
const term = await browser.newPage({ viewport: { width: 844, height: 390 } });
term.on('pageerror', (e) => errors.push(String(e)));
await term.goto('http://127.0.0.1:8790/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await term.waitForTimeout(5000);
const idx = await term.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  let i = 0;
  for (const c of lib.collections) {
    const d = await (await fetch('/api/collections/' + encodeURIComponent(c.id))).json();
    for (const it of d.collection.items) { if (it.kind === 'audio') return i; i++; }
  }
  return -1;
});
if (idx >= 0) {
  await term.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, idx);
  await term.waitForTimeout(3500);
  await term.evaluate(() => document.getElementById('dp-play')?.click());
  await term.waitForTimeout(1500);
  const ink = await term.evaluate(() => {
    const c = document.getElementById('detail-viz');
    if (!c) return 'missing';
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 30) n++;
    return n;
  });
  console.log('phone terminal viz ink:', ink);
  await term.screenshot({ path: 'docs/screens/184-phone-terminal-viz.png' });
}
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
