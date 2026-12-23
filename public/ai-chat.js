/* EFMD AI Chat panel (plugin id: ai-chat). Loaded by app.js. */
import { toast } from './assets/fx.js';

const API = '/api/ext/ai-chat';
const HISTORY_KEY = 'efmd.aiChat.history.v1';
const S = {
  presets: [],
  settings: null,
  rate: null,
  stats: null,
  messages: [],
  pending: [],
  loaded: false,
  loading: false,
  busy: false,
  uploading: false,
  settingsTouched: false,
};

let dialog = null;
let els = {};
let wired = false;

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel) => (dialog ? dialog.querySelector(sel) : null);
const kindLabel = (kind) => kind === 'image' ? '图片' : kind === 'pdf' ? 'PDF' : kind === 'text' ? '文本' : '文件';
const formatBytes = (n) => {
  const bytes = Number(n) || 0;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

function inlineFmt(line, inlineTokens) {
  let s = line.replace(/`([^`\n]+)`/g, (_, code) => {
    const i = inlineTokens.push(code) - 1;
    return `\u0000IL${i}\u0000`;
  });
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?;:，。！？；：]|$)/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return s;
}

// Small, dependency-free markdown renderer. Input is escaped before any HTML
// is produced, so model output cannot inject markup.
function mdToHtml(source) {
  let text = String(source ?? '').replace(/\r\n?/g, '\n').trim();
  if (!text) return '';
  const blocks = [];
  text = text.replace(/```([\w+-]*)\s*\n?([\s\S]*?)```/g, (_, lang, code) => {
    const i = blocks.push({ lang, code: code.replace(/\n$/, '') }) - 1;
    return `\u0000BLOCK${i}\u0000`;
  });
  const inlineTokens = [];
  const lines = text.split('\n');
  const out = [];
  let para = [];
  let list = null;
  const flushPara = () => {
    if (!para.length) return;
    out.push(`<p>${para.map((l) => inlineFmt(esc(l), inlineTokens)).join('<br>')}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    out.push(`<${list.tag}>${list.items.map((l) => `<li>${inlineFmt(esc(l), inlineTokens)}</li>`).join('')}</${list.tag}>`);
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const block = line.match(/^\u0000BLOCK(\d+)\u0000$/);
    if (block) {
      flushPara(); flushList();
      const item = blocks[Number(block[1])];
      out.push(`<pre><code${item.lang ? ` data-lang="${esc(item.lang)}"` : ''}>${esc(item.code)}</code></pre>`);
      continue;
    }
    if (!line.trim()) { flushPara(); flushList(); continue; }
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      flushPara(); flushList();
      const level = heading[1].length;
      out.push(`<h${level}>${inlineFmt(esc(heading[2]), inlineTokens)}</h${level}>`);
      continue;
    }
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    if (bullet) {
      flushPara();
      if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; }
      list.items.push(bullet[1]);
      continue;
    }
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (ordered) {
      flushPara();
      if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; }
      list.items.push(ordered[1]);
      continue;
    }
    const quote = line.match(/^>\s?(.*)$/);
    if (quote) { flushPara(); flushList(); out.push(`<blockquote>${inlineFmt(esc(quote[1]), inlineTokens)}</blockquote>`); continue; }
    flushList();
    para.push(line);
  }
  flushPara(); flushList();
  let html = out.join('');
  html = html.replace(/\u0000IL(\d+)\u0000/g, (_, i) => `<code>${esc(inlineTokens[Number(i)] ?? '')}</code>`);
  return html;
}

function updateRateDisplay() {
  const rate = S.rate;
  if (!els.rateLine) return;
  if (!rate) { els.rateLine.textContent = '限流状态：载入中…'; return; }
  els.rateLine.innerHTML = `限流：每分钟 <strong>${rate.usedMinute}/${rate.perMinute}</strong> · 每小时 <strong>${rate.usedHour}/${rate.perHour}</strong> · 本轮剩余 <strong>${rate.remainingMinute}</strong> 次`;
}
function updateBadge() {
  if (!els.badge) return;
  if (!S.settings) { els.badge.textContent = '载入中…'; els.badge.removeAttribute('data-ok'); return; }
  const preset = S.presets.find((p) => p.id === S.settings.provider);
  const name = preset?.name || S.settings.provider || 'AI';
  let local = false;
  try { local = ['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0'].includes(new URL(S.settings.baseUrl).hostname.toLowerCase()); } catch {}
  const ready = S.settings.hasKey || local || S.settings.provider === 'ollama';
  els.badge.dataset.ok = ready ? 'yes' : 'no';
  els.badge.textContent = `${name} · ${S.settings.model}${ready ? '' : ' · 未配置 Key'}`;
}
function updateContext() {
  if (!els.context) return;
  const count = S.messages.filter((m) => !m.error && ['user', 'assistant'].includes(m.role)).length;
  let text = `${count} 条上下文`;
  if (!S.settings) text += ' · 等待配置';
  else if (!S.settings.hasKey) text += ' · 待填写 API Key';
  if (S.busy) text += ' · 正在回复…';
  els.context.textContent = text;
}
function updateSendState() {
  if (!els.send || !els.input) return;
  const ready = S.pending.some((a) => !a.uploading);
  els.send.disabled = S.busy || S.uploading || (!els.input.value.trim() && !ready) || !S.settings;
  els.input.disabled = S.busy || !S.settings;
}

function traceHtml(trace) {
  if (!Array.isArray(trace) || !trace.length) return '';
  const items = trace.map((t) => {
    let args = '';
    try { args = JSON.stringify(t.args ?? {}); } catch {}
    if (args.length > 500) args = args.slice(0, 500) + '…';
    const result = String(t.result ?? '');
    return `<li><span class="ac-tool-name">${esc(t.name || 'tool')}</span><span class="${t.ok === false ? 'ac-tool-err' : 'ac-tool-ok'}">${t.ok === false ? '失败' : 'OK'}</span> <code>${esc(args)}</code><br><code>${esc(result.slice(0, 800))}</code></li>`;
  }).join('');
  return `<details class="ac-trace"><summary>Agent · ${trace.length} 步工具调用</summary><ol>${items}</ol></details>`;
}
function messageHtml(m, index) {
  if (m.role === 'user') {
    const files = Array.isArray(m.attachments) && m.attachments.length
      ? `<div class="ac-bubble-attachments">${m.attachments.map((a) => a.kind === 'image'
        ? `<a class="ac-msg-image-link" href="${esc(a.url || '')}" target="_blank" rel="noopener noreferrer"><img class="ac-msg-image" src="${esc(a.url || '')}" alt="${esc(a.name || '图片附件')}" loading="lazy"></a>`
        : `<span class="ac-file-chip">${esc(a.name || '附件')} · ${esc(kindLabel(a.kind))}${a.size ? ' · ' + esc(formatBytes(a.size)) : ''}</span>`).join('')}</div>`
      : '';
    const text = m.content ? `<div class="ac-msg-text">${esc(m.content)}</div>` : '';
    return `<article class="ac-msg ac-msg-user" data-ac-index="${index}"><div class="ac-msg-meta">YOU / 用户</div><div class="ac-bubble">${files}${text}</div></article>`;
  }
  const body = m.error ? esc(m.content) : mdToHtml(m.content);
  const usageBits = [];
  if (m.usage && (m.usage.inputTokens || m.usage.outputTokens)) usageBits.push(`↑${m.usage.inputTokens || 0} ↓${m.usage.outputTokens || 0}`);
  if (m.model) usageBits.push(m.model);
  if (m.durationMs) usageBits.push(`${(m.durationMs / 1000).toFixed(1)}s`);
  return `<article class="ac-msg ac-msg-assistant${m.error ? ' ac-error' : ''}" data-ac-index="${index}">` +
    `<div class="ac-msg-meta">AI / EFMD AGENT</div>` +
    `<div class="ac-bubble">${body || '（空回复）'}</div>` +
    traceHtml(m.trace) +
    (usageBits.length ? `<div class="ac-usage">${esc(usageBits.join(' · '))}</div>` : '') +
    `</article>`;
}
function welcomeHtml() {
  const examples = [
    '列出媒体库有哪些文件夹，各有多少文件？',
    '搜索文件名里带「星」的图片',
    '在共享区创建一个 ai-notes/ 文件夹',
    '读取共享区的 README 或文本文件，概括内容',
  ];
  return `<div class="ac-welcome"><p class="ef-eyebrow slash">Archive Assistant / AI Agent</p><h3>让 AI 读懂你的档案</h3>` +
    `<p>直接聊天，或点「附件」上传图片、PDF、文本 / 代码文件（也可以拖入或粘贴）。开启文件管理 Agent 后，还能让它查看媒体库、搜索文件，或在共享区创建、编辑与整理文件。<br>先从右侧设置服务商与 API Key 开始。</p>` +
    `<div class="ac-suggestions">${examples.map((x) => `<button type="button" class="ac-suggestion" data-ac-suggest="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`;
}
function renderMessages() {
  if (!els.messages) return;
  let html = '';
  if (!S.messages.length && !S.busy) html = welcomeHtml();
  else {
    html = S.messages.map((m, i) => messageHtml(m, i)).join('');
    if (S.busy) html += `<article class="ac-msg ac-msg-assistant ac-pending"><div class="ac-msg-meta">AI / EFMD AGENT</div><div class="ac-bubble"><span class="ac-typing"><i></i><i></i><i></i></span> 正在思考，必要时会调用文件工具…</div></article>`;
  }
  els.messages.innerHTML = html;
  requestAnimationFrame(() => { els.messages.scrollTop = els.messages.scrollHeight; });
  updateContext();
  updateSendState();
}

function loadHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(raw)) return;
    S.messages = raw.filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string').slice(-80);
  } catch { S.messages = []; }
}
function saveHistory() {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(S.messages.slice(-80))); } catch {}
}

function setSettingsOpen(open) {
  if (!dialog) return;
  dialog.classList.toggle('ac-settings-open', Boolean(open));
  els.settingsToggle?.setAttribute('aria-expanded', String(Boolean(open)));
}
function presetById(id) { return S.presets.find((p) => p.id === id) || null; }
function fillModelList(models) {
  if (!els.modelList) return;
  els.modelList.innerHTML = (models || []).map((m) => `<option value="${esc(m)}"></option>`).join('');
}
function updateKeyHelp(providerId) {
  const preset = presetById(providerId);
  if (!els.keyHelp) return;
  const url = preset?.keyUrl || '';
  els.keyHelp.innerHTML = url ? `在 <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(preset.name)} 控制台</a> 获取 Key；只保存在本机 config.json。` : 'Key 只保存在本机 config.json，不会返回给页面。';
  if (els.key) els.key.placeholder = S.settings?.hasKey && S.settings.provider === providerId
    ? `已保存 ${S.settings.apiKeyHint}（留空保持不变）`
    : `粘贴 API Key${preset?.keyHint ? '（' + preset.keyHint + '）' : ''}`;
}
function fillForm() {
  if (!S.settings) return;
  const s = S.settings;
  if (els.provider) els.provider.value = s.provider;
  const preset = presetById(s.provider);
  if (els.baseUrl) els.baseUrl.value = s.baseUrl || '';
  if (els.protocol) els.protocol.value = s.protocol || preset?.protocol || 'openai';
  fillModelList(preset?.models || []);
  if (els.model) els.model.value = s.model || '';
  if (els.systemPrompt) els.systemPrompt.value = s.systemPrompt || '';
  if (els.temperature) els.temperature.value = s.temperature;
  if (els.maxTokens) els.maxTokens.value = s.maxTokens;
  if (els.maxHistory) els.maxHistory.value = s.maxHistoryMessages;
  if (els.maxSteps) els.maxSteps.value = s.maxToolSteps;
  if (els.rpm) els.rpm.value = s.ratePerMinute;
  if (els.rph) els.rph.value = s.ratePerHour;
  if (els.agentEnabled) els.agentEnabled.checked = Boolean(s.agentEnabled);
  if (els.allowWrite) els.allowWrite.checked = Boolean(s.allowWrite);
  if (els.allowDelete) { els.allowDelete.checked = Boolean(s.allowDelete); els.allowDelete.disabled = !s.allowWrite; }
  if (els.key) els.key.value = '';
  if (els.clearKey) els.clearKey.checked = false;
  if (els.keyState) {
    els.keyState.dataset.has = s.hasKey ? 'yes' : 'no';
    els.keyState.textContent = s.hasKey ? `已保存密钥 ${s.apiKeyHint}` : '尚未配置密钥';
  }
  updateKeyHelp(s.provider);
  updateBadge();
  updateRateDisplay();
}

function collectForm() {
  const out = {
    provider: els.provider?.value || 'openai',
    protocol: els.protocol?.value || 'openai',
    baseUrl: els.baseUrl?.value.trim() || '',
    model: els.model?.value.trim() || '',
    systemPrompt: els.systemPrompt?.value || '',
    temperature: Number(els.temperature?.value),
    maxTokens: Number(els.maxTokens?.value),
    maxHistoryMessages: Number(els.maxHistory?.value),
    maxToolSteps: Number(els.maxSteps?.value),
    ratePerMinute: Number(els.rpm?.value),
    ratePerHour: Number(els.rph?.value),
    agentEnabled: Boolean(els.agentEnabled?.checked),
    allowWrite: Boolean(els.allowWrite?.checked),
    allowDelete: Boolean(els.allowDelete?.checked),
  };
  const typedKey = els.key?.value.trim() || '';
  if (typedKey) out.apiKey = typedKey;
  if (els.clearKey?.checked) out.clearApiKey = true;
  return out;
}

function setSettingsStatus(message, tone = '') {
  if (!els.settingsStatus) return;
  els.settingsStatus.textContent = message || '';
  els.settingsStatus.dataset.tone = tone;
}

function renderPendingAttachments() {
  if (!els.attachments) return;
  els.attachments.hidden = S.pending.length === 0;
  els.attachments.innerHTML = S.pending.map((a) => {
    if (a.uploading) {
      return `<div class="ac-attachment ac-attachment-uploading"><span class="ac-att-spinner"></span><span class="ac-att-name">${esc(a.name)}</span><span class="ac-att-kind">上传中…</span></div>`;
    }
    const thumb = a.kind === 'image' && a.url ? `<img src="${esc(a.url)}" alt="">` : `<span class="ac-att-icon">${esc(kindLabel(a.kind))}</span>`;
    return `<div class="ac-attachment">${thumb}<span class="ac-att-name" title="${esc(a.name)}">${esc(a.name)}</span><span class="ac-att-kind">${esc(formatBytes(a.size))}</span><button type="button" data-ac-remove="${esc(a.id)}" aria-label="移除 ${esc(a.name)}">×</button></div>`;
  }).join('');
}
function fileKindHint(file) {
  const name = String(file.name || '').toLowerCase();
  if (/\.(jpe?g|png|webp|gif)$/.test(name)) return 'image';
  if (/\.pdf$/.test(name)) return 'pdf';
  if (/\.(txt|md|markdown|lrc|json|mjs|js|cjs|css|html?|csv|tsv|log|ini|ya?ml|nfo|srt|vtt|xml|toml|cfg|conf|m3u8?)$/.test(name)) return 'text';
  return 'other';
}
async function handleFiles(files) {
  const list = Array.from(files || []).filter(Boolean);
  if (!list.length) return;
  if (!S.settings) { toast('AI 对话插件尚未就绪。'); return; }
  const room = 8 - S.pending.length;
  if (room <= 0) { toast('每轮最多附加 8 个文件。'); return; }
  S.uploading = true;
  let added = 0;
  for (const file of list) {
    if (added >= room) { toast('每轮最多附加 8 个文件，多余的已忽略。'); break; }
    if (file.size > 20 * 1024 * 1024) { toast(`${file.name} 超过 20MB，未上传。`); continue; }
    const tempId = `tmp-${Date.now()}-${added}-${Math.random().toString(36).slice(2)}`;
    S.pending.push({ id: tempId, name: file.name || 'file', size: file.size, kind: fileKindHint(file), url: '', uploading: true });
    added += 1;
    renderPendingAttachments();
    updateSendState();
    try {
      const response = await fetch(`${API}/attachments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name || 'file'), 'X-File-Type': file.type || '' },
        body: file,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || `上传失败（${response.status}）`);
      const idx = S.pending.findIndex((a) => a.id === tempId);
      if (idx >= 0) S.pending[idx] = data.attachment;
    } catch (error) {
      const idx = S.pending.findIndex((a) => a.id === tempId);
      if (idx >= 0) S.pending.splice(idx, 1);
      toast(error.message || '附件上传失败');
    }
    renderPendingAttachments();
    updateSendState();
  }
  S.uploading = S.pending.some((a) => a.uploading);
  renderPendingAttachments();
  updateSendState();
}
function removePendingAttachment(id) {
  const idx = S.pending.findIndex((a) => a.id === id);
  if (idx < 0) return;
  const item = S.pending[idx];
  if (item.uploading) return;
  S.pending.splice(idx, 1);
  renderPendingAttachments();
  updateSendState();
  fetch(`${API}/attachments/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
}

function handleProviderChange() {
  const id = els.provider?.value || 'openai';
  const preset = presetById(id);
  if (!preset) return;
  if (els.baseUrl) els.baseUrl.value = preset.baseUrl || '';
  if (els.protocol) els.protocol.value = preset.protocol || 'openai';
  if (els.model) els.model.value = preset.models?.[0] || '';
  fillModelList(preset.models || []);
  updateKeyHelp(id);
  setSettingsStatus('已填入预设；可修改地址与模型，然后保存。', '');
}

async function saveSettings(event) {
  event?.preventDefault();
  if (S.busy) return;
  setSettingsStatus('正在保存…', '');
  if (els.save) els.save.disabled = true;
  try {
    const response = await fetch(`${API}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(collectForm()),
    });
    let data = null;
    try { data = await response.json(); } catch {}
    if (!response.ok) throw new Error(data?.message || `保存失败（${response.status}）`);
    S.settings = data.settings;
    if (data.rate) S.rate = data.rate;
    if (data.stats) S.stats = data.stats;
    fillForm();
    updateBadge(); updateRateDisplay(); updateContext(); updateSendState();
    setSettingsStatus('已保存。', 'ok');
    toast('AI 设置已保存。');
  } catch (error) {
    setSettingsStatus(error.message || '保存失败', 'err');
    toast(error.message || 'AI 设置保存失败');
  } finally {
    if (els.save) els.save.disabled = false;
  }
}

async function resetUsage() {
  try {
    const res = await fetch(`${API}/usage/reset`, { method: 'POST' });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.message || '重置失败');
    S.rate = data.rate;
    S.stats = data.stats;
    updateRateDisplay(); updateContext();
    setSettingsStatus('已重置限流窗口和用量统计。', 'ok');
  } catch (error) { setSettingsStatus(error.message || '重置失败', 'err'); }
}

function autoResize() {
  if (!els.input) return;
  els.input.style.height = 'auto';
  els.input.style.height = Math.min(180, Math.max(46, els.input.scrollHeight)) + 'px';
}

async function sendMessage(event) {
  event?.preventDefault();
  if (S.busy || S.uploading || !S.settings) return;
  const text = (els.input?.value || '').trim();
  const ready = S.pending.filter((a) => !a.uploading);
  if (!text && !ready.length) return;
  if (!S.settings.hasKey) {
    let local = false;
    try { local = ['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0'].includes(new URL(S.settings.baseUrl).hostname.toLowerCase()); } catch {}
    if (!local && S.settings.provider !== 'ollama') {
      setSettingsOpen(true);
      setTimeout(() => els.key?.focus(), 50);
      setSettingsStatus('请先填写并保存 API Key。', 'err');
      toast('请先填写并保存 API Key。');
      return;
    }
  }
  const attachments = ready.map((a) => ({ id: a.id, name: a.name, mime: a.mime, kind: a.kind, size: a.size, url: a.url }));
  S.messages.push({ role: 'user', content: text, ...(attachments.length ? { attachments } : {}), ts: Date.now() });
  S.pending = [];
  renderPendingAttachments();
  saveHistory();
  if (els.input) { els.input.value = ''; autoResize(); }
  S.busy = true;
  renderMessages();
  const started = Date.now();
  try {
    const payload = S.messages.filter((m) => !m.error && ['user', 'assistant'].includes(m.role)).map((m) => ({
      role: m.role,
      content: m.content,
      ...(m.role === 'user' && Array.isArray(m.attachments) && m.attachments.length ? { attachments: m.attachments.map((a) => a.id) } : {}),
    }));
    const response = await fetch(`${API}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: payload }) });
    let data = null;
    try { data = await response.json(); } catch {}
    if (!response.ok) {
      const err = new Error(data?.message || `请求失败（${response.status}）`);
      err.data = data;
      throw err;
    }
    if (data.rate) S.rate = data.rate;
    if (data.stats) S.stats = data.stats;
    S.messages.push({
      role: 'assistant', content: data.reply || '', trace: Array.isArray(data.trace) ? data.trace : [],
      usage: data.usage || null, model: data.model || S.settings.model, provider: data.provider || S.settings.provider,
      ts: Date.now(), durationMs: Date.now() - started,
    });
    setSettingsStatus('', '');
  } catch (error) {
    if (error.data?.rate) S.rate = error.data.rate;
    const message = error.message || '请求失败';
    S.messages.push({ role: 'assistant', content: `请求失败：${message}`, error: true, ts: Date.now() });
    setSettingsStatus(message, 'err');
    // The error may be a missing/invalid API key: reveal the settings panel so it can be fixed immediately.
    if (/API Key|接口地址|模型名称|服务商|设置/i.test(message)) setSettingsOpen(true);
    toast(message);
  } finally {
    S.busy = false;
    saveHistory();
    renderMessages();
    updateBadge(); updateRateDisplay(); updateContext(); updateSendState();
    els.input?.focus();
  }
}

function clearChat() {
  if (!S.messages.length) return;
  if (!window.confirm('清空当前对话记录？')) return;
  S.messages = [];
  try { localStorage.removeItem(HISTORY_KEY); } catch {}
  renderMessages();
  toast('对话已清空。');
}

async function loadBootstrap() {
  if (S.loading) return;
  S.loading = true;
  try {
    const response = await fetch(`${API}/bootstrap`, { cache: 'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) throw new Error(data?.message || `插件读取失败（${response.status}）`);
    S.presets = data.presets || [];
    S.settings = data.settings;
    S.rate = data.rate;
    S.stats = data.stats;
    S.loaded = true;
    if (els.provider) {
      els.provider.innerHTML = S.presets.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
    }
    fillForm();
    updateBadge(); updateRateDisplay(); updateContext(); updateSendState();
  } catch (error) {
    S.settings = null;
    if (els.messages) els.messages.innerHTML = `<div class="ac-welcome"><p class="ef-eyebrow slash">Plugin Unavailable</p><h3>AI 对话插件未就绪</h3><p>${esc(error.message || '无法读取插件状态')}<br>请确认 <code>ai-chat</code> 插件已安装、启用，并在设置中填写 API Key。</p></div>`;
    if (els.settingsStatus) setSettingsStatus(error.message || '插件未加载', 'err');
    updateBadge();
  } finally { S.loading = false; }
}

function wire() {
  if (wired) return;
  wired = true;
  els.provider?.addEventListener('change', handleProviderChange);
  els.form?.addEventListener('submit', saveSettings);
  els.chatForm?.addEventListener('submit', sendMessage);
  els.attach?.addEventListener('click', () => els.file?.click());
  els.file?.addEventListener('change', async () => {
    if (els.file?.files?.length) await handleFiles(els.file.files);
    if (els.file) els.file.value = '';
  });
  els.attachments?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ac-remove]');
    if (button) removePendingAttachment(button.dataset.acRemove);
  });
  els.chatForm?.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types?.includes('Files')) { event.preventDefault(); els.chatForm.classList.add('ac-dragging'); }
  });
  els.chatForm?.addEventListener('dragleave', (event) => {
    if (!els.chatForm.contains(event.relatedTarget)) els.chatForm.classList.remove('ac-dragging');
  });
  els.chatForm?.addEventListener('drop', (event) => {
    event.preventDefault(); els.chatForm.classList.remove('ac-dragging');
    if (event.dataTransfer?.files?.length) handleFiles(event.dataTransfer.files);
  });
  els.input?.addEventListener('paste', (event) => {
    const files = Array.from(event.clipboardData?.files || []);
    if (files.length) { event.preventDefault(); handleFiles(files); }
  });
  els.input?.addEventListener('input', () => { autoResize(); updateSendState(); });
  els.input?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); sendMessage(); }
  });
  els.settingsToggle?.addEventListener('click', () => setSettingsOpen(!dialog.classList.contains('ac-settings-open')));
  els.sideClose?.addEventListener('click', () => setSettingsOpen(false));
  els.close?.addEventListener('click', () => dialog.close());
  els.resetUsage?.addEventListener('click', resetUsage);
  els.clearChat?.addEventListener('click', clearChat);
  els.allowWrite?.addEventListener('change', () => {
    if (els.allowDelete) { els.allowDelete.disabled = !els.allowWrite.checked; if (!els.allowWrite.checked) els.allowDelete.checked = false; }
  });
  els.messages?.addEventListener('click', (event) => {
    const b = event.target.closest('[data-ac-suggest]');
    if (!b) return;
    if (els.input) { els.input.value = b.dataset.acSuggest || ''; autoResize(); updateSendState(); els.input.focus(); }
  });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { S.settingsTouched = false; });
}

function ensureDialog() {
  if (dialog) return dialog;
  dialog = document.getElementById('ai-chat');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'ai-chat';
    dialog.className = 'ac-dialog';
    dialog.setAttribute('aria-labelledby', 'ac-title');
    document.body.appendChild(dialog);
  }
  dialog.innerHTML = `
    <div class="ac-shell">
      <header class="ac-head">
        <div class="ac-title-wrap">
          <p class="ef-eyebrow slash">EFMD / AI Agent</p>
          <h2 id="ac-title">AI 对话</h2>
        </div>
        <div class="ac-head-meta">
          <span class="ac-badge" id="ac-badge">载入中…</span>
          <button type="button" class="ac-icon-btn" id="ac-settings-toggle" aria-expanded="false" aria-controls="ac-settings">设置</button>
          <button class="icon-close" type="button" id="ac-close" aria-label="关闭 AI 对话">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>
          </button>
        </div>
      </header>
      <div class="ac-body">
        <section class="ac-main" aria-label="对话">
          <div class="ac-messages" id="ac-messages" aria-live="polite"></div>
          <form class="ac-composer" id="ac-chat-form">
            <div class="ac-attachments" id="ac-attachments" hidden></div>
            <div class="ac-input-row">
              <input type="file" id="ac-file" multiple hidden data-no-i18n />
              <button type="button" class="ac-attach" id="ac-attach" title="添加图片或其他文件" aria-label="添加图片或其他文件">附件</button>
              <textarea id="ac-input" rows="1" placeholder="向 AI 提问，或让它整理共享区文件…" aria-label="输入消息" data-no-i18n></textarea>
              <button class="ef-btn ac-send" type="submit" id="ac-send" disabled>发送</button>
            </div>
            <div class="ac-composer-foot">
              <span class="ac-context" id="ac-context">0 条上下文</span>
              <button type="button" class="ac-head-reset" id="ac-clear" style="border:0;background:transparent;color:var(--ef-ink-2);font:600 .62rem/1.4 var(--ef-font-ui);cursor:pointer">清空对话</button>
            </div>
          </form>
        </section>
        <aside class="ac-side" id="ac-settings" aria-label="AI 设置">
          <div class="ac-side-head">
            <p class="ef-eyebrow slash">Model &amp; Agent</p>
            <button type="button" class="ac-side-close" id="ac-settings-close">收起</button>
          </div>
          <form id="ac-settings-form">
            <fieldset>
              <legend>服务商</legend>
              <label class="ac-field">预设服务商
                <select id="ac-provider"></select>
              </label>
              <label class="ac-field">接口地址（Base URL）
                <input id="ac-base-url" type="text" spellcheck="false" placeholder="https://api.openai.com/v1" data-no-i18n />
              </label>
              <div class="ac-grid2">
                <label class="ac-field">协议
                  <select id="ac-protocol"><option value="openai">OpenAI 标准</option><option value="anthropic">Anthropic 标准</option></select>
                </label>
                <label class="ac-field">模型
                  <input id="ac-model" type="text" list="ac-models" spellcheck="false" placeholder="gpt-4.1-mini" data-no-i18n />
                  <datalist id="ac-models"></datalist>
                </label>
              </div>
              <label class="ac-field">API Key
                <input id="ac-key" type="password" autocomplete="off" spellcheck="false" placeholder="粘贴 API Key" data-no-i18n />
              </label>
              <span class="ac-key-state" id="ac-key-state" data-has="no">尚未配置密钥</span>
              <label class="ac-check"><input id="ac-clear-key" type="checkbox" /> 清除已保存的密钥</label>
              <span class="ac-hint" id="ac-key-help"></span>
            </fieldset>
            <fieldset>
              <legend>行为</legend>
              <label class="ac-field">系统提示词（附加）
                <textarea id="ac-system-prompt" rows="3" placeholder="例如：回答时优先给出可执行的步骤，使用中文。" data-no-i18n></textarea>
              </label>
              <span class="ac-hint">任意文件都可上传（每轮最多 8 个、单个最大 20MB，可拖入或粘贴）。图片（jpg / png / webp / gif）、PDF、文本 / 代码文件会直接作为模型上下文；其他二进制文件可让 Agent 保存到共享区。</span>
              <div class="ac-grid3">
                <label class="ac-field">Temperature<input id="ac-temperature" type="number" min="0" max="2" step="0.1" /></label>
                <label class="ac-field">最大输出<input id="ac-max-tokens" type="number" min="16" max="65536" step="16" /></label>
                <label class="ac-field">历史条数<input id="ac-max-history" type="number" min="2" max="100" /></label>
              </div>
            </fieldset>
            <fieldset>
              <legend>文件管理 Agent</legend>
              <label class="ac-check"><input id="ac-agent" type="checkbox" /> 启用工具调用（读取媒体库 / 共享区）</label>
              <label class="ac-check"><input id="ac-write" type="checkbox" /> 允许在共享区写入、创建文件夹、移动与导入</label>
              <label class="ac-check"><input id="ac-delete" type="checkbox" /> 允许删除共享区的单个文件（谨慎）</label>
              <span class="ac-hint">上传附件后，可以让我“把这张图片保存到媒体库”或“把这个文件存到共享区”，Agent 会调用 <code>save_attachment</code>。</span>
              <label class="ac-field">最多工具步数
                <input id="ac-max-steps" type="number" min="0" max="12" />
              </label>
              <span class="ac-hint">媒体库 library 只读；写入仅限 shared 共享区。工具会拒绝 ../、绝对路径和越界符号链接。</span>
            </fieldset>
            <fieldset>
              <legend>限流</legend>
              <div class="ac-grid2">
                <label class="ac-field">每分钟最多请求<input id="ac-rpm" type="number" min="1" max="600" /></label>
                <label class="ac-field">每小时最多请求<input id="ac-rph" type="number" min="1" max="100000" /></label>
              </div>
              <div class="ac-rate-box" id="ac-rate-line">限流状态：载入中…</div>
              <div class="ac-actions">
                <button type="button" class="ac-btn" id="ac-reset-usage">重置用量</button>
              </div>
            </fieldset>
            <div class="ac-actions">
              <button type="submit" class="ac-btn primary" id="ac-save">保存设置</button>
            </div>
            <div class="ac-status-line" id="ac-settings-status" aria-live="polite"></div>
          </form>
        </aside>
      </div>
    </div>`;
  els = {
    badge: $('#ac-badge'), settingsToggle: $('#ac-settings-toggle'), close: $('#ac-close'),
    messages: $('#ac-messages'), chatForm: $('#ac-chat-form'), input: $('#ac-input'), send: $('#ac-send'),
    attach: $('#ac-attach'), file: $('#ac-file'), attachments: $('#ac-attachments'),
    context: $('#ac-context'), clearChat: $('#ac-clear'), form: $('#ac-settings-form'), sideClose: $('#ac-settings-close'),
    provider: $('#ac-provider'), baseUrl: $('#ac-base-url'), protocol: $('#ac-protocol'), model: $('#ac-model'), modelList: $('#ac-models'),
    key: $('#ac-key'), clearKey: $('#ac-clear-key'), keyState: $('#ac-key-state'), keyHelp: $('#ac-key-help'),
    systemPrompt: $('#ac-system-prompt'), temperature: $('#ac-temperature'), maxTokens: $('#ac-max-tokens'), maxHistory: $('#ac-max-history'),
    agentEnabled: $('#ac-agent'), allowWrite: $('#ac-write'), allowDelete: $('#ac-delete'), maxSteps: $('#ac-max-steps'),
    rpm: $('#ac-rpm'), rph: $('#ac-rph'), rateLine: $('#ac-rate-line'), resetUsage: $('#ac-reset-usage'),
    save: $('#ac-save'), settingsStatus: $('#ac-settings-status'),
  };
  wire();
  return dialog;
}

export function openAiChat() {
  ensureDialog();
  if (!dialog.open) {
    dialog.showModal();
    setSettingsOpen(window.innerWidth > 900);
    if (!S.loaded) loadBootstrap(); else fillForm();
    renderPendingAttachments();
    renderMessages();
    updateContext(); updateSendState();
    setTimeout(() => els.input?.focus(), 60);
  }
}
