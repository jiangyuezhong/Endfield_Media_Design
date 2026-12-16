import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
await page.goto('http://127.0.0.1:8790/folder/MDgg6KeG6aKR', { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await page.click('.video-card');
await page.waitForTimeout(1000);
console.log(JSON.stringify(await page.evaluate(() => {
  const ul = document.querySelector('#videoplayer .np-facts');
  const li = ul && ul.querySelector('li');
  const cs = li && getComputedStyle(li);
  const ur = ul && ul.getBoundingClientRect();
  const meta = document.querySelector('#videoplayer .vp-meta');
  const notes = document.querySelector('#videoplayer .media-notes');
  return {
    ulRect: ur && { top: ur.top, h: ur.height },
    liCS: cs && { display: cs.display, color: cs.color, fontSize: cs.fontSize, visibility: cs.visibility, opacity: cs.opacity, height: cs.height },
    notesRect: notes && { top: notes.getBoundingClientRect().top, h: notes.getBoundingClientRect().height },
    metaCS: meta && { display: getComputedStyle(meta).display, h: meta.getBoundingClientRect().height },
  };
})));
await browser.close();
