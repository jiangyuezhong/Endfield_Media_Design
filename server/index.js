import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import https from 'node:https';
import crypto from 'node:crypto';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { MediaLibrary, decodeId, IMAGE_EXT, AUDIO_EXT, VIDEO_EXT } from './library.js';
import { ExtensionHost } from './extensions.js';
import Busboy from 'busboy';
import { pipeline } from 'node:stream/promises';
import { startDiscovery, DISCOVERY_PORT } from './discovery.js';
import { SecurityStore } from './security.js';
import { startAdmin } from './admin.js';
import { ThemeStore } from './themes.js';
import { EnsembleStore, EnsembleError } from './ensemble.js';

const HERE = process.env.EFMD_ROOT ? path.resolve(process.env.EFMD_ROOT) : path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.EFMD_ROOT ? path.resolve(process.env.EFMD_ROOT) : path.resolve(HERE, '..');
const VERSION = '1.4.1';

function readConfig() {
  let file = {};
  try {
    file = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
  } catch {}
  const args = process.argv.slice(2);
  const arg = (name) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  return {
    library: path.resolve(process.env.EFMD_LIBRARY || arg('library') || file.library || path.join(ROOT, 'library')),
    port: Number(process.env.EFMD_PORT || arg('port') || file.port || 8787),
    name: process.env.EFMD_NAME || file.name || 'EFMD ARCHIVE',
    host: process.env.EFMD_HOST || file.host || '::',
    tlsCert: process.env.EFMD_TLS_CERT || arg('tls-cert') || file.tls?.cert || file.tlsCert || null,
    tlsKey: process.env.EFMD_TLS_KEY || arg('tls-key') || file.tls?.key || file.tlsKey || null,
    publicUrl: process.env.EFMD_PUBLIC_URL || file.publicUrl || null,
    adminPort: Number(process.env.EFMD_ADMIN_PORT || file.adminPort || 8788),
    sdWebui: file.sdWebui || null,
  };
}

const config = readConfig();
if (config.tlsCert) config.tlsCert = path.resolve(ROOT, config.tlsCert);
if (config.tlsKey) config.tlsKey = path.resolve(ROOT, config.tlsKey);
const secure = Boolean(config.tlsCert && config.tlsKey);
const publicDir = path.join(ROOT, 'public');
const cacheDir = path.join(ROOT, '.cache');
const sharedDir = path.resolve(process.env.EFMD_SHARED || path.join(ROOT, 'shared'));
try { fs.mkdirSync(sharedDir, { recursive: true }); } catch {}
const PACKAGE_FILES = [
  { id: 'client', label: 'EFMD 客户端 APK', file: 'EFMD-Archive.apk' },
  { id: 'server', label: 'EFMD Server APK', file: 'EFMD-Server.apk' },
  { id: 'setup', label: 'EFMD Windows 安装程序', file: 'EFMD-Setup.exe' },
];
const packagePath = (file) => {
  const candidates = [path.join(ROOT, 'dist', file), path.join(publicDir, 'download', file)];
  return candidates.find((candidate) => { try { return fs.statSync(candidate).isFile(); } catch { return false; } }) || null;
};
const safeName = (value) => String(value || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim().slice(0, 160);
const uniquePath = (dir, name) => {
  let candidate = path.join(dir, name);
  if (!fs.existsSync(candidate)) return candidate;
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  for (let i = 2; i < 1000; i++) {
    candidate = path.join(dir, `${base} (${i})${ext}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  return path.join(dir, `${base}-${Date.now()}${ext}`);
};
const collectUpload = (req, targetDir, allowedExtensions) => new Promise((resolve, reject) => {
  let bb;
  try { bb = Busboy({ headers: req.headers, defParamCharset: 'utf8', limits: { files: 30, fileSize: 2 * 1024 * 1024 * 1024 } }); }
  catch (error) { reject(error); return; }
  const writes = [];
  const saved = [];
  let failure = null;
  bb.on('file', (field, file, info) => {
    const name = safeName(info.filename);
    const ext = name ? path.extname(name).toLowerCase() : '';
    if (!name || (allowedExtensions && !allowedExtensions.has(ext))) {
      file.resume();
      failure = failure || `不支持的文件类型：${name || '未命名文件'}`;
      return;
    }
    const dest = uniquePath(targetDir, name);
    const write = pipeline(file, fs.createWriteStream(dest)).then(async () => {
      if (file.truncated) { await fsp.unlink(dest).catch(() => {}); failure = '文件超过大小限制。'; return; }
      const stat = await fsp.stat(dest);
      saved.push({ name: path.basename(dest), size: stat.size, mtime: stat.mtime.toISOString() });
    });
    writes.push(write);
  });
  bb.on('error', reject);
  bb.on('close', async () => {
    try {
      await Promise.all(writes);
      if (failure) reject(new Error(failure)); else resolve(saved);
    } catch (error) { reject(error); }
  });
  req.pipe(bb);
});

const library = new MediaLibrary({ root: config.library, cacheDir });
const ensemble = new EnsembleStore({ library });
const app = express();
const extRouter = express.Router();
const themeStore = new ThemeStore({ root: ROOT, publicDir });
app.use('/theme-assets', themeStore.assetHandler());
app.get('/api/theme/boot.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(themeStore.bootJs());
});
app.get('/api/theme/active', (req, res) => {
  // Registered before the global CORS middleware: public, read-only theme
  // palette for file:// wallpapers.  Mirror the same origin allowlist here.
  const corsOrigin = allowedCorsOrigin(req);
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, active: themeStore.activeTheme() });
});
app.get('/api/themes', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const activeId = themeStore.activeId();
  res.json({
    ok: true,
    active: activeId,
    defaultName: '默认 · Endfield',
    navigation: themeStore.navigationFor(activeId),
    themeNavigation: themeStore.manifestNavigation(activeId),
    navigationCustom: themeStore.hasNavigationOverride(activeId),
    themes: themeStore.list(),
    samples: themeStore.samples(),
  });
});
app.get('/api/themes/:id/export', (req, res) => {
  try {
    const buf = themeStore.exportZip(req.params.id);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.id}.efmdtheme"`);
    res.send(buf);
  } catch (error) {
    res.status(404).json({ error: 'export_failed', message: error.message });
  }
});
app.get('/api/themes/:id/editor', (req, res) => {
  try {
    const source = themeStore.editorSource(req.params.id);
    if (!source) return res.status(404).json({ error: 'theme_not_found', message: '主题不存在' });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...source });
  } catch (error) {
    res.status(400).json({ error: 'theme_editor_source_failed', message: error.message });
  }
});
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '32mb' }));
function allowedCorsOrigin(req) {
  const origin = req.headers.origin;
  // Non-browser clients (and some file:// WebView fetches) omit Origin.
  // Cross-site browser requests always include one, so this does not widen
  // the attack surface for arbitrary websites.
  if (!origin) return '*';
  // EFMD Wallpaper / file:// clients. Chromium reports either `Origin: null`
  // or `Origin: file://` depending on launch flags / WebView.
  if (origin === 'null' || origin === 'file://') return '*';
  try {
    const url = new URL(origin);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    const host = String(req.headers.host || '').toLowerCase();
    if (host && url.host.toLowerCase() === host) return origin; // same origin (also covers LAN IPs / IPv6)
    if (['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname.toLowerCase())) return origin;
  } catch {}
  return '';
}
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  // file:// (Wallpaper Engine) and same-host pages may call the local API;
  // arbitrary public websites get no CORS permission (and no preflight).
  const corsOrigin = allowedCorsOrigin(req);
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range, X-Filename, Authorization');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  } else if (req.method === 'OPTIONS') {
    return res.sendStatus(403);
  }
  next();
});

if (process.env.EFMD_ACCESS_LOG) {
  app.use((req, res, next) => {
    try {
      fs.appendFileSync(process.env.EFMD_ACCESS_LOG, new Date().toISOString() + ' ' + req.method + ' ' + req.originalUrl + ' origin=' + (req.headers.origin || '-') + ' ua=' + String(req.headers['user-agent'] || '').slice(0, 90) + '\n');
    } catch {}
    next();
  });
}

const security = new SecurityStore(ROOT);
const sessions = new Map();
const SESSION_COOKIE = 'efmd_session';

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}

function sessionUser(req) {
  if (!security.authEnabled) return null;
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  const user = security.findUser(session.username);
  if (!user) {
    sessions.delete(token);
    return null;
  }
  session.role = user.role;
  return { username: user.username, role: user.role };
}

function currentUser(req) {
  if (!security.authEnabled) return { username: 'local', role: 'admin' };
  return sessionUser(req);
}

function sessionCookie(req, token, maxAge) {
  const secure = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.max(0, Math.floor(maxAge))}${secure ? '; Secure' : ''}`;
}

const rateBuckets = new Map();
function rateLimit(key, windowMs, max) {
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  return { ok: bucket.count <= max, remaining: Math.max(0, max - bucket.count), retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
}

setInterval(() => {
  const now = Date.now();
  for (const [token, session] of sessions) if (session.expiresAt <= now) sessions.delete(token);
  for (const [key, bucket] of rateBuckets) if (bucket.resetAt <= now) rateBuckets.delete(key);
}, 60_000).unref();

function authStatus(req) {
  const user = sessionUser(req);
  return {
    enabled: security.authEnabled,
    authenticated: Boolean(user),
    user,
    canWrite: !security.authEnabled ? true : Boolean(user && user.role !== 'viewer'),
  };
}

app.get('/api/auth/status', (req, res) => {
  const status = authStatus(req);
  status.adminUrl = `http://127.0.0.1:${config.adminPort}`;
  res.setHeader('Cache-Control', 'no-store');
  res.json(status);
});

app.post('/api/auth/login', (req, res) => {
  if (!security.authEnabled) return res.status(400).json({ error: 'auth_disabled', message: '登录未启用。' });
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const key = `login:${req.ip || req.socket.remoteAddress}`;
  const limited = rateLimit(key, security.rateLimit.loginWindowMs, security.rateLimit.loginMax);
  if (!limited.ok) {
    res.setHeader('Retry-After', String(limited.retryAfter));
    return res.status(429).json({ error: 'rate_limited', message: '登录尝试过多，请稍后再试。' });
  }
  const user = security.verify(username, password);
  if (!user) return res.status(401).json({ error: 'invalid_credentials', message: '用户名或密码错误。' });
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, { username: user.username, role: user.role, expiresAt: Date.now() + security.sessionSeconds * 1000 });
  res.setHeader('Set-Cookie', sessionCookie(req, token, security.sessionSeconds));
  res.json({ ok: true, user: { username: user.username, role: user.role } });
});

app.post('/api/auth/logout', (req, res) => {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (token) sessions.delete(token);
  res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
  res.json({ ok: true });
});

app.use((req, res, next) => {
  if (!security.authEnabled) return next();
  if (req.path.startsWith('/api/auth/')) return next();
  if (!req.path.startsWith('/api/') && !req.path.startsWith('/media/') && !req.path.startsWith('/download/')) return next();
  if (!currentUser(req)) return res.status(401).json({ error: 'auth_required', message: '请先登录。' });
  req.user = currentUser(req);
  next();
});

app.use((req, res, next) => {
  if (!security.authEnabled) return next();
  if (!req.user) return next();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  if (req.path === '/api/auth/logout') return next();
  if (req.user.role === 'viewer') return res.status(403).json({ error: 'readonly', message: '当前账号只读，不能上传或删除。' });
  next();
});

app.use((req, res, next) => {
  if (!req.path.startsWith('/api/') && !req.path.startsWith('/media/') && !req.path.startsWith('/download/')) return next();
  const limited = rateLimit(`all:${req.ip || req.socket.remoteAddress}`, security.rateLimit.windowMs, security.rateLimit.max);
  res.setHeader('X-RateLimit-Remaining', String(limited.remaining));
  if (!limited.ok) {
    res.setHeader('Retry-After', String(limited.retryAfter));
    return res.status(429).json({ error: 'rate_limited', message: '请求过于频繁，请稍后再试。' });
  }
  next();
});

// Theme writes stay behind login + editor role when auth is enabled.
app.post('/api/themes/import', express.raw({ type: () => true, limit: '150mb' }), async (req, res) => {
  try {
    const sample = typeof req.query.sample === 'string' ? req.query.sample : '';
    let theme;
    if (sample) theme = await themeStore.installSample(sample);
    else {
      if (!Buffer.isBuffer(req.body) || req.body.length < 20) return res.status(400).json({ error: 'empty_upload', message: '请选择 .efmdtheme / zip 主题包' });
      const filename = String(req.query.filename || req.get('x-filename') || 'theme.efmdtheme');
      theme = await themeStore.installZip(req.body, { filename });
    }
    res.json({ ok: true, theme, themes: themeStore.list() });
  } catch (error) {
    res.status(400).json({ error: 'theme_import_failed', message: error.message });
  }
});
app.post('/api/themes/navigation', (req, res) => {
  try {
    const activeId = themeStore.activeId();
    const entries = req.body && (Array.isArray(req.body) ? req.body : req.body.entries);
    if (!Array.isArray(entries)) return res.status(400).json({ error: 'bad_navigation', message: '请求体需要 { entries: [...] }' });
    const navigation = themeStore.setNavigation(activeId, { entries });
    res.json({ ok: true, active: activeId, navigation, custom: true });
  } catch (error) {
    res.status(400).json({ error: 'theme_navigation_failed', message: error.message });
  }
});
app.post('/api/themes/navigation/reset', (req, res) => {
  try {
    const activeId = themeStore.activeId();
    const navigation = themeStore.resetNavigation(activeId);
    res.json({ ok: true, active: activeId, navigation, custom: false });
  } catch (error) {
    res.status(400).json({ error: 'theme_navigation_reset_failed', message: error.message });
  }
});
app.post('/api/themes/editor', async (req, res) => {
  try {
    const theme = await themeStore.saveEditor(req.body || {});
    res.json({ ok: true, theme, active: themeStore.activeId() });
  } catch (error) {
    res.status(400).json({ error: 'theme_editor_save_failed', message: error.message });
  }
});
app.post('/api/themes/:id/activate', (req, res) => {
  try {
    const id = req.params.id === 'default' ? null : req.params.id;
    res.json({ ok: true, ...themeStore.setActive(id) });
  } catch (error) {
    res.status(404).json({ error: 'theme_activate_failed', message: error.message });
  }
});
app.delete('/api/themes/:id', async (req, res) => {
  try {
    await themeStore.remove(req.params.id);
    res.json({ ok: true, active: themeStore.activeId() });
  } catch (error) {
    res.status(400).json({ error: 'theme_delete_failed', message: error.message });
  }
});


// ---------------------------------------------------------------------------
// 合奏 / Ensemble: shared playback state for /ensemble pages and wallpapers.
// ---------------------------------------------------------------------------
app.get('/api/ensemble', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(ensemble.snapshot());
});

app.get('/api/ensemble/events', (req, res) => {
  ensemble.subscribe(req, res);
});

app.post('/api/ensemble/command', (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const action = String(body.action || '').trim().toLowerCase();
    const by = (req.user && req.user.username) || (currentUser(req) && currentUser(req).username) || 'local';
    let snapshot;
    switch (action) {
      case 'select':
        snapshot = ensemble.select(body.trackId, by);
        break;
      case 'enqueue':
        snapshot = ensemble.enqueue(body.trackId, by);
        break;
      case 'remove':
        snapshot = ensemble.removeQueued(body.index, by);
        break;
      case 'play':
        snapshot = ensemble.setPlaying(true, by);
        break;
      case 'pause':
        snapshot = ensemble.setPlaying(false, by);
        break;
      case 'seek':
        snapshot = ensemble.seek(body.positionMs, by);
        break;
      case 'next':
        snapshot = ensemble.next(by);
        break;
      case 'ended':
        snapshot = ensemble.ended({ trackId: body.trackId, revision: body.revision }, by);
        break;
      case 'clear':
        snapshot = ensemble.clear(by);
        break;
      default:
        return res.status(400).json({ error: 'unknown_action', message: '未知的合奏操作。' });
    }
    res.json(snapshot);
  } catch (error) {
    const status = error instanceof EnsembleError ? 400 : 500;
    res.status(status).json({ error: error.code || 'ensemble_failed', message: error.message || '合奏操作失败。' });
  }
});

function formatUrlHost(address, scope = '') {
  let host = String(address || '');
  if (host.startsWith('[')) return host;
  if (!host.includes(':')) return host;
  if (!host.includes('%') && scope !== '' && scope !== null && scope !== undefined) host += `%${scope}`;
  // Brackets are required for IPv6 literals in URLs; percent-encode the zone id
  // (fe80::1%12 becomes [fe80::1%2512]).
  return `[${host.replace(/%/g, '%25')}]`;
}

function isEui64IPv6(address) {
  let value = String(address || '').toLowerCase().split('%')[0];
  if (!value.includes(':')) return false;
  if (value.includes('.')) {
    const last = value.slice(value.lastIndexOf(':') + 1);
    const v4 = last.split('.').map((x) => Number(x));
    if (v4.length !== 4 || v4.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return false;
    value = value.slice(0, value.lastIndexOf(':') + 1) + ((v4[0] << 8) | v4[1]).toString(16) + ':' + ((v4[2] << 8) | v4[3]).toString(16);
  }
  const halves = value.split('::');
  if (halves.length > 2) return false;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0) return false;
  const groups = [...left, ...Array(missing).fill('0'), ...right].map((g) => g.padStart(4, '0'));
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{4}$/.test(g))) return false;
  // EUI-64 interface identifiers embed the MAC as xx:xx:xx:ff:fe:xx:xx:xx.
  return groups.slice(4).join('').slice(6, 10) === 'fffe';
}

function addresses() {
  const out = [];
  for (const [iface, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.internal) continue;
      const v6 = a.family === 'IPv6' || a.family === 6;
      const v4 = a.family === 'IPv4' || a.family === 4;
      if (!v6 && !v4) continue;
      const address = String(a.address || '');
      // Never publish MAC-derived EUI-64 IPv6 addresses (global or link-local).
      if (v6 && isEui64IPv6(address)) continue;
      const scope = v6 ? (a.scopeid || a.scope || '') : '';
      out.push({
        iface,
        address,
        family: v6 ? 'IPv6' : 'IPv4',
        ...(v6 ? { linkLocal: /^fe[89ab]/i.test(address), ...(scope !== '' ? { scope } : {}) } : {}),
        host: formatUrlHost(address, scope),
      });
    }
  }
  return out;
}

function primaryAddress() {
  const all = addresses();
  const v4 = all.filter((a) => a.family === 'IPv4');
  const v6 = all.filter((a) => a.family === 'IPv6' && !a.linkLocal);
  const privateOne = v4.find((a) => /^192\.168\./.test(a.address)) || v4.find((a) => /^10\./.test(a.address)) || v4.find((a) => /^172\.(1[6-9]|2\d|3[01])\./.test(a.address));
  return (privateOne || v4[0] || v6[0] || all[0] || { address: '127.0.0.1' }).address;
}

const sendBuf = (res, buf, mime, maxAge = 3600) => {
  res.setHeader('Content-Type', mime || 'application/octet-stream');
  res.setHeader('Cache-Control', `public, max-age=${maxAge}`);
  res.setHeader('Content-Length', buf.length);
  res.end(buf);
};

app.get('/api/ping', (req, res) => {
  res.json({ service: 'efmd', protocol: 1, name: config.name, version: VERSION, port: actualPort });
});

app.get('/api/info', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    service: 'efmd',
    protocol: 1,
    name: config.name,
    version: VERSION,
    port: actualPort,
    addresses: addresses(),
    primaryAddress: primaryAddress(),
    discoveryPort: DISCOVERY_PORT,
    scheme: secure ? 'https' : 'http',
    secure,
    publicUrl: config.publicUrl || null,
    library: library.library.rootName,
    libraryPath: library.root,
    counts: library.library.counts,
    scannedAt: library.library.scannedAt,
    scan: library.state,
    startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
  });
});

app.get('/api/library', async (req, res) => {
  await library.ensureFresh();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ service: 'efmd', version: VERSION, ...library.libraryIndex(), scan: library.state });
});

app.get('/api/collections/:id', async (req, res) => {
  await library.ensureFresh();
  const collection = library.findCollection(req.params.id);
  if (!collection) return res.status(404).json({ error: 'not_found', message: '没有这个文件夹。' });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ collection: library.publicCollection(collection), scan: library.state });
});

app.get('/api/items/:id', async (req, res) => {
  const found = library.findItem(req.params.id);
  if (!found) return res.status(404).json({ error: 'not_found' });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ item: found.item, collection: { id: found.collection.id, name: found.collection.name } });
});

app.get('/api/lyrics/:id', async (req, res) => {
  const found = library.findItem(req.params.id);
  if (!found) return res.status(404).json({ error: 'not_found' });
  const out = await library.lyricsFor(found.item);
  res.setHeader('Cache-Control', 'no-store');
  res.json(out);
});

// Per-media notes, persisted next to the library config (never inside build output).
const notesFile = path.join(ROOT, 'notes.json');
function readStore() {
  try {
    const raw = JSON.parse(fs.readFileSync(notesFile, 'utf8'));
    const notes = raw && typeof raw.notes === 'object' && raw.notes ? raw.notes : {};
    const folders = raw && typeof raw.folders === 'object' && raw.folders ? raw.folders : {};
    return { notes, folders };
  } catch {
    return { notes: {}, folders: {} };
  }
}
function readNotes() {
  return readStore().notes;
}
let notesWrite = Promise.resolve();
function writeStore(store) {
  notesWrite = notesWrite.then(async () => {
    await fsp.mkdir(path.dirname(notesFile), { recursive: true });
    await fsp.writeFile(notesFile, JSON.stringify({ notes: store.notes, folders: store.folders }, null, 2));
  });
  return notesWrite;
}
app.get('/api/notes', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(readStore());
});
app.put('/api/notes/:id', async (req, res) => {
  const found = library.findItem(req.params.id);
  if (!found) return res.status(404).json({ error: 'not_found' });
  const text = String(req.body?.text ?? '').slice(0, 8000);
  const store = readStore();
  let updatedAt = null;
  if (text.trim()) {
    updatedAt = new Date().toISOString();
    store.notes[found.item.id] = { text, updatedAt };
  } else {
    delete store.notes[found.item.id];
  }
  try {
    await writeStore(store);
  } catch {
    return res.status(500).json({ error: 'write_failed' });
  }
  res.json({ ok: true, id: found.item.id, updatedAt });
});

// Folder-level notes: keyed by collection id, stored next to media notes.
app.put('/api/folder-notes/:id', async (req, res) => {
  const collection = library.findCollection(req.params.id);
  if (!collection) return res.status(404).json({ error: 'collection_not_found' });
  const text = String(req.body?.text ?? '').slice(0, 8000);
  const store = readStore();
  let updatedAt = null;
  if (text.trim()) {
    updatedAt = new Date().toISOString();
    store.folders[collection.id] = { text, updatedAt, name: collection.name };
  } else {
    delete store.folders[collection.id];
  }
  try {
    await writeStore(store);
  } catch {
    return res.status(500).json({ error: 'write_failed' });
  }
  res.json({ ok: true, id: collection.id, updatedAt });
});

app.get('/api/thumb/:id', async (req, res) => {
  const found = library.findItem(req.params.id);
  if (!found) return res.status(404).end();
  const thumb = await library.thumbFor(found.item, req.query.w);
  if (!thumb) return res.status(404).end();
  sendBuf(res, thumb.data, thumb.mime, 86400);
});

app.get('/api/poster/:id', async (req, res) => {
  const found = library.findItem(req.params.id);
  if (!found) return res.status(404).end();
  const frame = ['cover', 'mid', 'tail'].includes(req.query.frame) ? req.query.frame : 'cover';
  const poster = await library.posterFor(found.item, frame, req.query.w);
  if (!poster) return res.status(404).end();
  sendBuf(res, poster.data, poster.mime, 86400);
});

app.get('/api/frames/:id', async (req, res) => {
  const found = library.findItem(req.params.id);
  if (!found) return res.status(404).json({ error: 'not_found' });
  const item = found.item;
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    id: item.id,
    kind: item.kind,
    duration: item.duration,
    width: item.width,
    height: item.height,
    cover: `/api/poster/${item.id}?frame=cover&w=1200`,
    mid: `/api/poster/${item.id}?frame=mid&w=1200`,
    tail: `/api/poster/${item.id}?frame=tail&w=1200`,
  });
});

const artCache = path.join(cacheDir, 'art');
app.get('/api/art/:id', async (req, res) => {
  const found = library.findItem(req.params.id);
  if (!found) return res.status(404).end();
  const key = crypto.createHash('sha1').update(`${found.item.rel}|${found.item.mtime}|v2`).digest('hex');
  const cached = path.join(artCache, `${key}.jpg`);
  try {
    const buf = await fsp.readFile(cached);
    return sendBuf(res, buf, 'image/jpeg', 86400);
  } catch {}
  const art = await library.artFor(found.item);
  if (!art) return res.status(404).end();
  if (art.mime === 'image/jpeg') {
    fsp.writeFile(cached, art.data).catch(() => {});
  }
  sendBuf(res, art.data, art.mime, 86400);
});

const listSharedFiles = async () => {
  const shared = [];
  try {
    const entries = await fsp.readdir(sharedDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const stat = await fsp.stat(path.join(sharedDir, entry.name)).catch(() => null);
      if (stat) shared.push({ name: entry.name, size: stat.size, mtime: stat.mtime.toISOString(), url: '/api/files/download/' + encodeURIComponent(entry.name) });
    }
    shared.sort((a, b) => b.mtime.localeCompare(a.mtime));
  } catch {}
  return shared;
};
const listPackages = () => PACKAGE_FILES.map((entry) => {
  const abs = packagePath(entry.file);
  let stat = null;
  try { stat = abs ? fs.statSync(abs) : null; } catch {}
  return { ...entry, available: Boolean(stat), size: stat?.size || 0, url: '/download/' + encodeURIComponent(entry.file) };
});
const listMedia = () => {
  const media = [];
  for (const collection of library.library.collections) {
    for (const item of collection.items) {
      media.push({
        ...item,
        collectionId: collection.id,
        collectionName: collection.name,
        downloadUrl: '/api/download/' + encodeURIComponent(item.id),
      });
    }
  }
  media.sort((a, b) => String(b.time).localeCompare(String(a.time)));
  return media;
};
const moveFile = async (from, to) => {
  try { await fsp.rename(from, to); }
  catch { await fsp.copyFile(from, to); await fsp.unlink(from); }
};

app.get('/api/files', async (req, res) => {
  const shared = await listSharedFiles();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ shared, packages: listPackages(), sharedDir: path.basename(sharedDir) });
});

app.get('/api/manage', async (req, res) => {
  await library.ensureFresh();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    media: listMedia(),
    collections: library.libraryIndex().collections,
    shared: await listSharedFiles(),
    packages: listPackages(),
    sharedDir: path.basename(sharedDir),
    libraryPath: library.root,
  });
});

app.post('/api/manage/upload', async (req, res) => {
  try {
    let target = library.root;
    const collectionId = String(req.query.collection || '');
    if (collectionId) {
      const collection = library.findCollection(collectionId);
      if (!collection) return res.status(404).json({ error: 'collection_not_found' });
      target = path.resolve(library.root, collection.rel);
    }
    const media = [];
    const shared = [];
    const mediaExt = new Set([...IMAGE_EXT, ...AUDIO_EXT, ...VIDEO_EXT, '.lrc']);
    const bb = Busboy({ headers: req.headers, defParamCharset: 'utf8', limits: { files: 40, fileSize: 2 * 1024 * 1024 * 1024 } });
    const writes = [];
    let failure = null;
    bb.on('file', (field, file, info) => {
      const name = safeName(info.filename);
      const ext = name ? path.extname(name).toLowerCase() : '';
      const isMedia = mediaExt.has(ext);
      const destDir = isMedia ? target : sharedDir;
      const dest = uniquePath(destDir, name || 'file');
      const task = pipeline(file, fs.createWriteStream(dest)).then(async () => {
        if (file.truncated) { await fsp.unlink(dest).catch(() => {}); failure = '文件超过大小限制。'; return; }
        const stat = await fsp.stat(dest);
        const entry = { name: path.basename(dest), size: stat.size, mtime: stat.mtime.toISOString(), kind: isMedia ? 'media' : 'shared' };
        (isMedia ? media : shared).push(entry);
      });
      writes.push(task);
    });
    bb.on('error', (error) => { failure = error.message; });
    bb.on('close', async () => {
      try {
        await Promise.all(writes);
        if (failure) return res.status(400).json({ error: 'upload_failed', message: failure });
        if (media.length) library.scan({ background: true });
        res.json({ ok: true, media, shared });
      } catch (error) {
        res.status(400).json({ error: 'upload_failed', message: error.message });
      }
    });
    req.pipe(bb);
  } catch (error) {
    res.status(400).json({ error: 'upload_failed', message: error.message });
  }
});

app.post('/api/folders', async (req, res) => {
  const rawName = String(req.body?.name || '').trim();
  if (/[\\/]/.test(rawName) || rawName === '.' || rawName === '..') return res.status(400).json({ error: 'bad_name', message: '文件夹名称不能包含路径分隔符。' });
  const name = rawName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/^\.+$/, '').slice(0, 80);
  if (!name || name === '.' || name === '..') return res.status(400).json({ error: 'bad_name', message: '文件夹名称不合法。' });
  let parent = library.root;
  const parentId = String(req.body?.parent || '');
  if (parentId) {
    const collection = library.findCollection(parentId);
    if (!collection) return res.status(404).json({ error: 'parent_not_found', message: '目标文件夹不存在。' });
    parent = path.resolve(library.root, collection.rel);
  }
  const target = path.resolve(parent, name);
  if (target !== library.root && !target.startsWith(library.root + path.sep)) return res.status(400).json({ error: 'bad_target' });
  try {
    await fsp.mkdir(target, { recursive: false });
  } catch (error) {
    if (error.code === 'EEXIST') return res.status(409).json({ error: 'exists', message: '同名文件夹已存在。' });
    return res.status(400).json({ error: 'mkdir_failed', message: error.message });
  }
  await library.scan({ background: false });
  res.json({ ok: true, name, parent: path.relative(library.root, parent).split(path.sep).join('/') });
});

app.post('/api/manage/move', async (req, res) => {
  const name = safeName(req.body?.name);
  const from = path.join(sharedDir, name);
  if (!name || !from.startsWith(sharedDir + path.sep) || !fs.existsSync(from)) return res.status(404).json({ error: 'not_found' });
  const ext = path.extname(name).toLowerCase();
  if (!IMAGE_EXT.has(ext) && !AUDIO_EXT.has(ext) && !VIDEO_EXT.has(ext) && ext !== '.lrc') return res.status(400).json({ error: 'not_media', message: '只有图片、音频、视频和 LRC 可以移入媒体库。' });
  const to = uniquePath(library.root, name);
  try {
    await moveFile(from, to);
    library.scan({ background: true });
    res.json({ ok: true, name: path.basename(to) });
  } catch (error) {
    res.status(400).json({ error: 'move_failed', message: error.message });
  }
});

app.delete('/api/manage/library/:id', async (req, res) => {
  const found = library.findItem(req.params.id);
  if (!found) return res.status(404).json({ error: 'not_found' });
  const abs = library.resolveRel(found.item.rel);
  if (!abs) return res.status(404).json({ error: 'not_found' });
  try {
    await fsp.unlink(abs);
    const lrc = abs.replace(/\.[^.]+$/, '.lrc');
    await fsp.unlink(lrc).catch(() => {});
    library.scan({ background: true });
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: 'delete_failed', message: error.message });
  }
});

app.post('/api/files/upload', async (req, res) => {
  try {
    const files = await collectUpload(req, sharedDir, null);
    res.json({ ok: true, files });
  } catch (error) {
    res.status(400).json({ error: 'upload_failed', message: error.message });
  }
});

app.get('/api/files/download/:name', (req, res) => {
  const name = safeName(req.params.name);
  const abs = path.join(sharedDir, name);
  if (!abs.startsWith(sharedDir + path.sep) || !fs.existsSync(abs)) return res.status(404).end();
  res.download(abs, name);
});

app.delete('/api/files/:name', async (req, res) => {
  const name = safeName(req.params.name);
  const abs = path.join(sharedDir, name);
  if (!abs.startsWith(sharedDir + path.sep)) return res.status(400).end();
  try { await fsp.unlink(abs); res.json({ ok: true }); } catch { res.status(404).json({ error: 'not_found' }); }
});

app.post('/api/upload', async (req, res) => {
  let target = library.root;
  const collectionId = String(req.query.collection || '');
  if (collectionId) {
    const collection = library.findCollection(collectionId);
    if (!collection) return res.status(404).json({ error: 'collection_not_found' });
    target = path.resolve(library.root, collection.rel);
  }
  if (!target.startsWith(path.resolve(library.root))) return res.status(400).json({ error: 'bad_target' });
  try {
    await fsp.mkdir(target, { recursive: true });
    const allowed = new Set([...IMAGE_EXT, ...AUDIO_EXT, ...VIDEO_EXT, '.lrc']);
    const files = await collectUpload(req, target, allowed);
    library.scan({ background: true });
    res.json({ ok: true, files });
  } catch (error) {
    res.status(400).json({ error: 'upload_failed', message: error.message });
  }
});

app.get('/api/download/:id', (req, res) => {
  const found = library.findItem(req.params.id);
  if (!found) return res.status(404).json({ error: 'not_found' });
  const abs = library.resolveRel(found.item.rel);
  if (!abs) return res.status(404).end();
  res.download(abs, found.item.fileName || path.basename(found.item.rel));
});

app.get('/download/:name', (req, res) => {
  const entry = PACKAGE_FILES.find((pkg) => pkg.file === req.params.name);
  if (!entry) return res.status(404).json({ error: 'not_found' });
  const abs = packagePath(entry.file);
  if (!abs) return res.status(404).json({ error: 'not_available', message: '这个包只存在于桌面构建中。' });
  res.download(abs, entry.file);
});

app.get('/api/search', async (req, res) => {
  await library.ensureFresh();
  const q = String(req.query.q || '');
  const results = library.search(q);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ q, results, scan: library.state });
});

app.post('/api/rescan', (req, res) => {
  const state = library.scan({ background: true });
  res.json({ ok: true, scan: state });
});

app.get('/media/:id', (req, res) => {
  const found = library.findItem(req.params.id);
  if (!found) return res.status(404).json({ error: 'not_found' });
  const abs = library.resolveRel(found.item.rel);
  if (!abs) return res.status(404).end();
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('Accept-Ranges', 'bytes');
  res.sendFile(abs, (err) => {
    if (err && !res.headersSent) res.status(err.statusCode || 404).end();
  });
});


// Extension routes sit behind the same auth/rate middleware as the rest of /api.
app.use('/api/ext', extRouter);

// ---------------------------------------------------------------------------
// Public integration API
// ---------------------------------------------------------------------------
app.get('/api/version', (req, res) => {
  res.json({
    service: 'efmd',
    api: 1,
    protocol: 1,
    version: VERSION,
    name: config.name,
    extensions: extensionHost.loaded.map((e) => ({ id: e.id, version: e.version, basePath: e.basePath })),
  });
});

app.get('/api/stats', async (req, res) => {
  await library.ensureFresh();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    library: { name: library.library.name, rootName: library.library.rootName, scannedAt: library.library.scannedAt },
    counts: library.library.counts,
    scan: library.state,
    folders: library.library.collections.map((c) => ({ id: c.id, name: c.name, kind: c.kind, counts: c.counts, updatedAt: c.updatedAt })),
    notes: { items: Object.keys(readStore().notes).length, folders: Object.keys(readStore().folders).length },
  });
});

// Flat item listing for integrations: /api/items?kind=video&collection=<id>&q=&limit=200&offset=0
app.get('/api/items', async (req, res) => {
  await library.ensureFresh();
  const kind = String(req.query.kind || '').trim();
  const collectionId = String(req.query.collection || '').trim();
  const query = String(req.query.q || '').trim().toLowerCase();
  const limit = Math.max(1, Math.min(1000, Number(req.query.limit) || 200));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const rows = [];
  for (const collection of library.library.collections) {
    if (collectionId && collection.id !== collectionId) continue;
    for (const item of collection.items) {
      if (kind && item.kind !== kind) continue;
      if (query && !`${item.name} ${item.fileName} ${item.artist || ''} ${item.album || ''} ${collection.name}`.toLowerCase().includes(query)) continue;
      rows.push({
        id: item.id,
        collection: { id: collection.id, name: collection.name },
        kind: item.kind,
        name: item.name,
        fileName: item.fileName,
        ext: item.ext,
        size: item.size,
        time: item.time,
        duration: item.duration,
        width: item.width,
        height: item.height,
        artist: item.artist,
        album: item.album,
        year: item.year,
        url: `/media/${item.id}`,
        notes: Boolean(readStore().notes[item.id]),
      });
    }
  }
  rows.sort((a, b) => String(b.time).localeCompare(String(a.time)));
  res.setHeader('Cache-Control', 'no-store');
  res.json({ total: rows.length, offset, limit, items: rows.slice(offset, offset + limit) });
});

// ---------------------------------------------------------------------------
// Extension host
// ---------------------------------------------------------------------------
const extensionHost = new ExtensionHost({
  root: ROOT,
  app,
  mount: extRouter,
  library,
  config,
  dataDir: path.join(ROOT, 'data'),
  cacheDir,
  log: console.log,
});
extensionHost.notes = { read: readStore, write: writeStore };
// Loaded asynchronously so the CJS bundle (Android) needs no top-level await.
void extensionHost.load().catch((error) => console.log('extensions: load failed', error.message));

app.get('/api/extensions', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(extensionHost.summary());
});

app.get('/api/openapi.json', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(openApiSpec());
});

const staticOpts = {
  setHeaders(res, filepath) {
    if (/\.(html|js|css)$/i.test(filepath)) res.setHeader('Cache-Control', 'no-cache');
    else res.setHeader('Cache-Control', 'public, max-age=3600');
  },
};
const terminalDist = path.join(ROOT, 'RhineLab', 'dist');
app.use('/rhinelab', express.static(terminalDist, staticOpts));
// Deep links inside the terminal fall back to its own index, not the list app.
app.get(/^\/rhinelab(\/.*)?$/, (req, res, next) => {
  const index = path.join(terminalDist, 'index.html');
  if (!fs.existsSync(index)) return next();
  res.sendFile(index);
});
app.use('/v3', (req, res) => {
  const target = '/rhinelab' + (req.originalUrl.replace(/^\/v3/, '') || '/');
  res.redirect(301, target);
});
app.use(express.static(publicDir, staticOpts));

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (!req.accepts('html')) return next();
  if (req.path.startsWith('/api/') || req.path.startsWith('/media/')) return next();
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.use((req, res) => res.status(404).json({ error: 'not_found' }));

let actualPort = config.port;
let server;
let attempts = 0;
let adminServer = null;
let currentHost = config.host;
let triedIpv4Fallback = false;

function listen(port) {
  try {
    const listenOptions = { port, host: currentHost };
    if (String(currentHost).includes(':')) listenOptions.ipv6Only = false;
    server = secure
      ? https.createServer({ cert: fs.readFileSync(config.tlsCert), key: fs.readFileSync(config.tlsKey) }, app).listen(listenOptions, onListening)
      : app.listen(listenOptions, onListening);
  } catch (error) {
    console.error(`TLS startup failed: ${error.message}`);
    process.exit(1);
  }
  function onListening() {
    // Express / Node may invoke this callback with the error object on
    // EADDRINUSE (address() is null); let the error handler retry instead.
    if (!server || !server.listening || !server.address()) return;
    actualPort = server.address().port;
    const all = addresses();
    const scheme = secure ? 'https' : 'http';
    const discovery = process.env.EFMD_NO_DISCOVERY === '1' ? null : startDiscovery({
      port: actualPort,
      name: config.name,
      version: VERSION,
      getAddresses: () => all.map((a) => a.address),
      scheme,
    });
    if (config.adminPort) {
      adminServer = startAdmin({
        port: config.adminPort,
        security,
        log: console.log,
        plugins: { host: extensionHost, config, root: ROOT },
      });
    }
    const line = '─'.repeat(58);
    console.log(`\n┌${line}┐`);
    console.log(`│ EFMD ARCHIVE  ${String(VERSION).padEnd(42)}│`);
    console.log(`│ 媒体库  ${config.library.slice(-44).padEnd(44)}│`);
    console.log(`│ 本机    ${scheme}://127.0.0.1:${String(actualPort).padEnd(36)}│`);
    if (String(currentHost).includes(':')) console.log(`本机 IPv6 ${scheme}://[::1]:${actualPort}`);
    for (const a of all) console.log(`│ 内网    ${scheme}://${a.host || a.address}:${actualPort}`.padEnd(60) + '│');
    if (config.publicUrl) console.log(`│ 公网    ${String(config.publicUrl).padEnd(48)}│`);
    console.log(`│ 发现    UDP ${DISCOVERY_PORT}  ${'EFMD_DISCOVER_V1'.padEnd(31)}│`);
    console.log(`└${line}┘`);
    console.log(`管理     http://127.0.0.1:${config.adminPort}/`);
    console.log('按 Ctrl+C 停止。\n');
    process.on('SIGINT', () => {
      discovery?.close();
      adminServer?.close();
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 800).unref();
    });
  }
  server.on('error', (e) => {
    if (['EAFNOSUPPORT', 'EADDRNOTAVAIL', 'EINVAL'].includes(e.code) && currentHost === '::' && !triedIpv4Fallback) {
      triedIpv4Fallback = true;
      currentHost = '0.0.0.0';
      console.log(`IPv6 bind unavailable (${e.code}), falling back to IPv4 0.0.0.0`);
      setTimeout(() => listen(port), 120);
    } else if (e.code === 'EADDRINUSE' && attempts < 10) {
      attempts += 1;
      console.log(`port ${port} busy, trying ${port + 1}`);
      setTimeout(() => listen(port + 1), 120);
    } else {
      console.error(e);
      process.exit(1);
    }
  });
}

listen(actualPort);


// Compact OpenAPI description of the stable integration API.
function openApiSpec() {
  const info = { title: 'EFMD Local Archive API', version: String(VERSION), description: '本地媒资库的只读查询、上传与扩展接口。' };
  const json = (schema, description) => ({ description, content: { 'application/json': { schema } } });
  return {
    openapi: '3.0.3',
    info,
    servers: [{ url: '/' }],
    paths: {
      '/api/version': { get: { summary: '服务与 API 版本', responses: { 200: json({ type: 'object' }, '版本信息') } } },
      '/api/ping': { get: { summary: '发现服务', responses: { 200: json({ type: 'object' }, '服务信息') } } },
      '/api/stats': { get: { summary: '库统计与扫描状态', responses: { 200: json({ type: 'object' }, '统计') } } },
      '/api/library': { get: { summary: '文件夹概览', responses: { 200: json({ type: 'object' }, '文件夹列表') } } },
      '/api/collections/{id}': {
        get: {
          summary: '单个文件夹及条目',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: json({ type: 'object' }, '文件夹') },
        },
      },
      '/api/items': {
        get: {
          summary: '扁平媒体列表',
          parameters: [
            { name: 'kind', in: 'query', schema: { type: 'string', enum: ['image', 'audio', 'video'] } },
            { name: 'collection', in: 'query', schema: { type: 'string' } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 200 } },
            { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } },
          ],
          responses: { 200: json({ type: 'object' }, '条目列表') },
        },
      },
      '/api/notes': { get: { summary: '全部媒体与文件夹笔记', responses: { 200: json({ type: 'object' }, '笔记') } } },
      '/api/notes/{id}': {
        put: {
          summary: '写入媒体笔记',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { text: { type: 'string' } } } } } },
          responses: { 200: json({ type: 'object' }, '保存结果') },
        },
      },
      '/api/folder-notes/{id}': {
        put: {
          summary: '写入文件夹笔记',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { text: { type: 'string' } } } } } },
          responses: { 200: json({ type: 'object' }, '保存结果') },
        },
      },
      '/media/{id}': {
        get: {
          summary: '原始媒体（支持 Range）',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: '文件流' }, 206: { description: '分段内容' } },
        },
      },
      '/api/thumb/{id}': { get: { summary: '图片缩略图', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }, { name: 'w', in: 'query', schema: { type: 'integer' } }], responses: { 200: { description: '图片' } } } },
      '/api/poster/{id}': { get: { summary: '视频封面帧', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }, { name: 'frame', in: 'query', schema: { type: 'string', enum: ['cover', 'mid', 'tail'] } }], responses: { 200: { description: '图片' } } } },
      '/api/lyrics/{id}': { get: { summary: '同名 LRC 歌词', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: json({ type: 'object' }, '歌词') } } },
      '/api/search': { get: { summary: '搜索', parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }], responses: { 200: json({ type: 'object' }, '结果') } } },
      '/api/rescan': { post: { summary: '触发重新扫描', responses: { 200: json({ type: 'object' }, '扫描状态') } } },
      '/api/upload': { post: { summary: '上传到媒体库（multipart）', parameters: [{ name: 'collection', in: 'query', schema: { type: 'string' } }], responses: { 200: json({ type: 'object' }, '上传结果') } } },
      '/api/extensions': { get: { summary: '已加载扩展', responses: { 200: json({ type: 'object' }, '扩展列表') } } },
    },
  };
}
