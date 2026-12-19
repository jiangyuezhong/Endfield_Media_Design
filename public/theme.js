/**
 * EFMD theme runtime.
 *
 * `window.__EFMD_THEME__` is set synchronously by /api/theme/boot.js (tokens,
 * fonts, css links and layout data-attributes already applied before paint).
 * This module exposes `window.EFMDTheme` — the public API used by themes,
 * plugins and app code — and loads the theme's JavaScript files.
 *
 * API (always available, even with the default theme):
 *   EFMDTheme.active            boolean
 *   EFMDTheme.id / manifest     active theme id / manifest (null by default)
 *   EFMDTheme.colors()          resolved palette + fonts (+ mode, themeId)
 *   EFMDTheme.cssVar(name)      read a CSS custom property
 *   EFMDTheme.on(event, fn)     events: ready, route, track, time, play, pause, themechange, colors
 *   EFMDTheme.off / emit / once
 */
(() => {
  const manifest = window.__EFMD_THEME__ || null;
  const root = document.documentElement;
  const effectsEnabled = root.dataset.efEffects !== 'off';
  const listeners = new Map();

  function readColors() {
    const root = document.documentElement;
    const css = getComputedStyle(root);
    const v = (name) => css.getPropertyValue(name).trim();
    return {
      themeId: manifest ? manifest.id : null,
      mode: root.dataset.theme || (css.colorScheme === 'dark' ? 'dark' : 'light'),
      bg: v('--ef-paper'),
      panel: v('--ef-panel'),
      ink: v('--ef-ink'),
      ink2: v('--ef-ink-2'),
      rule: v('--ef-rule'),
      chip: v('--ef-chip'),
      accent: v('--ef-signal'),
      onAccent: v('--ef-on-signal'),
      danger: v('--ef-danger'),
      tagBg: v('--ef-tag-bg'),
      tagFg: v('--ef-tag-fg'),
      tri: [v('--ef-tri-a'), v('--ef-tri-b'), v('--ef-tri-c')],
      fontUi: v('--ef-font-ui'),
      fontText: v('--ef-font-text'),
      fontMono: v('--ef-font-mono'),
      radius: v('--theme-radius') || v('--ef-cut'),
    };
  }

  const api = {
    active: Boolean(manifest),
    id: manifest ? manifest.id : null,
    manifest,
    effects: effectsEnabled,
    version: manifest ? manifest.version : null,
    colors: readColors,
    cssVar(name) {
      return getComputedStyle(document.documentElement).getPropertyValue(String(name || '')).trim();
    },
    setVar(name, value) {
      const key = String(name || '');
      if (!/^--[a-z0-9-]{1,64}$/i.test(key)) return;
      document.documentElement.style.setProperty(key, String(value ?? ''));
      api.emit('colors', readColors());
    },
    on(event, handler) {
      if (typeof handler !== 'function') return () => {};
      const key = String(event || 'message');
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(handler);
      return () => api.off(key, handler);
    },
    once(event, handler) {
      const off = api.on(event, (detail) => {
        off();
        handler(detail);
      });
      return off;
    },
    off(event, handler) {
      const set = listeners.get(String(event || 'message'));
      if (set) set.delete(handler);
    },
    emit(event, detail) {
      const set = listeners.get(String(event || 'message'));
      if (!set) return;
      for (const handler of [...set]) {
        try {
          handler(detail, api);
        } catch (error) {
          console.warn(`[theme${manifest ? ':' + manifest.id : ''}] listener for "${event}" failed:`, error);
        }
      }
    },
    reload() {
      location.reload();
    },
    setEffects(enabled) {
      try { localStorage.setItem('efmdThemeEffects', enabled ? 'on' : 'off'); } catch {}
      location.reload();
    },
  };
  window.EFMDTheme = api;

  // Re-broadcast palette when the day/night toggle or accent changes the CSS vars.
  let lastMode = root.dataset.theme || '';
  const observer = new MutationObserver(() => {
    const mode = root.dataset.theme || '';
    if (mode !== lastMode) {
      lastMode = mode;
      api.emit('themechange', { mode, colors: readColors(), theme: manifest });
    }
  });
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-ef-theme'] });

  // Media events so theme scripts can build custom lyrics / visualizers without touching app internals.
  const attachAudio = () => {
    const audio = document.getElementById('audio');
    if (!audio) return;
    audio.addEventListener('timeupdate', () => api.emit('time', { currentTime: audio.currentTime, duration: audio.duration || 0 }));
    audio.addEventListener('play', () => api.emit('play', { currentTime: audio.currentTime }));
    audio.addEventListener('pause', () => api.emit('pause', { currentTime: audio.currentTime }));
    audio.addEventListener('ended', () => api.emit('ended', {}));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attachAudio, { once: true });
  else attachAudio();

  // Optional video background layer (behind body::before overlay).
  if (effectsEnabled && manifest && manifest.background && manifest.background.videoUrl) {
    const video = document.createElement('video');
    video.id = 'ef-theme-bg-video';
    video.src = manifest.background.videoUrl;
    video.autoplay = true;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.setAttribute('aria-hidden', 'true');
    (document.body || document.documentElement).prepend(video);
    video.play?.().catch(() => {});
  }

  const loadScript = (src) =>
    new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.dataset.efThemeScript = manifest ? manifest.id : '';
      script.onload = () => resolve(true);
      script.onerror = () => {
        console.warn('[theme] failed to load script', src);
        resolve(false);
      };
      (document.body || document.head || document.documentElement).appendChild(script);
    });

  (async () => {
    if (manifest && effectsEnabled) {
      try {
        for (const url of manifest.jsUrls || []) await loadScript(url);
        if (manifest.customJs && manifest.customJs.trim()) {
          const script = document.createElement('script');
          script.dataset.efThemeScript = manifest.id;
          script.textContent = manifest.customJs;
          (document.body || document.head).appendChild(script);
        }
      } catch (error) {
        console.warn('[theme] script bootstrap failed', error);
      }
    }
    api.emit('ready', { theme: manifest, api });
    window.dispatchEvent(new CustomEvent('efmd:theme-ready', { detail: { theme: manifest } }));
    api.emit('colors', readColors());
  })();
})();
