import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
for (const vp of [{ width: 420, height: 860 }, { width: 1280, height: 800 }]) {
  const page = await browser.newPage({ viewport: vp });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('crash', () => errors.push('CRASH'));
  await page.goto('http://127.0.0.1:8791/folder/5pif6L2o', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.click(vp.width <= 760 ? '#plugin-mobile' : '#plugin-nav');
  await page.waitForTimeout(700);
  await page.click('.plugin-item[data-panel="image-stack"]');
  await page.waitForTimeout(1200);
  console.log(`[${vp.width}] picks:`, await page.textContent('#st-count'), '| size:', await page.inputValue('#st-size'));
  await page.selectOption('#st-mode', 'max');
  const t0 = Date.now();
  await page.click('#st-run');
  await page.waitForFunction(() => !document.getElementById('st-save').hidden || /失败|至少|最多|请/.test(document.getElementById('st-status').textContent), null, { timeout: 180000 });
  console.log(`[${vp.width}] max (${Math.round((Date.now() - t0) / 100) / 10}s):`, await page.textContent('#st-status'), '| canvas:', await page.evaluate(() => { const c = document.getElementById('st-canvas'); return c.width + 'x' + c.height; }));
  if (vp.width === 420) await page.screenshot({ path: 'docs/screens/284-stack-phone-stars.png' });
  console.log(`[${vp.width}] ERRORS:`, errors.length ? errors.join('\n') : 'none');
  await page.close();
}
await browser.close();
