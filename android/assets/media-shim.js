/* Client-side fallback media bridge for older EFMD server pages.
 * Newer servers ship the same logic in public/app.js (window.EFMDMedia).
 * This shim only installs when the page has no native media bridge yet. */
(function () {
  if (window.EFMDMedia) return;
  var bridge = window.EFMD;
  if (!bridge || typeof bridge.updateMediaState !== 'function') return;
  var audio = document.getElementById('audio');
  if (!audio) return;

  var lastKey = '';
  var lastSent = 0;
  var timer = null;

  function text(id) {
    var el = document.getElementById(id);
    return el ? String(el.textContent || '').trim() : '';
  }
  function intFromText(value) {
    var m = String(value || '').match(/(\d+):(\d+)/);
    return m ? (Number(m[1]) * 60 + Number(m[2])) * 1000 : 0;
  }
  function payload() {
    var player = document.getElementById('player');
    var title = text('player-title');
    if (player && player.hidden) return null;
    if (!title && audio.paused && !audio.currentSrc) return null;
    var art = document.getElementById('player-art');
    var artUrl = '';
    try { artUrl = art ? (art.currentSrc || art.src || '') : ''; } catch (e) {}
    var duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : intFromText(text('p-dur'));
    var position = (Number.isFinite(audio.currentTime) ? audio.currentTime : 0) * 1000;
    return {
      id: title + '|' + text('player-artist') + '|' + artUrl,
      title: title || '未知曲目',
      artist: text('player-artist') || '未标注作者',
      album: '',
      artUrl: artUrl,
      durationMs: Math.round(duration || 0),
      positionMs: Math.round(position || 0),
      playing: !audio.paused && !audio.ended,
      index: 0,
      count: 0
    };
  }
  function send(force) {
    var p = payload();
    if (!p) {
      if (lastKey) {
        lastKey = '';
        try { if (typeof bridge.mediaStop === 'function') bridge.mediaStop(); } catch (e) {}
      }
      return null;
    }
    var now = Date.now();
    var key = [p.id, p.title, p.artist, p.artUrl, p.durationMs, p.playing].join('|');
    if (!force && key === lastKey && now - lastSent < 1000) return p;
    lastKey = key;
    lastSent = now;
    try { bridge.updateMediaState(JSON.stringify(p)); } catch (e) {}
    return p;
  }
  function schedule() {
    if (timer) return;
    timer = setTimeout(function () { timer = null; send(false); }, 120);
  }
  function click(id) {
    var el = document.getElementById(id);
    if (el && typeof el.click === 'function') el.click();
  }

  window.EFMDMedia = {
    __efmdShim: true,
    command: function (action, value) {
      var name = String(action || '');
      if (name === 'play') {
        if (audio.paused) { var p = audio.play(); if (p && p.catch) p.catch(function () {}); }
      } else if (name === 'pause') {
        if (!audio.paused) audio.pause();
      } else if (name === 'toggle') {
        click('p-play');
      } else if (name === 'next') {
        click('p-next');
      } else if (name === 'prev' || name === 'previous') {
        click('p-prev');
      } else if (name === 'seek') {
        var seconds = Number(value);
        if (Number.isFinite(seconds)) {
          var max = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : seconds;
          audio.currentTime = Math.max(0, Math.min(max, seconds));
          send(true);
        }
      } else if (name === 'stop') {
        var close = document.getElementById('p-close');
        if (close) close.click();
        else { audio.pause(); audio.currentTime = 0; send(true); }
      }
      return true;
    },
    sync: function () { return send(true); }
  };

  ['play', 'playing', 'pause', 'ended', 'loadedmetadata', 'durationchange', 'seeked'].forEach(function (name) {
    audio.addEventListener(name, function () { send(true); });
  });
  audio.addEventListener('timeupdate', schedule);

  function observeElement(id) {
    var el = document.getElementById(id);
    if (!el || !window.MutationObserver) return;
    try {
      new MutationObserver(function () { send(true); }).observe(el, {
        attributes: true, attributeFilter: ['src', 'class', 'hidden'], characterData: true, childList: true, subtree: true
      });
    } catch (e) {}
  }
  observeElement('player-title');
  observeElement('player-artist');
  observeElement('player-art');
  observeElement('player');

  document.addEventListener('visibilitychange', function () { send(true); });
  window.addEventListener('pagehide', function () {
    try { if (typeof bridge.mediaStop === 'function') bridge.mediaStop(); } catch (e) {}
  });
  // In case the player already has a track when the page finishes loading.
  send(true);
})();
