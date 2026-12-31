/* ==========================================================================
   EFMD 跨年彩蛋 · NEW YEAR PROTOCOL
   --------------------------------------------------------------------------
   - 12/20 – 12/31 : footer countdown chip ("距 2027 04:59:12") + full-screen countdown
   - 01/01 – 01/05 : footer "2027 新年快乐" chip; clicking it plays the celebration
   - At local midnight (12/31 23:59:59 -> 01/01 00:00) the overlay opens by itself
     with amber fireworks + greeting (once per session; auto-closes after 28s)
   - Shared by every route: the overlay is appended to <body>, so it also plays
     over /ensemble and the list player. Purely front-end; no server changes.
   - Query flags: ?newyear=1 (open countdown), ?newyear=burst (open + 10s rehearsal),
     ?newyear=0 (disable entirely)
   - Debug API: window.EFMD_NEWYEAR { state, open, close, preview, celebrate, setNow }
   ========================================================================== */
(function () {
  'use strict';

  var root = document.documentElement;
  var params = {};
  try { params = new URLSearchParams(location.search); } catch (e) {}
  var flag = String(params.get('newyear') || '').toLowerCase();
  if (flag === '0' || flag === 'off' || flag === 'false' || flag === 'no') return;
  if (window.EFMD_NEWYEAR) return;

  var MS_DAY = 86400000;
  var MS_HOUR = 3600000;
  var REHEARSAL_MS = 10000;
  var AUTO_CLOSE_MS = 28000;
  var LATE_WINDOW_MS = 5 * 60000;
  var STORE_PREFIX = 'efmd-ny-';

  var MESSAGES = [
    '旧年已归档 · 新一年继续记录',
    '愿所有片段都被妥善保存',
    '档案封存完成 · 下一卷从今天开始',
    '愿新一年，每一次播放都有回声',
    '时间戳已写入 · 新年快乐'
  ];

  var els = {};
  var armed = null;               // { at, year } next New Year moment
  var clockOverride = null;       // tests can drive the clock
  var celebrated = {};            // fallback when sessionStorage is unavailable

  var state = {
    open: false,
    mode: 'idle',                 // idle | countdown | celebrate
    year: null,
    rehearsal: false,
    rehearsalEnd: 0,
    celebrating: false,
    autoCloseTimer: 0,
    lastChipKey: ''
  };

  /* ------------------------------------------------------------------------
   * Time helpers
   * ---------------------------------------------------------------------- */
  function now() {
    return clockOverride ? Number(clockOverride()) : Date.now();
  }
  function pad(n) {
    return String(n).padStart(2, '0');
  }
  function localNewYear(year) {
    return new Date(year, 0, 1, 0, 0, 0, 0).getTime();
  }
  function nextTarget(t) {
    var year = new Date(t).getFullYear();
    var jan1 = localNewYear(year);
    if (t < jan1) return { at: jan1, year: year };
    return { at: localNewYear(year + 1), year: year + 1 };
  }
  function chipPhase(t) {
    var d = new Date(t);
    var m = d.getMonth();
    var day = d.getDate();
    if (m === 11 && day >= 20) {
      return { kind: 'countdown', year: d.getFullYear() + 1, at: localNewYear(d.getFullYear() + 1) };
    }
    if (m === 0 && day <= 5) {
      return { kind: 'newyear', year: d.getFullYear() };
    }
    return null;
  }
  function breakdown(ms) {
    var total = Math.floor(Math.max(0, ms) / 1000);
    return {
      days: Math.floor(total / 86400),
      hours: Math.floor((total % 86400) / 3600),
      mins: Math.floor((total % 3600) / 60),
      secs: total % 60,
      total: total
    };
  }
  function compactLeft(ms) {
    var b = breakdown(ms);
    if (b.days > 0) return b.days + '天 ' + pad(b.hours) + ':' + pad(b.mins) + ':' + pad(b.secs);
    return pad(b.hours) + ':' + pad(b.mins) + ':' + pad(b.secs);
  }
  function humanLeft(ms) {
    var b = breakdown(ms);
    var parts = [];
    if (b.days > 0) parts.push(b.days + ' 天');
    parts.push(b.hours + ' 小时');
    parts.push(b.mins + ' 分');
    parts.push(b.secs + ' 秒');
    return parts.join(' ');
  }
  function isCelebrated(year) {
    if (celebrated[year]) return true;
    try { return sessionStorage.getItem(STORE_PREFIX + year) === '1'; } catch (e) { return false; }
  }
  function markCelebrated(year) {
    celebrated[year] = true;
    try { sessionStorage.setItem(STORE_PREFIX + year, '1'); } catch (e) {}
  }

  /* ------------------------------------------------------------------------
   * DOM
   * ---------------------------------------------------------------------- */
  function ensureChip() {
    if (els.chip) return;
    var foot = document.querySelector('.site-foot');
    if (!foot) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ny-chip';
    btn.id = 'ny-chip';
    btn.hidden = true;
    btn.setAttribute('aria-label', '打开跨年彩蛋');
    btn.innerHTML = '<i aria-hidden="true"></i><span data-ny-chip-label>跨年</span><b data-ny-chip-time>—</b>';
    var ver = foot.querySelector('#foot-version') || foot.querySelector('.foot-version');
    if (ver) foot.insertBefore(btn, ver); else foot.appendChild(btn);
    btn.addEventListener('click', openSmart);
    els.chip = btn;
    els.chipLabel = btn.querySelector('[data-ny-chip-label]');
    els.chipTime = btn.querySelector('[data-ny-chip-time]');
  }

  // /ensemble is a full-screen layer above .site-foot, so the chip hops into
  // the ensemble footer while that route is mounted and returns afterwards.
  function syncChipPlacement() {
    ensureChip();
    if (!els.chip) return;
    var ens = document.querySelector('.ens-footer');
    if (ens) {
      if (els.chip.parentNode !== ens) {
        var state = ens.querySelector('#ensFooterState');
        if (state) ens.insertBefore(els.chip, state); else ens.appendChild(els.chip);
      }
      return;
    }
    var foot = document.querySelector('.site-foot');
    if (foot && els.chip.parentNode !== foot) {
      var ver = foot.querySelector('#foot-version') || foot.querySelector('.foot-version');
      if (ver) foot.insertBefore(els.chip, ver); else foot.appendChild(els.chip);
    }
  }

  function ensureOverlay() {
    if (els.overlay) return;
    var o = document.createElement('div');
    o.className = 'ny';
    o.id = 'ny-overlay';
    o.hidden = true;
    o.setAttribute('role', 'dialog');
    o.setAttribute('aria-modal', 'true');
    o.setAttribute('aria-label', 'EFMD 跨年彩蛋');
    o.tabIndex = -1;
    o.dataset.mode = 'countdown';
    o.dataset.fx = 'on';
    o.innerHTML =
      '<div class="ny__grid" aria-hidden="true"></div>' +
      '<canvas class="ny__fx" aria-hidden="true"></canvas>' +
      '<div class="ny__frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
      '<header class="ny__top">' +
        '<p class="ny__brand"><b>EFMD</b><span>/ NEW YEAR PROTOCOL</span></p>' +
        '<button class="ny__close" type="button" data-ny-close aria-label="关闭跨年彩蛋">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.7 5.3 12 10.6l5.3-5.3 1.4 1.4L13.4 12l5.3 5.3-1.4 1.4L12 13.4l-5.3 5.3-1.4-1.4L10.6 12 5.3 6.7z"/></svg>' +
        '</button>' +
      '</header>' +
      '<div class="ny__stage">' +
        '<section class="ny__count" aria-label="跨年倒计时">' +
          '<span class="ny__ghost" data-ny-ghost aria-hidden="true">2027</span>' +
          '<p class="ny__eyebrow"><i></i><span data-ny-kicker>跨年协议 · 倒计时</span><i></i></p>' +
          '<div class="ny__digits" data-ny-digits role="timer" aria-live="off"></div>' +
          '<p class="ny__sub" data-ny-sub>—</p>' +
          '<div class="ny__bar" data-ny-bar><i></i></div>' +
          '<div class="ny__actions">' +
            '<button class="ny__btn ny__btn--primary" type="button" data-ny-preview>预演跨年</button>' +
            '<a class="ny__btn" href="/ensemble" data-ny-link>进入合奏</a>' +
          '</div>' +
        '</section>' +
        '<section class="ny__celebrate" role="status" aria-live="polite">' +
          '<p class="ny__eyebrow"><i></i><span data-ny-kicker2>NEW YEAR PROTOCOL COMPLETE</span><i></i></p>' +
          '<div class="ny__year" data-ny-year>2027</div>' +
          '<p class="ny__title">新年快乐</p>' +
          '<p class="ny__en">HAPPY NEW YEAR</p>' +
          '<p class="ny__sub ny__sub--msg" data-ny-msg>—</p>' +
          '<div class="ny__actions">' +
            '<a class="ny__btn ny__btn--primary" href="/ensemble" data-ny-link>合奏跨年</a>' +
            '<button class="ny__btn" type="button" data-ny-close>继续浏览</button>' +
          '</div>' +
        '</section>' +
      '</div>' +
      '<footer class="ny__foot"><span>EFMD · LOCAL ARCHIVE</span><span data-ny-foot>—</span></footer>';
    document.body.appendChild(o);

    els.overlay = o;
    els.canvas = o.querySelector('.ny__fx');
    els.ghost = o.querySelector('[data-ny-ghost]');
    els.kicker = o.querySelector('[data-ny-kicker]');
    els.kicker2 = o.querySelector('[data-ny-kicker2]');
    els.digits = o.querySelector('[data-ny-digits]');
    els.sub = o.querySelector('[data-ny-sub]');
    els.bar = o.querySelector('[data-ny-bar]');
    els.barFill = els.bar.querySelector('i');
    els.year = o.querySelector('[data-ny-year]');
    els.msg = o.querySelector('[data-ny-msg]');
    els.foot = o.querySelector('[data-ny-foot]');
    els.closeBtn = o.querySelector('.ny__close');
    els.bar.dataset.idle = '1';
    els.digitRefs = null;
    els.digitLayout = '';

    o.addEventListener('click', function (event) {
      if (event.target.closest('[data-ny-close]')) {
        event.preventDefault();
        close();
        return;
      }
      if (event.target.closest('[data-ny-preview]')) {
        event.preventDefault();
        startRehearsal();
        return;
      }
      if (event.target.closest('[data-ny-link]')) {
        close();
      }
    });
  }

  /* ------------------------------------------------------------------------
   * Footer chip + footer state
   * ---------------------------------------------------------------------- */
  function updateChip(t, force) {
    syncChipPlacement();
    if (!els.chip) return;
    var phase = chipPhase(t);
    var forced = flag === '1' || flag === 'open' || flag === 'burst' || flag === 'preview' || flag === 'rehearse';
    if (!phase && !forced) {
      if (state.lastChipKey !== 'hidden') {
        state.lastChipKey = 'hidden';
        els.chip.hidden = true;
      }
      return;
    }
    var label = '';
    var value = '';
    var aria = '';
    if (phase && phase.kind === 'countdown') {
      label = '距 ' + phase.year;
      value = compactLeft(phase.at - t);
      aria = '距 ' + phase.year + ' 年还有 ' + humanLeft(phase.at - t) + '，打开跨年彩蛋';
    } else if (phase && phase.kind === 'newyear') {
      label = String(phase.year);
      value = '新年快乐';
      aria = phase.year + ' 新年快乐，打开跨年彩蛋';
    } else {
      label = '跨年彩蛋';
      value = 'NEW YEAR';
      aria = '打开跨年彩蛋';
    }
    var key = label + '|' + value;
    if (!force && key === state.lastChipKey && !els.chip.hidden) return;
    state.lastChipKey = key;
    els.chip.hidden = false;
    els.chipLabel.textContent = label;
    els.chipTime.textContent = value;
    els.chip.setAttribute('aria-label', aria);
  }

  function updateOverlayFoot(t) {
    if (!els.foot) return;
    var tg = nextTarget(t);
    els.foot.textContent = 'TARGET ' + tg.year + '.01.01 00:00 · ' + compactLeft(tg.at - t);
  }

  /* ------------------------------------------------------------------------
   * Countdown rendering
   * ---------------------------------------------------------------------- */
  function renderDigits(ms, showDays) {
    var b = breakdown(ms);
    var layout = showDays ? 'dhms' : 'hms';
    if (layout !== els.digitLayout) {
      els.digitLayout = layout;
      var units = showDays
        ? [['d', '天'], ['h', '时'], ['m', '分'], ['s', '秒']]
        : [['h', '时'], ['m', '分'], ['s', '秒']];
      els.digits.innerHTML = units.map(function (u, i) {
        return (i ? '<i class="ny__colon" aria-hidden="true">:</i>' : '') +
          '<span class="ny__unit" data-u="' + u[0] + '"><b>' + pad(b[u[0] === 'd' ? 'days' : u[0] === 'h' ? 'hours' : u[0] === 'm' ? 'mins' : 'secs']) + '</b><small>' + u[1] + '</small></span>';
      }).join('');
      els.digitRefs = {};
      Array.prototype.forEach.call(els.digits.querySelectorAll('.ny__unit'), function (unit) {
        els.digitRefs[unit.dataset.u] = unit.querySelector('b');
      });
      return;
    }
    var refs = els.digitRefs || {};
    if (refs.d) refs.d.textContent = pad(b.days);
    if (refs.h) refs.h.textContent = pad(b.hours);
    if (refs.m) refs.m.textContent = pad(b.mins);
    if (refs.s) refs.s.textContent = pad(b.secs);
  }

  function setBar(fraction, idle) {
    if (!els.bar) return;
    els.bar.classList.toggle('is-idle', Boolean(idle));
    if (!idle && fraction !== null && fraction !== undefined) {
      var clamped = Math.max(0, Math.min(1, fraction));
      els.barFill.style.transform = 'scaleX(' + clamped.toFixed(4) + ')';
    }
  }

  function tickCountdown(t) {
    if (state.rehearsal) {
      var left = Math.max(0, state.rehearsalEnd - t);
      var total = REHEARSAL_MS;
      renderDigits(left, false);
      els.sub.innerHTML = '跨年预演 · <b>' + Math.ceil(left / 1000) + '</b> 秒后进入 ' + state.year + ' 年';
      setBar(1 - left / total, false);
      if (left <= 0) celebrate(state.year, { rehearsal: true });
      return;
    }
    var tg = nextTarget(t);
    var leftMs = Math.max(0, tg.at - t);
    if (els.ghost.textContent !== String(tg.year)) els.ghost.textContent = String(tg.year);
    renderDigits(leftMs, leftMs >= MS_DAY);
    els.sub.innerHTML = '距离 <b>' + tg.year + '.01.01 00:00</b> · 还剩 ' + humanLeft(leftMs);
    if (leftMs <= MS_HOUR) setBar(1 - leftMs / MS_HOUR, false);
    else setBar(0, true);
    updateOverlayFoot(t);
  }

  /* ------------------------------------------------------------------------
   * Fireworks (amber palette, canvas with destination-out trails)
   * ---------------------------------------------------------------------- */
  var RGB = [
    [255, 215, 106],
    [255, 179, 31],
    [255, 241, 207],
    [255, 138, 42],
    [255, 233, 176],
    [255, 255, 255]
  ];
  var fx = {
    ctx: null,
    w: 0,
    h: 0,
    dpr: 1,
    running: false,
    raf: 0,
    last: 0,
    rockets: [],
    sparks: [],
    nextLaunch: 0,
    burstCount: 0,
    maxSparks: 1100
  };

  function rand(a, b) {
    return a + Math.random() * (b - a);
  }
  function fxAllowed() {
    if (root.dataset.efEffects === 'off') return false;
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    } catch (e) {}
    return true;
  }
  function pickPalette() {
    var base = RGB[Math.floor(Math.random() * 4)];
    var alt = Math.random() < 0.55 ? base : RGB[Math.floor(Math.random() * RGB.length)];
    return [base, alt];
  }

  function sizeCanvas() {
    var c = els.canvas;
    if (!c) return;
    var w = c.clientWidth || window.innerWidth || 1;
    var h = c.clientHeight || window.innerHeight || 1;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    fx.w = w;
    fx.h = h;
    fx.dpr = dpr;
    fx.maxSparks = w < 700 ? 620 : 1100;
    c.width = Math.max(1, Math.round(w * dpr));
    c.height = Math.max(1, Math.round(h * dpr));
    if (!fx.ctx) {
      try { fx.ctx = c.getContext('2d'); } catch (e) { fx.ctx = null; }
    }
    if (fx.ctx) fx.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function launchRocket() {
    if (!fx.w || !fx.h) return;
    var w = fx.w;
    var h = fx.h;
    var x = rand(w * 0.12, w * 0.88);
    var ty = rand(h * 0.14, h * 0.46);
    var dur = rand(820, 1250);
    var grav = 0.00011;
    var vy = (ty - (h + 8)) / dur - 0.5 * grav * dur;
    fx.rockets.push({
      x: x, y: h + 8, px: x, py: h + 8,
      vx: rand(-0.022, 0.022), vy: vy, ty: ty, grav: grav,
      pal: pickPalette(), size: rand(1.5, 2.6)
    });
  }

  function explode(rocket) {
    var w = fx.w;
    var h = fx.h;
    var scale = Math.max(0.62, Math.min(1.5, Math.min(w, h) / 900));
    var kind = Math.floor(Math.random() * 4);
    var pal = rocket.pal;
    var count = Math.round(rand(56, 88) * scale * (w < 640 ? 0.74 : 1));
    if (fx.sparks.length > fx.maxSparks * 0.78) count = Math.round(count * 0.5);
    var baseSpeed = rand(0.14, 0.25) * scale;
    for (var i = 0; i < count; i++) {
      var angle = (i / count) * Math.PI * 2 + rand(-0.05, 0.05);
      var speed;
      if (kind === 0) speed = baseSpeed * rand(0.92, 1.06);                     // ring peony
      else if (kind === 1) speed = baseSpeed * Math.sqrt(Math.random()) * 1.25;  // peony fill
      else if (kind === 2) speed = baseSpeed * rand(0.5, 1.15);                  // willow
      else speed = baseSpeed * (0.72 + 0.28 * Math.sin(i * 4.6 + rocket.x));     // flower
      var willow = kind === 2;
      var bright = i % 3 === 0 && pal[1] !== pal[0];
      fx.sparks.push({
        x: rocket.x, y: rocket.y, px: rocket.x, py: rocket.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: willow ? rand(1500, 2300) : rand(950, 1500),
        age: 0,
        size: rand(1.0, 2.2) * (willow ? 0.8 : 1),
        c: bright ? pal[1] : pal[0],
        grav: willow ? 0.00016 : 0.000085,
        drag: willow ? 0.988 : 0.982,
        trail: willow,
        flash: false
      });
    }
    fx.sparks.push({
      x: rocket.x, y: rocket.y, px: rocket.x, py: rocket.y,
      vx: 0, vy: 0, life: 170, age: 0,
      size: rand(5, 9) * scale, c: RGB[5], grav: 0, drag: 0.9,
      trail: false, flash: true
    });
    fx.burstCount++;
  }

  function fxFrame(ts) {
    if (!fx.running) return;
    fx.raf = requestAnimationFrame(fxFrame);
    var dt = fx.last ? Math.min(48, ts - fx.last) : 16.7;
    fx.last = ts;
    if (dt <= 0 || !fx.ctx) return;
    var ctx = fx.ctx;
    var w = fx.w;
    var h = fx.h;

    // Fade the previous frame out instead of painting black: keeps the amber
    // backdrop visible and leaves light trails behind sparks.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,' + (1 - Math.pow(0.74, dt / 16.7)).toFixed(3) + ')';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';

    if (ts >= fx.nextLaunch && fx.sparks.length < fx.maxSparks) {
      var count = fx.burstCount < 8 ? 2 : 1;
      for (var k = 0; k < count; k++) launchRocket();
      fx.nextLaunch = ts + rand(190, 440) + (fx.sparks.length > fx.maxSparks * 0.72 ? 520 : 0);
    }

    for (var i = fx.rockets.length - 1; i >= 0; i--) {
      var r = fx.rockets[i];
      r.px = r.x;
      r.py = r.y;
      r.vy += r.grav * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      ctx.strokeStyle = 'rgba(255, 228, 170, 0.95)';
      ctx.lineWidth = r.size;
      ctx.beginPath();
      ctx.moveTo(r.px, r.py);
      ctx.lineTo(r.x, r.y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 248, 230, 0.9)';
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.size * 0.9, 0, 6.2832);
      ctx.fill();
      if (r.y <= r.ty || r.vy >= 0) {
        explode(r);
        fx.rockets.splice(i, 1);
      }
    }

    for (var j = fx.sparks.length - 1; j >= 0; j--) {
      var s = fx.sparks[j];
      s.age += dt;
      if (s.age >= s.life) {
        fx.sparks.splice(j, 1);
        continue;
      }
      var dragF = Math.pow(s.drag, dt / 16.7);
      s.vx *= dragF;
      s.vy = s.vy * dragF + s.grav * dt;
      s.px = s.x;
      s.py = s.y;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      var t = s.age / s.life;
      var alpha = s.flash
        ? 1 - t
        : Math.pow(1 - t, 1.35) * (0.82 + 0.18 * Math.sin(s.age * 0.035 + s.x));
      if (alpha <= 0.02) continue;
      var a = Math.round(alpha * 16) / 16;
      ctx.fillStyle = 'rgba(' + s.c[0] + ',' + s.c[1] + ',' + s.c[2] + ',' + a + ')';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.flash ? s.size * (1 - t * 0.6) : s.size * (0.5 + (1 - t) * 0.6), 0, 6.2832);
      ctx.fill();
      if (s.trail) {
        ctx.strokeStyle = 'rgba(' + s.c[0] + ',' + s.c[1] + ',' + s.c[2] + ',' + (a * 0.55).toFixed(2) + ')';
        ctx.lineWidth = s.size * 0.8;
        ctx.beginPath();
        ctx.moveTo(s.px, s.py);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
    }
  }

  function startFireworks() {
    ensureOverlay();
    sizeCanvas();
    var ok = fxAllowed();
    els.overlay.dataset.fx = ok ? 'on' : 'off';
    if (!ok) {
      stopFireworks(false);
      return;
    }
    fx.rockets.length = 0;
    fx.sparks.length = 0;
    fx.burstCount = 0;
    fx.last = 0;
    fx.nextLaunch = 0;
    fx.running = true;
    launchRocket();
    launchRocket();
    launchRocket();
    launchRocket();
    fx.nextLaunch = performance.now() + 300;
    if (!fx.raf) fx.raf = requestAnimationFrame(fxFrame);
  }

  function stopFireworks(keepCanvas) {
    fx.running = false;
    if (fx.raf) {
      try { cancelAnimationFrame(fx.raf); } catch (e) {}
      fx.raf = 0;
    }
    fx.rockets.length = 0;
    fx.sparks.length = 0;
    if (fx.ctx && !keepCanvas && fx.w && fx.h) {
      fx.ctx.globalCompositeOperation = 'source-over';
      fx.ctx.clearRect(0, 0, fx.w, fx.h);
    }
  }

  /* ------------------------------------------------------------------------
   * Open / close / rehearsal / celebrate
   * ---------------------------------------------------------------------- */
  function openOverlay(opts) {
    opts = opts || {};
    ensureOverlay();
    state.open = true;
    if (!opts.keepMode) {
      state.mode = 'countdown';
      state.rehearsal = false;
      state.celebrating = false;
      state.year = null;
      els.overlay.dataset.mode = 'countdown';
      els.kicker.textContent = '跨年协议 · 倒计时';
      clearTimeout(state.autoCloseTimer);
    }
    els.overlay.hidden = false;
    root.classList.add('ny-open');
    armed = nextTarget(now());
    if (state.mode === 'countdown') tickCountdown(now());
    try { els.overlay.focus({ preventScroll: true }); } catch (e) {}
  }

  function openSmart() {
    var p = chipPhase(now());
    if (p && p.kind === 'newyear') {
      // Jan 1–5: the moment has already happened, play the greeting directly.
      if (!state.open) {
        celebrate(p.year, {});
        return;
      }
    }
    openOverlay();
  }

  function close() {
    if (!state.open && !state.celebrating) return;
    state.open = false;
    state.mode = 'idle';
    state.rehearsal = false;
    state.celebrating = false;
    clearTimeout(state.autoCloseTimer);
    stopFireworks(false);
    if (els.overlay) {
      els.overlay.hidden = true;
      els.overlay.dataset.mode = 'countdown';
    }
    root.classList.remove('ny-open');
  }

  function startRehearsal() {
    ensureOverlay();
    var t = now();
    var tg = nextTarget(t);
    var d = new Date(t);
    // Early January: rehearse the year that just started.
    if (d.getMonth() === 0 && d.getDate() <= 5) {
      tg = { at: localNewYear(d.getFullYear()), year: d.getFullYear() };
    }
    if (state.mode === 'celebrate') {
      state.mode = 'countdown';
      state.celebrating = false;
      stopFireworks(false);
      els.overlay.dataset.mode = 'countdown';
    }
    state.year = tg.year;
    state.rehearsal = true;
    state.rehearsalEnd = t + REHEARSAL_MS;
    els.kicker.textContent = '跨年协议 · 预演';
    tickCountdown(t);
  }

  function celebrate(year, opts) {
    opts = opts || {};
    ensureOverlay();
    var t = now();
    state.year = year;
    state.mode = 'celebrate';
    state.celebrating = true;
    state.rehearsal = false;
    if (!opts.rehearsal) markCelebrated(year);

    els.overlay.dataset.mode = 'celebrate';
    els.year.textContent = String(year);
    els.kicker2.textContent = opts.rehearsal
      ? 'REHEARSAL COMPLETE · 跨年预演完成'
      : 'NEW YEAR PROTOCOL COMPLETE · 旧年已归档';
    els.msg.textContent = MESSAGES[Math.floor(Math.random() * MESSAGES.length)];
    els.foot.textContent = 'HAPPY NEW YEAR ' + year + ' · EFMD LOCAL ARCHIVE';

    if (!state.open) openOverlay({ keepMode: true });
    // Restart the entry animation each time the celebration is shown.
    els.year.style.animation = 'none';
    void els.year.offsetWidth;
    els.year.style.animation = '';

    startFireworks();
    clearTimeout(state.autoCloseTimer);
    if (opts.auto) {
      state.autoCloseTimer = setTimeout(function () {
        if (state.mode === 'celebrate') close();
      }, AUTO_CLOSE_MS);
    }
    armed = nextTarget(t);
    emit('celebrate', { year: year, rehearsal: Boolean(opts.rehearsal), auto: Boolean(opts.auto) });
  }

  function emit(name, detail) {
    try { window.dispatchEvent(new CustomEvent('efmd:newyear', { detail: Object.assign({ event: name }, detail || {}) })); } catch (e) {}
  }

  /* ------------------------------------------------------------------------
   * Heartbeat
   * ---------------------------------------------------------------------- */
  function heartbeat() {
    var t = now();
    // Crossing midnight: celebrate once, within a 5-minute grace window.
    if (armed && t >= armed.at) {
      var crossed = armed;
      armed = nextTarget(t);
      if (t - crossed.at < LATE_WINDOW_MS) {
        celebrate(crossed.year, { auto: !state.open });
        return;
      }
    }
    updateChip(t, false);
    if (state.open && state.mode === 'countdown') tickCountdown(t);
    if (!state.open && state.mode === 'idle') checkJustAfterMidnight(t);
  }

  function checkJustAfterMidnight(t) {
    var d = new Date(t);
    if (d.getMonth() === 0 && d.getDate() === 1 && d.getHours() === 0 && d.getMinutes() < 5) {
      var year = d.getFullYear();
      if (!isCelebrated(year)) celebrate(year, { auto: true });
    }
  }

  /* ------------------------------------------------------------------------
   * Boot + public API
   * ---------------------------------------------------------------------- */
  function boot() {
    syncChipPlacement();
    var t = now();
    armed = nextTarget(t);
    updateChip(t, true);

    setInterval(heartbeat, 250);
    window.addEventListener('resize', function () {
      if (state.open && state.celebrating) sizeCanvas();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && state.open) {
        event.preventDefault();
        close();
      }
    });

    if (flag === '1' || flag === 'open') {
      openOverlay();
    } else if (flag === 'burst' || flag === 'preview' || flag === 'rehearse') {
      openOverlay();
      startRehearsal();
    } else {
      checkJustAfterMidnight(t);
    }
  }

  window.EFMD_NEWYEAR = {
    get state() {
      var t = now();
      var phase = chipPhase(t);
      var tg = armed || nextTarget(t);
      return {
        phase: phase ? phase.kind : 'idle',
        open: state.open,
        mode: state.mode,
        year: state.year,
        rehearsal: state.rehearsal,
        celebrating: state.celebrating,
        fx: els.overlay ? els.overlay.dataset.fx === 'on' : fxAllowed(),
        fxActive: fx.running,
        particles: fx.sparks.length,
        rockets: fx.rockets.length,
        bursts: fx.burstCount,
        targetAt: tg.at,
        targetYear: tg.year,
        remainingMs: Math.max(0, tg.at - t),
        celebrated: isCelebrated(state.year || tg.year)
      };
    },
    open: function () { openSmart(); },
    close: close,
    preview: function () {
      if (!state.open) openOverlay();
      startRehearsal();
    },
    celebrate: function (year) {
      celebrate(Number(year) || nextTarget(now()).year, {});
    },
    setNow: function (fn) {
      clockOverride = typeof fn === 'function' ? fn : null;
      var t = now();
      armed = nextTarget(t);
      updateChip(t, true);
      if (state.open && state.mode === 'countdown') tickCountdown(t);
    },
    rehearsalMs: REHEARSAL_MS
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
