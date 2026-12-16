import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { parseFile } from 'music-metadata';
import { spawnSync } from 'node:child_process';
import exifr from 'exifr';

export const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.bmp', '.tif', '.tiff', '.heic', '.heif']);
export const AUDIO_EXT = new Set(['.mp3', '.flac', '.m4a', '.aac', '.ogg', '.opus', '.wav', '.wma', '.aiff', '.aif']);
export const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.m4v', '.mkv', '.avi', '.mpg', '.mpeg', '.ogv', '.3gp']);
const SKIP_DIRS = new Set(['node_modules', '.git', '.cache', '$RECYCLE.BIN', 'System Volume Information', '@eaDir', '#recycle']);

const META_VERSION = 3;
const NO_SHARP = process.env.EFMD_NO_SHARP === '1';
const MIME_BY_EXT = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo', '.mpg': 'video/mpeg', '.mpeg': 'video/mpeg', '.ogv': 'video/ogg', '.3gp': 'video/3gpp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.bmp': 'image/bmp', '.tif': 'image/tiff', '.tiff': 'image/tiff', '.heic': 'image/heic', '.heif': 'image/heif' };
const mimeForPath = (file) => MIME_BY_EXT[path.extname(file).toLowerCase()] || 'application/octet-stream';

const enc = (rel) => {
  if (!rel) return 'root';
  return Buffer.from(rel, 'utf8').toString('base64url');
};

const dec = (id) => {
  if (id === 'root') return '';
  try {
    const out = Buffer.from(id, 'base64url').toString('utf8');
    if (out.includes('\0')) return null;
    return out.replaceAll('\\', '/');
  } catch {
    return null;
  }
};

export const itemId = enc;

const safeStat = async (abs) => {
  try {
    return await fsp.stat(abs);
  } catch {
    return null;
  }
};

const naturalCompare = (a, b) => a.localeCompare(b, 'zh-CN', { numeric: true, sensitivity: 'base' });

const stripExt = (name) => name.replace(/\.[^.]+$/, '');
const cleanTitle = (name) => stripExt(name).replace(/^\d{1,3}[\s._-]+/, '').trim() || stripExt(name);

const LRC_NAMES = new Set(['.lrc', '.txt']);

function findSiblingLrc(absFile, folderEntries) {
  const base = stripExt(path.basename(absFile)).toLowerCase();
  const names = folderEntries
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.lrc'))
    .map((e) => e.name);
  const hit = names.find((n) => stripExt(n).toLowerCase() === base);
  return hit || null;
}

function findFolderCover(absDir, entries, baseName) {
  const images = entries.filter((e) => e.isFile() && IMAGE_EXT.has(path.extname(e.name).toLowerCase()));
  const base = baseName.toLowerCase();
  const same = images.find((e) => stripExt(e.name).toLowerCase() === base);
  if (same) return path.join(absDir, same.name);
  const preferred = images.find((e) => /^(cover|folder|front|album|artwork)$/i.test(stripExt(e.name)));
  if (preferred) return path.join(absDir, preferred.name);
  return null;
}

function readDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

const FFMPEG_BIN = (() => {
  const candidates = [
    process.env.EFMD_FFMPEG,
    path.resolve(process.cwd(), 'node_modules', 'ffmpeg-static', 'ffmpeg.exe'),
    path.resolve(process.cwd(), 'node_modules', 'ffmpeg-static', 'ffmpeg'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    try { if (fs.existsSync(candidate)) return candidate; } catch {}
  }
  return null;
})();

function probeVideo(abs) {
  const out = { width: null, height: null, duration: null, codec: null };
  if (!FFMPEG_BIN) return out;
  const run = spawnSync(FFMPEG_BIN, ['-hide_banner', '-i', abs], { encoding: 'utf8', timeout: 20000 });
  const text = `${run.stderr || ''}\n${run.stdout || ''}`;
  const dur = text.match(/Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
  if (dur) out.duration = Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]);
  const video = text.match(/Video:\s*([^\n]*)/);
  if (video) {
    const size = video[1].match(/(\d{2,5})x(\d{2,5})/);
    if (size) {
      out.width = Number(size[1]);
      out.height = Number(size[2]);
    }
    const codec = video[1].match(/Video:\s*([A-Za-z0-9_]+)/);
    if (codec) out.codec = codec[1];
  }
  return out;
}

async function parseVideoMeta(abs) {
  const meta = { ...probeVideo(abs), takenAt: null };
  return meta;
}

async function parseImageMeta(abs) {
  const out = { width: null, height: null, takenAt: null };
  try {
    const md = await sharp(abs).metadata();
    out.width = md.width || null;
    out.height = md.height || null;
    if (md.orientation >= 5 && md.orientation <= 8) {
      [out.width, out.height] = [out.height, out.width];
    }
  } catch {}
  const ext = path.extname(abs).toLowerCase();
  if (['.jpg', '.jpeg', '.tif', '.tiff', '.heic', '.heif', '.avif'].includes(ext)) {
    try {
      const ex = await exifr.parse(abs, {
        pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate'],
        translateValues: true,
      });
      out.takenAt = readDate(ex?.DateTimeOriginal) || readDate(ex?.CreateDate) || readDate(ex?.ModifyDate);
    } catch {}
  }
  return out;
}

async function parseAudioMeta(abs) {
  const out = {
    title: null,
    artist: null,
    album: null,
    albumArtist: null,
    year: null,
    duration: null,
    trackNo: null,
    hasArt: false,
    codec: null,
  };
  try {
    const md = await parseFile(abs, { duration: true, skipCovers: false });
    const c = md.common || {};
    out.title = c.title?.trim() || null;
    out.artist = c.artist?.trim() || null;
    out.albumArtist = c.albumartist?.trim() || null;
    out.album = c.album?.trim() || null;
    out.year = c.year || null;
    out.duration = Number.isFinite(md.format?.duration) ? md.format.duration : null;
    out.trackNo = c.track?.no ?? null;
    out.hasArt = Boolean(c.picture?.length);
    out.codec = md.format?.codec || null;
  } catch {}
  return out;
}

function walkFiles(dir, out, depth = 0) {
  if (depth > 12) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) {
      walkFiles(abs, out, depth + 1);
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase();
      if (IMAGE_EXT.has(ext) || AUDIO_EXT.has(ext) || VIDEO_EXT.has(ext)) out.push(abs);
    }
  }
}

export class MediaLibrary {
  constructor({ root, cacheDir, log = console.log }) {
    this.root = path.resolve(root);
    this.cacheDir = path.resolve(cacheDir);
    this.log = log;
    this.cacheFile = path.join(this.cacheDir, 'index.json');
    this.thumbDir = path.join(this.cacheDir, 'thumbs');
    this.artDir = path.join(this.cacheDir, 'art');
    this.posterDir = path.join(this.cacheDir, 'posters');
    this.meta = new Map();
    this.folderCovers = new Map();
    this.itemIndex = new Map();
    this.library = {
      name: '',
      rootName: path.basename(this.root),
      scannedAt: null,
      collections: [],
      counts: { collections: 0, images: 0, tracks: 0, videos: 0, items: 0, bytes: 0 },
    };
    this.state = {
      scanning: false,
      phase: 'idle',
      done: 0,
      total: 0,
      startedAt: null,
      finishedAt: null,
      error: null,
    };
    this.ready = this.#loadCache().then(() => {
      this.scan({ background: true });
    });
  }

  async #loadCache() {
    await fsp.mkdir(this.thumbDir, { recursive: true });
    await fsp.mkdir(this.artDir, { recursive: true });
    try {
      const raw = JSON.parse(await fsp.readFile(this.cacheFile, 'utf8'));
      if (raw?.version !== META_VERSION || !raw.items) return;
      for (const [rel, entry] of Object.entries(raw.items)) {
        if (entry && entry.meta) this.meta.set(rel, entry);
      }
    } catch {}
  }

  async #saveCache(liveRels) {
    const items = {};
    for (const [rel, entry] of this.meta) {
      if (liveRels.has(rel)) items[rel] = entry;
    }
    const payload = JSON.stringify({ version: META_VERSION, savedAt: new Date().toISOString(), items });
    const tmp = `${this.cacheFile}.tmp`;
    try {
      await fsp.writeFile(tmp, payload);
      await fsp.rename(tmp, this.cacheFile);
    } catch (e) {
      this.log(`cache write failed: ${e.message}`);
    }
  }

  on(event, handler) {
    if (!this.listeners) this.listeners = new Map();
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(handler);
    return () => this.listeners.get(event)?.delete(handler);
  }

  emit(event, payload) {
    const handlers = this.listeners?.get(event);
    if (!handlers) return;
    for (const handler of handlers) {
      try {
        handler(payload);
      } catch (error) {
        this.log(`listener ${event} failed: ${error.message}`);
      }
    }
  }

  scan({ background = true } = {}) {
    if (this.state.scanning) return this.state;
    this.emit('scan:start', { startedAt: new Date().toISOString() });
    this.state = {
      scanning: true,
      phase: 'collect',
      done: 0,
      total: 0,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      error: null,
    };
    const run = this.#scan().catch((e) => {
      this.state.error = e.message;
      this.log(`scan failed: ${e.stack || e.message}`);
    });
    this.scanPromise = run;
    run.then(
      () => this.emit('scan:done', { counts: this.library.counts, state: this.state }),
      () => this.emit('scan:error', { state: this.state }),
    );
    if (!background) return run;
    return this.state;
  }

  async #scan() {
    const rootStat = await safeStat(this.root);
    if (!rootStat?.isDirectory()) {
      this.state.scanning = false;
      this.state.phase = 'missing';
      this.state.error = `媒体库目录不存在：${this.root}`;
      return;
    }

    const started = Date.now();
    const top = await fsp.readdir(this.root, { withFileTypes: true });
    const dirs = top
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name))
      .map((e) => e.name)
      .sort(naturalCompare);
    const rootFiles = top
      .filter((e) => e.isFile() && (IMAGE_EXT.has(path.extname(e.name).toLowerCase()) || AUDIO_EXT.has(path.extname(e.name).toLowerCase()) || VIDEO_EXT.has(path.extname(e.name).toLowerCase())))
      .map((e) => e.name)
      .sort(naturalCompare);

    const groups = [];
    for (const name of dirs) {
      const abs = path.join(this.root, name);
      const files = [];
      walkFiles(abs, files);
      groups.push({ rel: name, name, abs, files });
    }
    if (rootFiles.length) {
      groups.push({ rel: '', name: '未分组', abs: this.root, files: rootFiles.map((n) => path.join(this.root, n)) });
    }

    const all = groups.flatMap((g) => g.files);
    this.state.total = all.length;
    this.state.phase = 'read';
    const liveRels = new Set();
    const parsed = new Map();
    const dirEntries = new Map();
    this.folderCovers.clear();
    let done = 0;

    const entriesFor = async (dir) => {
      if (dirEntries.has(dir)) return dirEntries.get(dir);
      const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
      dirEntries.set(dir, entries);
      return entries;
    };

    const worker = async (abs) => {
      const rel = path.relative(this.root, abs).split(path.sep).join('/');
      liveRels.add(rel);
      const st = await safeStat(abs);
      if (!st) return;
      const ext = path.extname(abs).toLowerCase();
      const kind = IMAGE_EXT.has(ext) ? 'image' : AUDIO_EXT.has(ext) ? 'audio' : 'video';
      const cached = this.meta.get(rel);
      let meta;
      if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size && cached.meta?.kind === kind) {
        meta = cached.meta;
      } else if (kind === 'image') {
        const im = await parseImageMeta(abs);
        meta = { kind, ...im };
      } else if (kind === 'video') {
        const vm = await parseVideoMeta(abs);
        meta = { kind, ...vm };
      } else {
        const am = await parseAudioMeta(abs);
        meta = { kind, ...am };
      }
      const dir = path.dirname(abs);
      const entries = await entriesFor(dir);
      const lrc = kind === 'audio' ? findSiblingLrc(abs, entries) : null;
      const displayName = path.basename(abs);
      const title = kind === 'audio' ? meta.title || cleanTitle(displayName) : stripExt(displayName);
      const time = meta.takenAt || new Date(st.mtimeMs).toISOString();
      const item = {
        id: enc(rel),
        rel,
        kind,
        ext,
        fileName: displayName,
        name: title,
        size: st.size,
        mtime: new Date(st.mtimeMs).toISOString(),
        time,
        width: meta.width || null,
        height: meta.height || null,
        duration: meta.duration || null,
        artist: meta.artist || meta.albumArtist || null,
        album: meta.album || null,
        year: meta.year || null,
        trackNo: meta.trackNo ?? null,
        hasArt: Boolean(meta.hasArt),
        hasLyrics: Boolean(lrc),
        codec: meta.codec || null,
      };
      if (kind === 'audio') {
        const coverAbs = findFolderCover(dir, entries, stripExt(displayName));
        if (coverAbs) {
          const coverRel = path.relative(this.root, coverAbs).split(path.sep).join('/');
          item.artRel = coverRel;
          this.folderCovers.set(rel, coverRel);
        }
      }
      this.meta.set(rel, { mtimeMs: st.mtimeMs, size: st.size, meta });
      parsed.set(rel, item);
      done += 1;
      this.state.done = done;
    };

    const limit = 6;
    let cursor = 0;
    const runners = Array.from({ length: Math.min(limit, all.length) }, async () => {
      while (cursor < all.length) {
        const idx = cursor++;
        try {
          await worker(all[idx]);
        } catch (e) {
          this.log(`skip ${all[idx]}: ${e.message}`);
        }
      }
    });
    await Promise.all(runners);

    this.state.phase = 'build';
    const collections = [];
    for (const group of groups) {
      const rawItems = group.files.map((abs) => {
        const rel = path.relative(this.root, abs).split(path.sep).join('/');
        return parsed.get(rel);
      }).filter(Boolean);
      const hasAudio = rawItems.some((i) => i.kind === 'audio');
      const items = hasAudio
        ? rawItems.filter((i) => !(i.kind === 'image' && /^(cover|folder|front|album|artwork)([-_. ]|$)/i.test(i.fileName)))
        : rawItems;
      const empty = items.length === 0;
      items.sort((a, b) => {
        const t = new Date(b.time) - new Date(a.time);
        return t || naturalCompare(a.fileName, b.fileName);
      });
      const imageItems = items.filter((i) => i.kind === 'image');
      const audioItems = items.filter((i) => i.kind === 'audio');
      const videoItems = items.filter((i) => i.kind === 'video');
      const kindCount = [imageItems.length, audioItems.length, videoItems.length].filter(Boolean).length;
      const kind = empty ? 'empty' : kindCount > 1 ? 'mixed' : imageItems.length ? 'image' : videoItems.length ? 'video' : 'music';
      const times = items.map((i) => new Date(i.time).getTime()).filter(Number.isFinite);
      const dirStat = empty ? await safeStat(group.abs) : null;
      let cover = null;
      let coverType = null;
      if (imageItems.length) {
        cover = imageItems[0].id;
        coverType = 'thumb';
      } else {
        const withArt = audioItems.find((i) => i.hasArt || i.artRel);
        if (withArt) {
          cover = withArt.id;
          coverType = 'art';
        }
      }
      const preview = items.slice(0, 4).map((i) => ({
        id: i.id,
        kind: i.kind,
        name: i.name,
        thumb:
          i.kind === 'image'
            ? `/api/thumb/${i.id}?w=420`
            : i.kind === 'video'
              ? `/api/poster/${i.id}?frame=cover&w=420`
              : i.hasArt || i.artRel
                ? `/api/art/${i.id}?w=420`
                : null,
        time: i.time,
      }));
      collections.push({
        id: enc(group.rel),
        rel: group.rel,
        name: group.name,
        kind,
        counts: {
          total: items.length,
          images: imageItems.length,
          tracks: audioItems.length,
          videos: videoItems.length,
        },
        bytes: items.reduce((s, i) => s + i.size, 0),
        updatedAt: empty ? (dirStat?.mtime || new Date()).toISOString() : new Date(Math.max(...times)).toISOString(),
        startedAt: empty ? (dirStat?.mtime || new Date()).toISOString() : new Date(Math.min(...times)).toISOString(),
        cover,
        coverType,
        coverUrl: cover ? (coverType === 'thumb' ? `/api/thumb/${cover}?w=960` : `/api/art/${cover}?w=960`) : null,
        preview,
        items,
      });
    }

    const counts = {
      collections: collections.length,
      images: collections.reduce((s, c) => s + c.counts.images, 0),
      tracks: collections.reduce((s, c) => s + c.counts.tracks, 0),
      videos: collections.reduce((s, c) => s + c.counts.videos, 0),
      items: collections.reduce((s, c) => s + c.counts.total, 0),
      bytes: collections.reduce((s, c) => s + c.bytes, 0),
    };
    this.library = {
      name: path.basename(this.root),
      rootName: path.basename(this.root),
      scannedAt: new Date().toISOString(),
      collections,
      counts,
    };
    this.itemIndex = new Map();
    for (const collection of collections) {
      for (const item of collection.items) {
        this.itemIndex.set(item.id, { item, collection });
      }
    }
    await this.#saveCache(liveRels);
    this.state.scanning = false;
    this.state.phase = 'idle';
    this.state.finishedAt = new Date().toISOString();
    this.lastScanMs = Date.now() - started;
    this.log(`scan: ${counts.collections} folders, ${counts.images} images, ${counts.tracks} tracks in ${this.lastScanMs}ms`);
  }

  async ensureFresh(maxAgeMs = 5 * 60_000) {
    await this.ready.catch(() => {});
    if (!this.state.scanning && (!this.library.scannedAt || Date.now() - new Date(this.library.scannedAt).getTime() > maxAgeMs)) {
      this.scan({ background: true });
    }
  }

  libraryIndex() {
    return {
      name: this.library.name,
      rootName: this.library.rootName,
      scannedAt: this.library.scannedAt,
      counts: this.library.counts,
      scan: this.state,
      collections: this.library.collections.map((c) => ({
        id: c.id,
        rel: c.rel,
        name: c.name,
        kind: c.kind,
        counts: c.counts,
        bytes: c.bytes,
        updatedAt: c.updatedAt,
        startedAt: c.startedAt,
        cover: c.cover,
        coverUrl: c.coverUrl,
        preview: c.preview,
      })),
    };
  }

  findCollection(id) {
    return this.library.collections.find((c) => c.id === id) || null;
  }

  publicCollection(collection) {
    if (!collection) return null;
    return {
      ...collection,
      items: collection.items.map((i) => ({
        ...i,
        thumb: i.kind === 'image' ? `/api/thumb/${i.id}?w=720` : null,
        art: i.kind === 'audio' && (i.hasArt || i.artRel) ? `/api/art/${i.id}?w=720` : null,
      })),
    };
  }

  findItem(id) {
    return this.itemIndex.get(id) || null;
  }

  resolveRel(rel) {
    if (!rel) return null;
    const abs = path.resolve(this.root, rel);
    const prefix = this.root.endsWith(path.sep) ? this.root : this.root + path.sep;
    if (!abs.startsWith(prefix)) return null;
    return abs;
  }

  async lyricsFor(item) {
    const abs = this.resolveRel(item.rel);
    if (!abs) return { found: false, raw: '' };
    const dir = path.dirname(abs);
    const base = stripExt(path.basename(abs)).toLowerCase();
    let names = [];
    try {
      names = (await fsp.readdir(dir)).filter((n) => n.toLowerCase().endsWith('.lrc'));
    } catch {}
    const hit = names.find((n) => stripExt(n).toLowerCase() === base);
    if (!hit) return { found: false, raw: '' };
    let buf;
    try {
      buf = await fsp.readFile(path.join(dir, hit));
    } catch {
      return { found: false, raw: '' };
    }
    let raw = '';
    try {
      if (buf[0] === 0xff && buf[1] === 0xfe) raw = new TextDecoder('utf-16le').decode(buf);
      else if (buf[0] === 0xfe && buf[1] === 0xff) raw = new TextDecoder('utf-16be').decode(buf);
      else {
        try {
          raw = new TextDecoder('utf-8', { fatal: true }).decode(buf);
        } catch {
          raw = new TextDecoder('gb18030').decode(buf);
        }
      }
    } catch {
      raw = buf.toString('utf8');
    }
    raw = raw.replace(/^\uFEFF/, '');
    return { found: true, raw, file: hit };
  }

  async embeddedArt(item) {
    const abs = this.resolveRel(item.rel);
    if (!abs) return null;
    try {
      const md = await parseFile(abs, { duration: false, skipCovers: false });
      const pic = md.common?.picture?.[0];
      if (!pic) return null;
      return { data: Buffer.from(pic.data), mime: pic.format || 'image/jpeg' };
    } catch {
      return null;
    }
  }

  async artFor(item) {
    if (!item) return null;
    if (NO_SHARP) {
      if (item.kind === 'audio') {
        const embedded = await this.embeddedArt(item);
        if (embedded) return { data: embedded.data, mime: embedded.mime };
        const artRel = item.artRel || this.folderCovers.get(item.rel);
        if (artRel) {
          const artAbs = this.resolveRel(artRel);
          if (artAbs) {
            try { return { data: await fsp.readFile(artAbs), mime: mimeForPath(artAbs) }; } catch {}
          }
        }
        return null;
      }
      if (item.kind === 'image') {
        const abs = this.resolveRel(item.rel);
        if (!abs) return null;
        try { return { data: await fsp.readFile(abs), mime: mimeForPath(abs) }; } catch {}
      }
      return null;
    }
    if (item.kind === 'audio') {
      const embedded = await this.embeddedArt(item);
      if (embedded) {
        try {
          const buf = await sharp(embedded.data).rotate().resize({ width: 900, height: 900, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
          return { data: buf, mime: 'image/jpeg' };
        } catch {
          return { data: embedded.data, mime: embedded.mime };
        }
      }
      const artRel = item.artRel || this.folderCovers.get(item.rel);
      if (artRel) {
        const artAbs = this.resolveRel(artRel);
        if (artAbs) {
          try {
            const buf = await sharp(artAbs).rotate().resize({ width: 900, height: 900, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
            return { data: buf, mime: 'image/jpeg' };
          } catch {}
        }
      }
      return null;
    }
    if (item.kind === 'image') {
      const abs = this.resolveRel(item.rel);
      if (!abs) return null;
      try {
        const buf = await sharp(abs).rotate().resize({ width: 900, height: 900, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
        return { data: buf, mime: 'image/jpeg' };
      } catch {}
    }
    return null;
  }

  async thumbFor(item, width = 720) {
    if (item?.kind === 'video') return this.posterFor(item, 'cover', width);
    const abs = this.resolveRel(item?.rel);
    if (!abs || item.kind !== 'image') return null;
    const w = Math.max(120, Math.min(1600, Number(width) || 720));
    const st = await safeStat(abs);
    if (!st) return null;
    if (NO_SHARP) {
      try { return { data: await fsp.readFile(abs), mime: mimeForPath(abs) }; } catch { return null; }
    }
    const key = crypto.createHash('sha1').update(`${item.rel}|${st.mtimeMs}|${w}|v2`).digest('hex');
    const file = path.join(this.thumbDir, `${key}.webp`);
    try {
      return { data: await fsp.readFile(file), mime: 'image/webp' };
    } catch {}
    try {
      const data = await sharp(abs)
        .rotate()
        .resize({ width: w, height: Math.round(w * 1.6), fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80, effort: 4 })
        .toBuffer();
      await fsp.writeFile(file, data);
      return { data, mime: 'image/webp' };
    } catch {
      return null;
    }
  }

  async posterFor(item, frame = 'cover', width = 720) {
    if (!FFMPEG_BIN || item?.kind !== 'video') return null;
    const abs = this.resolveRel(item?.rel);
    if (!abs) return null;
    const st = await safeStat(abs);
    if (!st) return null;
    const w = Math.max(160, Math.min(1600, Number(width) || 720));
    const key = crypto.createHash('sha1').update(`${item.rel}|${st.mtimeMs}|${frame}|${w}|v1`).digest('hex');
    const file = path.join(this.posterDir, `${key}.jpg`);
    try {
      return { data: await fsp.readFile(file), mime: 'image/jpeg' };
    } catch {}
    const total = Number(item.duration) || 0;
    const at =
      frame === 'tail'
        ? Math.max(0, total - Math.min(0.5, total * 0.05))
        : frame === 'mid'
          ? Math.max(0, total * 0.5)
          : Math.min(0.3, total * 0.05);
    try {
      await fsp.mkdir(this.posterDir, { recursive: true });
      const run = spawnSync(
        FFMPEG_BIN,
        ['-hide_banner', '-loglevel', 'error', '-ss', String(at), '-i', abs, '-frames:v', '1', '-vf', `scale=${w}:-2`, '-q:v', '4', '-y', file],
        { timeout: 30000 },
      );
      if (run.status !== 0) return null;
      return { data: await fsp.readFile(file), mime: 'image/jpeg' };
    } catch {
      return null;
    }
  }

  compactLibrary() {
    return {
      name: this.library.name,
      rootName: this.library.rootName,
      scannedAt: this.library.scannedAt,
      counts: this.library.counts,
      scan: this.state,
      collections: this.library.collections.map((c) => ({
        id: c.id,
        rel: c.rel,
        name: c.name,
        kind: c.kind,
        counts: c.counts,
        bytes: c.bytes,
        updatedAt: c.updatedAt,
        startedAt: c.startedAt,
        cover: c.cover,
        coverUrl: c.coverUrl,
        preview: c.preview,
        items: c.items.map((i) => ({
          id: i.id,
          kind: i.kind,
          name: i.name,
          time: i.time,
          mtime: i.mtime,
          duration: i.duration,
          artist: i.artist,
          album: i.album,
          year: i.year,
          width: i.width,
          height: i.height,
          hasArt: i.hasArt,
          hasLyrics: i.hasLyrics,
          thumb: i.kind === 'image' ? `/api/thumb/${i.id}?w=720` : null,
          art: i.hasArt || i.artRel ? `/api/art/${i.id}?w=720` : null,
        })),
      })),
    };
  }

  search(q) {
    const needle = String(q || '').trim().toLocaleLowerCase('zh-CN');
    if (!needle) return [];
    const out = [];
    for (const c of this.library.collections) {
      for (const i of c.items) {
        const hay = `${i.name} ${i.fileName} ${i.artist || ''} ${i.album || ''} ${c.name}`.toLocaleLowerCase('zh-CN');
        if (hay.includes(needle)) {
          out.push({
            id: i.id,
            collectionId: c.id,
            collectionName: c.name,
            kind: i.kind,
            name: i.name,
            fileName: i.fileName,
            artist: i.artist,
            time: i.time,
            duration: i.duration,
            width: i.width,
            height: i.height,
            thumb: i.kind === 'image' ? `/api/thumb/${i.id}?w=420` : null,
            art: i.kind === 'audio' && (i.hasArt || i.artRel) ? `/api/art/${i.id}?w=420` : null,
          });
        }
        if (out.length >= 80) return out;
      }
    }
    return out;
  }
}

export { dec as decodeId };
