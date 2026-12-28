// End-to-end test for the 合奏 / Ensemble shared playback room:
//   - navigation entries expose 合奏 under 其他
//   - two web devices stay in sync (select, pause/play, seek, queue, next, clear)
//   - EFMD Wallpaper follows the same shared state and returns to its own
//     playlist after the room is cleared.
// Requires a running EFMD server (default http://127.0.0.1:8787) with the
// sample radio folder and demo collection in its library.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = (process.env.EFMD_TEST_SERVER || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const WALLPAPER = pathToFileURL(path.join(ROOT, 'wallpaper', 'efmd-wallpaper', 'index.html')).href;
const LAUNCH_ARGS = ['--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files'];

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT FAILED: ' + message);
}

async function api(pathname) {
  const res = await fetch(SERVER + pathname);
  if (!res.ok) throw new Error(pathname + ' -> HTTP ' + res.status);
  return res.json();
}

async function command(payload) {
  const res = await fetch(SERVER + '/api/ensemble/command', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'command failed');
  return data;
}

async function main() {
  const lib = await api('/api/library');
  const radioCol = (lib.collections || []).find((c) => String(c.name || '').includes('观测站'));
  assert(radioCol, 'sample collection 04 观测站电台 is missing');
  const radio = await api('/api/collections/' + encodeURIComponent(radioCol.id));
  const tracks = (radio.collection.items || []).filter((i) => i.kind === 'audio');
  assert(tracks.length >= 2, 'need at least two audio tracks');
  const [trackA, trackB] = tracks;

  // Navigation check
  const themes = await api('/api/themes');
  const nav = themes.navigation?.entries || [];
  const other = nav.find((e) => e.id === 'other');
  assert(other && other.children.some((c) => c.id === 'ensemble'), 'header navigation "其他" must contain 合奏');
  console.log('nav:', other.children.map((c) => c.label || c.id).join(' / '));

  await command({ action: 'clear' });

  const browser = await chromium.launch({ channel: process.env.WALLPAPER_BROWSER || 'msedge', headless: true, args: LAUNCH_ARGS });
  try {
    const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    const errors = [];
    for (const [name, page] of [['A', pageA], ['B', pageB]]) {
      page.on('pageerror', (e) => errors.push(name + ' pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(name + ' console: ' + m.text()); });
    }
    await pageA.goto(SERVER + '/ensemble', { waitUntil: 'networkidle' });
    await pageB.goto(SERVER + '/ensemble', { waitUntil: 'networkidle' });
    await pageA.waitForTimeout(400);
    assert(await pageA.evaluate(() => !document.querySelector('#ensViz, .ens-spectrum')), 'web Ensemble must not render a spectrum');

    // EFMD's accent picker must drive Ensemble (and survive artwork loading).
    await pageA.evaluate(() => {
      document.documentElement.style.setProperty('--ef-signal', '#2a9d8f');
      window.dispatchEvent(new CustomEvent('efmd-accent-change', { detail: { color: '#2a9d8f' } }));
    });
    await pageA.waitForFunction(() => window.EFMD_ENSEMBLE && window.EFMD_ENSEMBLE.state.accent === '42, 157, 143', null, { timeout: 2000 });
    console.log('efmd accent:', (await pageA.evaluate(() => window.EFMD_ENSEMBLE.state.accent)), '(tide teal)');

    // A searches and selects a song
    await pageA.click('#ensSearchBtn');
    await pageA.fill('#ensSearchInput', '无人值守');
    await pageA.waitForSelector('.ens-result');
    await pageA.locator('.ens-result button', { hasText: '立即播放' }).first().click();
    await pageB.waitForFunction(() => window.EFMD_ENSEMBLE && window.EFMD_ENSEMBLE.state.active && window.EFMD_ENSEMBLE.state.sharedPlaying && window.EFMD_ENSEMBLE.state.playing, null, { timeout: 6000 });
    await pageB.waitForTimeout(1100);
    let stateA = await pageA.evaluate(() => window.EFMD_ENSEMBLE.state);
    let stateB = await pageB.evaluate(() => window.EFMD_ENSEMBLE.state);
    assert(stateA.track === trackA.name && stateB.track === trackA.name, 'both devices should show ' + trackA.name);
    assert(stateA.accent === '42, 157, 143', 'Ensemble should keep the EFMD accent after artwork loads');
    assert(Math.abs(stateA.time - stateB.time) < 1.5, 'A/B playback time should stay within 1.5s');
    const designCheck = await pageA.evaluate(() => {
      const root = document.getElementById('ensemble-root');
      const cs = getComputedStyle(root);
      return {
        bg: cs.backgroundColor,
        ink: cs.getPropertyValue('--ens-ink').trim(),
        tri: getComputedStyle(document.querySelector('.ens-tri i')).backgroundColor,
        oldLayers: document.querySelectorAll('.ens-bg, #ensBgA, #ensBgB, #ensDust, .ens-spectrum, #ensViz, .ens-cover-glow').length,
        coverHatch: Boolean(document.querySelector('.ens-cover-hatch')),
        paper: Boolean(document.querySelector('.ens-paper')),
      };
    });
    assert(designCheck.oldLayers === 0, 'dark blurred/particle/spectrum layers must be removed from web Ensemble');
    assert(designCheck.coverHatch && designCheck.paper, 'web Ensemble should use the Wallpaper paper + hatch grammar');
    const mobileDesign = await pageB.evaluate(() => ({
      backdrop: getComputedStyle(document.querySelector('.ens-cover-badge')).backdropFilter,
      oldLayers: document.querySelectorAll('.ens-bg, #ensDust, .ens-cover-glow').length,
    }));
    assert(mobileDesign.backdrop === 'none' && mobileDesign.oldLayers === 0, 'mobile Ensemble should use the shared paper design without blur layers');
    console.log('select sync:', stateA.track, 'A', stateA.time.toFixed(2) + 's', 'B', stateB.time.toFixed(2) + 's');
    console.log('shared design:', 'paper + ink, contour + hatch, no blur/particle/spectrum layers');
    await pageA.screenshot({ path: path.join(ROOT, 'docs', 'screens', 'ensemble-04-desktop-playing.png') });
    await pageB.screenshot({ path: path.join(ROOT, 'docs', 'screens', 'ensemble-10-mobile-playing.png') });

    // B pauses -> A pauses
    await pageB.click('#ensPlayBtn');
    await pageA.waitForFunction(() => window.EFMD_ENSEMBLE && !window.EFMD_ENSEMBLE.state.sharedPlaying && !window.EFMD_ENSEMBLE.state.playing, null, { timeout: 3000 });
    await pageB.waitForTimeout(350);
    stateA = await pageA.evaluate(() => window.EFMD_ENSEMBLE.state);
    stateB = await pageB.evaluate(() => window.EFMD_ENSEMBLE.state);
    assert(!stateA.playing && !stateB.playing, 'both devices should be paused');
    console.log('pause sync: A', stateA.time.toFixed(2), 'B', stateB.time.toFixed(2));

    // A resumes -> B resumes
    await pageA.click('#ensPlayBtn');
    await pageB.waitForFunction(() => window.EFMD_ENSEMBLE && window.EFMD_ENSEMBLE.state.sharedPlaying && window.EFMD_ENSEMBLE.state.playing, null, { timeout: 3000 });
    await pageA.waitForTimeout(700);
    stateA = await pageA.evaluate(() => window.EFMD_ENSEMBLE.state);
    stateB = await pageB.evaluate(() => window.EFMD_ENSEMBLE.state);
    assert(Math.abs(stateA.time - stateB.time) < 1.5, 'play resume should stay close');
    console.log('resume sync: A', stateA.time.toFixed(2), 'B', stateB.time.toFixed(2));

    // B seeks to 50%
    const rail = await pageB.locator('#ensRail').boundingBox();
    await pageB.mouse.click(rail.x + rail.width * 0.5, rail.y + rail.height / 2);
    const durationSec = (stateA.durationMs || 0) / 1000;
    await pageB.waitForFunction((expected) => window.EFMD_ENSEMBLE && Math.abs(window.EFMD_ENSEMBLE.state.targetMs / 1000 - expected) < 4, durationSec * 0.5, { timeout: 3000 });
    await pageB.waitForTimeout(500);
    stateA = await pageA.evaluate(() => window.EFMD_ENSEMBLE.state);
    stateB = await pageB.evaluate(() => window.EFMD_ENSEMBLE.state);
    assert(Math.abs(stateA.time - durationSec * 0.5) < 4 && Math.abs(stateB.time - durationSec * 0.5) < 4, 'seek should land near 50%');
    assert(Math.abs(stateA.time - stateB.time) < 1.5, 'seek sync should stay close');
    console.log('seek sync: A', stateA.time.toFixed(2), 'B', stateB.time.toFixed(2), 'of', durationSec.toFixed(0));

    // A enqueues another song
    await pageA.click('#ensSearchBtn');
    await pageA.fill('#ensSearchInput', trackB.name);
    await pageA.waitForSelector('.ens-result');
    await pageA.locator('.ens-result button', { hasText: '点歌' }).first().click();
    await pageA.waitForTimeout(600);
    stateA = await pageA.evaluate(() => window.EFMD_ENSEMBLE.state);
    stateB = await pageB.evaluate(() => window.EFMD_ENSEMBLE.state);
    assert(stateA.queue.includes(trackB.name) && stateB.queue.includes(trackB.name), 'queue should sync to both devices');
    await pageA.screenshot({ path: path.join(ROOT, 'docs', 'screens', 'ensemble-05-search-queue.png') });
    await pageA.click('#ensSearchClose');
    console.log('queue sync:', stateA.queue.join(', '));

    // B clicks next -> both play the queued song
    await pageB.click('#ensNextBtn');
    await pageA.waitForFunction((name) => window.EFMD_ENSEMBLE && window.EFMD_ENSEMBLE.state.track === name && window.EFMD_ENSEMBLE.state.sharedPlaying, trackB.name, { timeout: 5000 });
    await pageB.waitForFunction((name) => window.EFMD_ENSEMBLE && window.EFMD_ENSEMBLE.state.track === name && window.EFMD_ENSEMBLE.state.sharedPlaying, trackB.name, { timeout: 5000 });
    await pageA.waitForTimeout(800);
    stateA = await pageA.evaluate(() => window.EFMD_ENSEMBLE.state);
    stateB = await pageB.evaluate(() => window.EFMD_ENSEMBLE.state);
    assert(stateA.queue.length === 0 && stateB.queue.length === 0, 'queue should be consumed');
    console.log('next sync:', stateA.track, 'A', stateA.time.toFixed(2), 'B', stateB.time.toFixed(2));

    // A clears the room
    await pageA.click('#ensSearchBtn');
    await pageA.click('#ensClearBtn');
    await pageA.waitForFunction(() => window.EFMD_ENSEMBLE && !window.EFMD_ENSEMBLE.state.active, null, { timeout: 4000 });
    await pageB.waitForFunction(() => window.EFMD_ENSEMBLE && !window.EFMD_ENSEMBLE.state.active, null, { timeout: 5000 });
    console.log('room cleared on both web devices');
    await ctxA.close();
    await ctxB.close();

    // Wallpaper joins shared room, follows commands, then returns to own playlist
    const wpage = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    wpage.on('pageerror', (e) => errors.push('wallpaper pageerror: ' + e.message));
    wpage.on('console', (m) => { if (m.type() === 'error') errors.push('wallpaper console: ' + m.text()); });
    await wpage.goto(WALLPAPER + '?server=' + encodeURIComponent(SERVER), { waitUntil: 'load' });
    await wpage.waitForFunction(() => window.EFMD_WALLPAPER && window.EFMD_WALLPAPER.state.ready, null, { timeout: 10000 });
    await wpage.waitForTimeout(500);
    let wstate = await wpage.evaluate(() => window.EFMD_WALLPAPER.state);
    assert(wstate.mode === 'own', 'wallpaper should start in its own playlist mode');
    await command({ action: 'select', trackId: trackA.id });
    await wpage.waitForFunction(() => window.EFMD_WALLPAPER.state.mode === 'shared' && window.EFMD_WALLPAPER.state.playing, null, { timeout: 6000 });
    await wpage.waitForTimeout(1200);
    wstate = await wpage.evaluate(() => window.EFMD_WALLPAPER.state);
    assert(wstate.track === trackA.name, 'wallpaper should switch to shared track');
    assert(Math.abs(wstate.time * 1000 - wstate.sharedTargetMs) < 1500, 'wallpaper should align to shared position');
    await wpage.screenshot({ path: path.join(ROOT, 'docs', 'screens', 'ensemble-20-wallpaper-shared.png') });
    console.log('wallpaper shared:', wstate.track, 'time', wstate.time.toFixed(2), 'target', (wstate.sharedTargetMs / 1000).toFixed(2));

    await command({ action: 'seek', positionMs: 18000 });
    await command({ action: 'play' });
    await wpage.waitForTimeout(1200);
    wstate = await wpage.evaluate(() => window.EFMD_WALLPAPER.state);
    assert(wstate.playing && Math.abs(wstate.time - 18.9) < 3, 'wallpaper should follow seek/play');
    console.log('wallpaper seek+play:', wstate.time.toFixed(2) + 's');

    // Cross-origin JSON POST from file:// (same path as wallpaper ended reporting)
    const cors = await wpage.evaluate(async ({ server, trackId }) => {
      const r = await fetch(server + '/api/ensemble/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'enqueue', trackId })
      });
      const data = await r.json();
      return { status: r.status, ok: data.ok, queue: (data.queue || []).map((q) => q.name) };
    }, { server: SERVER, trackId: trackB.id }).catch((e) => ({ error: String(e) }));
    assert(cors.status === 200 && cors.queue.includes(trackB.name), 'CORS preflight/JSON POST should reach the handler (got ' + JSON.stringify(cors) + ')');

    await command({ action: 'clear' });
    await wpage.waitForFunction(() => window.EFMD_WALLPAPER.state.mode === 'own' && window.EFMD_WALLPAPER.state.ready, null, { timeout: 8000 });
    await wpage.waitForTimeout(500);
    wstate = await wpage.evaluate(() => window.EFMD_WALLPAPER.state);
    assert(wstate.mode === 'own' && wstate.playing, 'wallpaper should resume own playlist after clear');
    console.log('wallpaper back to own playlist:', wstate.track, 'count', wstate.count);
    await wpage.close();

    if (errors.length) throw new Error('browser errors:\n' + errors.join('\n'));
    console.log('ALL ENSEMBLE CHECKS PASSED');
  } finally {
    await command({ action: 'clear' }).catch(() => {});
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
