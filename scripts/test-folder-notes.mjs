import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];
const lib = await (await fetch('http://127.0.0.1:8787/api/library')).json();
const vc = lib.collections.find((c) => c.name.includes('视频'));

// list page: folder notes editor
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => errors.push('list:' + String(e)));
await page.goto('http://127.0.0.1:8787/folder/' + encodeURIComponent(vc.id), { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
console.log('textarea value:', (await page.inputValue('#folder-note')).slice(0, 40));
console.log('state:', await page.textContent('#folder-note-state'));
await page.fill('#folder-note', '文件夹笔记：这批视频是测试卡和彩条，用于验证抽帧。');
await page.click('#folder-note-save');
await page.waitForTimeout(800);
console.log('after save:', await page.textContent('#folder-note-state'));
await page.screenshot({ path: 'docs/screens/170-list-folder-notes.png' });
// home list should show the 笔 dot
await page.goto('http://127.0.0.1:8787/', { waitUntil: 'networkidle' });
await page.waitForTimeout(800);
console.log('folder note dots:', await page.locator('.folder-note-dot').count());
await page.screenshot({ path: 'docs/screens/171-list-folder-note-dot.png' });

// terminal detail shows the folder note in the info/intro tab
const term = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
term.on('pageerror', (e) => errors.push('term:' + String(e)));
await term.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await term.waitForSelector('#stage[data-mode="archive"]');
await term.waitForTimeout(3000);
const idx = await term.evaluate(async (vcid) => {
  const lib = await (await fetch('/api/library')).json();
  let i = 0;
  for (const c of lib.collections) {
    const d = await (await fetch('/api/collections/' + encodeURIComponent(c.id))).json();
    for (const it of d.collection.items) { if (c.id === vcid && it.kind === 'video') return i; i++; }
  }
  return -1;
}, vc.id);
await term.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, idx);
await term.waitForTimeout(3000);
console.log('term folder note block:', await term.locator('.folder-note-block').count());
await term.screenshot({ path: 'docs/screens/172-terminal-folder-note.png' });
console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
await browser.close();
