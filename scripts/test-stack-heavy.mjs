import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('crash', () => errors.push('PAGE CRASHED'));
await page.goto('http://127.0.0.1:8787/folder/5aCG5qCI5rWL6K-V', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.click('#plugin-mobile');
await page.waitForTimeout(800);
await page.click('.plugin-item[data-panel="image-stack"]');
await page.waitForTimeout(1200);
console.log('selected:', await page.textContent('#st-count'), '| default size:', await page.inputValue('#st-size'));
for (const mode of ['mean', 'max', 'focus', 'median']) {
  await page.selectOption('#st-mode', mode);
  const t0 = Date.now();
  await page.click('#st-run');
  await page.waitForFunction(() => !document.getElementById('st-save').hidden || /失败|至少|最多|请/.test(document.getElementById('st-status').textContent), null, { timeout: 120000 });
  const info = await page.evaluate(() => {
    const c = document.getElementById('st-canvas');
    return { w: c.width, h: c.height, hidden: c.hidden };
  });
  console.log(mode, `(${Math.round((Date.now() - t0) / 100) / 10}s)`, info, '|', await page.textContent('#st-status'));
}
await page.screenshot({ path: 'docs/screens/283-stack-mobile-heavy.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
