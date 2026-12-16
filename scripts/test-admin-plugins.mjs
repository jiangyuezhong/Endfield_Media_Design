import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://127.0.0.1:8788/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
console.log('rows:', await page.evaluate(() => document.querySelectorAll('#plugins tr').length));
console.log('status:', await page.textContent('#pluginStatus'));
const section = page.locator('section', { hasText: '插件' }).first();
await section.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
await section.screenshot({ path: 'docs/screens/255-admin-plugins.png' });
// open config for sd-webui
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('#plugins tr')];
  const row = rows.find((r) => r.textContent.includes('Stable Diffusion'));
  row?.querySelector('button:nth-of-type(2)')?.click();
});
await page.waitForTimeout(700);
console.log('config panel:', await page.evaluate(() => !document.getElementById('pluginConfig').hidden), '| fields:', await page.evaluate(() => document.querySelectorAll('#cfgFields input').length));
await page.screenshot({ path: 'docs/screens/256-admin-plugin-config.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
