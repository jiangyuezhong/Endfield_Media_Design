import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ROLES } from './security.js';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

const page = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>EFMD 本机配置</title>
<style>
:root { --paper:#f3f1ea; --ink:#161616; --muted:#6f6d64; --rule:#d8d4c8; --signal:#ffb31f; --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; --ui:'Segoe UI','Microsoft YaHei',sans-serif; }
* { box-sizing:border-box; }
body { margin:0; background:var(--paper); color:var(--ink); font:14px/1.6 var(--ui); }
main { max-width:960px; margin:0 auto; padding:40px 24px 80px; }
header { border-bottom:1px solid var(--ink); padding-bottom:18px; margin-bottom:24px; display:flex; justify-content:space-between; gap:20px; align-items:end; }
h1 { font-size:32px; margin:4px 0 0; letter-spacing:-0.02em; }
.eyebrow { margin:0; font:700 10px/1.5 var(--mono); letter-spacing:.14em; color:var(--muted); }
.flag { display:inline-block; padding:4px 8px; background:var(--signal); font:700 10px/1 var(--mono); letter-spacing:.08em; }
section { background:#faf8f2; border:1px solid var(--ink); padding:20px; margin:18px 0; }
h2 { font-size:16px; margin:0 0 4px; }
p.hint { color:var(--muted); margin:0 0 16px; font-size:12px; }
label { display:block; font:600 11px/1.4 var(--mono); letter-spacing:.05em; color:var(--muted); margin:12px 0 4px; }
input, select { width:100%; min-height:36px; border:1px solid var(--ink); border-radius:0; background:var(--paper); padding:7px 9px; font:14px/1.3 var(--ui); color:var(--ink); }
input[type=checkbox] { width:18px; height:18px; min-height:0; }
.row { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
.row.three { grid-template-columns:1fr 1fr 1fr; }
.check { display:flex; align-items:center; gap:8px; margin-top:16px; font:600 13px/1.4 var(--ui); color:var(--ink); }
button { border:1px solid var(--ink); background:var(--ink); color:var(--paper); padding:8px 14px; font:600 12px/1 var(--ui); cursor:pointer; }
button:hover { background:var(--signal); color:var(--ink); }
button.ghost { background:transparent; color:var(--ink); }
button.danger { background:transparent; color:#a33; border-color:#a33; }
table { width:100%; border-collapse:collapse; margin-top:10px; }
th, td { text-align:left; border-bottom:1px solid var(--rule); padding:9px 6px; font-size:13px; }
th { font:700 10px/1.4 var(--mono); letter-spacing:.06em; color:var(--muted); }
code { font:12px/1.4 var(--mono); }
.status { margin-top:12px; min-height:20px; color:var(--muted); font-size:12px; }
.status.ok { color:#226b3a; }
.status.err { color:#a33; }
.user-form { display:grid; grid-template-columns:1.2fr 1fr 1.4fr auto; gap:10px; align-items:end; margin-top:14px; }
.user-form label { margin:0; }
@media (max-width:700px) { .row,.row.three,.user-form { grid-template-columns:1fr; } header { display:block; } table { font-size:12px; } }
</style>
</head>
<body>
<main>
  <header>
    <div><p class="eyebrow">EFMD / LOCAL CONTROL</p><h1>本机配置</h1></div>
    <span class="flag">127.0.0.1 ONLY</span>
  </header>
  <p class="hint">这个页面只监听回环地址，不经过公网服务。修改会立即生效；启用登录前请先创建至少一个管理员。</p>

  <section>
    <h2>登录与权限</h2>
    <p class="hint">角色：admin 全部权限；editor 可上传/删除；viewer 只读。</p>
    <div class="row">
      <div><label>会话有效期（小时）</label><input id="sessionHours" type="number" min="1" max="8760" /></div>
      <div class="check"><input id="authEnabled" type="checkbox" /><span>启用登录</span></div>
    </div>
    <div class="status" id="authStatus"></div>
  </section>

  <section>
    <h2>请求限速</h2>
    <p class="hint">按客户端 IP 统计；登录接口使用单独的更严格窗口。</p>
    <div class="row three">
      <div><label>普通窗口（毫秒）</label><input id="windowMs" type="number" min="1000" max="3600000" /></div>
      <div><label>普通窗口上限</label><input id="max" type="number" min="1" max="100000" /></div>
      <div><label>登录窗口（毫秒）</label><input id="loginWindowMs" type="number" min="1000" max="3600000" /></div>
    </div>
    <div class="row">
      <div><label>登录窗口上限</label><input id="loginMax" type="number" min="1" max="1000" /></div>
      <div style="display:flex;align-items:end"><button id="saveSettings">保存设置</button></div>
    </div>
    <div class="status" id="settingsStatus"></div>
  </section>

  <section>
    <h2>用户</h2>
    <p class="hint">密码不会回显，只会保存 scrypt 哈希。留空密码表示不修改现有密码。</p>
    <table><thead><tr><th>用户名</th><th>角色</th><th>创建时间</th><th></th></tr></thead><tbody id="users"></tbody></table>
    <div class="user-form">
      <div><label>用户名</label><input id="newUser" autocomplete="off" /></div>
      <div><label>角色</label><select id="newRole"><option value="viewer">viewer</option><option value="editor">editor</option><option value="admin">admin</option></select></div>
      <div><label>密码（至少 6 位）</label><input id="newPass" type="password" autocomplete="new-password" /></div>
      <div><button id="addUser">添加 / 更新</button></div>
    </div>
    <div class="status" id="userStatus"></div>
  </section>

  <section>
    <h2>插件</h2>
    <p class=hint>插件是 <code>extensions/*.mjs</code> 模块，挂载在 <code>/api/ext/&lt;id&gt;</code>。安装、启用、停用、删除需要重启服务生效；配置保存后立即生效。</p>
    <table><thead><tr><th>插件</th><th>版本</th><th>入口 / UI</th><th>状态</th><th></th></tr></thead><tbody id="plugins"></tbody></table>
    <div class="status" id="pluginStatus"></div>

    <h3 style="margin:18px 0 0;font-size:13px">安装 / 覆盖插件</h3>
    <div class="row">
      <div><label>文件名（小写，.mjs）</label><input id="pluginFile" placeholder="my-plugin.mjs" autocomplete="off" /></div>
      <div><label>可直接粘贴代码，或先选择本地文件</label><input id="pluginPick" type="file" accept=".mjs,.js" /></div>
    </div>
    <label>模块代码</label>
    <textarea id="pluginCode" rows="8" spellcheck="false" style="width:100%;border:1px solid var(--ink);background:var(--paper);padding:8px;font:12px/1.6 var(--mono)" placeholder="export default { id, name, version, setup(ctx) { … } }"></textarea>
    <div style="display:flex;gap:8px;margin-top:10px"><button id="installPlugin">安装</button><button class="ghost" id="clearPlugin">清空</button></div>

    <div id="pluginConfig" hidden style="margin-top:18px;border-top:1px solid var(--rule);padding-top:14px">
      <h3 style="margin:0 0 4px;font-size:13px">配置 <code id="cfgTitle"></code></h3>
      <p class=hint>写入 <code>config.json</code> 的对应键，保存后插件立即读取新值。</p>
      <div id="cfgFields"></div>
      <div style="display:flex;gap:8px;margin-top:10px"><button id="savePluginConfig">保存配置</button><button class="ghost" id="closePluginConfig">收起</button></div>
      <div class="status" id="cfgStatus"></div>
    </div>
  </section>

  <section>
    <h2>说明</h2>
    <p class="hint">配置文件：<code>security.json</code>。登录态保存在服务进程内存中，重启服务后需要重新登录。修改限速或登录开关不需要重启。</p>
    <p class="hint">启用登录后，客户端首次连接会看到登录页；Cookie 为 HttpOnly + SameSite=Lax，HTTPS 下自动加 Secure。</p>
  </section>
</main>
<script>
const $ = (id) => document.getElementById(id);
const setStatus = (id, text, kind = '') => { const el = $(id); el.textContent = text; el.className = 'status ' + kind; };
let config = null;

function renderUsers() {
  const body = $('users');
  body.innerHTML = '';
  for (const user of config.auth.users) {
    const tr = document.createElement('tr');
    const name = document.createElement('td'); name.textContent = user.username;
    const role = document.createElement('td'); role.textContent = user.role;
    const created = document.createElement('td'); created.textContent = new Date(user.createdAt).toLocaleString('zh-CN');
    const action = document.createElement('td');
    const reset = document.createElement('button'); reset.className = 'ghost'; reset.textContent = '改密'; reset.onclick = () => {
      const pass = prompt('输入 ' + user.username + ' 的新密码（至少 6 位）');
      if (pass) saveUser(user.username, user.role, pass);
    };
    const del = document.createElement('button'); del.className = 'danger'; del.textContent = '删除'; del.style.marginLeft = '6px';
    del.onclick = async () => {
      if (!confirm('删除用户 ' + user.username + '？')) return;
      const res = await fetch('/api/users/' + encodeURIComponent(user.username), { method: 'DELETE', headers: { 'X-EFMD-Admin': '1' } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setStatus('userStatus', data.message || '删除失败', 'err'); return; }
      config = data; renderAll(); setStatus('userStatus', '已删除', 'ok');
    };
    action.append(reset, del);
    tr.append(name, role, created, action);
    body.append(tr);
  }
}

function renderAll() {
  $('authEnabled').checked = !!config.auth.enabled;
  $('sessionHours').value = config.auth.sessionHours;
  $('windowMs').value = config.rateLimit.windowMs;
  $('max').value = config.rateLimit.max;
  $('loginWindowMs').value = config.rateLimit.loginWindowMs;
  $('loginMax').value = config.rateLimit.loginMax;
  renderUsers();
}

async function load() {
  const res = await fetch('/api/config');
  if (!res.ok) throw new Error('无法读取配置');
  config = await res.json();
  renderAll();
}

async function saveSettings() {
  const body = {
    auth: { enabled: $('authEnabled').checked, sessionHours: Number($('sessionHours').value) },
    rateLimit: {
      windowMs: Number($('windowMs').value),
      max: Number($('max').value),
      loginWindowMs: Number($('loginWindowMs').value),
      loginMax: Number($('loginMax').value),
    },
  };
  const res = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-EFMD-Admin': '1' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { setStatus('settingsStatus', data.message || '保存失败', 'err'); return; }
  config = data; renderAll(); setStatus('settingsStatus', '设置已保存', 'ok');
  setStatus('authStatus', config.auth.enabled ? '登录已启用' : '登录未启用', 'ok');
}

async function saveUser(username, role, password) {
  const res = await fetch('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-EFMD-Admin': '1' }, body: JSON.stringify({ username, role, password }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { setStatus('userStatus', data.message || '保存失败', 'err'); return; }
  config = data; renderAll(); setStatus('userStatus', '用户已保存', 'ok');
}

$('saveSettings').onclick = saveSettings;
$('addUser').onclick = () => {
  const username = $('newUser').value.trim();
  const role = $('newRole').value;
  const password = $('newPass').value;
  if (!username || !password) { setStatus('userStatus', '用户名和密码不能为空', 'err'); return; }
  saveUser(username, role, password).then(() => { $('newUser').value = ''; $('newPass').value = ''; });
};

let plugins = null;
let configPlugin = null;

async function loadPlugins() {
  const res = await fetch('/api/plugins');
  if (!res.ok) throw new Error('无法读取插件');
  plugins = await res.json();
  renderPlugins();
}

function pluginById(id) {
  return (plugins.loaded || []).find((p) => p.id === id) || (plugins.files || []).find((p) => p.id === id);
}

async function pluginAction(url, options) {
  const res = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', 'X-EFMD-Admin': '1', ...(options?.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || '操作失败');
  plugins = data.plugins || plugins;
  renderPlugins();
  return data;
}

function renderPlugins() {
  const body = $('plugins');
  if (!body || !plugins) return;
  body.innerHTML = '';
  const loadedIds = new Set((plugins.loaded || []).map((p) => p.id));
  for (const file of plugins.files || []) {
    const meta = pluginById(file.id) || {};
    const tr = document.createElement('tr');
    const name = document.createElement('td');
    name.innerHTML = '<strong>' + (meta.name || file.id) + '</strong><br><code>' + file.id + '</code>';
    const version = document.createElement('td');
    version.textContent = meta.version || '—';
    const ui = document.createElement('td');
    ui.textContent = meta.ui ? (meta.ui.label || 'UI') : '—';
    const state = document.createElement('td');
    state.textContent = loadedIds.has(file.id) ? '已加载' : '未加载';
    if (plugins.errors?.some((e) => e.id === file.id)) state.textContent = '加载失败';
    const action = document.createElement('td');
    const toggle = document.createElement('button');
    toggle.className = 'ghost';
    toggle.textContent = loadedIds.has(file.id) ? '停用' : '启用';
    toggle.onclick = async () => {
      try {
        await pluginAction('/api/plugins/' + encodeURIComponent(file.id) + '/enable', { method: 'POST', body: JSON.stringify({ enabled: !loadedIds.has(file.id) }) });
        setStatus('pluginStatus', '已更新，重启服务后生效', 'ok');
      } catch (e) { setStatus('pluginStatus', e.message, 'err'); }
    };
    action.append(toggle);
    if (meta.config) {
      const cfg = document.createElement('button');
      cfg.className = 'ghost';
      cfg.textContent = '配置';
      cfg.style.marginLeft = '6px';
      cfg.onclick = () => openPluginConfig(meta);
      action.append(cfg);
    }
    const del = document.createElement('button');
    del.className = 'danger';
    del.textContent = '删除';
    del.style.marginLeft = '6px';
    del.onclick = async () => {
      if (!confirm('删除插件 ' + file.id + '？文件会从 extensions/ 移除。')) return;
      try {
        await pluginAction('/api/plugins/' + encodeURIComponent(file.id), { method: 'DELETE' });
        setStatus('pluginStatus', '插件已删除，重启服务后生效', 'ok');
      } catch (e) { setStatus('pluginStatus', e.message, 'err'); }
    };
    action.append(del);
    tr.append(name, version, ui, state, action);
    body.append(tr);
  }
  if (!(plugins.files || []).length) {
    body.innerHTML = '<tr><td colspan="5">还没有插件。把 .mjs 放进 extensions/ 或在上方安装。</td></tr>';
  }
  if (plugins.errors?.length) {
    setStatus('pluginStatus', plugins.errors.map((e) => e.id + ': ' + e.error).join(' · '), 'err');
  }
}

async function openPluginConfig(meta) {
  try {
    const res = await fetch('/api/plugins/' + encodeURIComponent(meta.id) + '/config');
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || '读取配置失败');
    configPlugin = { id: meta.id, schema: data.schema, values: data.values || {} };
    $('pluginConfig').hidden = false;
    $('cfgTitle').textContent = meta.name + ' / ' + (data.schema?.key || 'config');
    const box = $('cfgFields');
    box.innerHTML = '';
    const fields = data.schema?.fields || [];
    const row = document.createElement('div');
    row.className = 'row';
    for (const field of fields) {
      const wrap = document.createElement('div');
      const label = document.createElement('label');
      label.textContent = field.label || field.key;
      const input = document.createElement('input');
      input.type = field.type === 'password' ? 'password' : field.type === 'number' ? 'number' : 'text';
      input.placeholder = field.placeholder || '';
      input.value = configPlugin.values[field.key] ?? '';
      input.dataset.key = field.key;
      wrap.append(label, input);
      row.append(wrap);
    }
    box.append(row);
    setStatus('cfgStatus', '', '');
  } catch (e) {
    setStatus('pluginStatus', e.message, 'err');
  }
}

$('installPlugin').onclick = async () => {
  const filename = $('pluginFile').value.trim();
  const code = $('pluginCode').value;
  if (!filename || !code.trim()) { setStatus('pluginStatus', '文件名和代码都要填', 'err'); return; }
  try {
    const data = await pluginAction('/api/plugins/install', { method: 'POST', body: JSON.stringify({ filename, code }) });
    setStatus('pluginStatus', (data.message || '已安装') + '，重启服务后生效', 'ok');
    $('pluginCode').value = '';
  } catch (e) { setStatus('pluginStatus', e.message, 'err'); }
};
$('clearPlugin').onclick = () => { $('pluginFile').value = ''; $('pluginCode').value = ''; };
$('pluginPick').onchange = async () => {
  const file = $('pluginPick').files[0];
  if (!file) return;
  $('pluginCode').value = await file.text();
  if (!$('pluginFile').value) $('pluginFile').value = file.name;
};
$('closePluginConfig').onclick = () => { $('pluginConfig').hidden = true; };
$('savePluginConfig').onclick = async () => {
  if (!configPlugin) return;
  const values = {};
  for (const input of document.querySelectorAll('#cfgFields input[data-key]')) {
    values[input.dataset.key] = input.type === 'number' ? Number(input.value) : input.value;
  }
  try {
    const res = await fetch('/api/plugins/' + encodeURIComponent(configPlugin.id) + '/config', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-EFMD-Admin': '1' }, body: JSON.stringify(values),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || '保存失败');
    setStatus('cfgStatus', '配置已保存，插件已读取新值', 'ok');
  } catch (e) { setStatus('cfgStatus', e.message, 'err'); }
};

load().then(() => {
  setStatus('authStatus', config.auth.enabled ? '登录已启用' : '登录未启用，仅本机配置页可访问配置');
  loadPlugins().catch((e) => setStatus('pluginStatus', e.message, 'err'));
}).catch((e) => setStatus('authStatus', e.message, 'err'));
</script>
</body>
</html>`;

export function startAdmin({ port, security, log = console.log, plugins = null }) {
  const app = express();
  const extensionDir = plugins?.host?.summary?.().dir || null;

  const readConfigFile = () => {
    if (!plugins?.root) return {};
    try {
      return JSON.parse(fs.readFileSync(path.join(plugins.root, 'config.json'), 'utf8'));
    } catch {
      return {};
    }
  };

  const writeConfigFile = (file) => {
    if (!plugins?.root) throw new Error('配置目录不可用');
    fs.writeFileSync(path.join(plugins.root, 'config.json'), JSON.stringify(file, null, 2) + '\n', 'utf8');
  };

  const pluginPayload = () => {
    if (!plugins?.host) return { enabled: false, loaded: [], files: [], errors: [] };
    const summary = plugins.host.summary();
    let files = [];
    try {
      files = fs
        .readdirSync(summary.dir)
        .filter((name) => /\.(mjs|js)$/i.test(name) && !name.startsWith('_'))
        .map((name) => {
          const stat = fs.statSync(path.join(summary.dir, name));
          return { id: name.replace(/\.(mjs|js)$/i, ''), file: name, size: stat.size, mtime: stat.mtime.toISOString() };
        });
    } catch {}
    return { ...summary, files };
  };
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));
  app.use((req, res, next) => {
    const remote = req.socket.remoteAddress || '';
    if (!LOOPBACK.has(remote)) return res.status(403).json({ error: 'localhost_only' });
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.get('X-EFMD-Admin') !== '1') return res.status(403).json({ error: 'admin_header_required' });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.get('/', (req, res) => res.type('html').send(page));
  app.get('/api/config', (req, res) => res.json(security.publicConfig()));
  app.get('/api/roles', (req, res) => res.json({ roles: ROLES }));
  app.post('/api/settings', (req, res) => {
    try {
      res.json(security.updateSettings(req.body || {}));
    } catch (error) {
      res.status(400).json({ error: 'settings_failed', message: error.message });
    }
  });
  app.post('/api/users', (req, res) => {
    try {
      const { username, role, password } = req.body || {};
      res.json(security.upsertUser({ username, role, password }));
    } catch (error) {
      res.status(400).json({ error: 'user_failed', message: error.message });
    }
  });
  app.delete('/api/users/:username', (req, res) => {
    try {
      res.json(security.removeUser(req.params.username));
    } catch (error) {
      res.status(400).json({ error: 'user_failed', message: error.message });
    }
  });

  app.get('/api/plugins', (req, res) => {
    try {
      res.json(pluginPayload());
    } catch (error) {
      res.status(500).json({ error: 'plugins_failed', message: error.message });
    }
  });

  app.post('/api/plugins/install', (req, res) => {
    try {
      if (!extensionDir) return res.status(400).json({ error: 'plugins_unavailable', message: '插件目录不可用' });
      const filename = String(req.body?.filename || '').trim();
      const code = String(req.body?.code || '');
      if (!/^[a-z0-9][a-z0-9._-]{0,40}\.(mjs|js)$/i.test(filename)) {
        return res.status(400).json({ error: 'bad_filename', message: '文件名需为小写 .mjs（如 my-plugin.mjs）' });
      }
      if (code.length < 20 || code.length > 200000) {
        return res.status(400).json({ error: 'bad_code', message: '代码长度不合法（20–200KB）' });
      }
      if (!/export\s+default\s+\{|module\.exports/.test(code)) {
        return res.status(400).json({ error: 'bad_code', message: '缺少 export default 导出' });
      }
      fs.mkdirSync(extensionDir, { recursive: true });
      const target = path.join(extensionDir, filename);
      const existed = fs.existsSync(target);
      fs.writeFileSync(target, code, 'utf8');
      res.json({ ok: true, message: existed ? '已覆盖' : '已安装', plugins: pluginPayload() });
    } catch (error) {
      res.status(500).json({ error: 'install_failed', message: error.message });
    }
  });

  app.post('/api/plugins/:id/enable', (req, res) => {
    try {
      if (!plugins?.root) return res.status(400).json({ error: 'plugins_unavailable' });
      const id = String(req.params.id);
      const enabled = req.body?.enabled !== false;
      const current = pluginPayload();
      const ids = (current.files || []).map((file) => file.id);
      const allow = new Set(current.allow && current.allow.length ? current.allow : ids);
      if (enabled) allow.add(id);
      else allow.delete(id);
      const file = readConfigFile();
      file.extensions = { enabled: true, allow: [...allow] };
      writeConfigFile(file);
      plugins.config.extensions = file.extensions;
      res.json({ ok: true, message: enabled ? '已启用' : '已停用', plugins: pluginPayload() });
    } catch (error) {
      res.status(500).json({ error: 'enable_failed', message: error.message });
    }
  });

  app.delete('/api/plugins/:id', (req, res) => {
    try {
      if (!extensionDir) return res.status(400).json({ error: 'plugins_unavailable' });
      const id = String(req.params.id).replace(/[^a-z0-9._-]/gi, '');
      const target = ['mjs', 'js']
        .map((ext) => path.join(extensionDir, `${id}.${ext}`))
        .find((candidate) => fs.existsSync(candidate));
      if (!target) return res.status(404).json({ error: 'not_found', message: '插件不存在' });
      fs.unlinkSync(target);
      res.json({ ok: true, message: '已删除', plugins: pluginPayload() });
    } catch (error) {
      res.status(500).json({ error: 'delete_failed', message: error.message });
    }
  });

  app.get('/api/plugins/:id/config', (req, res) => {
    try {
      const id = String(req.params.id);
      const loaded = (plugins?.host?.summary?.().loaded || []).find((entry) => entry.id === id);
      if (!loaded?.config) return res.status(404).json({ error: 'no_schema', message: '该插件没有声明配置结构' });
      const values = (plugins.config && plugins.config[loaded.config.key]) || {};
      res.json({ schema: loaded.config, values });
    } catch (error) {
      res.status(500).json({ error: 'config_failed', message: error.message });
    }
  });

  app.post('/api/plugins/:id/config', (req, res) => {
    try {
      if (!plugins?.root) return res.status(400).json({ error: 'plugins_unavailable' });
      const id = String(req.params.id);
      const loaded = (plugins.host.summary().loaded || []).find((entry) => entry.id === id);
      if (!loaded?.config) return res.status(404).json({ error: 'no_schema', message: '该插件没有声明配置结构' });
      const fields = loaded.config.fields || [];
      const incoming = req.body || {};
      const merged = { ...(plugins.config[loaded.config.key] || {}) };
      for (const field of fields) {
        if (!(field.key in incoming)) continue;
        const value = incoming[field.key];
        merged[field.key] = field.type === 'number' ? Number(value) : String(value ?? '');
        if (field.type === 'number' && !Number.isFinite(merged[field.key])) delete merged[field.key];
      }
      const file = readConfigFile();
      file[loaded.config.key] = merged;
      writeConfigFile(file);
      plugins.config[loaded.config.key] = merged;
      res.json({ ok: true, message: '配置已保存', values: merged });
    } catch (error) {
      res.status(500).json({ error: 'config_failed', message: error.message });
    }
  });

  try {
    const server = app.listen(port, '127.0.0.1', () => {
      log(`admin listening on http://127.0.0.1:${port}`);
    });
    server.on('error', (error) => log(`admin: ${error.message}`));
    return server;
  } catch (error) {
    log(`admin: ${error.message}`);
    return null;
  }
}
