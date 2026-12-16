import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const lib = await (await fetch('http://127.0.0.1:8787/api/library')).json();
const c = lib.collections.find((c) => c.name.includes('观测站'));
const term = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await term.goto('http://127.0.0.1:8787/rhinelab/?scene=archive', { waitUntil: 'networkidle' });
await term.waitForTimeout(3000);
const idx = await term.evaluate(async () => {
  const lib = await (await fetch('/api/library')).json();
  let i = 0;
  for (const cc of lib.collections) {
    const dd = await (await fetch('/api/collections/' + encodeURIComponent(cc.id))).json();
    for (const it of dd.collection.items) { if (it.kind === 'audio') return i; i++; }
  }
  return -1;
});
await term.evaluate((i) => { window.rhine.select(i); window.rhine.detail(); }, idx);
await term.waitForTimeout(2500);
console.log(JSON.stringify(await term.evaluate(() => {
  const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { top: Math.round(r.top), h: Math.round(r.height), maxH: cs.maxHeight, of: cs.overflowY }; };
  return { content: pick('.detail-content'), viz: pick('.detail-viz-wrap'), player: pick('.detail-player'), tabs: pick('.detail-tabs'), panel: pick('#tab-panel'), lyrics: pick('.detail-lyrics') };
})));
await browser.close();
