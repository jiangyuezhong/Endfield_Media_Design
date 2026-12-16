import { chromium } from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const OUT = path.join(ROOT, 'docs', 'screens');
await fs.mkdir(OUT, { recursive: true });
const BASE = process.env.EFMD_URL || 'http://127.0.0.1:8787';
const lib = await (await fetch(`${BASE}/api/library`)).json();
const imageFolder = lib.collections.find((c) => c.name.includes('北境')) || lib.collections.find((c) => c.kind === 'image');
const musicFolder = lib.collections.find((c) => c.name.includes('观测站')) || lib.collections.find((c) => c.kind === 'music');
const rainFolder = lib.collections.find((c) => c.name.includes('雨棚'));

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
});
const errors = [];
const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const page = await desktop.newPage();
page.on('pageerror', (e) => errors.push(`desktop pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`desktop console: ${m.text()}`); });

const shot = async (p, name, fullPage = false) => {
  await p.waitForTimeout(900);
  await p.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  console.log('shot', name);
};
const home = async (p, suffix = '') => {
  await p.goto(`${BASE}/${suffix}`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.folder-row');
  await p.waitForTimeout(1300);
};

await home(page);
await shot(page, '01-home-desktop');
await page.locator('.folder-row').filter({ hasText: imageFolder.name }).click();
await page.waitForSelector('.photo-card');
await page.waitForTimeout(500);
await shot(page, '02-images-desktop');
await page.locator('.photo-card').first().click();
await page.waitForSelector('#viewer[open]');
await page.waitForTimeout(500);
await shot(page, '03-viewer-desktop');
await page.setViewportSize({ width: 860, height: 1180 });
await page.waitForTimeout(500);
await shot(page, '04-viewer-narrow');
await page.keyboard.press('Escape');

await page.goto(`${BASE}/folder/${musicFolder.id}`, { waitUntil: 'networkidle' });
await page.waitForSelector('.track-row');
await shot(page, '05-music-desktop', true);
await page.locator('.track-row').first().click({ force: true });
await page.waitForSelector('#player:not([hidden])');
await page.waitForTimeout(1000);
await shot(page, '06-player-desktop');
await page.locator('#p-lyrics').click();
await page.waitForSelector('#nowplaying[open] .lyric-line');
await page.evaluate(() => {
  const a = document.getElementById('audio');
  if (a && Number.isFinite(a.duration)) a.currentTime = Math.min(35, a.duration * 0.7);
});
await page.waitForTimeout(1200);
await shot(page, '07-lyrics-desktop');
await page.locator('#np-close').click();
await page.setViewportSize({ width: 1440, height: 1000 });

await page.goto(`${BASE}/search?q=${encodeURIComponent('观测')}`, { waitUntil: 'networkidle' });
await page.waitForSelector('.search-row');
await page.waitForTimeout(600);
await shot(page, '08-search-desktop');
await page.goto(`${BASE}/connect`, { waitUntil: 'networkidle' });
await page.waitForSelector('.panel');
await page.waitForTimeout(500);
await shot(page, '09-connect-desktop');
await page.goto(`${BASE}/?theme=dark`, { waitUntil: 'networkidle' });
await page.waitForSelector('.folder-row');
await page.waitForTimeout(1300);
await shot(page, '10-home-dark');

// Missing lyrics case
await page.goto(`${BASE}/folder/${rainFolder.id}`, { waitUntil: 'networkidle' });
await page.waitForSelector('.track-row');
const noLrc = page.locator('.track-row').filter({ hasText: '收线' });
await noLrc.click({ force: true });
await page.waitForTimeout(700);
await page.locator('#p-lyrics').click();
await page.waitForSelector('#nowplaying[open]');
await page.waitForTimeout(500);
console.log('missing lyrics block:', await page.locator('.lyrics-missing').count());
await shot(page, '11-lyrics-missing');
await page.locator('#np-close').click();

// mobile
const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const mp = await mob.newPage();
mp.on('pageerror', (e) => errors.push(`mobile pageerror: ${e.message}`));
mp.on('console', (m) => { if (m.type() === 'error') errors.push(`mobile console: ${m.text()}`); });
await home(mp);
await shot(mp, '12-home-mobile');
await mp.goto(`${BASE}/folder/${musicFolder.id}`, { waitUntil: 'networkidle' });
await mp.waitForSelector('.track-row');
await mp.waitForTimeout(500);
await mp.evaluate(() => document.getElementById('tracks')?.scrollIntoView({ block: 'start' }));
await mp.waitForTimeout(400);
await shot(mp, '13-music-mobile');
await mp.evaluate(() => { const el = document.querySelector('.track-row'); if (el) el.click(); });
await mp.waitForTimeout(1000);
await shot(mp, '14-player-mobile');
await mp.locator('#player-art-btn').click();
await mp.waitForSelector('#nowplaying[open]');
await mp.waitForTimeout(800);
await shot(mp, '15-lyrics-mobile');
await mp.locator('#np-close').click();
await mp.goto(`${BASE}/folder/${imageFolder.id}`, { waitUntil: 'networkidle' });
await mp.waitForSelector('.photo-card');
await mp.waitForTimeout(500);
await shot(mp, '16-images-mobile');
await mp.evaluate(() => { const el = document.querySelector('.photo-card'); if (el) el.click(); });
await mp.waitForTimeout(600);
await shot(mp, '17-viewer-mobile');

// discovery page with the real server answer injected (file page is loaded by the APK)
const disc = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const dp = await disc.newPage();
await dp.addInitScript(() => {
  window.EFMD = {
    getVersion: () => '1.0.0',
    getRecent: () => JSON.stringify([{ name: 'EFMD ARCHIVE', url: 'http://192.168.5.80:8787' }]),
    scan: () => setTimeout(() => {
      window.EFMD_onServers(JSON.stringify([{ name: 'EFMD ARCHIVE', version: '1.0.0', url: 'http://192.168.5.80:8787', host: '192.168.5.80', port: 8787 }]));
      window.EFMD_onScan('done', '找到 1 个服务器。');
    }, 400),
    connect: () => {},
  };
});
await dp.goto('file:///D:/efmd/android/assets/discovery.html', { waitUntil: 'load' });
await dp.waitForTimeout(1400);
await dp.screenshot({ path: path.join(OUT, '18-android-discovery.png') });
console.log('shot 18-android-discovery');

// viewport overflow sweep
for (const w of [360, 390, 430, 768, 1024, 1440]) {
  const c = await browser.newContext({ viewport: { width: w, height: 900 }, isMobile: w < 600, hasTouch: w < 600 });
  const p = await c.newPage();
  await home(p);
  const v = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  console.log('overflow', w, v, v.sw > v.iw + 1 ? 'OVERFLOW' : 'ok');
  await c.close();
}

console.log('errors', errors.length ? errors : 'none');
await browser.close();
