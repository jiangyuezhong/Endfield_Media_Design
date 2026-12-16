import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const lib = await (await fetch('http://127.0.0.1:8787/api/library')).json();
const ac = lib.collections.find((c) => c.counts.tracks > 0);
await page.goto('http://127.0.0.1:8787/folder/' + encodeURIComponent(ac.id), { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.click('[data-track-index]');
await page.waitForTimeout(1200);
console.log(JSON.stringify(await page.evaluate(() => {
  const p = document.getElementById('player').getBoundingClientRect();
  const c = document.getElementById('p-viz').getBoundingClientRect();
  const cs = getComputedStyle(document.getElementById('p-viz'));
  return { player: { top: p.top, h: p.height }, canvas: { top: c.top, h: c.height, left: c.left }, pos: cs.position, top: cs.top };
})));
await browser.close();
