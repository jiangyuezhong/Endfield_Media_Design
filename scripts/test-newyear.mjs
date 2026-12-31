// End-to-end test for the EFMD New Year easter egg (跨年彩蛋 / NEW YEAR PROTOCOL):
//   - footer countdown chip on 12/20–12/31 and greeting chip on 01/01–01/05
//   - full-screen countdown overlay, 10s rehearsal, midnight celebration + fireworks
//   - midnight auto-open right after 00:00, perf mode (fx off), ?newyear=0 disable
//   - chip hops into the ensemble footer on /ensemble; overlay stays above it
//   - EFMD Wallpaper countdown clock + burst card
// Requires a running EFMD server (default http://127.0.0.1:8787).
// Run: node scripts/test-newyear.mjs
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = (process.env.EFMD_TEST_SERVER || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const WALLPAPER = pathToFileURL(path.join(ROOT, 'wallpaper', 'efmd-wallpaper', 'index.html')).href;
const SHOTS = path.join(ROOT, 'docs', 'screens');
const LAUNCH_ARGS = ['--autoplay-policy=no-user-gesture-required', '--allow-file-access-from-files'];

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT FAILED: ' + message);
}

async function pinClock(page, date, { advance = true } = {}) {
  const base = date.getTime();
  await page.evaluate(({ base, advance }) => {
    const start = performance.now();
    window.EFMD_NEWYEAR.setNow(advance ? () => base + (performance.now() - start) : () => base);
  }, { base, advance });
}

async function canvasAlphaSamples(page) {
  return page.evaluate(() => {
    const canvas = document.getElementById('ny-overlay').querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let hits = 0;
    for (let i = 3; i < data.length; i += 4 * 89) if (data[i] > 12) hits++;
    return hits;
  });
}

async function rectInsideViewport(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { ok: false, reason: 'missing ' + sel };
    const r = el.getBoundingClientRect();
    const ok = r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
    return { ok, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] };
  }, selector);
}

async function main() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: LAUNCH_ARGS });

  try {
    /* ------------------------------------------------------------------ A */
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

      await page.goto(SERVER + '/?newyear=1', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.EFMD_NEWYEAR && document.getElementById('ny-overlay'));
      await pinClock(page, new Date(2026, 11, 31, 23, 59, 48, 0));
      await page.waitForTimeout(500);

      const chip = await page.evaluate(() => {
        const el = document.getElementById('ny-chip');
        return { hidden: el.hidden, text: el.innerText.replace(/\s+/g, ' '), parent: el.parentElement.className };
      });
      assert(!chip.hidden && /距 2027 \d{2}:\d{2}:\d{2}/.test(chip.text), 'footer chip should count down to 2027 (got ' + chip.text + ')');
      assert(chip.parent === 'site-foot', 'chip should live in .site-foot on normal pages');

      const before = await page.evaluate(() => ({
        state: window.EFMD_NEWYEAR.state,
        digits: document.querySelector('[data-ny-digits]').innerText.replace(/\s+/g, ' '),
        sub: document.querySelector('[data-ny-sub]').innerText,
        ghost: document.querySelector('[data-ny-ghost]').textContent
      }));
      assert(before.state.open && before.state.mode === 'countdown', 'overlay should open in countdown mode');
      assert(before.ghost === '2027', 'ghost year should be 2027');
      assert(/时/.test(before.digits) && /分/.test(before.digits) && /秒/.test(before.digits), 'countdown should show 时/分/秒 units');
      assert(before.sub.includes('2027.01.01 00:00'), 'subtitle should name the target moment');
      assert(before.state.remainingMs > 0 && before.state.remainingMs <= 13000, 'remaining should follow the pinned clock');
      await page.screenshot({ path: path.join(SHOTS, 'newyear-01-countdown-desktop.png') });
      console.log('countdown chip + overlay OK:', chip.text, '|', before.digits, '|', before.sub);

      // Wait for the pinned clock to cross midnight while the overlay is open.
      await page.waitForFunction(() => window.EFMD_NEWYEAR.state.mode === 'celebrate', null, { timeout: 16000 });
      await page.waitForTimeout(2400);
      const after = await page.evaluate(() => {
        const o = document.getElementById('ny-overlay');
        const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        return {
          state: window.EFMD_NEWYEAR.state,
          year: o.querySelector('[data-ny-year]').textContent,
          kicker: o.querySelector('[data-ny-kicker2]').textContent,
          msg: o.querySelector('[data-ny-msg]').textContent,
          overlayMode: o.dataset.mode,
          top: !!el.closest('#ny-overlay')
        };
      });
      assert(after.state.open && after.state.mode === 'celebrate', 'midnight crossing should switch to celebrate');
      assert(after.state.year === 2027 && after.year === '2027', 'celebration should target 2027');
      assert(after.state.celebrated === true, 'real crossing should be marked celebrated');
      assert(after.state.fx && after.state.fxActive, 'fireworks should run when effects are allowed');
      assert(after.state.particles > 0 || after.state.rockets > 0, 'fireworks should emit particles');
      assert(after.overlayMode === 'celebrate', 'overlay data-mode should be celebrate');
      assert(after.kicker.includes('NEW YEAR PROTOCOL COMPLETE'), 'kicker should read NEW YEAR PROTOCOL COMPLETE');
      assert(after.top, 'overlay should stay on top');
      const alpha = await canvasAlphaSamples(page);
      assert(alpha > 20, 'fireworks canvas should have visible pixels (got ' + alpha + ')');
      await page.screenshot({ path: path.join(SHOTS, 'newyear-04-celebrate-desktop.png') });
      console.log('midnight celebration OK: year', after.year, '| particles', after.state.particles, '| canvas samples', alpha);

      // Close -> chip becomes the greeting, replaying it opens straight into the celebration.
      await page.click('.ny__close');
      await page.waitForTimeout(500);
      const closed = await page.evaluate(() => ({
        open: window.EFMD_NEWYEAR.state.open,
        fxA: window.EFMD_NEWYEAR.state.fxActive,
        lock: document.documentElement.classList.contains('ny-open'),
        chip: document.getElementById('ny-chip').innerText.replace(/\s+/g, ' ')
      }));
      assert(!closed.open && !closed.fxA && !closed.lock, 'closing should stop fireworks and release scroll lock');
      assert(closed.chip === '2027 新年快乐', 'after midnight the chip should greet (got ' + closed.chip + ')');

      await page.click('#ny-chip');
      await page.waitForTimeout(800);
      const reopened = await page.evaluate(() => ({
        mode: window.EFMD_NEWYEAR.state.mode,
        year: window.EFMD_NEWYEAR.state.year,
        label: document.querySelector('[data-ny-year]').textContent
      }));
      assert(reopened.mode === 'celebrate' && reopened.year === 2027 && reopened.label === '2027', 'chip on Jan 1–5 should replay the celebration');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      assert(!(await page.evaluate(() => window.EFMD_NEWYEAR.state.open)), 'Escape should close the overlay');
      assert(errors.length === 0, 'desktop page errors: ' + errors.join(' | '));
      await ctx.close();
      console.log('close / replay / escape OK');
    }

    /* ------------------------------------------------------------------ B */
    {
      // 10 second rehearsal from 22:00 (no real midnight needed).
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(SERVER + '/?newyear=1', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.EFMD_NEWYEAR && window.EFMD_NEWYEAR.state.mode === 'countdown');
      await pinClock(page, new Date(2026, 11, 31, 22, 0, 0, 0));
      await page.waitForTimeout(300);
      await page.click('[data-ny-preview]');
      await page.waitForTimeout(3300);
      const mid = await page.evaluate(() => ({
        state: window.EFMD_NEWYEAR.state,
        digits: document.querySelector('[data-ny-digits]').innerText.replace(/\s+/g, ' '),
        sub: document.querySelector('[data-ny-sub]').innerText
      }));
      assert(mid.state.rehearsal && mid.state.mode === 'countdown', 'preview should run a rehearsal countdown');
      assert(/^00 时 : 00 分 : 0\d 秒$/.test(mid.digits.trim()) || /00.*00.*0\d/.test(mid.digits), 'rehearsal digits should count down seconds (got ' + mid.digits + ')');
      assert(mid.sub.includes('跨年预演'), 'rehearsal subtitle should say 跨年预演');
      await page.screenshot({ path: path.join(SHOTS, 'newyear-02-rehearsal-desktop.png') });
      await page.waitForFunction(() => window.EFMD_NEWYEAR.state.mode === 'celebrate', null, { timeout: 14000 });
      await page.waitForTimeout(2200);
      const done = await page.evaluate(() => ({
        kicker: document.querySelector('[data-ny-kicker2]').textContent,
        year: document.querySelector('[data-ny-year]').textContent,
        rehearsal: window.EFMD_NEWYEAR.state.rehearsal,
        fxActive: window.EFMD_NEWYEAR.state.fxActive
      }));
      assert(done.kicker.includes('REHEARSAL COMPLETE'), 'rehearsal should end with REHEARSAL COMPLETE (got ' + done.kicker + ')');
      assert(done.year === '2027' && !done.rehearsal && done.fxActive, 'rehearsal should end in the 2027 celebration');
      await page.screenshot({ path: path.join(SHOTS, 'newyear-03-celebrate-desktop.png') });
      assert(errors.length === 0, 'rehearsal page errors: ' + errors.join(' | '));
      await ctx.close();
      console.log('rehearsal OK');
    }

    /* ------------------------------------------------------------------ C */
    {
      // Fresh visit within 5 minutes after midnight auto-celebrates once.
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(SERVER + '/', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.EFMD_NEWYEAR);
      await page.evaluate(() => { try { sessionStorage.clear(); } catch (e) {} });
      await pinClock(page, new Date(2027, 0, 1, 0, 0, 24, 0));
      await page.waitForFunction(() => window.EFMD_NEWYEAR.state.mode === 'celebrate' && window.EFMD_NEWYEAR.state.open, null, { timeout: 4000 });
      await page.waitForTimeout(900);
      const info = await page.evaluate(() => ({
        state: window.EFMD_NEWYEAR.state,
        chip: document.getElementById('ny-chip').innerText.replace(/\s+/g, ' ')
      }));
      assert(info.state.year === 2027 && info.state.celebrated === true, 'auto-open should celebrate 2027 and mark it');
      assert(info.chip === '2027 新年快乐', 'chip in early January should greet');
      await page.screenshot({ path: path.join(SHOTS, 'newyear-05-auto-open.png') });
      // Reloading in the same session must not fire again.
      await page.evaluate(() => { try { sessionStorage.setItem('efmd-ny-2027', '1'); } catch (e) {} });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.EFMD_NEWYEAR);
      await page.evaluate(() => {
        const base = new Date(2027, 0, 1, 0, 1, 0, 0).getTime();
        window.EFMD_NEWYEAR.setNow(() => base);
      });
      await page.waitForTimeout(900);
      assert(!(await page.evaluate(() => window.EFMD_NEWYEAR.state.open)), 'already-celebrated session should not auto-open again');
      await ctx.close();
      console.log('just-after-midnight auto-open + once-per-session OK');
    }

    /* ------------------------------------------------------------------ D */
    {
      // Performance path: effects off -> no canvas loop, static sunburst only.
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(SERVER + '/?newyear=1', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.EFMD_NEWYEAR && window.EFMD_NEWYEAR.state.mode === 'countdown');
      await pinClock(page, new Date(2026, 11, 31, 20, 0, 0, 0));
      await page.evaluate(() => {
        document.documentElement.dataset.efEffects = 'off';
        window.EFMD_NEWYEAR.celebrate(2027);
      });
      await page.waitForTimeout(1400);
      const fxOff = await page.evaluate(() => ({
        fx: window.EFMD_NEWYEAR.state.fx,
        fxActive: window.EFMD_NEWYEAR.state.fxActive,
        particles: window.EFMD_NEWYEAR.state.particles,
        dataset: document.getElementById('ny-overlay').dataset.fx,
        year: document.querySelector('[data-ny-year]').textContent
      }));
      assert(fxOff.fx === false && fxOff.fxActive === false && fxOff.particles === 0, 'fx off should skip the canvas fireworks');
      assert(fxOff.dataset === 'off' && fxOff.year === '2027', 'fx off should still celebrate with the static path');
      assert((await canvasAlphaSamples(page)) === 0, 'fx off canvas should stay empty');
      await page.screenshot({ path: path.join(SHOTS, 'newyear-06-fx-off.png') });
      await ctx.close();
      console.log('fx-off (perf mode) OK');
    }

    /* ------------------------------------------------------------------ E */
    for (const vp of [
      { n: 'mobile', w: 390, h: 844, mobile: true },
      { n: 'landscape', w: 844, h: 390, mobile: true },
      { n: 'tablet', w: 1024, h: 768, mobile: false }
    ]) {
      const ctx = await browser.newContext({
        viewport: { width: vp.w, height: vp.h },
        isMobile: vp.mobile,
        hasTouch: vp.mobile,
        deviceScaleFactor: vp.mobile ? 2 : 1
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(SERVER + '/?newyear=1', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.EFMD_NEWYEAR && window.EFMD_NEWYEAR.state.mode === 'countdown');
      await pinClock(page, new Date(2026, 11, 31, 21, 0, 0, 0));
      await page.waitForTimeout(600);
      for (const sel of ['[data-ny-digits]', '[data-ny-sub]', '.ny__count .ny__actions', '.ny__close']) {
        const r = await rectInsideViewport(page, sel);
        assert(r.ok, vp.n + ' countdown ' + sel + ' should be inside the viewport (' + JSON.stringify(r) + ')');
      }
      await page.screenshot({ path: path.join(SHOTS, 'newyear-vp-' + vp.n + '-countdown.png') });
      await page.evaluate(() => window.EFMD_NEWYEAR.celebrate(2027));
      await page.waitForTimeout(2200);
      for (const sel of ['.ny__year', '.ny__title', '[data-ny-msg]', '.ny__celebrate .ny__actions']) {
        const r = await rectInsideViewport(page, sel);
        assert(r.ok, vp.n + ' celebrate ' + sel + ' should be inside the viewport (' + JSON.stringify(r) + ')');
      }
      await page.screenshot({ path: path.join(SHOTS, 'newyear-vp-' + vp.n + '-celebrate.png') });
      assert(errors.length === 0, vp.n + ' page errors: ' + errors.join(' | '));
      await ctx.close();
      console.log('viewport', vp.n, 'OK');
    }

    /* ------------------------------------------------------------------ F */
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(SERVER + '/ensemble', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.EFMD_NEWYEAR && document.querySelector('.ens-footer'));
      await page.waitForTimeout(600);
      const placement = await page.evaluate(() => {
        const c = document.getElementById('ny-chip');
        return { hidden: c.hidden, parent: c.parentElement.className, text: c.innerText.replace(/\s+/g, ' ') };
      });
      assert(!placement.hidden && placement.parent === 'ens-footer', 'chip should hop into the ensemble footer (got ' + JSON.stringify(placement) + ')');
      assert(/距 2027|2027 新年快乐|跨年彩蛋/.test(placement.text), 'chip should render inside the ensemble footer');
      await page.screenshot({ path: path.join(SHOTS, 'newyear-07-ensemble-footer.png') });
      await page.click('#ny-chip');
      await page.waitForTimeout(700);
      const over = await page.evaluate(() => {
        const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        return { open: window.EFMD_NEWYEAR.state.open, top: !!el.closest('#ny-overlay') };
      });
      assert(over.open && over.top, 'overlay should stay above the ensemble layer');
      await page.screenshot({ path: path.join(SHOTS, 'newyear-07-over-ensemble.png') });
      await page.click('.ny__count [data-ny-link]');
      await page.waitForTimeout(600);
      const afterCta = await page.evaluate(() => ({ open: window.EFMD_NEWYEAR.state.open, path: location.pathname }));
      assert(!afterCta.open && afterCta.path === '/ensemble', 'CTA should close the overlay and keep /ensemble');
      await page.evaluate(() => { history.pushState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); });
      await page.waitForFunction(() => {
        const c = document.getElementById('ny-chip');
        return c && c.parentElement && c.parentElement.classList.contains('site-foot');
      }, null, { timeout: 5000 });
      assert(errors.length === 0, 'ensemble page errors: ' + errors.join(' | '));
      await ctx.close();
      console.log('ensemble footer chip + overlay layering OK');
    }

    /* ------------------------------------------------------------------ G */
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(SERVER + '/?newyear=0', { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);
      const off = await page.evaluate(() => ({
        api: typeof window.EFMD_NEWYEAR,
        chip: !!document.getElementById('ny-chip'),
        overlay: !!document.getElementById('ny-overlay')
      }));
      assert(off.api === 'undefined' && !off.chip && !off.overlay, '?newyear=0 should disable the easter egg (got ' + JSON.stringify(off) + ')');
      await ctx.close();
      console.log('?newyear=0 disable OK');
    }

    /* ------------------------------------------------------------------ H */
    {
      const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(WALLPAPER + '?server=' + encodeURIComponent(SERVER) + '&ensemble=0&newyear=burst&folder=demo&shuffle=0', { waitUntil: 'load' });
      await page.waitForFunction(() => window.EFMD_WALLPAPER && window.EFMD_WALLPAPER.state.ready, null, { timeout: 10000 });
      await page.waitForTimeout(900);
      const wp = await page.evaluate(() => {
        const s = window.EFMD_WALLPAPER.state;
        const card = document.querySelector('.ny-burst__card');
        const r = card.getBoundingClientRect();
        return {
          clockDate: s.clockDate,
          burst: s.newyearBurst,
          preview: s.newyearPreview,
          inside: r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
        };
      });
      // Expected clock line from the real wall clock.
      const now = new Date();
      let expected;
      if (now.getMonth() === 11 && now.getDate() >= 20) expected = new RegExp('^距 ' + (now.getFullYear() + 1) + ' · (\\d+天 )?\\d{2}:\\d{2}:\\d{2}$');
      else if (now.getMonth() === 0 && now.getDate() <= 5) expected = new RegExp('^' + now.getFullYear() + ' 新年快乐$');
      else expected = /^\d{4}\.\d{2}\.\d{2} · /;
      assert(expected.test(wp.clockDate), 'wallpaper clock should show the new year line (' + wp.clockDate + ' vs ' + expected + ')');
      assert(wp.burst === true && wp.preview === 2027, 'newyear=burst should show the 2027 burst card');
      assert(wp.inside, 'burst card should sit inside the 1920x1080 viewport');
      await page.screenshot({ path: path.join(SHOTS, 'newyear-wallpaper-burst.png') });
      await page.evaluate(() => window.EFMD_WALLPAPER.hideNewyearBurst());
      await page.waitForTimeout(300);
      const hidden = await page.evaluate(() => ({ burst: window.EFMD_WALLPAPER.state.newyearBurst, hidden: document.getElementById('nyBurst').hidden }));
      assert(hidden.burst === false && hidden.hidden === true, 'burst card should hide again');
      assert(errors.length === 0, 'wallpaper page errors: ' + errors.join(' | '));
      await ctx.close();
      console.log('wallpaper countdown clock + burst card OK:', wp.clockDate);
    }

    console.log('\nNew Year easter egg: ALL CHECKS PASSED');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
