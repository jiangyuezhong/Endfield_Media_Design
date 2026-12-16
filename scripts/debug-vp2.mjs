import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
await page.goto('http://127.0.0.1:8790/folder/MDgg6KeG6aKR', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.click('.video-card');
await page.waitForTimeout(1200);
const boxes = await page.evaluate(() => {
  const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height) }; };
  return { meta: pick('.vp-meta'), h3: pick('#video-name'), facts: pick('.np-facts'), notes: pick('.media-notes'), dialog: pick('.vp-shell') };
});
console.log(JSON.stringify(boxes));
await page.screenshot({ path: 'docs/screens/166-vp-layout.png' });
await browser.close();
