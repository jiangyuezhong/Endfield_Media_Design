import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];

// 1) Boot frames at different timestamps (?time= seeks the opening)
const shots = [
  ['142-boot-access.png', 3],
  ['143-boot-scan.png', 12],
  ['144-boot-welcome.png', 19],
  ['145-boot-array.png', 24],
];
for (const [name, t] of shots) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:8787/rhinelab/?time=${t}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const mode = await page.getAttribute('#stage', 'data-mode');
  console.log(name, 'mode:', mode, 'boot-step:', await page.getAttribute('#stage', 'data-boot'));
  await page.screenshot({ path: `docs/screens/${name}` });
  await page.close();
}

// 2) Full opening should still be playing after 6s (no early auto-skip)
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:8787/rhinelab/?scene=boot', { waitUntil: 'networkidle' });
await page.waitForTimeout(6000);
console.log('after 6s mode:', await page.getAttribute('#stage', 'data-mode'));

// 3) Night mode with a letterboxed viewport (odd aspect) to inspect the frame
const odd = await browser.newPage({ viewport: { width: 1200, height: 900 } });
odd.on('pageerror', (e) => errors.push(String(e)));
await odd.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await odd.waitForSelector('#stage[data-mode="archive"]');
await odd.waitForTimeout(2500);
await odd.click('[data-action="theme"]');
await odd.waitForTimeout(900);
console.log('html theme:', await odd.getAttribute('html', 'data-theme'));
const bg = await odd.evaluate(() => ({
  html: getComputedStyle(document.documentElement).backgroundColor,
  body: getComputedStyle(document.body).backgroundColor,
  viewport: getComputedStyle(document.getElementById('viewport')).backgroundColor,
  colorScheme: getComputedStyle(document.documentElement).colorScheme,
  meta: document.querySelector('meta[name="theme-color"]')?.content,
}));
console.log('frame colors:', JSON.stringify(bg));
await odd.screenshot({ path: 'docs/screens/146-night-letterbox.png' });
await odd.close();

console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
