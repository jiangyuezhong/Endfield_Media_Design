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
await page.waitForTimeout(1300);
console.log(JSON.stringify(await page.evaluate(() => {
  const viz = document.getElementById('np-viz').getBoundingClientRect();
  const head = document.querySelector('.np-lyrics-head').getBoundingClientRect();
  const box = document.getElementById('np-lyrics');
  const cur = box.querySelector('.lyric-line[aria-current="true"]');
  const r = cur.getBoundingClientRect();
  const br = box.getBoundingClientRect();
  return { gap: Math.round(head.top - viz.bottom), activeCenterOffset: Math.round(r.top + r.height / 2 - (br.top + br.height / 2)), active: cur.textContent.trim() };
})));
await page.screenshot({ path: 'docs/screens/203-lyrics-fixed.png' });

const term = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
term.on('pageerror', (e) => errors.push(String(e)));
await term.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await term.waitForTimeout(3000);
const idx = await term.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  let i = 0;
  for (const c of lib.collections) {
    const d = await (await fetch('/api/collections/' + encodeURIComponent(c.id))).json();
    for (const it of d.collection.items) { if (it.kind === 'audio') return i; i++; }
  }
  return -1;
});
await term.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, idx);
await term.waitForTimeout(2500);
await term.evaluate(() => document.getElementById('dp-play')?.click());
await term.waitForTimeout(1200);
await term.evaluate(() => document.querySelector('[data-action="settings"]')?.click());
await term.waitForTimeout(800);
await term.evaluate(() => document.querySelector('[data-vizmode="wave"]')?.click());
await term.waitForTimeout(400);
await term.evaluate(() => {
  const r = document.querySelector('[data-vizsens]');
  r.value = '2.0';
  r.dispatchEvent(new Event('input', { bubbles: true }));
});
await term.waitForTimeout(500);
console.log('term prefs:', await term.evaluate(() => localStorage.getItem('rhine-settings')?.slice(0, 200)));
await term.screenshot({ path: 'docs/screens/204-term-viz-settings.png' });
await term.evaluate(() => document.querySelector('[data-action="close-modal"]')?.click());
await term.waitForTimeout(800);
const ink = await term.evaluate(() => {
  const c = document.getElementById('detail-viz');
  if (!c) return 'missing';
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 30) n++;
  return n;
});
console.log('term wave ink:', ink);
await term.screenshot({ path: 'docs/screens/205-term-viz-wave.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
