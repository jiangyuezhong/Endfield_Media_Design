/* RATE UI · 流光档案 — EFMD theme runtime
   Original implementation inspired by the KLWP preset "Rate UI v1.7" by zero.
   It ports the design language (blurred light field, editorial clock, blue
   accent, white media card, square icon buttons) and the motion language
   (fade + Y offset + overshoot state switches, breathing layers, route and
   scroll transitions) to the EFMD web DOM. No artwork or fonts from the
   original pack are redistributed. */
(() => {
  const api = window.EFMDTheme;
  if (!api) return;
  const root = document.documentElement;
  const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  function wavePath(phase, amplitude) {
    const points = [];
    // 1200 units = two identical 600-unit tiles. Translating the SVG by -50%
    // therefore loops seamlessly while the sine crest appears to travel.
    for (let x = 0; x <= 1200; x += 4) {
      const y = 28 + amplitude * Math.sin((x / 300) * Math.PI * 2 + phase);
      points.push(`${x === 0 ? 'M' : 'L'}${x.toFixed(0)} ${y.toFixed(1)}`);
    }
    return points.join(' ');
  }
  const WAVE_SVG = [
    '<svg class="ru-wave-svg" viewBox="0 0 1200 56" preserveAspectRatio="none" aria-hidden="true">',
    `<path class="ru-wave-third" d="${wavePath(Math.PI, 12)}"/>`,
    `<path class="ru-wave-main" d="${wavePath(0, 18)}"/>`,
    `<path class="ru-wave-second" d="${wavePath(Math.PI * 0.55, 15)}"/>`,
    '</svg>',
  ].join('');
  const state = { timer: 0, decorateTimer: 0, revealTimer: 0, routeTimer: 0, npTimer: 0, battery: null };
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const pad = (n) => String(Math.floor(n)).padStart(2, '0');
  const fmtTime = (seconds) => {
    const s = Number.isFinite(seconds) && seconds > 0 ? Math.max(0, Math.floor(seconds)) : 0;
    return `${pad(s / 60)}:${pad(s % 60)}`;
  };

  function ensureAmbient() {
    if (document.getElementById('ru-ambient')) return;
    const layer = document.createElement('div');
    layer.id = 'ru-ambient';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = '<i class="ru-blob ru-blob-a"></i><i class="ru-blob ru-blob-b"></i><i class="ru-blob ru-blob-c"></i>';
    const host = document.body || root;
    host.insertBefore(layer, host.firstChild);
  }

  function parseFacts(hero) {
    const facts = { folders: '', images: '', tracks: '', videos: '', updated: '' };
    hero.querySelectorAll('.ef-facts li').forEach((li) => {
      const label = (li.querySelector('.ef-field')?.textContent || '').trim();
      const value = li.textContent.replace(label, '').trim();
      if (label.includes('文件夹')) facts.folders = value;
      else if (label.includes('图像') || label.includes('图片')) facts.images = value;
      else if (label.includes('曲目') || label.includes('音乐')) facts.tracks = value;
      else if (label.includes('视频')) facts.videos = value;
      else if (label.includes('更新')) facts.updated = value;
    });
    return facts;
  }

  function dashboardHtml() {
    return [
      '<div class="ru-dash-head">',
      '  <div class="ru-clockblock">',
      '    <span class="ru-welcome">WELCOME</span>',
      '    <div class="ru-time" data-ru-clock>--:--</div>',
      '    <div class="ru-date" data-ru-date>---- ------ --</div>',
      '  </div>',
      '  <span class="ru-mark" aria-hidden="true"><i></i></span>',
      '</div>',
      '<div class="ru-board">',
      '  <a class="ru-feature" data-ru-feature-link href="#index" aria-label="打开最新归档文件夹">',
      '    <img data-ru-feature-img alt="" />',
      '    <span class="ru-feature-tag"><i></i><span><b data-ru-feature-folder>本地媒体库</b><small>最新归档 / FEATURED</small></span></span>',
      '  </a>',
      '  <div class="ru-card" data-ru-mode="now">',
      '    <button type="button" class="ru-mark-btn" data-ru-now-open aria-label="展开正在播放">↗</button>',
      '    <div class="ru-tabs" role="tablist" aria-label="Rate UI 面板">',
      '      <button type="button" role="tab" data-ru-tab="now" aria-selected="true" class="is-active">NOW</button>',
      '      <button type="button" role="tab" data-ru-tab="index" aria-selected="false">INDEX</button>',
      '      <button type="button" role="tab" data-ru-tab="files" aria-selected="false">FILES</button>',
      '    </div>',
      '    <div class="ru-panes">',
      '      <div class="ru-pane is-active" data-ru-pane="now">',
      '        <div class="ru-now">',
      '          <div class="ru-now-copy">',
      '            <p class="ru-now-kicker"><span class="ru-live-dot"></span><span data-ru-now-kicker>NOW PLAYING</span></p>',
      '            <button type="button" class="ru-now-title" data-ru-now-title>本地媒体库</button>',
      '            <span class="ru-now-artist" data-ru-now-artist>EFMD / LOCAL ARCHIVE</span>',
      '            <div class="ru-now-time"><span data-ru-now-pos>00:00</span><em>/</em><span data-ru-now-len>00:00</span></div>',
      '            <div class="ru-progress" aria-hidden="true"><i data-ru-progress></i></div>',
      '          </div>',
      '          <div class="ru-now-cover"><img data-ru-now-cover alt="" /></div>',
      '        </div>',
      '      </div>',
      '      <div class="ru-pane" data-ru-pane="index">',
      '        <p class="ru-pane-kicker">LOCAL LIBRARY / 总览</p>',
      '        <div class="ru-stat-grid">',
      '          <div><b data-ru-stat="folders">—</b><span>FOLDERS</span></div>',
      '          <div><b data-ru-stat="images">—</b><span>IMAGES</span></div>',
      '          <div><b data-ru-stat="tracks">—</b><span>TRACKS</span></div>',
      '          <div><b data-ru-stat="videos">—</b><span>VIDEOS</span></div>',
      '        </div>',
      '        <p class="ru-pane-note">更新于 <b data-ru-stat="updated">—</b> · 文件只存在这台设备上</p>',
      '      </div>',
      '      <div class="ru-pane" data-ru-pane="files">',
      '        <p class="ru-pane-kicker">SHORTCUTS / 入口</p>',
      '        <div class="ru-file-links">',
      '          <a href="/files"><span>01</span><b>文件管理</b><small>上传 / 共享 / 下载</small></a>',
      '          <a href="/search"><span>02</span><b>搜索全部</b><small>文件名 · 曲名 · 作者</small></a>',
      '          <a href="/themes"><span>03</span><b>主题换装</b><small>Rate UI / 流光</small></a>',
      '          <a href="/themes/editor"><span>04</span><b>主题编辑器</b><small>自己改一套</small></a>',
      '        </div>',
      '      </div>',
      '    </div>',
      '    <div class="ru-wave-band ru-wave-card" aria-hidden="true">' + WAVE_SVG + '</div>',
      '    <div class="ru-meta">',
      '      <div class="ru-meta-copy">',
      '        <p><span>EVENT</span><b data-ru-event>最新归档</b></p>',
      '        <p><span>WEATHER</span><b data-ru-weather>本地 · ONLINE</b></p>',
      '      </div>',
      '      <div class="ru-icon-links">',
      '        <a href="/search" aria-label="搜索全部" title="搜索全部"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg></a>',
      '        <a href="/files" aria-label="文件管理" title="文件管理"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15"/><path d="M4 10h16M9 5v15"/></svg></a>',
      '      </div>',
      '    </div>',
      '    <div class="ru-card-foot">',
      '      <div class="ru-chips"><span class="ru-chip" data-ru-chip-folders>— FOLDERS</span><span class="ru-chip" data-ru-chip-tracks>— TRACKS</span></div>',
      '      <span class="ru-card-status"><i></i>LOCAL</span>',
      '    </div>',
      '  </div>',
      '  <span class="ru-caret" aria-hidden="true"></span>',
      '  <div class="ru-dash-foot"><span class="ru-scroll-track"><i data-ru-scroll></i></span><span data-ru-battery>LOCAL</span></div>',
      '</div>',
    ].join('\n');
  }

  function setText(scope, attr, value) {
    const el = scope.querySelector(`[data-ru-${attr}]`);
    if (!el) return;
    const next = value == null ? '' : String(value);
    if (el.textContent !== next) el.textContent = next;
  }

  function syncDashboard(section, hero) {
    const facts = parseFacts(hero);
    const featureImg = hero.querySelector('.hero-frame img');
    const featureLink = hero.querySelector('.hero-latest a');
    const folder = (featureLink?.textContent || hero.querySelector('.hero-latest a')?.textContent || '本地媒体库').trim();
    const href = featureLink?.getAttribute('href') || '#index';
    const imageSrc = featureImg?.currentSrc || featureImg?.getAttribute('src') || '';
    const link = section.querySelector('[data-ru-feature-link]');
    if (link) link.setAttribute('href', href);
    const img = section.querySelector('[data-ru-feature-img]');
    if (img && imageSrc) { img.src = imageSrc; img.alt = featureImg?.alt || folder; }
    setText(section, 'feature-folder', folder);
    section.dataset.ruFallbackTitle = folder;
    section.dataset.ruFallbackArtist = 'EFMD / LOCAL ARCHIVE';
    section.dataset.ruFallbackCover = imageSrc;
    for (const [key, value] of Object.entries(facts)) {
      const el = section.querySelector(`[data-ru-stat="${key}"]`);
      const next = value || '—';
      if (el && el.textContent !== next) el.textContent = next;
    }
    setText(section, 'event', `最新归档 · ${folder}`);
    const online = navigator.onLine !== false;
    setText(section, 'weather', `本地 · ${online ? 'ONLINE' : 'OFFLINE'}`);
    setText(section, 'chip-folders', `${facts.folders || '—'} FOLDERS`);
    setText(section, 'chip-tracks', `${facts.tracks || '—'} TRACKS`);
    updateNow(section);
  }

  function readNow() {
    const player = document.getElementById('player');
    const playing = Boolean(player && !player.hidden);
    const titleEl = document.getElementById('player-title');
    const artistEl = document.getElementById('player-artist');
    const artEl = document.getElementById('player-art');
    const audio = document.getElementById('audio');
    return {
      playing,
      title: (titleEl?.textContent || '').trim(),
      artist: (artistEl?.textContent || '').trim(),
      art: artEl?.getAttribute('src') || artEl?.currentSrc || '',
      pos: audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
      len: audio && Number.isFinite(audio.duration) ? audio.duration : 0,
    };
  }

  function updateNow(scope = document) {
    const section = scope.matches?.('.ru-dash') ? scope : scope.querySelector?.('.ru-dash');
    if (!section) return;
    const now = readNow();
    const title = now.playing && now.title ? now.title : section.dataset.ruFallbackTitle || '本地媒体库';
    const artist = now.playing && now.artist ? now.artist : section.dataset.ruFallbackArtist || 'EFMD / LOCAL ARCHIVE';
    const cover = now.playing && now.art ? now.art : section.dataset.ruFallbackCover || '';
    const titleEl = section.querySelector('[data-ru-now-title]');
    setText(section, 'now-title', title);
    setText(section, 'now-artist', artist);
    setText(section, 'now-kicker', now.playing ? 'NOW PLAYING' : 'LOCAL LIBRARY');
    const coverEl = section.querySelector('[data-ru-now-cover]');
    if (coverEl && cover && coverEl.getAttribute('src') !== cover) coverEl.src = cover;
    if (coverEl) coverEl.alt = now.playing ? title : '最新归档';
    const posEl = section.querySelector('[data-ru-now-pos]');
    const lenEl = section.querySelector('[data-ru-now-len]');
    const bar = section.querySelector('[data-ru-progress]');
    if (now.playing && now.len > 0) {
      if (posEl && posEl.textContent !== fmtTime(now.pos)) posEl.textContent = fmtTime(now.pos);
      if (lenEl && lenEl.textContent !== fmtTime(now.len)) lenEl.textContent = fmtTime(now.len);
      if (bar) bar.style.width = `${Math.max(0, Math.min(100, (now.pos / now.len) * 100))}%`;
    } else if (now.playing) {
      if (posEl && posEl.textContent !== fmtTime(now.pos)) posEl.textContent = fmtTime(now.pos);
      if (lenEl && lenEl.textContent !== '00:00') lenEl.textContent = '00:00';
      if (bar) bar.style.width = '0%';
    } else {
      if (posEl && posEl.textContent !== 'LOCAL') posEl.textContent = 'LOCAL';
      if (lenEl && lenEl.textContent !== 'READY') lenEl.textContent = 'READY';
      if (bar) bar.style.width = '0%';
    }
    section.dataset.ruPlaying = now.playing ? '1' : '0';
    if (titleEl) titleEl.setAttribute('aria-label', now.playing ? '展开正在播放' : '打开搜索');
    void tintFromImage(cover);
  }

  let lastTint = '';
  function tintFromImage(src) {
    if (!src || src === lastTint) return Promise.resolve();
    lastTint = src;
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 24; canvas.height = 24;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, 24, 24);
          const data = ctx.getImageData(0, 0, 24, 24).data;
          let r = 0, g = 0, b = 0, count = 0;
          for (let i = 0; i < data.length; i += 16) {
            const rr = data[i], gg = data[i + 1], bb = data[i + 2];
            const max = Math.max(rr, gg, bb), min = Math.min(rr, gg, bb);
            if (max - min < 18) continue;
            r += rr; g += gg; b += bb; count += 1;
          }
          if (count > 0) {
            const rr = r / count, gg = g / count, bb = b / count;
            root.style.setProperty('--ru-dyn-tint', `rgb(${Math.round(rr)} ${Math.round(gg)} ${Math.round(bb)})`);
            root.style.setProperty('--ru-dyn-warm', `rgb(${Math.round(Math.min(255, rr + 50))} ${Math.round(Math.max(0, gg - 20))} ${Math.round(Math.min(255, bb + 10))})`);
          }
        } catch { /* tainted canvas or decode issue: keep the static mesh */ }
        resolve();
      };
      img.onerror = () => resolve();
      img.src = src;
    });
  }

  function wireDashboard(section) {
    if (!section || section.dataset.ruWired === '1') return;
    section.dataset.ruWired = '1';
    const card = section.querySelector('.ru-card');
    const tabs = [...section.querySelectorAll('[data-ru-tab]')];
    tabs.forEach((tab) => tab.addEventListener('click', () => {
      const mode = tab.dataset.ruTab;
      if (!card) return;
      card.dataset.ruMode = mode;
      tabs.forEach((item) => {
        const active = item === tab;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      section.querySelectorAll('[data-ru-pane]').forEach((pane) => pane.classList.toggle('is-active', pane.dataset.ruPane === mode));
    }));
    section.querySelector('[data-ru-now-open]')?.addEventListener('click', () => {
      if (readNow().playing) document.getElementById('player-title')?.click();
      else location.assign('/search');
    });
    section.querySelector('[data-ru-now-title]')?.addEventListener('click', () => {
      if (readNow().playing) document.getElementById('player-title')?.click();
      else location.assign('/search');
    });
    section.querySelector('[data-ru-now-cover]')?.addEventListener('click', () => {
      if (readNow().playing) document.getElementById('player-title')?.click();
    });
  }

  function decorate() {
    ensureAmbient();
    const hero = document.querySelector('#app .hero');
    let section = document.querySelector('#app .ru-dash');
    if (!hero) {
      root.classList.remove('ru-ready');
      ensurePageWaves();
      wireReveal();
      return;
    }
    if (!section) {
      section = document.createElement('section');
      section.className = 'ru-dash';
      section.setAttribute('aria-label', 'RATE UI 首页面板');
      section.innerHTML = dashboardHtml();
      hero.parentNode.insertBefore(section, hero);
      wireDashboard(section);
    } else if (!section.dataset.ruWired) wireDashboard(section);
    root.classList.add('ru-ready');
    syncDashboard(section, hero);
    ensurePageWaves();
    updateClock();
    updateScrollProgress();
    wireReveal();
  }

  function ensurePageWaves() {
    if (document.querySelector('#app .ru-dash')) return;
    const anchors = ['#app .collection-fields', '#app .collection-title-row', '#app .files-head', '#app .page-head', '#app .themes-hero'];
    let anchor = null;
    for (const selector of anchors) {
      anchor = document.querySelector(selector);
      if (anchor) break;
    }
    if (!anchor) return;
    if (anchor.nextElementSibling && anchor.nextElementSibling.classList.contains('ru-page-wave')) return;
    const band = document.createElement('div');
    band.className = 'ru-wave-band ru-page-wave';
    band.setAttribute('aria-hidden', 'true');
    band.innerHTML = WAVE_SVG;
    anchor.insertAdjacentElement('afterend', band);
  }

  let revealObserver = null;
  function wireReveal() {
    const candidates = document.querySelectorAll('#app .library-section .folder-row, #app .library-section .folder-card, #app .library-section .block-head, #app .collection-head, #app .photo-card, #app .track-row, #app .search-row, #app .theme-card, #app .themes-hero, #app .file-row, #app .note-card');
    if (!('IntersectionObserver' in window)) { candidates.forEach((el) => el.classList.add('ru-reveal', 'is-visible')); return; }
    if (!revealObserver) {
      revealObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        }
      }, { rootMargin: '0px 0px -6% 0px', threshold: 0.03 });
    }
    let index = 0;
    candidates.forEach((el) => {
      if (el.classList.contains('ru-reveal')) return;
      el.classList.add('ru-reveal');
      el.style.setProperty('--ru-delay', `${Math.min(index, 12) * 28}ms`);
      index += 1;
      revealObserver.observe(el);
    });
  }

  function updateClock() {
    const now = new Date();
    const clock = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const date = `${now.getFullYear()} ${MONTHS[now.getMonth()]} ${now.getDate()}`;
    document.querySelectorAll('[data-ru-clock]').forEach((el) => { if (el.textContent !== clock) el.textContent = clock; });
    document.querySelectorAll('[data-ru-date]').forEach((el) => { if (el.textContent !== date) el.textContent = date; });
  }

  function updateBattery() {
    const el = document.querySelector('[data-ru-battery]');
    if (!el) return;
    if (!state.battery) {
      const fallback = navigator.onLine === false ? 'OFFLINE' : 'LOCAL';
      if (el.textContent !== fallback) el.textContent = fallback;
      return;
    }
    const pct = Math.round((state.battery.level || 0) * 100);
    const next = `${pct}%${state.battery.charging ? ' · CHARGING' : ''}`;
    if (el.textContent !== next) el.textContent = next;
  }

  function bindBattery() {
    if (state.battery || typeof navigator.getBattery !== 'function') return;
    navigator.getBattery().then((battery) => {
      state.battery = battery;
      updateBattery();
      battery.addEventListener?.('levelchange', updateBattery);
      battery.addEventListener?.('chargingchange', updateBattery);
    }).catch(() => {});
  }

  function updateScrollProgress() {
    const el = document.querySelector('[data-ru-scroll]');
    const section = document.querySelector('.ru-dash');
    const max = Math.max(1, root.scrollHeight - window.innerHeight);
    const ratio = Math.max(0, Math.min(1, window.scrollY / max));
    if (el) el.style.width = `${Math.max(3, ratio * 100)}%`;
    if (section) section.style.setProperty('--ru-par', ratio.toFixed(3));
  }

  function applyRouteIn() {
    const app = document.getElementById('app');
    if (!app) return;
    app.classList.remove('ru-route-in');
    // Restart the route motion even when the same element is reused.
    void app.offsetWidth;
    app.classList.add('ru-route-in');
    window.clearTimeout(state.routeTimer);
    state.routeTimer = window.setTimeout(() => app.classList.remove('ru-route-in'), 820);
  }

  function scheduleDecorate() {
    window.clearTimeout(state.decorateTimer);
    state.decorateTimer = window.setTimeout(decorate, 70);
  }

  function decorateNowPlaying() {
    const dialog = document.getElementById('nowplaying');
    if (!dialog) return;
    if (!dialog.open) {
      if (dialog.hasAttribute('data-ru-np')) dialog.removeAttribute('data-ru-np');
      return;
    }
    if (dialog.getAttribute('data-ru-np') !== '1') dialog.setAttribute('data-ru-np', '1');
    const right = dialog.querySelector('.np-right');
    if (right && !right.querySelector(':scope > .ru-np-wave')) {
      const divider = document.createElement('div');
      divider.className = 'ru-np-wave';
      divider.setAttribute('aria-hidden', 'true');
      divider.innerHTML = WAVE_SVG;
      const viz = right.querySelector('.np-viz-wrap');
      right.insertBefore(divider, viz || right.firstChild);
    }
    const lyrics = dialog.querySelector('#np-lyrics');
    if (!lyrics) return;
    const active = lyrics.querySelector('.lyric-line[aria-current="true"]');
    lyrics.querySelectorAll('.ru-lyric-wave').forEach((wave) => {
      if (wave.parentElement !== active) wave.remove();
    });
    if (active && !active.querySelector(':scope > .ru-lyric-wave')) {
      const wave = document.createElement('span');
      wave.className = 'ru-lyric-wave';
      wave.setAttribute('aria-hidden', 'true');
      wave.innerHTML = WAVE_SVG;
      active.appendChild(wave);
    }
  }

  function scheduleNowPlaying() {
    window.clearTimeout(state.npTimer);
    state.npTimer = window.setTimeout(decorateNowPlaying, 30);
  }

  function boot() {
    ensureAmbient();
    decorate();
    applyRouteIn();
    updateClock();
    updateBattery();
    bindBattery();
    window.addEventListener('scroll', updateScrollProgress, { passive: true });
    window.addEventListener('resize', updateScrollProgress, { passive: true });
    window.addEventListener('online', () => scheduleDecorate());
    window.addEventListener('offline', () => scheduleDecorate());
    api.on?.('route', () => {
      window.setTimeout(() => { decorate(); applyRouteIn(); }, 30);
      window.setTimeout(decorate, 180);
    });
    const app = document.getElementById('app');
    if (app && window.MutationObserver) {
      new MutationObserver(scheduleDecorate).observe(app, { childList: true, subtree: true });
    }
    const audio = document.getElementById('audio');
    if (audio) ['play', 'pause', 'timeupdate', 'loadedmetadata', 'ended', 'durationchange'].forEach((event) => audio.addEventListener(event, () => updateNow()));
    const player = document.getElementById('player');
    if (player && window.MutationObserver) new MutationObserver(() => updateNow()).observe(player, { attributes: true, subtree: true, childList: true, characterData: true });
    decorateNowPlaying();
    const nowplaying = document.getElementById('nowplaying');
    if (nowplaying && window.MutationObserver) {
      new MutationObserver(scheduleNowPlaying).observe(nowplaying, { attributes: true, subtree: true, childList: true, characterData: true });
    }
    window.clearInterval(state.timer);
    state.timer = window.setInterval(() => { updateClock(); updateNow(); updateBattery(); }, 500);
    window.__RATE_UI_THEME__ = { id: api.id, ready: true, version: '1.0.0', refresh: scheduleDecorate, state };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
