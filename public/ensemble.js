/* EFMD 合奏 / Ensemble — wallpaper-style shared player page.
 * Web-only search (点歌) + shared queue; wallpapers and other pages follow the
 * same server-side snapshot through GET /api/ensemble + SSE events.
 */

const SVG_SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>';
const SVG_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
const SVG_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3v14H7zM14 5h3v14h-3z"/></svg>';
const SVG_NEXT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14l10-7z"/><path d="M17 5h2v14h-2z"/></svg>';
const SVG_CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.7 5.3 12 10.6l5.3-5.3 1.4 1.4L13.4 12l5.3 5.3-1.4 1.4L12 13.4l-5.3 5.3-1.4-1.4L10.6 12 5.3 6.7z"/></svg>';
const BAR_COUNT = 48;

let current = null;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
function pad2(n) {
  return String(n).padStart(2, '0');
}
function fmtDuration(sec) {
  let value = Number(sec);
  if (!isFinite(value) || value < 0) value = 0;
  value = Math.floor(value);
  const h = Math.floor(value / 3600);
  const m = Math.floor((value % 3600) / 60);
  const s = value % 60;
  return h > 0 ? h + ':' + pad2(m) + ':' + pad2(s) : m + ':' + pad2(s);
}
function parseLrc(raw) {
  const lines = [];
  let offset = 0;
  String(raw || '').split(/\r?\n/).forEach((original) => {
    const line = original.trim();
    if (!line) return;
    const meta = line.match(/^\[(ti|ar|al|by|offset):(.*?)\]$/i);
    if (meta) {
      if (meta[1].toLowerCase() === 'offset') {
        const n = Number(meta[2]);
        if (isFinite(n)) offset = n / 1000;
      }
      return;
    }
    const stamps = line.match(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g);
    if (!stamps) return;
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    if (!text) return;
    stamps.forEach((stamp) => {
      const m = stamp.match(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/);
      if (!m) return;
      const min = Number(m[1]);
      const sec = Number(m[2]);
      const frac = m[3] ? Number('0.' + m[3].padEnd(3, '0').slice(0, 3)) : 0;
      lines.push({ time: min * 60 + sec + frac + offset, text });
    });
  });
  lines.sort((a, b) => a.time - b.time);
  return lines;
}
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
function hslToRgb(h, s, l) {
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255)
  ];
}
const DEFAULT_EFMD_ACCENT_RGB = [255, 179, 31];
function readEfmdAccentRgb() {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--ef-signal').trim();
    const match = raw.match(/^#?([0-9a-f]{6})$/i);
    if (match) {
      const hex = match[1];
      return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
    }
  } catch {}
  return DEFAULT_EFMD_ACCENT_RGB.slice();
}

function template() {
  return `
  <div class="ens-bg" aria-hidden="true">
    <div class="ens-bg__art" id="ensBgA"></div>
    <div class="ens-bg__art" id="ensBgB"></div>
    <div class="ens-bg__scrim"></div>
    <div class="ens-bg__tint"></div>
    <div class="ens-bg__glow"></div>
    <div class="ens-bg__grid"></div>
    <div class="ens-bg__vignette"></div>
    <div class="ens-bg__grain"></div>
  </div>
  <canvas class="ens-dust" id="ensDust" aria-hidden="true"></canvas>

  <header class="ens-topbar">
    <div class="ens-brand">
      <img src="/assets/icon-192.png" alt="" />
      <div><strong>EFMD</strong><span>ACOUSTIC ARCHIVE / 合奏 ENSEMBLE</span></div>
    </div>
    <div class="ens-topbar__right">
      <div class="ens-signal" id="ensSignal" data-state="linking"><i></i><span id="ensSignalText">LINKING</span></div>
      <div class="ens-clock">
        <div class="ens-clock__time" id="ensClockTime">--:--</div>
        <div class="ens-clock__date" id="ensClockDate">—</div>
      </div>
      <div class="ens-actions">
        <button type="button" class="ens-btn ens-btn--accent" id="ensSearchBtn">${SVG_SEARCH}<span>点歌 / SEARCH</span></button>
        <a class="ens-btn" href="/" data-link id="ensExitBtn" title="离开合奏页面（合奏继续，可随时回来）">退出</a>
      </div>
    </div>
  </header>

  <main class="ens-stage">
    <section class="ens-cover-col">
      <div class="ens-cover-shell">
        <div class="ens-cover-glow" aria-hidden="true"></div>
        <figure class="ens-cover">
          <div class="ens-cover__fallback"><img src="/assets/icon-192.png" alt="" /><span>EFMD · 合奏</span></div>
          <img class="ens-cover__img" id="ensCoverImg" alt="" />
          <div class="ens-cover__sheen" aria-hidden="true"></div>
        </figure>
        <div class="ens-cover-badge"><i></i><span id="ensCoverBadgeLabel">合奏 · 待机</span><b id="ensCoverBadgeIndex">IDLE</b></div>
      </div>
      <dl class="ens-facts">
        <div><dt>ARTIST / 作者</dt><dd id="ensFactArtist">—</dd></div>
        <div><dt>ALBUM / 专辑</dt><dd id="ensFactAlbum">—</dd></div>
        <div><dt>FORMAT</dt><dd id="ensFactFormat">—</dd></div>
      </dl>
    </section>

    <section class="ens-content-col">
      <div class="ens-track-head">
        <p class="ens-eyebrow"><span id="ensEyebrowFolder">合奏 · ENSEMBLE</span><span class="ens-eyebrow__sep">/</span><span id="ensEyebrowIndex">STANDBY</span></p>
        <h1 class="ens-title" id="ensTitle">合奏待机</h1>
        <p class="ens-subtitle"><span id="ensArtist">搜索并点一首歌</span><span class="ens-dot"></span><span id="ensAlbum">设备与 EFMD Wallpaper 同步播放</span></p>
      </div>

      <div class="ens-standby" id="ensStandby">
        <p class="ens-eyebrow">ENSEMBLE ROOM · 合奏</p>
        <h2>合奏待机中</h2>
        <p>在网页端点歌搜索一首歌，所有打开「合奏」的设备和 EFMD Wallpaper 会同步播放同一首歌。播放、暂停、进度与点歌队列都由服务端共享状态驱动。</p>
        <button type="button" class="ens-btn ens-btn--accent" id="ensStandbySearch">${SVG_SEARCH}<span>点歌 / SEARCH</span></button>
      </div>

      <div class="ens-lyrics" id="ensLyricsBox">
        <div class="ens-lyrics__head">
          <span class="ens-eyebrow">LYRICS / 歌词</span>
          <span class="ens-lyrics__state" id="ensLyricsState">—</span>
        </div>
        <div class="ens-lyrics__viewport" id="ensLyricsViewport">
          <div class="ens-lyrics__track" id="ensLyricsTrack"></div>
          <div class="ens-lyrics__empty" id="ensLyricsEmpty">等待点歌开始</div>
        </div>
      </div>

      <div class="ens-bottom-row">
        <div class="ens-transport">
          <button type="button" class="ens-icon-btn ens-icon-btn--play" id="ensPlayBtn" aria-label="播放 / 暂停" title="播放 / 暂停" disabled><span id="ensPlayIcon" style="display:contents">${SVG_PLAY}</span></button>
          <button type="button" class="ens-icon-btn" id="ensNextBtn" aria-label="下一首" title="下一首" disabled>${SVG_NEXT}</button>
          <div class="ens-progress">
            <div class="ens-progress__times"><span id="ensTimeCur">0:00</span><span id="ensTimeDur">0:00</span></div>
            <div class="ens-progress__rail is-disabled" id="ensRail" role="slider" aria-label="合奏播放进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0">
              <div class="ens-progress__fill" id="ensFill"></div>
              <div class="ens-progress__thumb" id="ensThumb"></div>
            </div>
            <div class="ens-progress__sub"><span id="ensQueueInfo">合奏待机</span><span id="ensQualityInfo">—</span></div>
          </div>
        </div>
        <div class="ens-spectrum">
          <div class="ens-spectrum__head"><span class="ens-eyebrow">SPECTRUM / 频谱</span><span class="ens-spectrum__mode">BARS</span></div>
          <canvas class="ens-spectrum__canvas" id="ensViz"></canvas>
        </div>
      </div>
    </section>
  </main>

  <footer class="ens-footer">
    <span>EFMD · ENSEMBLE PLAYBACK</span>
    <span id="ensFooterState">连接合奏状态…</span>
  </footer>

  <div class="ens-panel" id="ensSearchPanel" hidden>
    <div class="ens-panel__backdrop" id="ensPanelBackdrop"></div>
    <aside class="ens-panel__sheet" role="dialog" aria-modal="true" aria-label="点歌搜索">
      <header class="ens-panel__head">
        <div><p class="ens-eyebrow">REQUEST / 点歌</p><h2>搜索 EFMD 音乐库</h2></div>
        <button type="button" class="ens-icon-btn" id="ensSearchClose" aria-label="关闭">${SVG_CLOSE}</button>
      </header>
      <div class="ens-searchbox">
        ${SVG_SEARCH}
        <input id="ensSearchInput" type="search" placeholder="搜索歌曲、作者、专辑…" autocomplete="off" spellcheck="false" />
        <span id="ensSearchCount"></span>
      </div>
      <div class="ens-queue" id="ensQueueBox" hidden>
        <div class="ens-queue__head"><span class="ens-eyebrow">QUEUE / 合奏队列</span><span><b id="ensQueueHeadCount">0</b> 首</span></div>
        <ol id="ensQueueList"></ol>
      </div>
      <div class="ens-results" id="ensResults">
        <p class="ens-panel__hint">输入关键词搜索音乐。点「立即播放」让所有设备一起听，点「点歌」加入合奏队列。</p>
      </div>
      <footer class="ens-panel__foot">
        <span>合奏队列：<b id="ensQueueCount">0</b> 首</span>
        <button type="button" class="ens-btn ens-btn--danger" id="ensClearBtn">结束合奏</button>
      </footer>
    </aside>
  </div>

  <div class="ens-overlay" id="ensOverlay" hidden>
    <div class="ens-overlay__card">
      <p class="ens-eyebrow" id="ensOverlayEyebrow">EFMD LINK</p>
      <h2 id="ensOverlayTitle">等待 EFMD 服务</h2>
      <p id="ensOverlayText">正在连接合奏状态…</p>
      <button type="button" class="ens-btn ens-btn--accent" id="ensOverlayBtn" hidden>重试</button>
    </div>
  </div>
  <div class="ens-toast" id="ensToast" hidden></div>`;
}

function q(root, id) {
  return root.querySelector('#' + id);
}

export function isEnsembleMounted() {
  return Boolean(current && current.rootEl && current.rootEl.isConnected);
}

export function unmountEnsemble() {
  if (!current) return;
  const ctx = current;
  current = null;
  ctx.alive = false;
  try { ctx.cleanup(); } catch (err) { console.warn('[ensemble] cleanup', err); }
  if (ctx.rootEl && ctx.rootEl.parentNode) ctx.rootEl.parentNode.removeChild(ctx.rootEl);
  document.body.classList.remove('ensemble-mode');
}

export async function mountEnsemble(container) {
  unmountEnsemble();

  const rootEl = document.createElement('div');
  rootEl.className = 'ensemble-root is-standby';
  rootEl.id = 'ensemble-root';
  rootEl.innerHTML = template();
  document.body.appendChild(rootEl);
  document.body.classList.add('ensemble-mode');

  const ctx = {
    alive: true,
    rootEl,
    audio: new Audio(),
    actx: null,
    analyser: null,
    freqData: null,
    timeFloat: null,
    snapshot: null,
    lastRevision: -1,
    receivedAtPerf: 0,
    activeTrackId: '',
    trackToken: 0,
    trackReady: false,
    lyrics: [],
    lyricIndex: -1,
    endedPending: false,
    needsGesture: false,
    connection: 'linking',
    accentRgb: readEfmdAccentRgb(),
    bgActive: 'A',
    bgUrl: '',
    eventSource: null,
    pollTimer: null,
    fallbackTimer: null,
    resyncTimer: null,
    clockTimer: null,
    toastTimer: null,
    endedTimer: null,
    retryTimer: null,
    searchTimer: null,
    searchToken: 0,
    searchResults: [],
    panelOpen: false,
    dragging: false,
    dragFraction: 0,
    lastDriftCheck: 0,
    lastFrame: performance.now(),
    liteMotion: typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 900px), (pointer: coarse)').matches
      : false,
    lastVizPaint: 0,
    vizValues: new Float32Array(BAR_COUNT),
    vizTarget: new Float32Array(BAR_COUNT),
    vizPeaks: new Float32Array(BAR_COUNT),
    dustParticles: [],
    dustLast: 0,
    dustCtx: null,
    vizCtx: null,
    vizW: 0,
    vizH: 0,
    lastTimeText: '',
    lastDurText: '',
    overlayKind: null,
    overlayHideTimer: null
  };
  current = ctx;

  const audio = ctx.audio;
  audio.preload = 'auto';
  audio.crossOrigin = 'anonymous';
  audio.volume = 0.85;

  // --------------------------------------------------------------- element refs
  const el = {};
  [
    'ensBgA', 'ensBgB', 'ensDust', 'ensSignal', 'ensSignalText', 'ensClockTime', 'ensClockDate',
    'ensSearchBtn', 'ensExitBtn', 'ensCoverImg', 'ensCoverBadgeLabel', 'ensCoverBadgeIndex',
    'ensFactArtist', 'ensFactAlbum', 'ensFactFormat', 'ensEyebrowFolder', 'ensEyebrowIndex',
    'ensTitle', 'ensArtist', 'ensAlbum', 'ensLyricsState', 'ensLyricsViewport', 'ensLyricsTrack',
    'ensLyricsEmpty', 'ensPlayBtn', 'ensPlayIcon', 'ensNextBtn', 'ensTimeCur', 'ensTimeDur',
    'ensRail', 'ensFill', 'ensThumb', 'ensQueueInfo', 'ensQualityInfo', 'ensViz',
    'ensFooterState', 'ensSearchPanel', 'ensPanelBackdrop', 'ensSearchClose', 'ensSearchInput',
    'ensSearchCount', 'ensQueueBox', 'ensQueueHeadCount', 'ensQueueList', 'ensQueueCount',
    'ensClearBtn', 'ensResults', 'ensOverlay', 'ensOverlayEyebrow', 'ensOverlayTitle',
    'ensOverlayText', 'ensOverlayBtn', 'ensToast', 'ensStandbySearch'
  ].forEach((id) => { el[id] = q(rootEl, id); });
  ctx.el = el;

  // -------------------------------------------------------------------- helpers
  const fmt = fmtDuration;

  function effectiveDurationMs() {
    const snap = ctx.snapshot;
    if (!snap || !snap.active) return 0;
    let d = Number(snap.durationMs) || 0;
    if (!d && snap.track) d = (Number(snap.track.duration) || 0) * 1000;
    if (!d && isFinite(audio.duration) && audio.duration > 0) d = audio.duration * 1000;
    return Math.max(0, d);
  }

  function effectiveTargetMs(nowPerf) {
    const snap = ctx.snapshot;
    if (!snap || !snap.active) return 0;
    const now = nowPerf === undefined ? performance.now() : nowPerf;
    let pos = Math.max(0, Number(snap.positionMs) || 0);
    if (snap.playing) pos += Math.max(0, now - ctx.receivedAtPerf);
    const dur = effectiveDurationMs();
    if (dur > 0) pos = Math.min(pos, dur);
    return Math.max(0, Math.round(pos));
  }

  function setConnection(kind) {
    ctx.connection = kind;
    const snap = ctx.snapshot;
    let signalState = 'linking';
    let signalText = 'LINKING';
    if (kind === 'offline') {
      signalState = 'offline';
      signalText = 'OFFLINE';
    } else if (kind === 'online') {
      signalState = snap && snap.active ? 'live' : 'standby';
      signalText = snap && snap.active ? 'LIVE' : 'STANDBY';
    }
    el.ensSignal.dataset.state = signalState;
    el.ensSignalText.textContent = signalText;
  }

  function setAccent(rgb) {
    ctx.accentRgb = rgb;
    rootEl.style.setProperty('--accent-rgb', rgb.join(', '));
  }
  function syncEfmdAccent() {
    setAccent(readEfmdAccentRgb());
  }

  function showToast(message) {
    el.ensToast.textContent = message;
    el.ensToast.hidden = false;
    clearTimeout(ctx.toastTimer);
    ctx.toastTimer = setTimeout(() => { el.ensToast.hidden = true; }, 2800);
  }

  function showOverlay(kind, eyebrow, title, text, buttonLabel) {
    ctx.overlayKind = kind;
    el.ensOverlayEyebrow.textContent = eyebrow;
    el.ensOverlayTitle.textContent = title;
    el.ensOverlayText.textContent = text;
    el.ensOverlayBtn.hidden = !buttonLabel;
    if (buttonLabel) el.ensOverlayBtn.textContent = buttonLabel;
    el.ensOverlay.hidden = false;
  }

  function hideOverlay(kind) {
    if (kind && ctx.overlayKind && ctx.overlayKind !== kind) return;
    el.ensOverlay.hidden = true;
    ctx.overlayKind = null;
  }

  // ------------------------------------------------------------------- clock
  function updateClock() {
    const now = new Date();
    let h = now.getHours();
    const m = now.getMinutes();
    const s = now.getSeconds();
    const suffix = h >= 12 ? ' PM' : ' AM';
    if (!ctx.clock24) {
      h = h % 12;
      if (h === 0) h = 12;
    }
    el.ensClockTime.textContent = pad2(h) + ':' + pad2(m) + (ctx.showSeconds ? ':' + pad2(s) : '') + (ctx.clock24 ? '' : suffix);
    const week = new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(now);
    el.ensClockDate.textContent = now.getFullYear() + '.' + pad2(now.getMonth() + 1) + '.' + pad2(now.getDate()) + ' · ' + week;
  }
  ctx.clock24 = true;
  ctx.showSeconds = false;
  updateClock();
  ctx.clockTimer = setInterval(() => {
    if (ctx.alive) updateClock();
  }, 500);

  // --------------------------------------------------------------- audio graph
  function ensureAudioGraph() {
    if (ctx.actx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx.actx = new AC();
      const source = ctx.actx.createMediaElementSource(audio);
      const analyser = ctx.actx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.8;
      analyser.minDecibels = -90;
      analyser.maxDecibels = -16;
      ctx.analyser = analyser;
      ctx.freqData = new Uint8Array(analyser.frequencyBinCount);
      ctx.timeFloat = new Float32Array(analyser.fftSize);
      source.connect(analyser);
      analyser.connect(ctx.actx.destination);
    } catch (err) {
      console.warn('[ensemble] Web Audio unavailable', err);
      ctx.actx = null;
      ctx.analyser = null;
    }
  }

  function playAudio() {
    if (!ctx.actx) ensureAudioGraph();
    if (ctx.actx && ctx.actx.state === 'suspended') ctx.actx.resume().catch(() => {});
    let p;
    try { p = audio.play(); } catch (err) { return; }
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        if (!ctx.alive) return;
        if (err && err.name === 'NotAllowedError') {
          ctx.needsGesture = true;
          showOverlay('gesture', 'AUDIO PLAYBACK', '点击开始播放', '浏览器阻止了自动播放，点击任意位置即可加入合奏音频。', '开始播放');
        } else if (err && err.name !== 'AbortError') {
          console.warn('[ensemble] play failed', err);
        }
      });
    }
  }

  function resumeFromGesture() {
    ctx.needsGesture = false;
    hideOverlay('gesture');
    if (ctx.actx && ctx.actx.state === 'suspended') ctx.actx.resume().catch(() => {});
    const snap = ctx.snapshot;
    if (snap && snap.active && snap.playing) {
      syncAudioToState(true);
      if (audio.paused) playAudio();
    }
  }

  function safeSeek(seconds) {
    const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    let target = Math.max(0, Number(seconds) || 0);
    if (dur > 0) target = Math.min(target, Math.max(0, dur - 0.08));
    try { audio.currentTime = target; } catch (err) {}
  }

  function syncAudioToState(force) {
    const snap = ctx.snapshot;
    if (!snap || !snap.active || !ctx.trackReady) return;
    const targetSec = effectiveTargetMs() / 1000;
    const durSec = effectiveDurationMs() / 1000;
    if (snap.playing) {
      if (force || audio.paused) {
        if (durSec > 0 && Math.abs(audio.currentTime - targetSec) > 0.3) safeSeek(targetSec);
        if (audio.paused) playAudio();
      } else if (!ctx.dragging && Math.abs(audio.currentTime - targetSec) > 1.25) {
        safeSeek(targetSec);
      }
    } else {
      if (!audio.paused) audio.pause();
      if (force && Math.abs(audio.currentTime - targetSec) > 0.3) safeSeek(targetSec);
    }
  }

  // ----------------------------------------------------------------- lyrics
  function setLyricsEmpty(message) {
    ctx.lyrics = [];
    ctx.lyricIndex = -1;
    el.ensLyricsTrack.innerHTML = '';
    el.ensLyricsTrack.style.transform = 'translate3d(0,0,0)';
    el.ensLyricsEmpty.hidden = false;
    el.ensLyricsEmpty.textContent = message || '纯音乐 · 暂无歌词';
  }

  function syncLyricsAt(seconds, force) {
    if (!ctx.lyrics.length) return;
    let idx = -1;
    for (let i = 0; i < ctx.lyrics.length; i++) {
      if (ctx.lyrics[i].time <= seconds + 0.12) idx = i;
      else break;
    }
    if (idx === ctx.lyricIndex && !force) return;
    ctx.lyricIndex = idx;
    const nodes = el.ensLyricsTrack.children;
    for (let j = 0; j < nodes.length; j++) {
      nodes[j].classList.toggle('is-active', j === idx);
      nodes[j].classList.toggle('is-past', j < idx);
    }
    centerLyrics(idx);
  }

  function centerLyrics(idx) {
    const nodes = el.ensLyricsTrack.children;
    if (!nodes.length || idx < 0 || !nodes[idx]) {
      el.ensLyricsTrack.style.transform = 'translate3d(0,0,0)';
      return;
    }
    const viewportH = el.ensLyricsViewport.clientHeight || 180;
    const target = nodes[idx].offsetTop + nodes[idx].offsetHeight / 2 - viewportH / 2;
    el.ensLyricsTrack.style.transform = 'translate3d(0,' + (-Math.max(0, target)).toFixed(1) + 'px,0)';
  }

  function centerLyricsInstant() {
    if (!ctx.lyrics.length) return;
    const saved = el.ensLyricsTrack.style.transition;
    el.ensLyricsTrack.style.transition = 'none';
    centerLyrics(ctx.lyricIndex);
    void el.ensLyricsTrack.offsetHeight;
    el.ensLyricsTrack.style.transition = saved || '';
  }

  function renderLyrics() {
    el.ensLyricsEmpty.hidden = true;
    el.ensLyricsTrack.innerHTML = '';
    ctx.lyrics.forEach((line) => {
      const p = document.createElement('p');
      p.className = 'ens-lyric-line';
      p.textContent = line.text;
      el.ensLyricsTrack.appendChild(p);
    });
    ctx.lyricIndex = -1;
    syncLyricsAt(effectiveTargetMs() / 1000, true);
    requestAnimationFrame(centerLyricsInstant);
  }

  function loadLyrics(track, token) {
    ctx.lyrics = [];
    ctx.lyricIndex = -1;
    setLyricsEmpty('读取歌词…');
    el.ensLyricsState.textContent = 'READING';
    fetch('/api/lyrics/' + encodeURIComponent(track.id), { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then((data) => {
        if (!ctx.alive || token !== ctx.trackToken) return;
        if (!data || !data.found || !String(data.raw || '').trim()) {
          setLyricsEmpty('纯音乐 · 暂无歌词');
          el.ensLyricsState.textContent = '—';
          return;
        }
        const lines = parseLrc(data.raw);
        if (!lines.length) {
          setLyricsEmpty('纯音乐 · 暂无歌词');
          el.ensLyricsState.textContent = '—';
          return;
        }
        ctx.lyrics = lines;
        el.ensLyricsState.textContent = lines.length + ' LINES · SYNC';
        renderLyrics();
      })
      .catch(() => {
        if (!ctx.alive || token !== ctx.trackToken) return;
        setLyricsEmpty('无法读取歌词');
        el.ensLyricsState.textContent = '—';
      });
  }

  // ----------------------------------------------------------- cover / accent
  function setBackdropArt(url) {
    const a = el.ensBgA, b = el.ensBgB;
    const active = ctx.bgActive === 'A' ? a : b;
    const other = ctx.bgActive === 'A' ? b : a;
    if (!url) {
      ctx.bgUrl = '';
      a.classList.remove('is-active');
      b.classList.remove('is-active');
      return;
    }
    const abs = new URL(url, location.origin).href;
    if (ctx.bgUrl === abs) {
      if (!active.classList.contains('is-active') && !other.classList.contains('is-active')) {
        active.style.backgroundImage = 'url("' + abs.replace(/"/g, '%22') + '")';
        active.classList.add('is-active');
      }
      return;
    }
    ctx.bgUrl = abs;
    other.style.backgroundImage = 'url("' + abs.replace(/"/g, '%22') + '")';
    other.classList.add('is-active');
    active.classList.remove('is-active');
    ctx.bgActive = ctx.bgActive === 'A' ? 'B' : 'A';
  }

  /* Render a small pre-blurred backdrop once per track.  The browser only has
     to upscale a tiny JPEG afterwards, so mobile WebViews never animate a
     full-screen CSS filter (which caused periodic blank frames on Android). */
  function makeBlurredBackdrop(img) {
    try {
      const sw = img.naturalWidth || img.width || 1;
      const sh = img.naturalHeight || img.height || 1;
      const w = 160;
      const h = Math.max(1, Math.round(w * sh / sw));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d');
      if (!g) return '';
      g.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
      // Overscan slightly so a canvas blur never exposes transparent edges.
      g.drawImage(img, -w * 0.07, -h * 0.07, w * 1.14, h * 1.14);
      if ('filter' in g) {
        try {
          g.filter = 'blur(4px)';
          g.drawImage(img, -w * 0.07, -h * 0.07, w * 1.14, h * 1.14);
          g.filter = 'none';
        } catch {}
      }
      return canvas.toDataURL('image/jpeg', 0.8);
    } catch {
      return '';
    }
  }

  function loadArt(track, token) {
    const art = track.art || (track.hasArt ? '/api/art/' + encodeURIComponent(track.id) + '?w=720' : '');
    if (!art) {
      el.ensCoverImg.classList.remove('is-ready');
      el.ensCoverImg.removeAttribute('src');
      setBackdropArt('');
      syncEfmdAccent();
      return;
    }
    const abs = new URL(art, location.origin).href;
    const pre = new Image();
    pre.crossOrigin = 'anonymous';
    pre.onload = () => {
      if (!ctx.alive || token !== ctx.trackToken) return;
      el.ensCoverImg.classList.remove('is-ready');
      el.ensCoverImg.src = abs;
      const show = () => {
        if (ctx.alive && token === ctx.trackToken) el.ensCoverImg.classList.add('is-ready');
      };
      if (typeof el.ensCoverImg.decode === 'function') el.ensCoverImg.decode().then(show).catch(show);
      else requestAnimationFrame(show);
      setBackdropArt(makeBlurredBackdrop(pre) || abs);
      syncEfmdAccent();
    };
    pre.onerror = () => {
      if (!ctx.alive || token !== ctx.trackToken) return;
      el.ensCoverImg.classList.remove('is-ready');
      el.ensCoverImg.removeAttribute('src');
      setBackdropArt('');
      syncEfmdAccent();
    };
    pre.src = abs;
  }

  // ----------------------------------------------------------- visuals: dust
  function setupDust() {
    const canvas = el.ensDust;
    ctx.dustCtx = canvas.getContext('2d');
    resizeDust();
  }
  function resizeDust() {
    if (!ctx.dustCtx) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    el.ensDust.width = Math.max(1, Math.round(w * dpr));
    el.ensDust.height = Math.max(1, Math.round(h * dpr));
    ctx.dustCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.dustW = w;
    ctx.dustH = h;
    const count = clamp(Math.round((w * h) / 46000), 18, 64);
    if (ctx.dustParticles.length !== count) {
      ctx.dustParticles = [];
      for (let i = 0; i < count; i++) {
        ctx.dustParticles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 0.55 + Math.random() * 1.7,
          vy: -(2.5 + Math.random() * 9),
          drift: 4 + Math.random() * 14,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.08 + Math.random() * 0.26,
          accent: Math.random() < 0.32
        });
      }
    }
  }
  function drawDust(now, dt) {
    if (!ctx.dustCtx) return;
    if (now - ctx.dustLast < 32) return;
    ctx.dustLast = now;
    const c = ctx.dustCtx;
    c.clearRect(0, 0, ctx.dustW, ctx.dustH);
    const rgb = ctx.accentRgb;
    const base = 'rgba(243,239,228,';
    const accent = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',';
    for (const p of ctx.dustParticles) {
      p.y += p.vy * dt;
      p.x += Math.sin(now * 0.00035 + p.phase) * p.drift * dt;
      if (p.y < -8) { p.y = ctx.dustH + 8; p.x = Math.random() * ctx.dustW; }
      if (p.x < -8) p.x = ctx.dustW + 8;
      else if (p.x > ctx.dustW + 8) p.x = -8;
      c.beginPath();
      c.fillStyle = (p.accent ? accent : base) + p.alpha.toFixed(3) + ')';
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
    }
  }

  // --------------------------------------------------------- visuals: spectrum
  function setupViz() {
    ctx.vizCtx = el.ensViz.getContext('2d');
    resizeViz();
  }
  function resizeViz() {
    if (!ctx.vizCtx) return;
    const rect = el.ensViz.getBoundingClientRect();
    ctx.vizW = Math.max(1, rect.width);
    ctx.vizH = Math.max(1, rect.height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.ensViz.width = Math.max(1, Math.round(ctx.vizW * dpr));
    el.ensViz.height = Math.max(1, Math.round(ctx.vizH * dpr));
    ctx.vizCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function computeSpectrum(now) {
    let used = false;
    const target = ctx.vizTarget;
    if (ctx.analyser && ctx.freqData && ctx.actx && ctx.actx.state === 'running' && !audio.paused) {
      ctx.analyser.getByteFrequencyData(ctx.freqData);
      let energy = 0;
      for (let e = 0; e < ctx.freqData.length; e++) energy += ctx.freqData[e];
      if (energy > 0) {
        const maxBin = Math.floor(ctx.freqData.length * 0.72);
        for (let i = 0; i < BAR_COUNT; i++) {
          const t0 = i / BAR_COUNT, t1 = (i + 1) / BAR_COUNT;
          const lo = Math.floor(Math.pow(t0, 1.62) * maxBin);
          const hi = Math.max(lo + 1, Math.floor(Math.pow(t1, 1.62) * maxBin));
          let sum = 0, n = 0;
          for (let b = lo; b < hi && b < ctx.freqData.length; b++) { sum += ctx.freqData[b]; n++; }
          const norm = (sum / Math.max(1, n)) / 255;
          target[i] = clamp(Math.pow(norm, 0.82) * 1.1, 0, 1);
        }
        used = true;
      }
    }
    if (!used) {
      for (let m = 0; m < BAR_COUNT; m++) {
        target[m] = 0.032 + 0.03 * (0.5 + 0.5 * Math.sin(now * 0.0013 + m * 0.42)) + 0.012 * Math.sin(now * 0.0007 + m * 0.19);
      }
    }
  }
  function drawRoundedBar(c, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    if (radius <= 0.4) { c.fillRect(x, y, w, h); return; }
    c.beginPath();
    c.moveTo(x + radius, y);
    c.lineTo(x + w - radius, y);
    c.quadraticCurveTo(x + w, y, x + w, y + radius);
    c.lineTo(x + w, y + h);
    c.lineTo(x, y + h);
    c.lineTo(x, y + radius);
    c.quadraticCurveTo(x, y, x + radius, y);
    c.closePath();
    c.fill();
  }
  function drawViz(now, dt) {
    if (!ctx.vizCtx) return;
    const c = ctx.vizCtx;
    const w = ctx.vizW, h = ctx.vizH;
    c.clearRect(0, 0, w, h);
    if (el.ensSearchPanel && !el.ensSearchPanel.hidden) return;
    computeSpectrum(now);
    const smoothIn = 1 - Math.pow(0.0008, dt);
    const smoothOut = 1 - Math.pow(0.05, dt);
    for (let i = 0; i < BAR_COUNT; i++) {
      const t = ctx.vizTarget[i];
      let v = ctx.vizValues[i];
      v += (t - v) * (t > v ? Math.min(1, smoothIn * 2.2) : Math.min(1, smoothOut * 1.6));
      ctx.vizValues[i] = v;
      if (v > ctx.vizPeaks[i]) ctx.vizPeaks[i] = v;
      else ctx.vizPeaks[i] = Math.max(0, ctx.vizPeaks[i] - dt * 0.22);
    }
    const rgb = ctx.accentRgb;
    const accent = rgb[0] + ',' + rgb[1] + ',' + rgb[2];
    const gap = Math.max(2, w * 0.0055);
    const barW = Math.max(2, (w - gap * (BAR_COUNT - 1)) / BAR_COUNT);
    const grad = c.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, 'rgba(' + accent + ',0.32)');
    grad.addColorStop(0.55, 'rgba(' + accent + ',0.95)');
    grad.addColorStop(1, 'rgba(255,255,255,0.92)');
    c.fillStyle = grad;
    const baseline = h - 1;
    for (let b = 0; b < BAR_COUNT; b++) {
      const barH = Math.max(2, ctx.vizValues[b] * (h - 5));
      drawRoundedBar(c, b * (barW + gap), baseline - barH, barW, barH, Math.min(barW * 0.5, 3));
    }
    c.fillStyle = 'rgba(' + accent + ',0.9)';
    for (let p = 0; p < BAR_COUNT; p++) {
      const peakH = Math.max(2, ctx.vizPeaks[p] * (h - 5));
      c.fillRect(p * (barW + gap), baseline - peakH - 4, barW, 1.5);
    }
    c.fillStyle = 'rgba(243,239,228,0.12)';
    c.fillRect(0, h - 1, w, 1);
    let bass = 0;
    for (let k = 0; k < 6; k++) bass += ctx.vizValues[k];
    bass = clamp((bass / 6) * 1.35, 0, 1);
    if (!ctx.liteMotion) rootEl.style.setProperty('--bass', bass.toFixed(3));
  }

  // ----------------------------------------------------------------- progress
  function setProgressVisual(fraction, curMs, durMs) {
    const f = clamp(fraction, 0, 1);
    el.ensFill.style.transform = 'translateY(-50%) scaleX(' + f.toFixed(4) + ')';
    el.ensThumb.style.left = (f * 100).toFixed(2) + '%';
    const curText = fmt((curMs || 0) / 1000);
    if (curText !== ctx.lastTimeText) {
      ctx.lastTimeText = curText;
      el.ensTimeCur.textContent = curText;
    }
    const durText = fmt((durMs || 0) / 1000);
    if (durText !== ctx.lastDurText) {
      ctx.lastDurText = durText;
      el.ensTimeDur.textContent = durText;
    }
    el.ensRail.setAttribute('aria-valuenow', String(Math.round(f * 100)));
  }

  function updateProgressDom() {
    const snap = ctx.snapshot;
    const dur = effectiveDurationMs();
    if (!snap || !snap.active) {
      setProgressVisual(0, 0, 0);
      return;
    }
    let ms;
    if (ctx.dragging) {
      ms = ctx.dragFraction * dur;
    } else {
      ms = effectiveTargetMs();
    }
    const frac = dur > 0 ? clamp(ms / dur, 0, 1) : 0;
    setProgressVisual(frac, ms, dur);
    if (!ctx.dragging) syncLyricsAt(ms / 1000, false);
  }

  function updateControls() {
    const snap = ctx.snapshot;
    const active = Boolean(snap && snap.active);
    el.ensPlayBtn.disabled = !active;
    el.ensNextBtn.disabled = !active;
    el.ensRail.classList.toggle('is-disabled', !active);
    el.ensRail.tabIndex = active ? 0 : -1;
    const playing = Boolean(snap && snap.playing);
    const wantIcon = playing ? 'pause' : 'play';
    if (ctx.playIconKind !== wantIcon) {
      ctx.playIconKind = wantIcon;
      el.ensPlayIcon.innerHTML = playing ? SVG_PAUSE : SVG_PLAY;
    }
    el.ensPlayBtn.setAttribute('aria-label', playing ? '暂停合奏' : '播放合奏');
    el.ensPlayBtn.title = playing ? '暂停合奏' : '播放合奏';
  }

  function updateSignalAndFooter() {
    const snap = ctx.snapshot;
    const active = Boolean(snap && snap.active);
    const qlen = snap && Array.isArray(snap.queue) ? snap.queue.length : 0;
    if (ctx.connection === 'online') {
      el.ensSignal.dataset.state = active ? 'live' : 'standby';
      el.ensSignalText.textContent = active ? 'LIVE' : 'STANDBY';
    }
    if (ctx.connection === 'offline') {
      el.ensFooterState.textContent = 'OFFLINE · 正在重连';
    } else if (active) {
      el.ensFooterState.textContent = '合奏房间 · ' + qlen + ' 首排队 · REV ' + snap.revision;
    } else {
      el.ensFooterState.textContent = '合奏待机 · 在网页端点歌开始';
    }
    el.ensQueueInfo.textContent = active
      ? ((snap.track.collectionName || 'EFMD') + ' · 队列 ' + qlen + ' 首')
      : '合奏待机';
  }

  // ------------------------------------------------------------------ standby
  function resetVisualsForStandby() {
    rootEl.classList.add('is-standby');
    el.ensTitle.textContent = '合奏待机';
    el.ensArtist.textContent = '搜索并点一首歌';
    el.ensAlbum.textContent = '设备与 EFMD Wallpaper 同步播放';
    el.ensFactArtist.textContent = '—';
    el.ensFactAlbum.textContent = '—';
    el.ensFactFormat.textContent = '—';
    el.ensEyebrowFolder.textContent = '合奏 · ENSEMBLE';
    el.ensEyebrowIndex.textContent = 'STANDBY';
    el.ensCoverBadgeLabel.textContent = '合奏 · 待机';
    el.ensCoverBadgeIndex.textContent = 'IDLE';
    el.ensCoverImg.classList.remove('is-ready');
    el.ensCoverImg.removeAttribute('src');
    setBackdropArt('');
    syncEfmdAccent();
    el.ensQualityInfo.textContent = '—';
    el.ensLyricsState.textContent = '—';
    setLyricsEmpty('等待点歌开始');
    ctx.lastTimeText = '';
    ctx.lastDurText = '';
  }

  function enterStandby() {
    ctx.activeTrackId = '';
    ctx.trackReady = false;
    ctx.endedPending = false;
    clearTimeout(ctx.endedTimer);
    ctx.trackToken++;
    ctx.lyrics = [];
    ctx.lyricIndex = -1;
    try { audio.pause(); } catch (err) {}
    audio.removeAttribute('src');
    try { audio.load(); } catch (err) {}
    resetVisualsForStandby();
    updateProgressDom();
    updateControls();
    updateQueueUI();
    updateSignalAndFooter();
    updateSearchCurrentHighlight();
  }

  // -------------------------------------------------------------- track loading
  function loadSharedTrack(track, snap) {
    ctx.activeTrackId = track.id;
    ctx.trackReady = false;
    ctx.endedPending = false;
    ctx.needsGesture = false;
    clearTimeout(ctx.endedTimer);
    ctx.trackToken++;
    const token = ctx.trackToken;
    rootEl.classList.remove('is-standby');
    hideOverlay('gesture');

    const artist = track.artist || '未标注作者';
    const album = track.album || '未标注专辑';
    const ext = String(track.ext || '').replace('.', '').toUpperCase() || 'AUDIO';
    el.ensTitle.textContent = track.name || '未知曲目';
    el.ensArtist.textContent = artist;
    el.ensAlbum.textContent = album;
    el.ensFactArtist.textContent = artist;
    el.ensFactAlbum.textContent = album;
    el.ensFactFormat.textContent = ext + (track.year ? ' · ' + track.year : '');
    el.ensEyebrowFolder.textContent = '合奏 · ' + (track.collectionName || 'EFMD');
    el.ensEyebrowIndex.textContent = 'SHARED · LIVE';
    el.ensCoverBadgeLabel.textContent = '合奏 · LIVE';
    el.ensCoverBadgeIndex.textContent = 'SYNC';
    el.ensQualityInfo.textContent = ext + (track.year ? ' · ' + track.year : '') + (track.collectionName ? ' · ' + track.collectionName : '');
    el.ensTimeDur.textContent = fmt((Number(track.duration) || 0));
    ctx.lastTimeText = '';
    ctx.lastDurText = fmt((Number(track.duration) || 0));
    el.ensLyricsState.textContent = '—';
    ctx.lyrics = [];
    ctx.lyricIndex = -1;
    setLyricsEmpty('读取歌词…');

    loadArt(track, token);
    loadLyrics(track, token);
    requestAnimationFrame(() => {
      if (!ctx.alive || token !== ctx.trackToken) return;
      resizeViz();
      updateProgressDom();
      if (ctx.lyrics.length) centerLyricsInstant();
    });

    ensureAudioGraph();
    audio.pause();
    audio.src = '/media/' + encodeURIComponent(track.id);
    audio.load();
    updateQueueInfoForTrack(track);
    updateControls();
    updateSearchCurrentHighlight();
    updateSignalAndFooter();
  }

  function updateQueueInfoForTrack() {
    const snap = ctx.snapshot;
    if (!snap || !snap.active) return;
    const qlen = Array.isArray(snap.queue) ? snap.queue.length : 0;
    el.ensQueueInfo.textContent = (snap.track.collectionName || 'EFMD') + ' · 队列 ' + qlen + ' 首';
  }

  // ------------------------------------------------------------------ snapshot
  function applySnapshot(next) {
    if (!ctx.alive || !next || typeof next !== 'object' || !next.ok) return;
    if (typeof next.revision === 'number' && next.revision < ctx.lastRevision) return;
    const wasActive = Boolean(ctx.snapshot && ctx.snapshot.active);
    const prevTrackId = ctx.snapshot && ctx.snapshot.track ? ctx.snapshot.track.id : '';
    const prevRevision = ctx.lastRevision;
    ctx.snapshot = next;
    ctx.lastRevision = next.revision;
    ctx.receivedAtPerf = performance.now();
    if (ctx.connection === 'offline') {
      ctx.connection = 'online';
      hideOverlay('connection');
    }
    setConnection('online');
    updateSignalAndFooter();
    updateQueueUI();

    if (!next.active || !next.track) {
      if (wasActive || !rootEl.classList.contains('is-standby')) enterStandby();
      else { updateSignalAndFooter(); updateQueueUI(); }
      return;
    }

    if (!wasActive || prevTrackId !== next.track.id) {
      loadSharedTrack(next.track, next);
      updateProgressDom();
      return;
    }

    if (next.revision !== prevRevision) {
      ctx.endedPending = false;
      clearTimeout(ctx.endedTimer);
    }
    updateControls();
    updateSignalAndFooter();
    updateQueueInfoForTrack();
    syncAudioToState(next.revision !== prevRevision);
    updateProgressDom();
  }

  // ---------------------------------------------------------------- queue UI
  function updateQueueUI() {
    const snap = ctx.snapshot;
    const queue = snap && Array.isArray(snap.queue) ? snap.queue : [];
    const count = queue.length;
    el.ensQueueCount.textContent = String(count);
    el.ensQueueHeadCount.textContent = String(count);
    el.ensQueueBox.hidden = count === 0;
    el.ensQueueList.innerHTML = '';
    queue.forEach((item, index) => {
      const li = document.createElement('li');
      const no = document.createElement('span');
      no.className = 'ens-queue__no';
      no.textContent = pad2(index + 1);
      const meta = document.createElement('span');
      meta.className = 'ens-queue__meta';
      meta.textContent = item.name || '未知曲目';
      const small = document.createElement('small');
      small.textContent = (item.artist || '未标注作者') + ' · ' + fmt(item.duration);
      meta.appendChild(small);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ens-queue__remove';
      remove.setAttribute('aria-label', '从队列移除 ' + (item.name || ''));
      remove.innerHTML = SVG_CLOSE;
      remove.addEventListener('click', () => {
        sendCommand({ action: 'remove', index }, { silent: false }).catch(() => {});
      });
      li.append(no, meta, remove);
      el.ensQueueList.appendChild(li);
    });
    updateProgressMeta();
  }

  function updateProgressMeta() {
    const snap = ctx.snapshot;
    const active = Boolean(snap && snap.active);
    const qlen = snap && Array.isArray(snap.queue) ? snap.queue.length : 0;
    if (!active) {
      el.ensQueueInfo.textContent = '合奏待机';
      return;
    }
    el.ensQueueInfo.textContent = (snap.track.collectionName || 'EFMD') + ' · 队列 ' + qlen + ' 首';
  }

  // ----------------------------------------------------------------- commands
  function sendCommand(payload, opts) {
    const silent = Boolean(opts && opts.silent);
    return fetch('/api/ensemble/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    })
      .then((res) => res.json().catch(() => ({})).then((data) => {
        if (!res.ok) throw new Error((data && data.message) || ('合奏服务返回 ' + res.status));
        return data;
      }))
      .then((data) => {
        if (data && data.ok) applySnapshot(data);
        return data;
      })
      .catch((err) => {
        if (!silent) showToast(err.message || '合奏操作失败');
        throw err;
      });
  }

  function togglePlayPause() {
    const snap = ctx.snapshot;
    if (!snap || !snap.active) return;
    sendCommand({ action: snap.playing ? 'pause' : 'play' }).catch(() => {});
  }

  function nextShared() {
    const snap = ctx.snapshot;
    if (!snap || !snap.active) return;
    sendCommand({ action: 'next' }).catch(() => {});
  }

  // --------------------------------------------------------------------- SSE
  function fetchState() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    return fetch('/api/ensemble', { cache: 'no-store', signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then((data) => {
        clearTimeout(timer);
        if (!ctx.alive) return;
        if (ctx.connection !== 'online') {
          ctx.connection = 'online';
          if (ctx.overlayKind === 'connection') hideOverlay('connection');
        }
        applySnapshot(data);
      })
      .catch((err) => {
        clearTimeout(timer);
        if (!ctx.alive) return;
        if (err && err.name === 'AbortError') return;
        ctx.connection = 'offline';
        setConnection('offline');
        el.ensFooterState.textContent = 'OFFLINE · 正在重连';
        if (!ctx.snapshot) {
          showOverlay('connection', 'EFMD LINK', '等待合奏状态', '无法连接 EFMD 合奏接口，将自动重试。', '重试');
        }
      });
  }

  function startFallbackPoll() {
    if (ctx.fallbackTimer) return;
    ctx.fallbackTimer = setInterval(() => {
      if (!ctx.alive) return;
      fetchState().catch(() => {});
    }, 2000);
  }

  function stopFallbackPoll() {
    if (ctx.fallbackTimer) {
      clearInterval(ctx.fallbackTimer);
      ctx.fallbackTimer = null;
    }
  }

  function connectEvents() {
    if (typeof EventSource !== 'function') {
      startFallbackPoll();
      return;
    }
    try {
      const es = new EventSource('/api/ensemble/events');
      ctx.eventSource = es;
      es.addEventListener('state', (event) => {
        try {
          applySnapshot(JSON.parse(event.data));
        } catch (err) {}
      });
      es.onopen = () => {
        if (!ctx.alive) return;
        stopFallbackPoll();
        if (ctx.connection !== 'online') {
          ctx.connection = 'online';
          hideOverlay('connection');
          fetchState().catch(() => {});
        }
      };
      es.onerror = () => {
        if (!ctx.alive) return;
        ctx.connection = 'offline';
        setConnection('offline');
        startFallbackPoll();
      };
    } catch (err) {
      startFallbackPoll();
    }
  }

  // ------------------------------------------------------------------- search
  function openSearch() {
    ctx.panelOpen = true;
    el.ensSearchPanel.hidden = false;
    updateQueueUI();
    const existingQuery = el.ensSearchInput.value.trim();
    if (existingQuery) runSearch(existingQuery);
    else renderSearchIdle('');
    setTimeout(() => {
      if (ctx.alive) {
        try { el.ensSearchInput.focus({ preventScroll: true }); } catch (err) {}
      }
    }, 30);
  }

  function closeSearch() {
    ctx.panelOpen = false;
    el.ensSearchPanel.hidden = true;
    el.ensSearchInput.blur();
  }

  function renderSearchIdle(qText) {
    el.ensSearchCount.textContent = '';
    el.ensResults.innerHTML = '';
    const hint = document.createElement('p');
    hint.className = 'ens-panel__hint';
    hint.textContent = qText
      ? '没有找到匹配「' + qText + '」的音乐。换个关键词试试，支持歌曲名、作者、专辑和文件夹名。'
      : '输入关键词搜索音乐。点「立即播放」让所有设备一起听，点「点歌」加入合奏队列。';
    el.ensResults.appendChild(hint);
    updateSearchCurrentHighlight();
  }

  function runSearch(qText) {
    const token = ++ctx.searchToken;
    el.ensSearchCount.textContent = 'SEARCHING';
    fetch('/api/search?q=' + encodeURIComponent(qText), { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then((data) => {
        if (!ctx.alive || token !== ctx.searchToken) return;
        const results = (data.results || []).filter((item) => item && item.kind === 'audio');
        ctx.searchResults = results;
        renderSearchResults(results, qText);
      })
      .catch(() => {
        if (!ctx.alive || token !== ctx.searchToken) return;
        ctx.searchResults = [];
        renderSearchIdle(qText);
        showToast('搜索失败，请稍后重试');
      });
  }

  function updateSearchCurrentHighlight() {
    const currentId = ctx.snapshot && ctx.snapshot.active && ctx.snapshot.track ? ctx.snapshot.track.id : '';
    el.ensResults.querySelectorAll('.ens-result').forEach((row) => {
      row.classList.toggle('is-current', row.dataset.trackId === currentId);
    });
  }

  function renderSearchResults(results, qText) {
    el.ensResults.innerHTML = '';
    el.ensSearchCount.textContent = results.length + ' TRACK' + (results.length === 1 ? '' : 'S');
    if (!results.length) {
      renderSearchIdle(qText);
      return;
    }
    const currentId = ctx.snapshot && ctx.snapshot.active && ctx.snapshot.track ? ctx.snapshot.track.id : '';
    results.slice(0, 40).forEach((item) => {
      const row = document.createElement('div');
      row.className = 'ens-result' + (item.id === currentId ? ' is-current' : '');
      row.dataset.trackId = item.id;

      const art = document.createElement('div');
      art.className = 'ens-result__art';
      if (item.art) {
        const img = document.createElement('img');
        img.src = item.art;
        img.alt = '';
        img.loading = 'lazy';
        img.onerror = () => { img.remove(); art.textContent = 'EF'; };
        art.appendChild(img);
      } else {
        art.textContent = 'EF';
      }

      const meta = document.createElement('div');
      meta.className = 'ens-result__meta';
      const name = document.createElement('div');
      name.className = 'ens-result__name';
      name.textContent = item.name || '未知曲目';
      const sub = document.createElement('div');
      sub.className = 'ens-result__sub';
      const bits = [item.artist || '未标注作者', item.album || '未标注专辑', fmt(item.duration), item.collectionName || ''].filter(Boolean);
      sub.textContent = bits.join(' · ');
      meta.append(name, sub);

      const actions = document.createElement('div');
      actions.className = 'ens-result__actions';
      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'is-primary';
      playBtn.textContent = '立即播放';
      playBtn.addEventListener('click', () => {
        playBtn.disabled = true;
        sendCommand({ action: 'select', trackId: item.id })
          .then(() => { closeSearch(); })
          .catch(() => { playBtn.disabled = false; });
      });
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.textContent = '点歌';
      addBtn.addEventListener('click', () => {
        addBtn.disabled = true;
        sendCommand({ action: 'enqueue', trackId: item.id })
          .then(() => {
            addBtn.disabled = false;
            showToast('已加入合奏队列：' + (item.name || '未知曲目'));
          })
          .catch(() => { addBtn.disabled = false; });
      });
      actions.append(playBtn, addBtn);
      row.append(art, meta, actions);
      el.ensResults.appendChild(row);
    });
  }

  function wireSearch() {
    el.ensSearchBtn.addEventListener('click', openSearch);
    el.ensStandbySearch.addEventListener('click', openSearch);
    el.ensSearchClose.addEventListener('click', closeSearch);
    el.ensPanelBackdrop.addEventListener('click', closeSearch);
    el.ensSearchInput.addEventListener('input', () => {
      const qText = el.ensSearchInput.value.trim();
      clearTimeout(ctx.searchTimer);
      if (!qText) {
        ctx.searchToken++;
        ctx.searchResults = [];
        renderSearchIdle('');
        return;
      }
      ctx.searchTimer = setTimeout(() => {
        if (ctx.alive) runSearch(qText);
      }, 220);
    });
    el.ensSearchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        clearTimeout(ctx.searchTimer);
        const qText = el.ensSearchInput.value.trim();
        if (qText) runSearch(qText);
      }
    });
    el.ensClearBtn.addEventListener('click', () => {
      sendCommand({ action: 'clear' })
        .then(() => {
          closeSearch();
          showToast('合奏已结束，Wallpaper 将恢复自己的播放列表');
        })
        .catch(() => {});
    });
  }

  // ----------------------------------------------------------------- progress
  function fractionFromPointer(event) {
    const rect = el.ensRail.getBoundingClientRect();
    if (!rect.width) return 0;
    return clamp((event.clientX - rect.left) / rect.width, 0, 1);
  }

  function wireProgress() {
    el.ensRail.addEventListener('pointerdown', (event) => {
      const snap = ctx.snapshot;
      if (!snap || !snap.active) return;
      event.preventDefault();
      ctx.dragging = true;
      ctx.dragFraction = fractionFromPointer(event);
      try { el.ensRail.setPointerCapture(event.pointerId); } catch (err) {}
      updateProgressDom();
    });
    el.ensRail.addEventListener('pointermove', (event) => {
      if (!ctx.dragging) return;
      ctx.dragFraction = fractionFromPointer(event);
      updateProgressDom();
    });
    const finish = (event, commit) => {
      if (!ctx.dragging) return;
      const fraction = fractionFromPointer(event);
      ctx.dragging = false;
      try { el.ensRail.releasePointerCapture(event.pointerId); } catch (err) {}
      if (commit) {
        const dur = effectiveDurationMs();
        if (dur > 0) {
          sendCommand({ action: 'seek', positionMs: Math.round(fraction * dur) }).catch(() => {});
        }
      }
      updateProgressDom();
    };
    el.ensRail.addEventListener('pointerup', (event) => finish(event, true));
    el.ensRail.addEventListener('pointercancel', (event) => finish(event, false));
    el.ensRail.addEventListener('keydown', (event) => {
      const snap = ctx.snapshot;
      if (!snap || !snap.active) return;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const dur = effectiveDurationMs();
        if (!dur) return;
        const delta = (event.key === 'ArrowRight' ? 1 : -1) * 10000;
        const target = clamp(effectiveTargetMs() + delta, 0, Math.max(0, dur - 200));
        sendCommand({ action: 'seek', positionMs: Math.round(target) }).catch(() => {});
      }
    });
  }

  // ------------------------------------------------------------------ audio ev
  function wireAudio() {
    audio.addEventListener('loadedmetadata', () => {
      if (!ctx.alive) return;
      if (!ctx.snapshot || !ctx.snapshot.active || !ctx.activeTrackId) return;
      ctx.trackReady = true;
      const targetSec = effectiveTargetMs() / 1000;
      const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : effectiveDurationMs() / 1000;
      if (dur > 0 && targetSec < dur - 0.15) safeSeek(targetSec);
      syncAudioToState(true);
    });
    audio.addEventListener('play', () => {
      if (!ctx.alive) return;
      if (ctx.needsGesture) {
        ctx.needsGesture = false;
        hideOverlay('gesture');
      }
    });
    audio.addEventListener('ended', () => {
      if (!ctx.alive) return;
      const snap = ctx.snapshot;
      if (!snap || !snap.active || !snap.playing) return;
      if (ctx.endedPending) return;
      ctx.endedPending = true;
      const trackId = ctx.activeTrackId;
      const revision = ctx.lastRevision;
      clearTimeout(ctx.endedTimer);
      ctx.endedTimer = setTimeout(() => {
        if (ctx.alive && ctx.endedPending) ctx.endedPending = false;
      }, 3000);
      fetch('/api/ensemble/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ended', trackId, revision })
      })
        .then((res) => res.json())
        .then((data) => {
          if (!ctx.alive || !data || !data.ok) return;
          applySnapshot(data);
          if (data.revision === revision) ctx.endedPending = false;
        })
        .catch(() => {
          if (!ctx.alive) return;
          ctx.endedPending = false;
        });
    });
    audio.addEventListener('error', () => {
      if (!ctx.alive) return;
      const snap = ctx.snapshot;
      if (!snap || !snap.active || !ctx.activeTrackId) return;
      if (!audio.getAttribute('src')) return;
      const code = audio.error ? audio.error.code : 0;
      if (code === 1) return;
      showToast('音频加载失败，正在重试…');
      clearTimeout(ctx.retryTimer);
      ctx.retryTimer = setTimeout(() => {
        if (!ctx.alive) return;
        const s = ctx.snapshot;
        if (!s || !s.active || s.track.id !== ctx.activeTrackId) return;
        ctx.trackReady = false;
        audio.src = '/media/' + encodeURIComponent(s.track.id);
        audio.load();
      }, 1800);
    });
  }

  // -------------------------------------------------------------------- wiring
  function wireUi() {
    el.ensPlayBtn.addEventListener('click', togglePlayPause);
    el.ensNextBtn.addEventListener('click', nextShared);
    el.ensOverlayBtn.addEventListener('click', () => {
      if (ctx.overlayKind === 'gesture') resumeFromGesture();
      else {
        hideOverlay('connection');
        fetchState().catch(() => {});
      }
    });
    rootEl.addEventListener('pointerdown', () => {
      if (ctx.needsGesture) resumeFromGesture();
    }, true);

    ctx.onKeyDown = (event) => {
      if (!ctx.alive) return;
      if (event.key === 'Escape') {
        if (ctx.panelOpen) closeSearch();
        else if (ctx.overlayKind === 'gesture') hideOverlay('gesture');
        return;
      }
      const tag = event.target && event.target.tagName ? event.target.tagName.toUpperCase() : '';
      if (event.code === 'Space' && !['INPUT', 'TEXTAREA', 'BUTTON', 'A', 'SELECT'].includes(tag)) {
        event.preventDefault();
        togglePlayPause();
      }
    };
    document.addEventListener('keydown', ctx.onKeyDown);

    ctx.onResize = () => {
      if (!ctx.alive) return;
      resizeDust();
      resizeViz();
      updateProgressDom();
      if (ctx.lyrics.length) centerLyricsInstant();
    };
    window.addEventListener('resize', ctx.onResize);
  }

  // ------------------------------------------------------------------- rAF loop
  function frame(now) {
    if (!ctx.alive) return;
    ctx.rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.08, Math.max(0, (now - ctx.lastFrame) / 1000));
    ctx.lastFrame = now;

    updateProgressDom();
    if (!ctx.dragging && now - ctx.lastDriftCheck > 500) {
      ctx.lastDriftCheck = now;
      syncAudioToState(false);
    }
    drawDust(now, dt);
    drawViz(now, dt);
  }

  // --------------------------------------------------------------------- init
  syncEfmdAccent();
  ctx.onEfmdAccentChange = () => {
    if (ctx.alive) syncEfmdAccent();
  };
  window.addEventListener('efmd-accent-change', ctx.onEfmdAccentChange);
  setupDust();
  setupViz();
  wireSearch();
  wireProgress();
  wireAudio();
  wireUi();

  window.EFMD_ENSEMBLE = {
    _owner: ctx,
    get state() {
      return {
        alive: ctx.alive,
        connection: ctx.connection,
        active: Boolean(ctx.snapshot && ctx.snapshot.active),
        track: ctx.snapshot && ctx.snapshot.track ? ctx.snapshot.track.name : null,
        trackId: ctx.snapshot && ctx.snapshot.track ? ctx.snapshot.track.id : null,
        playing: !audio.paused && !audio.ended,
        sharedPlaying: Boolean(ctx.snapshot && ctx.snapshot.playing),
        time: Math.round(audio.currentTime * 1000) / 1000,
        targetMs: effectiveTargetMs(),
        durationMs: effectiveDurationMs(),
        revision: ctx.lastRevision,
        queue: ctx.snapshot && Array.isArray(ctx.snapshot.queue) ? ctx.snapshot.queue.map((item) => item.name) : [],
        lyrics: ctx.lyrics.length,
        lyricIndex: ctx.lyricIndex,
        panelOpen: ctx.panelOpen,
        accent: ctx.accentRgb.join(', '),
        needsGesture: ctx.needsGesture,
        trackReady: ctx.trackReady
      };
    },
    refresh: () => fetchState()
  };

  ctx.cleanup = () => {
    try { if (ctx.rafId) cancelAnimationFrame(ctx.rafId); } catch (err) {}
    clearInterval(ctx.clockTimer);
    clearTimeout(ctx.pollTimer);
    clearTimeout(ctx.fallbackTimer);
    clearInterval(ctx.fallbackTimer);
    clearInterval(ctx.resyncTimer);
    clearTimeout(ctx.toastTimer);
    clearTimeout(ctx.endedTimer);
    clearTimeout(ctx.retryTimer);
    clearTimeout(ctx.searchTimer);
    clearTimeout(ctx.overlayHideTimer);
    if (ctx.eventSource) {
      try { ctx.eventSource.close(); } catch (err) {}
      ctx.eventSource = null;
    }
    if (ctx.onKeyDown) document.removeEventListener('keydown', ctx.onKeyDown);
    if (ctx.onResize) window.removeEventListener('resize', ctx.onResize);
    if (ctx.onEfmdAccentChange) window.removeEventListener('efmd-accent-change', ctx.onEfmdAccentChange);
    try {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    } catch (err) {}
    try {
      if (ctx.actx && typeof ctx.actx.close === 'function') ctx.actx.close().catch(() => {});
    } catch (err) {}
    try {
      if (window.EFMD_ENSEMBLE && window.EFMD_ENSEMBLE._owner === ctx) delete window.EFMD_ENSEMBLE;
    } catch (err) {}
  };

  ctx.rafId = requestAnimationFrame(frame);

  // Initial snapshot + live events; keep a slow resync in case SSE dropped silently.
  fetchState().catch(() => {});
  connectEvents();
  ctx.resyncTimer = setInterval(() => {
    if (ctx.alive) fetchState().catch(() => {});
  }, 15000);

  return Promise.resolve(ctx);
}
