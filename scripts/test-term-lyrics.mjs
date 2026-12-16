import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const lib = await (await fetch('http://127.0.0.1:8787/api/library')).json();
const c = lib.collections.find((c) => c.name.includes('观测站'));
const d = await (await fetch('http://127.0.0.1:8787/api/collections/' + encodeURIComponent(c.id))).json();
const song = d.collection.items.find((i) => i.kind === 'audio');
const term = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
term.on('pageerror', (e) => errors.push(String(e)));
await term.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await term.waitForTimeout(3000);
const idx = await term.evaluate(async (id) => {
  const lib = await (await fetch('/api/library')).json();
  let i = 0;
  for (const cc of lib.collections) {
    const dd = await (await fetch('/api/collections/' + encodeURIComponent(cc.id))).json();
    for (const it of dd.collection.items) { if (it.id === id) return i; i++; }
  }
  return -1;
}, song.id);
await term.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, idx);
await term.waitForTimeout(2500);
await term.evaluate(() => document.getElementById('dp-play')?.click());
await term.waitForTimeout(800);
await term.evaluate(() => document.querySelector('[data-tab="lyrics"]')?.click());
await term.waitForTimeout(1500);
await term.evaluate(() => { const a = document.getElementById('detail-audio'); if (a) a.currentTime = 25; });
await term.waitForTimeout(2000);
console.log(JSON.stringify(await term.evaluate(() => {
  const lines = [...document.querySelectorAll('.detail-lyrics .lyric-line, .detail-lyric, [data-lyric-index]')].slice(0, 10);
  return { count: lines.length, sample: lines.map((l) => ({ cls: l.className, text: l.textContent.trim().slice(0, 12), top: Math.round(l.getBoundingClientRect().top) })) };
})));
await term.screenshot({ path: 'docs/screens/206-term-lyrics.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
