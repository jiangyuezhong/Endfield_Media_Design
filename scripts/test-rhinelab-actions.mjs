import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await page.waitForSelector('#stage[data-mode="archive"]');
await page.waitForTimeout(3000);

const audioIndex = await page.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  let idx = 0;
  for (const c of lib.collections) {
    const d = await (await fetch('/api/collections/' + encodeURIComponent(c.id))).json();
    for (const item of d.collection.items) {
      if (item.kind === 'audio') return idx;
      idx++;
    }
  }
  return -1;
});

await page.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, audioIndex);
await page.waitForTimeout(3000);

const before = await page.evaluate(() => ({
  src: document.getElementById('detail-audio')?.getAttribute('src'),
  active: document.querySelector('.track-row.active')?.dataset.track,
  title: document.querySelector('.track-row.active .track-name')?.childNodes[0]?.textContent,
}));
const rows = await page.$$('.track-row');
await rows[1].click();
await page.waitForTimeout(1500);
const after = await page.evaluate(() => ({
  src: document.getElementById('detail-audio')?.getAttribute('src'),
  active: document.querySelector('.track-row.active')?.dataset.track,
  title: document.querySelector('.track-row.active .track-name')?.childNodes[0]?.textContent,
  playing: !document.getElementById('detail-audio')?.paused,
}));
console.log('track switch:', JSON.stringify({ before, after }));

// Bookmark toggle
const savedBefore = await page.textContent('#saved-count');
await page.click('[data-action="bookmark"]');
await page.waitForTimeout(500);
const savedAfter = await page.textContent('#saved-count');
console.log('saved count:', savedBefore, '->', savedAfter);
await page.click('[data-action="bookmark"]');

// Theme meta + label
await page.click('[data-action="theme"]');
await page.waitForTimeout(500);
console.log('theme:', await page.getAttribute('#stage', 'data-theme'), '| label:', (await page.textContent('#theme-label'))?.trim(), '| meta:', await page.getAttribute('meta[name="theme-color"]', 'content'));
await page.click('[data-action="theme"]');

// Search modal opens and finds notes-enabled items
await page.keyboard.press('/');
await page.waitForTimeout(800);
console.log('search modal:', await page.isVisible('#archive-search'));
await page.fill('#archive-search', '背风坡');
await page.waitForTimeout(500);
console.log('results:', await page.textContent('#result-count'));
await page.keyboard.press('Escape');
await page.waitForTimeout(500);

console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
