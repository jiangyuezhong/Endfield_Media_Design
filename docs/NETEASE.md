# 网易云音乐插件

`extensions/netease-music.mjs`，导航「插件 → 网易云音乐」。

## 能做什么

- 搜索歌曲（`/api/search/get/web`，匿名可用）。
- 试听：服务端代理 `song/media/outer/url`，支持 Range，用于页面内 `<audio>`。
- 下载：把可播放的曲目保存进媒体库，写 ID3v2.3 标签（标题 / 歌手 / 专辑），同名歌词存为 `.lrc`，并立即重扫描。
- 不可下载的曲目（版权 / 付费 / 会员）会明确返回 `unavailable`，不会产生空文件。

## 登录 / VIP 与音质

面板顶部「扫码登录」：用网易云音乐 App 扫码并在手机上确认，登录成功后 Cookie 会自动写入 `config.json` 的 `netease.cookie`，徽标变为「已登录 · 昵称 · VIP」。

- 加密通道参考 [`Gloridust/YetEaseMusic`](https://github.com/Gloridust/YetEaseMusic) 的 `crates/ncm-api`（MIT，其 crypto 又源自 api-enhanced），已移植为 `extensions/lib/netease-crypto.mjs`：weapi = AES-128-CBC ×2 + RSA 无填充。
- 扫码流程：`weapi/login/qrcode/unikey` 取 key → 服务端用 `qrcode` 生成 PNG data URL 给页面 → 每 2s 轮询 `weapi/login/qrcode/client/login`（800 过期 / 801 等待 / 802 已扫 / 803 成功），成功后吸收 `Set-Cookie` 并持久化。
- `MUSIC_U` 只在存在时才视为登录态，`NMTID` 之类的跟踪 Cookie 不会误判。
- 也仍支持手动粘 Cookie：后台配置 `cookie` 填 `MUSIC_U=...`。
- 音质可选 `standard / higher / exhigh / lossless`：登录后优先 `weapi/song/enhance/player/url` → `enhance/player/url/v1` → 公开 `outer/url`，逐级回退。
- 只应使用自己的账号；会员到期或版权限制仍返回 `unavailable`，不绕过付费。
- 面板「退出」会清空本地 Cookie，回到匿名模式。

## 配置

本机后台 `http://127.0.0.1:8788` → 插件 → 网易云音乐 → 配置：

| 字段 | 说明 |
| --- | --- |
| `folder` | 默认保存文件夹，默认 `网易云` |
| `cookie` | 可选，`MUSIC_U=...`，登录后可用账号权限下载 VIP/高音质 |
| `level` | 音质：`standard` / `higher` / `exhigh` / `lossless` |
| `timeoutMs` | 接口超时，默认 30000 |

```json
{ "netease": { "folder": "网易云", "cookie": "", "timeoutMs": 30000 } }
```

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/ext/netease/status` | 连通性、默认文件夹、Cookie、音质 |
| GET | `/api/ext/netease/account` | 校验登录态，返回昵称 / VIP |
| POST | `/api/ext/netease/login/qrcode` | 创建扫码登录二维码（返回 key + PNG data URL） |
| GET | `/api/ext/netease/login/qrcode/check?key=` | 轮询扫码状态 |
| POST | `/api/ext/netease/logout` | 清除本地 Cookie |
| GET | `/api/ext/netease/search?q=&limit=` | 搜索结果（id / 名称 / 歌手 / 专辑 / 时长 / fee） |
| GET | `/api/ext/netease/lyric?id=` | 原文 + 翻译歌词 |
| GET | `/api/ext/netease/resolve?id=` | 解析后的 CDN 直链，可能为 `null` |
| GET | `/api/ext/netease/stream/:id` | 试听代理（206 + Range） |
| POST | `/api/ext/netease/download` | `{ id, name, artists, album, folder, withLyrics }` |

## 实现备注

- 登录后先走 `weapi/song/enhance/player/url`，再试 `enhance/player/url/v1`，最后回退公开 `song/media/outer/url`；都拿不到即判定不可下载。
- 移动端打包：`android-server/build.mjs` 用 esbuild 把每个插件打成自包含 ESM（运行时不依赖 `node_modules`）。早期版本内联了 `qrcode`（CJS），其 `require('fs')` 在 ESM 产物里会抛 `Dynamic require of "fs" is not supported`，导致手机端插件整体加载失败；现已改为 `qrcode-generator` 生成 **SVG** data URL，不依赖 fs/pngjs。
- 试听可随时「停止」，关闭面板也会停止并清空 `<audio>`，不会后台继续播。
- 文件名 `歌手 - 曲名.mp3`，重名自动追加 ` (2)`；ID3 只写 TIT2/TPE1/TALB，不写封面。
- 歌词接口对纯音乐常返回“纯音乐，请欣赏”，会照常保存为 `.lrc`。
