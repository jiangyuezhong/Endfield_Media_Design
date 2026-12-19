import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];

// mobile themed
const mobile = await browser.newPage({ viewport: { width: 420, height: 860 } });
mobile.on('pageerror', (e) => errors.push('m:' + e.message));
await mobile.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await mobile.waitForTimeout(1200);
console.log('mobile overflow:', await mobile.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, drawer: getComputedStyle(document.querySelector('.site-head')).flexDirection })));
console.log('mobile tabbar items:', await mobile.evaluate(() => [...document.querySelectorAll('.mobile-tabbar > *')].map((n) => n.textContent.trim().slice(0, 10)).join(' | ')));
console.log('mobile tabbar cols:', await mobile.evaluate(() => getComputedStyle(document.querySelector('.mobile-tabbar')).gridTemplateColumns.split(' ').length));
await mobile.screenshot({ path: 'docs/screens/307-theme-mobile.png' });
await mobile.click('.mobile-tabbar a[data-nav="themes"]');
await mobile.waitForTimeout(900);
await mobile.screenshot({ path: 'docs/screens/308-theme-mobile-themes.png' });
await mobile.close();

// desktop nav / player variants
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => errors.push('d:' + e.message));
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
for (const [nav, player, file] of [['bottom', 'glass', '309-theme-nav-bottom'], ['floating', 'dock', '310-theme-nav-floating'], ['rail', 'minimal', '311-theme-nav-rail']]) {
  await page.evaluate(({ nav, player }) => {
    document.documentElement.dataset.efNav = nav;
    document.documentElement.dataset.efPlayer = player;
  }, { nav, player });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `docs/screens/${file}.png` });
  console.log(nav, player, 'overflowX:', await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
}
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
