import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
await page.goto('http://127.0.0.1:8790/', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
const href = await page.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  const c = lib.collections.find((c) => c.counts.tracks > 0);
  return '/folder/' + encodeURIComponent(c.id);
});
await page.goto('http://127.0.0.1:8790' + href, { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.click('[data-track-index]');
await page.waitForTimeout(1200);
console.log(await page.evaluate(() => {
  const btn = document.getElementById('p-viz-toggle');
  const player = document.getElementById('player');
  const r = btn?.getBoundingClientRect();
  return { btn: !!btn, displayed: btn && getComputedStyle(btn).display, rect: r && { x: r.x, y: r.y, w: r.width }, playerHidden: player.hidden, label: player && !player.hidden };
}));
await page.screenshot({ path: 'docs/screens/189-mobile-player-extra.png' });
await browser.close();
