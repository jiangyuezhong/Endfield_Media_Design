import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:8787/folder/5aCG5qCI5rWL6K-V', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.click('#plugin-nav');
await page.waitForTimeout(700);
await page.click('.plugin-item[data-panel="image-stack"]');
await page.waitForTimeout(1200);
console.log('auto selected:', await page.textContent('#st-count'), '| picks:', await page.evaluate(() => document.querySelectorAll('.st-pick').length));
// try checking an extra box programmatically (should not be blocked)
await page.click('#st-none');
console.log('after clear:', await page.textContent('#st-count'));
await page.click('#st-all');
console.log('after all:', await page.textContent('#st-count'));
for (const mode of ['mean', 'median', 'max', 'focus']) {
  await page.selectOption('#st-mode', mode);
  await page.click('#st-run');
  await page.waitForFunction(() => !document.getElementById('st-save').hidden || /失败|至少|最多|请|中值/.test(document.getElementById('st-status').textContent), null, { timeout: 60000 });
  console.log(mode, '->', await page.textContent('#st-status'));
}
await page.screenshot({ path: 'docs/screens/285-stack-16.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
