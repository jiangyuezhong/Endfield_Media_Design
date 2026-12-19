import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + (e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

// audio folder & player
await page.goto('http://127.0.0.1:8787/folder/MDQg6KeC5rWL56uZ55S15Y-w', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.screenshot({ path: 'docs/screens/302-theme-folder.png' });
await page.locator('.track-row').first().click();
await page.waitForTimeout(900);
const playBtn = await page.$('#p-play');
await playBtn?.click();
await page.waitForTimeout(1800);
await page.screenshot({ path: 'docs/screens/303-theme-player.png' });
await page.click('#player-title');
await page.waitForTimeout(1600);
await page.screenshot({ path: 'docs/screens/304-theme-nowplaying.png' });
console.log('lyrics style:', await page.evaluate(() => {
  const line = document.querySelector('.lyric-line');
  const cur = document.querySelector('.lyric-line[aria-current="true"]');
  const np = document.querySelector('.nowplaying');
  return { lyrics: document.documentElement.dataset.efLyrics, lineColor: line && getComputedStyle(line).color, curColor: cur && getComputedStyle(cur).color, curTransform: cur && getComputedStyle(cur).transform, npRadius: getComputedStyle(np).borderRadius };
}));
await page.click('#np-close');
await page.waitForTimeout(400);

// video folder
await page.goto('http://127.0.0.1:8787/folder/MDcg6KeG6aKR5qC35pys', { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
const cards = await page.$$('.video-card, .video-item, [data-video-index]');
console.log('video cards:', cards.length);
if (cards[0]) { await cards[0].click(); await page.waitForTimeout(1400); await page.screenshot({ path: 'docs/screens/305-theme-video.png' }); }

// plugin dialog colors
await page.keyboard.press('Escape');
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.click('#plugin-nav');
await page.waitForTimeout(600);
await page.click('.plugin-item[data-panel="netease"]');
await page.waitForTimeout(1400);
console.log('plugin dialog:', await page.evaluate(() => {
  const d = document.getElementById('netease');
  const cs = getComputedStyle(d);
  const colors = window.EFMDTheme.colors();
  return { open: d.open, bg: cs.backgroundColor, radius: cs.borderRadius, accent: colors.accent, bgToken: colors.bg, themeId: colors.themeId };
}));
await page.screenshot({ path: 'docs/screens/306-theme-plugin-dialog.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
