import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const lib = await (await fetch('http://127.0.0.1:8787/api/library')).json();
const ac = lib.collections.find((c) => c.name.includes('观测站'));
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:8787/folder/' + encodeURIComponent(ac.id), { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
await page.click('[data-track-index="0"]');
await page.waitForTimeout(700);
await page.click('#player-title');
await page.waitForTimeout(1000);
await page.evaluate(() => { document.getElementById('audio').currentTime = 25; });
await page.waitForTimeout(900);
console.log(JSON.stringify(await page.evaluate(() => {
  const el = document.querySelector('[aria-current="true"]');
  const chain = [];
  let n = el;
  while (n && n !== document.body && chain.length < 8) {
    const r = n.getBoundingClientRect();
    chain.push({ tag: n.tagName + (n.id ? '#' + n.id : '') + (n.className ? '.' + String(n.className).split(' ').slice(0, 2).join('.') : ''), x: Math.round(r.x), w: Math.round(r.width) });
    n = n.parentElement;
  }
  return chain;
})));
await browser.close();
