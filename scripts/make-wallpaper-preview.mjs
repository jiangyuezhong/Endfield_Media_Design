// Generate the Wallpaper Engine preview image and smoke-test the wallpaper in
// headless Chromium/Edge. Requires an EFMD server with the sample "demo"
// collection (for the cover art) and "04 观测站电台" (for lyrics).
//
//   node scripts/make-wallpaper-preview.mjs
//   EFMD_WALLPAPER_SERVER=http://192.168.1.5:8787 node scripts/make-wallpaper-preview.mjs
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT = path.join(ROOT, 'wallpaper', 'efmd-wallpaper');
const SERVER = (process.env.EFMD_WALLPAPER_SERVER || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const PAGE_URL = pathToFileURL(path.join(PROJECT, 'index.html')).href;
const LAUNCH_ARGS = ['--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files'];

async function main() {
  const browser = await chromium.launch({ channel: process.env.WALLPAPER_BROWSER || 'msedge', headless: true, args: LAUNCH_ARGS });
  try {
    // Pick a track with rich cover art from the demo collection.
    const libRes = await fetch(SERVER + '/api/library');
    if (!libRes.ok) throw new Error('EFMD server not reachable at ' + SERVER);
    const lib = await libRes.json();
    const demo = (lib.collections || []).find((c) => String(c.name || '').toLowerCase() === 'demo');
    if (!demo) throw new Error('The sample "demo" collection is missing; cannot build preview.');
    const detail = await (await fetch(SERVER + '/api/collections/' + encodeURIComponent(demo.id))).json();
    const audio = (detail.collection?.items || []).filter((i) => i.kind === 'audio');
    let gardenIndex = audio.findIndex((i) => /garden/i.test(String(i.name || '')));
    if (gardenIndex < 0) gardenIndex = audio.findIndex((i) => i.art || i.hasArt);
    if (gardenIndex < 0) gardenIndex = 0;

    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    const url = PAGE_URL + '?server=' + encodeURIComponent(SERVER) + '&folder=demo&shuffle=0&ensemble=0';
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => window.EFMD_WALLPAPER && window.EFMD_WALLPAPER.state.ready, null, { timeout: 15000 });
    await page.evaluate((i) => window.EFMD_WALLPAPER.playAt(i), gardenIndex);
    await page.waitForFunction(() => window.EFMD_WALLPAPER.state.playing && window.EFMD_WALLPAPER.state.time > 3.2, null, { timeout: 15000 });
    await page.waitForFunction(() => {
      const vals = window.EFMD_WALLPAPER.debug().values.slice(0, 8);
      return vals.reduce((a, b) => a + b, 0) > 2.0;
    }, null, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(380);

    const previewPath = path.join(PROJECT, 'preview.jpg');
    await page.screenshot({ path: previewPath, type: 'jpeg', quality: 90 });
    await page.screenshot({ path: path.join(ROOT, 'docs', 'screens', 'wallpaper-preview.png') });
    const state = await page.evaluate(() => window.EFMD_WALLPAPER.state);
    console.log('preview:', previewPath, '| track:', state.track, '| accent:', state.accent, '| errors:', errors.length);
    await page.close();

    // Lyrics + palette smoke check on the bundled radio folder.
    const lyricsPage = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const errs2 = [];
    lyricsPage.on('pageerror', (e) => errs2.push(e.message));
    await lyricsPage.goto(PAGE_URL + '?server=' + encodeURIComponent(SERVER) + '&folder=' + encodeURIComponent('观测站') + '&shuffle=0&ensemble=0', { waitUntil: 'load' });
    await lyricsPage.waitForFunction(() => window.EFMD_WALLPAPER && window.EFMD_WALLPAPER.state.playing, null, { timeout: 15000 });
    const first = await lyricsPage.evaluate(() => window.EFMD_WALLPAPER.state);
    await lyricsPage.waitForTimeout(8200);
    const second = await lyricsPage.evaluate(() => window.EFMD_WALLPAPER.state);
    const activeText = await lyricsPage.evaluate(() => document.querySelector('.lyric-line.is-active')?.textContent || '');
    const overflow = await lyricsPage.evaluate(() => [document.documentElement.scrollWidth - window.innerWidth, document.documentElement.scrollHeight - window.innerHeight]);
    await lyricsPage.screenshot({ path: path.join(ROOT, 'docs', 'screens', 'wallpaper-lyrics.png') });
    const accentFromCover = await lyricsPage.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim());
    console.log('lyrics:', first.track, '| lines:', second.lyricLines, '| line', first.lyricIndex, '->', second.lyricIndex, '| active:', activeText, '| accent:', accentFromCover, '| overflow:', overflow.join('x'), '| errors:', errs2.length);
    if (!(second.lyricLines > 0 && second.lyricIndex > first.lyricIndex)) throw new Error('lyric sync did not advance');
    if (overflow.some((n) => n > 0)) throw new Error('layout overflow detected');
    if (errors.length || errs2.length) throw new Error('browser errors: ' + [...errors, ...errs2].join(' | '));
    await lyricsPage.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
