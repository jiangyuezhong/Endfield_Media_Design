# EFMD 扩展开发文档

扩展是一个放在项目根目录 `extensions/` 下的 ES 模块（`.mjs` 或 `.js`）。服务启动时自动加载，每个扩展拿到独立的 Express 路由和只读的媒体库上下文。

> 扩展运行在同一个 Node 进程里，拥有和主程序相同的权限（读写文件、发网络请求）。只加载你信任的代码；不要从不可信来源直接丢文件进 `extensions/`。

> 安装、启用、停用、配置与导航入口见 [PLUGINS.md](PLUGINS.md)；本文聚焦模块 API。

## 1. 目录与加载规则

```
extensions/
  example-metadata.mjs      # 会被加载
  _scratch.mjs              # 下划线开头：跳过
  notes.md                  # 非 js：跳过
```

- 文件名（去掉扩展名）即扩展 id，例如 `example-metadata`。
- 加载时机：服务启动时异步加载，路由前缀 `/api/ext/<id>`。
- 失败不影响主服务：加载异常记录在 `GET /api/extensions` 的 `errors` 里。
- 关闭扩展：`config.json` 中设置 `"extensions": false`；只允许部分扩展用 `"extensions": { "enabled": true, "allow": ["example-metadata"] }`。

```json
{
  "library": "library",
  "port": 8787,
  "extensions": { "enabled": true, "allow": ["example-metadata"] }
}
```

加载日志会打印在服务端控制台：`extensions: loaded example-metadata@1.0.0 at /api/ext/example-metadata`。

## 2. 模块结构

```js
export default {
  id: 'example-metadata',
  name: 'Example metadata',
  version: '1.0.0',
  description: '一句话说明',

  setup(ctx) {
    ctx.get('/ping', (req, res) => res.json({ ok: true }));

    return () => {
      // 可选：返回一个 dispose，服务退出或热重载时调用
    };
  },
};
```

`setup(ctx)` 同步或返回 Promise 都可以。`ctx` 见下节。

## 3. 上下文 API

| 成员 | 说明 |
| --- | --- |
| `ctx.id` | 扩展 id |
| `ctx.log(...args)` | 带 `[id]` 前缀的日志 |
| `ctx.config` | 只读的 `config.json` 对象 |
| `ctx.get / post / put / delete (path, handler…)` | 注册路由，自动记录到 `GET /api/extensions` |
| `ctx.router` | 原生 `express.Router()`，需要中间件时直接用 |
| `ctx.on(event, handler)` | 订阅媒体库事件，返回 `ctx` 方便链式调用 |
| `ctx.library` | 只读媒体库访问器（见下） |
| `ctx.notes.read() / write(store)` | 读取/写入媒体与文件夹笔记 |
| `ctx.dirs.data / ctx.dirs.cache` | 可写的 `data/` 与 `.cache/` 目录 |
| `ctx.fetch` | 全局 `fetch`，用于调用外部公开 API |

### ctx.library

| 成员 | 说明 |
| --- | --- |
| `ctx.library.info` | `{ name, rootName, scannedAt, counts, collections }` |
| `ctx.library.scan` | 扫描状态 `{ scanning, phase, done, total, error }` |
| `ctx.library.collections()` | 文件夹数组（含 `items`） |
| `ctx.library.findCollection(id)` | `{ collection }` 或 `null` |
| `ctx.library.findItem(id)` | `{ item, collection }` 或 `null` |
| `ctx.library.resolveRel(rel)` | 相对路径 → 绝对路径（会做越界校验） |
| `ctx.library.scan({ background: true })` | 主动触发扫描 |

### 事件

| 事件 | 负载 |
| --- | --- |
| `scan:start` | `{ startedAt }` |
| `scan:done` | `{ counts, state }` |
| `scan:error` | `{ state }` |

```js
ctx.on('scan:done', ({ counts }) => ctx.log('now', counts.items, 'items'));
```

事件处理函数抛错不会影响主流程，只会记录日志。

## 4. 完整示例：占位封面

`extensions/example-metadata.mjs` 里演示了两件事：按需生成 SVG 封面、监听扫描完成。核心片段：

```js
ctx.get('/cover/:id.svg', (req, res) => {
  const found = ctx.library.findItem(req.params.id);
  if (!found) return res.status(404).end();
  const label = String(req.query.text || found.item.name || 'EFMD').slice(0, 6).toUpperCase();
  res.setHeader('Content-Type', 'image/svg+xml');
  res.send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
    <rect width="600" height="600" fill="#e6e2d9"/>
    <text x="300" y="318" text-anchor="middle" font-size="96" fill="#171713">${label}</text>
  </svg>`);
});
```

列表版或终端里可以直接把这个 URL 当作缺封面时的兜底：

```
/api/ext/example-metadata/cover/<item-id>.svg
```

## 5. 建议的扩展方向

- **元数据补全**：`scan:done` 后对缺 `artist/album/year/cover` 的音频调用 MusicBrainz / Last.fm（注意速率限制），结果写进 `ctx.dirs.cache` 的 JSON，通过扩展路由暴露给前端。
- **格式转换/波形**：生成 waveform 图片或转码副本，缓存到 `ctx.dirs.cache`，只在扩展路由里提供。
- **外部索引**：把 `/api/items` 的扁平列表同步到自己的笔记系统或搜索服务。
- **播放统计**：记录 `/media/:id` 的访问量，做一个“最近常听”的扩展路由。

不建议在扩展里做：修改媒体原文件、把数据外发到未授权服务、绕过登录态直接暴露私人文件。

## 6. 调试

```bash
# 列出已加载扩展与路由
curl http://127.0.0.1:8787/api/extensions

# 直接打扩展路由
curl http://127.0.0.1:8787/api/ext/example-metadata/ping
```

- 改完文件需要重启服务才会重新 import（`npm run dev` 会 watch 主进程，但扩展模块本身没有热替换）。
- 扩展抛错会打印在服务端控制台，并在 `/api/extensions` 的 `errors` 中体现。
- 需要登录的服务里，扩展路由同样需要 `efmd_session`；`viewer` 账号只能 GET。

## 7. 打包注意

- Windows 安装包会把整个 `extensions/` 目录复制到安装目录；源码包同样保留。
- Android 独立服务端可以把扩展放进解压后的 `extensions/`，但没有 ffmpeg / sharp 等原生依赖，涉及这些能力的扩展要自己判断并降级。
- 扩展目录不存在时启动日志是 `extensions: no ./extensions directory`，属正常现象。
