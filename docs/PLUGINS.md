# EFMD 插件系统：开发、安装与配置

插件是放进 `extensions/` 的 ES 模块，服务启动时加载，挂到 `/api/ext/<id>`，并在网页导航「插件」里贡献入口。安装/停用/删除通过本机后台 `http://127.0.0.1:8788` 完成，配置也会写回 `config.json`。

## 1. 插件模块

```js
export default {
  id: 'my-plugin',                 // 唯一 id，同时是路由前缀
  name: 'My Plugin',               // 显示名
  version: '1.0.0',
  description: '一句话说明',

  // 可选：在网页导航「插件」菜单中出现
  ui: { label: '我的插件', panel: 'my-plugin', hint: '一句话提示' },

  // 可选：让本机后台生成配置表单
  config: {
    key: 'myPlugin',               // config.json 里的对象键
    title: 'My Plugin',
    fields: [
      { key: 'baseUrl', label: '服务地址', type: 'text', placeholder: 'http://127.0.0.1:9000' },
      { key: 'timeoutMs', label: '超时（毫秒）', type: 'number' },
      { key: 'token', label: '令牌', type: 'password' },
    ],
  },

  setup(ctx) {
    ctx.get('/ping', (req, res) => res.json({ ok: true, config: ctx.config.myPlugin }));
    return () => {};               // 可选：卸载钩子
  },
};
```

### ctx 能力（摘要）

| 成员 | 说明 |
| --- | --- |
| `ctx.get/post/put/delete(path, handler)` | 注册路由，自动列进 `/api/extensions` |
| `ctx.router` | 原生 `express.Router()` |
| `ctx.on('scan:start'|'scan:done'|'scan:error', fn)` | 订阅媒体库事件 |
| `ctx.library.root` / `.info` / `.collections()` / `.findItem(id)` / `.resolveRel(rel)` / `.scan(opts)` | 媒体库只读访问 |
| `ctx.notes.read()/write()` | 媒体与文件夹笔记 |
| `ctx.dirs.data` / `.cache` | 可写目录 |
| `ctx.config` | `config.json` 的实时对象（后台改配置后立即可见） |
| `ctx.log(...)` / `ctx.fetch` | 带前缀日志 / 全局 fetch |

完整事件与示例见 [EXTENSIONS.md](EXTENSIONS.md)。

## 2. 安装、启用、停用、删除

打开本机后台（仅回环地址）：`http://127.0.0.1:8788` → 「插件」。

- **安装 / 覆盖**：填文件名（如 `my-plugin.mjs`）并粘贴代码，或选择本地 `.mjs` 文件；后台会校验文件名、大小（20B–200KB）与 `export default`，写入 `extensions/`。
- **启用 / 停用**：写进 `config.json` 的 `extensions.allow` 白名单。
- **删除**：从 `extensions/` 移除文件。
- 这三类操作**重启服务后生效**（加载发生在启动时）；页面会提示。

也可以直接手工放文件：`extensions/my-plugin.mjs`，与后台安装等价。

## 3. 插件配置

插件声明了 `config` 后，后台「插件 → 配置」会按 `fields` 生成表单：

- 保存时写入 `config.json` 的 `config.key` 下；
- 同时更新内存里的配置对象，插件下一次 `ctx.config[key]` 读取即为新值，**无需重启**；
- `type: "password"` 的字段只写不显（页面输入框不回填明文）。

示例（Stable Diffusion 插件）：

```json
{
  "sdWebui": {
    "baseUrl": "http://192.168.5.80:1145",
    "folder": "AI 生成",
    "timeoutMs": 300000
  },
  "extensions": { "enabled": true, "allow": ["example-metadata", "sd-webui"] }
}
```

## 4. 导航里的「插件」菜单

网页从 `GET /api/extensions` 读取已加载插件，凡是声明了 `ui` 的都会出现在导航「插件」下拉里：

```js
ui: { label: 'AI 生成', panel: 'sd-webui', hint: '文本生图 / 图生图 / 放大' }
```

目前前端内置了 `panel: 'sd-webui'`、`netease`、`image-stack`、`image-editor` 与 `ai-chat` 的面板打开逻辑；其他插件可以先只提供 `ui.label` 作为入口（点了不动作），或把页面放在插件自己的路由里，由后续前端适配 `panel`。

移动端（≤760px）主导航会隐藏，插件入口作为**底部 tabbar 的第六项「Plugins / 插件」**，样式与其它 tab 完全一致（`.ef-tabbar` 的字体与字距），点开是 tabbar 上方的底部弹层，内容与桌面下拉一致。

移动端（≤760px）主导航会隐藏，插件入口作为**底部 tabbar 的第六项「Plugins / 插件」**，样式与其它 tab 完全一致（`.ef-tabbar` 的字体与字距），点开是 tabbar 上方的底部弹层，内容与桌面下拉一致。

## 5. 移动端打包注意

手机服务端没有 `node_modules`，构建时会用 esbuild 把每个插件打包成单文件 ESM。插件若依赖 CJS 包并在内部 `require('fs')`（例如 `qrcode`），会在 ESM 产物里报 `Dynamic require of "fs" is not supported`，插件整体加载失败。优先选无 Node 内置依赖的 ESM/纯 JS 包（本次改用 `qrcode-generator` + SVG data URL）。

插件加载失败时，导航「插件」菜单会直接列出 `id + 错误信息`，本机后台「插件」也会显示“加载失败”。

## 6. 安全

- 插件在主进程内运行，拥有与主程序相同的权限（文件、网络）。只安装可信代码。
- 后台只监听 `127.0.0.1`，写操作还要求 `X-EFMD-Admin: 1` 头，避免浏览器跨站直接调用。
- 当服务开启登录后，`/api/ext/*` 与核心接口一样受登录和只读角色限制。

## 6. 分发方式

安装包（Windows Setup / 安卓 Server APK）**不内置任何插件**。可直接分发的单文件示例放在仓库根目录 `plugins/`（每个 `.mjs` 自包含，含网易云单文件打包版），用户下载后在后台「插件」上传安装，或放入 `extensions/` 后重启服务。`extensions/` 仅作为开发调试目录保留源码。

## 7. 官方示例插件

| 插件 | 入口 | 说明 |
| --- | --- | --- |
| `example-metadata` | 无 UI | 演示：占位封面 `/api/ext/example-metadata/cover/<id>.svg` |
| `sd-webui` | 插件 → AI 生成 | A1111 文生图 / 图生图 / 放大，可保存进媒体库；后台可改地址与超时 |
| `netease` | 插件 → 网易云音乐 | 搜索 / 扫码登录 / 试听 / 下载入库（ID3 + 歌词），详见 [NETEASE.md](NETEASE.md) |
| `image-stack` | 插件 → 图片堆栈 | 平均值 / 中值 / 最大 / 最小 / 景深合成，Canvas 端计算后入库，详见 [IMAGE-STACK.md](IMAGE-STACK.md) |
| `image-editor` | 插件 → 图片编辑 | 浏览器 Canvas 图片编辑：裁剪、旋转、翻转、缩放、调色、滤镜预设，另存 PNG / JPEG / WebP，详见 [IMAGE-EDITOR.md](IMAGE-EDITOR.md) |
| `ai-chat` | 插件 → AI 对话 | OpenAI / Anthropic 标准的多模型对话、Provider 预设、API Key、系统提示词、限流与文件管理 Agent，详见 [AI-CHAT.md](AI-CHAT.md) |
