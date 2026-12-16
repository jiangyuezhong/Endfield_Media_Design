import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('console', (m) => console.log('CONSOLE', m.type(), m.text()));
await page.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await page.waitForTimeout(3500);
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
await page.click('#dp-play');
await page.waitForTimeout(2000);
console.log('canvas ctx present:', await page.evaluate(() => Boolean(document.getElementById('detail-viz').getContext('2d'))));
console.log('audio state:', await page.evaluate(() => { const a = document.getElementById('detail-audio'); return { paused: a.paused, muted: a.muted, volume: a.volume, src: a.currentSrc.slice(0, 60), ctxState: window.__vizctx || null }; }));
await browser.close();
