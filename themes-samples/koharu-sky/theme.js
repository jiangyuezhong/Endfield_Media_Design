/* 下江小春 · 天穹 — custom theme script (runs with full page privileges) */
(() => {
  const api = window.EFMDTheme;
  if (!api) return;
  window.__KOHARU_THEME__ = { id: api.id, ready: true };

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;

  const palette = () => {
    const colors = api.colors ? api.colors() : {};
    return {
      pink: colors.accent || '#ef88ad',
      sky: api.cssVar('--theme-accent-2') || '#8fc7f2',
      gold: api.cssVar('--theme-halo') || '#f4d27a',
      dark: colors.mode === 'dark',
    };
  };

  const canvas = document.createElement('canvas');
  canvas.id = 'ef-theme-fx-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let dpr = 1;
  let ink = palette();

  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);
  api.on('themechange', () => { ink = palette(); });
  api.on('colors', () => { ink = palette(); });

  const rand = (min, max) => min + Math.random() * (max - min);
  const count = Math.max(14, Math.min(34, Math.round((width * height) / 62000)));
  const makePetal = (initial) => ({
    x: rand(-40, width + 40),
    y: initial ? rand(-40, height) : rand(-80, -20),
    size: rand(6, 15),
    vy: rand(14, 34),
    vx: rand(-14, 10),
    sway: rand(0.6, 1.8),
    phase: rand(0, Math.PI * 2),
    rot: rand(0, Math.PI * 2),
    vr: rand(-0.5, 0.5),
    alpha: rand(0.35, 0.8),
    feather: Math.random() < 0.3,
  });
  const petals = Array.from({ length: count }, () => makePetal(true));

  const drawPetal = (p) => {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.globalAlpha = p.alpha;
    if (p.feather) {
      // soft feather: elongated leaf with a centre quill
      ctx.fillStyle = ink.dark ? 'rgba(236,214,236,0.9)' : 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.moveTo(-p.size * 1.15, 0);
      ctx.quadraticCurveTo(0, -p.size * 0.55, p.size * 1.15, 0);
      ctx.quadraticCurveTo(0, p.size * 0.55, -p.size * 1.15, 0);
      ctx.fill();
      ctx.strokeStyle = ink.pink;
      ctx.globalAlpha = p.alpha * 0.55;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-p.size, 0);
      ctx.lineTo(p.size, 0);
      ctx.stroke();
    } else {
      const grad = ctx.createLinearGradient(-p.size, -p.size * 0.6, p.size, p.size * 0.6);
      grad.addColorStop(0, ink.dark ? 'rgba(246,165,196,0.92)' : 'rgba(255,255,255,0.95)');
      grad.addColorStop(1, ink.pink);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = p.alpha * 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-p.size * 0.8, 0);
      ctx.quadraticCurveTo(0, p.size * 0.25, p.size * 0.8, 0);
      ctx.stroke();
    }
    ctx.restore();
  };

  let last = performance.now();
  let visible = true;
  document.addEventListener('visibilitychange', () => { visible = !document.hidden; });

  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (visible) {
      ctx.clearRect(0, 0, width, height);
      for (const p of petals) {
        p.phase += dt * p.sway;
        p.x += (p.vx + Math.sin(p.phase) * 16) * dt;
        p.y += (p.vy + Math.cos(p.phase * 0.7) * 4) * dt;
        p.rot += p.vr * dt;
        if (p.y > height + 40 || p.x < -70 || p.x > width + 70) {
          Object.assign(p, makePetal(false));
          p.x = rand(-20, width + 40);
        }
        drawPetal(p);
      }
    }
    window.requestAnimationFrame(tick);
  };
  window.requestAnimationFrame(tick);
})();
