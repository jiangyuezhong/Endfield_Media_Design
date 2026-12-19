/* 星环终端 · ORBITAL LINK — theme-owned runtime
   Demonstrates the JS ceiling: Canvas starfield, pointer glow, live HUD,
   API-powered telemetry, route-aware DOM decoration.  Skipped entirely when
   "关闭主题特效" / prefers-reduced-motion is active. */
(() => {
  const api = window.EFMDTheme;
  if (!api) return;
  window.__ORBITAL_LINK_THEME__ = { id: api.id, ready: true };

  const root = document.documentElement;
  const body = document.body || root;
  const out = { stars: 0, hud: null, console: null };

  /* ---------- Canvas starfield + pointer glow ---------- */
  const canvas = document.createElement('canvas');
  canvas.id = 'ol-starfield';
  canvas.setAttribute('aria-hidden', 'true');
  body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let dpr = 1;
  let stars = [];
  let shooting = [];
  let last = 0;
  let raf = 0;

  const rand = (min, max) => min + Math.random() * (max - min);
  const makeStar = () => ({
    x: rand(0, width), y: rand(0, height), r: rand(0.35, 1.65),
    z: rand(0.25, 1), tw: rand(0.5, 2.2), phase: rand(0, Math.PI * 2),
    color: Math.random() < 0.1 ? 'pink' : Math.random() < 0.16 ? 'cyan' : 'white',
  });

  const resize = () => {
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.max(70, Math.min(260, Math.round((width * height) / 7600)));
    stars = Array.from({ length: count }, makeStar);
    out.stars = count;
  };
  resize();
  window.addEventListener('resize', resize);

  const draw = (now) => {
    raf = requestAnimationFrame(draw);
    if (document.hidden || !ctx) return;
    if (now - last < 33) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    ctx.clearRect(0, 0, width, height);
    for (const star of stars) {
      star.y += (1.2 + star.z * 3.4) * dt;
      star.x += (star.z - 0.5) * 1.6 * dt;
      star.phase += dt * star.tw;
      if (star.y > height + 3) { star.y = -3; star.x = rand(0, width); }
      if (star.x < -3) star.x = width + 3;
      if (star.x > width + 3) star.x = -3;
      const alpha = 0.22 + 0.58 * (0.5 + 0.5 * Math.sin(star.phase));
      ctx.globalAlpha = alpha * (0.4 + star.z * 0.6);
      ctx.fillStyle = star.color === 'cyan' ? '#36e6ff' : star.color === 'pink' ? '#ff6ab2' : '#e6f8ff';
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r * star.z, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (Math.random() < 0.004 && shooting.length < 2) shooting.push({ x: rand(width * 0.15, width * 0.9), y: rand(0, height * 0.35), len: rand(70, 170), life: 1 });
    for (const streak of shooting) {
      streak.x -= 320 * dt;
      streak.y += 210 * dt;
      streak.life -= 1.45 * dt;
      ctx.globalAlpha = Math.max(0, streak.life) * 0.85;
      ctx.strokeStyle = '#9ff5ff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(streak.x, streak.y);
      ctx.lineTo(streak.x + streak.len, streak.y - streak.len * 0.66);
      ctx.stroke();
    }
    shooting = shooting.filter((s) => s.life > 0);
    ctx.globalAlpha = 1;
  };
  raf = requestAnimationFrame(draw);

  const glow = document.createElement('div');
  glow.id = 'ol-glow';
  glow.setAttribute('aria-hidden', 'true');
  body.appendChild(glow);
  let pointerX = window.innerWidth * 0.72;
  let pointerY = window.innerHeight * 0.28;
  if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    window.addEventListener('pointermove', (event) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      glow.style.left = `${pointerX}px`;
      glow.style.top = `${pointerY}px`;
    }, { passive: true });
  }
  glow.style.left = `${pointerX}px`;
  glow.style.top = `${pointerY}px`;

  /* ---------- fixed HUD ---------- */
  const hud = document.createElement('div');
  hud.id = 'ol-hud';
  hud.setAttribute('aria-hidden', 'true');
  const timeLine = document.createElement('b');
  const dateLine = document.createElement('span');
  const nodeLine = document.createElement('span');
  hud.append(timeLine, dateLine, nodeLine);
  body.appendChild(hud);
  out.hud = hud;
  const pad = (n) => String(n).padStart(2, '0');
  const tick = () => {
    const now = new Date();
    timeLine.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())} // LOCAL`;
    dateLine.textContent = `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())} · UTC+8`;
    nodeLine.textContent = `NODE EFMD-LOCAL · ${location.pathname === '/' ? 'LIBRARY' : location.pathname.replace(/^\//, '').toUpperCase().slice(0, 18) || 'ROOT'}`;
  };
  tick();
  window.setInterval(tick, 1000);

  /* ---------- API telemetry inside the home hero ---------- */
  let libraryCache = null;
  let libraryPromise = null;
  const loadLibrary = () => {
    if (libraryCache) return Promise.resolve(libraryCache);
    if (!libraryPromise) {
      libraryPromise = fetch('/api/library', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((data) => {
        if (data && data.counts) libraryCache = data;
        return libraryCache;
      }).catch(() => null);
    }
    return libraryPromise;
  };
  const decorate = () => {
    const hero = document.querySelector('#app .hero .hero-copy');
    if (!hero) return;
    let consoleEl = hero.querySelector('.ol-console');
    if (!consoleEl) {
      consoleEl = document.createElement('div');
      consoleEl.className = 'ol-console';
      consoleEl.setAttribute('aria-hidden', 'true');
      consoleEl.innerHTML = '<span class="ol-dot"></span><span class="ol-line"></span><span class="ol-metrics"><span>FOLDERS <i data-ol="folders">—</i></span><span>IMAGES <i data-ol="images">—</i></span><span>TRACKS <i data-ol="tracks">—</i></span><span>MOVIES <i data-ol="videos">—</i></span><span>SIGNAL <i>LOCKED</i></span></span>';
      hero.appendChild(consoleEl);
    }
    out.console = consoleEl;
    loadLibrary().then((data) => {
      if (!data || !data.counts || !consoleEl.isConnected) return;
      const map = { folders: data.counts.collections, images: data.counts.images, tracks: data.counts.tracks, videos: data.counts.videos || 0 };
      for (const [key, value] of Object.entries(map)) {
        const el = consoleEl.querySelector(`[data-ol="${key}"]`);
        if (el) el.textContent = String(value).padStart(2, '0');
      }
    });
  };
  let decorateTimer = 0;
  const scheduleDecorate = () => {
    window.clearTimeout(decorateTimer);
    decorateTimer = window.setTimeout(decorate, 80);
  };
  decorate();
  window.setTimeout(decorate, 250);
  api.on('route', () => window.setTimeout(decorate, 90));
  const appRoot = document.getElementById('app');
  if (appRoot && window.MutationObserver) {
    new MutationObserver(scheduleDecorate).observe(appRoot, { childList: true, subtree: true });
  }

  // Handy diagnostic surface for the theme lab / docs.
  window.__ORBITAL_LINK_THEME__ = {
    id: api.id, ready: true, stars: () => out.stars,
    refresh: scheduleDecorate,
    stop() { cancelAnimationFrame(raf); window.clearInterval(tick); },
  };
})();
