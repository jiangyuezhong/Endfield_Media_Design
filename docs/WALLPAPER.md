# EFMD Wallpaper · Wallpaper Engine 网页壁纸

源码在 [`wallpaper/efmd-wallpaper/`](../wallpaper/efmd-wallpaper/)，是一个可直接导入 **Wallpaper Engine** 的 Web Wallpaper（`project.json` + `index.html` + `style.css` + `app.js` + 本地字体/预览图），不依赖构建步骤和外部 CDN。

它把 EFMD 媒体库当成壁纸内容源：**自动播放音乐、读取同名 LRC 歌词、加载封面、按封面取色**，并显示实时频谱、播放进度和本地时钟。

![Wallpaper 预览](screens/wallpaper-preview.png)

带歌词时的效果（`04 观测站电台`）：

![Wallpaper 歌词](screens/wallpaper-lyrics.png)

## 功能

- **来自 EFMD 的音频**：读取 `/api/library` 与 `/api/collections/:id`，汇总所有含音乐的文件夹；通过 `/media/:id` 播放（支持 Range；`crossOrigin=anonymous` + Web Audio）。
- **歌词同步**：读取 `/api/lyrics/:id`，解析 LRC（支持 `[mm:ss.xx]`、同一行多个时间戳、`[offset:]`），当前行高亮、前后行渐隐并自动居中滚动；无歌词显示「纯音乐 · 暂无歌词」。
- **封面与背景**：`/api/art/:id` 封面显示在左侧档案卡；同一张封面以模糊、缓慢漂移的方式铺满背景，并在切歌时淡入淡出。
- **封面取色**：在 Canvas 中采样封面主色并转为可读的强调色，驱动进度条、歌词指示线、频谱、光晕与粒子；封面为灰白/黑白时回退到属性里的琥珀强调色（`#FFB31F`）。
- **实时频谱**：Web Audio `AnalyserNode`（FFT 512）驱动柱条（含峰值帽）或波形（浮点时域数据自动归一化）；可选。若音频未被壁纸播放而 Wallpaper Engine 发来系统音频数据（`wallpaperRegisterAudioListener`），自动切到系统音频可视化。
- **多显示器比例**：1920×1080、3440×1440 超宽、1366×768 小屏与竖屏（1080×1920）均自适配，无滚动条。
- **异常状态**：EFMD 未启动 / 文件夹无音乐 / 浏览器阻止自动播放时显示状态卡片；服务离线每 5 秒自动重连，自动播放被拦截时点击任意处即可开始。
- **与网页「合奏」同步**：自动连接 EFMD 合奏共享状态（`GET /api/ensemble` + SSE `/api/ensemble/events`）。网页端「其他 → 合奏」点歌、播放/暂停、拖动进度、排队后，壁纸会切换到合奏曲目并与其他设备同步进度；「结束合奏」后自动回到自己的播放列表。壁纸没有点歌 / 控制界面，只跟随状态。详见 [`ENSEMBLE.md`](ENSEMBLE.md)。
- **Wallpaper Engine 集成**：提前注册 `window.wallpaperPropertyListener`（`applyUserProperties` / `applyGeneralProperties` / `setPaused`），支持属性热更新、FPS 限制（`fps`）、语言（`language`）与暂停时停表；`general.supportsaudioprocessing: true`。

## 安装 / 导入 Wallpaper Engine

1. 启动 EFMD 服务（Windows 上运行 `启动服务.cmd` 或 `npm start`），确认 `http://127.0.0.1:8787` 可打开。
2. 把整个 `wallpaper/efmd-wallpaper/` 文件夹复制到 Wallpaper Engine 的 `projects/myprojects/` 下，例如：
   ```text
   ...\steamapps\common\wallpaper_engine\projects\myprojects\efmd-wallpaper\
   ```
3. 重启 Wallpaper Engine（或在「已安装」页刷新），选中 **EFMD 声景档案 · Acoustic Archive**。
4. 右侧属性里确认 **EFMD 服务地址**（默认 `http://127.0.0.1:8787`）；若 EFMD 装在其他设备，填 `http://192.168.x.x:8787`。也可以在 Wallpaper Engine 编辑器里直接打开 `index.html` 进行调整。

> 需要在属性里填写的文件夹名（`folder`）会匹配 EFMD 文件夹的**名称片段或 ID**，例如 `观测站`、`demo`、`网易云`；留空则播放全部音乐文件夹。
>
> 目前壁纸只读访问 EFMD 的公开接口；若在 EFMD 开启了登录保护，壁纸无法携带登录态，请先在 EFMD 关闭访问控制，或只在可信内网使用。

## 属性（Wallpaper Engine 右侧栏）

| key | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `serverurl` | textinput | `http://127.0.0.1:8787` | EFMD 服务地址；修改后自动重新拉取媒体库 |
| `folder` | textinput | 空 | 音乐文件夹名称片段或 ID；留空 = 全部音乐 |
| `shuffle` | bool | 开 | 开：随机顺序；关：按文件夹 / 曲目顺序 |
| `volume` | slider 0–100 | 35 | 壁纸播放音量 |
| `showclock` | bool | 开 | 显示右上角时钟 |
| `clock24` | bool | 开 | 24 小时制（关 = 12 小时制 AM/PM） |
| `showseconds` | bool | 关 | 时钟显示秒 |
| `showlyrics` | bool | 开 | 显示歌词区（关 = 隐藏并让右侧版式重新居中） |
| `lyricsize` | slider 80–140 | 100 | 歌词字号百分比 |
| `showviz` | bool | 开 | 显示频谱 |
| `vizstyle` | combo | `bars` | `bars` 柱条 / `wave` 波形 |
| `showprogress` | bool | 开 | 显示进度条与时间 |
| `tintfromcover` | bool | 开 | 从封面提取强调色 |
| `accent` | color | `1.0 0.70 0.12`（琥珀） | 封面取色关闭或封面无彩色时使用 |
| `particles` | bool | 开 | 背景微尘粒子 |
| `blur` | slider 0–60 | 30 | 背景封面模糊半径 (px) |
| `dim` | slider 25–85 | 58 | 背景压暗程度 (%) |

属性回调遵循 Wallpaper Engine 的「只包含变化字段」语义，每次都会合并到当前状态，因此修改服务地址/文件夹/随机播放时会自动重建播放列表；其余属性即时生效，无需重启壁纸。

## 实现说明

- **纯静态**：无 ES Module、无打包器、无外链；`<script src="app.js" defer>` 在 `file://` 下的 CEF 中可直接加载，字体通过相对路径 `@font-face` 加载（Saira、MiSans 及许可文件已复制到 `assets/fonts/`）。
- **API 调用**：`/api/library` → `/api/collections/:id` → `/api/lyrics/:id`；封面 `/api/art/:id`；音频 `/media/:id`。EFMD 全局 `Access-Control-Allow-Origin: *` 让 `file://` 起源（`Origin: null`）可以读取 JSON、让 Canvas 读取封面像素以及接入 Web Audio。
- **播放流程**：随机或从第一首开始 → `audio.src = server + '/media/' + id` → `play()`；`ended` 自动下一首，出错时探测 `/api/ping` 判断是服务离线还是单曲损坏，离线切到重连卡片，单曲失败则跳下一首。
- **合奏模式**：SSE / 15s 校准 / 断线 2s 轮询 `/api/ensemble`；共享曲目有效时（`active:true`）暂停自有列表，按 `positionMs + 本地经过时间` 计算目标进度，偏差 >1.25s 自动 seek；播放/暂停命令立即生效；曲目播完向 `/api/ensemble/command` 上报 `ended`（带 `trackId` + `revision`，多设备只生效一次）；共享状态清空后重新拉取自己的媒体库播放列表。`?ensemble=0` 可关闭同步用于本地固定预览。
- **性能**：背景/光晕全部用 CSS 动画与变量；Canvas 粒子约 18–64 个、30fps 上限；频谱按 `fps` 属性限制；`setPaused(true)` 时停止绘制与时钟。可关闭粒子 / 频谱 / 减小模糊以节省 GPU。
- **调试 API**：`window.EFMD_WALLPAPER` 暴露 `state`（含 `mode: 'own'|'shared'`、`sharedActive`、`sharedRevision`、`sharedQueue`、`sharedTargetMs` 等）、`next()`、`prev()`、`playAt(i)`、`refresh()`、`seek(seconds)`、`debug()`，也支持方向键切歌、空格暂停（在普通浏览器里预览时可用；合奏模式下忽略）。URL 参数 `?server=...&folder=...&shuffle=0&vizstyle=wave&volume=35&ensemble=0` 便于本地测试。
- **字体许可**：Saira（SIL OFL，`assets/fonts/Saira-OFL.txt`）与 MiSans（`assets/fonts/MiSans-license.pdf`、`NOTICE.txt`）随壁纸目录原样附带。

## 本地验证 / 重新生成预览

脚本 `scripts/make-wallpaper-preview.mjs` 使用 `playwright-core` + Edge 无头浏览器：

```powershell
# 先启动 EFMD（默认 http://127.0.0.1:8787），并确保有 demo（带封面）与 04 观测站电台（带歌词）示例媒体
node scripts/make-wallpaper-preview.mjs
```

脚本会：
1. 用 `demo` 文件夹里的 `Garden`（彩色封面）在 1920×1080 下生成 `wallpaper/efmd-wallpaper/preview.jpg` 与 `docs/screens/wallpaper-preview.png`；
2. 用 `观测站` 文件夹验证歌词行在播放中推进、封面取色生效、页面无横向/纵向溢出、无 console 错误，并输出 `docs/screens/wallpaper-lyrics.png`。

已做的额外检查：

- 1920×1080 / 3440×1440 / 1366×768 / 1080×1920 四个视口 `scrollWidth/scrollHeight` 无溢出；标题、封面都在视口内。
- `vizstyle=wave` 时 Canvas 实际非透明行约 48/70 像素（未修前仅 2–6 像素）。
- 模拟 Wallpaper Engine `applyUserProperties`：关闭歌词/频谱/进度/时钟、修改音量与强调色、关闭封面取色、切换 FPS=30 均即时生效，播放不中断。
- 模拟自动播放被拦截：显示「点击开始播放」卡片，点击后进入 `playing: true`。
- 服务离线（`server=http://127.0.0.1:9876`）：显示重连卡片与 `OFFLINE` 状态，5 秒后自动重试；匹配不到文件夹时显示对应文案。
- 合奏联调（`node scripts/test-ensemble.mjs`）：共享选中 → 壁纸切到 `shared` 模式并播放同一首（与目标进度差约 0.05s）；seek/play 后对齐；清空合奏后回到 `own` 模式继续自有列表；`file://` 来源的 JSON POST 通过 CORS 预检。

## 已知边界

- 壁纸默认在自己的播放列表里播放 EFMD 音乐；当网页「合奏」房间有活跃曲目时，壁纸会**临时切换到合奏模式**跟随所有设备播放同一首歌与统一进度，结束合奏后恢复自己的播放列表。壁纸本身不提供点歌搜索与控制按钮（仅在网页端 `/ensemble` 提供）。
- 合奏同步依赖 EFMD 的 `/api/ensemble` 接口（由当前服务端提供）；旧版服务端没有该接口时，壁纸自动按自有播放列表正常工作。
- 封面取色依赖 Canvas 读取跨域图片；EFMD 的 CORS 头已满足，但若通过其他反代去掉了 `Access-Control-Allow-Origin`，会回退到 `accent` 属性颜色，频谱 Web Audio 也可能退回系统音频/装饰波形。
- 网易云下载的歌曲若没有内嵌封面，会显示 EFMD 品牌占位封面（渐变 + 图标），属正常情况。
- 壁纸不负责拉起 EFMD 服务；请把 EFMD 设为开机启动，或让壁纸显示重连卡片等待服务恢复。
