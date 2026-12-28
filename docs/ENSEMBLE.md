# 合奏 / Ensemble · 多设备同步播放

网页导航「其他 → 合奏」(`/ensemble`) 是一个采用与 **EFMD Wallpaper 共通纸墨设计语言与版式**的全屏播放器，同时作为「合奏房间」的网页端点歌台：所有打开该页面的浏览器、以及运行中的 **EFMD Wallpaper**，都从服务端同一份共享状态播放同一首歌，进度对齐、队列共享。

![合奏 · 共享播放](screens/ensemble-04-desktop-playing.png)

## 使用

1. 打开 EFMD，在导航「其他」中进入 **合奏**；手机端在底部「其他」菜单中进入。当前激活主题如果缺少入口，服务端会自动把「合奏」补进「其他」分组（主题仍可用 `visible:false` 显式隐藏）。
2. 点击右上角 **点歌 / SEARCH**（待机卡片上也有同名按钮），输入歌曲名 / 作者 / 专辑 / 文件夹关键词搜索 EFMD 媒体库中的音乐。
3. 搜索结果：
   - **立即播放**：把这首歌设为合奏当前曲目，所有设备立刻切歌并从头播放；
   - **点歌**：加入合奏队列（最多 100 首）；队列为空时由下一首/播完自动接上。
4. 队列显示在搜索面板的「QUEUE / 合奏队列」中，可逐项移除；底部「结束合奏」清空当前曲目、队列并退出合奏状态。
5. 其他设备（手机、另一台电脑、EFMD Wallpaper）无需操作，自动跟随当前曲目、播放/暂停、进度与排队。
6. 右上角 **退出** 或安卓返回键仅离开 `/ensemble` 页面，**不会**结束合奏；合奏可以继续由壁纸或别的设备播放。需要真正结束请点「结束合奏」。

> 点歌搜索只在网页端（`/ensemble`）提供；EFMD Wallpaper 没有搜索 / 控制 UI，它只负责跟随共享状态。

### 控制与显示

- 当前曲目：与 Wallpaper 同款的直角封面画框 + 硬斜线阴影、纸色 + 墨色 + 等高线底、真实曲目编号 / 时间 / 库计数、EFMD 当前强调色、标题 / 作者 / 专辑 / 格式、LRC 同步歌词（当前行高亮居中、前后行渐隐）。
- 播放控制：播放/暂停、下一首（从队列取歌；队列为空则重播当前曲目）、可拖动进度条（手机可触摸拖动、键盘 ←/→ 10 秒步进）；空格键播放/暂停，Esc 关闭搜索面板。
- 合奏页不带频谱；实时的柱条 / 波形频谱只保留在 EFMD Wallpaper 中。
- 合奏状态指示：`LIVE`（共享播放中）/ `STANDBY`（连接正常、等待点歌）/ `OFFLINE`（服务断开，自动重连）。
- 页面打开时若主播放器仍在播本地音乐，会自动暂停主 `<audio>`，避免两路声音叠在一起；离开 `/ensemble` 后主播放器恢复可见。

移动端、横屏手机与平板均适配：
`docs/screens/ensemble-vp-mobile-portrait.png`、`ensemble-vp-landscape-phone.png`、`ensemble-vp-tablet.png`。

## 服务端共享状态 API

实现：`server/ensemble.js`（`EnsembleStore`），路由注册在 `server/index.js`。状态保存在服务进程内存中（重启服务即清空），字段如下。

### 数据模型

```jsonc
{
  "ok": true,
  "room": "ensemble",
  "active": true,              // 是否有共享曲目
  "track": {                   // 当前曲目（与 /api/collections 中的音频项结构兼容）
    "id": "…", "kind": "audio", "name": "无人值守", "artist": "观测站",
    "album": "夜间频段", "duration": 47.0465, "year": 2026, "ext": ".mp3",
    "hasArt": true, "hasLyrics": true, "art": "/api/art/…?w=720",
    "collectionId": "…", "collectionName": "04 观测站电台", "fileName": "…"
  },
  "queue": [ /* 排队中的曲目，结构同上 */ ],
  "playing": true,
  "positionMs": 12000,         // 响应该请求时刻的“有效进度”（播放中已按时间外推）
  "durationMs": 47046,
  "revision": 12,              // 每次状态变更 +1；客户端据此丢弃过期快照
  "updatedAt": 1798352400000,  // 服务端时间戳（ms）
  "updatedBy": "local",        // 登录用户名或 local
  "serverTime": 1798352412000
}
```

客户端不需要主动同步本地进度：每次收到快照时以 `positionMs` 为基准、本地 `performance.now()` 为时钟外推目标位置 `positionMs + (now - receivedAt)`，只有当音频实际进度与目标偏差超过阈值（约 1.25s）才 seek 纠正，因此各设备不会互相抢着写进度。

### 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/ensemble` | 读取当前快照（`Cache-Control: no-store`） |
| `GET` | `/api/ensemble/events` | SSE 事件流；连接后立即推送 `event: state`，之后每次变更推送新快照，15s 发送 `: ping` 心跳 |
| `POST` | `/api/ensemble/command` | 发送操作指令，返回操作后的完整快照（与 `GET` 同结构） |

`POST /api/ensemble/command` 请求体 `{ "action": "…", … }`：

| action | 额外字段 | 行为 |
| --- | --- | --- |
| `select` | `trackId` | 设为当前曲目，`positionMs=0`、`playing=true` |
| `enqueue` | `trackId` | 加入队列；若当前无曲目则直接作为当前曲目开始播放 |
| `remove` | `index` | 从队列移除第 `index` 项（0 起） |
| `play` / `pause` | — | 播放 / 暂停；暂停时把当前有效进度写回 `positionMs`，恢复播放时从该进度继续 |
| `seek` | `positionMs` | 跳转到指定毫秒（自动限制在 `[0, durationMs]`） |
| `next` | — | 弹出队列下一首并播放；队列为空则把当前曲目从头重播 |
| `ended` | `trackId`, `revision` | 设备播放到结尾时上报；仅当 `trackId`、`revision` 与当前一致且有效进度已在结尾 3.5s 容差内才推进（弹出队列下一首，队列为空则重播当前曲目）。多设备同时上报只生效一次 |
| `clear` | — | 停止并清空当前曲目与队列，`active=false`（离开合奏） |

错误返回 `400` JSON：`{ "error": "track_not_found" | "no_track" | "bad_position" | "bad_queue_index" | "queue_full" | "unknown_action", "message": "中文说明" }`。

### CORS 与鉴权

- CORS 中间件只对 `file://` 来源（`Origin: null` 或 `Origin: file://`，EFMD Wallpaper）以及同主机 / `localhost` 来源开放 `Access-Control-Allow-Origin` 与 `Allow-Methods: GET, HEAD, POST, OPTIONS`、`Allow-Headers: Content-Type, Range, X-Filename, Authorization`；这些来源的 `OPTIONS` 预检返回 `204`。无 Origin 的非浏览器调用仍允许（返回 `*`）。任意公网网页不会获得 CORS 授权（`OPTIONS` 返回 `403`、响应不带 ACAO），避免恶意页面在默认关闭登录时跨站调用本地写接口。`file://` 的 Wallpaper 仍可直接 `POST /api/ensemble/command`（JSON）。
- 启用访问控制时：`GET` / SSE 对已登录用户开放；`POST` 对 `viewer` 只读角色返回 `403`；未登录客户端无法加入合奏（因此 Wallpaper 同步需要服务关闭登录保护，或仅在内网使用）。
- 合奏状态仅在服务内存中，重启服务后清空；不写入磁盘。

## 网页端实现

- 路由：`public/app.js` 中 `NAV_META.ensemble`、`DEFAULT_NAV_ENTRIES`、`setNav()`、`route()` 新增 `/ensemble`；`route()` 离开时调用 `unmountEnsemble()`；安卓返回键（`window.EFMD_back`）在合奏页会返回资料库。
- 页面模块：`public/ensemble.js`（挂载到 `document.body` 的 `.ensemble-root` 全屏层，`body.ensemble-mode` 禁止底层滚动）。内部维护独立 `Audio`、EFMD 配色、LRC 解析、歌词居中、进度拖动与 SSE 重连（SSE 断开时每 2s 轮询兜底，15s 全量校准一次）；不加载模糊封面背景、粒子或频谱。
- 样式：`public/ensemble.css`（全部作用域限定在 `.ensemble-root` / `ens-*` 前缀，不污染站点主题）。从 EFMD 页面根变量读取 `--ef-paper / --ef-panel / --ef-ink / --ef-ink-2 / --ef-rule / --ef-chip / --ef-signal / --ef-on-signal / --ef-tri-*`，与 Wallpaper 保持同一套纸墨排版：三角起始色带、等高线、细线分区、直角画框、宽体 Saira 英文眉标 + MiSans 中文粗标题；不再使用模糊动态背景、发光、渐变或粒子。
- 配色：合奏页的按钮、进度条、当前歌词标记统一读取 EFMD 的当前强调色 `--ef-signal`（「其他 → 外观 → 配色」里的预设 / 自定义颜色 / 系统莫奈取色都会生效），不再从封面取色；切换配色会通过 `efmd-accent-change` 事件即时更新，切歌和加载封面不会把它改回琥珀色。
- 高斯模糊：封面加载时在 160px 低分辨率 Canvas 上预模糊并输出小 JPEG，背景层不再使用全屏 CSS `filter: blur()`；移动端同时关闭背景漂移动画与 `backdrop-filter`，避免 Android WebView 因全屏模糊重栅格化而产生周期性闪屏/封面短暂消失。
- 调试：`window.EFMD_ENSEMBLE.state` 返回当前连接 / 曲目 / 播放 / 目标进度 / 队列 / 歌词位置 / 强调色等，`window.EFMD_ENSEMBLE.refresh()` 主动拉取快照。
- 无人值守稳定性：自动播放被浏览器拦截时显示「点击开始播放」遮罩，任意点击恢复；`loadedmetadata` 后按目标进度 seek 再播放；播放失败/加载失败会重试当前共享曲目而不会擅自从自己的播放列表切歌。

## Wallpaper 同步

`wallpaper/efmd-wallpaper/app.js` 已接入同一份共享状态：

- 启动时连接 `/api/ensemble/events`（SSE）+ 首次 `GET /api/ensemble`，之后每 15s 校准、SSE 断开时每 2s 轮询。
- 只要共享状态 `active=true`：壁纸切换到 **合奏模式**——暂停自己的播放列表，播放共享曲目、进度按服务端外推并对齐（实测与目标偏差约 6–65ms）、歌词/封面/取色/频谱全部更新；角标显示 `LIVE`，状态栏显示 `LIVE`，页脚显示排队数量。
- 共享曲目播完时向 `/api/ensemble/command` 发送 `{action:'ended', trackId, revision}`，推进共享队列/重播。
- 共享状态被「结束合奏」清空后：壁纸自动回到自己的媒体库播放列表（随机/文件夹/当前属性全部照常）。
- 壁纸没有点歌、播放/暂停、进度条等控制 UI；这些只在网页端 `/ensemble` 提供。
- 需要本地预览固定内容时可在 URL 加 `&ensemble=0` 关闭共享状态跟随（`scripts/make-wallpaper-preview.mjs` 已默认加上）。

## 验证

自动化脚本：`node scripts/test-ensemble.mjs`（需 EFMD 运行中，自带示例音乐 `04 观测站电台` 与 `demo` 文件夹）。

实测结果（本机 Edge/Chromium 无头 + 真实 EFMD 服务）：

```text
nav: 合奏 / 莱茵终端 / 主题换装 / 连接
select sync: 无人值守 A 1.43s B 1.53s
pause sync: A 3.10 B 3.19
resume sync: A 3.83 B 3.93
seek sync: A 24.06 B 24.05 of 47
queue sync: 远岸
next sync: 远岸 A 0.94 B 0.92
room cleared on both web devices
wallpaper shared: 无人值守 time 1.21 target 1.26
wallpaper seek+play: 19.22s
wallpaper back to own playlist: 雨爱 count 37
ALL ENSEMBLE CHECKS PASSED
```

- 两个独立浏览器上下文（桌面 1440×900 + 手机 390×844）通过真实 UI 操作：搜索 → 立即播放、手机暂停/恢复、手机点击进度条 50%、加入队列、下一首、结束合奏；两端音频时间差约 0.02–0.10s。
- 手机竖屏、横屏 844×390、平板 1024×768 均无横向溢出（竖屏 / 平板纵向无滚动，手机横屏使用紧凑两栏布局）。
- `file://` 壁纸通过 CORS 预检 `POST /api/ensemble/command` 成功（200，队列同步）；清空后壁纸恢复自己的随机播放。
- 截图：`docs/screens/ensemble-01-standby.png`、`ensemble-02-search.png`、`ensemble-04-desktop-playing.png`、`ensemble-05-search-queue.png`、`ensemble-10-mobile-playing.png`、`ensemble-11-mobile-standby.png`、`ensemble-20-wallpaper-shared.png`、`ensemble-vp-*.png`。

## 边界

- 进度同步以服务端状态为准，属于「事件同步 + 本地外推」，不是逐样本音频流同步；设备间会有几十毫秒到数百毫秒的差异（网络/解码启动时间），局域网实测通常 < 0.2s。
- 合奏曲目只能来自当前 EFMD 媒体库中仍是 `kind: "audio"` 的条目；队列/当前曲目引用的文件被删除后，快照仍会保留队列 ID 但解析时自动跳过，当前曲目失效则视为无共享曲目。
- 服务重启会清空共享状态，所有设备回到各自的待机 / 壁纸自有播放列表。
- 多个浏览器标签同时打开 `/ensemble` 会各自播放一份音频（这是多设备场景的预期；同一台电脑上同时开多个标签会听到回声/叠音，保留一个即可）。
