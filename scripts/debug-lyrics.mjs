import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const lib = await (await fetch('http://127.0.0.1:8787/api/library')).json();
const ac = lib.collections.find((c) => c.name.includes('观测站'));
const detail = await (await fetch('http://127.0.0.1:8787/api/collections/' + encodeURIComponent(ac.id))).json();
const song = detail.collection.items.find((i) => i.kind === 'audio');

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://127.0.0.1:8787/folder/' + encodeURIComponent(ac.id), { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
const idx = detail.collection.items.filter((i) => i.kind === 'audio').findIndex((i) => i.id === song.id);
await page.click(`[data-track-index="${idx}"]`);
await page.waitForTimeout(900);
await page.click('#player-title');
await page.waitForTimeout(1200);
await page.evaluate(() => { const a = document.getElementById('audio'); a.currentTime = 25; });
await page.waitForTimeout(1200);
console.log('list active:', await page.evaluate(() => {
  const box = document.getElementById('np-lyrics');
  const cur = box.querySelector('[aria-current="true"]');
  return { lines: box.querySelectorAll('.lyric-line').length, active: cur && cur.textContent.trim(), scrollTop: box.scrollTop, boxH: box.clientHeight, curTop: cur && cur.offsetTop };
}));
await page.screenshot({ path: 'docs/screens/200-lyrics-list-25s.png', clip: { x: 365, y: 60, width: 690, height: 700 } });

const term = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await term.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await term.waitForTimeout(3000);
const tIdx = await term.evaluate(async (id) => {
  const lib = await (await fetch('/api/library')).json();
  let i = 0;
  for (const c of lib.collections) {
    const d = await (await fetch('/api/collections/' + encodeURIComponent(c.id))).json();
    for (const it of d.collection.items) { if (it.id === id) return i; i++; }
  }
  return -1;
}, song.id);
await term.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, tIdx);
await term.waitForTimeout(2500);
await term.evaluate(() => document.getElementById('dp-play')?.click());
await term.evaluate(() => { const a = document.getElementById('detail-audio'); if (a) a.currentTime = 25; });
await term.waitForTimeout(2000);
console.log('term lyric active:', await term.evaluate(() => {
  const lines = [...document.querySelectorAll('.lyric-line')];
  return { count: lines.length, active: lines.map((l, i) => l.classList.contains('active') || l.hasAttribute('aria-current') ? i + ':' + l.textContent.trim() : null).filter(Boolean) };
}));
await term.screenshot({ path: 'docs/screens/201-lyrics-term-25s.png' });
await browser.close();
