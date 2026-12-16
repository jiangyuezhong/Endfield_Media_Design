/**
 * NetEase Cloud Music bridge.
 *
 * Config (config.json):
 *   "netease": { "folder": "网易云", "cookie": "", "timeoutMs": 30000 }
 *
 * Routes under /api/ext/netease:
 *   GET  /status                 search endpoint reachability
 *   GET  /search?q=&limit=       song search
 *   GET  /lyric?id=              LRC + translation
 *   GET  /resolve?id=            final mp3 URL (null when unavailable)
 *   GET  /stream/:id             range-capable audio proxy for preview
 *   POST /download               download into the library (+ .lrc, ID3 tags)
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import qrcode from 'qrcode-generator';
import { weapi } from './lib/netease-crypto.mjs';

const DEFAULTS = { folder: '网易云', cookie: '', timeoutMs: 30000, level: 'exhigh' };
const LEVELS = new Set(['standard', 'higher', 'exhigh', 'lossless']);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36';
const REFERER = 'https://music.163.com/';
const BASE = 'https://music.163.com';

export default {
  id: 'netease',
  name: 'NetEase Cloud Music',
  version: '1.0.0',
  description: '搜索网易云音乐，扫码登录后按账号权限试听/下载，归档进媒体库（含歌词与 ID3 标签）。',
  ui: { label: '网易云音乐', panel: 'netease', hint: '搜索 / 扫码登录 / 试听 / 下载入库' },
  config: {
    key: 'netease',
    title: 'NetEase Cloud Music',
    fields: [
      { key: 'folder', label: '默认保存文件夹', type: 'text', placeholder: '网易云' },
      { key: 'cookie', label: 'MUSIC_U Cookie（登录后从浏览器复制）', type: 'password' },
      { key: 'level', label: '音质等级（standard/higher/exhigh/lossless）', type: 'text', placeholder: 'exhigh' },
      { key: 'timeoutMs', label: '超时（毫秒）', type: 'number', placeholder: '30000' },
    ],
  },

  setup(ctx) {
    const cfg = () => ({
      ...DEFAULTS,
      ...(ctx.config && ctx.config.netease ? ctx.config.netease : {}),
      ...(process.env.EFMD_NETEASE ? { cookie: process.env.EFMD_NETEASE } : {}),
    });

    const headers = () => {
      const out = { 'User-Agent': UA, Referer: REFERER };
      const cookie = String(cfg().cookie || '').trim();
      out.Cookie = cookie ? `os=pc; appver=2.10.6; ${cookie}` : 'os=pc; appver=2.10.6';
      return out;
    };

    const parseCookies = (text) => {
      const map = {};
      String(text || '')
        .split(';')
        .forEach((part) => {
          const index = part.indexOf('=');
          if (index > 0) map[part.slice(0, index).trim()] = part.slice(index + 1).trim();
        });
      return map;
    };

    const absorbCookies = (response) => {
      let list = [];
      if (typeof response.headers.getSetCookie === 'function') list = response.headers.getSetCookie();
      else {
        const raw = response.headers.get('set-cookie');
        if (raw) list = [raw];
      }
      if (!list.length) return false;
      const map = parseCookies(String(cfg().cookie || ''));
      let changed = false;
      for (const item of list) {
        const first = String(item).split(';')[0];
        const index = first.indexOf('=');
        if (index <= 0) continue;
        const key = first.slice(0, index).trim();
        const value = first.slice(index + 1).trim();
        if (!key) continue;
        map[key] = value;
        changed = true;
      }
      if (changed) persistCookies(map);
      return changed;
    };

    const persistCookies = (map) => {
      const text = Object.entries(map)
        .filter(([, value]) => value)
        .map(([key, value]) => `${key}=${value}`)
        .join('; ');
      const file = (() => {
        try {
          return JSON.parse(fs.readFileSync(ctx.configPath, 'utf8'));
        } catch {
          return {};
        }
      })();
      file.netease = { ...(file.netease || {}), cookie: text };
      try {
        fs.writeFileSync(ctx.configPath, JSON.stringify(file, null, 2) + '\n', 'utf8');
      } catch {}
      if (ctx.config) ctx.config.netease = { ...(ctx.config.netease || {}), cookie: text };
    };

    // Only an account cookie can unlock VIP/high bitrate; tracking cookies (NMTID) do not count.
    const hasCookie = () => /(?:^|;)\s*MUSIC_[AU]=/.test(String(cfg().cookie || ''));

    const weapiPost = async (pathname, payload) => {
      const form = new URLSearchParams(weapi(payload));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.max(cfg().timeoutMs, 15000));
      try {
        const response = await fetch(`${BASE}/weapi/${pathname}?csrf_token=`, {
          method: 'POST',
          headers: { ...headers(), 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
          redirect: 'manual',
          signal: controller.signal,
        });
        absorbCookies(response);
        const text = await response.text();
        try {
          return JSON.parse(text || '{}');
        } catch {
          return {};
        }
      } finally {
        clearTimeout(timer);
      }
    };

    const api = async (pathname, timeoutMs = cfg().timeoutMs) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(`${BASE}${pathname}`, { headers: headers(), signal: controller.signal });
        const text = await response.text();
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return JSON.parse(text);
      } finally {
        clearTimeout(timer);
      }
    };

    const folderName = (input) => {
      const raw = String(input || cfg().folder || DEFAULTS.folder).trim() || DEFAULTS.folder;
      return raw.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').slice(0, 48);
    };

    const cleanName = (value, fallback) => {
      const text = String(value || fallback || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
      return text.slice(0, 90) || fallback;
    };

    const outerUrl = (id) => `${BASE}/song/media/outer/url?id=${encodeURIComponent(id)}.mp3`;

    const normalizeLevel = (value) => {
      const level = String(value || cfg().level || 'exhigh');
      return LEVELS.has(level) ? level : 'exhigh';
    };

    // With a logged-in MUSIC_U cookie the official v1 endpoint can return
    // higher bitrates / VIP tracks; without it we fall back to the public outer URL.
    const resolveUrl = async (id, wantedLevel) => {
      const cookie = String(cfg().cookie || '').trim();
      const level = normalizeLevel(wantedLevel);
      if (hasCookie()) {
        const br = { standard: 128000, higher: 192000, exhigh: 320000, lossless: 999000 }[level] || 320000;
        try {
          const data = await weapiPost('song/enhance/player/url', { ids: `[${id}]`, br, csrf_token: '' });
          const entry = data && data.data && data.data[0];
          if (entry && entry.url) return { url: entry.url, level, br: entry.br || br, via: 'weapi' };
        } catch {}

        for (const candidate of [...new Set([level, 'exhigh', 'higher', 'standard'])]) {
          try {
            const data = await api(`/api/song/enhance/player/url/v1?ids=[${encodeURIComponent(id)}]&level=${candidate}&encodeType=mp3`, 8000);
            const entry = data && data.data && data.data[0];
            if (entry && entry.url) {
              return { url: entry.url, level: candidate, br: entry.br || 0, via: 'v1' };
            }
          } catch {}
        }
        try {
          const data = await api(`/api/song/enhance/player/url?ids=[${encodeURIComponent(id)}]&br=320000`, 8000);
          const entry = data && data.data && data.data[0];
          if (entry && entry.url) return { url: entry.url, level: 'exhigh', br: entry.br || 0, via: 'br' };
        } catch {}
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), cfg().timeoutMs);
      try {
        const response = await fetch(outerUrl(id), { headers: headers(), redirect: 'follow', signal: controller.signal });
        const type = response.headers.get('content-type') || '';
        if (!response.ok || !/audio|octet-stream/i.test(type)) return null;
        return { url: response.url || null, level: 'standard', br: 0, via: 'outer' };
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    const pickSong = (raw) => ({
      id: raw.id,
      name: raw.name,
      artists: (raw.artists || raw.ar || []).map((a) => a.name).filter(Boolean).join(' / '),
      album: (raw.album || raw.al || {}).name || '',
      duration: raw.duration || raw.dt || 0,
      fee: raw.fee,
    });

    ctx.get('/status', async (req, res) => {
      try {
        const data = await api('/api/search/get/web?csrf_token=&s=%E7%BD%91%E6%98%93&type=1&offset=0&total=true&limit=1', 8000);
        const ok = Boolean(data && data.result);
        res.json({
          ok,
          endpoint: BASE,
          defaultFolder: folderName(),
          cookie: Boolean(String(cfg().cookie || '').trim()),
          level: normalizeLevel(),
          songs: ok ? (data.result.songs || []).length : 0,
        });
      } catch (error) {
        res.json({ ok: false, endpoint: BASE, message: error.message });
      }
    });

    ctx.post('/login/qrcode', async (req, res) => {
      try {
        const data = await weapiPost('login/qrcode/unikey', { type: 1 });
        if (!data.unikey) return res.status(502).json({ error: 'qrcode_failed', message: data.message || '无法创建二维码' });
        // SVG data URL keeps the plugin dependency-free (no fs/pngjs at runtime).
        const code = qrcode(0, 'M');
        code.addData(`https://music.163.com/login?codekey=${data.unikey}`);
        code.make();
        const svg = code.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
        const qr = 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64');
        res.json({ ok: true, key: data.unikey, qr });
      } catch (error) {
        res.status(502).json({ error: 'qrcode_failed', message: error.message });
      }
    });

    ctx.get('/login/qrcode/check', async (req, res) => {
      const key = String(req.query.key || '').trim();
      if (!key) return res.status(400).json({ error: 'key_required' });
      try {
        const data = await weapiPost('login/qrcode/client/login', { key, type: 1 });
        const code = Number(data.code);
        const map = { 800: 'expired', 801: 'waiting', 802: 'scanned', 803: 'ok' };
        const status = map[code] || (code === 200 ? 'ok' : 'waiting');
        if (status === 'ok') {
          const profile = await (async () => {
            try {
              const info = await api('/api/nuser/account/get', 8000);
              return info.profile || info.account || null;
            } catch {
              return null;
            }
          })();
          return res.json({ ok: true, status, nickname: profile?.nickname || '', vip: Number(profile?.vipType) > 0 });
        }
        res.json({ ok: true, status, code });
      } catch (error) {
        res.status(502).json({ error: 'check_failed', message: error.message });
      }
    });

    ctx.post('/logout', (req, res) => {
      persistCookies({});
      res.json({ ok: true, message: '已退出账号（本地 Cookie 已清除）' });
    });

    ctx.get('/account', async (req, res) => {
      if (!hasCookie()) return res.json({ ok: false, reason: 'no_cookie', message: '未登录，仅匿名可用' });
      try {
        const data = await api('/api/nuser/account/get', 8000);
        const profile = data && (data.profile || data.account);
        if (!profile) return res.json({ ok: false, reason: 'invalid_cookie', message: 'Cookie 无效或已过期' });
        res.json({
          ok: true,
          nickname: profile.nickname || '',
          userId: profile.userId || profile.id || '',
          vipType: profile.vipType ?? 0,
          vip: Number(profile.vipType) > 0,
        });
      } catch (error) {
        res.json({ ok: false, reason: 'account_failed', message: error.message });
      }
    });

    ctx.get('/search', async (req, res) => {
      const query = String(req.query.q || '').trim();
      if (!query) return res.status(400).json({ error: 'query_required', message: '请输入关键词' });
      const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 20));
      try {
        const data = await api(`/api/search/get/web?csrf_token=&s=${encodeURIComponent(query)}&type=1&offset=0&total=true&limit=${limit}`);
        const songs = ((data.result && data.result.songs) || []).map(pickSong);
        res.json({ ok: true, query, total: data.result?.songCount || songs.length, songs });
      } catch (error) {
        res.status(502).json({ error: 'search_failed', message: `网易云接口不可用：${error.message}` });
      }
    });

    ctx.get('/lyric', async (req, res) => {
      const id = String(req.query.id || '').trim();
      if (!id) return res.status(400).json({ error: 'id_required' });
      try {
        const data = await api(`/api/song/lyric?id=${encodeURIComponent(id)}&lv=-1&kv=-1&tv=-1`);
        res.json({ ok: true, lrc: data.lrc?.lyric || '', translated: data.tlyric?.lyric || '' });
      } catch (error) {
        res.status(502).json({ error: 'lyric_failed', message: error.message });
      }
    });

    ctx.get('/resolve', async (req, res) => {
      const id = String(req.query.id || '').trim();
      if (!id) return res.status(400).json({ error: 'id_required' });
      const resolved = await resolveUrl(id, req.query.level);
      res.json({ ok: Boolean(resolved), id, url: resolved?.url || null, level: resolved?.level || null, br: resolved?.br || 0, via: resolved?.via || null, cookie: Boolean(String(cfg().cookie || '').trim()) });
    });

    // Preview proxy: forwards Range so the <audio> element can seek.
    ctx.get('/stream/:id', async (req, res) => {
      const id = String(req.params.id || '').trim();
      const resolved = await resolveUrl(id, req.query.level);
      const url = resolved?.url;
      if (!url) return res.status(404).json({ error: 'unavailable', message: '这首歌当前不可播放（版权或付费）；配置 MUSIC_U Cookie 后可用账号权限重试' });
      try {
        const range = req.headers.range;
        const upstream = await fetch(url, { headers: range ? { Range: range, 'User-Agent': UA } : { 'User-Agent': UA } });
        res.status(upstream.status);
        for (const key of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
          const value = upstream.headers.get(key);
          if (value) res.setHeader(key, value);
        }
        if (!upstream.body) return res.end();
        const reader = upstream.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!res.write(Buffer.from(value))) await new Promise((resolve) => res.once('drain', resolve));
        }
        res.end();
      } catch (error) {
        if (!res.headersSent) res.status(502).json({ error: 'stream_failed', message: error.message });
        else res.end();
      }
    });

    ctx.post('/download', async (req, res) => {
      const body = req.body || {};
      const id = String(body.id || '').trim();
      const name = cleanName(body.name, `netease-${id}`);
      const artists = cleanName(body.artists, '未知歌手');
      if (!id) return res.status(400).json({ error: 'id_required' });
      const resolved = await resolveUrl(id, body.level);
      const url = resolved?.url;
      if (!url) return res.status(409).json({ error: 'unavailable', message: '这首歌当前不可下载（版权或付费）。配置 MUSIC_U Cookie 后可用账号权限重试。' });

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), Math.max(cfg().timeoutMs, 60000));
        const response = await fetch(url, { headers: { 'User-Agent': UA }, signal: controller.signal });
        if (!response.ok) throw new Error(`CDN HTTP ${response.status}`);
        const raw = Buffer.from(await response.arrayBuffer());
        clearTimeout(timer);
        if (raw.length < 1024) throw new Error('下载内容为空');

        const root = ctx.library.root;
        const folder = folderName(body.folder);
        const dir = path.join(root, folder);
        await fsp.mkdir(dir, { recursive: true });

        const base = cleanName(`${artists} - ${name}`, `netease-${id}`);
        let file = `${base}.mp3`;
        let index = 2;
        while (fs.existsSync(path.join(dir, file))) file = `${base} (${index++}).mp3`;
        const abs = path.join(dir, file);

        const titled = body.tag === false ? raw : withId3(raw, {
          title: name,
          artist: artists,
          album: cleanName(body.album, ''),
        });
        await fsp.writeFile(abs, titled);

        let lyricFile = null;
        if (body.withLyrics !== false) {
          try {
            const lyric = await api(`/api/song/lyric?id=${encodeURIComponent(id)}&lv=-1&kv=-1&tv=-1`);
            const text = lyric.lrc?.lyric || '';
            if (text.trim()) {
              lyricFile = file.replace(/\.mp3$/i, '.lrc');
              await fsp.writeFile(path.join(dir, lyricFile), text, 'utf8');
            }
          } catch {}
        }

        await ctx.library.scan({ background: false });
        let item = null;
        for (const collection of ctx.library.collections() || []) {
          const hit = (collection.items || []).find((entry) => entry.fileName === file);
          if (hit) {
            item = { id: hit.id, name: hit.name, duration: hit.duration, thumb: null };
            break;
          }
        }
        res.json({
          ok: true,
          id,
          file,
          folder,
          size: titled.length,
          lyric: lyricFile,
          level: resolved?.level || 'standard',
          br: resolved?.br || 0,
          item,
          message: '已保存到媒体库',
        });
      } catch (error) {
        res.status(502).json({ error: 'download_failed', message: error.message });
      }
    });

    ctx.log(`ready, endpoint ${BASE}`);
    return () => {};
  },
};

/** Minimal ID3v2.3 writer: TIT2 / TPE1 / TALB, UTF-16 with BOM. */
function withId3(buffer, { title, artist, album }) {
  const frames = [
    ['TIT2', title],
    ['TPE1', artist],
    ['TALB', album],
  ]
    .filter(([, value]) => value)
    .map(([id, value]) => {
      const text = Buffer.from('\uFEFF' + value, 'utf16le');
      const payload = Buffer.concat([Buffer.from([1]), text]);
      const header = Buffer.alloc(10);
      header.write(id, 0, 4, 'latin1');
      header.writeUInt32BE(payload.length, 4);
      header.writeUInt16BE(0, 8);
      return Buffer.concat([header, payload]);
    });
  const body = Buffer.concat(frames);
  const header = Buffer.alloc(10);
  header.write('ID3', 0, 3, 'latin1');
  header.writeUInt8(3, 3);
  header.writeUInt8(0, 4);
  header.writeUInt8(0, 5);
  writeSyncSafe(header, body.length, 6);
  return Buffer.concat([header, body, buffer]);
}

function writeSyncSafe(buffer, value, offset) {
  buffer[offset] = (value >> 21) & 0x7f;
  buffer[offset + 1] = (value >> 14) & 0x7f;
  buffer[offset + 2] = (value >> 7) & 0x7f;
  buffer[offset + 3] = value & 0x7f;
}
