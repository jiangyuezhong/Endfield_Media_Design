import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// Pick an audio record and an image record via the exposed review surface.
await page.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
await page.screenshot({ path: 'docs/screens/110-rhinelab-archive.png' });

const pick = await page.evaluate(() => {
  const api = window.rhine;
  return { has: Boolean(api), stats: api?.stats?.() };
});
console.log('archive stats:', JSON.stringify(pick.stats));

// Find indices of first audio and first image record through DOM-free evaluation.
const indices = await page.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  const details = [];
  for (const c of lib.collections) {
    const d = await (await fetch(`/api/collections/${encodeURIComponent(c.id)}`)).json();
    d.collection.items.forEach((it, row) => details.push({ kind: it.kind, id: it.id, name: it.name }));
  }
  return {
    audio: details.findIndex((d) => d.kind === 'audio'),
    image: details.findIndex((d) => d.kind === 'image'),
    total: details.length,
  };
});
console.log('indices:', JSON.stringify(indices));

async function shotDetail(index, name, extra) {
  await page.evaluate((i) => { window.rhine.archive(); window.rhine.select(i); window.rhine.detail(); }, index);
  await page.waitForTimeout(3200);
  await page.screenshot({ path: `docs/screens/${name}.png` });
  if (extra) await extra();
}

await shotDetail(indices.audio, '111-rhinelab-audio-detail', async () => {
  // notes tab
  await page.click('[data-tab="notes"]');
  await page.fill('#note-editor', '终端笔记测试：低音很稳。');
  await page.click('[data-action="save-note"]');
  await page.waitForTimeout(600);
  console.log('note state:', await page.textContent('#note-state'));
  await page.screenshot({ path: 'docs/screens/112-rhinelab-notes.png' });
  await page.click('[data-tab="lyrics"]');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'docs/screens/113-rhinelab-lyrics.png' });
  await page.click('[data-tab="history"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'docs/screens/114-rhinelab-history.png' });
});

await shotDetail(indices.image, '115-rhinelab-image-detail', async () => {
  await page.click('[data-tab="notes"]');
  await page.fill('#note-editor', '图像笔记测试。');
  await page.click('[data-action="save-note"]');
  await page.waitForTimeout(500);
  console.log('image note state:', await page.textContent('#note-state'));
});

// Night mode
await page.evaluate(() => window.rhine.archive());
await page.click('[data-action="theme"]');
await page.waitForTimeout(600);
await page.screenshot({ path: 'docs/screens/116-rhinelab-night-archive.png' });
await page.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, indices.audio);
await page.waitForTimeout(3200);
await page.screenshot({ path: 'docs/screens/117-rhinelab-night-detail.png' });
await page.click('[data-action="theme"]');

console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
