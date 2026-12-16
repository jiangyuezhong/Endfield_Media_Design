import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];

// list: popover + lyrics gap on mobile
const list = await browser.newPage({ viewport: { width: 420, height: 860 } });
list.on('pageerror', (e) => errors.push('list:' + String(e)));
await list.goto('http://127.0.0.1:8790/', { waitUntil: 'networkidle' });
await list.waitForTimeout(900);
const href = await list.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  const c = lib.collections.find((c) => c.counts.tracks > 0);
  return '/folder/' + encodeURIComponent(c.id);
});
await list.goto('http://127.0.0.1:8790' + href, { waitUntil: 'networkidle' });
await list.waitForTimeout(900);
await list.click('[data-track-index]');
await list.waitForTimeout(700);
await list.click('#p-viz-toggle');
await list.waitForTimeout(400);
console.log('phone popover open:', await list.evaluate(() => !document.getElementById('viz-pop').hidden));
await list.screenshot({ path: 'docs/screens/210-phone-viz-popover.png' });
await list.click('#p-viz-toggle');
await list.click('#player-title');
await list.waitForTimeout(1200);
console.log('phone gap:', await list.evaluate(() => {
  const v = document.getElementById('np-viz').getBoundingClientRect();
  const h = document.querySelector('.np-lyrics-head').getBoundingClientRect();
  return Math.round(h.top - v.bottom);
}));
await list.screenshot({ path: 'docs/screens/211-phone-lyrics-gap.png' });

// terminal: settings + lyrics on landscape
const term = await browser.newPage({ viewport: { width: 844, height: 390 } });
term.on('pageerror', (e) => errors.push('term:' + String(e)));
await term.goto('http://127.0.0.1:8790/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await term.waitForTimeout(5000);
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
await term.evaluate(() => document.querySelector('[data-action="settings"]')?.click());
await term.waitForTimeout(800);
console.log('phone settings has style:', await term.evaluate(() => document.querySelectorAll('[data-vizmode]').length));
await term.screenshot({ path: 'docs/screens/212-phone-term-settings.png' });
await term.evaluate(() => document.querySelector('[data-action="close-modal"]')?.click());
await term.waitForTimeout(500);
await term.evaluate(() => document.getElementById('dp-play')?.click());
await term.waitForTimeout(600);
await term.evaluate(() => document.querySelector('[data-tab="lyrics"]')?.click());
await term.waitForTimeout(1200);
console.log('phone term lyrics visible:', await term.evaluate(() => {
  const lines = [...document.querySelectorAll('.detail-lyric-line')];
  const last = lines[lines.length - 1];
  return { scrollTop: Math.round(document.querySelector('.detail-content').scrollTop), lastBottom: last && Math.round(last.getBoundingClientRect().bottom), vh: innerHeight };
}));
await term.screenshot({ path: 'docs/screens/213-phone-term-lyrics.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
