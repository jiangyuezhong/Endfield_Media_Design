import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
await page.goto('http://127.0.0.1:8790/folder/MDgg6KeG6aKR', { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await page.click('.video-card');
await page.waitForTimeout(1000);
const html = await page.evaluate(() => document.querySelector('#videoplayer .vp-body').outerHTML.replace(/\s+/g, ' ').slice(0, 1200));
console.log(html);
console.log(await page.evaluate(() => {
  const m = document.querySelector('#videoplayer .np-facts');
  const s = getComputedStyle(m);
  return JSON.stringify({ display: s.display, position: s.position, marginTop: s.marginTop, parent: m.parentElement.className });
}));
await browser.close();
