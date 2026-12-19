import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + (e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
console.log('theme state:', await page.evaluate(() => {
  const h = document.documentElement;
  const cs = getComputedStyle(h);
  return {
    theme: h.dataset.efTheme, nav: h.dataset.efNav, player: h.dataset.efPlayer, lyrics: h.dataset.efLyrics,
    signal: cs.getPropertyValue('--ef-signal').trim(),
    fontUi: cs.getPropertyValue('--ef-font-ui').trim().slice(0, 40),
    api: Boolean(window.EFMDTheme && window.EFMDTheme.active),
    colors: window.EFMDTheme?.colors?.()?.accent,
    fontLoaded: [...document.fonts].map((f) => f.family + ':' + f.status).slice(0, 5),
    fxCanvas: Boolean(document.getElementById('ef-theme-fx-canvas')),
    styleLinks: [...document.querySelectorAll('link[id^="ef-theme-css"], style#ef-theme-boot-css')].length,
  };
}));
await page.screenshot({ path: 'docs/screens/300-theme-home-desktop.png' });
await page.goto('http://127.0.0.1:8787/themes', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
console.log('themes page cards:', await page.evaluate(() => document.querySelectorAll('.theme-card').length));
await page.screenshot({ path: 'docs/screens/301-theme-themes-page.png', fullPage: false });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
