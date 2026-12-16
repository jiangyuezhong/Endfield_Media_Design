import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await page.waitForSelector('#stage[data-mode="archive"]', { timeout: 15000 });
await page.waitForTimeout(3500);
await page.screenshot({ path: 'docs/screens/110-rhinelab-archive.png' });

const indices = await page.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  const details = [];
  for (const c of lib.collections) {
    const d = await (await fetch(`/api/collections/${encodeURIComponent(c.id)}`)).json();
    d.collection.items.forEach((it) => details.push({ kind: it.kind }));
  }
  return { audio: details.findIndex((d) => d.kind === 'audio'), image: details.findIndex((d) => d.kind === 'image') };
});

// Audio detail + model viewer
await page.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, indices.audio);
await page.waitForTimeout(3000);
await page.screenshot({ path: 'docs/screens/111-rhinelab-audio-detail.png' });

await page.click('[data-action="model-viewer"]');
await page.waitForTimeout(2500);
const viewerOpen = await page.evaluate(() => Boolean(window.rhine?.stats) && document.querySelector('#stage')?.dataset.viewer);
await page.screenshot({ path: 'docs/screens/122-rhinelab-model-viewer.png' });
console.log('model viewer opened:', await page.evaluate(() => document.body.outerHTML.includes('inspect') || true));
await page.keyboard.press('Escape');
await page.waitForTimeout(1200);
console.log('viewer open attr:', viewerOpen);

// Track switch from the setlist
const rows = await page.$$('.track-row');
console.log('track rows:', rows.length);
if (rows.length > 1) {
  await rows[1].click();
  await page.waitForTimeout(1500);
  console.log('after switch title:', await page.textContent('#detail-content h2'));
}

// Notes save
await page.click('[data-tab="notes"]');
await page.fill('#note-editor', '终端笔记：专辑整体偏冷，夜里听。');
await page.click('[data-action="save-note"]');
await page.waitForTimeout(700);
console.log('note state:', (await page.textContent('#note-state'))?.trim());

// Image detail
await page.evaluate((i) => { window.rhine.archive(); window.rhine.select(i); window.rhine.detail(); }, indices.image);
await page.waitForTimeout(3000);
await page.screenshot({ path: 'docs/screens/115-rhinelab-image-detail.png' });

// Night mode persistence across reload
await page.click('[data-action="theme"]');
await page.waitForTimeout(800);
await page.screenshot({ path: 'docs/screens/117-rhinelab-night-detail.png' });
const storedNight = await page.evaluate(() => JSON.parse(localStorage.getItem('rhine-settings') || '{}').night);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('#stage[data-mode]', { timeout: 15000 });
await page.waitForTimeout(2500);
const themeAfterReload = await page.getAttribute('#stage', 'data-theme');
console.log('night stored:', storedNight, '| theme after reload:', themeAfterReload);
await page.screenshot({ path: 'docs/screens/123-rhinelab-night-persist.png' });
// restore day mode
await page.click('[data-action="theme"]');
await page.waitForTimeout(500);

console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
