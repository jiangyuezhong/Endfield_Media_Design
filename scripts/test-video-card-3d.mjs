import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await page.waitForSelector('#stage[data-mode="archive"]');
await page.waitForTimeout(3000);
await page.evaluate(() => { window.rhine.select(18); window.rhine.detail(); });
await page.waitForTimeout(3200);
// 1) the DOM card with cover + mid/tail
await page.screenshot({ path: 'docs/screens/156-video-card-frames.png' });
// 2) hide the DOM card to reveal the 3D card label behind
await page.evaluate(() => { document.getElementById('album-card').style.opacity = '0'; document.querySelector('.album-zone-head').style.opacity = '0'; document.querySelector('.album-zone-foot').style.opacity = '0'; });
await page.waitForTimeout(600);
await page.screenshot({ path: 'docs/screens/157-video-3d-label-frames.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
