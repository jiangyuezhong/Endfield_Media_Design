import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
for (const vp of [{ width: 420, height: 860 }, { width: 1280, height: 800 }]) {
  const page = await browser.newPage({ viewport: vp });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + (e.stack || e.message)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto('http://127.0.0.1:8791/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  console.log(`[${vp.width}] assets:`, await page.evaluate(() => ({
    hasNeteaseDialog: Boolean(document.getElementById('netease')),
    hasPluginMenu: Boolean(document.getElementById('plugin-menu')),
    hasNeteaseInJs: typeof openNetease,
  })));
  const opener = vp.width <= 760 ? '#plugin-mobile' : '#plugin-nav';
  await page.click(opener);
  await page.waitForTimeout(800);
  console.log(`[${vp.width}] menu items:`, await page.evaluate(() => [...document.querySelectorAll('.plugin-item')].map((n) => n.dataset.plugin + ':' + n.textContent.trim().slice(0, 8))));
  const item = await page.$('.plugin-item[data-panel="netease"]');
  if (!item) { console.log('NO NETEASE ITEM'); await page.close(); continue; }
  await item.click();
  await page.waitForTimeout(1500);
  console.log(`[${vp.width}] dialog open:`, await page.evaluate(() => document.getElementById('netease').open), '| badge:', await page.textContent('#nt-badge'));
  if (await page.evaluate(() => document.getElementById('netease').open)) {
    await page.fill('#nt-query', '卡农');
    await page.click('#nt-form button[type="submit"]');
    await page.waitForTimeout(2500);
    console.log(`[${vp.width}] rows:`, await page.evaluate(() => document.querySelectorAll('.nt-row').length), '| status:', await page.textContent('#nt-status'));
    await page.screenshot({ path: `docs/screens/282-phone-nt-${vp.width}.png` });
  }
  console.log(`[${vp.width}] ERRORS:`, errors.length ? errors.join('\n') : 'none');
  await page.close();
}
await browser.close();
