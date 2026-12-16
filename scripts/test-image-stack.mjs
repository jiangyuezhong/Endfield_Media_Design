import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto('http://127.0.0.1:8787/folder/5aCG5qCI5rWL6K-V', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.click('#plugin-nav');
await page.waitForTimeout(700);
console.log('menu items:', await page.evaluate(() => [...document.querySelectorAll('.plugin-item strong')].map((n) => n.textContent).join(',')));
await page.click('.plugin-item[data-panel="image-stack"]');
await page.waitForTimeout(1200);
console.log('dialog open:', await page.evaluate(() => document.getElementById('image-stack').open), '| picks:', await page.evaluate(() => document.querySelectorAll('.st-pick').length), '| selected:', await page.textContent('#st-count'));

for (const mode of ['mean', 'max', 'median', 'focus']) {
  await page.selectOption('#st-mode', mode);
  await page.click('#st-run');
  await page.waitForFunction(() => !document.getElementById('st-save').hidden || /失败|至少|最多|请/.test(document.getElementById('st-status').textContent), null, { timeout: 30000 });
  const info = await page.evaluate(() => {
    const c = document.getElementById('st-canvas');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(Math.floor(c.width / 2) - 20, Math.floor(c.height / 2) - 20, 40, 40).data;
    let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    return { w: c.width, h: c.height, avg: Math.round(sum / (d.length / 4) / 3), hidden: c.hidden };
  });
  console.log(mode, info, '| status:', await page.textContent('#st-status'));
  if (mode === 'mean') {
    await page.screenshot({ path: 'docs/screens/280-stack-mean.png' });
    await page.fill('#st-folder', '堆栈测试');
    await page.fill('#st-name', `stack-${mode}-qa`);
    await page.click('#st-save');
    await page.waitForTimeout(1800);
    console.log('save:', await page.textContent('#st-status'));
  }
}
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
