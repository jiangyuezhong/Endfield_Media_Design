/**
 * Image stack plugin: combine several photos (denoise / light painting /
 * focus stacking) inside the browser with Canvas, then store the result.
 *
 * Config (config.json):
 *   "imageStack": { "folder": "堆栈", "maxSide": 1600, "format": "png", "quality": 92 }
 *
 * Routes under /api/ext/image-stack:
 *   GET  /status      config + modes
 *   POST /save        save a data URL (png/jpeg) into the library
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const DEFAULTS = { folder: '堆栈', maxSide: 1600, format: 'png', quality: 92 };
const MODES = [
  { id: 'mean', label: '平均值', hint: '多张叠加降噪，适合夜景 / 星空' },
  { id: 'median', label: '中值', hint: '去掉移动的路人、车流' },
  { id: 'max', label: '最大值', hint: '光绘 / 星轨，保留最亮像素' },
  { id: 'min', label: '最小值', hint: '保留最暗像素，压掉高光细节' },
  { id: 'focus', label: '景深合成', hint: '逐像素挑最锐利的一张，适合微距 / 景深堆栈' },
];

export default {
  id: 'image-stack',
  name: 'Image Stack',
  version: '1.0.0',
  description: '多张图片堆栈合成：平均值降噪、中值去杂物、最大值光绘、景深合成，浏览器端计算，结果存入媒体库。',
  ui: { label: '图片堆栈', panel: 'image-stack', hint: '降噪 / 光绘 / 景深合成' },
  config: {
    key: 'imageStack',
    title: 'Image Stack',
    fields: [
      { key: 'folder', label: '默认保存文件夹', type: 'text', placeholder: '堆栈' },
      { key: 'maxSide', label: '默认最大边（像素）', type: 'number', placeholder: '1600' },
      { key: 'format', label: '输出格式（png / jpeg）', type: 'text', placeholder: 'png' },
      { key: 'quality', label: 'JPEG 质量（1-100）', type: 'number', placeholder: '92' },
    ],
  },

  setup(ctx) {
    const cfg = () => ({
      ...DEFAULTS,
      ...(ctx.config && ctx.config.imageStack ? ctx.config.imageStack : {}),
    });

    const folderName = (input) => {
      const raw = String(input || cfg().folder || DEFAULTS.folder).trim() || DEFAULTS.folder;
      return raw.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').slice(0, 48);
    };

    const cleanName = (value, fallback) => {
      const text = String(value || fallback || '')
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return text.slice(0, 80) || fallback;
    };

    ctx.get('/status', (req, res) => {
      res.json({
        ok: true,
        engine: 'canvas',
        defaultFolder: folderName(),
        maxSide: Number(cfg().maxSide) || DEFAULTS.maxSide,
        format: String(cfg().format || 'png').toLowerCase() === 'jpeg' ? 'jpeg' : 'png',
        quality: Math.max(1, Math.min(100, Number(cfg().quality) || DEFAULTS.quality)),
        modes: MODES,
      });
    });

    ctx.post('/save', async (req, res) => {
      const body = req.body || {};
      const raw = String(body.data || '');
      const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/.exec(raw);
      if (!match) return res.status(400).json({ error: 'bad_image', message: '需要 PNG/JPEG 的 base64 data URL' });
      const format = match[1] === 'png' ? 'png' : 'jpeg';
      const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
      if (buffer.length < 100) return res.status(400).json({ error: 'bad_image', message: '图片内容为空' });
      if (buffer.length > 80 * 1024 * 1024) return res.status(413).json({ error: 'too_large', message: '图片超过 80MB 上限' });
      const name = cleanName(body.name, `stack-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-')}`);
      const folder = folderName(body.folder);
      try {
        const dir = path.join(ctx.library.root, folder);
        await fsp.mkdir(dir, { recursive: true });
        const ext = format === 'png' ? '.png' : '.jpg';
        let file = `${name}${ext}`;
        let index = 2;
        while (fs.existsSync(path.join(dir, file))) file = `${name} (${index++})${ext}`;
        const abs = path.join(dir, file);
        await fsp.writeFile(abs, buffer);
        await ctx.library.scan({ background: false });
        let item = null;
        for (const collection of ctx.library.collections() || []) {
          const hit = (collection.items || []).find((entry) => entry.fileName === file);
          if (hit) {
            item = { id: hit.id, name: hit.name, width: hit.width, height: hit.height, size: hit.size };
            break;
          }
        }
        res.json({ ok: true, file, folder, size: buffer.length, item, message: '已保存到媒体库' });
      } catch (error) {
        res.status(500).json({ error: 'save_failed', message: error.message });
      }
    });

    ctx.log(`ready, folder=${folderName()}`);
    return () => {};
  },
};
