import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const lib = await (await fetch('http://127.0.0.1:8787/api/library')).json();
const ac = lib.collections.find((c) => c.counts.tracks > 0);
await page.goto('http://127.0.0.1:8787/folder/' + encodeURIComponent(ac.id), { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.click('[data-track-index]');
await page.waitForTimeout(2000);
await page.screenshot({ path: 'docs/screens/196-player-inverse-strip.png', clip: { x: 0, y: 780, width: 1440, height: 120 } });
// toggle off via JS click to avoid dialog overlay
await page.evaluate(() => document.getElementById('p-viz-toggle').click());
await page.waitForTimeout(400);
console.log('strip hidden:', await page.evaluate(() => document.getElementById('p-viz').hidden));
await page.screenshot({ path: 'docs/screens/197-player-strip-off.png', clip: { x: 0, y: 780, width: 1440, height: 120 } });
await browser.close();
