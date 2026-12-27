import { wireTheme, toast } from './assets/fx.js';
import { openAiChat } from './ai-chat.js';
import { mountEnsemble, unmountEnsemble, isEnsembleMounted } from './ensemble.js';

/* ------------------------------------------------------------------ *
 * EFMD LOCAL ARCHIVE — client
 * Vanilla ES module, no build step. Server is the only source of truth.
 * ------------------------------------------------------------------ */

const app = document.getElementById('app');
const audio = document.getElementById('audio');
const playerEl = document.getElementById('player');
const viewerEl = document.getElementById('viewer');
const nowEl = document.getElementById('nowplaying');
const videoEl = document.getElementById('videoplayer');
const netState = document.getElementById('net-state');
const netLabel = document.getElementById('net-state-label');

const state = {
  library: null,
  info: null,
  auth: null,
  notes: {},
  folderNotes: {},
  homeFilter: 'all',
  homeQuery: '',
  homeSort: 'name',
  detail: null,
  photoSort: 'desc',
  currentPhotos: [],
  viewerList: [],
  viewerIndex: 0,
  videoList: [],
  videoItem: null,
  searchQuery: '',
  searchResults: null,
  searchToken: 0,
  routeToken: 0,
  scanTimer: null,
  playing: {
    queue: [],
    collectionId: null,
    collectionName: '',
    index: -1,
    item: null,
    lyrics: [],
    lyricIndex: -1,
    lrcFound: false,
    lyricToken: 0,
    seeking: false,
  },
};

const ACCENTS = [
  { id: 'amber', name: '琥珀', color: '#ffb31f' },
  { id: 'tide', name: '潮汐', color: '#2a9d8f' },
  { id: 'deep', name: '深海', color: '#3d5a80' },
  { id: 'moss', name: '苔原', color: '#6b8e23' },
  { id: 'rose', name: '锈玫', color: '#b56576' },
  { id: 'violet', name: '紫蚀', color: '#7b5ea7' },
  { id: 'rust', name: '赤铜', color: '#b35c37' },
  { id: 'mono', name: '单色', color: '#8a877c' },
];
const DEFAULT_ACCENT = '#ffb31f';
const normalizeHex = (value) => {
  const match = String(value || '').trim().match(/^#?([0-9a-f]{6})$/i);
  return match ? '#' + match[1].toLowerCase() : null;
};
const accentInk = (hex) => {
  const value = normalizeHex(hex) || DEFAULT_ACCENT;
  const r = parseInt(value.slice(1, 3), 16) / 255;
  const g = parseInt(value.slice(3, 5), 16) / 255;
  const b = parseInt(value.slice(5, 7), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.58 ? '#161616' : '#f4f4f2';
};
const currentAccent = () => normalizeHex(getComputedStyle(document.documentElement).getPropertyValue('--ef-signal')) || DEFAULT_ACCENT;
function applyAccent(color, { persist = true, monet = false } = {}) {
  const hex = normalizeHex(color);
  if (!hex) return;
  document.documentElement.style.setProperty('--ef-signal', hex);
  document.documentElement.style.setProperty('--ef-on-signal', accentInk(hex));
  if (persist) {
    try {
      localStorage.setItem('efmdAccent', hex);
      if (monet) localStorage.setItem('efmdMonet', '1');
      else localStorage.removeItem('efmdMonet');
    } catch {}
  }
  try {
    window.dispatchEvent(new CustomEvent('efmd-accent-change', { detail: { color: hex } }));
  } catch {}
}
function nativeMonetPalette() {
  try {
    const bridge = window.EFMD_NATIVE || (window.EFMD && typeof window.EFMD.getMonetPalette === 'function' ? window.EFMD : null);
    if (!bridge || typeof bridge.getMonetPalette !== 'function') return null;
    const raw = bridge.getMonetPalette();
    if (!raw) return null;
    const palette = JSON.parse(raw);
    return palette && palette.supported && normalizeHex(palette.accent) ? palette : null;
  } catch {
    return null;
  }
}
function initAccent() {
  let saved = null;
  let follow = false;
  try {
    saved = normalizeHex(localStorage.getItem('efmdAccent'));
    follow = localStorage.getItem('efmdMonet') === '1';
  } catch {}
  if (follow) {
    const palette = nativeMonetPalette();
    if (palette) {
      applyAccent(palette.accent, { persist: false });
      return;
    }
    try { localStorage.removeItem('efmdMonet'); } catch {}
  }
  if (saved) applyAccent(saved, { persist: false });
}

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const pad2 = (n) => String(n).padStart(2, '0');
const count = (n) => Number(n || 0).toLocaleString('zh-CN');

function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

function fmtDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${fmtDate(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function fmtDuration(seconds) {
  if (!Number.isFinite(Number(seconds)) || Number(seconds) <= 0) return '—';
  const s = Math.round(Number(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${pad2(m)}:${pad2(r)}` : `${m}:${pad2(r)}`;
}

function fmtBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

function countUnit(collection) {
  if (collection.kind === 'image') return `${collection.counts.images} 张`;
  if (collection.kind === 'music') return `${collection.counts.tracks} 首`;
  if (collection.kind === 'video') return `${collection.counts.videos || 0} 段`;
  return `${collection.counts.total} 项`;
}

function kindLabel(kind) {
  return kind === 'empty' ? '空文件夹' : kind === 'image' ? '图像' : kind === 'music' ? '音乐' : '混合';
}

function dateRange(collection) {
  const a = fmtDate(collection.startedAt);
  const b = fmtDate(collection.updatedAt);
  return a === b ? a : `${a} — ${b}`;
}

function totalDuration(items) {
  return items.reduce((sum, item) => sum + (Number(item.duration) || 0), 0);
}

function formatLrcTime(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  return `${Math.floor(s / 60)}:${pad2(Math.floor(s % 60))}`;
}

const svgPlay = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>';

async function api(path, options = {}) {
  const res = await fetch(path, { cache: 'no-store', ...options });
  if (!res.ok) {
    let message = `请求失败 (${res.status})`;
    try {
      const data = await res.json();
      if (data?.message) message = data.message;
    } catch {}
    if (res.status === 401 && !path.startsWith('/api/auth/') && state.auth?.enabled) {
      state.auth = { ...state.auth, authenticated: false, user: null, canWrite: false };
      if (!document.querySelector('.login-page')) renderLogin('登录已过期，请重新登录。');
    }
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/* ------------------------------------------------------------------ *
 * Frame / navigation
 * ------------------------------------------------------------------ */

function setNet(mode, label) {
  netState.classList.toggle('is-scanning', mode === 'scanning');
  netState.classList.toggle('is-offline', mode === 'offline');
  netLabel.textContent = window.EFMD_I18N?.translateText ? window.EFMD_I18N.translateText(label) : label;
}

function updateFrame() {
  if (!state.library) return;
  const lib = state.library;
  const scanning = Boolean(lib.scan?.scanning);
  setNet(scanning ? 'scanning' : 'online', scanning ? '扫描中' : '内网在线');
  const root = document.getElementById('foot-root');
  const scan = document.getElementById('foot-scan');
  if (root) root.textContent = lib.rootName || 'library';
  if (scan) scan.textContent = scanning ? `读取中 ${lib.scan.done} / ${lib.scan.total}` : fmtDateTime(lib.scannedAt);
}

const NAV_META = {
  home: { href: '/', small: 'Library', label: '资料库' },
  search: { href: '/search', small: 'Search', label: '搜索' },
  files: { href: '/files', small: 'Files', label: '文件' },
  ensemble: { href: '/ensemble', small: 'Together', label: '合奏' },
  terminal: { href: '/rhinelab/', small: 'Archive', label: '莱茵生命终端', full: true },
  connect: { href: '/connect', small: 'Status', label: '连接' },
  themes: { href: '/themes', small: 'Themes', label: '主题' },
  plugins: { href: null, small: 'Plugins', label: '插件' },
};
const DEFAULT_NAV_ENTRIES = [
  { id: 'home' },
  { id: 'search' },
  { id: 'files' },
  { id: 'other', label: '其他', small: 'More', children: [{ id: 'ensemble' }, { id: 'terminal' }, { id: 'connect' }, { id: 'themes' }] },
  { id: 'plugins' },
];

function withEnsembleNav(entries) {
  const list = Array.isArray(entries) ? entries : DEFAULT_NAV_ENTRIES;
  const present = list.some((entry) => entry && (entry.id === 'ensemble' || (Array.isArray(entry.children) && entry.children.some((child) => child && child.id === 'ensemble'))));
  if (present) return list;
  const leaf = { id: 'ensemble', label: '合奏', small: 'Together', visible: true };
  const next = list.map((entry) => (entry && Array.isArray(entry.children) ? { ...entry, children: entry.children.slice() } : entry));
  const other = next.find((entry) => entry && entry.id === 'other' && Array.isArray(entry.children));
  if (other) other.children.unshift(leaf);
  else next.splice(Math.max(0, next.length - 1), 0, leaf);
  return next;
}

function themeNavEntries() {
  const supplied = window.__EFMD_THEME__ && window.__EFMD_THEME__.navigation && window.__EFMD_THEME__.navigation.entries;
  return withEnsembleNav(Array.isArray(supplied) && supplied.length ? supplied : DEFAULT_NAV_ENTRIES);
}

function navLinkMarkup(entry) {
  const id = String(entry && entry.id || '');
  const meta = NAV_META[id];
  if (!meta || !meta.href) return '';
  const small = esc(entry.small || meta.small || '');
  const label = esc(entry.label || meta.label || id);
  return `<a href="${meta.href}" data-nav="${esc(id)}"${meta.full ? '' : ' data-link'}><small>${small}</small>${label}</a>`;
}

function navGroupMarkup(entry, mobile) {
  const children = (Array.isArray(entry.children) ? entry.children : []).filter((child) => child && child.visible !== false && NAV_META[child.id] && NAV_META[child.id].href);
  if (!children.length) return '';
  const id = String(entry.id || 'other');
  const label = esc(entry.label || (id === 'other' ? '其他' : id));
  const small = esc(entry.small || (id === 'other' ? 'More' : ''));
  const childIds = children.map((child) => child.id).join(',');
  const trigger = `<button type="button" class="${mobile ? 'plugin-tab tab-trigger' : 'nav-trigger'}" data-nav-trigger="${esc(id)}" data-nav-children="${esc(childIds)}" aria-haspopup="true" aria-expanded="false"><small>${small}</small>${label}</button>`;
  if (mobile) return trigger;
  return `<div class="nav-group">${trigger}<div class="nav-menu" data-nav-panel="${esc(id)}" hidden>${children.map(navLinkMarkup).join('')}</div></div>`;
}

function navPluginMarkup(entry, mobile) {
  const label = esc(entry.label || '插件');
  const small = esc(entry.small || 'Plugins');
  if (mobile) {
    return `<button type="button" class="plugin-tab" id="plugin-mobile" aria-haspopup="true" aria-expanded="false"><small>${small}</small>${label}</button>`;
  }
  return `<div class="nav-plugins nav-group"><button type="button" id="plugin-nav" class="nav-trigger" aria-haspopup="true" aria-expanded="false"><small>${small}</small>${label}</button><div class="plugin-menu nav-menu" id="plugin-menu" hidden><p class="ef-empty">加载中…</p></div></div>`;
}

function navEntryMarkup(entry, mobile) {
  if (!entry || entry.visible === false) return '';
  if (Array.isArray(entry.children)) return navGroupMarkup(entry, mobile);
  if (entry.id === 'plugins') return navPluginMarkup(entry, mobile);
  return navLinkMarkup(entry);
}

/** Re-render both the desktop sidebar/header and the mobile tabbar from the theme manifest. */
function applyThemeNavigation() {
  const entries = themeNavEntries();
  const main = document.querySelector('.main-nav');
  const mobile = document.querySelector('.mobile-tabbar');
  if (main) main.innerHTML = entries.map((entry) => navEntryMarkup(entry, false)).join('');
  if (mobile) mobile.innerHTML = entries.map((entry) => navEntryMarkup(entry, true)).join('');
}

function wireThemeNavMenus() {
  const triggers = [...document.querySelectorAll('[data-nav-trigger]')];
  const panels = [...document.querySelectorAll('[data-nav-panel]')];
  if (!triggers.length || !panels.length) return;
  const homes = new Map(panels.map((panel) => [panel, panel.parentElement]));
  const setExpanded = (id, open) => {
    triggers.filter((trigger) => trigger.dataset.navTrigger === id).forEach((trigger) => trigger.setAttribute('aria-expanded', String(open)));
  };
  const closeAll = (except) => {
    panels.forEach((panel) => {
      if (panel === except) return;
      panel.hidden = true;
      panel.classList.remove('mobile-sheet');
      panel.classList.remove('nav-flyout');
      panel.style.left = '';
      panel.style.top = '';
      const home = homes.get(panel);
      if (home && panel.parentElement !== home) home.appendChild(panel);
      setExpanded(panel.dataset.navPanel, false);
    });
  };
  const closePlugin = () => {
    const menu = document.getElementById('plugin-menu');
    if (menu) menu.hidden = true;
    ['plugin-nav', 'plugin-mobile'].forEach((id) => document.getElementById(id)?.setAttribute('aria-expanded', 'false'));
  };
  triggers.forEach((trigger) => {
    trigger.addEventListener('click', (event) => {
      event.stopPropagation();
      const id = trigger.dataset.navTrigger;
      const panel = panels.find((item) => item.dataset.navPanel === id);
      if (!panel) return;
      const willOpen = panel.hidden;
      closeAll(willOpen ? panel : null);
      if (willOpen) closePlugin();
      const mobile = Boolean(trigger.closest('.mobile-tabbar'));
      const leftRail = ['left', 'rail'].includes(document.documentElement.dataset.efNav);
      if (mobile) document.body.appendChild(panel);
      else if (leftRail) {
        document.body.appendChild(panel);
        panel.classList.add('nav-flyout');
      }
      else {
        const home = homes.get(panel);
        if (home) home.appendChild(panel);
      }
      panel.classList.toggle('mobile-sheet', mobile);
      panel.hidden = !willOpen;
      if (willOpen && leftRail && !mobile) {
        const rect = trigger.getBoundingClientRect();
        panel.style.left = `${Math.max(8, Math.min(window.innerWidth - panel.offsetWidth - 8, rect.right + 10))}px`;
        panel.style.top = `${Math.max(8, Math.min(window.innerHeight - panel.offsetHeight - 8, rect.top))}px`;
      }
      setExpanded(id, willOpen);
    });
  });
  panels.forEach((panel) => {
    panel.addEventListener('click', (event) => {
      if (event.target.closest('a[href]')) closeAll();
    });
  });
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-nav-trigger]') || event.target.closest('[data-nav-panel]')) return;
    closeAll();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeAll();
  });
}

function setNav(path) {
  const section = path === '/' ? 'home' : path.startsWith('/folder/') ? 'home' : path.startsWith('/search') ? 'search' : path.startsWith('/files') || path.startsWith('/mid') || path.startsWith('/convert') ? 'files' : path.startsWith('/ensemble') ? 'ensemble' : path.startsWith('/connect') ? 'connect' : path.startsWith('/themes') ? 'themes' : '';
  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === section) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.querySelectorAll('[data-nav-children]').forEach((button) => {
    const active = String(button.dataset.navChildren || '').split(',').includes(section);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
}

function setTitle(title) {
  const tr = (value) => window.EFMD_I18N?.translateText ? window.EFMD_I18N.translateText(value) : value;
  document.title = title ? `${tr(title)} · EFMD` : `EFMD · ${tr('本地媒资库')}`;
}

function updateThemeLabels() {
  const dark = document.documentElement.dataset.theme === 'dark';
  document.querySelectorAll('[data-theme-label]').forEach((el) => {
    const next = dark ? '日间' : '夜间';
    el.textContent = window.EFMD_I18N?.translateText ? window.EFMD_I18N.translateText(next) : next;
  });
}

async function ensureLibrary(force = false) {
  if (state.library && !force) return state.library;
  const data = await api('/api/library');
  state.library = data;
  updateFrame();
  if (data.scan?.scanning) scheduleScanPoll();
  return data;
}

function librarySignature(lib) {
  if (!lib) return '';
  return JSON.stringify({
    counts: lib.counts,
    list: (lib.collections || []).map((c) => [c.id, c.counts?.total, c.updatedAt]),
  });
}

function scheduleScanPoll() {
  if (state.scanTimer) return;
  state.scanTimer = setInterval(async () => {
    try {
      const before = librarySignature(state.library);
      const data = await api('/api/library');
      const changed = librarySignature(data) !== before;
      state.library = data;
      updateFrame();
      const scanning = Boolean(data.scan?.scanning);
      if (scanning) {
        updateInlineScan(data.scan);
        return;
      }
      clearInterval(state.scanTimer);
      state.scanTimer = null;
      updateInlineScan(null);
      toast('媒体库扫描完成。');
      const path = location.pathname;
      if (changed && (path === '/' || path.startsWith('/folder/') || path.startsWith('/connect'))) {
        await route({ keepScroll: true });
      }
    } catch (err) {
      clearInterval(state.scanTimer);
      state.scanTimer = null;
      setNet('offline', '已断开');
      toast('与本地服务的连接中断。');
    }
  }, 1500);
}

function updateInlineScan(scan) {
  const box = document.getElementById('scan-inline');
  if (!box) return;
  if (!scan) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const total = Number(scan.total) || 0;
  const done = Number(scan.done) || 0;
  const p = total ? done / total : 0;
  const bar = box.querySelector('.ef-progress');
  if (bar) {
    bar.style.setProperty('--p', String(p));
    const readout = bar.querySelector('.ef-field');
    if (readout) readout.textContent = `${pad2(Math.round(p * 100))}%`;
  }
  const label = box.querySelector('[data-scan-label]');
  if (label) label.textContent = scan.phase === 'collect' ? '正在读取文件夹' : `正在读取文件 ${done} / ${total}`;
  const bootBar = document.querySelector('.boot .ef-progress');
  if (bootBar) {
    bootBar.style.setProperty('--p', String(p));
    bootBar.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    const bootLabel = bootBar.querySelector('[data-scan-label]');
    if (bootLabel) bootLabel.textContent = scan.phase === 'collect' ? '正在读取文件夹' : `正在读取文件 ${done} / ${total}`;
    const readout = bootBar.parentElement?.querySelector('.ef-field');
    if (readout) readout.textContent = `${done} / ${total || '—'}`;
  }
}

function initRouting() {
  document.addEventListener('click', (event) => {
    const anchor = event.target.closest('a[href]');
    if (!anchor) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (anchor.target && anchor.target !== '_self') return;
    if (anchor.hasAttribute('download')) return;
    const url = new URL(anchor.href, location.href);
    if (url.origin !== location.origin) return;
    if (
      url.pathname.startsWith('/media/') ||
      url.pathname.startsWith('/api/') ||
      url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/rhinelab') ||
      url.pathname.startsWith('/v3')
    )
      return;
    if (url.pathname === location.pathname && url.hash) return;
    event.preventDefault();
    if (url.href === location.href) return;
    history.pushState(null, '', `${url.pathname}${url.search}${url.hash}`);
    route();
  });
  window.addEventListener('popstate', () => route({ fromHistory: true }));
}

function navigateTo(url) {
  if (`${location.pathname}${location.search}` === url) return;
  history.pushState(null, '', url);
  route();
}

async function route({ fromHistory = false, keepScroll = false } = {}) {
  if (state.auth?.enabled && !state.auth.authenticated) { renderLogin(); return; }
  if (/^\/rhinelab(\/|$)/.test(location.pathname) || /^\/v3(\/|$)/.test(location.pathname)) {
    location.replace(`${location.pathname.replace(/^\/v3/, '/rhinelab')}${location.search}`);
    return;
  }
  if (state.midiStop) { try { state.midiStop(); } catch {} state.midiStop = null; }
  const token = ++state.routeToken;
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (path !== '/ensemble') unmountEnsemble();
  if (path !== '/themes/editor' && themeEditorCleanup) {
    try { themeEditorCleanup(); } catch {}
    themeEditorCleanup = null;
  }
  setNav(path);
  try { window.EFMDTheme?.emit?.('route', { path, fromHistory }); } catch {}
  if (!keepScroll && !fromHistory) window.scrollTo({ top: 0, behavior: 'auto' });
  try {
    await ensureLibrary();
    if (token !== state.routeToken) return;
    if (path === '/') {
      setTitle('');
      renderHome();
      return;
    }
    if (path === '/search') {
      setTitle('搜索');
      await renderSearchPage();
      return;
    }
    if (path === '/files') {
      setTitle('文件');
      await renderFilesPage();
      return;
    }
    if (path === '/mid') {
      setTitle('MIDI');
      await renderMidPage();
      return;
    }
    if (path === '/convert') {
      setTitle('转换');
      await renderConvertPage();
      return;
    }
    if (path === '/ensemble') {
      setTitle('合奏');
      await mountEnsemble(app);
      return;
    }
    if (path === '/connect') {
      setTitle('连接');
      await renderConnectPage();
      return;
    }
    if (path === '/themes/editor') {
      setTitle('主题编辑器');
      await renderThemeEditorPage();
      return;
    }
    if (path === '/themes') {
      setTitle('主题');
      await renderThemesPage();
      return;
    }
    if (path.startsWith('/folder/')) {
      const id = decodeURIComponent(path.slice('/folder/'.length));
      await renderCollection(id);
      return;
    }
    renderNotFound();
  } catch (err) {
    if (token !== state.routeToken) return;
    renderError(err);
  }
}

function renderError(err) {
  setNet('offline', '已断开');
  const canSearch = Boolean(window.EFMD?.showDiscovery);
  app.innerHTML = `
    <section class="notice-block">
      <p class="ef-eyebrow slash">Connection / 连接</p>
      <h1 class="ef-sheet-head" style="display:block;border-bottom:1px solid var(--ef-ink);font-size:2rem;margin:0.5rem 0 1rem">无法读取媒体库</h1>
      <p class="ef-notice" data-flag="注意">${esc(err.message || '本地服务没有响应。')} 请确认这台电脑上的服务仍在运行，手机与电脑连接同一个 Wi-Fi。</p>
      <p class="ef-actions">
        <button class="ef-btn go" type="button" id="retry-load">重新连接</button>
        ${canSearch ? '<button class="ef-btn" type="button" id="retry-discover">重新搜索服务器</button>' : ''}
      </p>
    </section>`;
  document.getElementById('retry-load')?.addEventListener('click', () => boot());
  document.getElementById('retry-discover')?.addEventListener('click', () => window.EFMD.showDiscovery());
}

function renderNotFound() {
  app.innerHTML = `
    <section class="notice-block">
      <p class="ef-eyebrow slash">404 / Not Found</p>
      <h1 style="font-size:2.5rem;margin:0.4rem 0 0.8rem">没有这个页面</h1>
      <p class="ef-empty">地址可能已经改变。回到资料库，重新选择一个文件夹。</p>
      <p class="ef-actions"><a class="ef-btn go" href="/" data-link>回到资料库</a></p>
    </section>`;
}

/* ------------------------------------------------------------------ *
 * Home
 * ------------------------------------------------------------------ */

function latestCollection() {
  const list = state.library?.collections || [];
  return [...list].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))[0] || null;
}

function renderScanning(lib) {
  const scan = lib.scan || {};
  const total = Number(scan.total) || 0;
  const done = Number(scan.done) || 0;
  const p = total ? done / total : 0;
  app.innerHTML = `
    <section class="boot" role="status" aria-live="polite">
      <p class="ef-eyebrow slash">Reading Library / 读取媒体库</p>
      <p class="boot-title">正在整理文件夹</p>
      <p class="ef-empty">第一次打开会读取文件的尺寸、时长与音乐标签，之后会快很多。</p>
      <div class="ef-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}" style="--p:${p}">
        <span class="ef-eyebrow" data-scan-label>正在读取文件夹</span><span class="ef-field">${pad2(Math.round(p * 100))}%</span><i></i>
      </div>
      <p class="ef-field">${done} / ${total || '—'}</p>
    </section>`;
  updateInlineScan(scan);
}

function renderHome() {
  const lib = state.library;
  if (!lib) return;
  if (lib.scan?.error && !lib.collections?.length) {
    app.innerHTML = `
      <section class="notice-block">
        <p class="ef-eyebrow slash">Library / 媒体库</p>
        <h1 style="font-size:2.2rem;margin:0.4rem 0 1rem">没有找到媒体库目录</h1>
        <p class="ef-notice" data-flag="路径">${esc(lib.scan.error)}</p>
        <p class="ef-empty">在项目根目录运行服务，或使用 <code>--library "D:\\你的文件夹"</code> 指定媒体库路径。</p>
      </section>`;
    return;
  }
  if (lib.scan?.scanning && !lib.collections?.length) {
    renderScanning(lib);
    return;
  }

  const latest = latestCollection();
  const imageCollections = (lib.collections || []).filter((c) => c.coverUrl && c.counts.images > 0).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  const featured = imageCollections[0] || latest;
  const counts = lib.counts || { collections: 0, images: 0, tracks: 0, items: 0 };
  const cover = featured?.coverUrl || '';
  const updated = latest ? fmtDate(latest.updatedAt) : '—';
  const scanNote = lib.scan?.scanning
    ? `<div id="scan-inline" class="scan-progress"><p class="ef-eyebrow slash">Scanning / 正在扫描</p><div class="ef-progress is-unknown" role="progressbar" aria-label="正在扫描媒体库"><span class="ef-eyebrow" data-scan-label>正在读取文件</span><span class="ef-field">—</span><i></i></div></div>`
    : '';

  app.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <p class="ef-eyebrow slash">Local Media Archive / ${new Date().getFullYear()}</p>
        <h1 class="ef-wordmark hero-wordmark" aria-label="ARCHIVE LOCAL">
          <span class="solid ef-in-drive">ARCHIVE</span>
          <span class="hollow ef-in-drive" aria-hidden="true" style="animation-delay:120ms">LOCAL</span>
        </h1>
        <p class="hero-cn">本地媒资库</p>
        <p class="hero-lede">这台机器上的图像与音乐，按文件夹归档。打开文件夹，按文件时间翻阅；不经过云端，也不上传任何内容。</p>
        <ul class="ef-facts">
          <li><span class="ef-field">文件夹</span> ${count(counts.collections)}</li>
          <li><span class="ef-field">图像</span> ${count(counts.images)}</li>
          <li><span class="ef-field">曲目</span> ${count(counts.tracks)}</li>
          ${counts.videos ? `<li><span class="ef-field">视频</span> ${count(counts.videos)}</li>` : ''}
          <li><span class="ef-field">更新</span> ${updated}</li>
        </ul>
        <div class="ef-actions hero-actions">
          <a class="ef-btn go" href="#index">浏览文件夹 <span class="sub">${pad2(counts.collections)}</span></a>
          <a class="ef-btn" href="/search" data-link>搜索全部</a>
        </div>
        ${scanNote}
      </div>
      <div class="hero-visual">
        ${featured ? `
        <figure class="ef-frame hero-frame">
          <span class="hero-frame-no">No.${pad2((lib.collections.findIndex((c) => c.id === featured.id) + 1) || 1)}</span>
          <div class="window">${cover ? `<img src="${esc(cover)}" alt="${esc(featured.name)} 的封面" />` : `<div class="cover-fallback">NO COVER</div>`}</div>
          <figcaption class="ef-plate">
            <b>${esc(featured.name)}</b>
            <span>${dateRange(featured)} │ ${countUnit(featured)}</span>
          </figcaption>
        </figure>
        <div class="hero-latest">
          <div>
            <p class="ef-eyebrow slash" style="margin:0 0 0.25rem">From the archive</p>
            <a href="/folder/${encodeURIComponent(featured.id)}" data-link>${esc(featured.name)}</a>
          </div>
          <p class="ef-field">${fmtDateTime(featured.updatedAt)}<br />${fmtBytes(featured.bytes)}</p>
        </div>` : ''}
      </div>
    </section>

    <section class="library-section" id="index">
      <div class="section-head">
        <div class="ef-pair"><span class="ef-eyebrow slash">Index / Folders</span><span>文件夹</span></div>
        <p class="ef-field"><span id="folder-visible-count">${count(counts.collections)}</span> / ${count(counts.collections)}</p>
      </div>
      <div class="index-tools">
        <div class="filter-chips" role="group" aria-label="按类型筛选">
          <button class="ef-chip" type="button" data-filter="all" aria-pressed="true">全部 <span class="n">${count(counts.collections)}</span></button>
          <button class="ef-chip" type="button" data-filter="image" aria-pressed="false">图像 <span class="n">${count(lib.collections.filter((c) => c.kind === 'image').length)}</span></button>
          <button class="ef-chip" type="button" data-filter="music" aria-pressed="false">音乐 <span class="n">${count(lib.collections.filter((c) => c.kind === 'music').length)}</span></button>
          <button class="ef-chip" type="button" data-filter="mixed" aria-pressed="false">混合 <span class="n">${count(lib.collections.filter((c) => c.kind === 'mixed').length)}</span></button>
        </div>
        <label class="ef-search index-search"><input id="index-search" type="search" placeholder="筛选文件夹名称" aria-label="筛选文件夹名称" value="${esc(state.homeQuery)}" /></label>
        <button class="ef-btn small" type="button" id="home-rescan">重新扫描</button>
      </div>
      <ol class="folder-list" id="folder-list"></ol>
    </section>`;

  updateFrame();
  document.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.homeFilter = btn.dataset.filter;
      document.querySelectorAll('[data-filter]').forEach((b) => {
        const on = b.dataset.filter === state.homeFilter;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      renderFolderRows();
    });
  });
  const search = document.getElementById('index-search');
  let timer = null;
  search?.addEventListener('input', () => {
    state.homeQuery = search.value;
    clearTimeout(timer);
    timer = setTimeout(renderFolderRows, 90);
  });
  document.getElementById('home-rescan')?.addEventListener('click', rescanLibrary);
  renderFolderRows();
  if (lib.scan?.scanning) {
    updateInlineScan(lib.scan);
    scheduleScanPoll();
  }
}

function renderFolderRows() {
  const listEl = document.getElementById('folder-list');
  if (!listEl || !state.library) return;
  const all = state.library.collections || [];
  let rows = [...all];
  if (state.homeFilter !== 'all') rows = rows.filter((c) => c.kind === state.homeFilter);
  if (state.homeQuery.trim()) {
    const q = state.homeQuery.trim().toLocaleLowerCase('zh-CN');
    rows = rows.filter((c) => c.name.toLocaleLowerCase('zh-CN').includes(q));
  }
  if (state.homeSort === 'updated') rows.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  const indexOf = new Map(all.map((c, i) => [c.id, i + 1]));
  const visible = document.getElementById('folder-visible-count');
  if (visible) visible.textContent = count(rows.length);

  if (!all.length) {
    listEl.innerHTML = `
      <li style="padding:2rem 0">
        <p class="ef-empty">媒体库还没有内容。把图像或音乐文件夹放进 <code>library/</code>，然后重新扫描。</p>
        <p class="ef-actions"><button class="ef-btn go" type="button" id="empty-rescan">重新扫描媒体库</button></p>
      </li>`;
    document.getElementById('empty-rescan')?.addEventListener('click', rescanLibrary);
    return;
  }
  if (!rows.length) {
    listEl.innerHTML = '<li style="padding:2rem 0"><p class="ef-empty">没有符合这个筛选的文件夹。换一个类型或清空搜索。</p></li>';
    return;
  }

  listEl.innerHTML = rows
    .map((c) => {
      const seen = new Set();
      const previews = (c.preview || [])
        .filter((p) => {
          const key = p.thumb || p.id;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .slice(0, 3)
        .map((p) => (p.thumb ? `<img src="${esc(p.thumb)}" alt="" loading="lazy" />` : `<span class="no-art">NO ART</span>`))
        .join('');
      return `
      <li>
        <a class="folder-row" href="/folder/${encodeURIComponent(c.id)}" data-link>
          <span class="folder-no">No.${pad2(indexOf.get(c.id) || 0)}</span>
          <span class="folder-title">
            <b>${esc(c.name)}</b>
            <small>${dateRange(c)} │ ${fmtBytes(c.bytes)}</small>
          </span>
          <span class="folder-previews" aria-hidden="true">${previews || '<span class="no-art">NO ART</span>'}</span>
          <span class="folder-kind kind-${esc(c.kind)}">${kindLabel(c.kind)}</span>
          <span class="folder-count"><b>${count(c.counts.total)}</b><span>${c.kind === 'music' ? '首' : c.kind === 'image' ? '张' : c.kind === 'video' ? '段' : '项'}</span>${state.folderNotes[c.id]?.text ? '<i class="folder-note-dot" title="有文件夹笔记">笔</i>' : ''}</span>
          <span class="folder-open">打开</span>
        </a>
      </li>`;
    })
    .join('');
}

async function rescanLibrary() {
  try {
    await api('/api/rescan', { method: 'POST' });
    toast('已开始重新扫描。');
    state.library = await api('/api/library');
    updateFrame();
    scheduleScanPoll();
    await route({ keepScroll: true });
  } catch (err) {
    toast(err.message || '无法开始扫描。');
  }
}

/* ------------------------------------------------------------------ *
 * Collection detail
 * ------------------------------------------------------------------ */

async function renderCollection(id) {
  const data = await api(`/api/collections/${encodeURIComponent(id)}`);
  const collection = data.collection;
  state.detail = collection;
  state.photoSort = 'desc';
  const index = (state.library?.collections.findIndex((c) => c.id === id) ?? -1) + 1;
  const images = collection.items.filter((i) => i.kind === 'image');
  const tracks = collection.items.filter((i) => i.kind === 'audio');
  const videos = collection.items.filter((i) => i.kind === 'video');
  const hasMusic = tracks.length > 0;
  const primary = hasMusic
    ? `<button class="ef-btn go" type="button" id="detail-play">播放全部 <span class="sub">${count(tracks.length)} 首</span></button>`
    : images.length
      ? `<button class="ef-btn go" type="button" id="detail-browse">从最新看起</button>`
      : '';
  const secondaryParts = [];
  if (hasMusic && images.length) secondaryParts.push('<a class="ef-btn" href="#photos">查看图像</a>');
  if (videos.length) secondaryParts.push('<a class="ef-btn" href="#videos">查看视频</a>');
  const secondary = secondaryParts.join('');
  const primaryArtist = tracks.find((t) => t.artist)?.artist || '';
  const album = tracks.find((t) => t.album)?.album || '';
  const year = tracks.find((t) => t.year)?.year || '';
  const totalTime = totalDuration(tracks);

  const aside = hasMusic
    ? `<aside class="collection-aside">
        <div class="cover-panel">
          <div class="cover-frame">
            ${collection.coverUrl ? `<img src="${esc(collection.coverUrl)}" alt="${esc(collection.name)} 的封面" />` : `<div class="cover-fallback">NO COVER</div>`}
          </div>
          <div class="cover-caption">
            <h2>${esc(primaryArtist || album || collection.name)}</h2>
            <p>${esc(album || collection.name)}${year ? ` │ ${year}` : ''}</p>
          </div>
          <ul class="ef-ledger aside-ledger">
            <li><span>曲目</span><span class="ef-field">${count(tracks.length)} 首</span></li>
            <li><span>总时长</span><span class="ef-field">${fmtDuration(totalTime)}</span></li>
            ${images.length ? `<li><span>图像</span><span class="ef-field">${count(images.length)} 张</span></li>` : ''}
            <li><span>占用</span><span class="ef-field">${fmtBytes(collection.bytes)}</span></li>
          </ul>
          <p class="aside-path">library / ${esc(collection.rel || collection.name)}</p>
        </div>
      </aside>`
    : '';

  const imageBlock = images.length
    ? `<section class="collection-block" id="photos">
        <div class="block-head">
          <h2>图像 <span class="ef-field">${count(images.length)} 张</span></h2>
          <div class="ef-field">
            <span>按文件时间</span>
            <button class="sort-btn" type="button" id="photo-sort">最新在前 ↓</button>
          </div>
        </div>
        <div class="photo-grid" id="photo-grid"></div>
      </section>`
    : '';

  const videoBlock = videos.length
    ? `<section class="collection-block" id="videos">
        <div class="block-head">
          <h2>视频 <span class="ef-field">${count(videos.length)} 段</span></h2>
          <div class="ef-field"><span>按文件时间</span><span>最新在前 ↓</span></div>
        </div>
        <div class="video-grid" id="video-grid">
          ${videos
            .map(
              (item, i) => `<button class="video-card" type="button" data-video-index="${i}">
                <span class="video-shot"><img src="${videoFrames(item, 720).cover}" alt="${esc(item.name)} 封面" loading="lazy" onerror="this.remove()" /><span class="video-play" aria-hidden="true">${svgPlay}</span><span class="video-duration">${fmtDuration(item.duration)}</span></span>
                <span class="video-caption"><span class="name">${esc(item.name)}</span><time>${fmtDate(item.time)}</time></span>
              </button>`,
            )
            .join('')}
        </div>
      </section>`
    : '';

  const emptyBlock = !images.length && !tracks.length && !videos.length
    ? `<section class="collection-block empty-collection"><div class="block-head"><h2>空文件夹 <span class="ef-field">Empty</span></h2></div><p class="ef-empty">这个文件夹还没有媒体。可以在文件页上传图片、音频或 LRC，也可以直接放入文件夹。</p></section>`
    : '';

  const trackBlock = hasMusic
    ? `<section class="collection-block" id="tracks">
        <div class="block-head">
          <h2>曲目 <span class="ef-field">${count(tracks.length)} 首 │ ${fmtDuration(totalTime)}</span></h2>
          <div class="ef-field"><span>按文件时间</span><span>最新在前 ↓</span></div>
        </div>
        <ol class="tracklist" id="tracklist">
          ${tracks
            .map((item, i) => {
              const no = String(i + 1).padStart(2, '0');
              return `
              <li>
                <button class="track-row" type="button" data-track-index="${i}" data-track-id="${esc(item.id)}">
                  <span class="track-play" aria-hidden="true">${svgPlay}</span>
                  <span class="track-no">${no}</span>
                  <span class="track-main">
                    <span class="track-name">${esc(item.name)}</span>
                    <span class="track-sub">
                      <span>${esc(item.artist || '未标注作者')}</span>
                      ${item.album ? `<span class="album">│ ${esc(item.album)}</span>` : ''}
                    </span>
                  </span>
                  <span class="track-badges">
                    ${item.hasLyrics ? '<span class="track-badge">词</span>' : ''}
                    <span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>
                  </span>
                  <span class="track-duration">${fmtDuration(item.duration)}</span>
                </button>
              </li>`;
            })
            .join('')}
        </ol>
      </section>`
    : '';

  app.innerHTML = `
    <article class="collection">
      <p class="collection-crumb ef-field">
        <a href="/" data-link>全部文件夹</a>
        <span>No.${pad2(index || 1)}</span>
        <span>${kindLabel(collection.kind)}</span>
      </p>
      <div class="collection-title-row">
        <div>
          <p class="ef-eyebrow slash">Collection / ${esc(collection.rel || collection.name)}</p>
          <h1 class="collection-title">${esc(collection.name)}</h1>
        </div>
        <div class="ef-actions">${primary}${secondary}${canWriteNow() ? '<label class="ef-btn" for="collection-file" id="collection-upload">上传文件 <span class="sub">↑</span></label><input type="file" id="collection-file" accept="image/*,audio/*,video/*,.lrc,.mkv,.m4v" multiple class="file-input-hidden" />' : ''}</div>
      </div>
      <ul class="ef-facts collection-fields">
        <li>${count(collection.counts.total)} 项</li>
        <li>${dateRange(collection)}</li>
        <li>${fmtBytes(collection.bytes)}</li>
        <li>更新 ${fmtDateTime(collection.updatedAt)}</li>
      </ul>
      <section class="folder-notes">
        <div class="folder-notes-head">
          <span class="ef-eyebrow slash">Folder notes / 文件夹笔记</span>
          <span class="ef-field" id="folder-note-state">${state.folderNotes[collection.id]?.updatedAt ? `上次保存 ${new Date(state.folderNotes[collection.id].updatedAt).toLocaleString('zh-CN', { hour12: false })}` : '还没有笔记'}</span>
        </div>
        <textarea id="folder-note" rows="2" placeholder="给这个文件夹写点笔记：来源、整理进度、备注…" aria-label="文件夹笔记">${esc(folderNoteFor(collection.id))}</textarea>
        <div class="folder-notes-actions">
          <button class="ef-btn small" type="button" id="folder-note-save">保存笔记</button>
        </div>
      </section>
      <div class="ef-tri" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="collection-body ${hasMusic ? 'has-aside' : ''}">
        ${aside}
        <div class="collection-main">
          ${videoBlock}
          ${imageBlock}
          ${emptyBlock}
          ${trackBlock}
        </div>
      </div>
    </article>`;

  setTitle(collection.name);
  state.currentPhotos = [...images].sort((a, b) => new Date(b.time) - new Date(a.time));
  if (images.length) renderPhotoGrid();
  syncPlayerToRows();

  document.getElementById('detail-play')?.addEventListener('click', () => {
    if (!tracks.length) return;
    playQueue(tracks, 0, collection);
  });
  const collectionInput = document.getElementById('collection-file');
  collectionInput?.addEventListener('change', () => {
    const files = [...collectionInput.files];
    collectionInput.value = '';
    if (files.length) uploadFilesTo('/api/upload?collection=' + encodeURIComponent(collection.id), files);
  });
  document.getElementById('detail-browse')?.addEventListener('click', () => {
    openViewer(state.currentPhotos, 0);
  });
  document.getElementById('photo-sort')?.addEventListener('click', () => {
    state.photoSort = state.photoSort === 'desc' ? 'asc' : 'desc';
    const btn = document.getElementById('photo-sort');
    if (btn) btn.textContent = state.photoSort === 'desc' ? '最新在前 ↓' : '最早在前 ↑';
    renderPhotoGrid();
  });
  const folderNote = document.getElementById('folder-note');
  const folderNoteState = document.getElementById('folder-note-state');
  let folderNoteTimer;
  const saveFolderNote = async () => {
    if (!folderNote) return;
    if (folderNoteState) folderNoteState.textContent = '保存中…';
    try {
      const response = await fetch(`/api/folder-notes/${encodeURIComponent(collection.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: folderNote.value.trim() }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      if (folderNote.value.trim()) state.folderNotes[collection.id] = { text: folderNote.value.trim(), updatedAt: data.updatedAt || new Date().toISOString() };
      else delete state.folderNotes[collection.id];
      if (folderNoteState) folderNoteState.textContent = folderNote.value.trim() ? `已保存 · ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}` : '已清空';
    } catch {
      if (folderNoteState) folderNoteState.textContent = '保存失败，请稍后重试';
    }
  };
  document.getElementById('folder-note-save')?.addEventListener('click', () => { clearTimeout(folderNoteTimer); void saveFolderNote(); });
  folderNote?.addEventListener('input', () => { clearTimeout(folderNoteTimer); folderNoteTimer = setTimeout(() => void saveFolderNote(), 1200); });

  document.getElementById('video-grid')?.addEventListener('click', (event) => {
    const card = event.target.closest('[data-video-index]');
    if (!card) return;
    openVideo(videos[Number(card.dataset.videoIndex)], videos);
  });
  document.getElementById('photo-grid')?.addEventListener('click', (event) => {
    const card = event.target.closest('[data-photo-index]');
    if (!card) return;
    openViewer(state.currentPhotos, Number(card.dataset.photoIndex));
  });
  document.getElementById('tracklist')?.addEventListener('click', (event) => {
    const row = event.target.closest('[data-track-index]');
    if (!row) return;
    const i = Number(row.dataset.trackIndex);
    if (state.playing.collectionId === collection.id && state.playing.index === i) {
      togglePlay();
      return;
    }
    playQueue(tracks, i, collection);
  });

  const query = new URLSearchParams(location.search);
  const playId = query.get('play');
  const imageId = query.get('image');
  if (playId) {
    const i = tracks.findIndex((t) => t.id === playId);
    if (i >= 0) playQueue(tracks, i, collection);
    history.replaceState(null, '', `/folder/${encodeURIComponent(collection.id)}`);
  } else if (imageId) {
    const i = state.currentPhotos.findIndex((p) => p.id === imageId);
    if (i >= 0) openViewer(state.currentPhotos, i);
    history.replaceState(null, '', `/folder/${encodeURIComponent(collection.id)}`);
  }
}

function renderPhotoGrid() {
  const grid = document.getElementById('photo-grid');
  if (!grid) return;
  const images = [...(state.detail?.items || []).filter((i) => i.kind === 'image')];
  images.sort((a, b) => (state.photoSort === 'desc' ? new Date(b.time) - new Date(a.time) : new Date(a.time) - new Date(b.time)));
  state.currentPhotos = images;
  grid.innerHTML = images
    .map((item, i) => {
      const ratio = item.width && item.height ? `${item.width} / ${item.height}` : '4 / 3';
      return `
      <button class="photo-card" type="button" data-photo-index="${i}" aria-label="查看 ${esc(item.name)}">
        <span class="photo-shell" style="aspect-ratio:${ratio}">
          <img src="${esc(item.thumb)}" alt="${esc(item.name)}" loading="lazy" decoding="async" />
          <span class="photo-no">No.${pad2(i + 1)}</span>
        </span>
        <span class="photo-caption">
          <span class="name">${esc(item.name)}</span>
          <time datetime="${esc(item.time)}">${fmtDate(item.time)}</time>
        </span>
      </button>`;
    })
    .join('');
}

/* ------------------------------------------------------------------ *
 * Notes — per-media notes persisted on the server (data/notes.json)
 * ------------------------------------------------------------------ */
async function loadNotes() {
  try {
    const data = await api('/api/notes');
    state.notes = data.notes || {};
    state.folderNotes = data.folders || {};
  } catch {}
}
function noteFor(id) {
  return state.notes[id]?.text || '';
}
function folderNoteFor(id) {
  return state.folderNotes[id]?.text || '';
}
function renderNoteInto(item, areaId, stateId) {
  const editor = document.getElementById(areaId);
  if (editor) editor.value = noteFor(item.id);
  const status = document.getElementById(stateId);
  const updatedAt = state.notes[item.id]?.updatedAt;
  if (status) status.textContent = updatedAt ? `上次保存 ${new Date(updatedAt).toLocaleString('zh-CN', { hour12: false })}` : '还没有笔记';
}
const noteTimers = new Map();
async function saveNoteText(id, editor, statusEl) {
  if (!id || !editor) return;
  const text = editor.value.trim();
  if (statusEl) statusEl.textContent = '保存中…';
  try {
    const response = await fetch(`/api/notes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();
    if (text) state.notes[id] = { text, updatedAt: data.updatedAt || new Date().toISOString() };
    else delete state.notes[id];
    if (statusEl) statusEl.textContent = text ? `已保存 · ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}` : '已清空';
  } catch {
    if (statusEl) statusEl.textContent = '保存失败，请稍后重试';
  }
}
function wireNoteEditor(editorId, saveId, statusId, getItem) {
  const editor = document.getElementById(editorId);
  const save = document.getElementById(saveId);
  if (!editor || !save) return;
  const status = document.getElementById(statusId);
  save.addEventListener('click', () => {
    const item = getItem();
    if (!item) return;
    clearTimeout(noteTimers.get(editorId));
    void saveNoteText(item.id, editor, status);
  });
  editor.addEventListener('input', () => {
    const item = getItem();
    if (!item) return;
    clearTimeout(noteTimers.get(editorId));
    noteTimers.set(editorId, setTimeout(() => void saveNoteText(item.id, editor, status), 1200));
  });
}

/* ------------------------------------------------------------------ *
 * Video player
 * ------------------------------------------------------------------ */
function videoFrames(item, width) {
  return {
    cover: `/api/poster/${encodeURIComponent(item.id)}?frame=cover&w=${width}`,
    mid: `/api/poster/${encodeURIComponent(item.id)}?frame=mid&w=${width}`,
    tail: `/api/poster/${encodeURIComponent(item.id)}?frame=tail&w=${width}`,
  };
}
function openVideo(item, list = [item]) {
  if (!item) return;
  state.videoList = list.filter((i) => i.kind === 'video');
  state.videoItem = item;
  const index = Math.max(0, state.videoList.findIndex((i) => i.id === item.id));
  const video = document.getElementById('video-el');
  const empty = document.getElementById('video-empty');
  if (video) {
    video.src = `/media/${encodeURIComponent(item.id)}`;
    video.poster = videoFrames(item, 960).cover;
    empty.hidden = true;
    video.hidden = false;
  }
  document.getElementById('video-folder').textContent = item.collectionName || state.detail?.name || '—';
  document.getElementById('video-title').textContent = item.name;
  document.getElementById('video-name').textContent = item.name;
  document.getElementById('video-index').textContent = `VIDEO ${pad2(index + 1)} / ${pad2(state.videoList.length)}`;
  document.getElementById('video-dims').textContent = item.width && item.height ? `${item.width} × ${item.height}` : '尺寸未知';
  document.getElementById('video-duration').textContent = fmtDuration(item.duration);
  document.getElementById('video-codec').textContent = [String(item.ext || '').replace('.', '').toUpperCase(), item.codec || 'VIDEO'].join(' · ');
  const download = document.getElementById('video-download');
  if (download) {
    download.href = `/api/download/${encodeURIComponent(item.id)}`;
    download.setAttribute('download', item.fileName || item.name);
  }
  renderNoteInto(item, 'video-note', 'video-note-state');
  if (!videoEl.open) videoEl.showModal();
}
function closeVideo() {
  const video = document.getElementById('video-el');
  if (video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  if (videoEl.open) videoEl.close();
}
function wireVideo() {
  document.getElementById('video-close')?.addEventListener('click', closeVideo);
  document.getElementById('video-el')?.addEventListener('error', () => {
    document.getElementById('video-empty').hidden = false;
    document.getElementById('video-el').hidden = true;
  });
  videoEl.addEventListener('click', (event) => { if (event.target === videoEl) closeVideo(); });
  videoEl.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeVideo(); });
}

/* ------------------------------------------------------------------ *
 * AI generation (sd-webui extension)
 * ------------------------------------------------------------------ */
const sdEl = {
  dialog: document.getElementById('sdwebui'),
  form: document.getElementById('sd-form'),
  prompt: document.getElementById('sd-prompt'),
  negative: document.getElementById('sd-negative'),
  model: document.getElementById('sd-model'),
  sampler: document.getElementById('sd-sampler'),
  steps: document.getElementById('sd-steps'),
  width: document.getElementById('sd-width'),
  height: document.getElementById('sd-height'),
  cfg: document.getElementById('sd-cfg'),
  batch: document.getElementById('sd-batch'),
  seed: document.getElementById('sd-seed'),
  folder: document.getElementById('sd-folder'),
  save: document.getElementById('sd-save'),
  badge: document.getElementById('sd-badge'),
  status: document.getElementById('sd-status'),
  progress: document.getElementById('sd-progress'),
  progressFill: document.getElementById('sd-progress-fill'),
  progressText: document.getElementById('sd-progress-text'),
  results: document.getElementById('sd-results'),
  generate: document.getElementById('sd-generate'),
  mode: document.getElementById('sd-mode'),
};
const sd = { mode: 'txt2img', itemId: null, itemName: '', busy: false, loaded: false, timer: 0 };

function sdStatus(text, ok) {
  if (!sdEl.badge) return;
  sdEl.badge.textContent = text;
  sdEl.badge.dataset.ok = ok === true ? 'yes' : ok === false ? 'no' : 'wait';
  if (sdEl.status) sdEl.status.textContent = ok === false ? text : '';
}

async function sdRefreshStatus() {
  sdStatus('连接中…', null);
  try {
    const response = await fetch('/api/ext/sd-webui/status', { cache: 'no-store' });
    const data = await response.json();
    if (!data.ok) {
      sdStatus(data.message || 'SD WebUI 未启动', false);
      return data;
    }
    if (sdEl.model) {
      const current = sdEl.model.value;
      sdEl.model.innerHTML = (data.models || []).map((m) => `<option value="${esc(m.title)}">${esc(m.title)}</option>`).join('');
      if (current) sdEl.model.value = current;
    }
    if (sdEl.sampler) {
      const current = sdEl.sampler.value;
      sdEl.sampler.innerHTML = (data.samplers || []).map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join('');
      if (current && (data.samplers || []).includes(current)) sdEl.sampler.value = current;
    }
    if (sdEl.folder && !sdEl.folder.value) sdEl.folder.value = data.defaultFolder || 'AI 生成';
    sdStatus(`已连接 · ${(data.models || []).length} 模型`, true);
    sd.loaded = true;
    return data;
  } catch (error) {
    sdStatus('扩展未加载', false);
    return null;
  }
}

function sdRestoreForm() {
  try {
    const saved = JSON.parse(localStorage.getItem('efmdSdForm') || '{}');
    if (saved.prompt) sdEl.prompt.value = saved.prompt;
    if (saved.negative) sdEl.negative.value = saved.negative;
    if (saved.steps) sdEl.steps.value = saved.steps;
    if (saved.width) sdEl.width.value = saved.width;
    if (saved.height) sdEl.height.value = saved.height;
    if (saved.cfg) sdEl.cfg.value = saved.cfg;
    if (saved.batch) sdEl.batch.value = saved.batch;
    if (saved.seed !== undefined) sdEl.seed.value = saved.seed;
    if (saved.folder) sdEl.folder.value = saved.folder;
    if (saved.save !== undefined) sdEl.save.checked = Boolean(saved.save);
    if (saved.sampler) sdEl.sampler.dataset.wanted = saved.sampler;
    if (saved.model) sdEl.model.dataset.wanted = saved.model;
  } catch {}
}

function sdPersistForm() {
  try {
    localStorage.setItem('efmdSdForm', JSON.stringify({
      prompt: sdEl.prompt.value,
      negative: sdEl.negative.value,
      model: sdEl.model.value,
      sampler: sdEl.sampler.value,
      steps: sdEl.steps.value,
      width: sdEl.width.value,
      height: sdEl.height.value,
      cfg: sdEl.cfg.value,
      batch: sdEl.batch.value,
      seed: sdEl.seed.value,
      folder: sdEl.folder.value,
      save: sdEl.save.checked,
    }));
  } catch {}
}

function openSd(mode = 'txt2img', itemId = null, itemName = '') {
  sd.mode = mode;
  sd.itemId = itemId;
  sd.itemName = itemName;
  if (sdEl.mode) sdEl.mode.textContent = mode === 'img2img' ? 'IMG2IMG' : 'TXT2IMG';
  if (sdEl.dialog && !sdEl.dialog.open) sdEl.dialog.showModal();
  if (!sd.loaded) {
    sdRestoreForm();
    sdRefreshStatus().then(() => {
      if (sdEl.model?.dataset.wanted) { sdEl.model.value = sdEl.model.dataset.wanted; delete sdEl.model.dataset.wanted; }
      if (sdEl.sampler?.dataset.wanted) { sdEl.sampler.value = sdEl.sampler.dataset.wanted; delete sdEl.sampler.dataset.wanted; }
    });
  }
  if (mode === 'img2img') {
    sdEl.results.innerHTML = `<p class="ef-empty">图生图 · 源图：${esc(itemName || '当前图片')}。调整提示词与重绘幅度后生成。</p>`;
    sdStatus('图生图模式', null);
  } else if (!sdEl.results.querySelector('figure')) {
    sdEl.results.innerHTML = '<p class="ef-empty">生成结果会显示在这里；勾选保存后会直接归档进媒体库。</p>';
  }
  sdEl.prompt?.focus();
}

function sdStartPolling() {
  sdStopPolling();
  sdEl.progress.hidden = false;
  sdEl.progressFill.style.width = '2%';
  sdEl.progressText.textContent = '0%';
  sd.timer = window.setInterval(async () => {
    try {
      const response = await fetch('/api/ext/sd-webui/progress', { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      const percent = Math.round((Number(data.progress) || 0) * 100);
      sdEl.progressFill.style.width = `${Math.max(2, percent)}%`;
      const eta = data.eta_relative ? Math.max(0, Math.round(data.eta_relative)) : null;
      sdEl.progressText.textContent = eta ? `${percent}% · 约 ${eta}s` : `${percent}%`;
    } catch {}
  }, 1200);
}

function sdStopPolling() {
  if (sd.timer) window.clearInterval(sd.timer);
  sd.timer = 0;
  if (sdEl.progress) sdEl.progress.hidden = true;
}

function sdRenderResults(data) {
  const figures = (data.images || []).map((b64, index) => {
    const saved = (data.saved || [])[index];
    const caption = saved
      ? `#${String(index + 1).padStart(2, '0')} · ${esc(saved.name)}${saved.item ? ' · 已归档' : ''}`
      : `#${String(index + 1).padStart(2, '0')} · 未保存`;
    const open = saved?.item ? `<button class="ef-btn small" type="button" data-sd-open="${esc(saved.item.id)}">在库中查看</button>` : '';
    return `<figure><img src="data:image/png;base64,${b64}" alt="生成结果 ${index + 1}" /><figcaption><span>${caption}</span>${open}</figcaption></figure>`;
  });
  sdEl.results.innerHTML = figures.length ? figures.join('') : '<p class="ef-empty">没有返回图像。</p>';
}

async function sdGenerate(event) {
  event?.preventDefault();
  if (sd.busy) return;
  const prompt = sdEl.prompt.value.trim();
  if (!prompt) {
    sdStatus('请先写提示词', false);
    sdEl.prompt.focus();
    return;
  }
  sd.busy = true;
  sdEl.generate.disabled = true;
  sdPersistForm();
  sdStatus('生成中…', null);
  sdStartPolling();
  const payload = {
    prompt,
    negativePrompt: sdEl.negative.value,
    model: sdEl.model.value,
    sampler: sdEl.sampler.value,
    steps: Number(sdEl.steps.value) || 22,
    width: Number(sdEl.width.value) || 512,
    height: Number(sdEl.height.value) || 512,
    cfgScale: Number(sdEl.cfg.value) || 7,
    batchSize: Number(sdEl.batch.value) || 1,
    seed: Number(sdEl.seed.value),
    folder: sdEl.folder.value,
    saveToLibrary: sdEl.save.checked,
  };
  if (sd.mode === 'img2img') {
    payload.itemId = sd.itemId;
    payload.denoisingStrength = Number(sdEl.cfg.dataset.denoise || 0.6);
  }
  try {
    const response = await fetch(`/api/ext/sd-webui/${sd.mode === 'img2img' ? 'img2img' : 'txt2img'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok || data.ok === false) throw new Error(data.message || '生成失败');
    sdRenderResults(data);
    sdStatus(`完成 · seed ${data.seed ?? '—'}`, true);
    if (typeof refreshLibrary === 'function') refreshLibrary();
  } catch (error) {
    sdStatus(error.message, false);
    sdEl.results.innerHTML = `<p class="ef-empty">${esc(error.message)}</p>`;
  } finally {
    sdStopPolling();
    sd.busy = false;
    sdEl.generate.disabled = false;
  }
}

let pluginMenuLoaded = false;
async function loadPluginMenu() {
  const menu = document.getElementById('plugin-menu');
  if (!menu) return;
  menu.innerHTML = '<p class="ef-empty">加载中…</p>';
  try {
    const response = await fetch('/api/extensions', { cache: 'no-store' });
    const data = await response.json();
    const items = (data.loaded || []).filter((entry) => entry.ui);
    const errors = (data.errors || []).map((entry) => `<p class="plugin-error"><strong>${esc(entry.id)}</strong> 加载失败：${esc(String(entry.error || '').slice(0, 120))}</p>`).join('');
    if (!items.length) {
      menu.innerHTML = errors || '<p class="ef-empty">暂无带界面的插件。把插件放进 extensions/ 或到本机后台安装。</p>';
      return;
    }
    menu.innerHTML = items
      .map((entry) => `<button type="button" class="plugin-item" data-plugin="${esc(entry.id)}" data-panel="${esc(entry.ui.panel || '')}"><strong>${esc(entry.ui.label || entry.name)}</strong><span>${esc(entry.ui.hint || entry.description || '')}</span></button>`)
      .join('') + errors;
  } catch {
    menu.innerHTML = '<p class="ef-empty">插件列表读取失败</p>';
  }
}

function wireSd() {
  const nav = document.getElementById('plugin-nav');
  const mobile = document.getElementById('plugin-mobile');
  const menu = document.getElementById('plugin-menu');
  const menuHost = menu?.parentElement || null;
  const openMenu = (fromMobile) => {
    if (!menu) return;
    const open = menu.hidden;
    if (open) {
      document.querySelectorAll('[data-nav-panel]').forEach((panel) => {
        panel.hidden = true;
        panel.classList.remove('mobile-sheet');
        panel.classList.remove('nav-flyout');
        panel.style.left = '';
        panel.style.top = '';
      });
      document.querySelectorAll('[data-nav-trigger]').forEach((trigger) => trigger.setAttribute('aria-expanded', 'false'));
    }
    const leftRail = ['left', 'rail'].includes(document.documentElement.dataset.efNav);
    // The desktop nav is display:none on phones, so the sheet must live on <body>.
    if (fromMobile) {
      if (menu.parentElement !== document.body) document.body.appendChild(menu);
    } else if (open && leftRail) {
      if (menu.parentElement !== document.body) document.body.appendChild(menu);
    } else if (menuHost && menu.parentElement !== menuHost) {
      menuHost.appendChild(menu);
    }
    menu.classList.toggle('mobile-sheet', Boolean(fromMobile));
    menu.classList.toggle('nav-flyout', Boolean(open && !fromMobile && leftRail));
    menu.hidden = !open;
    if (open && !fromMobile && leftRail && nav) {
      const rect = nav.getBoundingClientRect();
      menu.style.left = `${Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, rect.right + 10))}px`;
      menu.style.top = `${Math.max(8, Math.min(window.innerHeight - menu.offsetHeight - 8, rect.top))}px`;
    } else if (!open || fromMobile) {
      menu.style.left = '';
      menu.style.top = '';
    }
    nav?.setAttribute('aria-expanded', String(open && !fromMobile));
    mobile?.setAttribute('aria-expanded', String(open && fromMobile));
    if (open) {
      pluginMenuLoaded = true;
      loadPluginMenu();
    }
  };
  nav?.addEventListener('click', (event) => {
    event.stopPropagation();
    openMenu(false);
  });
  mobile?.addEventListener('click', (event) => {
    event.stopPropagation();
    openMenu(true);
  });
  menu?.addEventListener('click', (event) => {
    const item = event.target.closest('[data-plugin]');
    if (!item) return;
    menu.hidden = true;
    nav?.setAttribute('aria-expanded', 'false');
    mobile?.setAttribute('aria-expanded', 'false');
    if (item.dataset.panel === 'sd-webui') openSd('txt2img');
    else if (item.dataset.panel === 'netease') openNetease();
    else if (item.dataset.panel === 'image-stack') openImageStack();
    else if (item.dataset.panel === 'image-editor') openImageEditor();
    else if (item.dataset.panel === 'ai-chat') openAiChat();
  });
  document.addEventListener('click', (event) => {
    if (!menu || menu.hidden) return;
    if (menu.contains(event.target) || nav?.contains(event.target) || mobile?.contains(event.target)) return;
    menu.hidden = true;
    nav?.setAttribute('aria-expanded', 'false');
    mobile?.setAttribute('aria-expanded', 'false');
  });
  document.getElementById('sd-close')?.addEventListener('click', () => sdEl.dialog?.close());
  document.getElementById('sd-ping')?.addEventListener('click', () => sdRefreshStatus());
  sdEl.form?.addEventListener('submit', sdGenerate);
  sdEl.results?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-sd-open]');
    if (!button) return;
    sdEl.dialog?.close();
    api(`/api/items/${encodeURIComponent(button.dataset.sdOpen)}`).then((data) => {
      if (data.item) openViewer([data.item], 0);
    }).catch(() => {});
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && sdEl.dialog?.open) sdEl.dialog.close();
  });
}

/* ------------------------------------------------------------------ *
 * NetEase Cloud Music panel (netease extension)
 * ------------------------------------------------------------------ */
const nt = {
  dialog: document.getElementById('netease'),
  badge: document.getElementById('nt-badge'),
  results: document.getElementById('nt-results'),
  status: document.getElementById('nt-status'),
  query: document.getElementById('nt-query'),
  folder: document.getElementById('nt-folder'),
  lyrics: document.getElementById('nt-lyrics'),
  level: document.getElementById('nt-level'),
  preview: document.getElementById('nt-preview'),
  now: document.getElementById('nt-now'),
  audio: document.getElementById('nt-audio'),
  loaded: false,
  songs: [],
  qrTimer: 0,
  key: null,
};

function ntStatus(text, ok) {
  if (nt.badge) {
    nt.badge.textContent = text;
    nt.badge.dataset.ok = ok === true ? 'yes' : ok === false ? 'no' : 'wait';
  }
  if (nt.status && (ok === false || !/^已连接/.test(text))) nt.status.textContent = text;
}

async function ntAccount() {
  const label = document.getElementById('nt-account');
  const logout = document.getElementById('nt-logout');
  try {
    const data = await (await fetch('/api/ext/netease/account', { cache: 'no-store' })).json();
    if (data.ok) {
      label.textContent = `已登录 · ${data.nickname || data.userId}${data.vip ? ' · VIP' : ''}`;
      logout.hidden = false;
      return true;
    }
    label.textContent = data.reason === 'no_cookie' ? '未登录 · 匿名' : 'Cookie 无效 · 匿名';
    logout.hidden = true;
    return false;
  } catch {
    label.textContent = '账号状态未知';
    return false;
  }
}

function ntStopPolling() {
  if (nt.qrTimer) window.clearInterval(nt.qrTimer);
  nt.qrTimer = 0;
}

async function ntStartQr() {
  const box = document.getElementById('nt-qr');
  const img = document.getElementById('nt-qr-img');
  const state = document.getElementById('nt-qr-status');
  box.hidden = false;
  state.textContent = '正在获取二维码…';
  img.removeAttribute('src');
  ntStopPolling();
  try {
    const response = await fetch('/api/ext/netease/login/qrcode', { method: 'POST' });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.message || '二维码获取失败');
    nt.key = data.key;
    img.src = data.qr;
    state.textContent = '打开网易云音乐 App → 扫一扫';
    nt.qrTimer = window.setInterval(ntPollQr, 2000);
  } catch (error) {
    state.textContent = error.message;
  }
}

async function ntPollQr() {
  if (!nt.key) return;
  try {
    const data = await (await fetch(`/api/ext/netease/login/qrcode/check?key=${encodeURIComponent(nt.key)}`, { cache: 'no-store' })).json();
    if (data.status === 'waiting') document.getElementById('nt-qr-status').textContent = '等待扫码…';
    else if (data.status === 'scanned') document.getElementById('nt-qr-status').textContent = '已扫码，请在手机上确认';
    else if (data.status === 'expired') {
      document.getElementById('nt-qr-status').textContent = '二维码已过期，请刷新';
      ntStopPolling();
    } else if (data.status === 'ok') {
      ntStopPolling();
      document.getElementById('nt-qr-status').textContent = '登录成功';
      document.getElementById('nt-qr').hidden = true;
      await ntAccount();
      ntStatus(data.nickname ? `已登录 · ${data.nickname}${data.vip ? ' · VIP' : ''}` : '已登录', true);
      nt.loaded = true;
    }
  } catch {}
}

async function ntRefreshStatus() {
  ntStatus('连接中…', null);
  try {
    const response = await fetch('/api/ext/netease/status', { cache: 'no-store' });
    const data = await response.json();
    if (!data.ok) {
      ntStatus(data.message || '接口不可用', false);
      return;
    }
    ntStatus(data.cookie ? '已连接 · 账号模式' : '已连接 · 匿名', true);
    if (data.cookie) {
      try {
        const account = await (await fetch('/api/ext/netease/account', { cache: 'no-store' })).json();
        if (account.ok) {
          ntStatus(`已登录 · ${account.nickname || account.userId}${account.vip ? ' · VIP' : ''}`, true);
        } else {
          ntStatus(account.message || 'Cookie 无效，仅匿名可用', false);
        }
      } catch {}
    }
    if (nt.folder && !nt.folder.value) nt.folder.value = data.defaultFolder || '网易云';
    nt.loaded = true;
  } catch {
    ntStatus('扩展未加载', false);
  }
}

function ntDuration(ms) {
  const total = Math.round((Number(ms) || 0) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function ntRender(songs) {
  nt.songs = songs;
  if (!songs.length) {
    nt.results.innerHTML = '<p class="ef-empty">没有找到结果。</p>';
    return;
  }
  nt.results.innerHTML = songs
    .map((song, index) => `<div class="nt-row" data-index="${index}">
      <div class="nt-meta"><strong>${esc(song.name)}</strong><span>${esc(song.artists || '未知歌手')}${song.album ? ' · ' + esc(song.album) : ''}</span></div>
      <span class="nt-time">${ntDuration(song.duration)}</span>
      <button type="button" class="ef-btn small" data-nt-play="${esc(song.id)}">试听</button>
      <button type="button" class="ef-btn small" data-nt-save="${esc(song.id)}">下载</button>
    </div>`)
    .join('');
}

async function ntSearch(event) {
  event?.preventDefault();
  const query = nt.query.value.trim();
  if (!query) return;
  ntStop();
  ntStatus('搜索中…', null);
  nt.results.innerHTML = '<p class="ef-empty">搜索中…</p>';
  try {
    const response = await fetch(`/api/ext/netease/search?q=${encodeURIComponent(query)}&limit=30`, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || '搜索失败');
    ntRender(data.songs || []);
    ntStatus(`共 ${data.total ?? data.songs.length} 首`, true);
  } catch (error) {
    nt.results.innerHTML = `<p class="ef-empty">${esc(error.message)}</p>`;
    ntStatus(error.message, false);
  }
}

function ntStop() {
  if (!nt.audio) return;
  nt.audio.pause();
  nt.audio.removeAttribute('src');
  try { nt.audio.load(); } catch {}
  nt.preview.hidden = true;
  nt.now.textContent = '—';
}

async function ntPlay(id) {
  const song = nt.songs.find((entry) => String(entry.id) === String(id));
  const src = `/api/ext/netease/stream/${encodeURIComponent(id)}?level=${encodeURIComponent(nt.level?.value || 'exhigh')}`;
  if (nt.audio.getAttribute('src') === src && !nt.audio.paused) {
    ntStop();
    return;
  }
  nt.preview.hidden = false;
  nt.now.textContent = song ? `NOW PLAYING / ${song.name} — ${song.artists}` : id;
  nt.audio.src = src;
  try {
    await nt.audio.play();
    ntStatus('试听中，点「停止」关闭', true);
  } catch {
    ntStatus('无法播放（版权或付费）；配置 MUSIC_U Cookie 后可用账号权限重试', false);
    ntStop();
  }
}

async function ntSave(id) {
  const song = nt.songs.find((entry) => String(entry.id) === String(id));
  if (!song) return;
  ntStatus('下载中…', null);
  try {
    const response = await fetch('/api/ext/netease/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        name: song.name,
        artists: song.artists,
        album: song.album,
        folder: nt.folder.value,
        withLyrics: nt.lyrics.checked,
        level: nt.level?.value || 'exhigh',
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || '下载失败');
    const quality = data.level ? ` · ${data.level}${data.br ? ' ' + Math.round(data.br / 1000) + 'kbps' : ''}` : '';
    ntStatus(`${data.message}：${data.file}${data.lyric ? ' · 含歌词' : ''}${quality}`, true);
  } catch (error) {
    ntStatus(error.message, false);
  }
}

function openNetease() {
  if (nt.dialog && !nt.dialog.open) nt.dialog.showModal();
  if (!nt.loaded) {
    ntRefreshStatus().then(() => ntAccount());
    try {
      nt.folder.value = localStorage.getItem('efmdNeteaseFolder') || '网易云';
      if (nt.level) nt.level.value = localStorage.getItem('efmdNeteaseLevel') || 'exhigh';
    } catch {}
  }
  nt.query?.focus();
}

function wireNetease() {
  document.getElementById('nt-close')?.addEventListener('click', () => nt.dialog?.close());
  nt.dialog?.addEventListener('close', () => { ntStop(); ntStopPolling(); });
  document.getElementById('nt-stop')?.addEventListener('click', () => ntStop());
  document.getElementById('nt-login')?.addEventListener('click', () => ntStartQr());
  document.getElementById('nt-qr-refresh')?.addEventListener('click', () => ntStartQr());
  document.getElementById('nt-logout')?.addEventListener('click', async () => {
    ntStopPolling();
    try {
      await fetch('/api/ext/netease/logout', { method: 'POST' });
      await ntAccount();
      ntStatus('已退出账号，回到匿名模式', true);
      document.getElementById('nt-qr').hidden = true;
    } catch {}
  });
  nt.level?.addEventListener('change', () => {
    try { localStorage.setItem('efmdNeteaseLevel', nt.level.value); } catch {}
    if (!nt.preview.hidden) ntStatus('音质已切换，重新点「试听」生效', true);
  });
  document.getElementById('nt-form')?.addEventListener('submit', ntSearch);
  nt.results?.addEventListener('click', (event) => {
    const play = event.target.closest('[data-nt-play]');
    const save = event.target.closest('[data-nt-save]');
    if (play) ntPlay(play.dataset.ntPlay);
    else if (save) ntSave(save.dataset.ntSave);
  });
  nt.folder?.addEventListener('change', () => {
    try { localStorage.setItem('efmdNeteaseFolder', nt.folder.value); } catch {}
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && nt.dialog?.open) nt.dialog.close();
  });
}

/* ------------------------------------------------------------------ *
 * Image stack panel (image-stack extension, computed in Canvas)
 * ------------------------------------------------------------------ */
const stEl = {
  dialog: document.getElementById('image-stack'),
  badge: document.getElementById('st-badge'),
  source: document.getElementById('st-source'),
  mode: document.getElementById('st-mode'),
  size: document.getElementById('st-size'),
  format: document.getElementById('st-format'),
  folder: document.getElementById('st-folder'),
  name: document.getElementById('st-name'),
  align: document.getElementById('st-align'),
  grid: document.getElementById('st-grid'),
  count: document.getElementById('st-count'),
  canvas: document.getElementById('st-canvas'),
  empty: document.getElementById('st-empty'),
  run: document.getElementById('st-run'),
  save: document.getElementById('st-save'),
  status: document.getElementById('st-status'),
  progress: document.getElementById('st-progress'),
  progressFill: document.getElementById('st-progress-fill'),
  progressText: document.getElementById('st-progress-text'),
};
const st = { selected: new Set(), sources: [], busy: false, hasResult: false, loaded: false };

function stStatus(text, ok) {
  if (!stEl.status) return;
  stEl.status.textContent = text || '';
  if (stEl.badge) {
    stEl.badge.textContent = ok === true ? '就绪' : ok === false ? '注意' : '处理中';
    stEl.badge.dataset.ok = ok === true ? 'yes' : ok === false ? 'no' : 'wait';
  }
}

function stProgress(percent, text) {
  if (!stEl.progress) return;
  stEl.progress.hidden = false;
  stEl.progressFill.style.width = `${Math.max(2, Math.min(100, Math.round(percent)))}%`;
  stEl.progressText.textContent = text || `${Math.round(percent)}%`;
}

function stHideProgress() {
  if (stEl.progress) stEl.progress.hidden = true;
}

function stCollect(kind) {
  const seen = new Set();
  const out = [];
  const add = (item) => {
    if (!item || item.kind !== 'image' || seen.has(item.id)) return;
    seen.add(item.id);
    out.push(item);
  };
  if (kind === 'folder') (state.currentPhotos || []).forEach(add);
  else {
    for (const collection of state.library?.collections || []) {
      for (const item of collection.items || []) add(item);
    }
  }
  return out;
}

function stRenderSources() {
  st.sources = stCollect(stEl.source.value);
  stEl.count.textContent = String(st.selected.size);
  if (!stEl.grid) return;
  if (!st.sources.length) {
    stEl.grid.innerHTML = '<p class="ef-empty">这里没有可选图片。</p>';
    return;
  }
  stEl.grid.innerHTML = st.sources
    .map((item) => `<label class="st-pick${st.selected.has(item.id) ? ' on' : ''}" title="${esc(item.name)}"><input type="checkbox" data-st-id="${esc(item.id)}"${st.selected.has(item.id) ? ' checked' : ''} /><img loading="lazy" src="/api/thumb/${encodeURIComponent(item.id)}?w=240" alt="" /><span>${esc(item.name)}</span></label>`)
    .join('');
}

function stSelectDefaults() {
  const foldered = (state.currentPhotos || []).filter((item) => item.kind === 'image');
  if (foldered.length >= 2) {
    stEl.source.value = 'folder';
    st.selected = new Set(foldered.map((item) => item.id));
  } else {
    stEl.source.value = 'all';
    st.selected = new Set();
  }
}

function openImageStack() {
  if (stEl.dialog && !stEl.dialog.open) stEl.dialog.showModal();
  if (!st.loaded || !st.selected.size) {
    stSelectDefaults();
    stRenderSources();
    if (stEl.folder && !stEl.folder.value) stEl.folder.value = '堆栈';
    try {
      const mobile = window.matchMedia('(max-width: 760px)').matches;
      if (mobile && !localStorage.getItem('efmdStackSize') && stEl.size.value === '1600') stEl.size.value = '1024';
      else if (localStorage.getItem('efmdStackSize')) stEl.size.value = localStorage.getItem('efmdStackSize');
    } catch {}
    st.loaded = true;
    fetch('/api/ext/image-stack/status', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!data.ok) return;
        if (stEl.folder && !localStorage.getItem('efmdStackFolder')) stEl.folder.value = data.defaultFolder || '堆栈';
      })
      .catch(() => {});
    if (stEl.status) stEl.status.textContent = '';
  }
  stEl.empty && (stEl.empty.hidden = st.hasResult);
}

async function stDecodeItem(item, targetW, targetH) {
  const response = await fetch(`/media/${encodeURIComponent(item.id)}`);
  if (!response.ok) throw new Error(`读取失败：${item.name}`);
  const blob = await response.blob();
  if (typeof createImageBitmap === 'function') {
    if (targetW && targetH) {
      try {
        return await createImageBitmap(blob, { resizeWidth: targetW, resizeQuality: 'high' });
      } catch {}
    }
    try {
      return await createImageBitmap(blob);
    } catch {}
  }
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`无法解码：${item.name}`));
      img.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  }
}

function stDrawCover(ctx, image, W, H) {
  const iw = image.width || image.naturalWidth;
  const ih = image.height || image.naturalHeight;
  const scale = Math.max(W / iw, H / ih);
  const sw = W / scale;
  const sh = H / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, W, H);
}

function stGraySmall(image) {
  const gw = 160;
  const gh = 120;
  const canvas = document.createElement('canvas');
  canvas.width = gw;
  canvas.height = gh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  stDrawCover(ctx, image, gw, gh);
  const data = ctx.getImageData(0, 0, gw, gh).data;
  const gray = new Float32Array(gw * gh);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) gray[i] = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114;
  return { gray, gw, gh };
}

function stEstimateShift(ref, moving) {
  const { gw, gh } = ref;
  let best = Infinity;
  let bdx = 0;
  let bdy = 0;
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      let sum = 0;
      let n = 0;
      for (let y = 8; y < gh - 8; y += 3) {
        for (let x = 8; x < gw - 8; x += 3) {
          const a = ref.gray[y * gw + x];
          const b = moving.gray[(y + dy) * gw + (x + dx)];
          sum += Math.abs(a - b);
          n++;
        }
      }
      const score = sum / Math.max(1, n);
      if (score < best) {
        best = score;
        bdx = dx;
        bdy = dy;
      }
    }
  }
  return { dx: bdx, dy: bdy, gw, gh };
}

async function stRun() {
  if (st.busy) return;
  const ids = [...st.selected];
  if (ids.length < 2) {
    stStatus('至少勾选 2 张图片', false);
    return;
  }
  const items = st.sources.filter((item) => st.selected.has(item.id));
  if (items.length < 2) return;
  const mode = stEl.mode.value;
  const maxSide = Number(stEl.size.value) || 0;
  const align = stEl.align.checked;
  st.busy = true;
  st.hasResult = false;
  stEl.run.disabled = true;
  stEl.save.hidden = true;
  stStatus(`读取第 1 / ${items.length} 张…`, null);
  stProgress(2, `读取 1/${items.length}`);
  let firstBitmap = null;
  let W = 0;
  let H = 0;
  try {
    // Decode the first frame at full size to fix the canvas dimensions.
    firstBitmap = await stDecodeItem(items[0], 0, 0);
    const iw = firstBitmap.width || firstBitmap.naturalWidth;
    const ih = firstBitmap.height || firstBitmap.naturalHeight;
    let scale = 1;
    if (maxSide > 0) scale = Math.min(1, maxSide / Math.max(iw, ih));
    const cap = Math.sqrt(12000000 / (iw * ih));
    scale = Math.min(scale, cap, 1);
    W = Math.max(16, Math.round(iw * scale));
    H = Math.max(16, Math.round(ih * scale));

    const total = W * H;
    const medianFrames = [];
    const needFrames = mode === 'median';
    // 中值必须同时保留每一帧；按内存给提示（不再限制张数），平均值/最大/最小/景深是流式的，张数不限。
    const medianBytes = items.length * total * 4;
    if (needFrames && medianBytes > 220 * 1024 * 1024) {
      const suggest = Math.max(512, Math.floor(Math.sqrt((220 * 1024 * 1024) / (items.length * 4) * (W / H))));
      throw new Error(`中值模式需要同时保留 ${items.length} 张帧（约 ${Math.round(medianBytes / 1048576)}MB），请把最大边降到 ${suggest} 左右，或改用平均值 / 最大值（流式、不限张数）`);
    }

    const frame = document.createElement('canvas');
    frame.width = W;
    frame.height = H;
    const fctx = frame.getContext('2d', { willReadFrequently: true });

    // Streaming accumulators: only mean/max/min/focus need O(pixels) memory, not O(n * pixels).
    const out = new Uint8ClampedArray(total * 4);
    const sum = mode === 'mean' ? new Uint32Array(total * 3) : null;
    let edgePixels = null;
    let bestScore = null;
    let energy = null;
    let processed = 0;
    let refGray = null;

    for (let i = 0; i < items.length; i++) {
      stProgress(4 + (i / items.length) * 78, `读取 ${i + 1}/${items.length}`);
      let bitmap = null;
      try {
        bitmap = i === 0 ? firstBitmap : await stDecodeItem(items[i], W, H);
      } catch (error) {
        if (i === 0) throw error;
        continue;
      }
      if (i === 0) firstBitmap = null;
      // Align (optional) — computed on a tiny 160×120 grayscale copy.
      let shift = null;
      if (align) {
        try {
          const small = stGraySmall(bitmap);
          if (!refGray) refGray = small;
          else shift = stEstimateShift(refGray, small);
        } catch {}
      }
      fctx.clearRect(0, 0, W, H);
      if (shift && (shift.dx || shift.dy)) {
        const bw = bitmap.width || bitmap.naturalWidth;
        const bh = bitmap.height || bitmap.naturalHeight;
        const fx = shift.dx / shift.gw;
        const fy = shift.dy / shift.gh;
        const sw = bw * (1 - Math.abs(fx));
        const sh = bh * (1 - Math.abs(fy));
        const sx = fx > 0 ? bw * fx : 0;
        const sy = fy > 0 ? bh * fy : 0;
        fctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, W, H);
      } else {
        stDrawCover(fctx, bitmap, W, H);
      }
      const px = fctx.getImageData(0, 0, W, H).data;
      try { bitmap.close?.(); } catch {}

      if (mode === 'mean') {
        for (let p = 0, k = 0; p < px.length; p += 4, k += 3) {
          sum[k] += px[p];
          sum[k + 1] += px[p + 1];
          sum[k + 2] += px[p + 2];
        }
        processed++;
      } else if (mode === 'max' || mode === 'min') {
        if (!processed) {
          out.set(px);
        } else {
          for (let p = 0; p < px.length; p += 4) {
            if (mode === 'max') {
              if (px[p] > out[p]) out[p] = px[p];
              if (px[p + 1] > out[p + 1]) out[p + 1] = px[p + 1];
              if (px[p + 2] > out[p + 2]) out[p + 2] = px[p + 2];
            } else {
              if (px[p] < out[p]) out[p] = px[p];
              if (px[p + 1] < out[p + 1]) out[p + 1] = px[p + 1];
              if (px[p + 2] < out[p + 2]) out[p + 2] = px[p + 2];
            }
          }
        }
        processed++;
      } else if (mode === 'median') {
        medianFrames.push(px);
        processed++;
      } else {
        // focus stacking: streaming per-frame sharpness comparison
        if (!bestScore) {
          bestScore = new Float32Array(total).fill(-1);
          energy = new Float32Array(total);
          edgePixels = new Uint8ClampedArray(px);
        }
        energy.fill(0);
        for (let y = 1; y < H - 1; y++) {
          for (let x = 1; x < W - 1; x++) {
            const i0 = (y * W + x) * 4;
            const lum = (dx, dy) => {
              const p = ((y + dy) * W + (x + dx)) * 4;
              return px[p] * 0.299 + px[p + 1] * 0.587 + px[p + 2] * 0.114;
            };
            const gx = -lum(-1, -1) - 2 * lum(-1, 0) - lum(-1, 1) + lum(1, -1) + 2 * lum(1, 0) + lum(1, 1);
            const gy = -lum(-1, -1) - 2 * lum(0, -1) - lum(1, -1) + lum(-1, 1) + 2 * lum(0, 1) + lum(1, 1);
            energy[y * W + x] = Math.abs(gx) + Math.abs(gy);
          }
        }
        for (let y = 2; y < H - 2; y++) {
          for (let x = 2; x < W - 2; x++) {
            let score = 0;
            for (let dy = -2; dy <= 2; dy++) {
              const row = (y + dy) * W + x;
              for (let dx = -2; dx <= 2; dx++) score += energy[row + dx];
            }
            const idx = y * W + x;
            if (score > bestScore[idx]) {
              bestScore[idx] = score;
              const o = idx * 4;
              const pi = o;
              out[o] = px[pi];
              out[o + 1] = px[pi + 1];
              out[o + 2] = px[pi + 2];
              out[o + 3] = 255;
            }
          }
        }
        processed++;
      }
    }

    if (processed < 2) throw new Error('可解码的图片不足 2 张');
    stProgress(88, '汇总结果…');
    await new Promise((resolve) => setTimeout(resolve, 16));

    if (mode === 'mean') {
      const n = processed;
      for (let p = 0, k = 0, o = 0; p < total; p++, k += 3, o += 4) {
        out[o] = sum[k] / n;
        out[o + 1] = sum[k + 1] / n;
        out[o + 2] = sum[k + 2] / n;
        out[o + 3] = 255;
      }
    } else if (mode === 'max' || mode === 'min') {
      for (let p = 3; p < out.length; p += 4) out[p] = 255;
    } else if (mode === 'median') {
      const n = medianFrames.length;
      const mid = Math.floor(n / 2);
      const samples = new Array(n);
      for (let p = 0, o = 0; p < total; p++, o += 4) {
        for (let c = 0; c < 3; c++) {
          for (let f = 0; f < n; f++) samples[f] = medianFrames[f][o + c];
          samples.sort((a, b) => a - b);
          out[o + c] = n % 2 ? samples[mid] : (samples[mid - 1] + samples[mid]) / 2;
        }
        out[o + 3] = 255;
      }
      medianFrames.length = 0;
    } else {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) {
            const o = (y * W + x) * 4;
            out[o] = edgePixels[o];
            out[o + 1] = edgePixels[o + 1];
            out[o + 2] = edgePixels[o + 2];
            out[o + 3] = 255;
          }
        }
      }
    }

    stProgress(97, '输出画布…');
    stEl.canvas.width = W;
    stEl.canvas.height = H;
    stEl.canvas.getContext('2d').putImageData(new ImageData(out, W, H), 0, 0);
    stEl.canvas.hidden = false;
    stEl.empty.hidden = true;
    st.hasResult = true;
    stEl.save.hidden = false;
    st.busy = false;
    stEl.run.disabled = false;
    stProgress(100, '完成');
    stStatus(`完成：${processed} 张 · ${W}×${H} · ${stEl.mode.selectedOptions[0]?.textContent || mode}`, true);
    setTimeout(() => { if (!st.busy) stHideProgress(); }, 1200);
  } catch (error) {
    try { firstBitmap?.close?.(); } catch {}
    st.busy = false;
    stEl.run.disabled = false;
    stHideProgress();
    stStatus(error.message || '合成失败', false);
  }
}

async function stSave() {
  if (!st.hasResult || stEl.canvas.hidden) return;
  const format = stEl.format.value === 'jpeg' ? 'jpeg' : 'png';
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  stEl.save.disabled = true;
  stStatus('保存中…', null);
  try {
    const blob = await new Promise((resolve, reject) => {
      stEl.canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('导出失败'))), mime, 0.92);
    });
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('读取导出数据失败'));
      reader.readAsDataURL(blob);
    });
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
    const payload = {
      data,
      folder: stEl.folder.value || '堆栈',
      name: stEl.name.value.trim() || `stack-${stEl.mode.value}-${stamp}`,
    };
    try { localStorage.setItem('efmdStackFolder', stEl.folder.value || '堆栈'); } catch {}
    const response = await fetch('/api/ext/image-stack/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.message || '保存失败');
    stStatus(`${result.message}：${result.folder}/${result.file}`, true);
    if (result.item) {
      stEl.save.textContent = '已保存';
      setTimeout(() => { stEl.save.textContent = '保存到媒体库'; }, 2500);
    }
  } catch (error) {
    stStatus(error.message, false);
  } finally {
    stEl.save.disabled = false;
  }
}

function wireImageStack() {
  document.getElementById('st-close')?.addEventListener('click', () => stEl.dialog?.close());
  stEl.dialog?.addEventListener('close', () => { st.hasResult = st.hasResult && !stEl.canvas.hidden; });
  stEl.source?.addEventListener('change', () => {
    st.selected = new Set();
    if (stEl.source.value === 'folder') {
      (state.currentPhotos || []).filter((item) => item.kind === 'image').forEach((item) => st.selected.add(item.id));
    }
    stRenderSources();
  });
  stEl.grid?.addEventListener('change', (event) => {
    const input = event.target.closest('[data-st-id]');
    if (!input) return;
    if (input.checked) {
      st.selected.add(input.dataset.stId);
    } else {
      st.selected.delete(input.dataset.stId);
    }
    input.closest('.st-pick')?.classList.toggle('on', input.checked);
    stEl.count.textContent = String(st.selected.size);
  });
  document.getElementById('st-all')?.addEventListener('click', () => {
    st.selected = new Set(st.sources.map((item) => item.id));
    stRenderSources();
  });
  stEl.size?.addEventListener('change', () => {
    try { localStorage.setItem('efmdStackSize', stEl.size.value); } catch {}
  });
  document.getElementById('st-none')?.addEventListener('click', () => {
    st.selected = new Set();
    stRenderSources();
  });
  stEl.run?.addEventListener('click', stRun);
  stEl.save?.addEventListener('click', stSave);
}

/* ------------------------------------------------------------------ *
 * Image editor panel (image-editor extension, browser Canvas)
 * ------------------------------------------------------------------ */
const ieEl = {
  dialog: document.getElementById('image-editor'),
  badge: document.getElementById('ie-badge'),
  close: document.getElementById('ie-close'),
  search: document.getElementById('ie-search'),
  grid: document.getElementById('ie-grid'),
  more: document.getElementById('ie-more'),
  sourceCount: document.getElementById('ie-source-count'),
  sourceName: document.getElementById('ie-source-name'),
  sourceInfo: document.getElementById('ie-source-info'),
  canvasWrap: document.getElementById('ie-canvas-wrap'),
  canvasBox: document.getElementById('ie-canvas-box'),
  canvas: document.getElementById('ie-canvas'),
  crop: document.getElementById('ie-crop'),
  empty: document.getElementById('ie-empty'),
  aspect: document.getElementById('ie-aspect'),
  cropReset: document.getElementById('ie-crop-reset'),
  rotLeft: document.getElementById('ie-rot-left'),
  rotRight: document.getElementById('ie-rot-right'),
  rot180: document.getElementById('ie-rot-180'),
  flipH: document.getElementById('ie-flip-h'),
  flipV: document.getElementById('ie-flip-v'),
  presets: document.getElementById('ie-presets'),
  controls: document.querySelector('.ie-controls'),
  size: document.getElementById('ie-size'),
  format: document.getElementById('ie-format'),
  quality: document.getElementById('ie-quality'),
  qualityVal: document.getElementById('ie-quality-val'),
  folder: document.getElementById('ie-folder'),
  folders: document.getElementById('ie-folders'),
  name: document.getElementById('ie-name'),
  save: document.getElementById('ie-save'),
  download: document.getElementById('ie-download'),
  reset: document.getElementById('ie-reset'),
  outputInfo: document.getElementById('ie-output-info'),
};
const ieAdjustNames = ['brightness', 'contrast', 'saturation', 'temperature', 'tint', 'hue', 'blur', 'vignette', 'grayscale', 'sepia'];
const iePresets = {
  original: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, hue: 0, blur: 0, vignette: 0, grayscale: 0, sepia: 0 },
  vivid: { brightness: 2, contrast: 12, saturation: 18, temperature: 0, tint: 0, hue: 0, blur: 0, vignette: 0, grayscale: 0, sepia: 0 },
  mono: { brightness: 0, contrast: 10, saturation: 0, temperature: 0, tint: 0, hue: 0, blur: 0, vignette: 0, grayscale: 100, sepia: 0 },
  film: { brightness: 0, contrast: 8, saturation: -12, temperature: 8, tint: 0, hue: 0, blur: 0, vignette: 24, grayscale: 0, sepia: 12 },
  warm: { brightness: 4, contrast: 4, saturation: 6, temperature: 28, tint: 0, hue: 0, blur: 0, vignette: 0, grayscale: 0, sepia: 0 },
  cool: { brightness: 0, contrast: 6, saturation: 0, temperature: -28, tint: -4, hue: 0, blur: 0, vignette: 0, grayscale: 0, sepia: 0 },
  faded: { brightness: 6, contrast: -12, saturation: -22, temperature: 0, tint: 0, hue: 0, blur: 0, vignette: 0, grayscale: 0, sepia: 8 },
  cyber: { brightness: 0, contrast: 18, saturation: 35, temperature: 0, tint: -22, hue: 0, blur: 0, vignette: 30, grayscale: 0, sepia: 0 },
};
const ieState = {
  item: null,
  image: null,
  imgW: 0,
  imgH: 0,
  rotation: 0,
  flipH: false,
  flipV: false,
  crop: { x: 0, y: 0, w: 1, h: 1 },
  aspect: 'free',
  adjust: { ...iePresets.original },
  preset: 'original',
  list: { items: [], total: 0, offset: 0, loading: false, loaded: false, query: '' },
  configLoaded: false,
  busy: false,
  raf: 0,
  work: document.createElement('canvas'),
};

function ieStatus(text, ok) {
  if (!ieEl.badge) return;
  ieEl.badge.textContent = text || '就绪';
  ieEl.badge.dataset.ok = ok === true ? 'yes' : ok === false ? 'no' : 'wait';
}

function ieSyncAdjustUi() {
  document.querySelectorAll('[data-ie-adjust]').forEach((input) => {
    input.value = ieState.adjust[input.dataset.ieAdjust] ?? 0;
  });
  document.querySelectorAll('[data-ie-out]').forEach((output) => {
    output.textContent = String(ieState.adjust[output.dataset.ieOut] ?? 0);
  });
  document.querySelectorAll('[data-ie-preset]').forEach((button) => {
    button.classList.toggle('active', button.dataset.iePreset === ieState.preset);
  });
  if (ieEl.qualityVal) ieEl.qualityVal.textContent = ieEl.quality ? ieEl.quality.value : '92';
}

function ieResetAdjust() {
  ieState.adjust = { ...iePresets.original };
  ieState.preset = 'original';
  ieSyncAdjustUi();
}

function ieOrientedDims() {
  return ieState.rotation % 180 ? { width: ieState.imgH, height: ieState.imgW } : { width: ieState.imgW, height: ieState.imgH };
}

function ieResetCrop() {
  ieState.crop = { x: 0, y: 0, w: 1, h: 1 };
  ieState.aspect = 'free';
  if (ieEl.aspect) ieEl.aspect.value = 'free';
}

function ieClamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function ieUpdateOverlay() {
  if (!ieEl.crop) return;
  const crop = ieState.crop;
  ieEl.crop.hidden = !ieState.image;
  ieEl.crop.style.left = `${crop.x * 100}%`;
  ieEl.crop.style.top = `${crop.y * 100}%`;
  ieEl.crop.style.width = `${crop.w * 100}%`;
  ieEl.crop.style.height = `${crop.h * 100}%`;
}

function ieOutputDims() {
  const dims = ieOrientedDims();
  const cw = dims.width * ieState.crop.w;
  const ch = dims.height * ieState.crop.h;
  const maxSide = Number(ieEl.size?.value) || 0;
  const scale = maxSide > 0 && Math.max(cw, ch) > maxSide ? maxSide / Math.max(cw, ch) : 1;
  return { width: Math.max(1, Math.round(cw * scale)), height: Math.max(1, Math.round(ch * scale)), cw, ch, scale };
}

function ieUpdateInfo() {
  if (!ieState.image) return;
  const dims = ieOrientedDims();
  const out = ieOutputDims();
  if (ieEl.sourceInfo) {
    const size = ieState.item && ieState.item.size ? ` · ${fmtBytes(ieState.item.size)}` : '';
    const place = ieState.item && ieState.item.collection && ieState.item.collection.name ? ` · ${ieState.item.collection.name}` : '';
    ieEl.sourceInfo.textContent = `${dims.width} × ${dims.height}${size}${place}`;
  }
  if (ieEl.outputInfo) {
    const format = String(ieEl.format?.value || 'jpeg').toUpperCase();
    ieEl.outputInfo.textContent = `裁剪 ${Math.round(out.cw)} × ${Math.round(out.ch)} → 输出 ${out.width} × ${out.height} · ${format}`;
  }
}

function ieFilterString(scale) {
  const a = ieState.adjust;
  const brightness = Math.max(0, 1 + a.brightness / 100);
  const contrast = Math.max(0, 1 + a.contrast / 100);
  const saturate = Math.max(0, 1 + a.saturation / 100);
  return `brightness(${brightness}) contrast(${contrast}) saturate(${saturate}) hue-rotate(${a.hue}deg) blur(${a.blur * scale}px) grayscale(${a.grayscale}%) sepia(${a.sepia}%)`;
}

function ieRenderFull(scale) {
  const img = ieState.image;
  if (!img) return null;
  const W = ieState.imgW;
  const H = ieState.imgH;
  const rad = ieState.rotation * Math.PI / 180;
  const dims = ieOrientedDims();
  const cw = Math.max(1, Math.round(dims.width * scale));
  const ch = Math.max(1, Math.round(dims.height * scale));
  const work = ieState.work;
  work.width = cw;
  work.height = ch;
  const ctx = work.getContext('2d');
  if (!ctx) return work;
  ctx.save();
  ctx.clearRect(0, 0, cw, ch);
  ctx.translate(cw / 2, ch / 2);
  ctx.rotate(rad);
  ctx.scale(ieState.flipH ? -1 : 1, ieState.flipV ? -1 : 1);
  if ('filter' in ctx) ctx.filter = ieFilterString(scale);
  ctx.drawImage(img, -(W * scale) / 2, -(H * scale) / 2, W * scale, H * scale);
  ctx.restore();
  const a = ieState.adjust;
  if (a.temperature) {
    const alpha = Math.min(0.4, Math.abs(a.temperature) / 100 * 0.4);
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = a.temperature > 0 ? `rgba(255,150,60,${alpha})` : `rgba(60,150,255,${alpha})`;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  }
  if (a.tint) {
    const alpha = Math.min(0.34, Math.abs(a.tint) / 100 * 0.34);
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = a.tint > 0 ? `rgba(255,70,200,${alpha})` : `rgba(70,255,170,${alpha})`;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  }
  if (a.vignette) {
    const gradient = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.32, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(1, `rgba(0,0,0,${(a.vignette / 100) * 0.85})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, cw, ch);
  }
  return work;
}

function ieFitCanvas() {
  if (!ieState.image || !ieEl.canvas || !ieEl.canvasBox || !ieEl.canvasWrap || ieEl.canvasBox.hidden) return;
  const availW = Math.max(80, ieEl.canvasWrap.clientWidth - 24);
  const availH = Math.max(80, ieEl.canvasWrap.clientHeight - 24);
  const scale = Math.min(1, availW / ieEl.canvas.width, availH / ieEl.canvas.height);
  const w = Math.max(1, Math.round(ieEl.canvas.width * scale));
  const h = Math.max(1, Math.round(ieEl.canvas.height * scale));
  ieEl.canvas.style.width = `${w}px`;
  ieEl.canvas.style.height = `${h}px`;
  ieEl.canvasBox.style.width = `${w}px`;
  ieEl.canvasBox.style.height = `${h}px`;
  ieUpdateOverlay();
}

function ieRenderPreview() {
  if (!ieState.image || !ieEl.canvas) return;
  const dims = ieOrientedDims();
  const scale = Math.min(1, 1800 / Math.max(dims.width, dims.height));
  const work = ieRenderFull(scale);
  if (!work) return;
  ieEl.canvas.width = work.width;
  ieEl.canvas.height = work.height;
  const ctx = ieEl.canvas.getContext('2d');
  ctx.clearRect(0, 0, work.width, work.height);
  ctx.drawImage(work, 0, 0);
  ieEl.canvasBox.hidden = false;
  if (ieEl.empty) ieEl.empty.hidden = true;
  ieUpdateOverlay();
  ieUpdateInfo();
  ieFitCanvas();
}

function ieSchedulePreview() {
  cancelAnimationFrame(ieState.raf);
  ieState.raf = requestAnimationFrame(() => ieRenderPreview());
}

function ieExportCanvas() {
  if (!ieState.image) throw new Error('还没有选择图片');
  const W = ieState.imgW;
  const H = ieState.imgH;
  const dims = ieOrientedDims();
  const out = ieOutputDims();
  const crop = ieState.crop;
  const work = ieRenderFull(out.scale);
  const sx = Math.max(0, Math.round(crop.x * dims.width * out.scale));
  const sy = Math.max(0, Math.round(crop.y * dims.height * out.scale));
  const sw = Math.max(1, Math.min(work.width - sx, Math.round(crop.w * dims.width * out.scale)));
  const sh = Math.max(1, Math.min(work.height - sy, Math.round(crop.h * dims.height * out.scale)));
  const format = String(ieEl.format?.value || 'jpeg');
  const result = document.createElement('canvas');
  result.width = sw;
  result.height = sh;
  const ctx = result.getContext('2d');
  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sw, sh);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(work, sx, sy, sw, sh, 0, 0, sw, sh);
  return { canvas: result, width: sw, height: sh, format };
}

function ieExportBlob() {
  const { canvas, format } = ieExportCanvas();
  const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
  const quality = Math.max(0.01, Math.min(1, Number(ieEl.quality?.value || 92) / 100));
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve({ blob, mime, format });
      else reject(new Error('图片导出失败'));
    }, mime, format === 'png' ? undefined : quality);
  });
}

async function ieReadBlobDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('读取导出数据失败'));
    reader.readAsDataURL(blob);
  });
}

function iePopulateFolders() {
  if (!ieEl.folders) return;
  const names = (state.library?.collections || []).map((collection) => collection.name).filter(Boolean);
  ieEl.folders.innerHTML = names.map((name) => `<option value="${esc(name)}"></option>`).join('');
}

function ieRenderList() {
  if (!ieEl.grid) return;
  const list = ieState.list;
  if (!list.items.length) {
    ieEl.grid.innerHTML = list.loading ? '<p class="ef-empty">读取图片列表…</p>' : '<p class="ef-empty">没有找到图片。</p>';
  } else {
    ieEl.grid.innerHTML = list.items.map((item) => `<button type="button" class="ie-pick${ieState.item && ieState.item.id === item.id ? ' on' : ''}" data-ie-item="${esc(item.id)}" title="${esc(item.name)}"><img loading="lazy" src="/api/thumb/${encodeURIComponent(item.id)}?w=180" alt="" /><span>${esc(item.name)}</span></button>`).join('');
  }
  if (ieEl.sourceCount) ieEl.sourceCount.textContent = `${list.items.length} / ${list.total}`;
  if (ieEl.more) ieEl.more.disabled = list.loading || list.items.length >= list.total;
}

async function ieLoadList(reset = false) {
  const list = ieState.list;
  if (list.loading) return;
  if (reset) {
    list.items = [];
    list.total = 0;
    list.offset = 0;
    list.loaded = true;
    list.query = ieEl.search ? ieEl.search.value.trim() : '';
    list.loading = false;
  }
  if (list.items.length >= list.total && list.loaded && list.total > 0) return;
  list.loading = true;
  if (reset) ieRenderList();
  try {
    const params = new URLSearchParams({ kind: 'image', limit: '60', offset: String(list.offset) });
    if (list.query) params.set('q', list.query);
    const data = await api(`/api/items?${params.toString()}`);
    const rows = Array.isArray(data.items) ? data.items : [];
    const seen = new Set(list.items.map((item) => item.id));
    for (const row of rows) if (!seen.has(row.id)) list.items.push(row);
    list.total = Number(data.total) || list.items.length;
    list.offset += rows.length;
    list.loaded = true;
  } catch (error) {
    if (ieEl.grid) ieEl.grid.innerHTML = `<p class="ef-empty">${esc(error.message || '图片列表读取失败')}</p>`;
  } finally {
    list.loading = false;
    ieRenderList();
  }
}

function ieResetTransform() {
  ieState.rotation = 0;
  ieState.flipH = false;
  ieState.flipV = false;
  ieResetCrop();
}

function ieResetAll() {
  ieResetTransform();
  ieResetAdjust();
  ieRenderPreview();
  ieUpdateInfo();
}

async function ieLoadSource(id) {
  if (!id) return;
  ieStatus('读取图片…', null);
  try {
    const detail = await api(`/api/items/${encodeURIComponent(id)}`);
    const item = detail.item || {};
    const ext = String(item.ext || '').toLowerCase();
    const candidates = ['.heic', '.heif', '.tif', '.tiff'].includes(ext)
      ? [`/api/thumb/${encodeURIComponent(id)}?w=2400`, `/media/${encodeURIComponent(id)}`]
      : [`/media/${encodeURIComponent(id)}`, `/api/thumb/${encodeURIComponent(id)}?w=2400`];
    let img = null;
    let lastError = null;
    for (const src of candidates) {
      try {
        img = await new Promise((resolve, reject) => {
          const image = new Image();
          image.decoding = 'async';
          image.onload = () => resolve(image);
          image.onerror = () => reject(new Error('图片解码失败'));
          image.src = src;
        });
        break;
      } catch (error) { lastError = error; }
    }
    if (!img) throw lastError || new Error('图片解码失败');
    item.collection = detail.collection || item.collection || null;
    ieState.item = item;
    ieState.image = img;
    ieState.imgW = img.naturalWidth || img.width;
    ieState.imgH = img.naturalHeight || img.height;
    ieState.rotation = 0;
    ieState.flipH = false;
    ieState.flipV = false;
    ieResetCrop();
    ieResetAdjust();
    if (ieEl.sourceName) ieEl.sourceName.textContent = item.name || item.fileName || item.id;
    if (ieEl.name) ieEl.name.value = `${item.name || 'edited'}-edited`;
    iePopulateFolders();
    ieRenderList();
    ieRenderPreview();
    ieStatus('就绪', true);
  } catch (error) {
    ieStatus(error.message || '读取失败', false);
    toast(error.message || '图片读取失败');
  }
}

function openImageEditor(itemId) {
  if (!ieEl.dialog) return;
  if (!ieEl.dialog.open) ieEl.dialog.showModal();
  if (!ieState.configLoaded) {
    ieState.configLoaded = true;
    fetch('/api/ext/image-editor/status', { cache: 'no-store' })
      .then((response) => response.json())
      .then((data) => {
        if (!data || !data.ok) return;
        try {
          if (ieEl.folder && !localStorage.getItem('efmdEditorFolder')) ieEl.folder.value = data.defaultFolder || '编辑';
        } catch {
          if (ieEl.folder) ieEl.folder.value = data.defaultFolder || '编辑';
        }
        if (ieEl.format && data.format) ieEl.format.value = ['jpeg', 'png', 'webp'].includes(data.format) ? data.format : 'jpeg';
        if (ieEl.quality && data.quality) {
          ieEl.quality.value = data.quality;
          if (ieEl.qualityVal) ieEl.qualityVal.textContent = data.quality;
        }
        if (ieEl.size && data.maxSide != null) {
          const value = String(data.maxSide);
          if ([...ieEl.size.options].some((option) => option.value === value)) ieEl.size.value = value;
        }
        ieUpdateInfo();
      })
      .catch(() => {});
  }
  if (!ieState.list.loaded) void ieLoadList(true);
  if (itemId) void ieLoadSource(itemId);
  ieStatus(ieState.image ? '就绪' : '请选择图片', null);
}

async function ieSave() {
  if (!ieState.image || ieState.busy) return;
  ieState.busy = true;
  if (ieEl.save) ieEl.save.disabled = true;
  ieStatus('保存中…', null);
  try {
    const exported = await ieExportBlob();
    const data = await ieReadBlobDataUrl(exported.blob);
    const folder = String(ieEl.folder?.value || '编辑').trim() || '编辑';
    const name = String(ieEl.name?.value || '').trim() || `${ieState.item?.name || 'edited'}-edited`;
    const response = await fetch('/api/ext/image-editor/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data, folder, name }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.message || '保存失败');
    ieStatus(`已保存：${result.folder}/${result.file}`, true);
    toast(`已保存到媒体库：${result.folder}/${result.file}`);
    try { localStorage.setItem('efmdEditorFolder', folder); } catch {}
    if (typeof ensureLibrary === 'function') await ensureLibrary(true);
    iePopulateFolders();
    if (ieState.list.loaded) void ieLoadList(true);
  } catch (error) {
    ieStatus(error.message || '保存失败', false);
    toast(error.message || '保存失败');
  } finally {
    ieState.busy = false;
    if (ieEl.save) ieEl.save.disabled = false;
  }
}

async function ieDownload() {
  if (!ieState.image) return;
  try {
    const exported = await ieExportBlob();
    const url = URL.createObjectURL(exported.blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    const base = String(ieEl.name?.value || '').trim() || `${ieState.item?.name || 'edited'}-edited`;
    anchor.download = `${base}.${exported.format === 'jpeg' ? 'jpg' : exported.format}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6000);
    ieStatus('已准备下载', true);
  } catch (error) {
    ieStatus(error.message || '导出失败', false);
  }
}

function wireImageEditor() {
  if (!ieEl.dialog) return;
  try {
    const savedFolder = localStorage.getItem('efmdEditorFolder');
    if (savedFolder && ieEl.folder) ieEl.folder.value = savedFolder;
  } catch {}
  ieEl.close?.addEventListener('click', () => ieEl.dialog.close());
  ieEl.search && (() => {
    let timer = 0;
    ieEl.search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => void ieLoadList(true), 240);
    });
  })();
  ieEl.more?.addEventListener('click', () => void ieLoadList(false));
  ieEl.grid?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ie-item]');
    if (button) void ieLoadSource(button.dataset.ieItem);
  });
  ieEl.aspect?.addEventListener('change', () => {
    const value = ieEl.aspect.value;
    ieState.aspect = value;
    if (!ieState.image || value === 'free') return;
    if (value === 'original') {
      ieState.crop = { x: 0, y: 0, w: 1, h: 1 };
    } else {
      const [rw, rh] = value.split(':').map(Number);
      const dims = ieOrientedDims();
      const normRatio = (rw / rh) * (dims.height / dims.width);
      let w = 1;
      let h = 1;
      if (normRatio >= 1) h = 1 / normRatio;
      else w = normRatio;
      ieState.crop = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
    }
    ieUpdateOverlay();
    ieUpdateInfo();
  });
  ieEl.cropReset?.addEventListener('click', () => {
    ieResetCrop();
    ieUpdateOverlay();
    ieUpdateInfo();
  });
  const rotate = (delta) => {
    if (!ieState.image) return;
    ieState.rotation = (ieState.rotation + delta + 360) % 360;
    ieResetCrop();
    ieSchedulePreview();
    ieUpdateInfo();
  };
  ieEl.rotLeft?.addEventListener('click', () => rotate(-90));
  ieEl.rotRight?.addEventListener('click', () => rotate(90));
  ieEl.rot180?.addEventListener('click', () => rotate(180));
  ieEl.flipH?.addEventListener('click', () => { if (!ieState.image) return; ieState.flipH = !ieState.flipH; ieResetCrop(); ieSchedulePreview(); ieUpdateInfo(); });
  ieEl.flipV?.addEventListener('click', () => { if (!ieState.image) return; ieState.flipV = !ieState.flipV; ieResetCrop(); ieSchedulePreview(); ieUpdateInfo(); });
  ieEl.presets?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ie-preset]');
    if (!button || !ieState.image) return;
    const preset = iePresets[button.dataset.iePreset] || iePresets.original;
    ieState.adjust = { ...iePresets.original, ...preset };
    ieState.preset = button.dataset.iePreset;
    ieSyncAdjustUi();
    ieSchedulePreview();
  });
  document.querySelectorAll('[data-ie-adjust]').forEach((input) => {
    input.addEventListener('input', () => {
      if (!ieState.image) return;
      const value = Number(input.value);
      ieState.adjust[input.dataset.ieAdjust] = Number.isFinite(value) ? value : 0;
      ieState.preset = 'custom';
      ieSyncAdjustUi();
      ieSchedulePreview();
    });
  });
  ieEl.quality?.addEventListener('input', ieSyncAdjustUi);
  ieEl.size?.addEventListener('change', ieUpdateInfo);
  ieEl.format?.addEventListener('change', ieUpdateInfo);
  ieEl.reset?.addEventListener('click', () => { if (ieState.image) { ieResetAll(); ieStatus('已重置', true); } });
  ieEl.save?.addEventListener('click', () => void ieSave());
  ieEl.download?.addEventListener('click', () => void ieDownload());

  // Crop box: drag to move, drag handles to resize.
  ieEl.crop?.addEventListener('pointerdown', (event) => {
    if (!ieState.image) return;
    const handle = event.target.closest('[data-ie-handle]')?.dataset.ieHandle || 'move';
    const rect = ieEl.canvasBox.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    event.preventDefault();
    const start = { x: event.clientX, y: event.clientY, crop: { ...ieState.crop }, handle, width: rect.width, height: rect.height };
    const min = 0.05;
    const onMove = (moveEvent) => {
      const dx = (moveEvent.clientX - start.x) / start.width;
      const dy = (moveEvent.clientY - start.y) / start.height;
      let { x, y, w, h } = start.crop;
      if (handle === 'move') {
        x = ieClamp(x + dx, 0, 1 - w);
        y = ieClamp(y + dy, 0, 1 - h);
      } else {
        if (handle.includes('w')) {
          const right = x + w;
          x = ieClamp(x + dx, 0, right - min);
          w = right - x;
        }
        if (handle.includes('e')) w = ieClamp(w + dx, min, 1 - x);
        if (handle.includes('n')) {
          const bottom = y + h;
          y = ieClamp(y + dy, 0, bottom - min);
          h = bottom - y;
        }
        if (handle.includes('s')) h = ieClamp(h + dy, min, 1 - y);
      }
      ieState.crop = { x, y, w, h };
      if (ieState.aspect !== 'free') {
        ieState.aspect = 'free';
        if (ieEl.aspect) ieEl.aspect.value = 'free';
      }
      ieUpdateOverlay();
      ieUpdateInfo();
    };
    const onUp = () => {
      ieEl.crop.removeEventListener('pointermove', onMove);
      ieEl.crop.removeEventListener('pointerup', onUp);
      ieEl.crop.removeEventListener('pointercancel', onUp);
      try { ieEl.crop.releasePointerCapture(event.pointerId); } catch {}
    };
    ieEl.crop.setPointerCapture?.(event.pointerId);
    ieEl.crop.addEventListener('pointermove', onMove);
    ieEl.crop.addEventListener('pointerup', onUp);
    ieEl.crop.addEventListener('pointercancel', onUp);
  });

  window.addEventListener('resize', ieFitCanvas);
  if (window.ResizeObserver && ieEl.canvasWrap) new ResizeObserver(() => ieFitCanvas()).observe(ieEl.canvasWrap);
}

/* ------------------------------------------------------------------ *
 * Image viewer
 * ------------------------------------------------------------------ */

function openViewer(list, index) {
  if (!list?.length) return;
  state.viewerList = list;
  state.viewerIndex = Math.max(0, Math.min(list.length - 1, index));
  if (!viewerEl.open) viewerEl.showModal();
  renderViewer();
}

function renderViewer() {
  const item = state.viewerList[state.viewerIndex];
  if (!item) return;
  const img = document.getElementById('viewer-img');
  const empty = document.getElementById('viewer-empty');
  document.getElementById('viewer-count').textContent = `IMAGE / ${pad2(state.viewerIndex + 1)} OF ${pad2(state.viewerList.length)}`;
  document.getElementById('viewer-title').textContent = item.name;
  const viewerDownload = document.getElementById('viewer-download');
  if (viewerDownload) {
    viewerDownload.href = `/api/download/${encodeURIComponent(item.id)}`;
    viewerDownload.setAttribute('download', item.fileName || item.name);
  }
  document.getElementById('viewer-fields').textContent = `${item.width && item.height ? `${item.width} × ${item.height}` : '尺寸未知'} │ ${fmtBytes(item.size)}`;
  document.getElementById('viewer-hint').textContent = `${state.viewerIndex + 1} / ${state.viewerList.length} │ ← → 切换 │ Esc 关闭`;
  renderNoteInto(item, 'viewer-note', 'viewer-note-state');
  empty.hidden = true;
  img.hidden = false;
  const needsConverted = ['.heic', '.heif', '.tif', '.tiff'].includes(String(item.ext || '').toLowerCase());
  img.src = needsConverted ? `/api/thumb/${encodeURIComponent(item.id)}?w=1600` : `/media/${encodeURIComponent(item.id)}`;
  img.alt = item.name;
  document.getElementById('viewer-prev').disabled = state.viewerList.length < 2;
  document.getElementById('viewer-next').disabled = state.viewerList.length < 2;
  const preload = (i) => {
    const candidate = state.viewerList[i];
    if (candidate) {
      const pre = new Image();
      pre.src = `/media/${encodeURIComponent(candidate.id)}`;
    }
  };
  preload(state.viewerIndex + 1);
  preload(state.viewerIndex - 1);
}

function stepViewer(delta) {
  if (!state.viewerList.length) return;
  const next = state.viewerIndex + delta;
  if (next < 0 || next >= state.viewerList.length) return;
  state.viewerIndex = next;
  renderViewer();
}

function wireViewer() {
  const img = document.getElementById('viewer-img');
  img.addEventListener('error', () => {
    img.hidden = true;
    document.getElementById('viewer-empty').hidden = false;
  });
  document.getElementById('viewer-close').addEventListener('click', () => viewerEl.close());
  document.getElementById('viewer-prev').addEventListener('click', () => stepViewer(-1));
  document.getElementById('viewer-next').addEventListener('click', () => stepViewer(1));
  viewerEl.addEventListener('click', (event) => {
    if (event.target === viewerEl) viewerEl.close();
  });
  document.addEventListener('keydown', (event) => {
    if (!viewerEl.open) return;
    if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepViewer(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepViewer(1);
    }
  });
}

/* ------------------------------------------------------------------ *
 * Search
 * ------------------------------------------------------------------ */

async function renderSearchPage() {
  const initial = new URLSearchParams(location.search).get('q') || '';
  state.searchQuery = initial;
  app.innerHTML = `
    <section class="page search-page">
      <header class="page-head">
        <div>
          <p class="ef-eyebrow slash">Search / All folders</p>
          <h1>搜索</h1>
        </div>
        <p class="ef-field">文件名 │ 曲名 │ 作者 │ 专辑 │ 文件夹</p>
      </header>
      <div class="search-bar">
        <label class="ef-search"><input id="search-input" type="search" value="${esc(initial)}" placeholder="输入关键词" aria-label="搜索媒体库" autofocus /></label>
        <button class="ef-btn" type="button" id="search-clear">清空</button>
      </div>
      <div class="search-meta">
        <p class="ef-eyebrow slash" id="search-count">Input / 等待输入</p>
        <p class="ef-field" id="search-note"></p>
      </div>
      <div id="search-results"></div>
    </section>`;
  setTitle('搜索');
  const input = document.getElementById('search-input');
  const run = async (q, immediate = false) => {
    state.searchQuery = q;
    const token = ++state.searchToken;
    const url = new URL(location.href);
    if (q.trim()) url.searchParams.set('q', q);
    else url.searchParams.delete('q');
    history.replaceState(null, '', `${url.pathname}${url.search}`);
    if (!q.trim()) {
      document.getElementById('search-count').textContent = 'Input / 等待输入';
      document.getElementById('search-results').innerHTML = renderSearchPrompt();
      document.getElementById('search-note').textContent = '';
      return;
    }
    document.getElementById('search-count').textContent = 'Searching / 搜索中';
    try {
      const data = await api(`/api/search?q=${encodeURIComponent(q)}`);
      if (token !== state.searchToken) return;
      state.searchResults = data.results;
      renderSearchResults(data);
    } catch (err) {
      if (token !== state.searchToken) return;
      document.getElementById('search-results').innerHTML = `<p class="ef-notice" data-flag="注意">${esc(err.message)}</p>`;
    }
  };
  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => run(input.value), 160);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      clearTimeout(timer);
      run(input.value);
    }
  });
  document.getElementById('search-clear').addEventListener('click', () => {
    input.value = '';
    input.focus();
    run('');
  });
  if (initial.trim()) await run(initial);
  else document.getElementById('search-results').innerHTML = renderSearchPrompt();
  input.focus();
  const pos = input.value.length;
  input.setSelectionRange(pos, pos);
}

function renderSearchPrompt() {
  const list = (state.library?.collections || []).slice(0, 4);
  if (!list.length) {
    return '<p class="ef-empty">媒体库里还没有文件。添加文件夹后，可以在这里搜索文件名、曲名和作者。</p>';
  }
  return `
    <div class="search-group">
      <h2>从文件夹开始</h2>
      <ul class="search-rows">
        ${list
          .map(
            (c) => `
          <li>
            <a class="search-row" href="/folder/${encodeURIComponent(c.id)}" data-link>
              ${c.coverUrl ? `<img class="search-thumb" src="${esc(c.coverUrl)}" alt="" loading="lazy" />` : '<span class="search-thumb-fallback">NO ART</span>'}
              <span class="search-main"><span class="search-name">${esc(c.name)}</span><span class="search-sub">${kindLabel(c.kind)} │ ${countUnit(c)} │ ${dateRange(c)}</span></span>
              <span class="search-side">打开</span>
            </a>
          </li>`
          )
          .join('')}
      </ul>
    </div>`;
}

function renderSearchResults(data) {
  const results = data.results || [];
  const countEl = document.getElementById('search-count');
  const noteEl = document.getElementById('search-note');
  countEl.textContent = `Results / ${count(results.length)} 条`;
  noteEl.textContent = data.scan?.scanning ? '媒体库正在扫描，结果可能不完整。' : results.length >= 80 ? '只显示前 80 条。' : '';
  if (!results.length) {
    document.getElementById('search-results').innerHTML = `<p class="ef-empty">没有找到与「${esc(state.searchQuery.trim())}」匹配的文件。换一个关键词，或直接在文件夹里翻阅。</p>`;
    return;
  }
  const groups = [
    { key: 'image', title: '图像', items: results.filter((r) => r.kind === 'image') },
    { key: 'audio', title: '音乐', items: results.filter((r) => r.kind === 'audio') },
  ].filter((g) => g.items.length);
  document.getElementById('search-results').innerHTML = groups
    .map(
      (group) => `
      <section class="search-group">
        <h2>${group.title} <span class="ef-field">${count(group.items.length)}</span></h2>
        <ul class="search-rows">
          ${group.items
            .map((item) => {
              const thumb = item.thumb || item.art;
              const href =
                item.kind === 'image'
                  ? `/folder/${encodeURIComponent(item.collectionId)}?image=${encodeURIComponent(item.id)}`
                  : `/folder/${encodeURIComponent(item.collectionId)}?play=${encodeURIComponent(item.id)}`;
              const sub =
                item.kind === 'image'
                  ? `${item.collectionName} │ ${item.width && item.height ? `${item.width} × ${item.height}` : '尺寸未知'}`
                  : `${item.artist || '未标注作者'}${item.duration ? ` │ ${fmtDuration(item.duration)}` : ''} │ ${item.collectionName}`;
              return `
              <li>
                <a class="search-row" href="${href}" data-link>
                  ${thumb ? `<img class="search-thumb" src="${esc(thumb)}" alt="" loading="lazy" />` : '<span class="search-thumb-fallback">NO ART</span>'}
                  <span class="search-main"><span class="search-name">${esc(item.name)}</span><span class="search-sub">${esc(sub)}</span></span>
                  <span class="search-side">${item.kind === 'image' ? fmtDate(item.time) : fmtDuration(item.duration)}</span>
                </a>
              </li>`;
            })
            .join('')}
        </ul>
      </section>`
    )
    .join('');
}

/* ------------------------------------------------------------------ *
 * Connect
 * ------------------------------------------------------------------ */

function uploadWithProgress(url, files, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    });
    xhr.addEventListener('load', () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText || '{}'); } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.message || `上传失败 (${xhr.status})`));
    });
    xhr.addEventListener('error', () => reject(new Error('上传连接中断。')));
    const form = new FormData();
    for (const file of files) form.append('files', file, file.name);
    xhr.send(form);
  });
}

function uploadStatus(percent, text) {
  let box = document.getElementById('upload-status');
  if (!box) {
    box = document.createElement('div');
    box.id = 'upload-status';
    box.className = 'upload-status';
    box.innerHTML = '<div><span data-upload-text>上传中</span><b data-upload-pct>0%</b></div><i><em></em></i>';
    document.body.append(box);
  }
  box.querySelector('[data-upload-text]').textContent = text;
  box.querySelector('[data-upload-pct]').textContent = `${percent}%`;
  box.querySelector('em').style.width = `${percent}%`;
  box.classList.add('visible');
}

function hideUploadStatus() {
  const box = document.getElementById('upload-status');
  if (box) box.classList.remove('visible');
}

async function uploadFilesTo(url, files) {
  uploadStatus(0, `准备上传 ${files.length} 个文件`);
  try {
    const data = await uploadWithProgress(url, files, (percent) => uploadStatus(percent, `上传 ${files.length} 个文件`));
    uploadStatus(100, '上传完成');
    toast(`${data.files?.length || files.length} 个文件已上传。`);
    setTimeout(hideUploadStatus, 700);
    await route({ keepScroll: true });
  } catch (error) {
    hideUploadStatus();
    toast(error.message || '上传失败。');
  }
}

function filesSubnav(active) {
  const items = [
    ['files', '/files', '文件管理', 'Files'],
    ['mid', '/mid', 'MIDI 可视化', 'MID'],
    ['convert', '/convert', '音频转换', 'Convert'],
  ];
  return `<nav class="files-subnav" aria-label="文件工具">${items.map(([key, href, label, sub]) => `
    <a href="${href}" data-link class="${active === key ? 'active' : ''}"><small>${sub}</small>${label}</a>`).join('')}</nav>`;
}

async function uploadManagedFiles(url, files) {
  uploadStatus(0, `准备上传 ${files.length} 个文件`);
  try {
    const data = await uploadWithProgress(url, files, (percent) => uploadStatus(percent, `上传 ${files.length} 个文件`));
    uploadStatus(100, '上传完成');
    const media = data.media?.length || 0;
    const shared = data.shared?.length || 0;
    toast(`${media} 个媒体进入媒体库，${shared} 个文件进入共享区。`);
    setTimeout(hideUploadStatus, 700);
    await route({ keepScroll: true });
  } catch (error) {
    hideUploadStatus();
    toast(error.message || '上传失败。');
  }
}

async function renderFilesPage() {
  const data = await api('/api/manage');
  const packages = data.packages || [];
  const shared = data.shared || [];
  const media = data.media || [];
  const collections = data.collections || [];
  const canWrite = canWriteNow();
  const mediaExt = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?|mp3|wav|flac|m4a|aac|ogg|opus|wma|lrc)$/i;
  app.innerHTML = `
    <article class="files-page">
      ${filesSubnav('files')}
      <header class="files-head">
        <div>
          <p class="ef-eyebrow slash">Files / Manager</p>
          <h1 class="ef-sheet-head">文件</h1>
          <p class="ef-empty">图片、音频和 LRC 自动进入媒体库；其他文件自动进入共享区。也可以在这里管理、下载和删除。</p>
        </div>
        <div class="files-count"><span class="ef-eyebrow">MEDIA</span><b>${pad2(media.length)}</b></div>
      </header>

      ${canWrite ? '' : '<p class="ef-notice" data-flag="权限">当前账号只读，可以浏览和下载，但不能上传、移动或删除文件。</p>'}
      <section class="upload-zone manager-zone" id="manage-drop">
        <input type="file" id="manage-input" multiple class="file-input-hidden" />
        <div>
          <p class="ef-eyebrow">Smart Upload / 自动分流</p>
          <h2>上传文件</h2>
          <p>图片/音频/视频/LRC → 媒体库；APK、EXE、MID、ZIP 等 → 共享文件。</p>
          <label class="folder-select">目标文件夹
            <select id="manage-folder">
              <option value="">未分组 / 根目录</option>
              ${collections.map((c) => `<option value="${esc(c.id)}">${esc(c.rel || c.name)}</option>`).join('')}
            </select>
          </label>
        </div>
        <label class="ef-btn go" for="manage-input" id="manage-pick">选择文件 <span class="sub">↑</span></label>
      </section>

      <section class="files-section folder-section">
        <div class="block-head"><h2>文件夹 <span class="ef-field">Folders</span></h2><span class="ef-field">${collections.length} 个分类</span></div>
        ${canWrite ? `<div class="folder-create-row"><input id="new-folder-name" type="text" maxlength="80" placeholder="新文件夹名称" /><button class="ef-btn go" type="button" id="create-folder">新建文件夹</button><span class="ef-field">创建在“目标文件夹”下</span></div>` : ''}
        ${collections.length ? `<div class="folder-chip-list">${collections.map((c) => `<a class="folder-chip" href="/folder/${encodeURIComponent(c.id)}" data-link><span class="folder-chip-name">${esc(c.name)}</span><span class="folder-chip-count">${count(c.counts.total)} 项</span></a>`).join('')}</div>` : '<p class="ef-empty">还没有文件夹。创建一个，或直接往 library 目录里放一个目录。</p>'}
      </section>

      <section class="files-section">
        <div class="block-head"><h2>媒体库 <span class="ef-field">Library</span></h2><span class="ef-field">图片 / 音频 / LRC</span></div>
        ${media.length ? `<div class="file-list media-list">${media.slice(0, 60).map((item) => `
          <div class="file-row media-row">
            <span class="media-kind ${item.kind}">${item.kind === 'image' ? 'IMG' : 'AUD'}</span>
            <div class="file-main"><b>${esc(item.fileName || item.name)}</b><span>${esc(item.collectionName || '未分组')} │ ${fmtBytes(item.size)} │ ${fmtDateTime(item.time)}</span></div>
            <a class="ef-btn small" href="${item.downloadUrl}" download>下载 ↓</a>
            <button class="icon-close file-delete" type="button" data-delete-media="${esc(item.id)}" aria-label="删除 ${esc(item.fileName || item.name)}">×</button>
          </div>`).join('')}</div>` : '<p class="ef-empty">媒体库还没有文件。</p>'}
      </section>

      <section class="files-section">
        <div class="block-head"><h2>共享文件 <span class="ef-field">Shared</span></h2><span class="ef-field">${esc(data.sharedDir || 'shared')}/</span></div>
        ${shared.length ? `<div class="file-list">${shared.map((file) => `
          <div class="file-row">
            <span class="file-ext">${esc((file.name.split('.').pop() || 'FILE').slice(0, 4).toUpperCase())}</span>
            <div class="file-main"><b>${esc(file.name)}</b><span>${fmtBytes(file.size)} │ ${fmtDateTime(file.mtime)}</span></div>
            ${mediaExt.test(file.name) ? `<button class="ef-btn small" type="button" data-move-file="${esc(file.name)}">移入媒体库 →</button>` : ''}
            <a class="ef-btn small" href="${file.url}" download>下载 ↓</a>
            <button class="icon-close file-delete" type="button" data-delete-file="${esc(file.name)}" aria-label="删除 ${esc(file.name)}">×</button>
          </div>`).join('')}</div>` : '<p class="ef-empty">还没有共享文件。上传 APK、EXE、MIDI 或 ZIP 会出现在这里。</p>'}
      </section>

      <section class="files-section">
        <div class="block-head"><h2>安装包 <span class="ef-field">Packages</span></h2><span class="ef-field">桌面服务提供完整下载</span></div>
        <div class="package-grid">
          ${packages.map((pkg) => `
            <article class="package-card ${pkg.available ? '' : 'unavailable'}">
              <div class="package-icon">${pkg.id === 'setup' ? 'EXE' : 'APK'}</div>
              <div class="package-main">
                <h3>${esc(pkg.label)}</h3>
                <p>${pkg.available ? fmtBytes(pkg.size) : '当前服务不提供这个包'}</p>
              </div>
              ${pkg.available
                ? `<a class="ef-btn go" href="${pkg.url}" download>下载 <span class="sub">↓</span></a>`
                : '<span class="ef-field">仅 Windows 服务</span>'}
            </article>`).join('')}
        </div>
      </section>
    </article>`;

  const input = document.getElementById('manage-input');
  const drop = document.getElementById('manage-drop');
  input?.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';
    if (files.length) {
      const collection = document.getElementById('manage-folder')?.value || '';
      uploadManagedFiles('/api/manage/upload' + (collection ? '?collection=' + encodeURIComponent(collection) : ''), files);
    }
  });
  drop?.addEventListener('dragover', (event) => { event.preventDefault(); drop.classList.add('dragging'); });
  drop?.addEventListener('dragleave', () => drop.classList.remove('dragging'));
  drop?.addEventListener('drop', (event) => {
    event.preventDefault();
    drop.classList.remove('dragging');
    const files = [...event.dataTransfer.files];
    if (files.length) {
      const collection = document.getElementById('manage-folder')?.value || '';
      uploadManagedFiles('/api/manage/upload' + (collection ? '?collection=' + encodeURIComponent(collection) : ''), files);
    }
  });
  document.querySelectorAll('[data-delete-media]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (!confirm('从媒体库删除这个文件？')) return;
      try {
        await api(`/api/manage/library/${encodeURIComponent(button.dataset.deleteMedia)}`, { method: 'DELETE' });
        toast('媒体文件已删除。');
        await renderFilesPage();
      } catch (error) { toast(error.message || '删除失败。'); }
    });
  });
  document.querySelectorAll('[data-delete-file]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (!confirm(`删除共享文件 ${button.dataset.deleteFile}？`)) return;
      try {
        await api(`/api/files/${encodeURIComponent(button.dataset.deleteFile)}`, { method: 'DELETE' });
        toast('文件已删除。');
        await renderFilesPage();
      } catch (error) { toast(error.message || '删除失败。'); }
    });
  });
  const createFolder = async () => {
    const field = document.getElementById('new-folder-name');
    const name = field?.value.trim() || '';
    if (!name) { toast('先输入文件夹名称。'); field?.focus(); return; }
    const parent = document.getElementById('manage-folder')?.value || '';
    try {
      await api('/api/folders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, parent }) });
      toast('文件夹已创建。');
      await renderFilesPage();
    } catch (error) { toast(error.message || '创建失败。'); }
  };
  document.getElementById('create-folder')?.addEventListener('click', createFolder);
  document.getElementById('new-folder-name')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); createFolder(); } });

  document.querySelectorAll('[data-move-file]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await api('/api/manage/move', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: button.dataset.moveFile }) });
        toast('已移入媒体库。');
        await renderFilesPage();
      } catch (error) { toast(error.message || '移动失败。'); }
    });
  });
}

async function renderMidPage() {
  const data = await api('/api/files');
  const files = (data.shared || []).filter((file) => /\.midi?$/i.test(file.name));
  app.innerHTML = `
    <article class="files-page mid-page">
      ${filesSubnav('mid')}
      <header class="files-head">
        <div>
          <p class="ef-eyebrow slash">MIDI / Piano Roll</p>
          <h1 class="ef-sheet-head">MIDI 可视化</h1>
          <p class="ef-empty">上传或选择共享区里的 .mid/.midi 文件，查看钢琴卷帘并用 Web Audio 合成播放。</p>
        </div>
        <div class="files-count"><span class="ef-eyebrow">FILES</span><b>${pad2(files.length)}</b></div>
      </header>

      <section class="upload-zone manager-zone" id="mid-drop">
        <input type="file" id="mid-input" accept=".mid,.midi,audio/midi,audio/x-midi" multiple class="file-input-hidden" />
        <div>
          <p class="ef-eyebrow">Upload / 上传</p>
          <h2>添加 MIDI 文件</h2>
          <p>MIDI 属于共享文件，保存到 ${esc(data.sharedDir || 'shared')}/。</p>
        </div>
        <label class="ef-btn go" for="mid-input" id="mid-pick">选择 MIDI <span class="sub">↑</span></label>
      </section>

      <section class="files-section">
        <div class="block-head"><h2>文件 <span class="ef-field">MIDI</span></h2><span class="ef-field">本地解析，不上传第三方</span></div>
        ${files.length ? `<div class="file-list">${files.map((file) => `
          <div class="file-row">
            <span class="file-ext">MID</span>
            <div class="file-main"><b>${esc(file.name)}</b><span>${fmtBytes(file.size)} │ ${fmtDateTime(file.mtime)}</span></div>
            <button class="ef-btn small mid-load" type="button" data-mid-file="${esc(file.name)}">载入 →</button>
            <a class="ef-btn small" href="${file.url}" download>下载 ↓</a>
          </div>`).join('')}</div>` : '<p class="ef-empty">共享区还没有 MIDI 文件。</p>'}
      </section>

      <section class="mid-player" id="mid-player" hidden>
        <div class="block-head">
          <h2 id="mid-title">—</h2>
          <span class="ef-field" id="mid-meta">—</span>
        </div>
        <canvas id="mid-canvas" aria-label="MIDI 钢琴卷帘"></canvas>
        <div class="mid-controls">
          <button class="ef-btn go" type="button" id="mid-play">播放 <span class="sub">▶</span></button>
          <button class="ef-btn" type="button" id="mid-stop">停止</button>
          <span class="ef-field" id="mid-progress">00:00 / 00:00</span>
        </div>
      </section>
    </article>`;

  const input = document.getElementById('mid-input');
  const drop = document.getElementById('mid-drop');
  input?.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';
    if (files.length) uploadFilesTo('/api/files/upload', files);
  });
  drop?.addEventListener('dragover', (event) => { event.preventDefault(); drop.classList.add('dragging'); });
  drop?.addEventListener('dragleave', () => drop.classList.remove('dragging'));
  drop?.addEventListener('drop', (event) => {
    event.preventDefault();
    drop.classList.remove('dragging');
    const files = [...event.dataTransfer.files];
    if (files.length) uploadFilesTo('/api/files/upload', files);
  });

  let parsed = null;
  let lastProgress = 0;
  const canvas = document.getElementById('mid-canvas');
  const redraw = () => window.EFMD_MIDI?.draw(canvas, parsed, lastProgress);
  const load = async (name) => {
    try {
      window.EFMD_MIDI?.stop();
      const response = await fetch('/api/files/download/' + encodeURIComponent(name));
      if (!response.ok) throw new Error('读取失败');
      parsed = window.EFMD_MIDI.parse(await response.arrayBuffer());
      lastProgress = 0;
      document.getElementById('mid-player').hidden = false;
      document.getElementById('mid-title').textContent = name;
      document.getElementById('mid-meta').textContent = `${parsed.tracks} 轨 │ ${parsed.notes.length} 音符 │ ${fmtDuration(parsed.duration)}`;
      document.getElementById('mid-progress').textContent = `00:00 / ${fmtDuration(parsed.duration)}`;
      redraw();
      document.getElementById('mid-player').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      toast(error.message || 'MIDI 解析失败。');
    }
  };
  document.querySelectorAll('[data-mid-file]').forEach((button) => {
    button.addEventListener('click', () => load(button.dataset.midFile));
  });
  document.getElementById('mid-play')?.addEventListener('click', () => {
    if (!parsed) return;
    try {
      const handle = window.EFMD_MIDI.play(parsed, {
        from: lastProgress >= 0.995 ? 0 : lastProgress * parsed.duration,
        onProgress: (p) => {
          lastProgress = p;
          redraw();
          document.getElementById('mid-progress').textContent = `${fmtDuration(p * parsed.duration)} / ${fmtDuration(parsed.duration)}`;
        },
        onEnd: () => {
          lastProgress = 0;
          redraw();
          state.midiStop = null;
        },
        onError: (error) => toast(error.message || '音频无法启动，请检查媒体音量。'),
      });
      state.midiStop = handle.stop;
    } catch (error) {
      toast(error.message || '无法播放。');
    }
  });
  document.getElementById('mid-stop')?.addEventListener('click', () => {
    state.midiStop?.();
    state.midiStop = null;
    lastProgress = 0;
    redraw();
  });
  window.addEventListener('resize', redraw, { passive: true });
  if (files.length) load(files[0].name);
}

function encodeWav(buffer) {
  const channels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const frames = buffer.length;
  const bytes = frames * channels * 2;
  const out = new ArrayBuffer(44 + bytes);
  const view = new DataView(out);
  const write = (offset, text) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
  write(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, bytes, true);
  const data = [];
  for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const sample = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out], { type: 'audio/wav' });
}

function encodeMp3(buffer, bitrate = 192) {
  const lame = window.lamejs;
  if (!lame) throw new Error('MP3 编码器未加载。');
  const channels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const left = new Int16Array(buffer.length);
  const right = channels > 1 ? new Int16Array(buffer.length) : null;
  const l = buffer.getChannelData(0);
  const r = channels > 1 ? buffer.getChannelData(1) : null;
  for (let i = 0; i < buffer.length; i++) {
    left[i] = Math.max(-1, Math.min(1, l[i])) < 0 ? Math.max(-1, l[i]) * 0x8000 : Math.min(1, l[i]) * 0x7fff;
    if (right) right[i] = Math.max(-1, Math.min(1, r[i])) < 0 ? Math.max(-1, r[i]) * 0x8000 : Math.min(1, r[i]) * 0x7fff;
  }
  const encoder = new lame.Mp3Encoder(channels, sampleRate, bitrate);
  const chunks = [];
  const block = 1152;
  for (let i = 0; i < left.length; i += block) {
    const lc = left.subarray(i, i + block);
    const rc = right ? right.subarray(i, i + block) : undefined;
    const encoded = channels > 1 ? encoder.encodeBuffer(lc, rc) : encoder.encodeBuffer(lc);
    if (encoded.length) chunks.push(new Int8Array(encoded));
  }
  const tail = encoder.flush();
  if (tail.length) chunks.push(new Int8Array(tail));
  return new Blob(chunks, { type: 'audio/mpeg' });
}

async function renderConvertPage() {
  const data = await api('/api/manage');
  const audioExt = /\.(mp3|wav|flac|m4a|aac|ogg|opus|wma|aiff?|alac)$/i;
  const sources = [
    ...(data.media || []).filter((item) => item.kind === 'audio').map((item) => ({ value: 'lib:' + item.id, label: `${item.fileName || item.name} · ${item.collectionName || '未分组'}`, kind: 'library' })),
    ...(data.shared || []).filter((file) => audioExt.test(file.name)).map((file) => ({ value: 'shared:' + file.name, label: `${file.name} · 共享`, kind: 'shared' })),
  ];
  const hasMp3 = Boolean(window.lamejs);
  app.innerHTML = `
    <article class="files-page convert-page">
      ${filesSubnav('convert')}
      <header class="files-head">
        <div>
          <p class="ef-eyebrow slash">Audio / Convert</p>
          <h1 class="ef-sheet-head">音频转换</h1>
          <p class="ef-empty">在浏览器里解码音频，转成 WAV 或 MP3，再保存回媒体库。原始文件不会被修改。</p>
        </div>
        <div class="files-count"><span class="ef-eyebrow">SOURCE</span><b>${pad2(sources.length)}</b></div>
      </header>

      <section class="convert-panel">
        <label class="field-line">源音频
          <select id="convert-source">
            ${sources.length ? sources.map((source) => `<option value="${esc(source.value)}">${esc(source.label)}</option>`).join('') : '<option value="">没有可转换的音频</option>'}
          </select>
        </label>
        <div class="convert-row">
          <label class="field-line">输出格式
            <select id="convert-format">
              <option value="wav">WAV / 16-bit PCM</option>
              <option value="mp3" ${hasMp3 ? '' : 'disabled'}>MP3 ${hasMp3 ? '192 kbps' : '（编码器未加载）'}</option>
            </select>
          </label>
          <label class="field-line">保存到
            <select id="convert-folder">
              <option value="">媒体库根目录</option>
              ${(data.collections || []).map((c) => `<option value="${esc(c.id)}">${esc(c.rel || c.name)}</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="ef-actions">
          <button class="ef-btn go" type="button" id="convert-run" ${sources.length ? '' : 'disabled'}>开始转换 <span class="sub">↻</span></button>
          <span class="ef-field" id="convert-status">等待选择</span>
        </div>
      </section>

      <section class="convert-result" id="convert-result" hidden>
        <div class="block-head"><h2>转换结果</h2><span class="ef-field" id="convert-result-meta">—</span></div>
        <div class="ef-actions">
          <a class="ef-btn go" id="convert-download" href="#" download>直接下载 ↓</a>
          <button class="ef-btn" type="button" id="convert-save">保存到媒体库</button>
        </div>
      </section>
    </article>`;

  let resultBlob = null;
  let resultName = '';
  const status = document.getElementById('convert-status');
  document.getElementById('convert-run')?.addEventListener('click', async () => {
    const value = document.getElementById('convert-source')?.value;
    const format = document.getElementById('convert-format')?.value || 'wav';
    if (!value) return;
    status.textContent = '读取音频...';
    try {
      let response;
      if (value.startsWith('lib:')) response = await fetch('/media/' + encodeURIComponent(value.slice(4)));
      else response = await fetch('/api/files/download/' + encodeURIComponent(value.slice(7)));
      if (!response.ok) throw new Error('无法读取源音频。');
      const bytes = await response.arrayBuffer();
      status.textContent = '解码中...';
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      let buffer;
      try { buffer = await ctx.decodeAudioData(bytes.slice(0)); } finally { ctx.close().catch(() => {}); }
      status.textContent = format === 'mp3' ? '编码 MP3...' : '编码 WAV...';
      await new Promise((resolve) => setTimeout(resolve, 30));
      resultBlob = format === 'mp3' ? encodeMp3(buffer) : encodeWav(buffer);
      const base = (value.startsWith('lib:') ? (sources.find((s) => s.value === value)?.label || 'audio').split(' · ')[0] : value.slice(7)).replace(/\.[^.]+$/, '');
      resultName = base + '.' + format;
      const url = URL.createObjectURL(resultBlob);
      const link = document.getElementById('convert-download');
      link.href = url;
      link.download = resultName;
      document.getElementById('convert-result').hidden = false;
      document.getElementById('convert-result-meta').textContent = `${resultName} · ${fmtBytes(resultBlob.size)}`;
      status.textContent = '转换完成';
    } catch (error) {
      status.textContent = error.message || '转换失败';
      toast(error.message || '转换失败。');
    }
  });
  document.getElementById('convert-save')?.addEventListener('click', async () => {
    if (!resultBlob || !resultName) return;
    const collection = document.getElementById('convert-folder')?.value || '';
    const form = new FormData();
    form.append('files', new File([resultBlob], resultName, { type: resultBlob.type }), resultName);
    status.textContent = '保存中...';
    try {
      const response = await fetch('/api/upload' + (collection ? '?collection=' + encodeURIComponent(collection) : ''), { method: 'POST', body: form });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || '保存失败。');
      status.textContent = '已保存到媒体库';
      toast('已保存到媒体库。');
    } catch (error) {
      status.textContent = error.message || '保存失败';
      toast(error.message || '保存失败。');
    }
  });
}

/* ------------------------------------------------------------------ *
 * Themes gallery / import
 * ------------------------------------------------------------------ */
function themeSwatches(colors) {
  const list = [colors?.accent, colors?.skyAccent, colors?.paper, colors?.ink].filter(Boolean);
  if (!list.length) return '';
  return `<span class="theme-swatches">${list.map((color) => `<i style="background:${esc(color)}"></i>`).join('')}</span>`;
}

function themeCard(item, { sample = false } = {}) {
  const preview = item.previewUrl
    ? `<img class="theme-shot" src="${esc(item.previewUrl)}" alt="${esc(item.name)} 预览" loading="lazy" />`
    : `<div class="theme-shot theme-shot-blank" style="--c1:${esc(item.colors?.paper || '#f3f1ea')};--c2:${esc(item.colors?.accent || '#ffb31f')}"><span>${esc((item.name || 'T').slice(0, 1))}</span></div>`;
  const tags = (item.tags || []).map((tag) => `<span class="theme-tag">${esc(tag)}</span>`).join('');
  const actions = sample
    ? `<button class="ef-btn" type="button" data-theme-sample="${esc(item.file)}">${item.installed ? '重新导入并启用' : '导入并启用'}</button>`
    : `<button class="ef-btn${item.active ? ' ghost' : ''}" type="button" data-theme-activate="${esc(item.id)}" ${item.active ? 'disabled' : ''}>${item.active ? '使用中' : '启用'}</button>
       <a class="ef-btn ghost" href="/themes/editor?id=${encodeURIComponent(item.id)}" data-link>编辑</a>
       <a class="ef-btn ghost" href="/api/themes/${encodeURIComponent(item.id)}/export" download="${esc(item.id)}.efmdtheme">导出</a>
       <button class="ef-btn ghost danger" type="button" data-theme-delete="${esc(item.id)}">删除</button>`;
  return `<article class="theme-card${item.active ? ' is-active' : ''}${sample ? ' is-sample' : ''}" data-theme-id="${esc(item.id || '')}">
    <div class="theme-thumb">${preview}${item.active ? '<em class="theme-current-flag">ACTIVE</em>' : ''}</div>
    <div class="theme-info">
      <header><h3>${esc(item.name)}</h3>${item.version ? `<span class="theme-ver">v${esc(item.version)}</span>` : ''}</header>
      <p class="theme-by">${esc(item.author || '匿名作者')}${item.description ? ' · ' + esc(item.description) : ''}</p>
      <div class="theme-meta">${themeSwatches(item.colors)}${tags}</div>
      <div class="theme-actions">${actions}</div>
    </div>
  </article>`;
}

async function renderThemesPage() {
  const data = await api('/api/themes');
  const active = data.themes.find((theme) => theme.active);
  const canWrite = state.auth && state.auth.enabled ? Boolean(state.auth.canWrite) : true;
  const effectsOff = document.documentElement.dataset.efEffects === 'off';
  const navEntries = data.navigation && Array.isArray(data.navigation.entries) ? data.navigation.entries : DEFAULT_NAV_ENTRIES;
  const sampleCards = (data.samples || []).map((sample) => themeCard({ ...sample, colors: {}, tags: [] }, { sample: true })).join('');
  const installed = (data.themes || []).map((theme) => themeCard(theme)).join('');
  app.innerHTML = `
  <section class="themes-page">
    <header class="themes-hero">
      <div>
        <p class="ef-eyebrow slash">Themes / 主题工坊</p>
        <h1>主题 <em>THEMES</em></h1>
        <p class="themes-lede">导入 <code>.efmdtheme</code> 主题包，整套替换配色、字体、背景、导航位置、歌词样式、播放器与视频外观；主题还能携带自定义 CSS / JS，并通过 <code>EFMDTheme</code> 把主题色提供给插件。</p>
      </div>
      <div class="themes-summary">
        <div><strong>${data.themes.length}</strong><span>已安装</span></div>
        <div><strong>${data.samples?.length || 0}</strong><span>示例</span></div>
        <div><strong>${active ? esc(active.name) : '默认'}</strong><span>当前主题</span></div>
      </div>
      <div class="themes-hero-tools">
        <a class="ef-btn go" href="/themes/editor" data-link>打开主题编辑器</a>
      </div>
    </header>

    <section class="themes-block">
      <div class="themes-block-head">
        <div><p class="ef-eyebrow slash">Now active</p><h2>当前主题</h2></div>
        <button class="ef-btn ghost" type="button" id="theme-restore-default" ${active ? '' : 'disabled'}>${active ? '恢复默认主题' : '默认主题使用中'}</button>
      </div>
      ${active ? themeCard(active) : '<div class="theme-default-card"><div><strong>默认 · Endfield</strong><p>琥珀信号色 + 纸墨风的原始界面，不受主题包影响。选择一个已安装或示例主题即可切换。</p></div><span class="theme-default-mark">DEFAULT</span></div>'}
    </section>

    <section class="themes-block" id="theme-preferences">
      <div class="themes-block-head">
        <div><p class="ef-eyebrow slash">Navigation / Performance</p><h2>入口与性能</h2></div>
        <span class="themes-hint">${data.navigationCustom ? '侧边栏入口：已自定义' : '侧边栏入口：跟随主题定义'}</span>
      </div>
      <div class="theme-perf-card">
        <div>
          <b>关闭主题特效</b>
          <p>停用主题自定义 JS、视频背景、毛玻璃 / 模糊、过渡与循环动画，保留配色与静态背景。适合安卓 WebView 或低性能设备；设置保存在当前浏览器。</p>
        </div>
        <label class="theme-switch">
          <input type="checkbox" id="theme-effects-off" ${effectsOff ? 'checked' : ''} />
          <span>${effectsOff ? '已关闭特效' : '关闭特效'}</span>
        </label>
      </div>
      <details class="theme-nav-editor" open>
        <summary>编辑侧边栏入口（主题 navigation.entries）</summary>
        <p class="themes-hint">JSON 数组；入口 <code>id</code>：<code>home</code> <code>search</code> <code>files</code> <code>terminal</code> <code>connect</code> <code>ensemble</code> <code>themes</code> <code>plugins</code>。<code>visible:false</code> 可隐藏，<code>label</code>/<code>small</code> 可改名，带 <code>children</code> 的对象是分组（例如“其他”）。桌面侧栏与手机底栏同时生效。</p>
        <textarea id="theme-nav-json" spellcheck="false" aria-label="侧边栏入口 JSON">${esc(JSON.stringify(navEntries, null, 2))}</textarea>
        <div class="theme-actions">
          <button class="ef-btn go" type="button" id="theme-nav-save" ${canWrite ? '' : 'disabled'}>保存入口</button>
          <button class="ef-btn ghost" type="button" id="theme-nav-reset" ${canWrite ? '' : 'disabled'}>恢复主题定义</button>
          <span class="theme-import-status" id="theme-nav-status" role="status"></span>
        </div>
      </details>
    </section>

    <section class="themes-block">
      <div class="themes-block-head">
        <div><p class="ef-eyebrow slash">Plugin-read colors</p><h2>插件颜色接口</h2></div>
      </div>
      <div class="theme-api-card">
        <p>主题 token 全部写入 CSS 变量（<code>--ef-signal</code>、<code>--ef-paper</code>、<code>--ef-ink</code>…），插件界面会自动跟随。主题 JS 与插件脚本可调用：</p>
        <pre><code>EFMDTheme.colors()   // { accent, onAccent, bg, panel, ink, ink2, rule, fontUi, mode, themeId, tri[], … }
EFMDTheme.on('themechange', ({ mode, colors }) =&gt; { /* 日夜切换时刷新 */ })</code></pre>
      </div>
    </section>

    <section class="themes-block">
      <div class="themes-block-head">
        <div><p class="ef-eyebrow slash">Samples / 示例主题</p><h2>示例主题</h2></div>
        <span class="themes-hint">示例包放在 <code>public/themes-samples/</code>，可一键导入</span>
      </div>
      <div class="theme-grid">${sampleCards || '<p class="ef-empty">暂无示例主题。</p>'}</div>
    </section>

    <section class="themes-block">
      <div class="themes-block-head">
        <div><p class="ef-eyebrow slash">Installed</p><h2>已安装主题</h2></div>
        <span class="themes-hint">激活 / 删除后页面会刷新一次以干净加载自定义脚本</span>
      </div>
      <div class="theme-grid">${installed || '<p class="ef-empty">还没有安装主题。导入一个 <code>.efmdtheme</code>，或先用上面的示例主题试试。</p>'}</div>
    </section>

    <section class="themes-block themes-import-block">
      <div class="themes-block-head">
        <div><p class="ef-eyebrow slash">Import</p><h2>导入主题</h2></div>
        <span class="themes-hint">支持 .efmdtheme / .zip，最大 150MB</span>
      </div>
      <div class="theme-drop" id="theme-drop" tabindex="0">
        <input type="file" id="theme-file" accept=".efmdtheme,.zip,application/zip" hidden />
        <div class="theme-drop-icon" aria-hidden="true">＋</div>
        <p><strong>点击选择或拖拽主题包到这里</strong></p>
        <p class="themes-hint">主题包内需包含 <code>theme.json</code>；导入后自动安装并启用。${canWrite ? '' : '当前账号只读，无法导入。'}</p>
      </div>
      <div class="theme-import-status" id="theme-import-status" role="status"></div>
      <details class="theme-spec">
        <summary>主题包能改什么？</summary>
        <ul>
          <li><b>配色与字体</b>：<code>tokens</code> / <code>darkTokens</code> 覆盖全部 CSS 变量；<code>fonts</code> 引入包内 woff2/ttf/otf。</li>
          <li><b>背景</b>：<code>background.image / video / color / overlay / blur / brightness / opacity</code>。</li>
          <li><b>布局</b>：导航位置 <code>top / left / rail / bottom / floating</code>，播放器 <code>dock / glass / floating / minimal</code>，圆角卡片 <code>cut / rounded / flat</code>。</li>
          <li><b>歌词</b>：<code>classic / cinema / karaoke / poster / minimal</code>，对齐、字号、行距、模糊与高光。</li>
          <li><b>音视频</b>：频谱样式 / 封面形状 / 播放器高度；视频圆角、发光、氛围。</li>
          <li><b>自定义代码</b>：<code>css</code>、<code>js</code> 文件或内联 <code>customCss</code>、<code>customJs</code>，JS 可用 <code>EFMDTheme</code> API。</li>
        </ul>
        <p class="themes-hint">完整格式与 API 见仓库 <code>docs/THEMES.md</code>。主题 JS 与插件一样在页面内拥有完整权限，只安装可信来源的主题包。</p>
      </details>
    </section>
  </section>`;
  wireThemesPage(active, canWrite);
}

function wireThemesPage(active, canWrite) {
  const status = document.getElementById('theme-import-status');
  const setStatus = (text, kind = '') => {
    if (!status) return;
    status.textContent = text;
    status.dataset.kind = kind;
  };
  const activate = async (id) => {
    try {
      await api(`/api/themes/${encodeURIComponent(id)}/activate`, { method: 'POST' });
      try { localStorage.removeItem('theme'); localStorage.removeItem('efmd-theme-toggle'); } catch {}
      toast(id === 'default' ? '已恢复默认主题' : '主题已启用，正在刷新…');
      setTimeout(() => location.reload(), 250);
    } catch (error) {
      toast(error.message || '启用主题失败');
    }
  };
  app.querySelectorAll('[data-theme-activate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled || !canWrite) return;
      activate(btn.dataset.themeActivate);
    });
  });
  app.querySelectorAll('[data-theme-delete]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!canWrite) return;
      const id = btn.dataset.themeDelete;
      if (!confirm(`删除主题「${id}」？`)) return;
      btn.disabled = true;
      try {
        await api(`/api/themes/${encodeURIComponent(id)}`, { method: 'DELETE' });
        toast('主题已删除');
        const current = window.__EFMD_THEME__;
        if (current && current.id === id) setTimeout(() => location.reload(), 300);
        else await renderThemesPage();
      } catch (error) {
        btn.disabled = false;
        toast(error.message || '删除失败');
      }
    });
  });
  app.querySelectorAll('[data-theme-sample]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!canWrite) { setStatus('当前账号只读，无法导入主题。', 'err'); return; }
      if (btn.disabled) return;
      btn.disabled = true;
      setStatus('正在导入示例主题…');
      try {
        const result = await api(`/api/themes/import?sample=${encodeURIComponent(btn.dataset.themeSample)}`, { method: 'POST' });
        const id = result.theme?.id;
        if (id) await activate(id);
      } catch (error) {
        btn.disabled = false;
        setStatus(error.message || '示例导入失败', 'err');
        toast(error.message || '示例导入失败');
      }
    });
  });
  document.getElementById('theme-restore-default')?.addEventListener('click', () => {
    if (!canWrite) return;
    activate('default');
  });
  document.getElementById('theme-effects-off')?.addEventListener('change', (event) => {
    try { localStorage.setItem('efmdThemeEffects', event.target.checked ? 'off' : 'on'); } catch {}
    toast(event.target.checked ? '主题特效已关闭，正在刷新…' : '主题特效已开启，正在刷新…');
    setTimeout(() => location.reload(), 200);
  });
  const navStatus = document.getElementById('theme-nav-status');
  const setNavStatus = (text, kind = '') => {
    if (!navStatus) return;
    navStatus.textContent = text;
    navStatus.dataset.kind = kind;
  };
  document.getElementById('theme-nav-save')?.addEventListener('click', async () => {
    if (!canWrite) return;
    let parsed;
    try {
      parsed = JSON.parse(document.getElementById('theme-nav-json').value);
      if (!Array.isArray(parsed)) throw new Error('需要 JSON 数组');
    } catch (error) {
      setNavStatus(error.message || 'JSON 格式不正确', 'err');
      return;
    }
    setNavStatus('正在保存侧边栏入口…');
    try {
      await api('/api/themes/navigation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: parsed }),
      });
      setNavStatus('已保存，正在刷新…', 'ok');
      toast('侧边栏入口已更新');
      setTimeout(() => location.reload(), 350);
    } catch (error) {
      setNavStatus(error.message || '保存失败', 'err');
      toast(error.message || '保存失败');
    }
  });
  document.getElementById('theme-nav-reset')?.addEventListener('click', async () => {
    if (!canWrite) return;
    setNavStatus('正在恢复主题定义的入口…');
    try {
      await api('/api/themes/navigation/reset', { method: 'POST' });
      setNavStatus('已恢复，正在刷新…', 'ok');
      setTimeout(() => location.reload(), 350);
    } catch (error) {
      setNavStatus(error.message || '恢复失败', 'err');
    }
  });

  const importFile = async (file) => {
    if (!file) return;
    if (!canWrite) { setStatus('当前账号只读，无法导入主题。', 'err'); return; }
    if (file.size > 150 * 1024 * 1024) { setStatus('主题包超过 150MB 上限。', 'err'); return; }
    setStatus(`正在导入 ${file.name}（${(file.size / 1048576).toFixed(1)} MB）…`);
    try {
      const result = await api(`/api/themes/import?filename=${encodeURIComponent(file.name)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/zip' },
        body: file,
      });
      const id = result.theme?.id;
      setStatus(`已安装：${result.theme?.name || id}，正在启用…`, 'ok');
      if (id) await activate(id);
    } catch (error) {
      setStatus(error.message || '导入失败', 'err');
      toast(error.message || '导入失败');
    }
  };
  const input = document.getElementById('theme-file');
  const drop = document.getElementById('theme-drop');
  drop?.addEventListener('click', () => { if (canWrite) input?.click(); });
  drop?.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && canWrite) {
      event.preventDefault();
      input?.click();
    }
  });
  input?.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) void importFile(file);
  });
  if (drop) {
    for (const type of ['dragenter', 'dragover']) {
      drop.addEventListener(type, (event) => {
        event.preventDefault();
        drop.classList.add('is-dragging');
      });
    }
    for (const type of ['dragleave', 'drop']) {
      drop.addEventListener(type, (event) => {
        event.preventDefault();
        drop.classList.remove('is-dragging');
      });
    }
    drop.addEventListener('drop', (event) => {
      const file = event.dataTransfer?.files?.[0];
      if (file) void importFile(file);
    });
  }
  void active;
}

/* ------------------------------------------------------------------ *
 * Theme editor
 * ------------------------------------------------------------------ */

const TE_LIGHT_TOKENS = [
  '--ef-paper', '--ef-panel', '--ef-chip', '--ef-ink', '--ef-ink-2', '--ef-rule',
  '--ef-signal', '--ef-on-signal', '--ef-tri-a', '--ef-tri-b', '--ef-tri-c',
  '--ef-tag-bg', '--ef-tag-fg',
];
const TE_DARK_TOKENS = [
  '--ef-paper', '--ef-panel', '--ef-chip', '--ef-ink', '--ef-ink-2', '--ef-rule',
  '--ef-signal', '--ef-on-signal', '--ef-tri-a', '--ef-tri-b', '--ef-tri-c',
];
let themeEditorCleanup = null;

function teClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function teDefaultNavEntries() {
  const fill = (entry) => {
    const meta = NAV_META[entry.id] || {};
    const out = { id: entry.id, label: entry.label || meta.label || entry.id, small: entry.small || meta.small || '', visible: entry.visible !== false };
    if (Array.isArray(entry.children)) out.children = entry.children.map(fill);
    return out;
  };
  return DEFAULT_NAV_ENTRIES.map(fill);
}

function teBlankTheme() {
  return {
    id: 'my-theme',
    name: '我的主题',
    author: '',
    version: '1.0.0',
    description: '',
    mode: 'light',
    tokens: {
      '--ef-paper': '#f3f1ea', '--ef-panel': '#fffefa', '--ef-chip': '#e7e3d8',
      '--ef-ink': '#161616', '--ef-ink-2': '#5c5c5c', '--ef-rule': '#dcd8cc',
      '--ef-signal': '#ffb31f', '--ef-on-signal': '#161616',
      '--ef-tri-a': '#ff00f0', '--ef-tri-b': '#ffb31f', '--ef-tri-c': '#00ffa2',
      '--ef-tag-bg': '#161616', '--ef-tag-fg': '#fffefa',
    },
    darkTokens: {
      '--ef-paper': '#1b1a17', '--ef-panel': '#24221e', '--ef-chip': '#302c26',
      '--ef-ink': '#f1eee4', '--ef-ink-2': '#b8b2a4', '--ef-rule': '#3c372f',
      '--ef-signal': '#ffc24a', '--ef-on-signal': '#17130a',
      '--ef-tri-a': '#f0a8d0', '--ef-tri-b': '#ffc24a', '--ef-tri-c': '#8fc7f2',
    },
    fonts: [],
    background: { image: '', video: '', color: '#f3f1ea', overlay: '', blur: 0, brightness: 1, opacity: 1, fixed: true, position: 'center', size: 'cover' },
    layout: { nav: 'top', player: 'dock', card: 'cut', lyrics: 'classic', glass: 0.72, radius: 14, pageWidth: 1440, navWidth: 216, panelAlpha: 0.78 },
    lyrics: { align: 'left', size: 1, lineHeight: 1.55, blur: false, glow: false, highlight: 'auto' },
    audio: { visualizer: 'bars', cover: 'square', height: 84 },
    video: { radius: 12, glow: false, ambient: false },
    navigation: { entries: teDefaultNavEntries() },
    preview: '',
  };
}

function teGetPath(object, path) {
  return String(path || '').split('.').reduce((current, key) => (current == null ? undefined : current[key]), object);
}

function teSetPath(object, path, value) {
  const parts = String(path || '').split('.');
  let current = object;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!current[parts[i]] || typeof current[parts[i]] !== 'object') current[parts[i]] = {};
    current = current[parts[i]];
  }
  current[parts[parts.length - 1]] = value;
}

function teReadDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
}

async function renderThemeEditorPage() {
  if (themeEditorCleanup) {
    try { themeEditorCleanup(); } catch {}
    themeEditorCleanup = null;
  }
  const params = new URLSearchParams(location.search);
  const requestedId = params.get('id') || '';
  let source = null;
  if (requestedId) {
    try {
      source = await api(`/api/themes/${encodeURIComponent(requestedId)}/editor`);
    } catch (error) {
      toast(error.message || '主题不存在，已改为新建主题。');
    }
  }
  let themeList = [];
  try { themeList = (await api('/api/themes')).themes || []; } catch {}
  const sourceTheme = source && source.theme ? source.theme : null;
  const state = {
    baseId: sourceTheme ? sourceTheme.id : null,
    theme: sourceTheme ? teClone(sourceTheme) : teBlankTheme(),
    cssText: source ? source.cssText || '' : '',
    jsText: source ? source.jsText || '' : '',
    bgUrl: sourceTheme && sourceTheme.background ? sourceTheme.background.imageUrl || '' : '',
    coverUrl: sourceTheme ? sourceTheme.previewUrl || '' : '',
    fontUrls: Object.fromEntries(((sourceTheme && sourceTheme.fonts) || []).filter((font) => font.url).map((font) => [font.src, font.url])),
    pending: { background: null, preview: null },
    pendingFont: null,
    device: 'desktop',
    view: 'home',
    dark: Boolean(sourceTheme && sourceTheme.mode === 'dark'),
    dirty: false,
    previewTimer: null,
  };
  if (!state.theme.layout) state.theme.layout = teBlankTheme().layout;
  if (!state.theme.layout.lyrics) state.theme.layout.lyrics = (state.theme.lyrics && state.theme.lyrics.style) || 'classic';
  if (!state.theme.tokens) state.theme.tokens = {};
  if (!state.theme.darkTokens) state.theme.darkTokens = {};
  if (!state.theme.navigation || !Array.isArray(state.theme.navigation.entries)) state.theme.navigation = { entries: teDefaultNavEntries() };
  if (!Array.isArray(state.theme.fonts)) state.theme.fonts = [];
  if (!state.theme.background) state.theme.background = teBlankTheme().background;
  if (!state.theme.lyrics) state.theme.lyrics = teBlankTheme().lyrics;
  if (!state.theme.audio) state.theme.audio = teBlankTheme().audio;
  if (!state.theme.video) state.theme.video = teBlankTheme().video;

  const get = (path) => teGetPath(state.theme, path);
  const field = (label, path, { type = 'text', kind = 'string', min, max, step, hint = '' } = {}) => {
    const value = get(path);
    const attrs = [
      `type="${type}"`, `data-te-path="${esc(path)}"`, kind !== 'string' ? `data-te-kind="${kind}"` : '',
      min != null ? `min="${min}"` : '', max != null ? `max="${max}"` : '', step != null ? `step="${step}"` : '',
    ].filter(Boolean).join(' ');
    return `<label class="te-field"><span>${esc(label)}${hint ? ` <small>${esc(hint)}</small>` : ''}</span><input ${attrs} value="${esc(value ?? '')}" spellcheck="false" /></label>`;
  };
  const textarea = (label, path, rows = 3) => `<label class="te-field te-span-2"><span>${esc(label)}</span><textarea data-te-path="${esc(path)}" rows="${rows}" spellcheck="false">${esc(get(path) ?? '')}</textarea></label>`;
  const selectField = (label, path, options) => {
    const value = String(get(path) ?? '');
    return `<label class="te-field"><span>${esc(label)}</span><select data-te-path="${esc(path)}">${options.map(([val, text]) => `<option value="${esc(val)}"${val === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
  };
  const checkField = (label, path) => `<label class="te-check"><input type="checkbox" data-te-path="${esc(path)}" ${get(path) ? 'checked' : ''} /><span>${esc(label)}</span></label>`;
  const rangeField = (label, path, min, max, step) => {
    const value = Number(get(path));
    return `<label class="te-field te-range"><span>${esc(label)} <output data-te-out="${esc(path)}">${Number.isFinite(value) ? value : ''}</output></span><input type="range" data-te-path="${esc(path)}" data-te-kind="number" min="${min}" max="${max}" step="${step}" value="${Number.isFinite(value) ? value : min}" /></label>`;
  };
  const tokenRows = (tokens, keys, prefix) => keys.map((key) => {
    const path = `${prefix}.${key}`;
    const value = tokens[key] ?? '';
    const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
    return `<div class="te-token"><code>${esc(key)}</code><input type="color" data-te-color="${esc(path)}" value="${hex}" aria-label="${esc(key)} 颜色" /><input type="text" data-te-path="${esc(path)}" value="${esc(value)}" spellcheck="false" /></div>`;
  }).join('');
  const thumb = (url, label) => url
    ? `<img src="${esc(url)}" alt="${esc(label)}" />`
    : `<span>＋</span>`;
  const buildForm = () => `
    <details class="te-section" open>
      <summary>基础 <small>Basic</small></summary>
      <div class="te-grid">
        ${field('主题 ID', 'id', { hint: '小写字母 / 数字 / - / _' })}
        ${field('名称', 'name')}
        ${field('作者', 'author')}
        ${field('版本', 'version')}
        ${textarea('描述', 'description', 2)}
        ${selectField('默认模式', 'mode', [['light', '浅色'], ['dark', '深色']])}
      </div>
      <p class="te-hint">保存为副本时会把 CSS / JS 里的 <code>data-ef-theme="旧ID"</code> 选择器改写为新 ID；直接改 ID 时右侧预览会暂时失去旧主题的自定义 CSS。</p>
    </details>
    <details class="te-section" open>
      <summary>配色 <small>Palette</small></summary>
      <div class="te-subhead">浅色 tokens</div>
      <div class="te-tokens">${tokenRows(state.theme.tokens, TE_LIGHT_TOKENS, 'tokens')}</div>
      <div class="te-subhead">深色 tokens</div>
      <div class="te-tokens">${tokenRows(state.theme.darkTokens, TE_DARK_TOKENS, 'darkTokens')}</div>
      <p class="te-hint">颜色输入框同步文字值；别名 / 渐变可继续在自定义 CSS 里写。主题色也能被 <code>EFMDTheme.colors()</code> 读取。</p>
    </details>
    <details class="te-section">
      <summary>背景与封面 <small>Background</small></summary>
      <div class="te-asset-row">
        <div class="te-thumb te-thumb-bg">${thumb(state.pending.background || state.bgUrl, '背景预览')}</div>
        <div class="te-asset-copy">
          <b>背景图</b>
          <p class="te-hint">${state.pending.background ? '新图片待保存' : state.theme.background.image || '未设置背景图'}</p>
          <div class="te-inline"><input type="file" id="te-bg-file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif" /><button type="button" class="ef-btn small ghost" id="te-bg-clear">移除</button></div>
        </div>
      </div>
      <div class="te-asset-row">
        <div class="te-thumb te-thumb-cover">${thumb(state.pending.preview || state.coverUrl, '封面预览')}</div>
        <div class="te-asset-copy">
          <b>卡片预览图</b>
          <p class="te-hint">${state.pending.preview ? '新封面待保存' : state.theme.preview || '未设置预览图'}</p>
          <div class="te-inline"><input type="file" id="te-cover-file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif" /><button type="button" class="ef-btn small ghost" id="te-cover-clear">移除</button></div>
        </div>
      </div>
      <div class="te-grid">
        ${field('背景色', 'background.color')}
        ${selectField('尺寸', 'background.size', [['cover', 'cover'], ['contain', 'contain'], ['auto', 'auto']])}
        ${field('位置', 'background.position', { hint: '如 center 24%' })}
        ${checkField('固定背景（fixed）', 'background.fixed')}
        ${textarea('遮罩 / 渐变 overlay', 'background.overlay', 2)}
        ${rangeField('模糊 blur', 'background.blur', 0, 40, 0.5)}
        ${rangeField('亮度 brightness', 'background.brightness', 0.2, 2, 0.02)}
        ${rangeField('不透明度 opacity', 'background.opacity', 0, 1, 0.02)}
      </div>
    </details>
    <details class="te-section">
      <summary>字体与字体栈 <small>Typography</small></summary>
      <div class="te-grid">
        ${field('界面字体 --ef-font-ui', 'tokens.--ef-font-ui')}
        ${field('正文字体 --ef-font-text', 'tokens.--ef-font-text')}
        ${field('等宽字体 --ef-font-mono', 'tokens.--ef-font-mono')}
      </div>
      <div class="te-font-list">${(state.theme.fonts || []).map((font, index) => `<div class="te-font-row"><b>${esc(font.family)}</b><code>${esc(font.src)}</code><button type="button" class="ef-btn small ghost" data-te-remove-font="${index}">移除</button></div>`).join('') || '<p class="te-hint">还没有包内字体。</p>'}</div>
      ${state.pendingFont ? `<div class="te-font-row is-pending"><b>${esc(state.pendingFont.family)}</b><code>${esc(state.pendingFont.fileName)} · 待保存</code></div>` : ''}
      <div class="te-font-add">
        <div class="te-inline"><input id="te-font-file" type="file" accept=".woff2,.woff,.ttf,.otf,font/*" /></div>
        <div class="te-grid">
          <label class="te-field"><span>字体家族名</span><input id="te-font-family" type="text" value="${esc((state.pendingFont && state.pendingFont.family) || 'Custom Font')}" /></label>
          <label class="te-field"><span>字重</span><input id="te-font-weight" type="text" value="${esc((state.pendingFont && state.pendingFont.weight) || '400 700')}" /></label>
          <label class="te-check te-span-2"><input id="te-font-apply" type="checkbox" checked /><span>上传后自动设为界面与正文字体（可再改上面的 tokens）</span></label>
        </div>
        <p class="te-hint">支持 woff2 / woff / ttf / otf，单个文件最大 20MB。字体名字不要在家族名里写引号。</p>
      </div>
    </details>
    <details class="te-section" open>
      <summary>布局与播放器 <small>Layout</small></summary>
      <div class="te-grid">
        ${selectField('导航位置', 'layout.nav', [['top', 'top 顶部'], ['left', 'left 左侧栏'], ['rail', 'rail 窄竖栏'], ['bottom', 'bottom 底部 Dock'], ['floating', 'floating 悬浮玻璃条']])}
        ${selectField('播放器样式', 'layout.player', [['dock', 'dock 贴底'], ['glass', 'glass 玻璃'], ['floating', 'floating 悬浮'], ['minimal', 'minimal 极简']])}
        ${selectField('卡片形状', 'layout.card', [['cut', 'cut 切角'], ['rounded', 'rounded 圆角'], ['flat', 'flat 平直']])}
        ${rangeField('毛玻璃 glass', 'layout.glass', 0, 1, 0.02)}
        ${rangeField('圆角 radius', 'layout.radius', 0, 36, 1)}
        ${rangeField('面板不透明度', 'layout.panelAlpha', 0.3, 1, 0.02)}
        ${field('页面最大宽度', 'layout.pageWidth', { type: 'number', kind: 'number', min: 960, max: 2200, step: 10 })}
        ${field('侧栏宽度（桌面）', 'layout.navWidth', { type: 'number', kind: 'number', min: 76, max: 300, step: 2 })}
      </div>
    </details>
    <details class="te-section">
      <summary>歌词、音频与视频 <small>Lyrics / Media</small></summary>
      <div class="te-grid">
        ${selectField('歌词样式', 'layout.lyrics', [['classic', 'classic 经典'], ['cinema', 'cinema 电影感'], ['karaoke', 'karaoke 卡拉 OK'], ['poster', 'poster 海报'], ['minimal', 'minimal 极简']])}
        ${selectField('歌词对齐', 'lyrics.align', [['left', '左对齐'], ['center', '居中']])}
        ${rangeField('歌词字号倍率', 'lyrics.size', 0.8, 2.6, 0.01)}
        ${rangeField('歌词行距', 'lyrics.lineHeight', 1.15, 2.4, 0.01)}
        ${selectField('高亮方式', 'lyrics.highlight', [['auto', 'auto'], ['pill', 'pill'], ['underline', 'underline'], ['plain', 'plain']])}
        ${checkField('歌词模糊 blur', 'lyrics.blur')}
        ${checkField('歌词发光 glow', 'lyrics.glow')}
        ${selectField('频谱样式', 'audio.visualizer', [['bars', 'bars 柱条'], ['wave', 'wave 波形'], ['none', 'none 关闭']])}
        ${selectField('封面形状', 'audio.cover', [['square', 'square'], ['rounded', 'rounded'], ['circle', 'circle']])}
        ${field('播放器高度', 'audio.height', { type: 'number', kind: 'number', min: 64, max: 140, step: 1 })}
        ${rangeField('视频圆角', 'video.radius', 0, 32, 1)}
        ${checkField('视频发光', 'video.glow')}
        ${checkField('视频氛围 ambient', 'video.ambient')}
      </div>
    </details>
    <details class="te-section">
      <summary>侧边栏 / 手机底栏入口 <small>Navigation</small></summary>
      <p class="te-hint">JSON 数组；带 <code>children</code> 的对象是分组。可用 id：home、search、files、terminal、connect、themes、plugins。</p>
      <textarea id="te-nav-json" class="te-code" rows="13" spellcheck="false">${esc(JSON.stringify((state.theme.navigation && state.theme.navigation.entries) || [], null, 2))}</textarea>
      <div class="te-inline"><span id="te-nav-status" class="te-hint" role="status"></span><button type="button" class="ef-btn small ghost" id="te-nav-reset">恢复默认入口</button></div>
    </details>
    <details class="te-section">
      <summary>自定义 CSS / JS <small>Advanced</small></summary>
      <label class="te-field te-span-2"><span>主题 CSS（保存为包内 theme.css）</span><textarea id="te-css" class="te-code" rows="12" spellcheck="false">${esc(state.cssText)}</textarea></label>
      <label class="te-field te-span-2"><span>主题 JS（保存为包内 theme.js；静态预览不会执行脚本）</span><textarea id="te-js" class="te-code" rows="8" spellcheck="false">${esc(state.jsText)}</textarea></label>
      <p class="te-hint">CSS 会实时应用到右侧预览；JS 拥有完整页面权限，只安装/运行可信来源的主题脚本。</p>
    </details>`;

  const installedOptions = themeList.map((theme) => `<option value="${esc(theme.id)}"${theme.id === state.baseId ? ' selected' : ''}>${esc(theme.name)} · ${esc(theme.id)}</option>`).join('');
  app.innerHTML = `
    <section class="theme-editor-page">
      <header class="te-head">
        <div>
          <p class="ef-eyebrow slash">Theme Studio / 主题编辑器</p>
          <h1>主题编辑器 <em>STUDIO</em></h1>
          <p class="te-lede">逐项调整 tokens、背景、字体、布局、歌词与导航；右侧实时预览与站点共用同一套 CSS。保存后会生成或更新一个 <code>.efmdtheme</code> 主题包。</p>
        </div>
        <div class="te-head-actions">
          <label class="te-field te-load"><span>载入已安装主题</span><select id="te-load-theme"><option value="">＋ 新建主题</option>${installedOptions}</select></label>
          <a class="ef-btn ghost" href="/themes" data-link>← 返回主题页</a>
        </div>
      </header>
      <div class="te-toolbar">
        <span id="te-status" class="te-status" role="status">${state.baseId ? `正在编辑 ${esc(state.baseId)}` : '新建主题'}</span>
        <span class="te-toolbar-spacer"></span>
        <button type="button" class="ef-btn small ghost" id="te-new">新建</button>
        <button type="button" class="ef-btn small" id="te-export">导出 .efmdtheme</button>
        <button type="button" class="ef-btn small" id="te-save">仅保存</button>
        <button type="button" class="ef-btn go" id="te-save-activate">保存并启用</button>
      </div>
      <div class="te-layout">
        <form class="te-form" id="te-form" autocomplete="off">
          <div id="te-form-fields">${buildForm()}</div>
        </form>
        <aside class="te-preview">
          <div class="te-preview-bar">
            <div class="te-seg" role="group" aria-label="预览设备">
              <button type="button" data-te-device="desktop" class="active">桌面 1440</button>
              <button type="button" data-te-device="mobile">手机 390</button>
            </div>
            <div class="te-seg" role="group" aria-label="预览页面">
              <button type="button" data-te-view="home" class="active">首页</button>
              <button type="button" data-te-view="player">播放器</button>
              <button type="button" data-te-view="nowplaying">正在播放</button>
            </div>
            <label class="te-check te-dark-preview"><input type="checkbox" id="te-preview-dark" ${state.dark ? 'checked' : ''} /><span>夜间预览</span></label>
            <button type="button" class="ef-btn small ghost" id="te-refresh">刷新预览</button>
          </div>
          <div class="te-frame-wrap" id="te-frame-wrap"><iframe id="te-frame" title="主题实时预览"></iframe></div>
          <p class="te-hint te-preview-note">预览是使用同款 CSS 的静态页面：改配色、布局、歌词、背景会立即刷新；自定义 JS 保存启用后才会运行。</p>
        </aside>
      </div>
    </section>`;
  const form = document.getElementById('te-form');
  const fieldsHost = document.getElementById('te-form-fields');
  const statusEl = document.getElementById('te-status');
  const setStatus = (text, kind = '') => {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.dataset.kind = kind;
  };
  const syncOutputs = () => {
    document.querySelectorAll('[data-te-out]').forEach((out) => {
      const value = teGetPath(state.theme, out.dataset.teOut);
      if (value != null) out.textContent = String(value);
    });
  };
  const rebuildForm = () => {
    if (fieldsHost) fieldsHost.innerHTML = buildForm();
    syncOutputs();
  };
  const fontCssStack = (family) => `'${family.replace(/'/g, '')}', 'Saira Variable', 'MiSans', 'Microsoft YaHei', sans-serif`;
  const applyPendingFontToTokens = () => {
    if (!state.pendingFont) return;
    const stack = fontCssStack(state.pendingFont.family);
    state.theme.tokens['--ef-font-ui'] = stack;
    state.theme.tokens['--ef-font-text'] = stack;
  };
  const markDirty = () => {
    state.dirty = true;
    setStatus(state.baseId ? `已修改 · ${state.baseId}` : '新建主题 · 未保存');
  };

  const drawPreviewViz = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    document.querySelectorAll('canvas.np-viz, canvas.p-viz').forEach((canvas) => {
      const cssW = canvas.clientWidth || 600;
      const cssH = canvas.clientHeight || 38;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cs = getComputedStyle(canvas);
      const accent = cs.getPropertyValue('--ef-viz-accent').trim() || getComputedStyle(document.documentElement).getPropertyValue('--ef-signal').trim() || '#ffb31f';
      const ink = cs.color || 'currentColor';
      if (document.documentElement.dataset.efViz === 'wave') {
        ctx.strokeStyle = canvas.classList.contains('p-viz') ? '#f4f4f2' : accent;
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        for (let x = 0; x <= cssW; x += 3) {
          const y = cssH / 2 + Math.sin(x / 17) * (cssH / 5) * (0.4 + 0.6 * Math.abs(Math.sin(x / 53)));
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {
        const bars = Math.max(24, Math.min(96, Math.round(cssW / 6)));
        const barWidth = cssW / bars;
        for (let i = 0; i < bars; i++) {
          const h = Math.max(2, (cssH - 3) * (0.18 + 0.65 * Math.abs(Math.sin(i * 0.43 + 0.7) * Math.cos(i * 0.11))));
          ctx.fillStyle = i % 8 === 0 ? accent : canvas.classList.contains('p-viz') ? '#f4f4f2' : ink;
          ctx.globalAlpha = i % 8 === 0 ? 0.95 : canvas.classList.contains('p-viz') ? 0.5 : 0.66;
          ctx.fillRect(i * barWidth, cssH - h, Math.max(1, barWidth - 1), h);
        }
      }
      ctx.globalAlpha = 1;
    });
  };

  const buildPreviewHtml = () => {
    const theme = state.theme;
    const layout = theme.layout || {};
    const background = theme.background || {};
    const previewId = /^[a-z0-9][a-z0-9_-]{0,39}$/.test(String(theme.id || '')) ? theme.id : 'editor-preview';
    const idAttr = esc(previewId);
    const bgUrl = state.pending.background || state.bgUrl || '';
    const videoUrl = background.videoUrl || '';
    const tokens = theme.tokens || {};
    const darkTokens = theme.darkTokens || {};
    const tokenDecl = (object) => Object.entries(object || {}).map(([key, value]) => `${key}:${value};`).join('');
    const vars = [
      '--theme-accent:var(--ef-signal)',
      `--theme-page-max:${layout.pageWidth || 1440}px`,
      `--theme-nav-w:${layout.navWidth || 216}px`,
      `--theme-radius:${layout.radius ?? 14}px`,
      `--theme-glass:${layout.glass ?? 0.72}`,
      `--theme-panel-alpha:${Math.round((layout.panelAlpha ?? 0.78) * 100)}%`,
      background.color ? `--theme-bg-color:${background.color}` : '',
      bgUrl ? `--theme-bg-image:url("${String(bgUrl).replace(/"/g, '%22')}")` : '',
      videoUrl ? `--theme-bg-video:url("${String(videoUrl).replace(/"/g, '%22')}")` : '',
      background.overlay ? `--theme-bg-overlay:${background.overlay}` : '',
      `--theme-bg-blur:${background.blur || 0}px`,
      `--theme-bg-brightness:${background.brightness ?? 1}`,
      `--theme-bg-opacity:${background.opacity ?? 1}`,
      `--theme-bg-size:${background.size || 'cover'}`,
      `--theme-bg-position:${background.position || 'center'}`,
      `--theme-lyric-scale:${(theme.lyrics && theme.lyrics.size) ?? 1}`,
      `--theme-lyric-leading:${(theme.lyrics && theme.lyrics.lineHeight) ?? 1.55}`,
      `--theme-player-h:${(theme.audio && theme.audio.height) || 84}px`,
      `--theme-video-radius:${(theme.video && theme.video.radius) ?? 12}px`,
    ].filter(Boolean);
    const fontFaces = (theme.fonts || []).map((font) => {
      const url = state.fontUrls[font.src] || (state.baseId && font.src && !/^https?:|^\//i.test(font.src) ? `/theme-assets/${encodeURIComponent(state.baseId)}/${font.src}` : '');
      if (!url) return '';
      return `@font-face{font-family:'${String(font.family).replace(/'/g, '')}';src:url('${url}');font-weight:${font.weight || '400'};font-style:${font.style || 'normal'};font-display:swap;}`;
    }).join('');
    const pendingFontFace = state.pendingFont
      ? `@font-face{font-family:'${String(state.pendingFont.family).replace(/'/g, '')}';src:url('${state.pendingFont.dataUrl}');font-weight:${state.pendingFont.weight || '400 700'};font-style:normal;font-display:swap;}`
      : '';
    const cssText = state.cssText.replace(/<\/style/gi, '<\\/style');
    const navMain = ((theme.navigation && theme.navigation.entries) || []).map((entry) => navEntryMarkup(entry, false)).join('');
    const navMobile = ((theme.navigation && theme.navigation.entries) || []).map((entry) => navEntryMarkup(entry, true)).join('');
    const hero = `
      <section class="hero">
        <div class="hero-copy">
          <p class="ef-eyebrow slash">Local Media Archive / 2026</p>
          <h1 class="ef-wordmark hero-wordmark" aria-label="ARCHIVE LOCAL"><span class="solid ef-in-drive">ARCHIVE</span><span class="hollow ef-in-drive" aria-hidden="true">LOCAL</span></h1>
          <p class="hero-cn">本地媒资库</p>
          <p class="hero-lede">这台机器上的图像与音乐，按文件夹归档。打开文件夹，按文件时间翻阅；不经过云端，也不上传任何内容。</p>
          <ul class="ef-facts"><li><span class="ef-field">文件夹</span> 16</li><li><span class="ef-field">图像</span> 189</li><li><span class="ef-field">曲目</span> 17</li><li><span class="ef-field">视频</span> 3</li></ul>
          <div class="ef-actions hero-actions"><a class="ef-btn go" href="#">浏览文件夹 <span class="sub">16</span></a><a class="ef-btn" href="#">搜索全部</a></div>
        </div>
        <div class="hero-visual">
          <figure class="ef-frame hero-frame"><span class="hero-frame-no">No.03</span><div class="window"><img src="/assets/icon-512.png" alt="" /></div><figcaption class="ef-plate"><b>旧城夜行</b><span>2026.05 — 2026.06 · 3 张</span></figcaption></figure>
          <div class="hero-latest"><div><p class="ef-eyebrow slash" style="margin:0 0 0.25rem">From the archive</p><a href="#">旧城夜行</a></div><p class="ef-field">2026.06.01 19:46<br />355 KB</p></div>
        </div>
      </section>
      <section class="library-section" id="index">
        <div class="index-head"><div><p class="ef-eyebrow slash">Index / Folders</p><h2>文件夹</h2></div><span class="ef-field">16 / 16</span></div>
        <div class="folder-list">
          <article class="folder-row"><span class="folder-no">01</span><div class="folder-previews"></div><div class="folder-title"><b>旧城夜行</b><small>2026.05 — 2026.06</small></div><div class="folder-count"><b>3</b><span>张</span></div><span class="folder-kind kind-images">图像</span><span class="folder-open">打开</span></article>
          <article class="folder-row"><span class="folder-no">02</span><div class="folder-previews"></div><div class="folder-title"><b>观测站电台</b><small>3 首 · 2:37</small></div><div class="folder-count"><b>3</b><span>首</span></div><span class="folder-kind kind-audio">音频</span><span class="folder-open">打开</span></article>
          <article class="folder-row"><span class="folder-no">03</span><div class="folder-previews"></div><div class="folder-title"><b>雨棚录音</b><small>2026.07</small></div><div class="folder-count"><b>2</b><span>首</span></div><span class="folder-kind kind-audio">音频</span><span class="folder-open">打开</span></article>
        </div>
      </section>`;
    const header = `
      <div class="ef-tri" aria-hidden="true"><i></i><i></i><i></i></div>
      <header class="site-head">
        <a class="brand" href="#"><span class="brand-seal" aria-hidden="true"><img src="/assets/icon-192.png" alt="" /></span><span class="brand-text">EFMD<small>LOCAL ARCHIVE / 本地媒资库</small></span></a>
        <nav class="main-nav" aria-label="主导航">${navMain}</nav>
        <div class="head-util"><span class="net-state"><i></i><span>内网在线</span></span><button class="theme-btn" type="button"><span class="theme-icon" aria-hidden="true"></span><span>${state.dark ? '日间' : '夜间'}</span></button></div>
      </header>
      <nav class="ef-tabbar mobile-tabbar" aria-label="主要导航">${navMobile}</nav>`;
    const player = `
      <div class="player is-playing" aria-label="音乐播放器">
        <canvas class="p-viz" aria-hidden="true"></canvas>
        <button class="player-art" type="button"><img id="player-art" src="/assets/icon-512.png" alt="" /></button>
        <div class="player-meta"><p class="ef-eyebrow">Now playing</p><button class="player-title" type="button">无人值守</button><p class="player-artist">观测站</p></div>
        <div class="player-main"><div class="player-buttons"><button class="pbtn" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg></button><button class="pbtn play" type="button"><svg class="icon-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg></button><button class="pbtn" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></button></div><div class="player-timeline"><time>0:01</time><input type="range" min="0" max="1000" value="86" aria-label="播放进度" /><time>0:47</time></div></div>
        <div class="player-extra"><span class="player-quality">MP3</span><button class="pbtn text" type="button">词</button><button class="pbtn text" type="button" aria-pressed="true">谱</button><div class="player-vol"><button class="pbtn" type="button">♪</button><input id="p-vol" type="range" min="0" max="100" value="80" aria-label="音量" /></div><button class="pbtn" id="p-close" type="button">×</button></div>
      </div>`;
    const nowplaying = `
      <dialog class="nowplaying" open aria-labelledby="np-heading">
        <div class="np-shell">
          <header class="np-head"><div><p class="ef-eyebrow slash">Now Playing / <span>观测站电台</span></p><h2 id="np-heading">正在播放</h2></div><a class="viewer-download" href="#">下载音频 ↓</a><button class="icon-close" type="button">×</button></header>
          <div class="np-body">
            <div class="np-left">
              <div class="np-cover"><img id="np-art" src="/assets/icon-512.png" alt="" /></div>
              <div class="np-meta"><p class="ef-eyebrow">TRACK 01 / 03</p><h3>无人值守</h3><p class="np-artist">观测站</p><ul class="ef-facts np-facts"><li>观测站电台</li><li>2026</li><li>0:47</li></ul>
                <div class="media-notes np-notes"><label class="ef-eyebrow slash" for="np-note">Notes / 笔记</label><textarea id="np-note" rows="3">给这首歌写点笔记…</textarea><div class="media-notes-row np-notes-foot"><p class="ef-field">还没有笔记</p><button class="ef-btn small" type="button">保存笔记</button></div></div>
              </div>
            </div>
            <div class="np-right">
              <div class="np-viz-wrap"><div class="np-viz-tools"><span class="ef-eyebrow slash">Spectrum / 频谱</span><div class="viz-styles"><button class="active" type="button">柱条</button><button type="button">波形</button></div><span class="viz-sens">灵敏度 <input type="range" min="0.4" max="2.4" value="1" /> 1.0×</span></div><canvas class="np-viz" aria-hidden="true"></canvas></div>
              <div class="np-lyrics-head"><span class="ef-eyebrow slash">Lyrics / 歌词</span><span class="ef-field">6 行</span></div>
              <div class="np-lyrics" tabindex="0"><button class="lyric-line" type="button">无人值守 / 观测站</button><button class="lyric-line" type="button">交接本上写着天气正常</button><button class="lyric-line" aria-current="true" type="button">下一行是空白</button><button class="lyric-line" type="button">热水壶还亮着红灯</button><button class="lyric-line" type="button">窗外的天线转向北方</button><button class="lyric-line" type="button">（记录结束）</button></div>
            </div>
          </div>
        </div>
      </dialog>`;
    const bodyClass = state.view === 'player' ? 'ef ef-contours player-on' : 'ef ef-contours';
    const body = state.view === 'nowplaying' ? nowplaying : `${header}<main id="app">${hero}</main>${state.view === 'player' ? player : ''}`;
    const html = `<!doctype html><html lang="zh-CN" data-ef-theme="${idAttr}" data-theme="${state.dark ? 'dark' : 'light'}" data-ef-nav="${esc(layout.nav || 'top')}" data-ef-player="${esc(layout.player || 'dock')}" data-ef-card="${esc(layout.card || 'cut')}" data-ef-lyrics="${esc(layout.lyrics || 'classic')}" data-ef-lyric-align="${esc((theme.lyrics && theme.lyrics.align) || 'left')}" data-ef-audio="${esc((theme.audio && theme.audio.cover) || 'square')}" data-ef-viz="${esc((theme.audio && theme.audio.visualizer) || 'bars')}" data-ef-video="${theme.video && theme.video.glow ? 'glow' : 'plain'}" data-ef-glass="${layout.glass > 0 ? '1' : '0'}" data-ef-effects="on"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><base href="${state.baseId ? `/theme-assets/${encodeURIComponent(state.baseId)}/` : '/'}" /><link rel="stylesheet" href="/assets/endfield.css" /><link rel="stylesheet" href="/styles.css" /><link rel="stylesheet" href="/theme.css" /><style id="te-live-theme">${fontFaces}${pendingFontFace}:root[data-ef-theme="${idAttr}"]{${tokenDecl(tokens)}}:root[data-ef-theme="${idAttr}"][data-theme="dark"]{${tokenDecl(darkTokens)}}:root[data-ef-theme="${idAttr}"]{${vars.join(';')}}</style><style id="te-live-custom-css">${cssText}</style></head><body class="${bodyClass}">${body}<script>window.addEventListener('load', function () { (${drawPreviewViz.toString()})(); });</script></body></html>`;
    return html;
  };

  const frame = document.getElementById('te-frame');
  const frameWrap = document.getElementById('te-frame-wrap');
  const updatePreview = () => {
    if (!frame) return;
    frame.srcdoc = buildPreviewHtml();
  };
  const fitPreview = () => {
    if (!frame || !frameWrap) return;
    const base = state.device === 'mobile' ? { width: 390, height: 844 } : { width: 1440, height: 900 };
    const available = frameWrap.clientWidth || 800;
    const scale = Math.max(0.2, Math.min(1, available / base.width, (window.innerHeight * 0.82) / base.height));
    frame.style.width = `${base.width}px`;
    frame.style.height = `${base.height}px`;
    frame.style.transform = `scale(${scale})`;
    frameWrap.style.height = `${Math.round(base.height * scale)}px`;
  };
  const schedulePreview = () => {
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(() => { updatePreview(); fitPreview(); }, 160);
  };
  const syncPreviewControls = () => {
    document.querySelectorAll('[data-te-device]').forEach((button) => button.classList.toggle('active', button.dataset.teDevice === state.device));
    document.querySelectorAll('[data-te-view]').forEach((button) => button.classList.toggle('active', button.dataset.teView === state.view));
    const darkBox = document.getElementById('te-preview-dark');
    if (darkBox) darkBox.checked = state.dark;
  };

  form?.addEventListener('input', (event) => {
    const target = event.target;
    if (target.id === 'te-css') { state.cssText = target.value; markDirty(); schedulePreview(); return; }
    if (target.id === 'te-js') { state.jsText = target.value; markDirty(); return; }
    if (target.id === 'te-nav-json') {
      const navStatus = document.getElementById('te-nav-status');
      try {
        const parsed = JSON.parse(target.value);
        if (!Array.isArray(parsed)) throw new Error('需要 JSON 数组');
        state.theme.navigation = { entries: parsed };
        if (navStatus) { navStatus.textContent = '入口 JSON 已应用'; navStatus.dataset.kind = 'ok'; }
        markDirty();
        schedulePreview();
      } catch (error) {
        if (navStatus) { navStatus.textContent = error.message || 'JSON 无效'; navStatus.dataset.kind = 'err'; }
      }
      return;
    }
    if (target.id === 'te-font-family' || target.id === 'te-font-weight') {
      if (state.pendingFont) {
        if (target.id === 'te-font-family') state.pendingFont.family = target.value.trim() || 'Custom Font';
        else state.pendingFont.weight = target.value.trim() || '400 700';
        const apply = document.getElementById('te-font-apply');
        if (apply && apply.checked) applyPendingFontToTokens();
        markDirty(); schedulePreview();
      }
      return;
    }
    if (target.matches('[data-te-color]')) {
      const path = target.dataset.teColor;
      const value = target.value;
      teSetPath(state.theme, path, value);
      document.querySelectorAll('[data-te-path]').forEach((input) => {
        if (input.dataset.tePath === path && input.type !== 'color') input.value = value;
      });
      markDirty(); schedulePreview(); return;
    }
    if (target.matches('[data-te-path]')) {
      const path = target.dataset.tePath;
      let value = target.type === 'checkbox' ? target.checked : target.value;
      if (target.dataset.teKind === 'number') {
        const numeric = Number(target.value);
        if (!Number.isFinite(numeric)) return;
        value = numeric;
      }
      teSetPath(state.theme, path, value);
      if (target.matches('input[type="text"]')) {
        document.querySelectorAll('[data-te-color]').forEach((input) => {
          if (input.dataset.teColor === path && /^#[0-9a-f]{6}$/i.test(value)) input.value = value;
        });
      }
      const out = document.querySelector(`[data-te-out="${path.replace(/["\\]/g, '\\$&')}"]`);
      if (out) out.textContent = String(value);
      markDirty(); schedulePreview();
    }
  });

  form?.addEventListener('change', async (event) => {
    const target = event.target;
    if (target.id === 'te-bg-file') {
      const file = target.files && target.files[0];
      if (!file) return;
      try {
        state.pending.background = await teReadDataUrl(file);
        state.theme.background.image = '';
        state.bgUrl = '';
        markDirty(); rebuildForm(); schedulePreview();
      } catch (error) { toast(error.message || '背景读取失败'); }
      target.value = '';
      return;
    }
    if (target.id === 'te-cover-file') {
      const file = target.files && target.files[0];
      if (!file) return;
      try {
        state.pending.preview = await teReadDataUrl(file);
        state.theme.preview = '';
        state.coverUrl = '';
        markDirty(); rebuildForm(); schedulePreview();
      } catch (error) { toast(error.message || '封面读取失败'); }
      target.value = '';
      return;
    }
    if (target.id === 'te-font-file') {
      const file = target.files && target.files[0];
      if (!file) return;
      try {
        const dataUrl = await teReadDataUrl(file);
        const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9 _.-]/g, '').trim() || 'Custom Font';
        const familyInput = document.getElementById('te-font-family');
        const weightInput = document.getElementById('te-font-weight');
        const applyInput = document.getElementById('te-font-apply');
        state.pendingFont = { dataUrl, fileName: file.name, family: (familyInput && familyInput.value.trim()) || cleanName, weight: (weightInput && weightInput.value.trim()) || '400 700' };
        state.theme.fonts = state.theme.fonts || [];
        if (applyInput && applyInput.checked) applyPendingFontToTokens();
        markDirty(); rebuildForm(); schedulePreview();
      } catch (error) { toast(error.message || '字体读取失败'); }
      target.value = '';
    }
  });

  form?.addEventListener('click', (event) => {
    const removeFont = event.target.closest('[data-te-remove-font]');
    if (removeFont) {
      const index = Number(removeFont.dataset.teRemoveFont);
      if (Number.isInteger(index)) {
        state.theme.fonts.splice(index, 1);
        markDirty(); rebuildForm(); schedulePreview();
      }
      return;
    }
    if (event.target.closest('#te-bg-clear')) {
      state.pending.background = null; state.bgUrl = ''; state.theme.background.image = '';
      markDirty(); rebuildForm(); schedulePreview();
      return;
    }
    if (event.target.closest('#te-cover-clear')) {
      state.pending.preview = null; state.coverUrl = ''; state.theme.preview = '';
      markDirty(); rebuildForm(); schedulePreview();
      return;
    }
    if (event.target.closest('#te-nav-reset')) {
      state.theme.navigation = { entries: teDefaultNavEntries() };
      markDirty(); rebuildForm(); schedulePreview();
    }
  });
  form?.addEventListener('submit', (event) => event.preventDefault());

  document.querySelectorAll('[data-te-device]').forEach((button) => button.addEventListener('click', () => {
    state.device = button.dataset.teDevice;
    syncPreviewControls(); updatePreview(); requestAnimationFrame(fitPreview);
  }));
  document.querySelectorAll('[data-te-view]').forEach((button) => button.addEventListener('click', () => {
    state.view = button.dataset.teView;
    syncPreviewControls(); updatePreview(); requestAnimationFrame(fitPreview);
  }));
  document.getElementById('te-preview-dark')?.addEventListener('change', (event) => {
    state.dark = event.target.checked;
    updatePreview(); fitPreview();
  });
  document.getElementById('te-refresh')?.addEventListener('click', () => { updatePreview(); fitPreview(); });
  document.getElementById('te-load-theme')?.addEventListener('change', (event) => {
    if (state.dirty && !confirm('当前修改尚未保存，切换会丢失，继续？')) { event.target.value = state.baseId || ''; return; }
    const id = event.target.value;
    navigateTo(id ? `/themes/editor?id=${encodeURIComponent(id)}` : '/themes/editor');
  });
  document.getElementById('te-new')?.addEventListener('click', () => {
    if (state.dirty && !confirm('当前修改尚未保存，新建会丢失，继续？')) return;
    navigateTo('/themes/editor');
  });

  const saveTheme = async (activate, exportAfter = false) => {
    const id = String(state.theme.id || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(id)) { setStatus('主题 ID 不合法：需小写字母/数字/-/_，最长 40', 'err'); return null; }
    if (!String(state.theme.name || '').trim()) { setStatus('请填写主题名称', 'err'); return null; }
    if (id !== state.baseId) {
      try {
        const all = await api('/api/themes');
        if ((all.themes || []).some((theme) => theme.id === id) && !confirm(`主题 ${id} 已存在，继续会覆盖它。继续？`)) return null;
      } catch {}
    }
    const payloadTheme = {};
    for (const key of ['name', 'author', 'version', 'description', 'mode', 'tokens', 'darkTokens', 'fonts', 'background', 'layout', 'lyrics', 'audio', 'video', 'navigation']) payloadTheme[key] = state.theme[key];
    payloadTheme.preview = state.theme.preview || '';
    let cssForSave = state.cssText;
    let jsForSave = state.jsText;
    if (state.baseId && id !== state.baseId) {
      // Forking a theme: its stylesheets are usually scoped by data-ef-theme.
      // Rewrite those id selectors so the copy actually applies.
      const oldId = state.baseId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(data-ef-theme\\s*=\\s*['"])${oldId}(['"])`, 'g');
      cssForSave = cssForSave.replace(re, `$1${id}$2`);
      jsForSave = jsForSave.replace(re, `$1${id}$2`);
    }
    const payload = {
      id,
      baseId: state.baseId || undefined,
      theme: payloadTheme,
      cssText: cssForSave,
      jsText: jsForSave,
      assets: {},
      activate: Boolean(activate),
    };
    if (state.pending.background) payload.assets.background = state.pending.background;
    if (state.pending.preview) payload.assets.preview = state.pending.preview;
    if (state.pendingFont) {
      const familyInput = document.getElementById('te-font-family');
      const weightInput = document.getElementById('te-font-weight');
      state.pendingFont.family = (familyInput && familyInput.value.trim()) || state.pendingFont.family;
      state.pendingFont.weight = (weightInput && weightInput.value.trim()) || state.pendingFont.weight;
      payload.assets.font = { dataUrl: state.pendingFont.dataUrl, family: state.pendingFont.family, weight: state.pendingFont.weight };
    }
    setStatus('正在保存主题…');
    const saveButtons = ['te-save', 'te-save-activate', 'te-export'].map((buttonId) => document.getElementById(buttonId)).filter(Boolean);
    saveButtons.forEach((button) => { button.disabled = true; });
    try {
      const result = await api('/api/themes/editor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      state.dirty = false;
      state.baseId = id;
      setStatus('已保存，正在刷新…', 'ok');
      toast(activate ? '主题已保存并启用' : '主题已保存');
      if (exportAfter) {
        window.location.href = `/api/themes/${encodeURIComponent(id)}/export`;
        saveButtons.forEach((button) => { button.disabled = false; });
        return result;
      }
      setTimeout(() => { location.href = `/themes/editor?id=${encodeURIComponent(id)}`; }, 220);
      return result;
    } catch (error) {
      setStatus(error.message || '保存失败', 'err');
      toast(error.message || '保存失败');
      saveButtons.forEach((button) => { button.disabled = false; });
      return null;
    }
  };
  document.getElementById('te-save')?.addEventListener('click', () => saveTheme(false));
  document.getElementById('te-save-activate')?.addEventListener('click', () => saveTheme(true));
  document.getElementById('te-export')?.addEventListener('click', () => saveTheme(false, true));

  const fitHandler = () => fitPreview();
  window.addEventListener('resize', fitHandler);
  themeEditorCleanup = () => {
    clearTimeout(state.previewTimer);
    window.removeEventListener('resize', fitHandler);
  };
  updatePreview();
  syncPreviewControls();
  requestAnimationFrame(fitPreview);
  setStatus(state.baseId ? `正在编辑 ${state.baseId}` : '新建主题');
}

async function renderConnectPage() {
  const [info, lib] = await Promise.all([api('/api/info'), api('/api/library')]);
  state.info = info;
  state.library = lib;
  updateFrame();
  const scan = info.scan || lib.scan || {};
  const scanning = Boolean(scan.scanning);
  const total = Number(scan.total) || 0;
  const done = Number(scan.done) || 0;
  const p = total ? done / total : 0;
  const primaryAddress = info.primaryAddress || '';
  const addresses = [...(info.addresses || [])].sort((a, b) => Number(b.address === primaryAddress) - Number(a.address === primaryAddress));
  const addressHost = (a) => a.host || (String(a.address || '').includes(':') ? `[${String(a.address).replace(/%/g, '%25')}]` : a.address);
  const inApp = Boolean(window.EFMD);
  const apk = Boolean(window.EFMD || window.EFMD_NATIVE);
  const monet = nativeMonetPalette();
  const activeAccent = currentAccent();
  const secureContext = location.protocol === 'https:';
  const hostName = String(location.hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
  const privateHost = /^(localhost|127\.0\.0\.1|::1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(hostName)
    || /^fe[89ab][0-9a-f]:/i.test(hostName) || /^f[cd][0-9a-f]{2}:/i.test(hostName) || hostName.endsWith('.local');
  const apkUrl = '/download/EFMD-Archive.apk';

  app.innerHTML = `
    <section class="page">
      <header class="page-head">
        <div>
          <p class="ef-eyebrow slash">Connection / Status</p>
          <h1>连接</h1>
        </div>
        <p class="ef-field">服务 ${esc(info.version || '—')} │ 媒体库 ${esc(info.library || '—')}</p>
      </header>
      ${secureContext
        ? `<p class="ef-notice" data-flag="安全">HTTPS 已加密传输。浏览器会校验证书；如果证书过期、域名不匹配或自签名，安卓客户端会显示证书警告。</p>`
        : `<p class="ef-notice" data-flag="安全">当前是 HTTP 明文连接${privateHost ? '（内网）' : ''}。通过内网穿透或公网访问时，登录、上传和媒体内容可能被监听或篡改；建议使用 HTTPS 域名。</p>`}
      <div class="connect-grid">
        <div>
          <section class="panel">
            <h2>当前地址</h2>
            <div class="server-address">
              <code id="origin-text">${esc(location.origin)}</code>
              <button class="ef-btn small" type="button" id="copy-origin">复制</button>
            </div>
            <ul class="kv-list" style="margin-top:0.9rem">
              <li><span>局域网地址</span><b>${addresses.length ? addresses.map((a) => `${a.address === primaryAddress ? '<span class="ef-state is-alert" style="vertical-align:0">推荐</span> ' : ''}${esc(addressHost(a))}:${info.port}${a.family === 'IPv6' ? ' <span class="ef-field">IPv6</span>' : ''}`).join('<br />') : '未检测到内网地址'}</b></li>
              <li><span>自动发现</span><b>UDP ${info.discoveryPort} │ EFMD_DISCOVER_V1</b></li>
              <li><span>媒体库目录</span><b>${esc(info.libraryPath || info.library || '—')}</b></li>
              <li><span>文件统计</span><b>${count(info.counts?.collections)} 个文件夹 │ ${count(info.counts?.images)} 张图像 │ ${count(info.counts?.tracks)} 首音乐</b></li>
              <li><span>上次扫描</span><b>${fmtDateTime(info.scannedAt)}</b></li>
            </ul>
            <div class="scan-progress">
              ${scanning
                ? `<p class="ef-eyebrow slash">Scanning / 正在扫描</p>
                   <div class="ef-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}" style="--p:${p}"><span class="ef-eyebrow" data-scan-label>正在读取文件 ${done} / ${total}</span><span class="ef-field">${pad2(Math.round(p * 100))}%</span><i></i></div>`
                : '<p class="ef-field">扫描已完成。新放入的文件可以在下次扫描时读取。</p>'}
            </div>
            <p class="ef-actions"><button class="ef-btn go" type="button" id="connect-rescan">重新扫描媒体库</button></p>
          </section>

          <section class="panel appearance-panel">
            <h2>外观 / 配色</h2>
            <p class="ef-empty" style="margin-top:0">${apk ? 'APK 内可以读取系统莫奈色（Android 12+ Material You）；设备不支持时使用下面的默认或个人配色。' : '网页端使用个人配色；莫奈取色只在 APK 内可用。'}</p>
            <div class="accent-current"><span class="ef-eyebrow">CURRENT</span><i id="accent-chip" style="background:${activeAccent}"></i><code id="accent-value">${activeAccent.toUpperCase()}</code></div>
            <div class="accent-swatches" role="group" aria-label="预设配色">
              ${ACCENTS.map((accent) => `<button class="accent-swatch ${accent.color.toLowerCase() === activeAccent ? 'active' : ''}" type="button" data-accent-color="${accent.color}" title="${accent.name}"><i style="background:${accent.color}"></i><span>${accent.name}</span></button>`).join('')}
            </div>
            <div class="accent-custom">
              <label>自定义颜色 <input type="color" id="accent-custom" value="${activeAccent}" /></label>
              <button class="ef-btn small" type="button" id="accent-reset">恢复默认</button>
            </div>
            <div class="monet-box ${apk && monet ? 'supported' : ''}">
              <div>
                <b>莫奈取色 ${apk ? '' : '<span class="ef-field">APK 专属</span>'}</b>
                <p>${!apk ? '当前是网页端，使用预设或自定义颜色。' : monet ? `设备支持，系统主色 ${monet.accent.toUpperCase()}。` : '设备不支持 Android 12+ 动态取色，已使用默认/个人配色。'}</p>
              </div>
              <button class="ef-btn ${apk && monet ? 'go' : ''}" type="button" id="monet-apply" ${apk && monet ? '' : 'disabled'}>${apk ? (monet ? '跟随系统' : '不支持') : '仅 APK'}</button>
            </div>
          </section>

          <section class="panel">
            <h2>手机与安卓客户端</h2>
            <p class="ef-empty" style="margin-top:0">同一局域网下，安卓客户端会向局域网广播发现请求；服务器应答后，客户端自动打开当前地址。手动连接也可直接输入 IPv6 地址，例如 <code>http://[fd00::1]:8787</code>。</p>
            <div class="apk-box">
              <h3>EFMD Archive for Android</h3>
              ${inApp
                ? '<p style="margin-bottom:0">当前已经在安卓客户端中运行。需要切换到另一台服务器时，直接重新搜索。</p>'
                : '<p>安装后打开即自动搜索。也可以手动输入上面的局域网地址。APK 只加载你指定的本地服务。</p>'}
              <p class="ef-actions">
                ${inApp ? '<button class="ef-btn go" type="button" id="discover-again">重新搜索服务器</button>' : `<a class="ef-btn go" href="${apkUrl}" download>下载 APK</a>`}
              </p>
            </div>
          </section>
        </div>
        <div>
          <section class="panel">
            <h2>发现协议</h2>
            <p class="ef-empty" style="margin-top:0">客户端向 UDP 端口 ${info.discoveryPort} 广播一句纯文本；服务端从同一端口回复一段 JSON，里面带有实际 HTTP 端口与 IPv4 / IPv6 地址。HTTP 服务默认双栈监听（IPv4 + IPv6）。</p>
            <pre style="margin:0.8rem 0 0;padding:0.75rem;border:1px solid var(--ef-rule);background:var(--ef-paper);overflow:auto;font:0.72rem/1.7 var(--ef-font-mono)">→ EFMD_DISCOVER_V1
← {"service":"efmd","port":${info.port},"addresses":[...]}</pre>
            <p class="ef-field" style="margin-top:0.7rem">服务器 IP 改变后，重启服务即可；客户端每次打开都会重新询问。</p>
          </section>
          <section class="panel">
            <h2>访问说明</h2>
            <ul class="kv-list">
              <li><span>网页</span><b>直接打开当前地址</b></li>
              <li><span>安卓</span><b>自动发现或手动输入地址</b></li>
              <li><span>账号</span><b>无，仅限同一内网</b></li>
              <li><span>传输</span><b>${secureContext ? 'HTTPS' : 'HTTP 明文'}</b></li>
              <li><span>上传</span><b>自动分流：图片/音频进库，其他进共享</b></li>
            </ul>
            <p class="ef-field" style="margin-top:0.8rem">这是内网服务，不要将端口映射到公网。</p>
          </section>
          <section class="panel">
            <h2>账号与权限</h2>
            ${state.auth?.enabled
              ? (state.auth.authenticated
                ? `<ul class="kv-list"><li><span>用户</span><b>${esc(state.auth.user?.username || '—')}</b></li><li><span>角色</span><b>${esc(roleLabel(state.auth.user?.role))}</b></li><li><span>写权限</span><b>${state.auth.user?.role === 'viewer' ? '只读' : '允许'}</b></li></ul><p class="ef-actions"><button class="ef-btn" type="button" id="logout-button">退出登录</button></p>`
                : '<p class="ef-empty">尚未登录。</p>')
              : `<p class="ef-empty" style="margin-top:0">登录未启用。公网或内网穿透前，请先在服务器本机打开 <code>${esc(state.auth?.adminUrl || 'http://127.0.0.1:8788')}</code> 创建管理员并启用登录。</p>`}
          </section>
          ${inApp ? `<section class="panel"><h2>客户端</h2><ul class="kv-list"><li><span>版本</span><b>${esc(window.EFMD.version || '—')}</b></li><li><span>当前服务器</span><b>${esc(location.host)}</b></li></ul><p class="ef-actions"><button class="ef-btn" type="button" id="discover-again-2">切换服务器</button></p></section>` : ''}
        </div>
      </div>
    </section>`;

  setTitle('连接');
  document.getElementById('copy-origin')?.addEventListener('click', async () => {
    const text = location.origin;
    try {
      await navigator.clipboard.writeText(text);
      toast('地址已复制。');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(document.getElementById('origin-text'));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      toast('已选中地址，长按复制。');
    }
  });
  const refreshAccentUi = (hex, isMonet = false) => {
    document.getElementById('accent-chip').style.background = hex;
    document.getElementById('accent-value').textContent = hex.toUpperCase();
    document.querySelectorAll('[data-accent-color]').forEach((button) => {
      button.classList.toggle('active', button.dataset.accentColor.toLowerCase() === hex);
      button.setAttribute('aria-pressed', button.dataset.accentColor.toLowerCase() === hex ? 'true' : 'false');
    });
    const custom = document.getElementById('accent-custom');
    if (custom) custom.value = hex;
    const box = document.querySelector('.monet-box');
    if (box) box.classList.toggle('supported', isMonet);
  };
  document.querySelectorAll('[data-accent-color]').forEach((button) => {
    button.addEventListener('click', () => {
      const color = button.dataset.accentColor;
      applyAccent(color, { persist: true, monet: false });
      refreshAccentUi(color, false);
      toast('配色已应用。');
    });
  });
  document.getElementById('accent-custom')?.addEventListener('input', (event) => {
    const color = normalizeHex(event.target.value);
    if (!color) return;
    applyAccent(color, { persist: true, monet: false });
    refreshAccentUi(color, false);
  });
  document.getElementById('accent-reset')?.addEventListener('click', () => {
    applyAccent(DEFAULT_ACCENT, { persist: true, monet: false });
    refreshAccentUi(DEFAULT_ACCENT, false);
    toast('已恢复默认琥珀色。');
  });
  document.getElementById('monet-apply')?.addEventListener('click', () => {
    const palette = nativeMonetPalette();
    if (!palette) { toast('这台设备不支持系统莫奈取色。'); return; }
    applyAccent(palette.accent, { persist: true, monet: true });
    refreshAccentUi(palette.accent, true);
    toast('已跟随系统莫奈取色。');
  });
  document.getElementById('connect-rescan')?.addEventListener('click', rescanLibrary);
  const discover = () => (window.EFMD?.showDiscovery ? window.EFMD.showDiscovery() : toast('在安卓客户端内可以重新搜索服务器。'));
  document.getElementById('discover-again')?.addEventListener('click', discover);
  document.getElementById('discover-again-2')?.addEventListener('click', discover);
  document.getElementById('logout-button')?.addEventListener('click', logout);
  if (scanning) scheduleScanPoll();
}

/* ------------------------------------------------------------------ *
 * Player
 * ------------------------------------------------------------------ */

function playQueue(tracks, index, collection) {
  if (!tracks.length) return;
  state.playing.queue = tracks;
  state.playing.collectionId = collection.id;
  state.playing.collectionName = collection.name;
  state.playing.index = Math.max(0, Math.min(tracks.length - 1, index));
  loadTrack(state.playing.index, true);
}

function loadTrack(index, autoplay = false) {
  const item = state.playing.queue[index];
  if (!item) return;
  state.playing.index = index;
  state.playing.item = item;
  state.playing.lyricIndex = -1;
  state.playing.lyrics = [];
  state.playing.lrcFound = false;
  audio.src = `/media/${encodeURIComponent(item.id)}`;
  audio.load();
  updatePlayer();
  updateNowPlaying();
  loadLyrics(item);
  setMediaSession(item);
  syncNativeMedia(true);
  if (autoplay) {
    audio.play().catch(() => {
      toast('浏览器阻止了自动播放，点一下播放键。');
    });
  }
  syncPlayerToRows();
}

function updatePlayer() {
  const p = state.playing;
  if (!p.item) {
    playerEl.hidden = true;
    document.body.classList.remove('player-on');
    return;
  }
  playerEl.hidden = false;
  document.body.classList.add('player-on');
  const art = p.item.art || (p.item.hasArt ? `/api/art/${encodeURIComponent(p.item.id)}` : '');
  const artImg = document.getElementById('player-art');
  const artBtn = document.getElementById('player-art-btn');
  artBtn.classList.toggle('no-art', !art);
  if (art) {
    artImg.src = art;
    artImg.hidden = false;
  } else {
    artImg.removeAttribute('src');
    artImg.hidden = true;
  }
  document.getElementById('player-title').textContent = p.item.name;
  document.getElementById('player-artist').textContent = p.item.artist || '未标注作者';
  const quality = p.item.ext ? p.item.ext.replace('.', '').toUpperCase() : 'LOCAL';
  document.getElementById('p-quality').textContent = quality;
  document.getElementById('p-dur').textContent = fmtDuration(p.item.duration);
  document.getElementById('p-play').setAttribute('aria-label', audio.paused ? '播放' : '暂停');
  playerEl.classList.toggle('is-playing', !audio.paused);
  updateSeek(0);
}

function updateSeek(fraction) {
  const seek = document.getElementById('p-seek');
  if (!seek) return;
  const pct = Math.max(0, Math.min(100, fraction * 100));
  if (!state.playing.seeking) seek.value = String(Math.round(pct * 10));
  seek.style.setProperty('--pct', `${pct}%`);
}

function syncPlayerToRows() {
  const p = state.playing;
  document.querySelectorAll('[data-track-id]').forEach((row) => {
    const on = p.item && row.dataset.trackId === p.item.id;
    row.setAttribute('aria-current', String(Boolean(on)));
    row.dataset.playing = String(Boolean(on && !audio.paused));
    if (on) {
      const nameEl = row.querySelector('.track-name');
      if (nameEl && !row.querySelector('.eq')) {
        const badge = document.createElement('span');
        badge.className = 'eq';
        badge.setAttribute('aria-hidden', 'true');
        badge.innerHTML = '<i></i><i></i><i></i>';
        nameEl.appendChild(badge);
      }
    }
  });
}

function togglePlay() {
  if (!state.playing.item) return;
  if (audio.paused) audio.play().catch(() => toast('无法播放这首音乐。'));
  else audio.pause();
}

function nextTrack(delta) {
  const p = state.playing;
  if (!p.queue.length) return;
  const next = (p.index + delta + p.queue.length) % p.queue.length;
  loadTrack(next, true);
}

function stopPlayer() {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  state.playing.queue = [];
  state.playing.item = null;
  state.playing.index = -1;
  state.playing.collectionId = null;
  playerEl.hidden = true;
  document.body.classList.remove('player-on');
  nowEl.open && nowEl.close();
  stopNativeMedia();
  syncPlayerToRows();
}

function updateNowPlaying() {
  const p = state.playing;
  if (!p.item) return;
  try { window.EFMDTheme?.emit?.('track', { item: { ...p.item } }); } catch {}
  const art = p.item.art || (p.item.hasArt ? `/api/art/${encodeURIComponent(p.item.id)}` : '');
  const artEl = document.getElementById('np-art');
  const cover = artEl.closest('.np-cover');
  cover.classList.toggle('no-art', !art);
  if (art) {
    artEl.src = art;
    artEl.hidden = false;
  } else {
    artEl.removeAttribute('src');
    artEl.hidden = true;
  }
  document.getElementById('np-folder').textContent = p.collectionName || '—';
  document.getElementById('np-index').textContent = `TRACK ${pad2(p.index + 1)} / ${pad2(p.queue.length)}`;
  document.getElementById('np-title').textContent = p.item.name;
  const npDownload = document.getElementById('np-download');
  if (npDownload) {
    npDownload.href = `/api/download/${encodeURIComponent(p.item.id)}`;
    npDownload.setAttribute('download', p.item.fileName || p.item.name);
  }
  document.getElementById('np-artist').textContent = p.item.artist || '未标注作者';
  document.getElementById('np-album').textContent = p.item.album || '未标注专辑';
  document.getElementById('np-year').textContent = p.item.year || '年份未知';
  document.getElementById('np-duration').textContent = fmtDuration(p.item.duration);
  renderNoteInto(p.item, 'np-note', 'np-note-state');
}

function loadLyrics(item) {
  const token = ++state.playing.lyricToken;
  const box = document.getElementById('np-lyrics');
  const stateEl = document.getElementById('np-lyrics-state');
  if (stateEl) stateEl.textContent = '读取中';
  if (box) box.innerHTML = '<p class="ef-empty">正在读取同名歌词文件。</p>';
  api(`/api/lyrics/${encodeURIComponent(item.id)}`)
    .then((data) => {
      if (token !== state.playing.lyricToken) return;
      if (!data.found || !String(data.raw || '').trim()) {
        state.playing.lyrics = [];
        state.playing.lrcFound = false;
        renderLyricsMissing(item);
        return;
      }
      const parsed = parseLrc(data.raw);
      state.playing.lyrics = parsed.lines;
      state.playing.lrcFound = parsed.lines.length > 0;
      if (stateEl) stateEl.textContent = `${parsed.lines.length} 行`;
      renderLyrics(parsed);
    })
    .catch(() => {
      if (token !== state.playing.lyricToken) return;
      state.playing.lyrics = [];
      renderLyricsMissing(item);
    });
}

function renderLyricsMissing(item) {
  const box = document.getElementById('np-lyrics');
  const stateEl = document.getElementById('np-lyrics-state');
  if (!box) return;
  if (stateEl) stateEl.textContent = '未找到';
  const base = item.fileName ? item.fileName.replace(/\.[^.]+$/, '') : item.name;
  box.innerHTML = `
    <div class="lyrics-missing">
      <p class="ef-eyebrow" style="margin:0 0 0.4rem">No lyric file</p>
      <p>这首歌旁边没有找到同名歌词。把 <code>${esc(base)}.lrc</code> 放在音乐文件同一目录，下一次打开就会读取。</p>
    </div>`;
}

function renderLyrics(parsed) {
  const box = document.getElementById('np-lyrics');
  if (!box) return;
  state.playing.lyricIndex = -1;
  if (!parsed.lines.length) {
    renderLyricsMissing(state.playing.item);
    return;
  }
  box.innerHTML = parsed.lines
    .map((line, i) => `<button class="lyric-line" type="button" data-line="${i}" data-time="${line.time}">${esc(line.text)}</button>`)
    .join('');
  box.scrollTop = 0;
  syncLyrics(audio.currentTime || 0, true);
}

function parseLrc(raw) {
  const lines = [];
  let offset = 0;
  const meta = {};
  String(raw)
    .split(/\r?\n/)
    .forEach((original) => {
      const line = original.trim();
      if (!line) return;
      const metaMatch = line.match(/^\[(ti|ar|al|by|offset):(.*?)\]$/i);
      if (metaMatch) {
        const key = metaMatch[1].toLowerCase();
        const value = metaMatch[2].trim();
        meta[key] = value;
        if (key === 'offset') {
          const n = Number(value);
          if (Number.isFinite(n)) offset = n / 1000;
        }
        return;
      }
      const stamps = [...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
      if (!stamps.length) return;
      const text = line.replace(/\[[^\]]*\]/g, '').trim();
      if (!text) return;
      for (const stamp of stamps) {
        const min = Number(stamp[1]);
        const sec = Number(stamp[2]);
        let frac = 0;
        if (stamp[3]) frac = Number(`0.${stamp[3].padEnd(3, '0').slice(0, 3)}`);
        lines.push({ time: min * 60 + sec + frac + offset, text });
      }
    });
  lines.sort((a, b) => a.time - b.time);
  return { lines, meta, offset };
}

function syncLyrics(time, force = false) {
  const p = state.playing;
  if (!p.lyrics.length) return;
  let idx = -1;
  for (let i = 0; i < p.lyrics.length; i++) {
    if (p.lyrics[i].time <= time + 0.12) idx = i;
    else break;
  }
  if (idx === p.lyricIndex && !force) return;
  p.lyricIndex = idx;
  const box = document.getElementById('np-lyrics');
  if (!box) return;
  const lines = box.querySelectorAll('.lyric-line');
  lines.forEach((line, i) => {
    if (i === idx) line.setAttribute('aria-current', 'true');
    else line.removeAttribute('aria-current');
  });
  if (idx >= 0 && lines[idx]) {
    const line = lines[idx];
    const top = line.offsetTop - box.clientHeight * 0.45 + line.offsetHeight / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}

/* Native playback bridge (Android APKs): song metadata, lockscreen/notification
 * controls and screen-off keep-alive.  Browsers keep using navigator.mediaSession. */
function nativeMediaBridge() {
  for (const bridge of [window.EFMD_NATIVE, window.EFMD]) {
    if (bridge && typeof bridge.updateMediaState === 'function') return bridge;
  }
  return null;
}

function nativeMediaArtUrl(item) {
  const art = item && (item.art || (item.hasArt ? `/api/art/${encodeURIComponent(item.id)}` : ''));
  if (!art) return '';
  try {
    return new URL(art, location.href).href;
  } catch {
    return '';
  }
}

function nativeMediaPayload() {
  const p = state.playing;
  const item = p.item;
  if (!item) return null;
  const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Number(item.duration) || 0;
  return {
    id: item.id,
    title: item.name || '未知曲目',
    artist: item.artist || '未标注作者',
    album: item.album || '',
    artUrl: nativeMediaArtUrl(item),
    durationMs: Math.round(duration * 1000),
    positionMs: Math.round((Number.isFinite(audio.currentTime) ? audio.currentTime : 0) * 1000),
    playing: !audio.paused && !audio.ended,
    index: p.index,
    count: p.queue.length,
  };
}

let nativeMediaLastKey = '';
let nativeMediaLastSent = 0;
function syncNativeMedia(force = false) {
  const bridge = nativeMediaBridge();
  if (!bridge) return;
  const payload = nativeMediaPayload();
  if (!payload) {
    if (force) stopNativeMedia();
    return;
  }
  const now = Date.now();
  const key = `${payload.id}|${payload.title}|${payload.artist}|${payload.album}|${payload.artUrl}|${payload.durationMs}|${payload.playing}|${payload.count}`;
  if (!force && key === nativeMediaLastKey && now - nativeMediaLastSent < 1000) return;
  nativeMediaLastKey = key;
  nativeMediaLastSent = now;
  try {
    bridge.updateMediaState(JSON.stringify(payload));
  } catch {}
}

function stopNativeMedia() {
  const bridge = nativeMediaBridge();
  if (!bridge) return;
  nativeMediaLastKey = '';
  nativeMediaLastSent = 0;
  try {
    if (typeof bridge.mediaStop === 'function') bridge.mediaStop();
    else bridge.updateMediaState('');
  } catch {}
}

window.EFMDMedia = {
  command(action, value) {
    const name = String(action || '');
    if (name === 'play') {
      if (state.playing.item && audio.paused) audio.play().catch(() => {});
    } else if (name === 'pause') {
      if (!audio.paused) audio.pause();
    } else if (name === 'toggle') {
      togglePlay();
    } else if (name === 'next') {
      nextTrack(1);
    } else if (name === 'prev' || name === 'previous') {
      nextTrack(-1);
    } else if (name === 'seek') {
      const t = Number(value);
      if (Number.isFinite(t)) {
        const max = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : t;
        audio.currentTime = Math.max(0, Math.min(max, t));
        syncNativeMedia(true);
      }
    } else if (name === 'stop') {
      stopPlayer();
    }
    return true;
  },
  sync() {
    syncNativeMedia(true);
    return nativeMediaPayload();
  },
};

function setMediaSession(item) {
  if (nativeMediaBridge()) return;
  if (!('mediaSession' in navigator)) return;
  const art = item.art || (item.hasArt ? `/api/art/${encodeURIComponent(item.id)}` : '');
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: item.name || '未知曲目',
      artist: item.artist || '未标注作者',
      album: item.album || '',
      artwork: art ? [{ src: new URL(art, location.origin).href, sizes: '512x512', type: 'image/jpeg' }] : [],
    });
    navigator.mediaSession.setActionHandler('play', () => audio.play().catch(() => {}));
    navigator.mediaSession.setActionHandler('pause', () => audio.pause());
    navigator.mediaSession.setActionHandler('previoustrack', () => nextTrack(-1));
    navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack(1));
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (Number.isFinite(details.seekTime)) audio.currentTime = details.seekTime;
    });
  } catch {}
}

function wirePlayer() {
  audio.addEventListener('play', () => {
    playerEl.classList.add('is-playing');
    document.getElementById('p-play').setAttribute('aria-label', '暂停');
    if (!nativeMediaBridge() && 'mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
    syncNativeMedia(true);
    syncPlayerToRows();
  });
  audio.addEventListener('pause', () => {
    playerEl.classList.remove('is-playing');
    document.getElementById('p-play').setAttribute('aria-label', '播放');
    if (!nativeMediaBridge() && 'mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    if (state.playing.item) syncNativeMedia(true);
    syncPlayerToRows();
  });
  audio.addEventListener('loadedmetadata', () => {
    document.getElementById('p-dur').textContent = fmtDuration(audio.duration);
    syncNativeMedia(true);
  });
  audio.addEventListener('timeupdate', () => {
    const d = audio.duration;
    if (Number.isFinite(d) && d > 0) {
      document.getElementById('p-cur').textContent = fmtDuration(audio.currentTime);
      updateSeek(audio.currentTime / d);
      syncLyrics(audio.currentTime);
    }
    syncNativeMedia(false);
  });
  audio.addEventListener('seeked', () => syncNativeMedia(true));
  audio.addEventListener('ended', () => nextTrack(1));
  audio.addEventListener('error', () => {
    if (!state.playing.item) return;
    syncNativeMedia(true);
    toast('这首音乐无法播放。检查文件格式或服务连接。');
  });

  document.getElementById('p-play').addEventListener('click', togglePlay);
  document.getElementById('p-prev').addEventListener('click', () => nextTrack(-1));
  document.getElementById('p-next').addEventListener('click', () => nextTrack(1));
  document.getElementById('p-close').addEventListener('click', stopPlayer);
  let playerSwipeY = null;
  playerEl.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1 || event.target.closest('input')) return;
    playerSwipeY = event.touches[0].clientY;
  }, { passive: true });
  playerEl.addEventListener('touchend', (event) => {
    if (playerSwipeY !== null && event.changedTouches[0].clientY - playerSwipeY > 42) stopPlayer();
    playerSwipeY = null;
  }, { passive: true });
  document.getElementById('player-title').addEventListener('click', openNowPlaying);
  document.getElementById('player-art-btn').addEventListener('click', openNowPlaying);
  document.getElementById('p-lyrics').addEventListener('click', openNowPlaying);
  document.getElementById('p-mute').addEventListener('click', () => {
    audio.muted = !audio.muted;
    document.getElementById('p-mute').setAttribute('aria-label', audio.muted ? '取消静音' : '静音');
    document.getElementById('p-mute').style.opacity = audio.muted ? '0.45' : '1';
  });
  const vol = document.getElementById('p-vol');
  const storedVolume = localStorage.getItem('volume');
  const savedVol = storedVolume === null ? NaN : Number(storedVolume);
  const initialVol = Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1 ? savedVol : 0.8;
  audio.volume = initialVol;
  vol.value = String(Math.round(initialVol * 100));
  vol.style.setProperty('--pct', `${initialVol * 100}%`);
  vol.addEventListener('input', () => {
    const v = Number(vol.value) / 100;
    audio.volume = v;
    audio.muted = false;
    vol.style.setProperty('--pct', `${v * 100}%`);
    localStorage.setItem('volume', String(v));
    document.getElementById('p-mute').style.opacity = '1';
  });

  const seek = document.getElementById('p-seek');
  seek.addEventListener('pointerdown', () => {
    state.playing.seeking = true;
  });
  seek.addEventListener('input', () => {
    const d = audio.duration;
    if (Number.isFinite(d) && d > 0) {
      const t = (Number(seek.value) / 1000) * d;
      document.getElementById('p-cur').textContent = fmtDuration(t);
      seek.style.setProperty('--pct', `${(Number(seek.value) / 10).toFixed(1)}%`);
      audio.currentTime = t;
    }
  });
  seek.addEventListener('change', () => {
    state.playing.seeking = false;
  });
  seek.addEventListener('pointerup', () => {
    state.playing.seeking = false;
  });

  document.getElementById('np-close').addEventListener('click', () => nowEl.close());
  nowEl.addEventListener('click', (event) => {
    if (event.target === nowEl) nowEl.close();
  });
  document.getElementById('np-lyrics').addEventListener('click', (event) => {
    const line = event.target.closest('[data-time]');
    if (!line) return;
    const t = Number(line.dataset.time);
    if (Number.isFinite(t)) {
      audio.currentTime = t;
      if (audio.paused) audio.play().catch(() => {});
    }
  });
  nowEl.addEventListener('close', () => {
    // return focus to the dock without stealing it from a new dialog
    if (!viewerEl.open) document.getElementById('player-title')?.focus({ preventScroll: true });
  });
  // Clear any media notification left over from a previous page load.
  if (nativeMediaBridge()) stopNativeMedia();
}

/* ------------------------------------------------------------------ *
 * Player spectrum (optional, remembered locally)
 * ------------------------------------------------------------------ */
const vizCanvas = document.getElementById('p-viz');
const npVizCanvas = document.getElementById('np-viz');
const vizCanvases = () => [vizCanvas, npVizCanvas].filter((c) => c && !c.hidden && c.clientWidth > 0);
const viz = {
  on: (() => {
    try { return localStorage.getItem('efmdViz') !== '0'; } catch { return true; }
  })(),
  style: (() => {
    try {
      const v = localStorage.getItem('efmdVizStyle') || 'bars';
      return ['bars', 'wave'].includes(v) ? v : 'bars';
    } catch { return 'bars'; }
  })(),
  sensitivity: (() => {
    try { return Math.max(0.4, Math.min(2.4, Number(localStorage.getItem('efmdVizSens')) || 1)); } catch { return 1; }
  })(),
  waveData: null,
  context: null,
  analyser: null,
  source: null,
  frame: 0,
  data: null,
  attach() {
    if (this.source) return;
    try {
      this.context ??= new AudioContext();
      this.analyser ??= this.context.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;
      this.data ??= new Uint8Array(this.analyser.frequencyBinCount);
      this.waveData ??= new Uint8Array(this.analyser.fftSize);
      this.source = this.context.createMediaElementSource(audio);
      this.source.connect(this.analyser);
      this.analyser.connect(this.context.destination);
    } catch {
      this.source = null;
    }
  },
  apply() {
    if (vizCanvas) vizCanvas.hidden = !this.on;
    if (npVizCanvas) npVizCanvas.hidden = !this.on;
    const wrap = document.getElementById('np-viz-wrap');
    if (wrap) wrap.hidden = !this.on;
    const btn = document.getElementById('p-viz-toggle');
    if (btn) btn.setAttribute('aria-pressed', String(this.on));
    if (!this.on) {
      this.stop();
      return;
    }
    this.attach();
    if (!audio.paused) this.start();
    else this.draw(true);
  },
  start() {
    if (!this.on || this.frame || !this.analyser) return;
    const tick = () => { this.draw(); this.frame = requestAnimationFrame(tick); };
    this.frame = requestAnimationFrame(tick);
  },
  stop() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.draw(true);
  },
  draw(clearOnly = false) {
    const canvases = vizCanvases();
    if (!canvases.length) return;
    if (!clearOnly && this.analyser && this.data) this.analyser.getByteFrequencyData(this.data);
    const signal = getComputedStyle(document.documentElement).getPropertyValue('--ef-signal').trim() || '#ffb31f';
    for (const canvas of canvases) {
      const ratio = Math.min(2, devicePixelRatio || 1);
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight || 24;
      if (canvas.width !== Math.round(cssW * ratio) || canvas.height !== Math.round(cssH * ratio)) {
        canvas.width = Math.round(cssW * ratio);
        canvas.height = Math.round(cssH * ratio);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);
      if (clearOnly || !this.analyser || !this.data) continue;
      const inverse = canvas.id === 'p-viz';
      const canvasStyle = getComputedStyle(canvas);
      // Themes can tune the plotted colour separately from --ef-signal so a
      // decorative accent never turns into low-contrast pink-on-pink bars.
      const canvasAccent = canvasStyle.getPropertyValue('--ef-viz-accent').trim() || signal;
      const canvasInk = canvasStyle.color || 'currentColor';
      if (this.style === 'wave') {
        this.analyser.getByteTimeDomainData(this.waveData);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = inverse ? '#f4f4f2' : canvasAccent;
        ctx.globalAlpha = inverse ? 0.85 : 0.95;
        ctx.beginPath();
        for (let x = 0; x < cssW; x++) {
          // resample by position instead of stepping: no flat tail on wide canvases
          const at = Math.min(this.waveData.length - 1, Math.floor((x / cssW) * this.waveData.length));
          const v = (this.waveData[at] - 128) / 128;
          const y = cssH / 2 - v * (cssH / 2 - 2) * this.sensitivity;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.globalAlpha = 0.3;
        ctx.strokeStyle = inverse ? '#f4f4f2' : canvasInk;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, cssH / 2);
        ctx.lineTo(cssW, cssH / 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      const bars = Math.max(24, Math.min(96, Math.round(cssW / 6)));
      const barWidth = cssW / bars;
      for (let i = 0; i < bars; i++) {
        const index = Math.floor(Math.pow(i / bars, 1.7) * (this.data.length * 0.7));
        const value = (this.data[index] / 255) * this.sensitivity;
        const h = Math.max(1, value * (cssH - 2));
        ctx.fillStyle = i % 8 === 0 ? canvasAccent : inverse ? '#f4f4f2' : canvasInk;
        ctx.globalAlpha = i % 8 === 0 ? 0.95 : inverse ? 0.5 : canvas.id === 'np-viz' ? 0.66 : 0.42;
        ctx.fillRect(i * barWidth, cssH - h, Math.max(1, barWidth - 1), h);
      }
      ctx.globalAlpha = 1;
    }
  },
};
function syncVizUi() {
  document.querySelectorAll('[data-viz-style]').forEach((btn) => btn.classList.toggle('active', btn.dataset.vizStyle === viz.style));
  ['np-viz-sens', 'viz-pop-sens'].forEach((id) => {
    const input = document.getElementById(id);
    if (input) input.value = String(viz.sensitivity);
  });
  ['np-viz-sens-value', 'viz-pop-sens-value'].forEach((id) => {
    const label = document.getElementById(id);
    if (label) label.textContent = `${viz.sensitivity.toFixed(1)}×`;
  });
  const popOn = document.getElementById('viz-pop-on');
  if (popOn) popOn.checked = viz.on;
}
function setVizOn(on) {
  viz.on = on;
  try { localStorage.setItem('efmdViz', on ? '1' : '0'); } catch {}
  viz.apply();
  try {
    const themed = document.documentElement.dataset.efViz;
    if (themed === 'wave' || themed === 'bars') viz.style = themed;
  } catch {}
  syncVizUi();
}
function wireViz() {
  document.querySelectorAll('[data-viz-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viz.style = btn.dataset.vizStyle || 'bars';
      try { localStorage.setItem('efmdVizStyle', viz.style); } catch {}
      syncVizUi();
      viz.draw();
    });
  });
  ['np-viz-sens', 'viz-pop-sens'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', (event) => {
      viz.sensitivity = Math.max(0.4, Math.min(2.4, Number(event.target.value) || 1));
      try { localStorage.setItem('efmdVizSens', String(viz.sensitivity)); } catch {}
      syncVizUi();
      viz.draw();
    });
  });
  document.getElementById('viz-pop-on')?.addEventListener('change', (event) => setVizOn(event.target.checked));
  const pop = document.getElementById('viz-pop');
  const popToggle = document.getElementById('p-viz-toggle');
  popToggle?.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!pop) return;
    pop.hidden = !pop.hidden;
    if (!pop.hidden) syncVizUi();
  });
  document.addEventListener('click', (event) => {
    if (!pop || pop.hidden) return;
    if (pop.contains(event.target) || popToggle?.contains(event.target)) return;
    pop.hidden = true;
  });
  audio.addEventListener('play', () => { if (viz.on) { viz.apply(); viz.start(); void viz.context?.resume?.().catch?.(() => {}); } });
  audio.addEventListener('pause', () => viz.stop());
  window.addEventListener('resize', () => { if (viz.on) viz.draw(true); });
  viz.apply();
  syncVizUi();
}

function openNowPlaying() {
  if (!state.playing.item) return;
  updateNowPlaying();
  if (!nowEl.open) nowEl.showModal();
  requestAnimationFrame(() => {
    syncLyrics(audio.currentTime || 0, true);
    viz.apply();
    if (viz.on && !audio.paused) viz.start();
  });
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

function canWriteNow() {
  if (!state.auth?.enabled) return true;
  return state.auth.user?.role === 'admin' || state.auth.user?.role === 'editor';
}

function roleLabel(role) {
  return role === 'admin' ? '管理员' : role === 'editor' ? '编辑' : role === 'viewer' ? '只读' : '—';
}

function renderLogin(message = '') {
  setNet('offline', '未登录');
  app.innerHTML = `
    <section class="login-page">
      <p class="ef-eyebrow slash">Access Control / 登录</p>
      <h1 class="ef-sheet-head">需要登录</h1>
      <p class="ef-empty">这个 EFMD 服务已启用访问控制。登录后才能浏览媒体库、上传或下载文件。</p>
      <form id="login-form" class="login-form">
        <label>用户名<input id="login-user" name="username" autocomplete="username" required /></label>
        <label>密码<input id="login-password" name="password" type="password" autocomplete="current-password" required /></label>
        <button class="ef-btn go" type="submit" id="login-submit">登录 <span class="sub">→</span></button>
      </form>
      <p class="ef-notice" data-flag="安全" id="login-error" ${message ? '' : 'hidden'}>${esc(message || '')}</p>
      <p class="ef-field">连续登录失败会被限速。管理员可以在服务器本机打开 <code>http://127.0.0.1:8788</code> 管理账号。</p>
    </section>`;
  setTitle('登录');
  const form = document.getElementById('login-form');
  const error = document.getElementById('login-error');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const username = document.getElementById('login-user').value.trim();
    const password = document.getElementById('login-password').value;
    const button = document.getElementById('login-submit');
    button.disabled = true;
    button.textContent = '登录中...';
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || '登录失败。');
      state.auth = { enabled: true, authenticated: true, user: data.user, canWrite: data.user.role !== 'viewer' };
      await boot();
    } catch (err) {
      error.hidden = false;
      error.textContent = err.message || '登录失败。';
      button.disabled = false;
      button.textContent = '登录 →';
    }
  });
  document.getElementById('login-user')?.focus();
}

async function logout() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
  state.auth = { enabled: true, authenticated: false, user: null, canWrite: false };
  renderLogin('已退出登录。');
}


async function boot() {
  updateThemeLabels();
  try {
    setNet('scanning', '读取中');
    const auth = await api('/api/auth/status');
    state.auth = auth;
    if (auth.enabled && !auth.authenticated) { renderLogin(); return; }
    void loadNotes();
    await ensureLibrary(true);
    await route();
  } catch (err) {
    renderError(err);
  }
}

applyThemeNavigation();
wireThemeNavMenus();
wireTheme(document);
wireSd();
wireNetease();
wireImageStack();
wireImageEditor();
wireViz();
wireViewer();
wirePlayer();
wireNoteEditor('viewer-note', 'viewer-note-save', 'viewer-note-state', () => state.viewerList[state.viewerIndex]);
wireNoteEditor('np-note', 'np-note-save', 'np-note-state', () => state.playing.item);
wireVideo();
wireNoteEditor('video-note', 'video-note-save', 'video-note-state', () => state.videoItem);
initRouting();
document.querySelectorAll('[data-theme-toggle]').forEach((btn) => btn.addEventListener('click', () => setTimeout(updateThemeLabels, 0)));
function syncNativeBars() {
  const dark = document.documentElement.dataset.theme === 'dark';
  try { window.EFMD?.setDarkMode?.(dark); } catch {}
  try { window.EFMD_NATIVE?.setDarkMode?.(dark); } catch {}
}
new MutationObserver(syncNativeBars).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
syncNativeBars();
updateThemeLabels();
initAccent();
boot();

// expose a tiny diagnostic surface without leaking internals
window.EFMD_back = () => {
  if (isEnsembleMounted()) {
    history.pushState(null, '', '/');
    route();
    return true;
  }
  if (nowEl.open) {
    nowEl.close();
    return true;
  }
  if (viewerEl.open) {
    viewerEl.close();
    return true;
  }
  if (playerEl && !playerEl.hidden) {
    stopPlayer();
    return true;
  }
  return false;
};

window.EFMD_WEB = {
  get playing() {
    return state.playing.item ? { ...state.playing.item } : null;
  },
  get library() {
    return state.library ? state.library.counts : null;
  },
  refresh: () => route(),
};
window.addEventListener('efmd:language', () => {
  if (state.auth?.enabled && !state.auth.authenticated) { renderLogin(); return; }
  route({ keepScroll: true });
});
