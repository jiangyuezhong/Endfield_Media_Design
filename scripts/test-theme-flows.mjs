import { chromium } from 'playwright-core';
import { zipSync, strToU8 } from 'fflate';
import fs from 'node:fs';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

// 1) themes page -> restore default
await page.goto('http://127.0.0.1:8787/themes', { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await page.click('#theme-restore-default');
await page.waitForTimeout(2200);
console.log('after default:', await page.evaluate(() => ({ theme: document.documentElement.dataset.efTheme || null, nav: document.documentElement.dataset.efNav || null, active: window.EFMDTheme?.id || null, css: [...document.querySelectorAll('link[id^="ef-theme-css"]')].length })));
await page.screenshot({ path: 'docs/screens/312-default-themes-page.png' });

// 2) import sample via sample button
await page.click('[data-theme-sample="koharu-sky.efmdtheme"]');
await page.waitForTimeout(3500);
console.log('after sample click:', await page.evaluate(() => ({ theme: document.documentElement.dataset.efTheme, active: window.__EFMD_THEME__?.id, api: window.EFMDTheme?.active })));

// 3) invalid zip upload
await page.goto('http://127.0.0.1:8787/themes', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
fs.writeFileSync('tmp-bad.efmdtheme', 'not a zip');
await page.setInputFiles('#theme-file', 'tmp-bad.efmdtheme');
await page.waitForTimeout(1500);
console.log('bad upload status:', await page.textContent('#theme-import-status'));

// 4) valid upload again (reinstall) via file input
await page.setInputFiles('#theme-file', 'public/themes-samples/koharu-sky.efmdtheme');
await page.waitForTimeout(4000);
console.log('after file upload:', await page.evaluate(() => ({ theme: document.documentElement.dataset.efTheme, nav: document.documentElement.dataset.efNav })));

// 5) export endpoint returns zip
const res = await page.request.get('http://127.0.0.1:8787/api/themes/koharu-sky/export');
const buf = await res.body();
console.log('export:', res.status(), res.headers()['content-disposition'], buf.length, 'zipMagic:', buf.slice(0, 2).toString());

// 6) traversal attempts
const trav = await page.request.post('http://127.0.0.1:8787/api/themes/import', { headers: { 'Content-Type': 'application/zip' }, data: Buffer.from(zipSync({ '../evil.txt': strToU8('x'), 'theme.json': strToU8(JSON.stringify({ id: 'evil', name: 'Evil' })) })) });
console.log('traversal:', trav.status(), (await trav.json()).message);
const trav2 = await page.request.get('http://127.0.0.1:8787/theme-assets/koharu-sky/..%2f..%2fserver%2findex.js');
console.log('asset traversal status:', trav2.status());

// 7) plugin colors read under theme
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
console.log('colors:', await page.evaluate(() => { const c = window.EFMDTheme.colors(); return { accent: c.accent, bg: c.bg, mode: c.mode, themeId: c.themeId, onAccent: c.onAccent }; }));
console.log('ERRORS:', errors.length ? errors.slice(0, 5).join('\n') : 'none');
await browser.close();
