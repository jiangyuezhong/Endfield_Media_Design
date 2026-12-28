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

function rgbTextFromHex(value, fallback) {
  const m = String(value || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return fallback;
  const hex = m[1].length === 3 ? m[1].replace(/(.)/g, '$1$1') : m[1];
  return [0, 2, 4].map((n) => parseInt(hex.slice(n, n + 2), 16)).join(', ');
}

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

    // Wallpaper follows the active EFMD theme tokens.  The theme accent is the
    // fallback whenever the current track has no usable cover colour.
    let activeTheme = null;
    try {
      const tr = await fetch(SERVER + '/api/theme/active');
      if (tr.ok) activeTheme = (await tr.json()).active || null;
    } catch {}
    const themeAccent = rgbTextFromHex(activeTheme?.tokens?.['--ef-signal'], '255, 179, 31');

    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    const url = PAGE_URL + '?server=' + encodeURIComponent(SERVER) + '&folder=demo&shuffle=0&ensemble=0';
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => window.EFMD_WALLPAPER && window.EFMD_WALLPAPER.state.ready && window.EFMD_WALLPAPER.state.themeLoaded, null, { timeout: 15000 });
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
    if (state.themeId !== (activeTheme?.id || null)) throw new Error('Wallpaper did not load active EFMD theme: ' + state.themeId);
    if (state.themeAccent !== themeAccent) throw new Error('Theme accent mismatch: ' + state.themeAccent + ' vs ' + themeAccent);
    if (state.accent !== state.themeAccent) {
      if (state.accentSource !== 'cover') throw new Error('Cover track should take cover accent when available');
    }
    console.log('preview:', previewPath, '| track:', state.track, '| accent:', state.accent, '| source:', state.accentSource, '| theme:', state.themeId, themeAccent, '| errors:', errors.length);
    await page.close();

    // Lyrics + palette smoke check on the bundled radio folder.
    const lyricsPage = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const errs2 = [];
    lyricsPage.on('pageerror', (e) => errs2.push(e.message));
    await lyricsPage.goto(PAGE_URL + '?server=' + encodeURIComponent(SERVER) + '&folder=' + encodeURIComponent('观测站') + '&shuffle=0&ensemble=0', { waitUntil: 'load' });
    await lyricsPage.waitForFunction(() => window.EFMD_WALLPAPER && window.EFMD_WALLPAPER.state.playing && window.EFMD_WALLPAPER.state.themeLoaded, null, { timeout: 15000 });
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

    // Real no-cover track: accent must fall back to the active EFMD theme
    // accent (not the old hard-coded amber property).
    let noCover = null;
    for (const c of lib.collections || []) {
      if (!(c.counts && Number(c.counts.tracks) > 0)) continue;
      const d = await (await fetch(SERVER + '/api/collections/' + encodeURIComponent(c.id))).json();
      const audioItems = (d.collection?.items || []).filter((i) => i.kind === 'audio');
      const idx = audioItems.findIndex((i) => !i.hasArt && !i.art);
      if (idx >= 0) { noCover = { collection: c, index: idx, track: audioItems[idx] }; break; }
    }
    if (noCover) {
      const noPage = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
      const noErrors = [];
      noPage.on('pageerror', (e) => noErrors.push(e.message));
      await noPage.goto(PAGE_URL + '?server=' + encodeURIComponent(SERVER) + '&folder=' + encodeURIComponent(noCover.collection.name) + '&shuffle=0&ensemble=0', { waitUntil: 'load' });
      await noPage.waitForFunction(() => window.EFMD_WALLPAPER && window.EFMD_WALLPAPER.state.themeLoaded, null, { timeout: 15000 });
      await noPage.evaluate((i) => window.EFMD_WALLPAPER.playAt(i), noCover.index);
      await noPage.waitForFunction((name) => window.EFMD_WALLPAPER && window.EFMD_WALLPAPER.state.track === name, noCover.track.name, { timeout: 15000 });
      await noPage.waitForFunction(() => window.EFMD_WALLPAPER.state.accentSource === 'theme', null, { timeout: 5000 });
      await noPage.waitForTimeout(400);
      const noState = await noPage.evaluate(() => window.EFMD_WALLPAPER.state);
      if (noState.accent !== themeAccent) throw new Error('No-cover track must use theme accent: ' + noState.accent + ' vs ' + themeAccent);
      await noPage.screenshot({ path: path.join(ROOT, 'docs', 'screens', 'wallpaper-nocover.png') });
      console.log('no-cover fallback:', noState.track, '| accent:', noState.accent, '| source:', noState.accentSource, '| theme:', noState.themeId);
      if (noErrors.length) throw new Error('no-cover page errors: ' + noErrors.join(' | '));
      await noPage.close();
    } else {
      console.log('no-cover fallback: skipped (library has no track without art)');
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
