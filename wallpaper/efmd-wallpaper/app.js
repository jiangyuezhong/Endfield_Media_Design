/* EFMD 声景档案 · Wallpaper Engine web wallpaper
 * Reads music, lyrics and cover art from an EFMD server and plays it locally.
 * Classic script (no modules / no build step) so it runs from file:// in CEF.
 */
(function () {
  'use strict';

  var BAR_COUNT = 48;
  var DEFAULT_THEME_ACCENT = [255, 179, 31];
  var THEME_DEFAULTS = {
    paper: '#f3f1ea',
    panel: '#ffffff',
    ink: '#161616',
    ink2: '#5c5c5c',
    rule: '#d9d9d6',
    chip: '#e4e4e0',
    signal: '#ffb31f',
    onSignal: '#161616',
    triA: '#ff00f0',
    triB: '#ffb31f',
    triC: '#00ffa2'
  };

  var DEFAULTS = {
    serverurl: 'http://127.0.0.1:8787',
    folder: '',
    shuffle: true,
    volume: 35,
    showclock: true,
    clock24: true,
    showseconds: false,
    showlyrics: true,
    lyricsize: 100,
    showviz: true,
    vizstyle: 'bars',
    showprogress: true,
    tintfromcover: true,
    followtheme: true,
    accent: '1.0 0.70 0.12'
  };

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    wallpaper: $('wallpaper'),
    bgA: $('bgA'),
    bgB: $('bgB'),
    dust: $('dust'),
    signal: $('signal'),
    signalText: $('signalText'),
    clockBox: $('clockBox'),
    clockTime: $('clockTime'),
    clockDate: $('clockDate'),
    coverImg: $('coverImg'),
    coverFallback: $('coverFallback'),
    coverBadgeIndex: $('coverBadgeIndex'),
    factArtist: $('factArtist'),
    factAlbum: $('factAlbum'),
    factFormat: $('factFormat'),
    eyebrowFolder: $('eyebrowFolder'),
    eyebrowIndex: $('eyebrowIndex'),
    trackTitle: $('trackTitle'),
    trackArtist: $('trackArtist'),
    trackAlbum: $('trackAlbum'),
    lyricsBox: $('lyricsBox'),
    lyricsViewport: $('lyricsViewport'),
    lyricsTrack: $('lyricsTrack'),
    lyricsEmpty: $('lyricsEmpty'),
    lyricsState: $('lyricsState'),
    progressBox: $('progressBox'),
    timeCur: $('timeCur'),
    timeDur: $('timeDur'),
    progressFill: $('progressFill'),
    progressThumb: $('progressThumb'),
    queueInfo: $('queueInfo'),
    qualityInfo: $('qualityInfo'),
    spectrumBox: $('spectrumBox'),
    viz: $('viz'),
    vizMode: $('vizMode'),
    footerState: $('footerState'),
    overlay: $('overlay'),
    overlayEyebrow: $('overlayEyebrow'),
    overlayTitle: $('overlayTitle'),
    overlayText: $('overlayText'),
    overlayBtn: $('overlayBtn'),
    toast: $('toast'),
    nyBurst: $('nyBurst'),
    nyBurstYear: $('nyBurstYear')
  };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function fmtDuration(sec) {
    var value = Number(sec);
    if (!isFinite(value) || value < 0) value = 0;
    value = Math.floor(value);
    var h = Math.floor(value / 3600);
    var m = Math.floor((value % 3600) / 60);
    var s = value % 60;
    return h > 0 ? h + ':' + pad2(m) + ':' + pad2(s) : m + ':' + pad2(s);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function boolVal(value, fallback) {
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === 1 || value === '1') return true;
    if (value === 'false' || value === 0 || value === '0') return false;
    return fallback;
  }

  function numVal(value, fallback, min, max) {
    var n = Number(value);
    if (!isFinite(n)) return fallback;
    return clamp(n, min, max);
  }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  var state = {
    props: Object.assign({}, DEFAULTS),
    locale: (navigator.language || 'zh-CN').toLowerCase(),
    fpsLimit: 0,
    playlist: [],
    index: -1,
    track: null,
    trackToken: 0,
    lyrics: [],
    lyricIndex: -1,
    lyricsToken: 0,
    loading: false,
    retryTimer: null,
    reloadTimer: null,
    loadSeq: 0,
    coverAccent: null,
    themeId: null,
    themeAccentRgb: DEFAULT_THEME_ACCENT.slice(),
    themeLoaded: false,
    themeSeq: 0,
    inkRgb: [22, 22, 22],
    accentRgb: DEFAULT_THEME_ACCENT.slice(),
    accentSource: 'theme',
    bgActive: 'A',
    bgUrl: '',
    enginePaused: false,
    handlingError: false,
    lastTimeText: '',
    lastDurText: '',
    failCount: 0,
    nyDisabled: false,
    nyBurstShown: false,
    nyYear: null,
    nyTimer: null,
    mode: 'own',
    shared: {
      enabled: true,
      snapshot: null,
      revision: -1,
      receivedPerf: 0,
      trackId: '',
      trackReady: false,
      endedPending: false,
      eventSource: null,
      fallbackTimer: null,
      resyncTimer: null,
      retryTimer: null,
      lastSyncCheck: 0,
      pendingOwnReload: false
    }
  };

  function normalizeServer() {
    var raw = String(state.props.serverurl || '').trim();
    if (!raw) raw = DEFAULTS.serverurl;
    if (!/^https?:\/\//i.test(raw)) raw = 'http://' + raw;
    return raw.replace(/\/+$/, '');
  }

  function absoluteUrl(path) {
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
    return normalizeServer() + (String(path).charAt(0) === '/' ? path : '/' + path);
  }

  function artUrlFor(track) {
    var art = track.art || (track.hasArt ? '/api/art/' + encodeURIComponent(track.id) + '?w=720' : '');
    return art ? absoluteUrl(art) : '';
  }

  function parseColorProp(value) {
    var parts = String(value == null ? '' : value).trim().split(/\s+/).map(Number);
    if (parts.length === 3 && parts.every(function (n) { return isFinite(n) && n >= 0 && n <= 1; })) {
      return [Math.round(parts[0] * 255), Math.round(parts[1] * 255), Math.round(parts[2] * 255)];
    }
    return [255, 179, 31];
  }

  function parseCssColor(value) {
    var raw = String(value == null ? '' : value).trim();
    var hex = raw.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      var h = hex[1].length === 3 ? hex[1].replace(/(.)/g, '$1$1') : hex[1];
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    var rgb = raw.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    if (rgb) return [Math.round(Number(rgb[1])), Math.round(Number(rgb[2])), Math.round(Number(rgb[3]))];
    return null;
  }

  function normalizeProps(raw) {
    var out = {};
    var src = raw || {};
    function has(key) {
      if (!Object.prototype.hasOwnProperty.call(src, key)) return false;
      var item = src[key];
      if (item && typeof item === 'object') return Object.prototype.hasOwnProperty.call(item, 'value');
      return item !== undefined && item !== null;
    }
    function val(key) {
      var item = src[key];
      return item && typeof item === 'object' && Object.prototype.hasOwnProperty.call(item, 'value') ? item.value : item;
    }
    if (has('serverurl')) out.serverurl = String(val('serverurl') || '').trim() || DEFAULTS.serverurl;
    if (has('folder')) out.folder = String(val('folder') || '').trim();
    if (has('shuffle')) out.shuffle = boolVal(val('shuffle'), DEFAULTS.shuffle);
    if (has('volume')) out.volume = numVal(val('volume'), DEFAULTS.volume, 0, 100);
    if (has('showclock')) out.showclock = boolVal(val('showclock'), DEFAULTS.showclock);
    if (has('clock24')) out.clock24 = boolVal(val('clock24'), DEFAULTS.clock24);
    if (has('showseconds')) out.showseconds = boolVal(val('showseconds'), DEFAULTS.showseconds);
    if (has('showlyrics')) out.showlyrics = boolVal(val('showlyrics'), DEFAULTS.showlyrics);
    if (has('lyricsize')) out.lyricsize = numVal(val('lyricsize'), DEFAULTS.lyricsize, 80, 140);
    if (has('showviz')) out.showviz = boolVal(val('showviz'), DEFAULTS.showviz);
    if (has('vizstyle')) {
      var style = String(val('vizstyle') || 'bars').toLowerCase();
      out.vizstyle = style === 'wave' ? 'wave' : 'bars';
    }
    if (has('showprogress')) out.showprogress = boolVal(val('showprogress'), DEFAULTS.showprogress);
    if (has('tintfromcover')) out.tintfromcover = boolVal(val('tintfromcover'), DEFAULTS.tintfromcover);
    if (has('followtheme')) out.followtheme = boolVal(val('followtheme'), DEFAULTS.followtheme);
    if (has('accent')) out.accent = String(val('accent') || DEFAULTS.accent);
    return out;
  }

  function queryOverrides() {
    var out = {};
    var params;
    try { params = new URLSearchParams(window.location.search); } catch (e) { return out; }
    if (params.has('server')) out.serverurl = params.get('server');
    if (params.has('folder')) out.folder = params.get('folder');
    if (params.has('shuffle')) out.shuffle = params.get('shuffle') !== '0';
    if (params.has('volume')) out.volume = params.get('volume');
    if (params.has('vizstyle')) out.vizstyle = params.get('vizstyle');
    if (params.has('tintfromcover')) out.tintfromcover = params.get('tintfromcover') !== '0';
    if (params.has('followtheme')) out.followtheme = params.get('followtheme') !== '0';
    if (params.has('showviz')) out.showviz = params.get('showviz') !== '0';
    return normalizeProps(out);
  }

  // Follow the installed EFMD theme palette (not just the hard-coded amber).
  // Wallpaper Engine runs from file://, so it cannot read EFMD's localStorage;
  // /api/theme/active is the public bridge to the active theme tokens.
  function applyActiveTheme(theme) {
    var tokens = theme && theme.tokens ? theme.tokens : {};
    var root = document.documentElement;
    var signal = tokens['--ef-signal'] || THEME_DEFAULTS.signal;
    var ink = parseCssColor(tokens['--ef-ink']) || parseCssColor(THEME_DEFAULTS.ink);
    var pairs = [
      ['--wp-paper', tokens['--ef-paper'] || THEME_DEFAULTS.paper],
      ['--wp-panel', tokens['--ef-panel'] || THEME_DEFAULTS.panel],
      ['--wp-ink', tokens['--ef-ink'] || THEME_DEFAULTS.ink],
      ['--wp-ink-2', tokens['--ef-ink-2'] || THEME_DEFAULTS.ink2],
      ['--wp-rule', tokens['--ef-rule'] || THEME_DEFAULTS.rule],
      ['--wp-chip', tokens['--ef-chip'] || THEME_DEFAULTS.chip],
      ['--wp-signal', signal],
      ['--wp-on-signal', tokens['--ef-on-signal'] || THEME_DEFAULTS.onSignal],
      ['--wp-tri-a', tokens['--ef-tri-a'] || THEME_DEFAULTS.triA],
      ['--wp-tri-b', tokens['--ef-tri-b'] || signal],
      ['--wp-tri-c', tokens['--ef-tri-c'] || THEME_DEFAULTS.triC]
    ];
    pairs.forEach(function (pair) { root.style.setProperty(pair[0], pair[1]); });
    root.style.setProperty('--wp-ink-rgb', ink.join(', '));
    root.setAttribute('data-wp-mode', theme && theme.mode === 'dark' ? 'dark' : 'light');
    state.inkRgb = ink;
    state.themeAccentRgb = parseCssColor(signal) || DEFAULT_THEME_ACCENT.slice();
    state.themeId = theme && theme.id ? theme.id : null;
    updateAccent();
  }

  function loadActiveTheme() {
    var seq = ++state.themeSeq;
    return api('/api/theme/active', 7000).then(function (data) {
      if (seq !== state.themeSeq) return;
      applyActiveTheme(data && data.active ? data.active : null);
    }).catch(function () {
      if (seq !== state.themeSeq) return;
      applyActiveTheme(null);
    }).then(function () {
      if (seq === state.themeSeq) state.themeLoaded = true;
    });
  }

  function applyProps(raw, initial) {
    var next = normalizeProps(raw);
    var prev = state.props;
    var merged = Object.assign({}, prev, next);
    state.props = merged;

    els.wallpaper.classList.toggle('hide-clock', !merged.showclock);
    els.wallpaper.classList.toggle('hide-lyrics', !merged.showlyrics);
    els.wallpaper.classList.toggle('hide-viz', !merged.showviz);
    els.wallpaper.classList.toggle('hide-progress', !merged.showprogress);

    var root = document.documentElement;
    root.style.setProperty('--lyric-scale', String(merged.lyricsize / 100));

    audio.volume = clamp(merged.volume / 100, 0, 1);
    els.vizMode.textContent = merged.vizstyle === 'wave' ? 'WAVE' : 'BARS';

    updateAccent();
    updateClock();
    if (merged.showlyrics) {
      var lyricTime = state.mode === 'shared' ? sharedTargetMs() / 1000 : (audio.currentTime || 0);
      syncLyrics(lyricTime, true);
      requestAnimationFrame(centerLyricsInstant);
    }

    if (!initial) {
      var serverChanged = prev.serverurl !== merged.serverurl;
      var libraryChanged = serverChanged || prev.folder !== merged.folder || prev.shuffle !== merged.shuffle;
      if (serverChanged && state.shared.enabled) {
        disconnectEnsembleSync();
        if (state.mode === 'shared') {
          state.mode = 'own';
          state.shared.trackId = '';
          state.shared.trackReady = false;
          state.shared.snapshot = null;
          state.shared.revision = -1;
          state.shared.endedPending = false;
        }
        connectEnsembleSync();
      }
      if (serverChanged) loadActiveTheme();
      if (libraryChanged) scheduleReload();
    }
  }

  // ---------------------------------------------------------------------------
  // Audio & Web Audio analyser
  // ---------------------------------------------------------------------------
  var audio = new Audio();
  audio.preload = 'auto';
  audio.crossOrigin = 'anonymous';
  audio.volume = DEFAULTS.volume / 100;

  var actx = null;
  var analyser = null;
  var freqData = null;
  var timeData = null;
  var timeFloat = null;

  function ensureAudioGraph() {
    if (actx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      actx = new AC();
      var source = actx.createMediaElementSource(audio);
      analyser = actx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.8;
      analyser.minDecibels = -90;
      analyser.maxDecibels = -16;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      timeData = new Uint8Array(analyser.fftSize);
      timeFloat = new Float32Array(analyser.fftSize);
      source.connect(analyser);
      analyser.connect(actx.destination);
      return true;
    } catch (err) {
      console.warn('[EFMD Wallpaper] Web Audio unavailable, visualizer falls back to Wallpaper Engine audio', err);
      actx = null;
      analyser = null;
      return false;
    }
  }

  function mediaUrl(track) {
    return normalizeServer() + '/media/' + encodeURIComponent(track.id);
  }

  // ---------------------------------------------------------------------------
  // API
  // ---------------------------------------------------------------------------
  function api(path, timeoutMs) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs || 9000);
    return fetch(normalizeServer() + path, { cache: 'no-store', signal: controller.signal })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .finally(function () { clearTimeout(timer); });
  }

  function shuffleArray(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  function fetchPlaylist() {
    return api('/api/library').then(function (lib) {
      var collections = (lib.collections || []).filter(function (c) {
        return c && c.counts && Number(c.counts.tracks) > 0;
      });
      var wanted = String(state.props.folder || '').trim().toLowerCase();
      var pickedCols = collections.filter(function (c) {
        if (!wanted) return true;
        var name = String(c.name || '').toLowerCase();
        var id = String(c.id || '').toLowerCase();
        return name.indexOf(wanted) !== -1 || id === wanted || id.indexOf(wanted) !== -1;
      });
      return Promise.all(pickedCols.map(function (c) {
        return api('/api/collections/' + encodeURIComponent(c.id)).then(function (detail) {
          var items = (detail.collection && detail.collection.items) || [];
          return items.filter(function (it) { return it && it.kind === 'audio'; }).map(function (it) {
            return Object.assign({}, it, { collectionId: c.id, collectionName: c.name });
          });
        }).catch(function () { return []; });
      })).then(function (groups) {
        var all = [];
        groups.forEach(function (g) { all = all.concat(g); });
        if (state.props.shuffle) shuffleArray(all);
        return all;
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Player
  // ---------------------------------------------------------------------------
  function nextIndex() {
    var n = state.playlist.length;
    if (n <= 1) return 0;
    if (state.props.shuffle) {
      var k = state.index;
      var guard = 0;
      while (k === state.index && guard++ < 24) k = Math.floor(Math.random() * n);
      return k === state.index ? (state.index + 1) % n : k;
    }
    return (state.index + 1) % n;
  }

  function prevIndex() {
    var n = state.playlist.length;
    if (n <= 1) return 0;
    if (state.props.shuffle) {
      var k = state.index;
      var guard = 0;
      while (k === state.index && guard++ < 24) k = Math.floor(Math.random() * n);
      return k === state.index ? (state.index + n - 1) % n : k;
    }
    return (state.index + n - 1) % n;
  }

  function startPlaylist() {
    var seq = ++state.loadSeq;
    clearTimeout(state.retryTimer);
    state.loading = true;
    setSignal('linking', 'LINKING');
    els.footerState.textContent = 'LINKING ' + normalizeServer().replace(/^https?:\/\//i, '');
    fetchPlaylist().then(function (list) {
      if (seq !== state.loadSeq) return;
      state.loading = false;
      if (state.mode === 'shared') {
        state.shared.pendingOwnReload = true;
        return;
      }
      if (!list.length) {
        showEmptyLibrary();
        scheduleRetry(8000);
        return;
      }
      state.playlist = list;
      var start = state.props.shuffle ? Math.floor(Math.random() * list.length) : 0;
      playTrack(start);
    }).catch(function (err) {
      if (seq !== state.loadSeq) return;
      state.loading = false;
      if (state.mode === 'shared') return;
      showOffline(err);
      scheduleRetry(5000);
    });
  }

  function scheduleRetry(delay) {
    clearTimeout(state.retryTimer);
    state.retryTimer = setTimeout(function () {
      state.retryTimer = null;
      startPlaylist();
    }, delay || 5000);
  }

  function scheduleReload() {
    clearTimeout(state.reloadTimer);
    state.reloadTimer = setTimeout(function () {
      state.reloadTimer = null;
      restartFromScratch();
    }, 350);
  }

  function restartFromScratch() {
    if (state.mode === 'shared') {
      state.shared.pendingOwnReload = true;
      return;
    }
    state.shared.pendingOwnReload = false;
    state.loadSeq++;
    clearTimeout(state.retryTimer);
    state.retryTimer = null;
    state.trackToken++;
    state.lyricsToken++;
    state.track = null;
    state.lyrics = [];
    state.lyricIndex = -1;
    state.playlist = [];
    state.failCount = 0;
    state.handlingError = false;
    try { audio.pause(); } catch (e) {}
    audio.removeAttribute('src');
    try { audio.load(); } catch (e) {}
    resetVisualTrack();
    startPlaylist();
  }

  function playTrack(index) {
    if (state.mode === 'shared') return;
    var n = state.playlist.length;
    if (!n) return;
    index = ((index % n) + n) % n;
    state.index = index;
    var track = state.playlist[index];
    state.track = track;
    var token = ++state.trackToken;
    state.failCount = 0;
    state.handlingError = false;

    updateTrackUI(track);
    loadArt(track);
    loadLyrics(track, token);
    resetProgress(Number(track.duration) || 0);

    ensureAudioGraph();
    audio.pause();
    audio.src = mediaUrl(track);
    try { audio.currentTime = 0; } catch (e) {}
    audio.load();

    var playPromise;
    try {
      if (actx && actx.state === 'suspended') {
        actx.resume().catch(function () {});
      }
      playPromise = audio.play();
    } catch (err) {
      handlePlayRejection(err, track);
      return;
    }
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.then(function () {
        if (token === state.trackToken) {
          hideOverlay();
          setSignal('online', 'ONLINE');
        }
      }).catch(function (err) {
        if (token !== state.trackToken) return;
        handlePlayRejection(err, track);
      });
    }
  }

  function handlePlayRejection(err, track) {
    var name = err && err.name ? err.name : '';
    if (name === 'AbortError') return;
    if (name === 'NotAllowedError') {
      showStartOverlay();
      return;
    }
    console.warn('[EFMD Wallpaper] playback failed', err);
    handleAudioFailure(track);
  }

  function handleAudioFailure(track) {
    if (state.mode === 'shared' || state.handlingError) return;
    state.handlingError = true;
    state.failCount++;
    api('/api/ping', 4000).then(function () {
      if (state.failCount >= Math.max(3, state.playlist.length)) {
        showEmptyLibrary('媒体库里的音频无法播放');
        scheduleRetry(8000);
        return;
      }
      showToast('无法播放：' + (track && track.name ? track.name : '未知曲目'));
      setTimeout(function () {
        if (state.playlist.length) playTrack(nextIndex());
      }, 1300);
    }).catch(function () {
      showOffline();
      scheduleRetry(5000);
    });
  }

  /* -----------------------------------------------------------------------
   * 合奏 / Ensemble shared playback sync
   * --------------------------------------------------------------------- */
  function sharedDurationMs() {
    var snap = state.shared.snapshot;
    if (!snap || !snap.active) return 0;
    var d = Number(snap.durationMs) || 0;
    if (!d && snap.track) d = (Number(snap.track.duration) || 0) * 1000;
    if (!d && isFinite(audio.duration) && audio.duration > 0) d = audio.duration * 1000;
    return Math.max(0, d);
  }

  function sharedTargetMs(nowPerf) {
    var snap = state.shared.snapshot;
    if (!snap || !snap.active) return 0;
    var now = nowPerf === undefined ? performance.now() : nowPerf;
    var pos = Math.max(0, Number(snap.positionMs) || 0);
    if (snap.playing) pos += Math.max(0, now - state.shared.receivedPerf);
    var dur = sharedDurationMs();
    if (dur > 0) pos = Math.min(pos, dur);
    return Math.max(0, Math.round(pos));
  }

  function updateSharedMeta(snap) {
    var queue = snap && Array.isArray(snap.queue) ? snap.queue : [];
    els.queueInfo.textContent = '合奏 · 队列 ' + queue.length + ' 首';
    els.footerState.textContent = '合奏 · 同步中 · 队列 ' + queue.length + ' 首';
  }

  function loadSharedTrack(track, snap) {
    state.mode = 'shared';
    state.shared.trackId = track.id;
    state.shared.trackReady = false;
    state.shared.endedPending = false;
    clearTimeout(state.shared.retryTimer);
    var token = ++state.trackToken;
    state.track = track;
    state.lyrics = [];
    state.lyricIndex = -1;

    var artist = track.artist || '未标注作者';
    var album = track.album || '未标注专辑';
    var ext = String(track.ext || '').replace('.', '').toUpperCase() || 'AUDIO';
    els.trackTitle.textContent = track.name || '未知曲目';
    els.trackArtist.textContent = artist;
    els.trackAlbum.textContent = album;
    els.factArtist.textContent = artist;
    els.factAlbum.textContent = album;
    els.factFormat.textContent = ext + (track.year ? ' · ' + track.year : '');
    els.eyebrowFolder.textContent = '合奏 · ' + (track.collectionName || 'EFMD');
    els.eyebrowIndex.textContent = 'SHARED · LIVE';
    els.coverBadgeIndex.textContent = 'LIVE';
    els.qualityInfo.textContent = ext + (track.year ? ' · ' + track.year : '');
    setSignal('online', 'LIVE');
    updateSharedMeta(snap);
    resetProgress(Number(track.duration) || 0);
    loadArt(track);
    loadLyrics(track, token);

    ensureAudioGraph();
    try { audio.pause(); } catch (e) {}
    audio.src = mediaUrl(track);
    try { audio.currentTime = 0; } catch (e) {}
    audio.load();
    hideOverlay();
  }

  function syncSharedAudio(force) {
    var snap = state.shared.snapshot;
    if (state.mode !== 'shared' || !snap || !snap.active || !state.shared.trackReady) return;
    var targetSec = sharedTargetMs() / 1000;
    var durSec = sharedDurationMs() / 1000;
    if (snap.playing) {
      if (actx && actx.state === 'suspended') actx.resume().catch(function () {});
      if (force || audio.paused) {
        if (durSec > 0 && Math.abs(audio.currentTime - targetSec) > 0.55) {
          try { audio.currentTime = Math.min(Math.max(0, targetSec), Math.max(0, durSec - 0.08)); } catch (e) {}
        }
        if (audio.paused) {
          var p;
          try { p = audio.play(); } catch (err) { p = null; showStartOverlay(); }
          if (p && typeof p.catch === 'function') {
            p.catch(function (err) {
              if (err && err.name === 'NotAllowedError') showStartOverlay();
            });
          }
        }
      } else if (Math.abs(audio.currentTime - targetSec) > 1.25) {
        try { audio.currentTime = Math.min(Math.max(0, targetSec), Math.max(0, durSec - 0.08)); } catch (e) {}
      }
    } else {
      if (!audio.paused) audio.pause();
      if (force && Math.abs(audio.currentTime - targetSec) > 0.45) {
        try { audio.currentTime = Math.max(0, targetSec); } catch (e) {}
      }
    }
  }

  function updateSharedProgress(now) {
    var snap = state.shared.snapshot;
    if (!snap || !snap.active) return;
    var dur = sharedDurationMs();
    var target = sharedTargetMs(now);
    var fraction = dur > 0 ? clamp(target / dur, 0, 1) : 0;
    els.progressFill.style.transform = 'scaleX(' + fraction.toFixed(4) + ')';
    els.progressThumb.style.left = (fraction * 100).toFixed(2) + '%';
    var curText = fmtDuration(target / 1000);
    if (curText !== state.lastTimeText) {
      state.lastTimeText = curText;
      els.timeCur.textContent = curText;
    }
    var durText = fmtDuration(dur / 1000);
    if (durText !== state.lastDurText) {
      state.lastDurText = durText;
      els.timeDur.textContent = durText;
    }
    syncLyrics(target / 1000);
  }

  function applySharedSnapshot(snap) {
    if (!snap || typeof snap !== 'object' || !snap.ok) return;
    if (typeof snap.revision === 'number' && snap.revision < state.shared.revision) return;
    var prevRevision = state.shared.revision;
    var prevTrackId = state.shared.trackId;
    state.shared.snapshot = snap;
    state.shared.revision = snap.revision;
    state.shared.receivedPerf = performance.now();

    if (!snap.active || !snap.track) {
      if (state.mode === 'shared') exitSharedMode();
      return;
    }
    var track = Object.assign({}, snap.track, { collectionName: snap.track.collectionName || '合奏' });
    if (state.mode !== 'shared' || prevTrackId !== track.id) {
      loadSharedTrack(track, snap);
      return;
    }
    if (snap.revision !== prevRevision) {
      state.shared.endedPending = false;
      updateSharedMeta(snap);
      syncSharedAudio(true);
    }
  }

  function exitSharedMode() {
    state.mode = 'own';
    state.shared.trackId = '';
    state.shared.trackReady = false;
    state.shared.endedPending = false;
    state.shared.snapshot = null;
    state.shared.revision = -1;
    clearTimeout(state.shared.retryTimer);
    try { audio.pause(); } catch (e) {}
    restartFromScratch();
  }

  function reportSharedEnded() {
    var snap = state.shared.snapshot;
    if (!snap || !snap.active || !snap.playing || state.shared.endedPending) return;
    state.shared.endedPending = true;
    var rev = state.shared.revision;
    var id = state.shared.trackId;
    fetch(absoluteUrl('/api/ensemble/command'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ended', trackId: id, revision: rev })
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (state.mode !== 'shared') return;
        if (data && data.ok) {
          applySharedSnapshot(data);
          if (data.revision === rev) state.shared.endedPending = false;
        } else {
          state.shared.endedPending = false;
        }
      })
      .catch(function () {
        state.shared.endedPending = false;
      });
  }

  function fetchEnsembleState() {
    if (!state.shared.enabled) return Promise.resolve();
    return fetch(absoluteUrl('/api/ensemble'), { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        applySharedSnapshot(data);
      })
      .catch(function () {});
  }

  function startSharedFallback() {
    if (state.shared.fallbackTimer) return;
    state.shared.fallbackTimer = setInterval(function () {
      if (state.shared.enabled) fetchEnsembleState();
    }, 2000);
  }

  function stopSharedFallback() {
    if (state.shared.fallbackTimer) {
      clearInterval(state.shared.fallbackTimer);
      state.shared.fallbackTimer = null;
    }
  }

  function disconnectEnsembleSync() {
    if (state.shared.resyncTimer) {
      clearInterval(state.shared.resyncTimer);
      state.shared.resyncTimer = null;
    }
    stopSharedFallback();
    if (state.shared.eventSource) {
      try { state.shared.eventSource.close(); } catch (e) {}
      state.shared.eventSource = null;
    }
  }

  function connectEnsembleSync() {
    if (!state.shared.enabled) return;
    disconnectEnsembleSync();
    fetchEnsembleState();
    if (typeof EventSource === 'function') {
      try {
        var es = new EventSource(absoluteUrl('/api/ensemble/events'));
        state.shared.eventSource = es;
        es.addEventListener('state', function (event) {
          try { applySharedSnapshot(JSON.parse(event.data)); } catch (e) {}
        });
        es.onopen = function () {
          stopSharedFallback();
          fetchEnsembleState();
        };
        es.onerror = function () {
          startSharedFallback();
        };
      } catch (e) {
        startSharedFallback();
      }
    } else {
      startSharedFallback();
    }
    state.shared.resyncTimer = setInterval(function () {
      if (state.shared.enabled) fetchEnsembleState();
    }, 15000);
  }

  audio.addEventListener('playing', function () {
    state.failCount = 0;
    state.handlingError = false;
    hideOverlay();
    if (state.mode !== 'shared') setSignal('online', 'ONLINE');
  });
  audio.addEventListener('pause', function () {
    // Wallpaper Engine pauses <audio> itself while the wallpaper is paused.
  });
  audio.addEventListener('loadedmetadata', function () {
    var d = audio.duration;
    if (isFinite(d) && d > 0 && state.track) {
      els.timeDur.textContent = fmtDuration(d);
      state.lastDurText = fmtDuration(d);
    }
    if (state.mode === 'shared' && state.shared.snapshot && state.shared.snapshot.active) {
      state.shared.trackReady = true;
      syncSharedAudio(true);
    }
  });
  audio.addEventListener('ended', function () {
    if (state.mode === 'shared') {
      reportSharedEnded();
      return;
    }
    if (!state.track) return;
    playTrack(nextIndex());
  });
  audio.addEventListener('error', function () {
    if (!state.track || !audio.getAttribute('src')) return;
    var code = audio.error ? audio.error.code : 0;
    if (code === 1) return; // MEDIA_ERR_ABORTED: caused by switching tracks
    if (state.mode === 'shared') {
      showToast('音频加载失败，正在重试…');
      clearTimeout(state.shared.retryTimer);
      state.shared.retryTimer = setTimeout(function () {
        if (state.mode !== 'shared' || !state.shared.trackId || !state.track) return;
        state.shared.trackReady = false;
        audio.src = mediaUrl(state.track);
        audio.load();
      }, 1800);
      return;
    }
    handleAudioFailure(state.track);
  });

  // ---------------------------------------------------------------------------
  // UI updates
  // ---------------------------------------------------------------------------
  function resetVisualTrack() {
    els.trackTitle.textContent = '等待信号…';
    els.trackArtist.textContent = 'EFMD Archive';
    els.trackAlbum.textContent = 'Connecting to library';
    els.factArtist.textContent = '—';
    els.factAlbum.textContent = '—';
    els.factFormat.textContent = '—';
    els.eyebrowFolder.textContent = 'EFMD LIBRARY';
    els.eyebrowIndex.textContent = 'TRACK —';
    els.coverBadgeIndex.textContent = '— / —';
    els.timeCur.textContent = '0:00';
    els.timeDur.textContent = '0:00';
    els.progressFill.style.transform = 'scaleX(0)';
    els.progressThumb.style.left = '0%';
    els.queueInfo.textContent = '—';
    els.qualityInfo.textContent = '—';
    els.lyricsTrack.innerHTML = '';
    els.lyricsEmpty.hidden = false;
    els.lyricsEmpty.textContent = '等待播放';
    els.lyricsState.textContent = '—';
    state.lyrics = [];
    state.lyricIndex = -1;
    setBackdropArt('');
    els.coverImg.classList.remove('is-ready');
    els.coverImg.removeAttribute('src');
    document.title = 'EFMD 声景档案 · LOCAL ARCHIVE';
  }

  function updateTrackUI(track) {
    var artist = track.artist || '未标注作者';
    var album = track.album || '未标注专辑';
    var ext = String(track.ext || '').replace('.', '').toUpperCase() || 'AUDIO';
    els.trackTitle.textContent = track.name || '未知曲目';
    els.trackArtist.textContent = artist;
    els.trackAlbum.textContent = album;
    els.factArtist.textContent = artist;
    els.factAlbum.textContent = album;
    els.factFormat.textContent = ext + (track.year ? ' / ' + track.year : '');
    els.eyebrowFolder.textContent = track.collectionName || 'EFMD LIBRARY';
    els.eyebrowIndex.textContent = 'TRACK ' + pad2(state.index + 1) + ' / ' + pad2(state.playlist.length);
    els.coverBadgeIndex.textContent = pad2(state.index + 1) + ' / ' + pad2(state.playlist.length);
    els.queueInfo.textContent = (track.collectionName || '媒体库') + ' / ' + state.playlist.length + ' 首';
    els.qualityInfo.textContent = ext + (track.year ? ' / ' + track.year : '') + (track.fileName ? ' / ' + track.fileName.replace(/\.[^.]+$/, '') : '');
    els.footerState.textContent = normalizeServer().replace(/^https?:\/\//i, '') + ' / ' + state.playlist.length + ' TRACKS / ' + (state.index + 1) + '/' + state.playlist.length;
    els.timeDur.textContent = fmtDuration(track.duration);
    state.lastTimeText = '';
    state.lastDurText = fmtDuration(track.duration);
    document.title = (track.name || '未知曲目') + ' · ' + artist + ' — EFMD';
    setSignal('online', 'ONLINE');
  }

  function resetProgress(duration) {
    els.timeCur.textContent = '0:00';
    els.timeDur.textContent = fmtDuration(duration);
    els.progressFill.style.transform = 'scaleX(0)';
    els.progressThumb.style.left = '0%';
    state.lastTimeText = '0:00';
    state.lastDurText = fmtDuration(duration);
  }

  function updateProgressUI() {
    if (!state.track) return;
    var duration = audio.duration;
    if (!isFinite(duration) || duration <= 0) duration = Number(state.track.duration) || 0;
    var current = isFinite(audio.currentTime) ? audio.currentTime : 0;
    var fraction = duration > 0 ? clamp(current / duration, 0, 1) : 0;
    els.progressFill.style.transform = 'scaleX(' + fraction.toFixed(4) + ')';
    els.progressThumb.style.left = (fraction * 100).toFixed(2) + '%';
    var curText = fmtDuration(current);
    if (curText !== state.lastTimeText) {
      state.lastTimeText = curText;
      els.timeCur.textContent = curText;
    }
    var durText = fmtDuration(duration);
    if (durText !== state.lastDurText) {
      state.lastDurText = durText;
      els.timeDur.textContent = durText;
    }
    syncLyrics(current);
  }

  // ---------------------------------------------------------------------------
  // Cover art + accent extraction
  // ---------------------------------------------------------------------------
  function setBackdropArt(url) {
    if (!els.bgA || !els.bgB) return;
    var current = state.bgActive === 'A' ? els.bgA : els.bgB;
    var other = state.bgActive === 'A' ? els.bgB : els.bgA;
    if (!url) {
      if (!state.bgUrl) return;
      state.bgUrl = '';
      current.classList.remove('is-active');
      other.classList.remove('is-active');
      return;
    }
    if (state.bgUrl === url) {
      if (!other.classList.contains('is-active') && !current.classList.contains('is-active')) {
        current.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")';
        current.classList.add('is-active');
      }
      return;
    }
    state.bgUrl = url;
    other.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")';
    other.classList.add('is-active');
    current.classList.remove('is-active');
    state.bgActive = state.bgActive === 'A' ? 'B' : 'A';
  }

  function loadArt(track) {
    var url = artUrlFor(track);
    if (!url) {
      els.coverImg.classList.remove('is-ready');
      els.coverImg.removeAttribute('src');
      setBackdropArt('');
      state.coverAccent = null;
      updateAccent();
      return;
    }
    var token = state.trackToken;
    var pre = new Image();
    pre.crossOrigin = 'anonymous';
    pre.onload = function () {
      if (token !== state.trackToken) return;
      els.coverImg.classList.remove('is-ready');
      els.coverImg.src = url;
      var show = function () {
        if (token !== state.trackToken) return;
        els.coverImg.classList.add('is-ready');
      };
      if (typeof els.coverImg.decode === 'function') {
        els.coverImg.decode().then(show).catch(show);
      } else {
        requestAnimationFrame(show);
      }
      setBackdropArt(url);
      extractAccent(pre);
    };
    pre.onerror = function () {
      if (token !== state.trackToken) return;
      els.coverImg.classList.remove('is-ready');
      els.coverImg.removeAttribute('src');
      setBackdropArt('');
      state.coverAccent = null;
      updateAccent();
    };
    pre.src = url;
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }

  function hslToRgb(h, s, l) {
    function hue2rgb(p, q, t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    if (s === 0) {
      var v = Math.round(l * 255);
      return [v, v, v];
    }
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    var p = 2 * l - q;
    return [
      Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
      Math.round(hue2rgb(p, q, h) * 255),
      Math.round(hue2rgb(p, q, h - 1 / 3) * 255)
    ];
  }

  function extractAccent(img) {
    if (!state.props.tintfromcover) {
      state.coverAccent = null;
      updateAccent();
      return;
    }
    try {
      var size = 42;
      var canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, size, size);
      var data = ctx.getImageData(0, 0, size, size).data;
      var sr = 0, sg = 0, sb = 0, sw = 0;
      var vr = 0, vg = 0, vb = 0, vw = 0;
      for (var i = 0; i < data.length; i += 4) {
        var a = data[i + 3] / 255;
        if (a < 0.45) continue;
        var r = data[i], g = data[i + 1], b = data[i + 2];
        var max = Math.max(r, g, b), min = Math.min(r, g, b);
        if (max < 26 || min > 240) continue;
        var sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
        var lum = (max + min) / 510;
        var w = a * (0.2 + sat * 0.8);
        sr += r * w; sg += g * w; sb += b * w; sw += w;
        if (sat > 0.2 && lum > 0.2 && lum < 0.88) {
          var vwgt = a * sat * (1 - Math.abs(lum - 0.52));
          vr += r * vwgt; vg += g * vwgt; vb += b * vwgt; vw += vwgt;
        }
      }
      var rgb = vw > 0.25 ? [vr / vw, vg / vw, vb / vw] : (sw > 0.1 ? [sr / sw, sg / sw, sb / sw] : null);
      if (!rgb) {
        state.coverAccent = null;
        updateAccent();
        return;
      }
      var hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
      if (hsl[1] < 0.13) {
        state.coverAccent = null;
      } else {
        var h = hsl[0];
        var s = clamp(hsl[1] * 1.12, 0.56, 0.86);
        var l = clamp(hsl[2], 0.55, 0.7);
        state.coverAccent = hslToRgb(h, s, l);
      }
      updateAccent();
    } catch (err) {
      state.coverAccent = null;
      updateAccent();
    }
  }

  function updateAccent() {
    var rgb = null;
    var source = 'theme';
    if (state.props.tintfromcover && state.coverAccent) {
      rgb = state.coverAccent;
      source = 'cover';
    } else if (state.props.followtheme && state.themeAccentRgb) {
      rgb = state.themeAccentRgb;
    }
    if (!rgb) {
      rgb = parseColorProp(state.props.accent);
      source = 'manual';
    }
    state.accentRgb = rgb.slice();
    state.accentSource = source;
    document.documentElement.style.setProperty('--accent-rgb', rgb[0] + ', ' + rgb[1] + ', ' + rgb[2]);
  }

  // ---------------------------------------------------------------------------
  // Lyrics
  // ---------------------------------------------------------------------------
  function parseLrc(raw) {
    var lines = [];
    var offset = 0;
    String(raw || '').split(/\r?\n/).forEach(function (original) {
      var line = original.trim();
      if (!line) return;
      var meta = line.match(/^\[(ti|ar|al|by|offset):(.*?)\]$/i);
      if (meta) {
        if (meta[1].toLowerCase() === 'offset') {
          var n = Number(meta[2]);
          if (isFinite(n)) offset = n / 1000;
        }
        return;
      }
      var stamps = line.match(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g);
      if (!stamps) return;
      var text = line.replace(/\[[^\]]*\]/g, '').trim();
      if (!text) return;
      stamps.forEach(function (stamp) {
        var m = stamp.match(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/);
        if (!m) return;
        var min = Number(m[1]);
        var sec = Number(m[2]);
        var frac = 0;
        if (m[3]) frac = Number('0.' + m[3].padEnd(3, '0').slice(0, 3));
        lines.push({ time: min * 60 + sec + frac + offset, text: text });
      });
    });
    lines.sort(function (a, b) { return a.time - b.time; });
    return { lines: lines, offset: offset };
  }

  function setLyricsEmpty(message) {
    state.lyrics = [];
    state.lyricIndex = -1;
    els.lyricsTrack.innerHTML = '';
    els.lyricsTrack.style.transform = 'translate3d(0,0,0)';
    els.lyricsEmpty.hidden = false;
    els.lyricsEmpty.textContent = message || '纯音乐 · INSTRUMENTAL';
  }

  function renderLyrics() {
    els.lyricsEmpty.hidden = true;
    els.lyricsTrack.innerHTML = state.lyrics.map(function (line, i) {
      return '<p class="lyric-line" data-i="' + i + '">' + escapeHtml(line.text) + '</p>';
    }).join('');
    state.lyricIndex = -1;
    syncLyrics(audio.currentTime || 0, true);
    requestAnimationFrame(centerLyricsInstant);
  }

  function loadLyrics(track, token) {
    state.lyricsToken = ++state.lyricsToken;
    state.lyrics = [];
    state.lyricIndex = -1;
    setLyricsEmpty('读取歌词…');
    els.lyricsState.textContent = 'READING';
    api('/api/lyrics/' + encodeURIComponent(track.id), 7000).then(function (data) {
      if (token !== state.trackToken) return;
      if (!data || !data.found || !String(data.raw || '').trim()) {
        setLyricsEmpty(els.wallpaper.classList.contains('hide-lyrics') ? '' : '纯音乐 · 暂无歌词');
        els.lyricsState.textContent = '—';
        return;
      }
      var parsed = parseLrc(data.raw);
      if (!parsed.lines.length) {
        setLyricsEmpty('纯音乐 · 暂无歌词');
        els.lyricsState.textContent = '—';
        return;
      }
      state.lyrics = parsed.lines;
      els.lyricsState.textContent = parsed.lines.length + ' LINES · SYNC';
      renderLyrics();
    }).catch(function () {
      if (token !== state.trackToken) return;
      setLyricsEmpty('无法读取歌词');
      els.lyricsState.textContent = '—';
    });
  }

  function syncLyrics(time, force) {
    if (!state.lyrics.length) return;
    var idx = -1;
    for (var i = 0; i < state.lyrics.length; i++) {
      if (state.lyrics[i].time <= time + 0.12) idx = i;
      else break;
    }
    if (idx === state.lyricIndex && !force) return;
    state.lyricIndex = idx;
    var nodes = els.lyricsTrack.children;
    for (var j = 0; j < nodes.length; j++) {
      nodes[j].classList.toggle('is-active', j === idx);
      nodes[j].classList.toggle('is-past', j < idx);
    }
    centerLyrics(idx);
  }

  function centerLyrics(idx) {
    var nodes = els.lyricsTrack.children;
    if (!nodes.length || idx < 0 || !nodes[idx]) {
      els.lyricsTrack.style.transform = 'translate3d(0,0,0)';
      return;
    }
    var node = nodes[idx];
    var viewportH = els.lyricsViewport.clientHeight || 200;
    var target = node.offsetTop + node.offsetHeight / 2 - viewportH / 2;
    els.lyricsTrack.style.transform = 'translate3d(0,' + (-Math.max(0, target)).toFixed(1) + 'px,0)';
  }

  function centerLyricsInstant() {
    if (!state.lyrics.length) return;
    var current = els.lyricsTrack.style.transition;
    els.lyricsTrack.style.transition = 'none';
    centerLyrics(state.lyricIndex);
    // force style flush, then restore transition
    void els.lyricsTrack.offsetHeight;
    els.lyricsTrack.style.transition = current || '';
  }

  // ---------------------------------------------------------------------------
  // Clock
  // ---------------------------------------------------------------------------
  var clockTimer = null;

  function updateClock() {
    if (!els.clockTime) return;
    var d = new Date();
    var h = d.getHours();
    var m = d.getMinutes();
    var s = d.getSeconds();
    var suffix = '';
    if (!state.props.clock24) {
      suffix = h >= 12 ? ' PM' : ' AM';
      h = h % 12;
      if (h === 0) h = 12;
    }
    els.clockTime.textContent = pad2(h) + ':' + pad2(m) + (state.props.showseconds ? ':' + pad2(s) : '') + suffix;
    var locale = state.locale.indexOf('zh') === 0 ? 'zh-CN' : 'en-US';
    var week;
    try {
      week = new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(d);
    } catch (e) {
      week = '';
    }
    var dateText = d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
    var dateLine = state.locale.indexOf('zh') === 0 ? dateText + ' · ' + week : dateText + ' · ' + week.toUpperCase();
    if (state.nyDisabled) {
      els.clockDate.textContent = dateLine;
      els.clockDate.classList.remove('is-ny');
      return;
    }
    var ny = newYearInfo(d);
    if (ny.kind === 'countdown') {
      els.clockDate.textContent = '距 ' + ny.year + ' · ' + ny.compact;
      els.clockDate.classList.add('is-ny');
    } else if (ny.kind === 'newyear') {
      els.clockDate.textContent = ny.year + ' 新年快乐';
      els.clockDate.classList.add('is-ny');
    } else {
      els.clockDate.textContent = dateLine;
      els.clockDate.classList.remove('is-ny');
    }
    checkNewYearBurst(d);
  }

  // ---------------------------------------------------------------------------
  // New Year easter egg: countdown in the clock line + a card at midnight
  // ---------------------------------------------------------------------------
  function nyCompactLeft(ms) {
    var total = Math.floor(Math.max(0, ms) / 1000);
    var days = Math.floor(total / 86400);
    var hours = Math.floor((total % 86400) / 3600);
    var mins = Math.floor((total % 3600) / 60);
    var secs = total % 60;
    var hms = pad2(hours) + ':' + pad2(mins) + ':' + pad2(secs);
    return days > 0 ? days + '天 ' + hms : hms;
  }

  function newYearInfo(d) {
    var m = d.getMonth();
    var day = d.getDate();
    if (m === 11 && day >= 20) {
      var y = d.getFullYear() + 1;
      var target = new Date(y, 0, 1, 0, 0, 0, 0).getTime();
      return { kind: 'countdown', year: y, at: target, compact: nyCompactLeft(target - d.getTime()) };
    }
    if (m === 0 && day <= 5) return { kind: 'newyear', year: d.getFullYear() };
    return { kind: 'none' };
  }

  function checkNewYearBurst(d) {
    if (state.nyBurstShown) return;
    if (d.getMonth() === 0 && d.getDate() === 1 && d.getHours() === 0 && d.getMinutes() < 5) {
      showNewYearBurst(d.getFullYear());
    }
  }

  function showNewYearBurst(year) {
    if (!els.nyBurst) return;
    state.nyBurstShown = true;
    state.nyYear = year;
    if (els.nyBurstYear) els.nyBurstYear.textContent = String(year);
    els.nyBurst.hidden = false;
    els.nyBurst.classList.remove('is-on');
    void els.nyBurst.offsetWidth;
    els.nyBurst.classList.add('is-on');
    clearTimeout(state.nyTimer);
    state.nyTimer = setTimeout(function () { hideNewYearBurst(); }, 14000);
  }

  function hideNewYearBurst() {
    clearTimeout(state.nyTimer);
    state.nyTimer = null;
    state.nyYear = null;
    if (!els.nyBurst) return;
    els.nyBurst.classList.remove('is-on');
    els.nyBurst.hidden = true;
  }

  function startClock() {
    updateClock();
    clearInterval(clockTimer);
    clockTimer = setInterval(function () {
      if (!state.enginePaused) updateClock();
    }, 500);
  }

  // ---------------------------------------------------------------------------
  // Overlay / signal / toast
  // ---------------------------------------------------------------------------
  function setSignal(kind, text) {
    els.signal.dataset.state = kind;
    els.signalText.textContent = text || (kind === 'online' ? 'ONLINE' : kind === 'offline' ? 'OFFLINE' : 'LINKING');
  }

  function showOverlay(eyebrow, title, text, buttonLabel) {
    els.overlayEyebrow.textContent = eyebrow;
    els.overlayTitle.textContent = title;
    els.overlayText.textContent = text;
    els.overlayBtn.hidden = !buttonLabel;
    if (buttonLabel) els.overlayBtn.textContent = buttonLabel;
    els.overlay.hidden = false;
    els.wallpaper.dataset.state = 'overlay';
  }

  function hideOverlay() {
    els.overlay.hidden = true;
    els.wallpaper.dataset.state = 'ready';
  }

  function showOffline() {
    setSignal('offline', 'OFFLINE');
    var base = normalizeServer().replace(/^https?:\/\//i, '');
    els.footerState.textContent = 'OFFLINE · ' + base;
    showOverlay(
      'EFMD LINK',
      '等待 EFMD 服务',
      '无法连接 ' + normalizeServer() + '。请确认电脑上的 EFMD 服务正在运行；壁纸会每 5 秒自动重连。',
      ''
    );
  }

  function showEmptyLibrary(reason) {
    setSignal('offline', 'EMPTY');
    var folder = String(state.props.folder || '').trim();
    var text = reason || (folder
      ? '没有在 EFMD 中找到匹配「' + folder + '」的音乐文件夹。修改属性里的文件夹名称后会自动重试。'
      : 'EFMD 媒体库里还没有可播放的音乐。放入音频并扫描后，壁纸会自动重试。');
    els.footerState.textContent = 'NO MUSIC · ' + normalizeServer().replace(/^https?:\/\//i, '');
    showOverlay('EFMD LIBRARY', '没有可播放的音乐', text, '');
  }

  function showStartOverlay() {
    showOverlay('AUDIO PLAYBACK', '点击开始播放', 'Wallpaper Engine / 浏览器暂停了自动播放，点击任意位置即可继续播放 EFMD 音乐。', '开始播放');
  }

  var toastTimer = null;
  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, 2800);
  }

  function resumeFromGesture() {
    if (actx && actx.state === 'suspended') actx.resume().catch(function () {});
    hideOverlay();
    if (state.mode === 'shared') {
      syncSharedAudio(true);
      return;
    }
    if (state.track && audio.paused && !audio.ended) {
      audio.play().catch(function (err) {
        console.warn('[EFMD Wallpaper] play after gesture failed', err);
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Wallpaper Engine audio listener (system audio fallback)
  // ---------------------------------------------------------------------------
  var viz = {
    ctx: null,
    w: 0,
    h: 0,
    dpr: 1,
    values: new Float32Array(BAR_COUNT),
    target: new Float32Array(BAR_COUNT),
    peaks: new Float32Array(BAR_COUNT),
    weData: null,
    weAt: 0,
    source: 'idle',
    lastPaint: 0,
    paintDt: 0
  };

  if (typeof window.wallpaperRegisterAudioListener === 'function') {
    try {
      window.wallpaperRegisterAudioListener(function (audioArray) {
        if (!audioArray || !audioArray.length) return;
        var src = Array.prototype.slice.call(audioArray).map(Number);
        var max = 0;
        for (var i = 0; i < src.length; i++) if (isFinite(src[i]) && src[i] > max) max = src[i];
        if (max > 2.5) {
          for (var j = 0; j < src.length; j++) src[j] = src[j] / 255;
        }
        var out = new Float32Array(BAR_COUNT);
        for (var k = 0; k < BAR_COUNT; k++) {
          var f = (k / (BAR_COUNT - 1)) * (src.length - 1);
          var a = Math.floor(f), b = Math.min(src.length - 1, a + 1);
          var v = (src[a] || 0) * (1 - (f - a)) + (src[b] || 0) * (f - a);
          out[k] = clamp(isFinite(v) ? v : 0, 0, 1);
        }
        viz.weData = out;
        viz.weAt = performance.now();
      });
    } catch (err) {
      console.warn('[EFMD Wallpaper] audio listener registration failed', err);
    }
  }

  // ---------------------------------------------------------------------------
  // Dust particles
  // ---------------------------------------------------------------------------
  var dust = { ctx: null, w: 0, h: 0, dpr: 1, particles: [], lastDraw: 0 };

  function setupDust() {
    if (!els.dust) return;
    dust.ctx = els.dust.getContext('2d');
    resizeDust();
    window.addEventListener('resize', resizeDust);
  }

  function resizeDust() {
    if (!dust.ctx) return;
    dust.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    dust.w = window.innerWidth;
    dust.h = window.innerHeight;
    els.dust.width = Math.max(1, Math.round(dust.w * dust.dpr));
    els.dust.height = Math.max(1, Math.round(dust.h * dust.dpr));
    dust.ctx.setTransform(dust.dpr, 0, 0, dust.dpr, 0, 0);
    var count = clamp(Math.round((dust.w * dust.h) / 46000), 18, 64);
    if (dust.particles.length !== count) {
      dust.particles = [];
      for (var i = 0; i < count; i++) {
        dust.particles.push({
          x: Math.random() * dust.w,
          y: Math.random() * dust.h,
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
    if (!dust.ctx) return;
    if (now - dust.lastDraw < 32) return;
    dust.lastDraw = now;
    var ctx = dust.ctx;
    ctx.clearRect(0, 0, dust.w, dust.h);
    if (!state.props.particles) return;
    var rgb = state.accentRgb || DEFAULT_THEME_ACCENT;
    var base = 'rgba(243,239,228,';
    var accent = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',';
    for (var i = 0; i < dust.particles.length; i++) {
      var p = dust.particles[i];
      p.y += p.vy * dt;
      p.x += Math.sin(now * 0.00035 + p.phase) * p.drift * dt;
      if (p.y < -8) {
        p.y = dust.h + 8;
        p.x = Math.random() * dust.w;
      }
      if (p.x < -8) p.x = dust.w + 8;
      else if (p.x > dust.w + 8) p.x = -8;
      ctx.beginPath();
      ctx.fillStyle = (p.accent ? accent : base) + p.alpha.toFixed(3) + ')';
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ---------------------------------------------------------------------------
  // Spectrum visualizer
  // ---------------------------------------------------------------------------
  function setupViz() {
    viz.ctx = els.viz.getContext('2d');
    resizeViz();
    window.addEventListener('resize', resizeViz);
  }

  function resizeViz() {
    if (!viz.ctx) return;
    var rect = els.viz.getBoundingClientRect();
    viz.w = Math.max(1, rect.width);
    viz.h = Math.max(1, rect.height);
    viz.dpr = Math.min(2, window.devicePixelRatio || 1);
    els.viz.width = Math.max(1, Math.round(viz.w * viz.dpr));
    els.viz.height = Math.max(1, Math.round(viz.h * viz.dpr));
    viz.ctx.setTransform(viz.dpr, 0, 0, viz.dpr, 0, 0);
  }

  function computeSpectrum(now) {
    var target = viz.target;
    var used = false;
    if (analyser && freqData && actx && actx.state === 'running' && !audio.paused) {
      analyser.getByteFrequencyData(freqData);
      var energy = 0;
      for (var e = 0; e < freqData.length; e++) energy += freqData[e];
      if (energy > 0) {
        var maxBin = Math.floor(freqData.length * 0.72);
        for (var i = 0; i < BAR_COUNT; i++) {
          var t0 = i / BAR_COUNT, t1 = (i + 1) / BAR_COUNT;
          var lo = Math.floor(Math.pow(t0, 1.62) * maxBin);
          var hi = Math.max(lo + 1, Math.floor(Math.pow(t1, 1.62) * maxBin));
          var sum = 0, n = 0;
          for (var b = lo; b < hi && b < freqData.length; b++) {
            sum += freqData[b];
            n++;
          }
          var norm = (sum / Math.max(1, n)) / 255;
          target[i] = clamp(Math.pow(norm, 0.82) * 1.1, 0, 1);
        }
        used = true;
        viz.source = 'own';
      }
    }
    if (!used && viz.weData && now - viz.weAt < 800) {
      for (var k = 0; k < BAR_COUNT; k++) {
        target[k] = clamp(Math.pow(viz.weData[k], 0.86) * 1.04, 0, 1);
      }
      used = true;
      viz.source = 'we';
    }
    if (!used) {
      for (var m = 0; m < BAR_COUNT; m++) {
        target[m] = 0.035 + 0.032 * (0.5 + 0.5 * Math.sin(now * 0.0013 + m * 0.42)) + 0.012 * Math.sin(now * 0.0007 + m * 0.19);
      }
      viz.source = 'idle';
    }
  }

  function drawRoundedBar(ctx, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    if (radius <= 0.4) {
      ctx.fillRect(x, y, w, h);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    ctx.fill();
  }

  function drawViz(now, dt) {
    if (!viz.ctx) return;
    var ctx = viz.ctx;
    var w = viz.w, h = viz.h;
    ctx.clearRect(0, 0, w, h);
    if (!state.props.showviz) return;

    computeSpectrum(now);
    var smoothIn = 1 - Math.pow(0.0008, dt);
    var smoothOut = 1 - Math.pow(0.05, dt);
    for (var i = 0; i < BAR_COUNT; i++) {
      var t = viz.target[i];
      var v = viz.values[i];
      v += (t - v) * (t > v ? Math.min(1, smoothIn * 2.2) : Math.min(1, smoothOut * 1.6));
      viz.values[i] = v;
      if (v > viz.peaks[i]) viz.peaks[i] = v;
      else viz.peaks[i] = Math.max(0, viz.peaks[i] - dt * 0.22);
    }

    var rgb = state.accentRgb || DEFAULT_THEME_ACCENT;
    var accent = rgb[0] + ',' + rgb[1] + ',' + rgb[2];
    var ink = (state.inkRgb || [22, 22, 22]).join(',');

    if (state.props.vizstyle === 'wave') {
      drawWaveViz(ctx, w, h, accent, now);
      return;
    }

    var gap = Math.max(2, w * 0.006);
    var barW = Math.max(2, (w - gap * (BAR_COUNT - 1)) / BAR_COUNT);
    var baseline = h - 1;
    // Flat accent blocks, no glow/gradient: the spectrum belongs to the same
    // paper-and-ink visual grammar as the rest of EFMD.
    ctx.fillStyle = 'rgba(' + accent + ',0.92)';
    for (var b = 0; b < BAR_COUNT; b++) {
      var value = viz.values[b];
      var barH = Math.max(2, value * (h - 5));
      var x = b * (barW + gap);
      ctx.fillRect(x, baseline - barH, barW, barH);
    }
    ctx.fillStyle = 'rgba(' + ink + ',0.72)';
    for (var p = 0; p < BAR_COUNT; p++) {
      var peakH = Math.max(2, viz.peaks[p] * (h - 5));
      var px = p * (barW + gap);
      ctx.fillRect(px, baseline - peakH - 3, barW, 1.5);
    }
    ctx.fillStyle = 'rgba(' + ink + ',0.22)';
    ctx.fillRect(0, h - 1, w, 1);
  }

  function drawWaveViz(ctx, w, h, accent, now) {
    var points = 120;
    var values = new Float32Array(points);
    var mid = h * 0.5;
    var haveOwn = analyser && timeFloat && actx && actx.state === 'running' && !audio.paused;
    if (haveOwn) {
      analyser.getFloatTimeDomainData(timeFloat);
      var peak = 0, energy = 0;
      for (var e = 0; e < timeFloat.length; e++) {
        var a = Math.abs(timeFloat[e]);
        if (a > peak) peak = a;
        energy += a;
      }
      if (peak > 0.0005 && energy / timeFloat.length > 0.0005) {
        // Normalise each short window to its own peak so quiet passages and the
        // default 35% volume still render as a readable waveform.
        for (var i = 0; i < points; i++) {
          var idx = Math.min(timeFloat.length - 1, Math.floor((i / (points - 1)) * (timeFloat.length - 1)));
          values[i] = Math.tanh((timeFloat[idx] / peak) * 1.15);
        }
      } else {
        for (var j = 0; j < points; j++) values[j] = 0.14 * Math.sin((j / points) * Math.PI * 6 + now * 0.002);
      }
    } else {
      // Synthesize an envelope from the frequency bars (or Wallpaper Engine audio levels).
      for (var k = 0; k < points; k++) {
        var phase = k / (points - 1);
        var barIdx = Math.min(BAR_COUNT - 1, Math.floor(phase * BAR_COUNT));
        var env = viz.values[barIdx];
        values[k] = Math.sin(phase * Math.PI * 10 + now * 0.0018) * Math.min(1, env * 1.8) * 0.9;
      }
    }

    var maxAmp = Math.max(6, (h * 0.44));
    var ink = (state.inkRgb || [22, 22, 22]).join(',');
    ctx.save();
    ctx.lineWidth = 2;
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(' + accent + ',0.96)';
    ctx.shadowBlur = 0;

    function trace(offset) {
      ctx.beginPath();
      for (var p = 0; p < points; p++) {
        var x = (p / (points - 1)) * w;
        var y = mid + clamp(values[p], -1, 1) * maxAmp * offset;
        if (p === 0) ctx.moveTo(x, y);
        else {
          var prevX = ((p - 1) / (points - 1)) * w;
          var prevY = mid + clamp(values[p - 1], -1, 1) * maxAmp * offset;
          var cx = (prevX + x) / 2;
          ctx.quadraticCurveTo(prevX, prevY, cx, (prevY + y) / 2);
        }
      }
      var lastX = w, lastY = mid + clamp(values[points - 1], -1, 1) * maxAmp * offset;
      ctx.lineTo(lastX, lastY);
    }

    trace(1);
    ctx.stroke();

    // Flat fill under the waveform.
    ctx.shadowBlur = 0;
    trace(1);
    ctx.lineTo(w, mid);
    ctx.lineTo(0, mid);
    ctx.closePath();
    ctx.fillStyle = 'rgba(' + accent + ',0.1)';
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = 'rgba(' + ink + ',0.22)';
    ctx.fillRect(0, mid - 0.5, w, 1);
  }

  function updateBass() {
    var bass = 0;
    for (var i = 0; i < 6; i++) bass += viz.values[i];
    bass = clamp((bass / 6) * 1.35, 0, 1);
    document.documentElement.style.setProperty('--bass', bass.toFixed(3));
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------
  var lastFrame = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    if (state.enginePaused) {
      lastFrame = now;
      return;
    }
    var dt = Math.min(0.08, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;

    if (state.mode === 'shared') {
      updateSharedProgress(now);
      if (!state.shared.lastSyncCheck || now - state.shared.lastSyncCheck > 500) {
        state.shared.lastSyncCheck = now;
        syncSharedAudio(false);
      }
    } else {
      updateProgressUI();
    }

    var minDelta = state.fpsLimit > 0 ? 1000 / state.fpsLimit : 0;
    viz.paintDt += dt;
    if (now - viz.lastPaint >= minDelta) {
      var paintDt = Math.min(0.2, viz.paintDt);
      viz.paintDt = 0;
      viz.lastPaint = now;
      drawDust(now, paintDt);
      drawViz(now, paintDt);
      updateBass();
    }
  }

  function applyGeneralProperties(props) {
    if (!props) return;
    if (props.language) state.locale = String(props.language).toLowerCase();
    if (props.fps !== undefined) {
      var fps = Number(props.fps);
      state.fpsLimit = isFinite(fps) && fps > 0 ? fps : 0;
    }
    updateClock();
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------
  function wireEvents() {
    window.addEventListener('efmd:wallpaper-props', function (event) {
      applyProps(event.detail, false);
    });
    window.addEventListener('efmd:wallpaper-general', function (event) {
      applyGeneralProperties(event.detail || {});
    });
    window.addEventListener('efmd:wallpaper-paused', function (event) {
      state.enginePaused = Boolean(event.detail);
      if (!state.enginePaused) lastFrame = performance.now();
    });

    els.overlay.addEventListener('click', function () {
      if (!els.overlayBtn.hidden || els.overlayTitle.textContent === '点击开始播放') resumeFromGesture();
    });
    els.overlayBtn.addEventListener('click', function (event) {
      event.stopPropagation();
      resumeFromGesture();
    });

    window.addEventListener('keydown', function (event) {
      if (state.mode === 'shared') return;
      if (!state.playlist.length) return;
      if (event.code === 'ArrowRight') playTrack(nextIndex());
      else if (event.code === 'ArrowLeft') playTrack(prevIndex());
      else if (event.code === 'Space') {
        event.preventDefault();
        if (audio.paused) resumeFromGesture();
        else audio.pause();
      }
    });

    window.addEventListener('resize', function () {
      requestAnimationFrame(function () {
        resizeViz();
        if (state.mode === 'shared') {
          updateSharedProgress(performance.now());
          syncLyrics(sharedTargetMs() / 1000, true);
        } else {
          updateProgressUI();
          syncLyrics(audio.currentTime || 0, true);
        }
        centerLyricsInstant();
      });
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      lastFrame = performance.now();
    });
  }

  // ---------------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------------
  function init() {
    setupDust();
    setupViz();
    wireEvents();
    startClock();

    var initialRaw = Object.assign({}, queryOverrides(), normalizeProps(window.__efmdWallpaperProps || {}));
    applyProps(initialRaw, true);
    if (window.__efmdWallpaperGeneral) applyGeneralProperties(window.__efmdWallpaperGeneral);
    if (window.__efmdWallpaperPaused) state.enginePaused = true;

    try {
      var params = new URLSearchParams(window.location.search);
      if (params.get('ensemble') === '0') state.shared.enabled = false;
      var nyFlag = String(params.get('newyear') || '').toLowerCase();
      if (nyFlag === '0' || nyFlag === 'off') state.nyDisabled = true;
      else if (nyFlag === 'burst') {
        var nyNow = new Date();
        showNewYearBurst(nyNow.getMonth() === 11 ? nyNow.getFullYear() + 1 : nyNow.getFullYear());
      }
      if (state.nyDisabled && els.clockDate) els.clockDate.classList.remove('is-ny');
    } catch (e) {}

    requestAnimationFrame(frame);
    loadActiveTheme();
    setInterval(loadActiveTheme, 30000);
    // Wallpaper Engine delivers user properties right after load; wait a tick
    // so a custom server URL is applied before the first fetch.
    setTimeout(startPlaylist, 160);
    // Wait for Wallpaper Engine's property payload before opening the SSE
    // stream (900ms fallback for plain browser / query-only opens).  Otherwise
    // a fresh page first connects to the default
    // 127.0.0.1 room while the user's room lives on another LAN server, then
    // has to tear the stream down and reconnect when `serverurl` arrives.
    // If properties arrive later, applyProps() still reconnects immediately.
    setTimeout(function () {
      if (state.shared.enabled && !state.shared.eventSource && !state.shared.fallbackTimer) {
        connectEnsembleSync();
      }
    }, 900);

    window.EFMD_WALLPAPER = {
      get state() {
        return {
          ready: state.playlist.length > 0,
          playing: !audio.paused && !audio.ended,
          time: audio.currentTime,
          duration: isFinite(audio.duration) ? audio.duration : (state.track ? Number(state.track.duration) || 0 : 0),
          mode: state.mode,
          sharedActive: Boolean(state.shared.snapshot && state.shared.snapshot.active),
          sharedRevision: state.shared.revision,
          sharedQueue: state.shared.snapshot && Array.isArray(state.shared.snapshot.queue) ? state.shared.snapshot.queue.length : 0,
          sharedTargetMs: state.mode === 'shared' ? sharedTargetMs() : 0,
          index: state.index,
          count: state.playlist.length,
          track: state.track ? state.track.name : null,
          artist: state.track ? state.track.artist : null,
          lyricIndex: state.lyricIndex,
          lyricLines: state.lyrics.length,
          clockDate: els.clockDate ? els.clockDate.textContent : '',
          newyearPreview: state.nyYear,
          newyearBurst: Boolean(els.nyBurst && !els.nyBurst.hidden),
          vizSource: viz.source,
          accent: document.documentElement.style.getPropertyValue('--accent-rgb').trim(),
          accentSource: state.accentSource,
          themeId: state.themeId,
          themeLoaded: state.themeLoaded,
          themeAccent: state.themeAccentRgb.join(', '),
          paper: getComputedStyle(document.documentElement).getPropertyValue('--wp-paper').trim(),
          ink: getComputedStyle(document.documentElement).getPropertyValue('--wp-ink').trim(),
          props: Object.assign({}, state.props)
        };
      },
      next: function () { playTrack(nextIndex()); },
      prev: function () { playTrack(prevIndex()); },
      playAt: function (index) { playTrack(Number(index) || 0); },
      refresh: function () { restartFromScratch(); },
      newyearBurst: function (year) { showNewYearBurst(Number(year) || (new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear())); },
      hideNewyearBurst: hideNewYearBurst,
      seek: function (seconds) {
        if (isFinite(Number(seconds))) {
          try { audio.currentTime = Math.max(0, Number(seconds)); } catch (e) {}
        }
      },
      debug: function () {
        var out = { vizSource: viz.source, ctxState: actx ? actx.state : 'none', hasAnalyser: Boolean(analyser), values: Array.prototype.slice.call(viz.values).map(function (v) { return Math.round(v * 100) / 100; }) };
        try {
          if (analyser && timeFloat) {
            analyser.getFloatTimeDomainData(timeFloat);
            var mn = 1, mx = -1, dev = 0;
            for (var i = 0; i < timeFloat.length; i++) {
              mn = Math.min(mn, timeFloat[i]);
              mx = Math.max(mx, timeFloat[i]);
              dev += Math.abs(timeFloat[i]);
            }
            out.time = { min: Math.round(mn * 1000) / 1000, max: Math.round(mx * 1000) / 1000, avgAbs: Math.round(dev / timeFloat.length * 10000) / 10000 };
          }
          if (analyser && freqData) {
            analyser.getByteFrequencyData(freqData);
            var fm = 0;
            for (var j = 0; j < freqData.length; j++) fm = Math.max(fm, freqData[j]);
            out.freqMax = fm;
          }
        } catch (e) { out.error = String(e); }
        return out;
      }
    };
  }

  init();
})();
