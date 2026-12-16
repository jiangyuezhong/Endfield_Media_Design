import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
await page.click('#open-sd');
await page.waitForTimeout(2000);
console.log('badge:', await page.textContent('#sd-badge'));
console.log('models:', await page.evaluate(() => [...document.getElementById('sd-model').options].map((o) => o.value).slice(0, 2)));
await page.fill('#sd-prompt', 'night sea, old observatory, muted film colors, cinematic still');
await page.fill('#sd-negative', 'lowres, blurry, text, watermark');
await page.fill('#sd-steps', '8');
await page.fill('#sd-folder', 'AI 生成');
await page.click('#sd-generate');
const started = Date.now();
for (let i = 0; i < 120; i++) {
  await page.waitForTimeout(2000);
  const badge = await page.textContent('#sd-badge');
  if (badge.includes('完成') || badge.includes('失败') || badge.includes('超时')) break;
}
console.log('elapsed(s):', Math.round((Date.now() - started) / 1000), '| badge:', await page.textContent('#sd-badge'));
console.log('results:', await page.evaluate(() => document.querySelectorAll('#sd-results figure').length));
console.log('caption:', await page.evaluate(() => document.querySelector('#sd-results figcaption')?.textContent.trim()));
await page.screenshot({ path: 'docs/screens/251-sd-real-result.png' });
const openBtn = await page.$('[data-sd-open]');
if (openBtn) {
  await openBtn.click();
  await page.waitForTimeout(1500);
  console.log('viewer open:', await page.evaluate(() => document.getElementById('viewer').open));
  await page.screenshot({ path: 'docs/screens/252-sd-result-viewer.png' });
}
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
