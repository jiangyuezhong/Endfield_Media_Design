# EFMD API 开发文档

本地媒资库的 HTTP 接口。服务默认监听 `http://<host>:8787`，所有接口都是同源的纯 JSON（文件流除外），没有 CORS 头。

- 机器可读描述：`GET /api/openapi.json`（OpenAPI 3.0.3）
- 服务与接口版本：`GET /api/version`
- 已加载扩展：`GET /api/extensions`

## 1. 约定

**ID 编码**：每个文件夹和媒体都有一个稳定的 `id`，是相对路径的 base64url（不含 `=` 填充）。它不是加密，只是避免中文/斜杠进入 URL。不要自己拼 id，始终用接口返回的值。

**媒体类型**：`image`（图片）、`audio`（音乐）、`video`（视频）。视频支持 mp4 / webm / mov / m4v / mkv / avi / mpg / mpeg / ogv / 3gp。

**时间**：ISO 8601（UTC），例如 `2026-12-05T05:03:01.268Z`。

**错误格式**：

```json
{ "error": "not_found", "message": "可选的中文说明" }
```

常见状态码：`400` 参数错误、`401` 需要登录、`403` 只读账号、`404` 不存在、`409` 同名冲突、`500` 写入失败。

**访问控制**：如果 `config.json` 启用了账号体系（`security.authEnabled`），所有 `/api/*`、`/media/*` 请求都需要先登录拿 `efmd_session` cookie；`viewer` 角色只能读。未启用时一切请求视为本地管理员。

**缓存**：多数读取接口返回 `Cache-Control: no-store`；缩略图/封面帧/原图可缓存 1 小时。需要最新数据时可加时间戳查询参数。

## 2. 基础

### GET /api/ping

发现服务用，不含媒体信息。

```json
{ "service": "efmd", "protocol": 1, "name": "EFMD ARCHIVE", "version": "1.1.0", "port": 8787 }
```

### GET /api/version

```json
{
  "service": "efmd", "api": 1, "protocol": 1, "version": "1.1.0", "name": "EFMD ARCHIVE",
  "extensions": [{ "id": "example-metadata", "version": "1.0.0", "basePath": "/api/ext/example-metadata" }]
}
```

`api: 1` 表示本文档描述的接口集。破坏性变更会提升这个数字。

### GET /api/info

网络地址、端口、库路径、计数、扫描状态、启动时间。

### GET /api/stats

集成用的聚合视图：库信息、`counts`（`images` / `tracks` / `videos` / `items` / `bytes`）、`scan` 进度、所有文件夹摘要（含各类型计数）、笔记数量。

```bash
curl http://127.0.0.1:8787/api/stats
```

## 3. 文件夹与条目

### GET /api/library

文件夹概览（不含条目明细）：

```json
{
  "name": "library", "rootName": "library", "scannedAt": "...",
  "counts": { "collections": 9, "images": 12, "tracks": 10, "videos": 3, "items": 25, "bytes": 81420405 },
  "scan": { "scanning": false, "phase": "idle", "done": 29, "total": 29 },
  "collections": [
    { "id": "MDEg5YyX5aKD", "name": "01 北境", "kind": "mixed",
      "counts": { "total": 4, "images": 4, "tracks": 0, "videos": 0 },
      "coverUrl": "/api/thumb/...", "updatedAt": "...", "preview": [ ... ] }
  ]
}
```

`kind` 取值：`image` / `music` / `video` / `mixed` / `empty`。

### GET /api/collections/:id

单个文件夹的完整条目：

```json
{
  "collection": {
    "id": "...", "name": "07 视频样本", "kind": "video",
    "counts": { "total": 2, "images": 0, "tracks": 0, "videos": 2 },
    "items": [
      {
        "id": "...", "kind": "video", "name": "测试卡", "fileName": "2026-11-20 0900 测试卡.mp4",
        "ext": ".mp4", "size": 2720994, "time": "...", "width": 1280, "height": 720,
        "duration": 8, "artist": null, "album": null, "year": null,
        "hasLyrics": false, "hasArt": false, "codec": "h264"
      }
    ]
  }
}
```

图片有 `width/height`；音频有 `duration/artist/album/year/hasLyrics/hasArt`；视频有 `duration/width/height/codec`。`coverUrl` 对视频指向封面帧。

### GET /api/items

扁平条目列表，适合脚本同步：

| 参数 | 说明 |
| --- | --- |
| `kind` | `image` / `audio` / `video` |
| `collection` | 文件夹 id |
| `q` | 名称、文件名、作者、专辑、文件夹名模糊匹配 |
| `limit` | 默认 200，最大 1000 |
| `offset` | 默认 0 |

```json
{
  "total": 25, "offset": 0, "limit": 200,
  "items": [
    { "id": "...", "collection": { "id": "...", "name": "未分组" }, "kind": "video",
      "name": "2026-11-29 20-52-50", "fileName": "...mp4", "ext": ".mp4",
      "size": 40389608, "time": "...", "duration": 179.67, "width": 1920, "height": 1080,
      "artist": null, "album": null, "year": null,
      "url": "/media/<id>", "notes": false }
}
```

### GET /api/items/:id

单条详情，附带所属文件夹：

```json
{ "item": { ... }, "collection": { "id": "...", "name": "..." } }
```

### GET /api/search?q=

全文搜索，返回按类型分组的命中（图片 / 曲目 / 视频 / 文件夹）。实现细节见源码 `renderSearchResults` 与 `/api/search`。

## 4. 文件流

### GET /media/:id

原始文件，支持 `Range`（音频/视频拖动、断点续传）。响应头包含 `Accept-Ranges: bytes`。

```bash
curl -H "Range: bytes=0-1023" http://127.0.0.1:8787/media/<id> -o chunk.bin
```

### GET /api/thumb/:id?w=720

图片缩略图（webp）；视频自动回退到封面帧（jpeg）。

### GET /api/art/:id?w=720

音频内嵌封面。

### GET /api/poster/:id?frame=cover|mid|tail&w=1200

视频抽帧，服务端用 ffmpeg 生成并缓存到 `.cache/posters`。没有 ffmpeg 的环境（如 Android 独立服务端）返回 `404`，此时请把图片元素做降级处理。

### GET /api/lyrics/:id

同名 `.lrc`：

```json
{ "found": true, "raw": "[00:12.30]歌词...", "name": "song.lrc" }
```

### GET /api/download/:id

以附件形式下载原文件。

## 5. 笔记

笔记保存在项目根目录 `notes.json`（不在 `data/`，避免被安装包构建清空），媒体与文件夹共用一份文件。

### GET /api/notes

```json
{
  "notes":   { "<item-id>":   { "text": "...", "updatedAt": "..." } },
  "folders": { "<folder-id>": { "text": "...", "updatedAt": "...", "name": "07 视频样本" } }
}
```

### PUT /api/notes/:id

写媒体笔记。`text` 为空则删除。

```bash
curl -X PUT -H 'Content-Type: application/json' \
  -d '{"text":"这段录音底噪偏大"}' \
  http://127.0.0.1:8787/api/notes/<item-id>
```

```json
{ "ok": true, "id": "...", "updatedAt": "2026-12-05T05:03:01.268Z" }
```

### PUT /api/folder-notes/:id

写文件夹笔记，参数同媒体笔记，`id` 为文件夹 id。

## 6. 写入与维护

| 接口 | 说明 |
| --- | --- |
| `POST /api/upload?collection=<id>` | multipart 上传到媒体库；接受图片、音频、视频、`.lrc`，其余拒绝（400）。不传 `collection` 时落到库根目录（未分组）。 |
| `POST /api/files/upload` | 上传到共享区（任意类型），不对媒体库可见。 |
| `POST /api/files/:name` / `DELETE /api/files/:name` | 共享区移动/删除。 |
| `DELETE /api/manage/library/:id` | 删除媒体文件（同名 `.lrc` 一并删除）。 |
| `POST /api/rescan` | 触发后台扫描，立即返回扫描状态。 |
| `POST /api/folders` | 新建文件夹（`name`，可选 `parent`）。 |

上传成功后服务端会自动触发一次后台扫描，视频会生成封面帧。

## 7. 扩展接口

`GET /api/extensions` 列出已加载扩展及其路由：

```json
{
  "enabled": true,
  "loaded": [
    { "id": "example-metadata", "name": "Example metadata", "version": "1.0.0",
      "basePath": "/api/ext/example-metadata",
      "events": ["scan:done"], "routes": ["GET /ping", "GET /cover/:id.svg"] }
  ],
  "errors": []
}
```

扩展路由统一挂在 `/api/ext/<id>/…`，和核心接口一样受登录/只读限制。示例：

```bash
curl http://127.0.0.1:8787/api/ext/example-metadata/ping
curl "http://127.0.0.1:8787/api/ext/example-metadata/cover/<item-id>.svg"
```

如何写扩展见 [EXTENSIONS.md](EXTENSIONS.md)。

## 8. 最小客户端示例

```js
const base = 'http://192.168.5.80:8787';
const lib = await (await fetch(`${base}/api/library`)).json();
for (const c of lib.collections) {
  const detail = await (await fetch(`${base}/api/collections/${c.id}`)).json();
  for (const item of detail.collection.items) {
    console.log(item.kind, item.name, `${base}/media/${item.id}`);
  }
}
```

## 9. 兼容与版本

- `api: 1` 内只做新增字段，不删除、不改名；需要不兼容调整时提升版本并在 `docs/` 留迁移说明。
- `id` 的生成方式属于内部实现，客户端应把它当不透明字符串。
- 扫描是增量的：只有文件 `mtime/size` 变化才会重新解析元数据。


## 10. 发现协议（UDP）

客户端不需要配置服务器地址：

```
客户端 → UDP 广播 255.255.255.255:45888   "EFMD_DISCOVER_V1"（纯文本）
服务端 ← 同一端口回复一段 JSON
```

```json
{
  "service": "efmd",
  "protocol": 1,
  "name": "EFMD ARCHIVE",
  "version": "1.1.0",
  "port": 8787,
  "scheme": "http",
  "addresses": ["192.168.5.35"],
  "path": "/"
}
```

- 广播目标包括 `255.255.255.255`、各网卡的广播地址，以及 `127.0.0.1`（设备自己就是服务端时也能找到）。
- 回复里的 `port` 才是实际 HTTP 端口（服务端口被占用时可能自动 +1），`addresses` 是服务端自己的地址列表。
- 客户端用**回复数据包的源 IP** 作为主机地址，所以服务器 IP 变化后**重启服务即可**被发现；客户端每次打开都会重新询问，不会一直沿用旧地址。
- 发现请求以 `EFMD_DISCOVER` 开头即可（服务端做前缀匹配），便于以后升级协议版本。
