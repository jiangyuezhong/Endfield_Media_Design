/**
 * Image Editor plugin — browser-side Canvas editor (crop / rotate / flip /
 * resize / colour grading / presets) with a small save bridge into the library.
 *
 * Config (config.json):
 *   "imageEditor": { "folder": "编辑", "format": "jpeg", "quality": 92, "maxSide": 2400 }
 *
 * Routes under /api/ext/image-editor:
 *   GET  /status   default output settings + supported formats
 *   POST /save     save a PNG / JPEG / WebP data URL into the library
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const DEFAULTS = { folder: '编辑', format: 'jpeg', quality: 92, maxSide: 2400 };
const FORMATS = ['jpeg', 'png', 'webp'];
const EXT = { jpeg: '.jpg', png: '.png', webp: '.webp' };

const cleanFolder = (value, fallback = DEFAULTS.folder) => {
  const text = String(value || fallback || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 48)
    .trim();
  return !text ? fallback : text;
};
const cleanName = (value, fallback) => {
  const text = String(value || fallback || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 80);
  return text || fallback;
};

export default {
  id: 'image-editor',
  name: 'Image Editor',
  version: '1.0.0',
  description: '浏览器端图片编辑：裁剪 / 旋转 / 翻转 / 缩放 / 调色 / 滤镜预设 / 导出 PNG·JPEG·WebP，结果另存进媒体库。',
  ui: { label: '图片编辑', panel: 'image-editor', hint: '裁剪 / 旋转 / 调色 / 另存图片' },
  config: {
    key: 'imageEditor',
    title: 'Image Editor',
    fields: [
      { key: 'folder', label: '默认保存文件夹', type: 'text', placeholder: '编辑' },
      { key: 'format', label: '默认输出格式（jpeg / png / webp）', type: 'text', placeholder: 'jpeg' },
      { key: 'quality', label: 'JPEG / WebP 质量（1-100）', type: 'number', placeholder: '92' },
      { key: 'maxSide', label: '默认最大边（像素，0=原始尺寸）', type: 'number', placeholder: '2400' },
    ],
  },

  setup(ctx) {
    const cfg = () => ({ ...DEFAULTS, ...(ctx.config && ctx.config.imageEditor ? ctx.config.imageEditor : {}) });
    const formatOf = (value) => {
      const text = String(value || '').toLowerCase();
      return FORMATS.includes(text) ? text : DEFAULTS.format;
    };

    ctx.get('/status', (req, res) => {
      const c = cfg();
      res.json({
        ok: true,
        engine: 'canvas',
        defaultFolder: cleanFolder(c.folder),
        format: formatOf(c.format),
        quality: Math.max(1, Math.min(100, Number(c.quality) || DEFAULTS.quality)),
        maxSide: Math.max(0, Math.min(12000, Number(c.maxSide) || 0)),
        formats: [
          { id: 'jpeg', label: 'JPEG', hint: '体积小，不支持透明' },
          { id: 'png', label: 'PNG', hint: '无损 / 透明' },
          { id: 'webp', label: 'WebP', hint: '体积小，支持透明' },
        ],
      });
    });

    ctx.post('/save', async (req, res) => {
      const body = req.body || {};
      const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(body.data || ''));
      if (!match) return res.status(400).json({ error: 'bad_image', message: '需要 PNG / JPEG / WebP 的 base64 data URL' });
      const mime = match[1].toLowerCase();
      const format = mime === 'png' ? 'png' : mime === 'webp' ? 'webp' : 'jpeg';
      const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
      if (buffer.length < 100) return res.status(400).json({ error: 'bad_image', message: '图片内容为空' });
      if (buffer.length > 80 * 1024 * 1024) return res.status(413).json({ error: 'too_large', message: '图片超过 80MB 上限' });
      const c = cfg();
      const folder = cleanFolder(body.folder || c.folder);
      const root = path.resolve(ctx.library.root);
      const dir = path.resolve(root, folder);
      if (dir !== root && !dir.startsWith(root + path.sep)) return res.status(400).json({ error: 'bad_folder', message: '保存文件夹不合法' });
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
      const name = cleanName(body.name, `edited-${stamp}`);
      const ext = EXT[format];
      try {
        await fsp.mkdir(dir, { recursive: true });
        let file = `${name}${ext}`;
        let index = 2;
        while (fs.existsSync(path.join(dir, file))) file = `${name} (${index++})${ext}`;
        const abs = path.join(dir, file);
        await fsp.writeFile(abs, buffer);
        await ctx.library.scan({ background: false });
        let item = null;
        for (const collection of ctx.library.collections() || []) {
          const hit = (collection.items || []).find((entry) => entry.fileName === file && (collection.name === folder || entry.rel?.startsWith?.(`${folder}/`)));
          if (hit) {
            item = { id: hit.id, name: hit.name, width: hit.width, height: hit.height, size: hit.size };
            break;
          }
        }
        res.json({ ok: true, file, folder, format, size: buffer.length, item, message: '已保存到媒体库' });
      } catch (error) {
        res.status(500).json({ error: 'save_failed', message: error.message });
      }
    });

    ctx.log(`ready, folder=${cleanFolder(cfg().folder)}`);
    return () => {};
  },
};
