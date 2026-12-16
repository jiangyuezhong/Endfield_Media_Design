/**
 * Stable Diffusion WebUI (AUTOMATIC1111) bridge.
 *
 * Config (config.json):
 *   "sdWebui": {
 *     "baseUrl": "http://127.0.0.1:7860",
 *     "username": "", "password": "",
 *     "timeoutMs": 120000,
 *     "folder": "AI 生成"
 *   }
 *
 * Routes under /api/ext/sd-webui:
 *   GET  /status              connection + model/sampler summary
 *   GET  /models              checkpoint titles
 *   GET  /samplers            sampler names
 *   GET  /progress            generation progress
 *   POST /txt2img             text to image (optional save into the library)
 *   POST /img2img             image to image (base64 or library itemId)
 *   POST /upscale             extra-single-image upscale
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const DEFAULTS = {
  baseUrl: 'http://127.0.0.1:7860',
  timeoutMs: 120000,
  folder: 'AI 生成',
};

export default {
  id: 'sd-webui',
  name: 'Stable Diffusion WebUI',
  version: '1.0.0',
  description: '通过 A1111 API 生成图片并保存进媒体库。',
  ui: { label: 'AI 生成', panel: 'sd-webui', hint: '文本生图 / 图生图 / 放大' },
  config: {
    key: 'sdWebui',
    title: 'Stable Diffusion WebUI',
    fields: [
      { key: 'baseUrl', label: 'A1111 地址', type: 'text', placeholder: 'http://127.0.0.1:7860' },
      { key: 'folder', label: '默认保存文件夹', type: 'text', placeholder: 'AI 生成' },
      { key: 'timeoutMs', label: '超时（毫秒）', type: 'number', placeholder: '300000' },
      { key: 'username', label: 'Basic 用户名（可选）', type: 'text' },
      { key: 'password', label: 'Basic 密码（可选）', type: 'password' },
    ],
  },

  setup(ctx) {
    const cfg = () => ({
      ...DEFAULTS,
      ...(ctx.config && ctx.config.sdWebui ? ctx.config.sdWebui : {}),
      ...(process.env.EFMD_SD_WEBUI ? { baseUrl: process.env.EFMD_SD_WEBUI } : {}),
    });
    const base = () => String(cfg().baseUrl || DEFAULTS.baseUrl).replace(/\/+$/, '');

    const headers = () => {
      const out = { 'Content-Type': 'application/json' };
      const { username, password } = cfg();
      if (username) out.Authorization = 'Basic ' + Buffer.from(`${username}:${password || ''}`).toString('base64');
      return out;
    };

    const request = async (route, { method = 'GET', body, timeoutMs } = {}) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs || cfg().timeoutMs);
      try {
        const response = await fetch(`${base()}${route}`, {
          method,
          headers: headers(),
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal,
        });
        const text = await response.text();
        let data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch {
          data = { raw: text.slice(0, 400) };
        }
        if (!response.ok) {
          const message = (data && (data.detail || data.error || data.message)) || `HTTP ${response.status}`;
          const error = new Error(String(message));
          error.status = response.status;
          throw error;
        }
        return data;
      } finally {
        clearTimeout(timer);
      }
    };

    const friendly = (error) => {
      if (error.name === 'AbortError') return 'SD WebUI 请求超时';
      if (/fetch failed|ECONNREFUSED/i.test(error.message)) return `连不上 SD WebUI（${base()}），请确认已带 --api 启动`;
      return error.message;
    };

    const fail = (res, error) => res.status(502).json({ error: 'sd_unavailable', message: friendly(error) });

    const folderName = (input) => {
      const raw = String(input || cfg().folder || DEFAULTS.folder).trim() || DEFAULTS.folder;
      return raw.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').slice(0, 48);
    };

    const saveImages = async (images, folder, seed) => {
      const root = ctx.library.root;
      if (!root) throw new Error('媒体库路径不可用');
      const dir = path.join(root, folder);
      await fsp.mkdir(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
      const saved = [];
      for (let i = 0; i < images.length; i++) {
        const name = `sd-${stamp}-${seed || 'seed'}-${String(i + 1).padStart(2, '0')}.png`;
        const abs = path.join(dir, name);
        await fsp.writeFile(abs, Buffer.from(images[i], 'base64'));
        saved.push({ name, rel: path.relative(root, abs).split(path.sep).join('/') });
      }
      await ctx.library.scan({ background: false });
      const collections = ctx.library.collections() || [];
      return saved.map((file) => {
        let item = null;
        for (const collection of collections) {
          const hit = (collection.items || []).find((entry) => entry.fileName === file.name || entry.rel === file.rel);
          if (hit) {
            item = { id: hit.id, name: hit.name, thumb: `/api/thumb/${hit.id}?w=640`, width: hit.width, height: hit.height };
            break;
          }
        }
        return { ...file, folder, item };
      });
    };

    const readLibraryImage = async (itemId) => {
      const found = ctx.library.findItem(itemId);
      if (!found) throw new Error('找不到该媒体');
      const abs = ctx.library.resolveRel(found.item.rel);
      if (!abs || !fs.existsSync(abs)) throw new Error('媒体文件不存在');
      return fs.readFileSync(abs).toString('base64');
    };

    ctx.get('/status', async (req, res) => {
      try {
        const [models, samplers] = await Promise.all([
          request('/sdapi/v1/sd-models', { timeoutMs: 4000 }),
          request('/sdapi/v1/samplers', { timeoutMs: 4000 }),
        ]);
        res.json({
          ok: true,
          baseUrl: base(),
          models: (models || []).map((m) => ({ title: m.title, name: m.model_name, hash: m.hash })),
          samplers: (samplers || []).map((s) => s.name),
          defaultFolder: folderName(),
        });
      } catch (error) {
        res.json({ ok: false, baseUrl: base(), message: friendly(error) });
      }
    });

    ctx.get('/models', async (req, res) => {
      try {
        res.json({ models: await request('/sdapi/v1/sd-models') });
      } catch (error) {
        fail(res, error);
      }
    });

    ctx.get('/samplers', async (req, res) => {
      try {
        res.json({ samplers: await request('/sdapi/v1/samplers') });
      } catch (error) {
        fail(res, error);
      }
    });

    ctx.get('/progress', async (req, res) => {
      try {
        res.json(await request('/sdapi/v1/progress?skip_current_image=true'));
      } catch (error) {
        fail(res, error);
      }
    });

    ctx.post('/txt2img', async (req, res) => {
      const body = req.body || {};
      const prompt = String(body.prompt || '').trim();
      if (!prompt) return res.status(400).json({ error: 'prompt_required', message: '请填写提示词' });
      const payload = {
        prompt,
        negative_prompt: String(body.negativePrompt || ''),
        steps: clamp(body.steps, 1, 150, 22),
        width: clamp(body.width, 64, 2048, 512),
        height: clamp(body.height, 64, 2048, 512),
        cfg_scale: clamp(body.cfgScale, 1, 30, 7),
        sampler_name: String(body.sampler || 'Euler a'),
        batch_size: clamp(body.batchSize, 1, 8, 1),
        seed: Number.isFinite(Number(body.seed)) ? Number(body.seed) : -1,
        send_images: true,
        save_images: false,
      };
      if (body.model) payload.override_settings = { sd_model_checkpoint: body.model };
      try {
        const data = await request('/sdapi/v1/txt2img', { method: 'POST', body: payload, timeoutMs: timeoutOf(body) });
        const images = data.images || [];
        const info = data.info ? JSON.parse(data.info) : {};
        let saved = [];
        if (body.saveToLibrary !== false) {
          saved = await saveImages(images.map(stripDataUrl), folderName(body.folder), info.seed);
        }
        res.json({
          ok: true,
          seed: info.seed,
          images: images.map(stripDataUrl),
          saved,
          info: {
            model: info.sd_model_name || null,
            sampler: info.sampler_name || payload.sampler_name,
            steps: payload.steps,
            width: payload.width,
            height: payload.height,
          },
        });
      } catch (error) {
        fail(res, error);
      }
    });

    ctx.post('/img2img', async (req, res) => {
      const body = req.body || {};
      let image = typeof body.image === 'string' ? stripDataUrl(body.image) : '';
      if (!image && body.itemId) {
        try {
          image = await readLibraryImage(body.itemId);
        } catch (error) {
          return res.status(404).json({ error: 'source_missing', message: error.message });
        }
      }
      if (!image) return res.status(400).json({ error: 'image_required', message: '需要 image(base64) 或 itemId' });
      const payload = {
        init_images: [image],
        prompt: String(body.prompt || ''),
        negative_prompt: String(body.negativePrompt || ''),
        steps: clamp(body.steps, 1, 150, 22),
        cfg_scale: clamp(body.cfgScale, 1, 30, 7),
        sampler_name: String(body.sampler || 'Euler a'),
        denoising_strength: clamp(body.denoisingStrength, 0.05, 1, 0.65),
        batch_size: clamp(body.batchSize, 1, 8, 1),
        seed: Number.isFinite(Number(body.seed)) ? Number(body.seed) : -1,
        resize_mode: 0,
        send_images: true,
        save_images: false,
      };
      try {
        const data = await request('/sdapi/v1/img2img', { method: 'POST', body: payload, timeoutMs: timeoutOf(body) });
        const images = data.images || [];
        const info = data.info ? JSON.parse(data.info) : {};
        let saved = [];
        if (body.saveToLibrary !== false) {
          saved = await saveImages(images.map(stripDataUrl), folderName(body.folder), info.seed);
        }
        res.json({ ok: true, seed: info.seed, images: images.map(stripDataUrl), saved });
      } catch (error) {
        fail(res, error);
      }
    });

    ctx.post('/upscale', async (req, res) => {
      const body = req.body || {};
      let image = typeof body.image === 'string' ? stripDataUrl(body.image) : '';
      if (!image && body.itemId) {
        try {
          image = await readLibraryImage(body.itemId);
        } catch (error) {
          return res.status(404).json({ error: 'source_missing', message: error.message });
        }
      }
      if (!image) return res.status(400).json({ error: 'image_required', message: '需要 image(base64) 或 itemId' });
      try {
        const data = await request('/sdapi/v1/extra-single-image', {
          method: 'POST',
          body: {
            image,
            upscaling_resize: clamp(body.scale, 1, 4, 2),
            upscaler_1: String(body.upscaler || 'R-ESRGAN 4x+'),
            upscale_first: false,
          },
        });
        const out = stripDataUrl(data.image || '');
        const saved = body.saveToLibrary === false ? [] : await saveImages([out], folderName(body.folder), 'upscale');
        res.json({ ok: true, image: out, saved });
      } catch (error) {
        fail(res, error);
      }
    });

    ctx.log(`ready, target ${base()}`);
    return () => {};
  },
};

function timeoutOf(body) {
  const n = Number(body && body.timeoutMs);
  return Number.isFinite(n) ? Math.min(900000, Math.max(10000, n)) : 300000;
}

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function stripDataUrl(value) {
  const text = String(value || '');
  const comma = text.indexOf(',');
  return text.startsWith('data:') && comma >= 0 ? text.slice(comma + 1) : text;
}
