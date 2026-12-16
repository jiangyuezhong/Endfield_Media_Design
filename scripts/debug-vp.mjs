import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
await page.goto('http://127.0.0.1:8790/folder/MDgg6KeG6aKR', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.click('.video-card');
await page.waitForTimeout(1200);
console.log(JSON.stringify(await page.evaluate(() => ({
  facts: [...document.querySelectorAll('.vp-meta .ef-facts li')].map(l => ({ text: l.textContent, display: getComputedStyle(l).display, color: getComputedStyle(l).color })),
  metaHTML: document.querySelector('.vp-meta').innerHTML.slice(0, 400),
}))));
await browser.close();
