/**
 * EFMD AI Chat — OpenAI / Anthropic standard chat with presets, rate limiting,
 * system prompt and a small, scoped file-management agent.
 *
 * Routes (under /api/ext/ai-chat):
 *   GET  /bootstrap        presets + masked settings + rate/usage state
 *   GET  /settings         masked settings
 *   PUT  /settings         save provider / key / prompt / limits / agent flags
 *   POST /attachments      upload a file (raw body, X-File-Name / X-File-Type)
 *   GET  /attachments/:id  fetch an uploaded file (image previews, downloads)
 *   DELETE /attachments/:id remove an uploaded file
 *   POST /chat             chat turn (tool loop on the server)
 *   POST /usage/reset      reset in-memory counters + rate windows
 *
 * No third-party dependencies. The API key never leaves the server except in
 * the upstream Authorization/x-api-key header and is never returned by GET.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const DEFAULTS = {
  provider: 'openai',
  protocol: 'openai',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4.1-mini',
  apiKey: '',
  systemPrompt: '',
  temperature: 0.7,
  maxTokens: 2048,
  ratePerMinute: 12,
  ratePerHour: 120,
  maxToolSteps: 4,
  agentEnabled: true,
  allowWrite: true,
  allowDelete: false,
  maxHistoryMessages: 30,
  requestTimeoutMs: 120000,
};

// Models are editable suggestions (the panel uses an input + datalist).
const PRESETS = [
  {
    id: 'openai', name: 'OpenAI', protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'gpt-4o', 'o4-mini'],
    keyUrl: 'https://platform.openai.com/api-keys', keyHint: 'sk-…',
  },
  {
    id: 'anthropic', name: 'Anthropic / Claude', protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
    keyUrl: 'https://console.anthropic.com/settings/keys', keyHint: 'sk-ant-…',
  },
  {
    id: 'deepseek', name: 'DeepSeek', protocol: 'openai',
    baseUrl: 'https://api.deepseek.com',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    keyUrl: 'https://platform.deepseek.com/api_keys', keyHint: 'sk-…',
  },
  {
    id: 'openrouter', name: 'OpenRouter', protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: ['openai/gpt-4.1-mini', 'anthropic/claude-sonnet-4.5', 'google/gemini-2.5-flash', 'deepseek/deepseek-chat-v3.1'],
    keyUrl: 'https://openrouter.ai/keys', keyHint: 'sk-or-…',
  },
  {
    id: 'google', name: 'Google Gemini', protocol: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    keyUrl: 'https://aistudio.google.com/apikey', keyHint: 'AIza…',
  },
  {
    id: 'xai', name: 'xAI / Grok', protocol: 'openai',
    baseUrl: 'https://api.x.ai/v1',
    models: ['grok-4', 'grok-3', 'grok-3-mini'],
    keyUrl: 'https://console.x.ai/', keyHint: 'xai-…',
  },
  {
    id: 'qwen', name: '阿里云百炼 / Qwen', protocol: 'openai',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen-plus', 'qwen-max', 'qwen3-coder-plus'],
    keyUrl: 'https://bailian.console.aliyun.com/?apiKey=1', keyHint: 'sk-…',
  },
  {
    id: 'moonshot', name: 'Moonshot / Kimi', protocol: 'openai',
    baseUrl: 'https://api.moonshot.cn/v1',
    models: ['kimi-k2-0905-preview', 'moonshot-v1-32k', 'moonshot-v1-128k'],
    keyUrl: 'https://platform.moonshot.cn/console/api-keys', keyHint: 'sk-…',
  },
  {
    id: 'zhipu', name: '智谱 GLM', protocol: 'openai',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-4.5', 'glm-4-plus', 'glm-4-flash'],
    keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys', keyHint: '…',
  },
  {
    id: 'siliconflow', name: 'SiliconFlow', protocol: 'openai',
    baseUrl: 'https://api.siliconflow.cn/v1',
    models: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen3-235B-A22B-Instruct-2507', 'meta-llama/Llama-3.3-70B-Instruct'],
    keyUrl: 'https://cloud.siliconflow.cn/account/ak', keyHint: 'sk-…',
  },
  {
    id: 'groq', name: 'Groq', protocol: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b'],
    keyUrl: 'https://console.groq.com/keys', keyHint: 'gsk_…',
  },
  {
    id: 'ollama', name: 'Ollama（本机，无需 Key）', protocol: 'openai',
    baseUrl: 'http://127.0.0.1:11434/v1',
    models: ['qwen3:8b', 'llama3.2:3b', 'gemma3:4b'],
    keyUrl: '', keyHint: '本地服务可不填',
  },
  {
    id: 'custom', name: '自定义（OpenAI / Anthropic 标准）', protocol: 'openai',
    baseUrl: '', models: [], keyUrl: '', keyHint: 'sk-… 或自定义令牌',
  },
];
const PRESET_MAP = new Map(PRESETS.map((p) => [p.id, p]));

const TEXT_EXT = new Set([
  '.txt', '.md', '.markdown', '.lrc', '.json', '.mjs', '.js', '.cjs', '.css', '.html', '.htm',
  '.csv', '.tsv', '.log', '.ini', '.yaml', '.yml', '.nfo', '.srt', '.vtt', '.xml', '.toml', '.cfg', '.conf', '.m3u', '.m3u8',
]);
const MEDIA_EXT = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.bmp', '.tif', '.tiff', '.heic', '.heif',
  '.mp3', '.flac', '.m4a', '.aac', '.ogg', '.opus', '.wav', '.wma', '.aiff', '.aif',
  '.mp4', '.webm', '.mov', '.m4v', '.mkv', '.avi', '.mpg', '.mpeg', '.ogv', '.3gp',
]);
const VISION_IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);
const MIME_BY_EXT = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  '.txt': 'text/plain', '.md': 'text/markdown', '.markdown': 'text/markdown', '.lrc': 'text/plain',
  '.json': 'application/json', '.mjs': 'text/javascript', '.js': 'text/javascript', '.cjs': 'text/javascript',
  '.css': 'text/css', '.html': 'text/html', '.htm': 'text/html', '.csv': 'text/csv', '.tsv': 'text/tab-separated-values',
  '.log': 'text/plain', '.ini': 'text/plain', '.yaml': 'text/yaml', '.yml': 'text/yaml', '.xml': 'application/xml',
  '.toml': 'text/plain', '.srt': 'text/plain', '.vtt': 'text/plain', '.pdf': 'application/pdf',
};
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const MAX_ATTACHMENTS_PER_MESSAGE = 8;
const SKIP_DIRS = new Set(['node_modules', '.git', '.cache', '$RECYCLE.BIN', 'System Volume Information', '@eaDir', '#recycle']);

const TOP_SYSTEM_PROMPT = '你是 EFMD 档案站的 AI 助手。请准确、直接地回答问题；使用与用户相同的语言。用户上传的图片会以视觉输入提供，文本文件会作为上下文提供，PDF 文档按当前协议发送；无法解析的二进制附件只会给出文件信息。';
const AGENT_SYSTEM_PROMPT = [
  '你可以调用文件管理工具来读取 EFMD 媒体库和共享区。需要文件、目录或统计数据时，请先调用工具核实，不要猜测不存在的文件。',
  '工具路径都是相对于各自根目录的 POSIX 相对路径：library 是媒体库（只读），shared 是共享区（支持写入、创建文件夹、移动、导入媒体库）。',
  '只操作这两个根目录以内的文件。工具会拒绝越界路径（包括 ../ 和指向外部的符号链接）。',
  '修改或删除文件前先确认目标；删除仅在确实需要时使用。导入媒体文件到 library 后会自动触发媒体库扫描。',
].join('\n');

function numberIn(value, fallback, min, max, integer = false) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const v = Math.max(min, Math.min(max, n));
  return integer ? Math.round(v) : v;
}
function boolIn(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    if (['true', '1', 'on', 'yes'].includes(s)) return true;
    if (['false', '0', 'off', 'no'].includes(s)) return false;
  }
  if (value === 0) return false;
  if (value === 1) return true;
  return fallback;
}
function normalizeSettings(incoming, current = DEFAULTS) {
  const src = incoming && typeof incoming === 'object' ? incoming : {};
  const cur = current && typeof current === 'object' ? current : DEFAULTS;
  const provider = src.provider !== undefined
    ? (PRESET_MAP.has(String(src.provider)) ? String(src.provider) : 'custom')
    : (PRESET_MAP.has(String(cur.provider)) ? String(cur.provider) : 'openai');
  const preset = PRESET_MAP.get(provider) || PRESET_MAP.get('openai');
  let protocol = src.protocol !== undefined ? String(src.protocol) : cur.protocol;
  if (provider !== 'custom') protocol = preset.protocol;
  if (!['openai', 'anthropic'].includes(protocol)) protocol = preset.protocol || 'openai';
  let baseUrl = String(src.baseUrl !== undefined ? src.baseUrl : cur.baseUrl || preset.baseUrl || '').trim().replace(/\/+$/, '');
  if (!baseUrl && provider !== 'custom') baseUrl = preset.baseUrl;
  let model = String(src.model !== undefined ? src.model : cur.model || '').trim();
  if (!model && preset.models.length) model = preset.models[0];
  const s = {
    provider,
    protocol,
    baseUrl,
    model: model.slice(0, 160),
    apiKey: String(src.apiKey !== undefined ? src.apiKey : cur.apiKey || '').trim().slice(0, 4096),
    systemPrompt: String(src.systemPrompt !== undefined ? src.systemPrompt : cur.systemPrompt || '').slice(0, 12000),
    temperature: numberIn(src.temperature !== undefined ? src.temperature : cur.temperature, DEFAULTS.temperature, 0, 2),
    maxTokens: numberIn(src.maxTokens !== undefined ? src.maxTokens : cur.maxTokens, DEFAULTS.maxTokens, 16, 65536, true),
    ratePerMinute: numberIn(src.ratePerMinute !== undefined ? src.ratePerMinute : cur.ratePerMinute, DEFAULTS.ratePerMinute, 1, 600, true),
    ratePerHour: numberIn(src.ratePerHour !== undefined ? src.ratePerHour : cur.ratePerHour, DEFAULTS.ratePerHour, 1, 100000, true),
    maxToolSteps: numberIn(src.maxToolSteps !== undefined ? src.maxToolSteps : cur.maxToolSteps, DEFAULTS.maxToolSteps, 0, 12, true),
    agentEnabled: boolIn(src.agentEnabled !== undefined ? src.agentEnabled : cur.agentEnabled, true),
    allowWrite: boolIn(src.allowWrite !== undefined ? src.allowWrite : cur.allowWrite, true),
    allowDelete: boolIn(src.allowDelete !== undefined ? src.allowDelete : cur.allowDelete, false),
    maxHistoryMessages: numberIn(src.maxHistoryMessages !== undefined ? src.maxHistoryMessages : cur.maxHistoryMessages, DEFAULTS.maxHistoryMessages, 2, 100, true),
    requestTimeoutMs: numberIn(src.requestTimeoutMs !== undefined ? src.requestTimeoutMs : cur.requestTimeoutMs, DEFAULTS.requestTimeoutMs, 5000, 600000, true),
  };
  if (s.ratePerHour < s.ratePerMinute) s.ratePerHour = s.ratePerMinute;
  return s;
}
function publicSettings(s) {
  const { apiKey, ...rest } = s;
  const hint = apiKey ? `••••${apiKey.slice(-4)}` : '';
  return { ...rest, hasKey: Boolean(apiKey), apiKeyHint: hint };
}
function isLocalBase(baseUrl) {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return ['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0'].includes(host);
  } catch { return false; }
}
function fail(status, code, message) {
  const error = new Error(message || code || 'error');
  error.status = status;
  error.code = code || 'error';
  return error;
}

// ---------------------------------------------------------------------------
// Tool definitions. `mutating` / `deleting` are local flags, not sent upstream.
// ---------------------------------------------------------------------------
const ALL_TOOLS = [
  {
    name: 'library_overview',
    description: '获取 EFMD 媒体库概况：分类数量、媒体数量与字节数，以及共享区文件数。开始浏览前通常先调用它。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'list_files',
    description: '列出一个根目录下的文件和文件夹。scope=library（媒体库，只读）或 shared（共享区）。path 为相对路径，空字符串表示根目录；recursive 最多向下 4 层。',
    parameters: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['library', 'shared'], description: 'library 或 shared' },
        path: { type: 'string', description: '相对路径，空字符串表示根目录' },
        recursive: { type: 'boolean', description: '是否递归列出子目录' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: '最多返回条目数，默认 80' },
      },
      required: ['scope'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_files',
    description: '按文件名搜索媒体库和/或共享区（不区分大小写）。返回相对路径、文件类型、大小；可限定 kind=image/audio/video/text/other。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '文件名关键词（至少 1 个字符）' },
        scope: { type: 'string', enum: ['all', 'library', 'shared'], description: '默认 all' },
        kind: { type: 'string', enum: ['any', 'image', 'audio', 'video', 'text', 'other'], description: '默认 any' },
        limit: { type: 'integer', minimum: 1, maximum: 80 },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_text_file',
    description: '读取文本文件（.txt/.md/.lrc/.json/.mjs/.css/.html/.csv/.log 等）的一段内容。二进制文件和超出上限的内容会被拒绝或截断。',
    parameters: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['library', 'shared'] },
        path: { type: 'string', description: '相对文件路径' },
        max_bytes: { type: 'integer', minimum: 1000, maximum: 64000, description: '最多读取字节数，默认 16000' },
      },
      required: ['scope', 'path'],
      additionalProperties: false,
    },
  },
  {
    name: 'write_text_file', mutating: true,
    description: '在共享区（shared）创建或覆盖/追加一个文本文件（UTF-8，单次最多 240KB）。不能写入媒体库；library 只读。',
    parameters: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['shared'] },
        path: { type: 'string', description: '共享区内的相对路径' },
        content: { type: 'string', description: 'UTF-8 文本内容' },
        mode: { type: 'string', enum: ['overwrite', 'append'], description: '默认 overwrite' },
      },
      required: ['scope', 'path', 'content'],
      additionalProperties: false,
    },
  },
  {
    name: 'save_attachment', mutating: true,
    description: '把用户在对话中上传的附件保存到共享区（shared）或媒体库（library）。attachment_id 来自用户消息中的 [图片附件 / 文本附件 / … | id=…] 标注。目标为 library 时只接受图片、音频、视频或 LRC，并自动触发扫描；省略 path 时使用原文件名，重名自动编号。',
    parameters: {
      type: 'object',
      properties: {
        attachment_id: { type: 'string', description: '上传附件的 16 位十六进制 id' },
        target: { type: 'string', enum: ['shared', 'library'] },
        path: { type: 'string', description: '可选目标相对路径（含文件名）；省略则用原文件名' },
        overwrite: { type: 'boolean', description: '目标存在时是否覆盖，默认 false（自动编号）' },
      },
      required: ['attachment_id', 'target'],
      additionalProperties: false,
    },
  },
  {
    name: 'create_folder', mutating: true,
    description: '在共享区（shared）创建一个文件夹（可含多级父目录）。',
    parameters: {
      type: 'object',
      properties: { scope: { type: 'string', enum: ['shared'] }, path: { type: 'string', description: '共享区内的相对文件夹路径' } },
      required: ['scope', 'path'],
      additionalProperties: false,
    },
  },
  {
    name: 'move_file', mutating: true,
    description: '在共享区（shared）内移动或重命名文件/文件夹。目标存在时默认拒绝；overwrite=true 时才覆盖文件。',
    parameters: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['shared'] },
        from: { type: 'string', description: '共享区内源相对路径' },
        to: { type: 'string', description: '共享区内目标相对路径' },
        overwrite: { type: 'boolean', description: '是否允许覆盖目标文件，默认 false' },
      },
      required: ['scope', 'from', 'to'],
      additionalProperties: false,
    },
  },
  {
    name: 'delete_file', deleting: true, mutating: true,
    description: '删除共享区（shared）内的单个文件。不可删除目录；需要服务端设置明确开启 allowDelete。',
    parameters: {
      type: 'object',
      properties: { scope: { type: 'string', enum: ['shared'] }, path: { type: 'string', description: '共享区内相对文件路径' } },
      required: ['scope', 'path'],
      additionalProperties: false,
    },
  },
  {
    name: 'import_shared_to_library', mutating: true,
    description: '把共享区里的一个媒体文件（图片/音频/视频/LRC）移动到媒体库根目录（重名自动编号）并触发扫描。',
    parameters: {
      type: 'object',
      properties: { scope: { type: 'string', enum: ['shared'] }, path: { type: 'string', description: '共享区内相对文件路径' } },
      required: ['scope', 'path'],
      additionalProperties: false,
    },
  },
];

function allowedTools(cfg) {
  if (!cfg.agentEnabled) return [];
  return ALL_TOOLS.filter((t) => {
    if (t.mutating && !cfg.allowWrite) return false;
    if (t.deleting && !(cfg.allowWrite && cfg.allowDelete)) return false;
    return true;
  });
}
function toolToOpenAI(t) {
  return { type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } };
}
function toolToAnthropic(t) {
  return { name: t.name, description: t.description, input_schema: t.parameters };
}

export default {
  id: 'ai-chat',
  name: 'EFMD AI 对话',
  version: '1.0.0',
  description: 'OpenAI / Anthropic 标准的多模型 AI 对话、限流、系统提示词与文件管理 Agent。',
  ui: { label: 'AI 对话', panel: 'ai-chat', hint: '聊天 / 系统提示词 / 文件管理 Agent' },
  config: {
    key: 'aiChat',
    title: 'EFMD AI 对话',
    fields: [
      { key: 'provider', label: '服务商 ID（openai/anthropic/deepseek/…）', type: 'text', placeholder: 'openai' },
      { key: 'baseUrl', label: '接口地址（Base URL）', type: 'text', placeholder: 'https://api.openai.com/v1' },
      { key: 'model', label: '模型', type: 'text', placeholder: 'gpt-4.1-mini' },
      { key: 'apiKey', label: 'API Key', type: 'password' },
      { key: 'systemPrompt', label: '系统提示词（附加）', type: 'text' },
      { key: 'ratePerMinute', label: '每分钟最多请求', type: 'number', placeholder: '12' },
      { key: 'ratePerHour', label: '每小时最多请求', type: 'number', placeholder: '120' },
    ],
  },

  setup(ctx) {
    const rootDir = path.dirname(ctx.dirs.data);
    const sharedRoot = path.resolve(process.env.EFMD_SHARED || path.join(rootDir, 'shared'));
    const libraryRoot = path.resolve(ctx.library.root);
    const attachmentDir = path.join(ctx.dirs.data, 'ai-chat', 'attachments');
    try { fs.mkdirSync(attachmentDir, { recursive: true }); } catch {}
    const ATTACH_ID_RE = /^[a-f0-9]{16}$/i;
    const attachmentMetaPath = (id) => path.join(attachmentDir, `${id}.json`);
    const attachmentDataPath = (id) => path.join(attachmentDir, `${id}.bin`);
    const readAttachmentMeta = (id) => {
      if (!ATTACH_ID_RE.test(String(id || ''))) return null;
      try { return JSON.parse(fs.readFileSync(attachmentMetaPath(String(id)), 'utf8')); } catch { return null; }
    };
    const readAttachmentBuffer = (id) => {
      const meta = readAttachmentMeta(id);
      if (!meta) return null;
      try { return fs.readFileSync(attachmentDataPath(meta.id)); } catch { return null; }
    };
    const attachmentKind = (name) => {
      const ext = path.extname(name || '').toLowerCase();
      if (VISION_IMAGE_EXT.has(ext)) return 'image';
      if (ext === '.pdf') return 'pdf';
      if (TEXT_EXT.has(ext)) return 'text';
      return 'other';
    };
    const sanitizeAttachmentName = (raw) => {
      let name = String(raw || '');
      try { name = decodeURIComponent(name); } catch {}
      name = name.replace(/\\/g, '/').split('/').pop() || '';
      name = name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/[<>:"|?*]/g, '_').trim().slice(0, 180);
      return name || 'file';
    };

    const readConfigFile = () => {
      try { return JSON.parse(fs.readFileSync(ctx.configPath, 'utf8')); } catch { return {}; }
    };
    const readSettings = () => {
      const file = readConfigFile();
      const stored = file && file.aiChat && typeof file.aiChat === 'object' ? file.aiChat : {};
      return normalizeSettings(stored, DEFAULTS);
    };
    const writeSettings = (next) => {
      const file = readConfigFile();
      file.aiChat = next;
      fs.writeFileSync(ctx.configPath, JSON.stringify(file, null, 2) + '\n', 'utf8');
      if (ctx.config && typeof ctx.config === 'object') ctx.config.aiChat = next;
    };
    // Make the current values visible to the built-in local admin config page.
    if (ctx.config && typeof ctx.config === 'object') ctx.config.aiChat = readSettings();

    // ---- in-memory rate limiter + usage counters -------------------------
    const hits = [];
    const stats = { requests: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, toolCalls: 0, lastRequestAt: null, lastError: null };
    let busy = false;
    const prune = (now = Date.now()) => {
      while (hits.length && hits[0] <= now - 3600_000) hits.shift();
    };
    const rateSnapshot = (cfg, now = Date.now()) => {
      prune(now);
      const minute = hits.filter((t) => t > now - 60_000);
      const hour = hits;
      const oldestMinute = minute.length ? minute[0] : now;
      const oldestHour = hour.length ? hour[0] : now;
      return {
        perMinute: cfg.ratePerMinute,
        perHour: cfg.ratePerHour,
        usedMinute: minute.length,
        usedHour: hour.length,
        remainingMinute: Math.max(0, cfg.ratePerMinute - minute.length),
        remainingHour: Math.max(0, cfg.ratePerHour - hour.length),
        resetMinuteAt: new Date(oldestMinute + 60_000).toISOString(),
        resetHourAt: new Date(oldestHour + 3600_000).toISOString(),
      };
    };
    const checkRate = (cfg, now = Date.now()) => {
      prune(now);
      const minute = hits.filter((t) => t > now - 60_000).length;
      const hour = hits.length;
      if (minute >= cfg.ratePerMinute) {
        return { ok: false, retryAfter: Math.max(1, Math.ceil(((hits.find((t) => t > now - 60_000) || now) + 60_000 - now) / 1000)), reason: 'minute' };
      }
      if (hour >= cfg.ratePerHour) {
        return { ok: false, retryAfter: Math.max(1, Math.ceil((hits[0] + 3600_000 - now) / 1000)), reason: 'hour' };
      }
      return { ok: true };
    };
    const acceptRate = (now = Date.now()) => { hits.push(now); };

    // ---- safe filesystem scope -------------------------------------------
    const scopeRoot = (scope) => (scope === 'library' ? libraryRoot : sharedRoot);
    const cleanRel = (rel) => String(rel ?? '').replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/\/+$/, '').trim();
    const posixJoin = (a, b) => (a ? `${a}/${b}` : b);
    const inside = (root, abs) => {
      const rel = path.relative(root, abs);
      return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
    };
    const safeAbs = (root, rel) => {
      const cleaned = cleanRel(rel);
      if (cleaned.includes('\0')) throw fail(400, 'bad_path', '路径包含非法字符');
      if (path.isAbsolute(cleaned) || /^[a-zA-Z]:/.test(cleaned) || path.posix.isAbsolute(cleaned)) throw fail(400, 'bad_path', '只允许相对路径');
      const abs = path.resolve(root, cleaned);
      if (!inside(root, abs)) throw fail(400, 'bad_path', '路径超出允许的根目录');
      return abs;
    };
    const assertRealInside = (root, abs) => {
      const realRoot = fs.realpathSync(root);
      let probe = abs;
      while (!fs.existsSync(probe)) {
        const parent = path.dirname(probe);
        if (parent === probe) break;
        probe = parent;
      }
      const real = fs.realpathSync(probe);
      if (!inside(realRoot, real)) throw fail(400, 'bad_path', '路径通过符号链接指向根目录之外');
    };
    const statOrNull = async (abs) => { try { return await fsp.stat(abs); } catch { return null; } };
    const fileKind = (name) => {
      const ext = path.extname(name).toLowerCase();
      if (['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.bmp', '.tif', '.tiff', '.heic', '.heif'].includes(ext)) return 'image';
      if (['.mp3', '.flac', '.m4a', '.aac', '.ogg', '.opus', '.wav', '.wma', '.aiff', '.aif'].includes(ext)) return 'audio';
      if (['.mp4', '.webm', '.mov', '.m4v', '.mkv', '.avi', '.mpg', '.mpeg', '.ogv', '.3gp'].includes(ext)) return 'video';
      if (TEXT_EXT.has(ext)) return 'text';
      return 'other';
    };
    const collectRelFiles = async (root, limit = 2000) => {
      const out = [];
      const queue = [{ rel: '', depth: 0 }];
      while (queue.length && out.length < limit) {
        const item = queue.shift();
        const abs = safeAbs(root, item.rel);
        let entries;
        try { entries = await fsp.readdir(abs, { withFileTypes: true }); } catch { continue; }
        entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        for (const entry of entries) {
          if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
          const rel = posixJoin(item.rel, entry.name);
          if (entry.isDirectory() && item.depth < 12) queue.push({ rel, depth: item.depth + 1 });
          else if (entry.isFile()) out.push(rel);
          if (out.length >= limit) break;
        }
      }
      return out;
    };

    async function runTool(name, args, cfg) {
      const tools = allowedTools(cfg);
      if (!tools.some((t) => t.name === name)) return JSON.stringify({ ok: false, error: '工具未启用或不存在：' + name });
      const a = args && typeof args === 'object' ? args : {};
      const scope = a.scope === 'library' ? 'library' : 'shared';
      try {
        switch (name) {
          case 'save_attachment': {
            const meta = readAttachmentMeta(a.attachment_id);
            const buffer = readAttachmentBuffer(a.attachment_id);
            if (!meta || !buffer) return JSON.stringify({ ok: false, error: '附件不存在或已过期' });
            const target = a.target === 'library' ? 'library' : 'shared';
            const root = target === 'library' ? libraryRoot : sharedRoot;
            const rel = cleanRel(a.path || '') || meta.name;
            if (!rel) return JSON.stringify({ ok: false, error: '目标路径不能为空' });
            let abs = safeAbs(root, rel);
            assertRealInside(root, abs);
            const ext = path.extname(abs).toLowerCase();
            if (target === 'library' && !MEDIA_EXT.has(ext) && ext !== '.lrc') {
              return JSON.stringify({ ok: false, error: '媒体库只接受图片、音频、视频或 LRC；其他文件请保存到 shared 共享区' });
            }
            if (fs.existsSync(abs)) {
              if (!a.overwrite && target === 'library') {
                const base = abs.slice(0, abs.length - ext.length);
                for (let i = 2; i < 1000; i++) {
                  const candidate = `${base} (${i})${ext}`;
                  if (!fs.existsSync(candidate)) { abs = candidate; break; }
                }
              } else if (!a.overwrite) {
                return JSON.stringify({ ok: false, error: '目标已存在；如确需覆盖请传 overwrite=true' });
              }
            }
            if (!inside(root, abs)) return JSON.stringify({ ok: false, error: '目标路径非法' });
            await fsp.mkdir(path.dirname(abs), { recursive: true });
            assertRealInside(root, abs);
            await fsp.writeFile(abs, buffer);
            if (target === 'library') { try { ctx.library.scan({ background: true }); } catch {} }
            return JSON.stringify({ ok: true, attachmentId: meta.id, name: meta.name, target, path: path.relative(root, abs).split(path.sep).join('/'), bytes: buffer.length, scanStarted: target === 'library' });
          }
          case 'library_overview': {
            const info = ctx.library.info || {};
            const cols = (ctx.library.collections() || []).slice(0, 100).map((c) => ({
              name: c.name, rel: c.rel ?? c.id, kind: c.kind, items: c.items?.length ?? c.count ?? 0, bytes: c.bytes ?? 0,
            }));
            const sharedFiles = await collectRelFiles(sharedRoot, 500);
            return JSON.stringify({ library: { rootName: info.rootName, counts: info.counts, collections: cols }, shared: { rootName: path.basename(sharedRoot), files: sharedFiles.length, sample: sharedFiles.slice(0, 20) } });
          }
          case 'list_files': {
            const root = scopeRoot(scope);
            const rel = cleanRel(a.path || '');
            const abs = safeAbs(root, rel);
            assertRealInside(root, abs);
            const st = await statOrNull(abs);
            if (!st) return JSON.stringify({ ok: false, error: '路径不存在', scope, path: rel });
            if (st.isFile()) return JSON.stringify({ ok: true, scope, path: rel, type: 'file', size: st.size, kind: fileKind(abs) });
            const limit = numberIn(a.limit, 80, 1, 200, true);
            const recursive = Boolean(a.recursive);
            const entries = [];
            const queue = [{ rel, depth: 0 }];
            let truncated = false;
            while (queue.length && entries.length < limit) {
              const item = queue.shift();
              const dirAbs = safeAbs(root, item.rel);
              let list;
              try { list = await fsp.readdir(dirAbs, { withFileTypes: true }); } catch { continue; }
              list.sort((x, y) => (Number(y.isDirectory()) - Number(x.isDirectory())) || x.name.localeCompare(y.name, undefined, { numeric: true }));
              for (const entry of list) {
                if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
                if (entry.isSymbolicLink()) continue;
                const childRel = posixJoin(item.rel, entry.name);
                const childAbs = path.join(dirAbs, entry.name);
                const st2 = await statOrNull(childAbs);
                if (!st2) continue;
                entries.push({ scope, path: childRel, name: entry.name, type: st2.isDirectory() ? 'dir' : 'file', size: st2.isDirectory() ? undefined : st2.size, kind: st2.isDirectory() ? undefined : fileKind(entry.name) });
                if (entries.length >= limit) { truncated = true; break; }
                if (recursive && st2.isDirectory() && item.depth < 4) queue.push({ rel: childRel, depth: item.depth + 1 });
              }
            }
            return JSON.stringify({ ok: true, scope, path: rel || '.', entries, truncated });
          }
          case 'search_files': {
            const query = String(a.query ?? '').trim().toLowerCase();
            if (!query) return JSON.stringify({ ok: false, error: 'query 不能为空' });
            const wantedScope = ['library', 'shared', 'all'].includes(a.scope) ? a.scope : 'all';
            const wantedKind = ['image', 'audio', 'video', 'text', 'other'].includes(a.kind) ? a.kind : 'any';
            const limit = numberIn(a.limit, 20, 1, 80, true);
            const roots = wantedScope === 'all' ? ['library', 'shared'] : [wantedScope];
            const results = [];
            for (const sc of roots) {
              const root = scopeRoot(sc);
              const files = await collectRelFiles(root, 3000);
              for (const rel of files) {
                const base = path.posix.basename(rel);
                if (!base.toLowerCase().includes(query)) continue;
                const kind = fileKind(base);
                if (wantedKind !== 'any' && kind !== wantedKind) continue;
                const abs = safeAbs(root, rel);
                const st = await statOrNull(abs);
                if (!st || !st.isFile()) continue;
                results.push({ scope: sc, path: rel, name: base, size: st.size, kind });
                if (results.length >= limit) break;
              }
              if (results.length >= limit) break;
            }
            return JSON.stringify({ ok: true, query, results, truncated: results.length >= limit });
          }
          case 'read_text_file': {
            const root = scopeRoot(scope);
            const rel = cleanRel(a.path || '');
            if (!rel) return JSON.stringify({ ok: false, error: 'path 不能为空' });
            const abs = safeAbs(root, rel);
            assertRealInside(root, abs);
            const st = await statOrNull(abs);
            if (!st || !st.isFile()) return JSON.stringify({ ok: false, error: '文件不存在' });
            const ext = path.extname(abs).toLowerCase();
            if (!TEXT_EXT.has(ext)) return JSON.stringify({ ok: false, error: `不支持读取该文件类型 ${ext || '(无扩展名)'}，仅支持文本文件` });
            const maxBytes = numberIn(a.max_bytes, 16000, 1000, 64000, true);
            if (st.size > maxBytes * 8) return JSON.stringify({ ok: false, error: `文件过大（${st.size} 字节），请缩小读取范围或提高 max_bytes` });
            const buf = await fsp.readFile(abs);
            const slice = buf.subarray(0, maxBytes);
            if (slice.includes(0)) return JSON.stringify({ ok: false, error: '文件看起来是二进制内容，拒绝读取' });
            const text = slice.toString('utf8');
            return JSON.stringify({ ok: true, scope, path: rel, bytes: st.size, truncated: buf.length > maxBytes, text });
          }
          case 'write_text_file': {
            if (scope !== 'shared') return JSON.stringify({ ok: false, error: '只能写 shared 共享区，library 为只读' });
            const rel = cleanRel(a.path || '');
            if (!rel) return JSON.stringify({ ok: false, error: 'path 不能为空' });
            const abs = safeAbs(sharedRoot, rel);
            assertRealInside(sharedRoot, abs);
            const ext = path.extname(abs).toLowerCase();
            if (!TEXT_EXT.has(ext)) return JSON.stringify({ ok: false, error: '仅允许写入文本扩展名（.txt/.md/.lrc/.json/.mjs/.css/.html/.csv/.log 等）' });
            const content = String(a.content ?? '');
            const bytes = Buffer.byteLength(content, 'utf8');
            if (bytes > 240_000) return JSON.stringify({ ok: false, error: 'content 超过 240KB 上限' });
            await fsp.mkdir(path.dirname(abs), { recursive: true });
            assertRealInside(sharedRoot, abs);
            const mode = a.mode === 'append' ? 'a' : 'w';
            await fsp.writeFile(abs, content, { encoding: 'utf8', flag: mode });
            const st = await fsp.stat(abs);
            return JSON.stringify({ ok: true, scope: 'shared', path: rel, bytesWritten: bytes, size: st.size, mode: mode === 'a' ? 'append' : 'overwrite' });
          }
          case 'create_folder': {
            if (scope !== 'shared') return JSON.stringify({ ok: false, error: '只能创建共享区文件夹' });
            const rel = cleanRel(a.path || '');
            if (!rel) return JSON.stringify({ ok: false, error: 'path 不能为空' });
            const abs = safeAbs(sharedRoot, rel);
            assertRealInside(sharedRoot, abs);
            await fsp.mkdir(abs, { recursive: true });
            return JSON.stringify({ ok: true, scope: 'shared', path: rel, created: true });
          }
          case 'move_file': {
            if (scope !== 'shared') return JSON.stringify({ ok: false, error: '只能移动 shared 共享区文件' });
            const fromRel = cleanRel(a.from || '');
            const toRel = cleanRel(a.to || '');
            if (!fromRel || !toRel) return JSON.stringify({ ok: false, error: 'from 和 to 不能为空' });
            const fromAbs = safeAbs(sharedRoot, fromRel);
            const toAbs = safeAbs(sharedRoot, toRel);
            assertRealInside(sharedRoot, fromAbs);
            assertRealInside(sharedRoot, toAbs);
            const fsStat = await statOrNull(fromAbs);
            if (!fsStat) return JSON.stringify({ ok: false, error: '源文件不存在' });
            const destStat = await statOrNull(toAbs);
            if (destStat) {
              if (!a.overwrite) return JSON.stringify({ ok: false, error: '目标已存在；如确需覆盖文件请传 overwrite=true' });
              if (destStat.isDirectory()) return JSON.stringify({ ok: false, error: '目标是目录，拒绝覆盖' });
              if (fsStat.isDirectory()) return JSON.stringify({ ok: false, error: '不能用目录覆盖文件' });
              await fsp.unlink(toAbs);
            }
            await fsp.mkdir(path.dirname(toAbs), { recursive: true });
            assertRealInside(sharedRoot, toAbs);
            await fsp.rename(fromAbs, toAbs);
            return JSON.stringify({ ok: true, scope: 'shared', from: fromRel, to: toRel, type: fsStat.isDirectory() ? 'dir' : 'file' });
          }
          case 'delete_file': {
            if (scope !== 'shared') return JSON.stringify({ ok: false, error: '只能删除 shared 共享区文件' });
            const rel = cleanRel(a.path || '');
            if (!rel) return JSON.stringify({ ok: false, error: 'path 不能为空' });
            const abs = safeAbs(sharedRoot, rel);
            assertRealInside(sharedRoot, abs);
            const st = await statOrNull(abs);
            if (!st) return JSON.stringify({ ok: false, error: '文件不存在' });
            if (!st.isFile()) return JSON.stringify({ ok: false, error: '只允许删除单个文件，拒绝删除目录' });
            await fsp.unlink(abs);
            return JSON.stringify({ ok: true, scope: 'shared', path: rel, deleted: true });
          }
          case 'import_shared_to_library': {
            if (scope !== 'shared') return JSON.stringify({ ok: false, error: '只能从 shared 导入' });
            const rel = cleanRel(a.path || '');
            if (!rel) return JSON.stringify({ ok: false, error: 'path 不能为空' });
            const abs = safeAbs(sharedRoot, rel);
            assertRealInside(sharedRoot, abs);
            const st = await statOrNull(abs);
            if (!st || !st.isFile()) return JSON.stringify({ ok: false, error: '共享区文件不存在' });
            const ext = path.extname(abs).toLowerCase();
            if (!MEDIA_EXT.has(ext) && ext !== '.lrc') return JSON.stringify({ ok: false, error: '只有图片、音频、视频或 LRC 可以导入媒体库' });
            const name = path.basename(abs);
            let dest = path.join(libraryRoot, name);
            if (fs.existsSync(dest)) {
              const base = name.slice(0, name.length - ext.length);
              for (let i = 2; i < 1000; i++) {
                const candidate = path.join(libraryRoot, `${base} (${i})${ext}`);
                if (!fs.existsSync(candidate)) { dest = candidate; break; }
              }
            }
            if (!inside(libraryRoot, dest)) return JSON.stringify({ ok: false, error: '目标路径非法' });
            try { await fsp.rename(abs, dest); } catch (error) {
              if (error && error.code === 'EXDEV') { await fsp.copyFile(abs, dest); await fsp.unlink(abs); } else throw error;
            }
            try { ctx.library.scan({ background: true }); } catch {}
            return JSON.stringify({ ok: true, from: rel, to: path.relative(libraryRoot, dest).split(path.sep).join('/'), imported: true, scanStarted: true });
          }
          default:
            return JSON.stringify({ ok: false, error: '未知工具：' + name });
        }
      } catch (error) {
        return JSON.stringify({ ok: false, error: error.message || '工具执行失败' });
      }
    }

    // ---- provider protocols ---------------------------------------------
    const systemPromptFor = (cfg) => {
      const parts = [TOP_SYSTEM_PROMPT];
      if (cfg.agentEnabled) parts.push(AGENT_SYSTEM_PROMPT);
      if (!cfg.agentEnabled) parts.push('当前未启用文件工具；不要声称已经读取或修改了任何文件。');
      if (cfg.systemPrompt.trim()) parts.push('用户附加的系统提示词：\n' + cfg.systemPrompt.trim());
      return parts.join('\n\n');
    };
    const endpointFor = (cfg) => {
      const base = cfg.baseUrl.replace(/\/+$/, '');
      if (cfg.protocol === 'anthropic') {
        if (/\/messages$/i.test(base)) return base;
        return /\/v1$/i.test(base) ? `${base}/messages` : `${base}/v1/messages`;
      }
      if (/\/chat\/completions$/i.test(base)) return base;
      return `${base}/chat/completions`;
    };
    const readJsonResponse = async (response) => {
      const raw = await response.text();
      let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch {}
      if (!response.ok) {
        const detail = data?.error?.message || data?.message || (typeof data?.error === 'string' ? data.error : raw.slice(0, 500)) || `HTTP ${response.status}`;
        const error = fail(response.status >= 400 && response.status < 600 ? response.status : 502, 'upstream_error', humanizeUpstream(response.status, detail));
        error.upstream = detail;
        throw error;
      }
      if (!data || typeof data !== 'object') throw fail(502, 'bad_upstream', '上游返回了非 JSON 内容');
      return data;
    };
    const humanizeUpstream = (status, detail) => {
      const prefix = status === 401 ? 'API Key 无效或无权限（401）' : status === 403 ? '上游拒绝访问（403）' : status === 404 ? '接口地址或模型不存在（404）' : status === 429 ? '上游模型限流（429）' : status >= 500 ? `上游服务错误（${status}）` : `上游请求失败（${status}）`;
      return `${prefix}：${String(detail || '').slice(0, 500)}`;
    };
    const requestUpstream = async (cfg, headers, body, outerSignal) => {
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; controller.abort(); }, cfg.requestTimeoutMs);
      const onAbort = () => controller.abort();
      if (outerSignal) {
        if (outerSignal.aborted) controller.abort();
        else outerSignal.addEventListener('abort', onAbort, { once: true });
      }
      try {
        const url = endpointFor(cfg);
        let response;
        try {
          response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: controller.signal });
        } catch (error) {
          if (timedOut) throw fail(504, 'upstream_timeout', `上游请求超时（${cfg.requestTimeoutMs}ms）`);
          if (controller.signal.aborted) throw fail(499, 'aborted', '请求已取消');
          throw fail(502, 'network_error', `无法连接上游：${error.message || error}`);
        }
        return await readJsonResponse(response);
      } finally {
        clearTimeout(timer);
        if (outerSignal) outerSignal.removeEventListener('abort', onAbort);
      }
    };
    const addUsage = (totals, data) => {
      const u = data?.usage || {};
      const input = Number(u.prompt_tokens ?? u.input_tokens ?? 0) || 0;
      const output = Number(u.completion_tokens ?? u.output_tokens ?? 0) || 0;
      totals.inputTokens += input;
      totals.outputTokens += output;
      totals.totalTokens += Number(u.total_tokens ?? (input + output)) || (input + output);
    };
    const traceOf = (trace, name, args, result, started) => {
      let parsedOk = true;
      try { parsedOk = JSON.parse(result)?.ok !== false; } catch {}
      trace.push({
        name,
        args: truncateValue(args),
        ok: parsedOk,
        durationMs: Date.now() - started,
        result: result.length > 1200 ? result.slice(0, 1200) + '…' : result,
      });
    };
    const truncateValue = (value, depth = 0) => {
      if (depth > 3) return '[…]';
      if (value === null || typeof value === 'number' || typeof value === 'boolean') return value;
      if (typeof value === 'string') return value.length > 300 ? value.slice(0, 300) + '…' : value;
      if (Array.isArray(value)) return value.slice(0, 8).map((v) => truncateValue(v, depth + 1));
      if (typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 12).map(([k, v]) => [k, truncateValue(v, depth + 1)]));
      return String(value);
    };
    const parseArgs = (raw) => {
      if (raw && typeof raw === 'object') return raw;
      try { return JSON.parse(String(raw || '{}')); } catch { return {}; }
    };
    const attachmentLabel = (meta) => {
      const kind = meta.kind === 'image' ? '图片附件' : meta.kind === 'pdf' ? 'PDF 附件' : meta.kind === 'text' ? '文本附件' : '文件附件';
      return `[${kind}: ${meta.name} | id=${meta.id} | ${meta.mime} | ${meta.size} 字节]`;
    };
    function buildOpenAIHistory(history) {
      let textBudget = 48000;
      return history.map((m) => {
        if (m.role !== 'user' || !Array.isArray(m.attachments) || !m.attachments.length) return { role: m.role, content: m.content };
        const blocks = [];
        if (m.content) blocks.push({ type: 'text', text: m.content });
        for (const id of m.attachments) {
          const meta = readAttachmentMeta(id);
          const buf = readAttachmentBuffer(id);
          if (!meta || !buf) { blocks.push({ type: 'text', text: `[附件 ${id} 已不存在或已过期]` }); continue; }
          const label = attachmentLabel(meta);
          if (meta.kind === 'image') {
            blocks.push({ type: 'text', text: label });
            blocks.push({ type: 'image_url', image_url: { url: `data:${meta.mime};base64,${buf.toString('base64')}` } });
          } else if (meta.kind === 'pdf') {
            blocks.push({ type: 'text', text: label });
            blocks.push({ type: 'file', file: { filename: meta.name, file_data: `data:application/pdf;base64,${buf.toString('base64')}` } });
          } else if (meta.kind === 'text') {
            const txt = buf.toString('utf8').replace(/\u0000/g, '');
            const limit = Math.max(0, Math.min(16000, textBudget, txt.length));
            textBudget -= limit;
            blocks.push({ type: 'text', text: `${label}\n${txt.slice(0, limit)}${txt.length > limit ? '\n…（内容过长，已截断）' : ''}` });
          } else {
            blocks.push({ type: 'text', text: `${label}\n这个二进制文件未直接作为模型内容解析；如用户要求保存或导入，请调用 save_attachment。` });
          }
        }
        return { role: 'user', content: blocks.length ? blocks : m.content };
      });
    }
    function buildAnthropicHistory(history) {
      let textBudget = 48000;
      const messages = [];
      const push = (role, content) => {
        const last = messages[messages.length - 1];
        if (last && last.role === role) {
          const a = Array.isArray(last.content) ? last.content : [{ type: 'text', text: last.content }];
          const b = Array.isArray(content) ? content : [{ type: 'text', text: content }];
          last.content = [...a, ...b];
        } else messages.push({ role, content });
      };
      for (const m of history) {
        const role = m.role === 'assistant' ? 'assistant' : 'user';
        let content = String(m.content || '');
        if (role === 'user' && Array.isArray(m.attachments) && m.attachments.length) {
          const blocks = [];
          if (content) blocks.push({ type: 'text', text: content });
          for (const id of m.attachments) {
            const meta = readAttachmentMeta(id);
            const buf = readAttachmentBuffer(id);
            if (!meta || !buf) { blocks.push({ type: 'text', text: `[附件 ${id} 已不存在或已过期]` }); continue; }
            const label = attachmentLabel(meta);
            if (meta.kind === 'image') {
              blocks.push({ type: 'text', text: label });
              blocks.push({ type: 'image', source: { type: 'base64', media_type: meta.mime, data: buf.toString('base64') } });
            } else if (meta.kind === 'pdf') {
              blocks.push({ type: 'text', text: label });
              blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: buf.toString('base64') } });
            } else if (meta.kind === 'text') {
              const txt = buf.toString('utf8').replace(/\u0000/g, '');
              const limit = Math.max(0, Math.min(16000, textBudget, txt.length));
              textBudget -= limit;
              blocks.push({ type: 'text', text: `${label}\n${txt.slice(0, limit)}${txt.length > limit ? '\n…（内容过长，已截断）' : ''}` });
            } else {
              blocks.push({ type: 'text', text: `${label}\n这个二进制文件未直接作为模型内容解析；如用户要求保存或导入，请调用 save_attachment。` });
            }
          }
          content = blocks.length ? blocks : content;
        }
        if (typeof content === 'string' && !content.trim()) continue;
        if (!messages.length && role === 'assistant') push('user', '你好');
        push(role, content);
      }
      if (!messages.length) push('user', '你好');
      if (messages[0].role !== 'user') messages.unshift({ role: 'user', content: '你好' });
      return messages;
    }

    async function runOpenAIChat(history, cfg, signal) {
      const messages = [{ role: 'system', content: systemPromptFor(cfg) }, ...buildOpenAIHistory(history)];
      const trace = [];
      const totals = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
      const tools = allowedTools(cfg);
      const maxSteps = cfg.maxToolSteps;
      let lastText = '';
      for (let step = 0; step <= maxSteps; step++) {
        const useTools = tools.length > 0 && step < maxSteps;
        const body = { model: cfg.model, messages, temperature: cfg.temperature };
        if (/^(o1|o3|o4)(-|$)/i.test(cfg.model)) body.max_completion_tokens = cfg.maxTokens;
        else body.max_tokens = cfg.maxTokens;
        if (useTools) { body.tools = tools.map(toolToOpenAI); body.tool_choice = 'auto'; }
        const data = await requestUpstream(cfg, cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}, body, signal);
        addUsage(totals, data);
        const message = data?.choices?.[0]?.message || {};
        const text = typeof message.content === 'string' ? message.content : Array.isArray(message.content) ? message.content.map((b) => b?.text || '').join('') : '';
        if (text.trim()) lastText = text.trim();
        const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
        if (!calls.length) return { reply: lastText || '(模型没有返回文本)', trace, ...totals };
        messages.push({ role: 'assistant', content: message.content ?? null, tool_calls: calls });
        for (const call of calls) {
          const name = call?.function?.name || '';
          const args = parseArgs(call?.function?.arguments);
          const started = Date.now();
          const result = await runTool(name, args, cfg);
          stats.toolCalls += 1;
          traceOf(trace, name, args, result, started);
          messages.push({ role: 'tool', tool_call_id: call.id || `call_${step}_${trace.length}`, name, content: result });
        }
      }
      return { reply: lastText || `已达到工具调用上限（${maxSteps} 步），没有生成最终回答。`, trace, ...totals };
    }

    async function runAnthropicChat(history, cfg, signal) {
      const messages = buildAnthropicHistory(history);
      const trace = [];
      const totals = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
      const tools = allowedTools(cfg);
      const maxSteps = cfg.maxToolSteps;
      let lastText = '';
      for (let step = 0; step <= maxSteps; step++) {
        const useTools = tools.length > 0 && step < maxSteps;
        const body = { model: cfg.model, max_tokens: cfg.maxTokens, system: systemPromptFor(cfg), messages, temperature: cfg.temperature };
        if (useTools) body.tools = tools.map(toolToAnthropic);
        const data = await requestUpstream(cfg, cfg.apiKey ? { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' } : { 'anthropic-version': '2023-06-01' }, body, signal);
        addUsage(totals, data);
        const content = Array.isArray(data?.content) ? data.content : [];
        const text = content.filter((b) => b?.type === 'text').map((b) => b.text || '').join('').trim();
        if (text) lastText = text;
        const uses = content.filter((b) => b?.type === 'tool_use');
        if (!uses.length) return { reply: lastText || '(模型没有返回文本)', trace, ...totals };
        messages.push({ role: 'assistant', content });
        const results = [];
        for (const use of uses) {
          const name = use?.name || '';
          const args = use?.input && typeof use.input === 'object' ? use.input : {};
          const started = Date.now();
          const result = await runTool(name, args, cfg);
          stats.toolCalls += 1;
          traceOf(trace, name, args, result, started);
          let isError = false;
          try { isError = JSON.parse(result)?.ok === false; } catch {}
          results.push({ type: 'tool_result', tool_use_id: use.id, content: result, is_error: isError });
        }
        messages.push({ role: 'user', content: results });
      }
      return { reply: lastText || `已达到工具调用上限（${maxSteps} 步），没有生成最终回答。`, trace, ...totals };
    }

    // ---- uploaded chat attachments --------------------------------------
    ctx.post('/attachments', async (req, res) => {
      try {
        if (!req.is('application/octet-stream')) return res.status(415).json({ error: 'bad_content_type', message: '附件上传需要使用 application/octet-stream' });
        const declared = Number(req.headers['content-length'] || 0);
        if (Number.isFinite(declared) && declared > MAX_ATTACHMENT_BYTES) return res.status(413).json({ error: 'too_large', message: `单个附件不能超过 ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB` });
        const chunks = [];
        let total = 0;
        for await (const chunk of req) {
          total += chunk.length;
          if (total > MAX_ATTACHMENT_BYTES) return res.status(413).json({ error: 'too_large', message: `单个附件不能超过 ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB` });
          chunks.push(chunk);
        }
        const buf = Buffer.concat(chunks);
        if (!buf.length) return res.status(400).json({ error: 'empty_file', message: '文件为空' });
        const name = sanitizeAttachmentName(req.headers['x-file-name'] || 'file');
        const ext = path.extname(name).toLowerCase();
        let mime = String(req.headers['x-file-type'] || '').split(';')[0].trim().toLowerCase();
        if (!/^[\w.+-]+\/[\w.+-]+$/.test(mime) || mime === 'application/octet-stream') mime = MIME_BY_EXT[ext] || 'application/octet-stream';
        const id = crypto.randomBytes(8).toString('hex');
        const meta = { id, name, mime, ext, kind: attachmentKind(name), size: buf.length, createdAt: new Date().toISOString() };
        await fsp.writeFile(attachmentDataPath(id), buf);
        await fsp.writeFile(attachmentMetaPath(id), JSON.stringify(meta));
        res.json({ ok: true, attachment: { ...meta, url: `/api/ext/ai-chat/attachments/${id}` } });
      } catch (error) {
        res.status(500).json({ error: 'attachment_failed', message: error.message || '上传失败' });
      }
    });
    ctx.get('/attachments/:id', (req, res) => {
      const meta = readAttachmentMeta(req.params.id);
      if (!meta) return res.status(404).json({ error: 'not_found' });
      res.setHeader('Content-Type', meta.mime || 'application/octet-stream');
      res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(meta.name || 'file')}`);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.sendFile(attachmentDataPath(meta.id), (error) => { if (error && !res.headersSent) res.status(404).end(); });
    });
    ctx.delete('/attachments/:id', async (req, res) => {
      const meta = readAttachmentMeta(req.params.id);
      if (!meta) return res.status(404).json({ error: 'not_found' });
      await Promise.all([fsp.unlink(attachmentDataPath(meta.id)).catch(() => {}), fsp.unlink(attachmentMetaPath(meta.id)).catch(() => {})]);
      res.json({ ok: true });
    });

    // ---- routes ----------------------------------------------------------
    ctx.get('/bootstrap', (req, res) => {
      const cfg = readSettings();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, presets: PRESETS, settings: publicSettings(cfg), rate: rateSnapshot(cfg), stats: { ...stats }, busy, tools: allowedTools(cfg).map((t) => t.name), defaults: publicSettings(DEFAULTS) });
    });
    ctx.get('/settings', (req, res) => {
      const cfg = readSettings();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, settings: publicSettings(cfg), rate: rateSnapshot(cfg), stats: { ...stats } });
    });
    ctx.put('/settings', (req, res) => {
      try {
        const current = readSettings();
        const incoming = req.body && typeof req.body === 'object' ? { ...req.body } : {};
        if (Object.prototype.hasOwnProperty.call(incoming, 'clearApiKey') && incoming.clearApiKey) {
          incoming.apiKey = '';
        } else if (incoming.apiKey === undefined || incoming.apiKey === null || String(incoming.apiKey).trim() === '') {
          delete incoming.apiKey;
        }
        delete incoming.clearApiKey;
        const next = normalizeSettings({ ...current, ...incoming }, current);
        if (!next.baseUrl) return res.status(400).json({ error: 'bad_base_url', message: '接口地址不能为空' });
        if (!/^https?:\/\//i.test(next.baseUrl)) return res.status(400).json({ error: 'bad_base_url', message: '接口地址必须以 http:// 或 https:// 开头' });
        if (!next.model) return res.status(400).json({ error: 'bad_model', message: '模型名称不能为空' });
        writeSettings(next);
        res.json({ ok: true, settings: publicSettings(next), rate: rateSnapshot(next), stats: { ...stats } });
      } catch (error) {
        res.status(error.status || 500).json({ error: error.code || 'settings_failed', message: error.message || '保存失败' });
      }
    });
    ctx.post('/usage/reset', (req, res) => {
      hits.length = 0;
      Object.assign(stats, { requests: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, toolCalls: 0, lastRequestAt: null, lastError: null });
      const cfg = readSettings();
      res.json({ ok: true, rate: rateSnapshot(cfg), stats: { ...stats } });
    });
    ctx.post('/chat', async (req, res) => {
      const cfg = readSettings();
      res.setHeader('Cache-Control', 'no-store');
      const cleanup = (headers = {}) => { for (const [k, v] of Object.entries(headers)) res.setHeader(k, String(v)); };
      if (!cfg.baseUrl || !/^https?:\/\//i.test(cfg.baseUrl) || !cfg.model) return res.status(400).json({ error: 'not_configured', message: '请先在右侧设置服务商、接口地址和模型。' });
      if (!cfg.apiKey && !isLocalBase(cfg.baseUrl) && cfg.provider !== 'ollama') return res.status(400).json({ error: 'missing_api_key', message: '请先在右侧设置 API Key。' });
      let history;
      try { history = cleanHistory(req.body?.messages, cfg.maxHistoryMessages); } catch (error) { return res.status(400).json({ error: 'bad_messages', message: error.message }); }
      if (!history.length) return res.status(400).json({ error: 'empty_messages', message: '请输入一条消息。' });
      if (busy) { cleanup({ 'Retry-After': '2' }); return res.status(429).json({ error: 'busy', message: '上一条请求还在处理，请稍候。' }); }
      const limited = checkRate(cfg);
      if (!limited.ok) {
        cleanup({ 'Retry-After': limited.retryAfter, 'X-RateLimit-Limit': limited.reason === 'minute' ? cfg.ratePerMinute : cfg.ratePerHour, 'X-RateLimit-Remaining': '0' });
        return res.status(429).json({ error: 'rate_limited', message: limited.reason === 'minute' ? `请求太频繁：每分钟最多 ${cfg.ratePerMinute} 次，请 ${limited.retryAfter} 秒后再试。` : `已达到每小时上限（${cfg.ratePerHour} 次），请稍后再试。`, retryAfter: limited.retryAfter, rate: rateSnapshot(cfg) });
      }
      const now = Date.now();
      acceptRate(now);
      stats.requests += 1;
      stats.lastRequestAt = new Date(now).toISOString();
      busy = true;
      const controller = new AbortController();
      res.on('close', () => { if (!res.writableEnded) controller.abort(); });
      const before = rateSnapshot(cfg);
      cleanup({
        'X-RateLimit-Limit': cfg.ratePerMinute,
        'X-RateLimit-Remaining': Math.max(0, before.remainingMinute - 1),
        'X-RateLimit-Reset': before.resetMinuteAt,
      });
      try {
        const result = cfg.protocol === 'anthropic'
          ? await runAnthropicChat(history, cfg, controller.signal)
          : await runOpenAIChat(history, cfg, controller.signal);
        stats.inputTokens += result.inputTokens || 0;
        stats.outputTokens += result.outputTokens || 0;
        stats.totalTokens += result.totalTokens || 0;
        stats.lastError = null;
        res.json({
          ok: true,
          reply: result.reply,
          trace: result.trace || [],
          usage: { inputTokens: result.inputTokens || 0, outputTokens: result.outputTokens || 0, totalTokens: result.totalTokens || 0 },
          model: cfg.model,
          provider: cfg.provider,
          protocol: cfg.protocol,
          rate: rateSnapshot(cfg),
          stats: { ...stats },
        });
      } catch (error) {
        const status = error.status && error.status >= 400 && error.status < 600 && error.status !== 499 ? error.status : error.status === 499 ? 499 : 502;
        stats.lastError = error.message || 'error';
        if (!res.headersSent) res.status(status).json({ error: error.code || 'chat_failed', message: error.message || 'AI 请求失败', rate: rateSnapshot(cfg), stats: { ...stats } });
      } finally {
        busy = false;
      }
    });

    function cleanHistory(input, maxMessages) {
      if (!Array.isArray(input)) return [];
      const cleaned = [];
      for (const m of input) {
        if (!m || !['user', 'assistant'].includes(m.role)) continue;
        let text = typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.map((b) => typeof b === 'string' ? b : b?.text || '').join('') : '';
        text = text.trim();
        const attachments = m.role === 'user' && Array.isArray(m.attachments)
          ? [...new Set(m.attachments.map((a) => typeof a === 'string' ? a : a?.id).filter((id) => ATTACH_ID_RE.test(String(id || '')) && readAttachmentMeta(id)))].slice(0, MAX_ATTACHMENTS_PER_MESSAGE)
          : [];
        if (!text && !attachments.length) continue;
        cleaned.push({ role: m.role, content: text.slice(0, 30000), ...(attachments.length ? { attachments } : {}) });
      }
      let trimmed = cleaned.slice(-Math.max(2, maxMessages));
      while (trimmed.length && trimmed[0].role !== 'user') trimmed.shift();
      // Keep the context bounded (roughly 120k chars) from the most recent turn.
      let budget = 120000;
      const out = [];
      for (let i = trimmed.length - 1; i >= 0; i--) {
        const len = trimmed[i].content.length;
        if (out.length && budget - len < 0) break;
        budget -= len;
        out.unshift(trimmed[i]);
      }
      while (out.length && out[0].role !== 'user') out.shift();
      return out;
    }

    return () => {
      try { if (busy) busy = false; } catch {}
    };
  },
};
