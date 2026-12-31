# EFMD 声景档案 · Wallpaper Engine 网页壁纸

源码在 [`wallpaper/efmd-wallpaper/`](../wallpaper/efmd-wallpaper/)，是一个可直接导入 **Wallpaper Engine** 的 Web Wallpaper（`project.json` + `index.html` + `style.css` + `app.js` + 本地字体/预览图），不依赖构建步骤和外部 CDN。

它把 EFMD 媒体库当成壁纸内容源：自动播放音乐、读取同名 LRC 歌词、加载封面，并显示实时频谱、播放进度和本地时钟。视觉采用与 EFMD 一致的**纸墨工业设计语言**，并读取当前 EFMD 主题配色。12 月下旬时钟会变成跨年倒计时，零点弹出新年卡片（见下文「跨年彩蛋」）。

![Wallpaper 预览](screens/wallpaper-preview.png)

带歌词时的效果（`04 观测站电台`）：

![Wallpaper 歌词](screens/wallpaper-lyrics.png)

无封面曲目（回退到当前 EFMD 主题色 `rate-ui` 的蓝色）：

![无封面回退主题色](screens/wallpaper-nocover.png)

默认 EFMD 主题（无活动主题时回退琥珀色）：

![默认 EFMD 琥珀色](screens/wallpaper-default-theme.png)

## 设计语言

- 纸 `--wp-paper` / 墨 `--wp-ink` / 单一强调色 `--wp-signal`，三色起始条、1px 细线分区、局部等高线背景。
- 宽体 Saira 大写英文眉标在上、粗体 MiSans 中文标题在下；标题、作者、专辑、格式、进度、曲库计数都是 EFMD 的真实数据。
- 封面是直角画框 + 墨色编号条 + 斜线硬阴影；编号条、当前歌词标记等带切角的形态只用于可读的状态标记。
- 背景不再使用全屏模糊封面、霓虹发光、柔光渐变或粒子；这些元素已从新布局移除。实时频谱保留在壁纸内，改成平面的强调色柱条 / 墨色峰值帽。
- 手机竖屏、手机横屏、平板、16:9 与超宽屏分别适配，不产生滚动条。

## 主题配色接入

- 壁纸通过公开只读接口 `GET /api/theme/active` 读取当前 EFMD 主题，不需要读取浏览器 `localStorage`（壁纸在 `file://` 下运行，无法跨源读取 EFMD 页面存储）。
- 启动时、切换服务地址时以及每 30 秒刷新一次主题；读取主题的 `tokens`：
  `--ef-paper`、`--ef-panel`、`--ef-ink`、`--ef-ink-2`、`--ef-rule`、`--ef-chip`、`--ef-signal`、`--ef-on-signal`、`--ef-tri-a/b/c`，
  分别映射到壁纸的 `--wp-*` 变量。当前主题为 `rate-ui` 时，壁纸使用它的浅蓝纸面、墨色与蓝色强调色；切到默认主题时回退 EFMD 的暖纸 `#f3f1ea` + 琥珀 `#ffb31f`。
- 强调色优先级：**封面可提取出有效颜色** → 使用封面强调色；**无封面 / 封面灰白 / 关闭 `tintfromcover`** → 使用 EFMD 当前主题的 `--ef-signal`；服务不可达或无法读取主题时 → 使用 `accent` 备用色。
- Wallpaper Engine 属性面板的「无封面时跟随 EFMD 当前主题色」(`followtheme`，默认开) 可以关闭主题色回退；「离线备用强调色」(`accent`) 只在主题不可用时生效。

> `/api/theme/active` 需要 EFMD 1.3.0 及以上版本（该接口已对 `file://` 壁纸开放 CORS GET）。旧版 EFMD 没有该接口时会自动使用默认 EFMD 琥珀配色，其他功能和本机 `accent` 备用色仍可用。

## 功能

- **来自 EFMD 的音频**：读取 `/api/library` 与 `/api/collections/:id`，汇总所有含音乐的文件夹；通过 `/media/:id` 播放（支持 Range；`crossOrigin=anonymous` + Web Audio）。
- **歌词同步**：读取 `/api/lyrics/:id`，解析 LRC（支持 `[mm:ss.xx]`、同一行多个时间戳、`[offset:]`），当前行高亮、前后行渐隐并自动居中滚动；无歌词显示「纯音乐 · 暂无歌词」。
- **封面与主题色**：`/api/art/:id` 用于画框封面；Canvas 从封面提取强调色；没有封面时使用主题色（详见上节）。
- **实时频谱**：Web Audio `AnalyserNode`（FFT 512）驱动柱条（含峰值帽）或波形（浮点时域数据自动归一化）；可选。若音频未被壁纸播放而 Wallpaper Engine 发来系统音频数据（`wallpaperRegisterAudioListener`），自动切到系统音频可视化。频谱样式跟随当前强调色：有封面用封面色，否则用主题色。
- **多显示器比例**：1920×1080、3440×1440、1366×768、1080×1920、390×844、844×390 均自适配，无滚动条。
- **异常状态**：EFMD 未启动 / 文件夹无音乐 / 浏览器阻止自动播放时显示状态卡片；服务离线每 5 秒自动重连，自动播放被拦截时点击任意处即可开始。
- **与网页「合奏」同步**：自动连接 EFMD 合奏共享状态（`GET /api/ensemble` + SSE `/api/ensemble/events`）。网页端「其他 → 合奏」点歌、播放/暂停、拖动进度、排队后，壁纸会切换到合奏曲目并与其他设备同步进度；「结束合奏」后自动回到自己的播放列表。壁纸保留实时频谱，网页端合奏页面不渲染频谱。
- **Wallpaper Engine 集成**：提前注册 `window.wallpaperPropertyListener`（`applyUserProperties` / `applyGeneralProperties` / `setPaused`），支持属性热更新、FPS 限制（`fps`）、语言（`language`）与暂停时停表；`general.supportsaudioprocessing: true`。

## 安装 / 导入 Wallpaper Engine

1. 启动 EFMD 服务（Windows 上运行 `启动服务.cmd` 或 `npm start`），确认 `http://127.0.0.1:8787` 可打开。
2. 把整个 `wallpaper/efmd-wallpaper/` 文件夹复制到 Wallpaper Engine 的 `projects/myprojects/` 下，例如：
   ```text
   ...\steamapps\common\wallpaper_engine\projects\myprojects\efmd-wallpaper\
   ```
3. 重启 Wallpaper Engine（或在「已安装」页刷新），选中 **EFMD 声景档案**。
4. 右侧属性里确认 **EFMD 服务地址**（默认 `http://127.0.0.1:8787`）；若 EFMD 装在其他设备，填 `http://192.168.x.x:8787`。也可以在 Wallpaper Engine 编辑器里直接打开 `index.html` 进行调整。

> 需要在属性里填写的文件夹名（`folder`）会匹配 EFMD 文件夹的**名称片段或 ID**，例如 `观测站`、`demo`、`网易云`；留空则播放全部音乐文件夹。
>
> 目前壁纸只读访问 EFMD 的公开接口；若在 EFMD 开启了登录保护，壁纸无法携带登录态，请先在 EFMD 关闭访问控制，或只在可信内网使用。

## 属性（Wallpaper Engine 右侧栏）

| key | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `serverurl` | textinput | `http://127.0.0.1:8787` | EFMD 服务地址；修改后自动重新拉取媒体库并刷新主题 |
| `folder` | textinput | 空 | 音乐文件夹名称片段或 ID；留空 = 全部音乐 |
| `shuffle` | bool | 开 | 开：随机顺序；关：按文件夹 / 曲目顺序 |
| `volume` | slider 0–100 | 35 | 壁纸播放音量 |
| `showclock` | bool | 开 | 显示右上角时钟 |
| `clock24` | bool | 开 | 24 小时制（关 = 12 小时制 AM/PM） |
| `showseconds` | bool | 关 | 时钟显示秒 |
| `showlyrics` | bool | 开 | 显示歌词区（关 = 隐藏并让右侧版式重新居中） |
| `lyricsize` | slider 80–140 | 100 | 歌词字号百分比 |
| `showviz` | bool | 开 | 显示频谱（Wallpaper 专属，网页合奏页不再有频谱） |
| `vizstyle` | combo | `bars` | `bars` 柱条 / `wave` 波形 |
| `showprogress` | bool | 开 | 显示进度条与时间 |
| `tintfromcover` | bool | 开 | 有封面时从封面提取强调色 |
| `followtheme` | bool | 开 | 无可用封面颜色时跟随 EFMD 当前主题色 |
| `accent` | color | `1.0 0.70 0.12`（琥珀） | 离线备用强调色：EFMD 不可达或主题不可用时 |

> 旧的 `particles` / `blur` / `dim` 属性已随旧版模糊封面背景一起移除；旧 Wallpaper Engine 配置里的这些字段会被忽略，不影响加载。属性回调仍按「只包含变化字段」合并，修改服务地址/文件夹/随机播放会自动重建播放列表；其余属性即时生效，无需重启壁纸。

## 实现说明

- **纯静态**：无 ES Module、无打包器、无外链；`<script src="app.js" defer>` 在 `file://` 下的 CEF 中可直接加载，字体通过相对路径 `@font-face` 加载（Saira、MiSans 及许可文件已复制到 `assets/fonts/`），等高线图位于 `assets/contours/`。
- **API 调用**：`/api/library` → `/api/collections/:id` → `/api/lyrics/:id`；封面 `/api/art/:id`；音频 `/media/:id`；主题 `/api/theme/active`。EFMD 的 CORS 全局中间件让同主机 / `localhost` / `file://` 来源可读取公开接口与 Canvas 封面像素。
- **播放流程**：随机或从第一首开始 → `audio.src = server + '/media/' + id` → `play()`；`ended` 自动下一首，出错时探测 `/api/ping` 判断是服务离线还是单曲损坏，离线切到重连卡片，单曲失败则跳下一首。
- **主题读取**：`applyActiveTheme()` 只使用主题颜色 token，不执行主题携带的 CSS/JS、不加载主题背景视频；壁纸保持自身 EFMD 版式。每次刷新递增 `themeSeq` 丢弃过期响应；服务断开时回退默认 EFMD 配色并保留重连能力。
- **合奏模式**：SSE / 15s 校准 / 断线 2s 轮询 `/api/ensemble`；共享曲目有效时（`active:true`）暂停自有列表，按 `positionMs + 本地经过时间` 计算目标进度，偏差 >1.25s 自动 seek；播放/暂停命令立即生效；曲目播完向 `/api/ensemble/command` 上报 `ended`（带 `trackId` + `revision`，多设备只生效一次）；共享状态清空后重新拉取自己的媒体库播放列表。`?ensemble=0` 可关闭同步用于本地固定预览。
- **跨年彩蛋**：`updateClock()` 在 12/20 – 12/31 把时钟日期行替换为 `距 <次年> · HH:MM:SS`（超过 1 天 `N天 HH:MM:SS`），01/01 – 01/05 显示 `<新年> 新年快乐`；零点（00:00–00:05 内任意一次时钟刷新）弹出 `#nyBurst` 纸墨卡片：放射光（`repeating-conic-gradient` + 慢速旋转）+ 面板 + 大年份 + `新年快乐` + 琥珀 `HAPPY NEW YEAR` 标签，14 秒后自动收起；`?newyear=burst` 可立即预览、`?newyear=0` 关闭整套逻辑。`EFMD_WALLPAPER.newyearBurst(year)` / `.hideNewyearBurst()` 可手动触发 / 收起，`state.newyearBurst` / `state.newyearPreview` 反映当前状态。
- **性能**：没有全屏 `filter: blur()` / 粒子循环；背景为平面纸色 + 静态等高线 SVG。频谱按 `fps` 属性限制；`setPaused(true)` 时停止绘制与时钟。可关闭频谱或减小歌词字号以节省 GPU。跨年卡片只在零点出现 14 秒，关掉 `prefers-reduced-motion` 下不旋转不缩放入场。
- **调试 API**：`window.EFMD_WALLPAPER` 暴露 `state`（含 `mode: 'own'|'shared'`、`themeId`、`themeLoaded`、`themeAccent`、`accentSource: 'cover'|'theme'|'manual'`、`paper`、`ink`、`sharedRevision`、`sharedQueue`、`sharedTargetMs` 等），以及 `next()`、`prev()`、`playAt(i)`、`refresh()`、`seek(seconds)`、`debug()`；也支持方向键切歌、空格暂停（普通浏览器预览可用；合奏模式下忽略）。URL 参数 `?server=...&folder=...&shuffle=0&vizstyle=wave&volume=35&tintfromcover=0&followtheme=0&ensemble=0&newyear=burst|0` 便于本地测试。
- **字体许可**：Saira（SIL OFL，`assets/fonts/Saira-OFL.txt`）与 MiSans（`assets/fonts/MiSans-license.pdf`、`NOTICE.txt`）随壁纸目录原样附带。

## 本地验证 / 重新生成预览

脚本 `scripts/make-wallpaper-preview.mjs` 使用 `playwright-core` + Edge 无头浏览器：

```powershell
# 先启动 EFMD（默认 http://127.0.0.1:8787），并确保有 demo（带封面）与 04 观测站电台（带歌词）示例媒体
node scripts/make-wallpaper-preview.mjs
```

脚本会：

1. 用 `demo` 文件夹里的 `Garden`（彩色封面）在 1920×1080 下生成 `wallpaper/efmd-wallpaper/preview.jpg` 与 `docs/screens/wallpaper-preview.png`，并验证活动主题 ID / 主题色生效且封面强调色优先；
2. 用 `观测站` 文件夹验证歌词行在播放中推进、无溢出、无 console 错误，并输出 `docs/screens/wallpaper-lyrics.png`；
3. 在媒体库中找一首真实无封面曲目，验证 `accentSource === 'theme'` 且颜色等于当前 EFMD 主题的 `--ef-signal`，输出 `docs/screens/wallpaper-nocover.png`；
4. 已校验 1920×1080 / 3440×1440 / 1366×768 / 1080×1920 / 390×844 / 844×390 均无横向或纵向溢出；`docs/screens/wallpaper-default-theme.png` 为无活动主题（默认 EFMD 琥珀色）时的回退截图（用路由拦截 `/api/theme/active` 返回 `active:null` 生成）。

另测：`?vizstyle=wave` 时波形为平面强调色线；`prefers-reduced-motion` 下歌词位移与封面淡入停用；旧属性 `particles` / `blur` / `dim` 不再影响新布局。

## 已知边界

- 需要 EFMD 关闭登录保护才能读取媒体库与主题；主题接口是公开只读的，但开启登录后会返回未授权，此时自动回退默认 EFMD 配色。
- 壁纸只读主题的**颜色 token**，不会套用主题的 CSS、JS、导航位置、背景图/视频或字体；这套纸墨结构是壁纸自己的 EFMD 版式，不能由主题任意替换。
- 合奏同步依赖 EFMD 的 `/api/ensemble` 接口（由当前服务端提供）；旧版服务端没有该接口时，壁纸自动按自有播放列表正常工作。
- 封面取色依赖 Canvas 读取跨域图片；EFMD 的 CORS 头已满足，但若通过其他反代去掉了 `Access-Control-Allow-Origin`，会回退到主题色（或离线 `accent`），频谱 Web Audio 也可能退回系统音频/装饰波形。
- 网易云下载的歌曲若没有内嵌封面，会显示 EFMD 暂无封面占位并采用主题色作为强调色，属正常情况。
- 壁纸不负责拉起 EFMD 服务；请把 EFMD 设为开机启动，或让壁纸显示重连卡片等待服务恢复。
- Wallpaper Engine 会缓存 `file://` 的脚本和样式；覆盖更新壁纸项目文件后，请用 Wallpaper Engine 的「打开壁纸」/重新选择该壁纸（或重启 Wallpaper Engine）让新版本生效。源码已给 `app.js` / `style.css` 加 `?v=1.4.1-ny` 版本参数来避开旧缓存。若合奏同步不跟随，先确认壁纸页脚显示的服务器地址与网页 `/ensemble` 打开的服务器是同一台，再检查 `serverurl` 属性。
