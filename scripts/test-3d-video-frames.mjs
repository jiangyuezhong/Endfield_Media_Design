import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await page.waitForSelector('#stage[data-mode="archive"]');
await page.waitForTimeout(3000);
await page.evaluate(() => window.rhine.select(18));
await page.waitForTimeout(1500);
await page.screenshot({ path: 'docs/screens/155-3d-card-video-frames.png' });
// zoom in by opening detail then back? Instead capture card closeup is fine.
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
