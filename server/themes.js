/**
 * Theme store: install / activate / serve `.efmdtheme` packages.
 *
 * A theme is a zip archive with `theme.json` at its root (or inside a single
 * top-level folder) plus optional assets (fonts, background, css, js).
 * Installed themes live in `<root>/themes/<id>/`; the active id is kept in
 * `<root>/themes/_active.json`. Theme assets are public so the login page and
 * every client can render the active theme before signing in.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { unzipSync, zipSync } from 'fflate';

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const FONT_RE = /^[A-Za-z0-9 _.-]{1,48}$/;
const ALLOWED_EXT = new Set([
  '.json', '.css', '.js', '.mjs',
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif',
  '.woff2', '.woff', '.ttf', '.otf',
  '.mp4', '.webm', '.txt', '.md',
]);
const MAX_FILES = 700;
const MAX_TOTAL = 150 * 1024 * 1024;
const MAX_SINGLE = 64 * 1024 * 1024;
const MAX_CSS_BYTES = 600 * 1024;
const MAX_JS_BYTES = 600 * 1024;
const MAX_INLINE_BYTES = 200 * 1024;
const MAX_EDITOR_ASSET = 20 * 1024 * 1024;
const EDITOR_IMAGE_EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'image/svg+xml': '.svg', 'image/avif': '.avif' };
const EDITOR_FONT_EXT = { 'font/woff2': '.woff2', 'font/woff': '.woff', 'font/ttf': '.ttf', 'font/otf': '.otf', 'application/font-woff2': '.woff2', 'application/octet-stream': '.woff2' };

function decodeEditorDataUrl(value) {
  const text = String(value || '');
  const match = /^data:([a-z0-9.+/-]+);base64,([\s\S]+)$/i.exec(text);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  let buffer;
  try {
    buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  } catch {
    return null;
  }
  if (!buffer.length || buffer.length > MAX_EDITOR_ASSET) throw new Error('编辑器素材超过 20MB 上限');
  const ext = EDITOR_IMAGE_EXT[mime] || EDITOR_FONT_EXT[mime] || '';
  if (!ext) throw new Error(`不支持的素材类型：${mime}`);
  return { mime, ext, buffer };
}

const str = (value, max = 200) => String(value ?? '').slice(0, max);
const num = (value, min, max, fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};
const bool = (value, fallback = false) => (typeof value === 'boolean' ? value : value === 'true' ? true : value === 'false' ? false : fallback);

// Built-in navigation entries.  A theme may reorder, rename, hide or move
// entries into a group without knowing any front-end markup.
const NAV_LEAVES = {
  home: { label: '资料库', small: 'Library' },
  search: { label: '搜索', small: 'Search' },
  files: { label: '文件', small: 'Files' },
  ensemble: { label: '合奏', small: 'Together' },
  terminal: { label: '莱茵生命终端', small: 'Archive' },
  connect: { label: '连接', small: 'Status' },
  themes: { label: '主题', small: 'Themes' },
  plugins: { label: '插件', small: 'Plugins' },
};
const NAV_DEFAULT_CHILDREN = ['ensemble', 'terminal', 'connect', 'themes'];
const NAV_LABEL_MAX = 32;
const navText = (value, fallback, max = NAV_LABEL_MAX) => str(value, max).replace(/[<>{}]/g, '').trim() || fallback;

export function defaultNavigation() {
  const leaf = (id) => ({ id, label: NAV_LEAVES[id].label, small: NAV_LEAVES[id].small, visible: true });
  return {
    entries: [
      leaf('home'),
      leaf('search'),
      leaf('files'),
      { id: 'other', label: '其他', small: 'More', visible: true, children: NAV_DEFAULT_CHILDREN.map(leaf) },
      leaf('plugins'),
    ],
  };
}

/**
 * Normalize a theme manifest `navigation` value (or an editor payload) into a
 * small, safe tree.  Unknown ids are dropped and the built-in structure is
 * returned when nothing valid remains.
 */
export function normalizeNavigation(raw) {
  const source = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray(raw.entries) ? raw.entries : null;
  if (!source) return defaultNavigation();
  const out = [];
  const seen = new Set();
  const takeLeaf = (spec, { inGroup = false } = {}) => {
    let id = '';
    let label = '';
    let small = '';
    let visible = true;
    if (typeof spec === 'string') id = spec;
    else if (spec && typeof spec === 'object') {
      id = String(spec.id || '').trim().toLowerCase();
      label = spec.label;
      small = spec.small;
      visible = bool(spec.visible, true);
    }
    if (!NAV_LEAVES[id] || seen.has(id)) return null;
    if (inGroup && id === 'plugins') return null;
    seen.add(id);
    const def = NAV_LEAVES[id];
    return {
      id,
      label: navText(label, def.label),
      small: navText(small, def.small, 24),
      visible,
    };
  };
  for (const spec of source.slice(0, 24)) {
    const isGroup = spec && typeof spec === 'object' && !Array.isArray(spec) && (Array.isArray(spec.children) || spec.id === 'other' || spec.type === 'group');
    if (isGroup) {
      const id = String(spec.id || 'other').trim().toLowerCase();
      if (!/^[a-z][a-z0-9_-]{0,23}$/.test(id) || NAV_LEAVES[id] || seen.has(id)) continue;
      const rawChildren = Array.isArray(spec.children) ? spec.children : id === 'other' ? NAV_DEFAULT_CHILDREN : [];
      const children = [];
      for (const child of rawChildren.slice(0, 12)) {
        const leaf = takeLeaf(child, { inGroup: true });
        if (leaf) children.push(leaf);
      }
      if (!children.length) continue;
      seen.add(id);
      out.push({
        id,
        label: navText(spec.label, id === 'other' ? '其他' : id),
        small: navText(spec.small, id === 'other' ? 'More' : '', 24),
        visible: bool(spec.visible, true),
        children,
      });
    } else {
      const leaf = takeLeaf(spec);
      if (leaf) out.push(leaf);
    }
  }
  if (!out.length || !out.some((entry) => entry.visible !== false)) return defaultNavigation();
  // The 合奏 entry lives in the "其他" group.  Older themes and saved
  // navigation payloads predate it, so make sure it is always reachable
  // unless the navigation already mentions it explicitly (visible:false can
  // still be used to hide it deliberately).
  const hasEnsemble = out.some((entry) => entry.id === 'ensemble'
    || (Array.isArray(entry.children) && entry.children.some((child) => child.id === 'ensemble')));
  if (!hasEnsemble) {
    const leaf = { id: 'ensemble', label: NAV_LEAVES.ensemble.label, small: NAV_LEAVES.ensemble.small, visible: true };
    const other = out.find((entry) => entry.id === 'other' && Array.isArray(entry.children));
    if (other) other.children.unshift(leaf);
    else out.splice(Math.max(0, out.length - 1), 0, leaf);
  }
  return { entries: out };
}

function sanitizeCssValue(value, max = 320) {
  const text = str(value, max).replace(/[<>{}]/g, '').replace(/[\r\n]+/g, ' ').replace(/url\(\s*(['"]?)\s*javascript:/gi, 'url($1').trim();
  return text;
}

function sanitizeTokens(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  let count = 0;
  for (const [rawKey, rawValue] of Object.entries(input)) {
    if (count >= 240) break;
    const key = String(rawKey).trim();
    if (!/^--[a-z0-9-]{1,64}$/i.test(key)) continue;
    if (rawValue == null) continue;
    const value = sanitizeCssValue(rawValue);
    if (!value) continue;
    if (/expression\s*\(|javascript:/i.test(value)) continue;
    out[key] = value;
    count++;
  }
  return out;
}

function normalizeRel(value) {
  const text = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!text) return '';
  if (text.includes('..') || text.includes('\0')) return '';
  if (!/^[A-Za-z0-9 _.\-/().]+$/.test(text)) return '';
  return text;
}

export function normalizeManifest(raw, fallbackId) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('theme.json 必须是对象');
  let id = String(raw.id || fallbackId || '').trim().toLowerCase();
  id = id.replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (!ID_RE.test(id)) throw new Error('主题 id 不合法（需小写字母/数字/-/_，最长 40）');
  const name = str(raw.name || id, 60) || id;
  const manifest = {
    format: 1,
    id,
    name,
    author: str(raw.author, 60),
    version: str(raw.version || '1.0.0', 24),
    description: str(raw.description, 320),
    mode: raw.mode === 'dark' ? 'dark' : 'light',
    preview: normalizeRel(raw.preview),
    tokens: sanitizeTokens(raw.tokens),
    darkTokens: sanitizeTokens(raw.darkTokens),
    fonts: [],
    background: {},
    layout: {},
    lyrics: {},
    audio: {},
    video: {},
    navigation: normalizeNavigation(raw.navigation),
    css: [],
    js: [],
    customCss: str(raw.customCss, MAX_INLINE_BYTES),
    customJs: str(raw.customJs, MAX_INLINE_BYTES),
  };

  if (Array.isArray(raw.fonts)) {
    for (const font of raw.fonts.slice(0, 24)) {
      if (!font || typeof font !== 'object') continue;
      const family = str(font.family, 48);
      const src = normalizeRel(font.src);
      if (!family || !FONT_RE.test(family) || !src) continue;
      manifest.fonts.push({
        family,
        src,
        weight: str(font.weight || '400', 20) || '400',
        style: font.style === 'italic' ? 'italic' : 'normal',
        display: font.display === 'block' ? 'block' : 'swap',
      });
    }
  }

  const bg = raw.background && typeof raw.background === 'object' ? raw.background : {};
  manifest.background = {
    image: normalizeRel(bg.image),
    video: normalizeRel(bg.video),
    color: bg.color ? sanitizeCssValue(bg.color, 60) : '',
    overlay: bg.overlay ? sanitizeCssValue(bg.overlay, 400) : '',
    blur: num(bg.blur, 0, 40, 0),
    brightness: num(bg.brightness, 0.2, 2, 1),
    opacity: num(bg.opacity, 0, 1, 1),
    fixed: bool(bg.fixed, true),
    position: /^[a-z0-9 %.-]{1,40}$/i.test(String(bg.position || '')) ? String(bg.position) : 'center',
    size: bg.size === 'contain' || bg.size === 'auto' ? bg.size : 'cover',
  };

  const layout = raw.layout && typeof raw.layout === 'object' ? raw.layout : {};
  const pick = (value, allowed, fallback) => (allowed.includes(String(value)) ? String(value) : fallback);
  manifest.layout = {
    nav: pick(layout.nav, ['top', 'left', 'rail', 'bottom', 'floating'], 'top'),
    player: pick(layout.player, ['dock', 'glass', 'floating', 'minimal'], 'dock'),
    card: pick(layout.card, ['cut', 'rounded', 'flat'], 'cut'),
    lyrics: pick(layout.lyrics || raw.lyrics?.style, ['classic', 'cinema', 'karaoke', 'poster', 'minimal'], 'classic'),
    glass: num(layout.glass, 0, 1, 0.72),
    radius: num(layout.radius, 0, 36, 14),
    pageWidth: num(layout.pageWidth, 960, 2200, 1440),
    navWidth: num(layout.navWidth, 76, 300, 216),
    panelAlpha: num(layout.panelAlpha, 0.3, 1, 0.78),
  };

  const lyrics = raw.lyrics && typeof raw.lyrics === 'object' ? raw.lyrics : {};
  manifest.lyrics = {
    align: lyrics.align === 'center' ? 'center' : 'left',
    size: num(lyrics.size, 0.8, 2.6, 1),
    lineHeight: num(lyrics.lineHeight, 1.15, 2.4, 1.55),
    blur: bool(lyrics.blur, false),
    glow: bool(lyrics.glow, false),
    highlight: lyrics.highlight === 'pill' || lyrics.highlight === 'underline' || lyrics.highlight === 'plain' ? lyrics.highlight : 'auto',
  };

  const audio = raw.audio && typeof raw.audio === 'object' ? raw.audio : {};
  manifest.audio = {
    visualizer: pick(audio.visualizer, ['bars', 'wave', 'none'], 'bars'),
    cover: pick(audio.cover, ['square', 'rounded', 'circle'], 'square'),
    height: num(audio.height, 64, 140, 84),
  };

  const video = raw.video && typeof raw.video === 'object' ? raw.video : {};
  manifest.video = {
    radius: num(video.radius, 0, 32, 12),
    glow: bool(video.glow, false),
    ambient: bool(video.ambient, false),
  };

  const files = (list, inlineField) => {
    const out = [];
    if (Array.isArray(list)) {
      for (const item of list.slice(0, 12)) {
        const rel = normalizeRel(item);
        if (rel) out.push(rel);
      }
    }
    return out;
  };
  manifest.css = files(raw.css);
  manifest.js = files(raw.js);
  return manifest;
}

function resolveAsset(base, rel) {
  if (!rel) return '';
  if (/^(https?:)?\/\//i.test(rel) || rel.startsWith('data:')) return rel;
  if (rel.startsWith('/')) return rel;
  return `${base}${rel.split('/').map(encodeURIComponent).join('/')}`;
}

export class ThemeStore {
  constructor({ root, publicDir }) {
    this.root = root;
    this.publicDir = publicDir;
    this.dir = path.join(root, 'themes');
    this.samplesDir = path.join(publicDir, 'themes-samples');
    fs.mkdirSync(this.dir, { recursive: true });
    this._cleanupTemp();
  }

  _cleanupTemp() {
    try {
      for (const name of fs.readdirSync(this.dir)) {
        if (name.startsWith('.tmp-')) fs.rmSync(path.join(this.dir, name), { recursive: true, force: true });
      }
    } catch {}
  }

  _stateFile() {
    return path.join(this.dir, '_active.json');
  }

  _navigationFile() {
    return path.join(this.dir, '_navigation.json');
  }

  _readNavigationOverrides() {
    try {
      const data = JSON.parse(fs.readFileSync(this._navigationFile(), 'utf8'));
      return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch {
      return {};
    }
  }

  _writeNavigationOverrides(data) {
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this._navigationFile(), JSON.stringify(data, null, 2) + '\n', 'utf8');
  }

  /** Navigation defined by the theme package itself (or the default tree). */
  manifestNavigation(id) {
    if (!id) return defaultNavigation();
    const raw = this._readRaw(id);
    return normalizeNavigation(raw?.navigation);
  }

  /** Effective navigation: the per-theme editor override wins when present. */
  navigationFor(id) {
    const overrides = this._readNavigationOverrides();
    const override = overrides[id || '_default'];
    if (override) return normalizeNavigation(override);
    return this.manifestNavigation(id);
  }

  hasNavigationOverride(id) {
    return Boolean(this._readNavigationOverrides()[id || '_default']);
  }

  setNavigation(id, rawNavigation) {
    if (id && !this._readRaw(id)) throw new Error('主题不存在');
    const source = Array.isArray(rawNavigation)
      ? rawNavigation
      : rawNavigation && typeof rawNavigation === 'object' && Array.isArray(rawNavigation.entries)
        ? rawNavigation.entries
        : null;
    if (!source || !source.length) throw new Error('导航入口需要是非空数组（entries）');
    const nav = normalizeNavigation({ entries: source });
    const overrides = this._readNavigationOverrides();
    overrides[id || '_default'] = nav;
    this._writeNavigationOverrides(overrides);
    return nav;
  }

  resetNavigation(id) {
    const overrides = this._readNavigationOverrides();
    const key = id || '_default';
    if (Object.prototype.hasOwnProperty.call(overrides, key)) {
      delete overrides[key];
      this._writeNavigationOverrides(overrides);
    }
    return this.navigationFor(id);
  }

  /** Editable source for the visual theme editor. */
  editorSource(id) {
    if (!ID_RE.test(String(id || ''))) return null;
    const theme = this.publicTheme(id);
    if (!theme) return null;
    const read = (rel) => {
      try {
        return fs.readFileSync(path.join(this.dir, id, rel), 'utf8');
      } catch {
        return '';
      }
    };
    const cssText = [theme.customCss || '', ...(theme.css || []).filter((rel) => !rel.startsWith('/') && !/^https?:/i.test(rel)).map(read)].filter(Boolean).join('\n\n');
    const jsText = [theme.customJs || '', ...(theme.js || []).filter((rel) => !rel.startsWith('/') && !/^https?:/i.test(rel)).map(read)].filter(Boolean).join('\n\n');
    return { theme, cssText, jsText };
  }

  /**
   * Save the visual editor payload.  Existing files (fonts/background) stay in
   * place when a theme is edited; optional data-URL uploads are written as new
   * assets.  CSS/JS are flattened into theme.css / theme.js so relative theme
   * asset URLs keep working.
   */
  async saveEditor(payload) {
    const rawId = String(payload && payload.id || '').trim().toLowerCase();
    if (!ID_RE.test(rawId)) throw new Error('主题 id 不合法（小写字母/数字/-/_，最长 40）');
    const target = path.join(this.dir, rawId);
    const exists = fs.existsSync(target);
    const baseId = String(payload && payload.baseId || '').trim().toLowerCase();
    const baseDir = baseId && ID_RE.test(baseId) && fs.existsSync(path.join(this.dir, baseId, 'theme.json')) ? path.join(this.dir, baseId) : null;
    const sourceDir = baseDir || (exists ? target : null);
    const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const temp = path.join(this.dir, `.tmp-editor-${rawId}-${stamp}`);
    const cleanup = () => fs.rmSync(temp, { recursive: true, force: true });
    try {
      await fsp.mkdir(temp, { recursive: true });
      if (sourceDir) await fsp.cp(sourceDir, temp, { recursive: true });
      const theme = payload && payload.theme && typeof payload.theme === 'object' ? JSON.parse(JSON.stringify(payload.theme)) : {};
      theme.id = rawId;
      theme.format = 1;
      theme.background = theme.background && typeof theme.background === 'object' ? theme.background : {};
      const assets = payload && payload.assets && typeof payload.assets === 'object' ? payload.assets : {};
      const writeAsset = async (dataUrl, dir, prefix) => {
        const decoded = decodeEditorDataUrl(dataUrl);
        if (!decoded) throw new Error('素材数据格式不正确（需要 base64 data URL）');
        const filename = `${prefix}-${stamp}${decoded.ext}`;
        await fsp.mkdir(path.join(temp, dir), { recursive: true });
        await fsp.writeFile(path.join(temp, dir, filename), decoded.buffer);
        return `${dir}/${filename}`;
      };
      if (assets.background) {
        const rel = await writeAsset(assets.background, 'assets', 'editor-bg');
        if (!EDITOR_IMAGE_EXT[decodeEditorDataUrl(assets.background).mime]) throw new Error('背景只支持图片素材');
        theme.background.image = rel;
      }
      if (assets.preview) {
        const rel = await writeAsset(assets.preview, 'assets', 'editor-cover');
        if (!EDITOR_IMAGE_EXT[decodeEditorDataUrl(assets.preview).mime]) throw new Error('预览图只支持图片素材');
        theme.preview = rel;
      }
      if (assets.font) {
        const decoded = decodeEditorDataUrl(assets.font.dataUrl || assets.font.data);
        if (!decoded) throw new Error('字体数据格式不正确');
        if (!EDITOR_FONT_EXT[decoded.mime]) throw new Error('字体只支持 woff2 / woff / ttf / otf');
        const family = str(assets.font.family || 'Custom Font', 48).trim();
        if (!family || !FONT_RE.test(family)) throw new Error('字体名称不合法');
        await fsp.mkdir(path.join(temp, 'fonts'), { recursive: true });
        const rel = `fonts/editor-font-${stamp}${decoded.ext}`;
        await fsp.writeFile(path.join(temp, rel), decoded.buffer);
        theme.fonts = Array.isArray(theme.fonts) ? theme.fonts : [];
        theme.fonts.push({ family, src: rel, weight: str(assets.font.weight || '400', 20) || '400', style: 'normal', display: 'swap' });
      }
      const cssText = typeof payload.cssText === 'string' ? payload.cssText : '';
      const jsText = typeof payload.jsText === 'string' ? payload.jsText : '';
      if (Buffer.byteLength(cssText, 'utf8') > MAX_CSS_BYTES) throw new Error('自定义 CSS 超过 600KB 上限');
      if (Buffer.byteLength(jsText, 'utf8') > MAX_JS_BYTES) throw new Error('自定义 JS 超过 600KB 上限');
      theme.customCss = '';
      theme.customJs = '';
      if (cssText.trim()) {
        await fsp.writeFile(path.join(temp, 'theme.css'), cssText, 'utf8');
        theme.css = ['theme.css'];
      } else {
        theme.css = [];
      }
      if (jsText.trim()) {
        await fsp.writeFile(path.join(temp, 'theme.js'), jsText, 'utf8');
        theme.js = ['theme.js'];
      } else {
        theme.js = [];
      }
      const manifest = normalizeManifest(theme, rawId);
      const mustExist = (rel, label) => {
        if (!rel || rel.startsWith('/') || /^(https?:)?\/\//i.test(rel) || rel.startsWith('data:')) return;
        if (!fs.existsSync(path.join(temp, rel))) throw new Error(`${label}文件不存在：${rel}`);
      };
      manifest.fonts.forEach((font) => mustExist(font.src, '字体'));
      mustExist(manifest.preview, '预览图');
      mustExist(manifest.background.image, '背景图');
      mustExist(manifest.background.video, '背景视频');
      await fsp.writeFile(path.join(temp, 'theme.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
      const backup = path.join(this.dir, `.old-editor-${rawId}-${stamp}`);
      if (exists) await fsp.rename(target, backup);
      try {
        await fsp.rename(temp, target);
      } catch (error) {
        if (fs.existsSync(backup)) await fsp.rename(backup, target).catch(() => {});
        throw error;
      }
      if (fs.existsSync(backup)) fs.rmSync(backup, { recursive: true, force: true });
      const overrides = this._readNavigationOverrides();
      if (Object.prototype.hasOwnProperty.call(overrides, rawId)) {
        delete overrides[rawId];
        this._writeNavigationOverrides(overrides);
      }
      if (payload.activate) this.setActive(rawId);
      return this.publicTheme(rawId);
    } catch (error) {
      cleanup();
      throw error;
    }
  }

  _readRaw(id) {
    if (!ID_RE.test(String(id || ''))) return null;
    const file = path.join(this.dir, id, 'theme.json');
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  }

  publicTheme(id) {
    const raw = this._readRaw(id);
    if (!raw) return null;
    raw.navigation = this.navigationFor(raw.id);
    const base = `/theme-assets/${encodeURIComponent(raw.id)}/`;
    const fileExists = (rel) => {
      if (!rel) return false;
      if (rel.startsWith('/')) return true;
      if (/^https?:/i.test(rel)) return true;
      try {
        return fs.statSync(path.join(this.dir, raw.id, rel)).isFile();
      } catch {
        return false;
      }
    };
    // Theme assets are cached for an hour.  Append a content stamp to every
    // managed URL so an edited CSS / JS / font / cover invalidates that cache
    // immediately after save/import, instead of leaving the browser on an old
    // design until the TTL expires.
    const versionedAsset = (rel) => {
      const url = resolveAsset(base, rel);
      if (!url || !rel || rel.startsWith('/') || /^(https?:)?\/\//i.test(rel) || rel.startsWith('data:')) return url;
      let stamp = '';
      try {
        const stat = fs.statSync(path.join(this.dir, raw.id, rel));
        stamp = `${Math.trunc(stat.mtimeMs).toString(36)}${stat.size.toString(36)}`;
      } catch { /* fileExists already filtered missing files; keep plain URL */ }
      return stamp ? `${url}${url.includes('?') ? '&' : '?'}v=${stamp}` : url;
    };
    const out = {
      ...raw,
      assetsBase: base,
      previewUrl: raw.preview ? versionedAsset(raw.preview) : '',
      cssUrls: (raw.css || []).filter(fileExists).map(versionedAsset),
      jsUrls: (raw.js || []).filter(fileExists).map(versionedAsset),
      fonts: (raw.fonts || []).filter((font) => fileExists(font.src)).map((font) => ({ ...font, url: versionedAsset(font.src) })),
    };
    out.background = {
      ...raw.background,
      imageUrl: fileExists(raw.background?.image) ? versionedAsset(raw.background.image) : '',
      videoUrl: fileExists(raw.background?.video) ? versionedAsset(raw.background.video) : '',
    };
    return out;
  }

  list({ includePrivate = false } = {}) {
    const active = this.activeId();
    const out = [];
    for (const name of fs.readdirSync(this.dir)) {
      if (name.startsWith('_') || name.startsWith('.')) continue;
      const theme = this.publicTheme(name);
      if (!theme) continue;
      out.push({
        id: theme.id,
        name: theme.name,
        author: theme.author,
        version: theme.version,
        description: theme.description,
        mode: theme.mode,
        previewUrl: theme.previewUrl,
        active: active === theme.id,
        installedAt: this._installedAt(theme.id),
        tags: [theme.layout?.nav, theme.layout?.lyrics, theme.layout?.player].filter(Boolean),
        colors: {
          accent: theme.tokens['--ef-signal'] || '',
          paper: theme.tokens['--ef-paper'] || '',
          ink: theme.tokens['--ef-ink'] || '',
          skyAccent: theme.tokens['--theme-accent-2'] || '',
        },
        ...(includePrivate ? { manifest: theme } : {}),
      });
    }
    out.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'zh-CN'));
    return out;
  }

  _installedAt(id) {
    try {
      return fs.statSync(path.join(this.dir, id)).mtime.toISOString();
    } catch {
      return null;
    }
  }

  activeId() {
    try {
      const state = JSON.parse(fs.readFileSync(this._stateFile(), 'utf8'));
      const id = state && state.active;
      if (id && ID_RE.test(id) && fs.existsSync(path.join(this.dir, id, 'theme.json'))) return id;
      return null;
    } catch {
      return null;
    }
  }

  activeTheme() {
    const id = this.activeId();
    return id ? this.publicTheme(id) : null;
  }

  setActive(id) {
    if (id == null || id === '' || id === 'default') {
      fs.writeFileSync(this._stateFile(), JSON.stringify({ active: null, updatedAt: new Date().toISOString() }, null, 2));
      return { active: null };
    }
    if (!this._readRaw(id)) throw new Error('主题不存在');
    fs.writeFileSync(this._stateFile(), JSON.stringify({ active: id, updatedAt: new Date().toISOString() }, null, 2));
    return { active: id };
  }

  async installZip(buffer, { filename = 'theme.efmdtheme', overwrite = true } = {}) {
    const bytes = new Uint8Array(buffer);
    if (bytes.byteLength < 20) throw new Error('文件为空或损坏');
    let total = 0;
    let count = 0;
    let found = null;
    let files;
    try {
      files = unzipSync(bytes, {
        filter(file) {
          const name = String(file.name || '').replace(/\\/g, '/');
          if (!name || name.endsWith('/')) return false;
          if (name.startsWith('__MACOSX/') || name.includes('/__MACOSX/')) return false;
          if (/(^|\/)\.DS_Store$/.test(name)) return false;
          total += file.originalSize || 0;
          count += 1;
          if (count > MAX_FILES) throw new Error(`主题文件数过多（上限 ${MAX_FILES}）`);
          if (total > MAX_TOTAL) throw new Error('主题解压后超过 150MB 上限');
          if ((file.originalSize || 0) > MAX_SINGLE) throw new Error(`单个文件过大：${path.basename(name)}`);
          return true;
        },
      });
    } catch (error) {
      throw new Error(error.message || '无法解压主题包（需要 zip / .efmdtheme）');
    }
    const names = Object.keys(files).map((n) => n.replace(/\\/g, '/'));
    // Strip one shared top-level folder, if any.
    const firstSeg = names[0].split('/')[0] + '/';
    const strip = names.every((n) => n.startsWith(firstSeg)) && names.some((n) => n.slice(firstSeg.length) === 'theme.json');
    const normalizeName = (name) => (strip ? name.slice(firstSeg.length) : name);
    const clean = new Map();
    for (const rawName of names) {
      const rel = normalizeName(rawName);
      if (!rel || rel.includes('\0')) throw new Error('主题包含非法文件名');
      const parts = rel.split('/');
      if (parts.some((p) => p === '..' || p === '.' || p === '' || p.startsWith('.'))) throw new Error(`主题包含非法路径：${rel}`);
      const ext = path.extname(rel).toLowerCase();
      if (!ALLOWED_EXT.has(ext)) throw new Error(`不支持的主题文件类型：${rel}`);
      if (rel === 'theme.json') found = files[rawName];
      clean.set(rel, files[rawName]);
    }
    if (!found) throw new Error('主题包根目录缺少 theme.json');
    let raw;
    try {
      raw = JSON.parse(Buffer.from(found).toString('utf8'));
    } catch {
      throw new Error('theme.json 不是合法 JSON');
    }
    const fallbackId = String(filename).replace(/\.(efmdtheme|zip)$/i, '').toLowerCase();
    const manifest = normalizeManifest(raw, fallbackId);
    const exists = (rel) => Boolean(rel) && !/^(https?:)?\/\//i.test(rel) && !rel.startsWith('/') && clean.has(rel);
    for (const [field, list] of [['css', manifest.css], ['js', manifest.js]]) {
      for (const rel of list) {
        if (!clean.has(rel)) throw new Error(`manifest 引用的${field}文件不存在：${rel}`);
        const ext = path.extname(rel).toLowerCase();
        if (field === 'css' && ext !== '.css') throw new Error(`css 列表只能引用 .css：${rel}`);
        if (field === 'js' && ext !== '.js' && ext !== '.mjs') throw new Error(`js 列表只能引用 .js：${rel}`);
        const size = clean.get(rel).byteLength;
        if (size > (field === 'css' ? MAX_CSS_BYTES : MAX_JS_BYTES)) throw new Error(`${rel} 超过大小上限`);
      }
    }
    for (const font of manifest.fonts) {
      if (!font.src.startsWith('/') && !exists(font.src)) throw new Error(`字体文件不存在：${font.src}`);
    }
    if (manifest.preview && !manifest.preview.startsWith('/') && !exists(manifest.preview)) throw new Error(`预览图不存在：${manifest.preview}`);
    for (const key of ['image', 'video']) {
      const rel = manifest.background[key];
      if (rel && !exists(rel)) throw new Error(`背景文件不存在：${rel}`);
    }
    const target = path.join(this.dir, manifest.id);
    if (!overwrite && fs.existsSync(target)) throw new Error('同名主题已存在');
    const temp = path.join(this.dir, `.tmp-${manifest.id}-${Date.now().toString(36)}`);
    await fsp.mkdir(temp, { recursive: true });
    try {
      for (const [rel, data] of clean) {
        const abs = path.join(temp, rel);
        if (!abs.startsWith(temp + path.sep)) throw new Error('路径越界');
        await fsp.mkdir(path.dirname(abs), { recursive: true });
        await fsp.writeFile(abs, Buffer.from(data));
      }
      await fsp.writeFile(path.join(temp, 'theme.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
      const backup = `${target}.old-${Date.now().toString(36)}`;
      if (fs.existsSync(target)) await fsp.rename(target, backup);
      try {
        await fsp.rename(temp, target);
      } catch (error) {
        if (fs.existsSync(backup)) await fsp.rename(backup, target).catch(() => {});
        throw error;
      }
      if (fs.existsSync(backup)) fs.rmSync(backup, { recursive: true, force: true });
    } catch (error) {
      fs.rmSync(temp, { recursive: true, force: true });
      throw error;
    }
    // A reinstall starts from the package's own navigation definition.
    const overrides = this._readNavigationOverrides();
    if (Object.prototype.hasOwnProperty.call(overrides, manifest.id)) {
      delete overrides[manifest.id];
      this._writeNavigationOverrides(overrides);
    }
    return this.publicTheme(manifest.id);
  }

  async remove(id) {
    if (!ID_RE.test(String(id || ''))) throw new Error('主题 id 不合法');
    const target = path.join(this.dir, id);
    if (!fs.existsSync(target)) throw new Error('主题不存在');
    await fsp.rm(target, { recursive: true, force: true });
    const overrides = this._readNavigationOverrides();
    if (Object.prototype.hasOwnProperty.call(overrides, id)) {
      delete overrides[id];
      this._writeNavigationOverrides(overrides);
    }
    if (this.activeId() === id) this.setActive(null);
    return { ok: true };
  }

  exportZip(id) {
    const target = path.join(this.dir, id);
    if (!ID_RE.test(String(id || '')) || !fs.existsSync(path.join(target, 'theme.json'))) throw new Error('主题不存在');
    const entries = {};
    const walk = (dir, prefix = '') => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const abs = path.join(dir, entry.name);
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walk(abs, rel);
        else if (entry.name !== 'theme.json') entries[rel] = new Uint8Array(fs.readFileSync(abs));
      }
    };
    walk(target);
    const manifestFile = path.join(target, 'theme.json');
    let manifestBuffer = fs.readFileSync(manifestFile);
    if (this.hasNavigationOverride(id)) {
      try {
        const manifest = JSON.parse(manifestBuffer.toString('utf8'));
        manifest.navigation = this.navigationFor(id);
        manifestBuffer = Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8');
      } catch {}
    }
    entries['theme.json'] = new Uint8Array(manifestBuffer);
    const zipped = zipSync(entries, { level: 6 });
    return Buffer.from(zipped);
  }

  samples() {
    const indexFile = path.join(this.samplesDir, 'index.json');
    try {
      const list = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
      if (Array.isArray(list)) {
        return list
          .filter((item) => item && typeof item.file === 'string' && /^[a-z0-9._-]+\.(efmdtheme|zip)$/i.test(item.file))
          .map((item) => ({
            file: item.file,
            id: str(item.id, 40),
            name: str(item.name || item.id || item.file, 60),
            author: str(item.author, 60),
            description: str(item.description, 260),
            previewUrl: str(item.previewUrl || `/themes-samples/${item.file.replace(/\.(efmdtheme|zip)$/i, '.jpg')}`, 200),
            installed: Boolean(item.id && this._readRaw(item.id)),
          }));
      }
    } catch {}
    try {
      return fs.readdirSync(this.samplesDir)
        .filter((name) => /\.(efmdtheme|zip)$/i.test(name))
        .map((file) => ({ file, id: file.replace(/\.(efmdtheme|zip)$/i, ''), name: file, author: '', description: '', previewUrl: '', installed: false }));
    } catch {
      return [];
    }
  }

  async installSample(file) {
    const name = String(file || '');
    if (!/^[a-z0-9._-]+\.(efmdtheme|zip)$/i.test(name)) throw new Error('示例文件名不合法');
    const abs = path.join(this.samplesDir, name);
    if (!abs.startsWith(this.samplesDir + path.sep) || !fs.existsSync(abs)) throw new Error('示例主题不存在');
    return this.installZip(await fsp.readFile(abs), { filename: name });
  }

  /** Express middleware for GET /theme-assets/:id/<rel> */
  assetHandler() {
    return (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      let rel;
      try {
        rel = decodeURIComponent(req.path || '/').replace(/^\/+/, '');
      } catch {
        return res.status(400).end();
      }
      const slash = rel.indexOf('/');
      if (slash <= 0) return res.status(404).end();
      const id = rel.slice(0, slash);
      const rest = rel.slice(slash + 1);
      if (!ID_RE.test(id) || !rest || rest.includes('..') || rest.includes('\0') || rest.split('/').some((p) => p.startsWith('.') || p === '')) return res.status(404).end();
      const ext = path.extname(rest).toLowerCase();
      if (!ALLOWED_EXT.has(ext)) return res.status(404).end();
      const base = path.join(this.dir, id);
      const abs = path.resolve(base, rest);
      if (!abs.startsWith(path.resolve(base) + path.sep)) return res.status(404).end();
      fs.stat(abs, (error, stat) => {
        if (error || !stat.isFile()) return res.status(404).end();
        res.setHeader('Cache-Control', ext === '.css' || ext === '.js' ? 'public, max-age=0, must-revalidate' : 'public, max-age=3600');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (ext === '.svg') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
        // Do NOT pass `next` straight to sendFile: it fires after the response
        // has finished, which re-enters the global header middleware and
        // throws ERR_HTTP_HEADERS_SENT on every theme asset request.
        res.sendFile(abs, (sendError) => {
          if (!sendError) return;
          if (!res.headersSent) next(sendError);
          else res.end();
        });
      });
    };
  }

  /** Synchronous boot script served at /api/theme/boot.js: applies tokens before first paint. */
  bootJs() {
    const theme = this.activeTheme();
    if (!theme) {
      return `/* no active theme */\ntry{window.__EFMD_THEME__=null;}catch(e){}\n`;
    }
    const css = [];
    const scope = `:root[data-ef-theme="${theme.id}"]`;
    const toDecl = (tokens) => Object.entries(tokens || {}).map(([k, v]) => `${k}:${v}`).join(';');
    if (Object.keys(theme.tokens || {}).length) css.push(`${scope}{${toDecl(theme.tokens)}}`);
    if (Object.keys(theme.darkTokens || {}).length) css.push(`${scope}[data-theme="dark"]{${toDecl(theme.darkTokens)}}`);
    for (const font of theme.fonts || []) {
      css.push(`@font-face{font-family:'${font.family}';src:url('${font.url}');font-weight:${font.weight};font-style:${font.style};font-display:${font.display};}`);
    }
    const bg = theme.background || {};
    const layout = theme.layout || {};
    const vars = [];
    vars.push(`--theme-accent:var(--ef-signal)`);
    vars.push(`--theme-page-max:${layout.pageWidth}px`);
    vars.push(`--theme-nav-w:${layout.navWidth}px`);
    vars.push(`--theme-radius:${layout.radius}px`);
    vars.push(`--theme-glass:${layout.glass}`);
    vars.push(`--theme-panel-alpha:${Math.round((layout.panelAlpha ?? 0.78) * 100)}%`);
    if (bg.color) vars.push(`--theme-bg-color:${bg.color}`);
    if (bg.imageUrl) vars.push(`--theme-bg-image:url("${bg.imageUrl}")`);
    if (bg.videoUrl) vars.push(`--theme-bg-video:url("${bg.videoUrl}")`);
    if (bg.overlay) vars.push(`--theme-bg-overlay:${bg.overlay}`);
    vars.push(`--theme-bg-blur:${bg.blur || 0}px`);
    vars.push(`--theme-bg-brightness:${bg.brightness ?? 1}`);
    vars.push(`--theme-bg-opacity:${bg.opacity ?? 1}`);
    vars.push(`--theme-bg-size:${bg.size || 'cover'}`);
    vars.push(`--theme-bg-position:${bg.position || 'center'}`);
    vars.push(`--theme-lyric-scale:${theme.lyrics?.size ?? 1}`);
    vars.push(`--theme-lyric-leading:${theme.lyrics?.lineHeight ?? 1.55}`);
    vars.push(`--theme-player-h:${theme.audio?.height || 84}px`);
    vars.push(`--theme-video-radius:${theme.video?.radius ?? 12}px`);
    css.push(`${scope}{${vars.join(';')}}`);
    // Layout attributes applied synchronously.
    const setAttrs = [
      `h.dataset.efTheme=${JSON.stringify(theme.id)};`,
      `h.dataset.efNav=${JSON.stringify(layout.nav || 'top')};`,
      `h.dataset.efPlayer=${JSON.stringify(layout.player || 'dock')};`,
      `h.dataset.efCard=${JSON.stringify(layout.card || 'cut')};`,
      `h.dataset.efLyrics=${JSON.stringify(layout.lyrics || theme.lyrics?.style || 'classic')};`,
      `h.dataset.efLyricAlign=${JSON.stringify(theme.lyrics?.align || 'left')};`,
      `h.dataset.efAudio=${JSON.stringify(theme.audio?.cover || 'square')};`,
      `h.dataset.efViz=${JSON.stringify(theme.audio?.visualizer || 'bars')};`,
      `h.dataset.efVideo=${JSON.stringify(theme.video?.glow ? 'glow' : 'plain')};`,
      `h.dataset.efGlass=${layout.glass > 0 ? '1' : '0'};`,
    ].join('\n  ');
    const linkTags = (theme.cssUrls || []).map((url, i) => `<link rel="stylesheet" id="ef-theme-css-${i}" href="${url}">`).join('');
    const json = JSON.stringify(theme).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    const styleText = css.join('\n').replace(/<\/style/gi, '<\\/style');
    return `/* EFMD theme boot: generated for ${theme.id} */
(function () {
  var t = ${json};
  window.__EFMD_THEME__ = t;
  var h = document.documentElement;
  ${setAttrs}
  try {
    if (!localStorage.getItem('theme') && t.mode) h.dataset.theme = t.mode;
  } catch (e) {}
  try { if (t.mode === 'dark') h.dataset.efThemeMode = 'dark'; } catch (e) {}
  var st = document.createElement('style');
  st.id = 'ef-theme-boot-css';
  st.textContent = ${JSON.stringify(styleText)};
  (document.head || h).appendChild(st);
  var links = ${JSON.stringify(linkTags)};
  if (links) {
    var tpl = document.createElement('template');
    tpl.innerHTML = links;
    var head = document.head || h;
    while (tpl.content.firstChild) head.appendChild(tpl.content.firstChild);
  }
})();
`;
  }
}
