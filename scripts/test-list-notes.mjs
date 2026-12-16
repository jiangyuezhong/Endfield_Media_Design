import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
console.log('terminal nav href:', await page.getAttribute('a[data-nav="terminal"]', 'href'));

// Open the first folder, then the photo grid, then the viewer.
const folderHref = await page.getAttribute('a[href^="/folder/"]', 'href');
await page.goto('http://127.0.0.1:8787' + folderHref, { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
const photosLink = await page.$('a[href$="/photos"], a[data-nav="photos"]');
if (photosLink) {
  await photosLink.click();
  await page.waitForTimeout(800);
}
const firstPhoto = await page.$('.photo-card');
if (firstPhoto) {
  await firstPhoto.click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'docs/screens/118-list-viewer-notes.png' });
  const noteVisible = await page.isVisible('#viewer-note');
  await page.fill('#viewer-note', '列表版图片笔记测试。');
  await page.click('#viewer-note-save');
  await page.waitForTimeout(600);
  console.log('viewer note visible:', noteVisible, '| state:', await page.textContent('#viewer-note-state'));
  await page.screenshot({ path: 'docs/screens/119-list-viewer-note-saved.png' });
} else {
  console.log('no photo cell found');
}

// Audio now playing sheet — pick a collection that actually has tracks
const audioCollection = await page.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  for (const c of lib.collections) {
    const d = await (await fetch('/api/collections/' + encodeURIComponent(c.id))).json();
    if ((d.collection.items || []).some((i) => i.kind === 'audio')) return c.id;
  }
  return null;
});
if (audioCollection) {
  if (await page.evaluate(() => document.getElementById('viewer')?.open)) await page.keyboard.press('Escape');
  await page.goto('http://127.0.0.1:8787/folder/' + encodeURIComponent(audioCollection), { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
}
const audioRow = await page.$('[data-track-index]');
if (audioRow) {
  await audioRow.click();
  await page.waitForTimeout(900);
  await page.waitForTimeout(500);
  await page.click('#player-title').catch(() => {});
  await page.waitForTimeout(700);
  const npOpen = await page.evaluate(() => document.getElementById('nowplaying')?.open);
  console.log('nowplaying open:', npOpen);
  if (npOpen) {
    await page.screenshot({ path: 'docs/screens/120-list-nowplaying-notes.png' });
    console.log('np note visible:', await page.isVisible('#np-note'));
    await page.fill('#np-note', '列表版音乐笔记测试。');
    await page.click('#np-note-save');
    await page.waitForTimeout(600);
    console.log('np note state:', await page.textContent('#np-note-state'));
  }
}

// Terminal page reachable
await page.goto('http://127.0.0.1:8787/rhinelab/', { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
console.log('terminal title:', await page.title());
await page.screenshot({ path: 'docs/screens/121-terminal-from-nav.png' });

console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
