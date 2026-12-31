# EFMD v1.4.1

Local image + music archive for a home LAN, with Android client and optional embedded Node server.

## 2026-12-31 跨年彩蛋（NEW YEAR PROTOCOL）

- 新增纯前端跨年彩蛋 `public/newyear.js` + `public/newyear.css`（不改服务端、不改安卓原生代码）：12/20 – 12/31 页脚注入倒计时 chip（`距 2027 04:59:12`，超过 1 天显示 `N天 HH:MM:SS`），01/01 – 01/05 显示 `2027 新年快乐` 并点击直接重播庆祝，其余日期完全隐藏。`/ensemble` 合奏页是全屏层会盖住页脚，chip 会自动搬进 `.ens-footer` 并在离开后回到 `.site-foot`。
- 全屏覆盖层（挂在 `body`，`z-index: 2147483600`，高于合奏页与播放器，按 `Esc` 或按钮关闭，锁定滚动）：倒计时视图含描边年份水印、`时 : 分 : 秒` 大数字（超 24 小时自动切 `天`）、目标时刻与剩余时间、最后 1 小时进度条、`预演跨年`（10 秒倒数后进入庆祝）与 `进入合奏`；庆祝视图含 `NEW YEAR PROTOCOL COMPLETE · 旧年已归档`、渐变琥珀年份、`新年快乐 / HAPPY NEW YEAR`、随机档案文案、`合奏跨年` / `继续浏览`。
- 零点自动庆祝：覆盖层开着时在 12/31 → 01/01 跨越瞬间原地切换为庆祝（不自动关闭）；页面未打开时零点自动弹出并在 28 秒后收起；零点后 00:00–00:05 内首次打开页面同样弹出一次（`sessionStorage` 每会话一次）；休眠错过 5 分钟内仍会庆祝。
- 烟花：原生 Canvas 2D 琥珀色系（环形 / 填充 / 垂柳 / 花形四种爆裂 + 火箭拖尾 + 白色闪光核），`destination-out` 逐帧拖尾，粒子上限按屏宽自适应（<700px 为 620，否则 1100）。`data-ef-effects="off"`（主题页「关闭主题特效」）或系统减少动态时跳过 Canvas 循环，改为 CSS 静态放射光。
- 调试 / 开关：`?newyear=1` 打开倒计时、`?newyear=burst` 打开并立刻 10 秒预演、`?newyear=0` 完全禁用；`window.EFMD_NEWYEAR`（`state` / `open` / `close` / `preview` / `celebrate` / `setNow`）与 `efmd:newyear` 事件，便于主题与插件联动。
- EFMD Wallpaper：时钟日期在 12/20 – 12/31 显示 `距 2027 · HH:MM:SS`、01/01 – 01/05 显示 `2027 新年快乐`；零点弹出纸墨风 `2027 / 新年快乐` 卡片 14 秒（旋转放射光），`?newyear=burst` 预览、`?newyear=0` 关闭；`app.js` / `style.css` 版本参数改为 `?v=1.4.1-ny` 避开壁纸缓存。
- 验证：新增 `scripts/test-newyear.mjs`（模拟时钟跨零点、预演、零点后自动弹出与每会话一次、特效关闭、390×844 / 844×390 / 1024×768 视口、`/ensemble` chip 与层级、`?newyear=0`、Wallpaper 倒计时与卡片）全部通过；截图 `docs/screens/newyear-*.png`，说明见 [`NEWYEAR.md`](NEWYEAR.md)。
- 版本号保持 `1.4.1`（本次无原生 / 打包变更；Server APK 内嵌网页资源已按需重建）。

## v1.4.1 修复

- **Wallpaper 合奏同步恢复**：Wallpaper 的 `app.js` / `style.css` 引用加上版本参数（`?v=1.4.1`），避免 Wallpaper Engine 的 `file://` 页面缓存继续运行旧脚本（旧脚本没有合奏 SSE）；更新壁纸项目后重新加载一次即可。
- **启动时不再先连错服务器**：把首次 `connectEnsembleSync()` 延后到 Wallpaper Engine 的 `serverurl` 属性到达之后（250ms），避免先连接默认 `127.0.0.1:8787` 的另一个空合奏房间、再断线重连；属性晚到时仍会通过 `applyProps` 立即重连。
- **验证**：本地 `scripts/test-ensemble.mjs` 全套通过；另用 Wallpaper Engine 命令行 `-control openWallpaper` 实际重载 `index1` 项目，确认其 SSE 连接到 `192.168.5.159:8787` 并能随网页点歌即时切换曲目（新请求/音频连接来自 `webwallpaper64` 进程）。
- **版本**：`1.4.0 → 1.4.1`；Archive / Server / Gecko versionCode `8 / 7 / 8`，Windows Setup ProductVersion `1.4.1`。

## v1.4.0 更新

- **网页合奏与 Wallpaper 共用纸墨设计语言与前端版式**：`/ensemble` 重做为与 EFMD Wallpaper 相同的纸墨页面——原始 EFMD 图标、三色起始条、纸色 + 等高线背景、直角封面画框 + 硬斜线阴影、真实曲目编号与计数、宽体 Saira 英文眉标 / 粗体 MiSans 中文标题、细线分区、下划线式进度条与切角控制按钮。
- **共用主题配色**：合奏页读取 EFMD 根变量 `--ef-paper / --ef-panel / --ef-ink / --ef-ink-2 / --ef-rule / --ef-chip / --ef-signal / --ef-on-signal / --ef-tri-*`，与 Wallpaper 的主题 tokens 同步；强调色仍服从 EFMD 配色 / 自定义 / 莫奈取色。
- **移除旧视觉层**：合奏页不再加载模糊封面动态背景、`ens-bg` 光晕、粒子 Canvas、封面 glow 或封面取色层；点歌面板 / 队列 / 结果列表同步改成纸墨表格样式，保持点歌、立即播放、队列与「结束合奏」功能。网页合奏仍不含频谱；Wallpaper 频谱保留。
- **测试**：`scripts/test-ensemble.mjs` 增加「无旧背景/粒子/频谱层、使用纸墨等高线与硬阴影」断言并通过；`ensemble-01/02/04/05/10/11/20` 与 `ensemble-vp-*` 截图全部重新生成。
- **版本**：`1.3.1 → 1.4.0`；Archive / Server / Gecko versionCode `7 / 6 / 7`，Windows Setup ProductVersion `1.4.0`。

## v1.3.1 修复

- **Wallpaper 品牌图标恢复**：顶栏恢复使用 `assets/icons/efmd-512.png` 的 EFMD 原始字母组合图标，不再显示重做时误用的单字母「E」；预览图与文档截图同步更新。
- **版本**：`1.3.0 → 1.3.1`；Archive / Server / Gecko versionCode `6 / 5 / 6`，Windows Setup ProductVersion `1.3.1`。

## v1.3.0 更新

- **EFMD Wallpaper 按 EFMD 设计语言重做**：采用纸墨配色、单一强调色、宽体 Saira 英文眉标 / 粗体 MiSans 中文、真实编号与曲目计数、细线分区、直角画框 + 硬斜线阴影、等高线背景与三色起始条；移除旧的模糊封面背景、发光、渐变光晕与微尘粒子。保留 Wallpaper 内实时频谱，重做为平面强调色柱条 / 波形与墨色峰值帽。
- **Wallpaper 接入 EFMD 主题配色**：通过公开只读 `GET /api/theme/active` 读取当前主题 tokens（纸 / 板 / 墨 / 次墨 / 细线 / 强调色 / 三色条），启动、切换服务地址和每 30 秒刷新；有一个可见的「无封面时跟随 EFMD 当前主题色」(`followtheme`) 属性。当前 `rate-ui` 主题的蓝色纸墨与强调色已实测生效；无活动主题时回退 EFMD 暖纸 + 琥珀。
- **强调色优先级**：有可用的彩色封面 → 取封面强调色；无封面 / 灰白封面 / 关闭 `tintfromcover` → 取 EFMD 当前主题的 `--ef-signal`；服务或主题不可达 → 离线备用 `accent`。`/api/theme/active` 已对 `file://` 壁纸开放 CORS GET；此前因注册在 CORS 中间之前而无法跨源读取的问题已修复。
- **网页端合奏移除频谱**：删除 `#ensViz`/频谱 Canvas、绘制与频谱状态字段，底栏改为全宽播放/进度；Wallpaper 保留频谱。合奏回归测试新增「不渲染频谱」断言；`make-wallpaper-preview.mjs` 新增主题 ID / 主题色、封面优先、真实无封面曲目回退主题色的断言。
- 新增截图：`docs/screens/wallpaper-nocover.png`、`docs/screens/wallpaper-default-theme.png`；更新 `preview.jpg`、`wallpaper-preview.png`、`wallpaper-lyrics.png` 与文档 `docs/WALLPAPER.md`。
- **版本**：`1.2.1 → 1.3.0`；Archive / Server / Gecko versionCode `5 / 4 / 5`，Windows Setup ProductVersion `1.3.0`。

## v1.2.1 修复

- **合奏页移动端闪屏修复**：封面背景改为在 160px 低分辨率 Canvas 上一次预模糊（输出小 JPEG），不再对全屏动态层使用 CSS `filter: blur()`；移动端关闭 `backdrop-filter` 和背景漂移动画，避免 Android WebView 周期性丢帧 / 封面短暂空白。桌面端同样使用预模糊，视觉保持。
- 回归验证：在已连接的 Android 测试机上录制合奏页 8 秒，修复前逐帧亮度差峰值约 19.7（封面闪空），修复后最大约 0.8、无异常帧；`scripts/test-ensemble.mjs` 新增预模糊与移动端无实时模糊的断言并全部通过。
- **版本**：`1.2.0 → 1.2.1`；Archive / Server APK versionCode `4 / 3`，Gecko `4`，Windows Setup ProductVersion `1.2.1`。

## v1.2.0 新增

- **合奏接入 EFMD 配色**：合奏页的按钮、进度、频谱、粒子与光晕统一读取当前强调色 `--ef-signal`，预设配色、自定义颜色与系统莫奈取色都会即时生效，切歌/加载封面不再改回琥珀色。
- **客户端兼容旧服务器**：Archive 客户端在旧版服务器页面缺少原生媒体桥时注入 `android/assets/media-shim.js`，仍可向 `PlaybackService` 同步歌曲信息并响应 Super Island / 通知栏控制。
- **收紧 CORS**：只对 `file://`（Wallpaper）、同主机 / `localhost` 与无 Origin 的调用开放跨域；任意公网网页不再能跨站 POST 本地接口。
- **版本与构建**：项目版本升至 `1.2.0`；Archive / Server APK 的 versionCode 分别升至 3 / 2，Gecko 升至 3，安装包版本同为 `1.2.0`。

## Highlights

- Folder-based media library, EXIF/time sorting, lyrics, covers, Media Session.
- Android client with UDP discovery, manual `http://` / `https://` URLs, file picker and DownloadManager.
- File manager: images/audio/LRC to library, other files to `shared/`; move, delete, download.
- MIDI piano-roll playback using synthesized WAV + `<audio>` (works in Android WebView).
- Browser audio conversion: WAV 16-bit PCM and MP3 192 kbps.
- Login, viewer/editor/admin roles, IP rate limiting, localhost-only config at `127.0.0.1:8788`.
- Optional HTTPS, reverse-proxy support, certificate and plaintext warnings.
- Material You / Monet colors in the APK with fallback, plus 8 accent presets and custom colors.
- Six UI languages (zh/en/ja/fr/de/ru), with AI-translated locales marked in the selector.
- Android 15 system bar/edge-to-edge fix; light/dark bars sync with the in-app theme.
- New EFMD launcher icon, adaptive icon, PWA icons, favicon and Windows installer icon.
- IPv6 / dual-stack networking: HTTP listens on `::` with `ipv6Only:false` and falls back to `0.0.0.0` when IPv6 is unavailable; UDP discovery runs on both UDP4 and UDP6; `/api/info` / connect page expose bracketed IPv6 addresses; Android client accepts `http://[fd00::1]:8787` and discovers global/ULA IPv6 candidates. See `docs/IPV6.md`.
- **IPv6 privacy filter**: MAC-derived EUI-64 IPv6 addresses (interface ID containing `ff:fe`) are dropped in `server/index.js` before `/api/info`, connect page, UDP discovery replies and startup logs; Android `DiscoveryClient` applies the same filter to candidate addresses so old/third-party replies cannot leak them. Privacy-extension / ULA addresses remain available; see `docs/IPV6.md`.
- **Android Server update keeps user data**: `AssetExtractor` now extracts the new bundled project to a temporary sibling directory, overlays the existing `config.json`, `security.json`, `notes.json`, `themes/`, `extensions/`, `data/` and `plugins/`, then swaps directories atomically. Updating `EFMD-Server.apk` no longer wipes login accounts, API keys, installed plugins/themes, notes or AI uploads.

## 插件与新增内容（v1.1.x）

- 插件系统：导航「插件」下拉（移动端为底部 tabbar 第六项），后台 `127.0.0.1:8788` 支持安装 / 启停 / 删除插件与按字段配置（写回 `config.json`，立即生效）。
- 内置插件：
  - `sd-webui`：对接 Stable Diffusion WebUI (A1111) API 文生图 / 图生图 / 放大，可归档进媒体库。
  - `netease`：网易云音乐搜索、二维码扫码登录（weapi）、试听（可停止）、按音质下载入库（ID3 + LRC）。
  - `image-stack`：浏览器 Canvas 图片堆栈 — 平均值 / 中值 / 最大值 / 最小值 / 景深合成，流式内存实现，移动端默认 1024px。
- 插件以单文件示例单独放在 `plugins/`，安装包（Setup / Server APK）不再内置插件；在后台「插件」上传安装即可。
- 移动端适配：插件入口与字体对齐设计系统；堆栈在手机上可处理 12 张高分辨率星轨照片。
- GeckoView 客户端（`dist/EFMD-Gecko.apk`，约 88 MB）：内置 Firefox 内核，供旧 WebView 设备使用。

## 主题系统（v1.1.x）

- 导航「主题」(/themes)：导入 / 启用 / 导出 / 删除 / 恢复默认 `.efmdtheme`（zip）主题包。
- 主题包可替换配色 tokens（含暗色）、字体文件、背景（图/视频/遮罩/模糊）、导航位置（top/left/rail/bottom/floating）、歌词样式（classic/cinema/karaoke/poster/minimal）、播放器（dock/glass/floating/minimal）、频谱样式、视频样式、圆角/毛玻璃，并可携带自定义 CSS/JS。
- 示例主题「下江小春 · 天穹」：`public/themes-samples/koharu-sky.efmdtheme`（源目录 `themes-samples/koharu-sky/`，`node scripts/build-theme.mjs koharu-sky` 重新打包）。
- 新增 `window.EFMDTheme` API 与 `docs/THEMES.md`；插件通过 CSS 变量与 `EFMDTheme.colors()` 读取主题色。

## 2026-12-19 修复与主题增强

- 竖屏音乐播放：主题左侧栏只在桌面断点偏移播放条，手机不再被挤成 132px 窄条；正在播放弹窗的封面 / 标题 / 笔记区恢复正常网格流，不再与频谱重叠。
- 横屏正在播放：短视口自动压缩头部、频谱与歌词区，封面 / 笔记列独立滚动；修复弹窗内容被裁切。频谱改用 `--ef-viz-accent` 高对比绘制，粉底粉字问题解决。
- 导航：默认把「莱茵生命终端」「连接」「主题」收进「其他」分组，手机底栏 5 格、桌面侧栏 / 各导航变体同步；「其他」在桌面左侧栏使用飞出菜单，在手机使用底部面板。
- 主题系统：`navigation.entries` 可改名 / 排序 / 隐藏 / 分组；主题页可编辑当前主题或默认主题的入口 JSON 并恢复主题定义。新增「关闭主题特效」性能模式（不加载主题 JS / 视频背景，去掉模糊、过渡与循环动画）。
- 新示例主题 `summer-tide`「晴夏 · 潮汐」，用户提供的夏日插画作为背景与封面；`koharu-sky` 与新主题均修复手机播放条与频谱对比度。
- **所有示例主题不打包进 APK / Setup**：Server APK 与 Windows 安装包内的 `themes-samples/` 已清空排除；主题页始终可用「恢复默认主题」，坏主题可用 `/?theme=default` 恢复原装。
- 主题背景不再被 Endfield 地形轮廓的 `mask` 裁掉（修复主题背景照片几乎不可见）。
- 网页头部品牌图标改为与 Android 应用相同的 EFMD 字母应用图标（favicon / PWA 图标也统一）；主题圆角与光环装饰保留。
- 稳定性：修复主题资源（`/theme-assets/...`）每次请求结束后继续调用 `next` 导致 `ERR_HTTP_HEADERS_SENT` 刷日志/崩溃的问题；端口占用时重试不再因 `server.address()` 为空而崩溃。
- **主题编辑器**（`/themes/editor`）：左侧表单编辑 tokens / 深浅色 / 背景 / 图片与字体上传 / 布局 / 歌词 / 频谱 / 视频 / 标签导航 JSON / 自定义 CSS·JS；右侧使用站点同款 CSS 的静态实时预览，可切换桌面 1440 / 手机 390、首页 / 播放器 / 正在播放与夜间。支持仅保存、保存并启用、导出 `.efmdtheme`，修改 ID 保存为副本时自动改写 CSS/JS 的主题 ID 选择器。主题页新增「打开主题编辑器」与各主题「编辑」入口；新增 `GET /api/themes/:id/editor`、`POST /api/themes/editor`。
- **极限示例主题 `orbital-link`（星环终端）**：深空控制台重排 + Canvas 星轨 / 流星、指针光晕、实时 HUD、`/api/library` 动态遥测、路由感知重绘、导航 rail 编号、卡拉 OK 歌词与波形容器。主题包约 0.1 MB，仅源码 / 示例包，不打包进 APK / Setup；主题能做到哪一步、哪些不能做见 `docs/THEME-LIMITS.md`。`scripts/build-theme.mjs` 也支持无预览图主题（不会再误把目录当 preview.jpg）。
- **图片编辑插件（`plugins/image-editor.mjs`）**：入口「插件 → 图片编辑」。Canvas 裁剪（8 个拖动手柄 + 比例预设）、旋转 / 翻转、10 项调色、8 个滤镜预设、最大边 / JPEG·PNG·WebP / 质量；保存为媒体库新副本（不覆盖原图）或直接下载。新增 `/api/ext/image-editor/status`、`/api/ext/image-editor/save`；详见 `docs/IMAGE-EDITOR.md`。插件仍按既有约定不内置进 APK / Setup。
- **图片查看器右上角精简**：移除「AI 重绘」「图片编辑」按钮、对应的事件监听与不再使用的 `.viewer-ai` CSS；查看器顶部只保留「下载原图」与关闭。AI 生成 / 图片编辑插件仍从「插件」菜单进入。
- **AI 对话插件（`plugins/ai-chat.mjs`）**：新增「插件 → AI 对话」面板。支持 OpenAI Chat Completions 与 Anthropic Messages 两种标准（Bearer / `x-api-key`），内置 OpenAI、Anthropic、DeepSeek、OpenRouter、Gemini、xAI、Qwen、Moonshot、GLM、SiliconFlow、Groq、Ollama 与自定义共 13 个服务商预设；API Key 只写本机 `config.json`、GET 脱敏；可配置系统提示词、Temperature、输出 / 历史上限、每分钟 / 每小时滑动窗口限流（429 + Retry-After + 用量显示）；文件管理 Agent 支持媒体库概况 / 列目录 / 搜索 / 读文本，共享区写文本 / 建目录 / 移动 / 删除（默认关闭）与导入媒体库，限制在各自根目录并拒绝路径穿越 / 越界符号链接。支持桌面 / 手机面板、Markdown 渲染与 localStorage 对话记录。详见 `docs/AI-CHAT.md`。插件同样不内置进 APK / Setup。
- **AI 对话附件上传**：输入框新增「附件」按钮、拖放与粘贴上传；每轮最多 8 个、单个最大 20MB。图片（jpg/jpeg/png/webp/gif）以 OpenAI `image_url` 或 Anthropic `image` 发送；PDF 以 OpenAI Chat Completions `file` 内容块或 Anthropic `document` 发送；文本 / 代码文件注入上下文（截断保护）；其他任意二进制保留元数据。新增 `POST/GET/DELETE /api/ext/ai-chat/attachments` 与 Agent 工具 `save_attachment`，可让模型把上传的附件保存到媒体库 / 共享区（含媒体库扫描）。附件存在服务器 `data/ai-chat/attachments`，模型兼容性与格式说明见 `docs/AI-CHAT.md`。
- **Rate UI 移植主题 `rate-ui`**：对用户提供的 Rate UI APK 内 `Rate_UI_v17.klwp`（KLWP preset，99 个顶层图层 / 374 条动画）进行逆向，将模糊流光、超大蓝色时钟与日期、方形白卡、媒体卡、NOW / INDEX / FILES 状态切换、滚动入场与播放进度联动重写为 EFMD 主题（含浅色 / 深色、移动端、关闭特效 fallback）。补上标志性的三条交错正弦波浪线（首页白卡 + folder / files / search / themes 页面），并修复横屏排版：1440×850 两栏、844×390 手机横屏紧凑两栏与短横屏压缩 rail。不包含原主题插画与字体；说明与原始动效值见 `docs/RATE-UI.md`，示例包 `public/themes-samples/rate-ui.efmdtheme` 不打包进 APK / Setup。
- **主题资源缓存修复**：主题 CSS / JS / 字体 / 背景 / 封面 URL 现在带内容时间戳 `?v=…`，CSS / JS 响应改为 `max-age=0, must-revalidate`；主题保存、导入或替换文件后刷新页面即可看到新设计，不再卡在最长一小时的旧缓存里（这正是波浪线 / 横屏改动看似“没生效”的原因）。横屏两栏断点同时扩展到 `max-height: 1020px`，覆盖 1920×1080 浏览器 / MuMu 的短视口。
- **Rate UI 浮动导航与语言选择器修复**：浮动 / 顶部导航下「更多」不再被通用 header 按钮规则误改为 mono 小字，现与其它导航项同为 Saira 700 / 15px / 次级墨色；`.lang-picker` 与 `<select>` 改为不透明 `var(--ru-card)` 实底（浅色白 / 深色 `#15171d`），下拉选项同步实底。已保留用户保存的 `layout.nav=floating`，只替换已安装主题的 CSS；样例包默认仍为 rail。
- **Rate UI 波浪流动与原版歌词播放器动效**：保留 EFMD 原版歌词播放器排版（左侧封面 / 标题 / facts / 笔记，右侧频谱 / 歌词），不移动、不隐藏任何区域。仅加入动效：频谱上方 `.ru-np-wave` 流动波浪、当前歌词内 `.ru-lyric-wave` 流动波浪（16s）、封面 `ru-breathe` 呼吸；波浪 200% 宽 SVG 以 `translateX(0 → -50%)` 无缝循环（18s）。主题 JS 监听 dialog open / aria-current 自动移动当前行波浪；不覆盖 karaoke 渐变 / 字号 / 对齐。说明见 `docs/RATE-UI.md`。

## 2026-12-26 客户端息屏保活与歌曲信息联动

- 两个安卓 APK（`EFMD-Archive.apk` 与 `EFMD-Server.apk`）新增原生 `PlaybackService`（`mediaPlayback` 前台服务）：锁屏、通知栏媒体卡片、蓝牙耳机/媒体按键显示标题/作者/专辑/封面，并支持播放暂停、上一首/下一首、拖动进度；控制指令经 `window.EFMDMedia.command()` 回传网页播放器。
- 网页端在播放/暂停/切歌/seek 时通过 `updateMediaState()` 同步歌曲状态与封面（每秒节流），停止播放调用 `mediaStop()`；APK 内停用网页 `navigator.mediaSession` 避免双会话，浏览器与 Gecko 客户端保持原行为。
- 播放中持有 `PARTIAL_WAKE_LOCK`（`efmd:playback`）与 `WifiLock`（Android 10+ 低延迟模式），背景/息屏继续播放，暂停即释放；Archive 客户端仅在无媒体会话时暂停 WebView，避免后台被 `onPause()` 冻结。
- `ServerService` 在 Android 14+ 改用 `specialUse` 前台类型（附 `PROPERTY_SPECIAL_USE_FGS_SUBTYPE`），避开 Android 15 对 `dataSync` 的 6 小时/24 小时限制，本地服务可全天在线。
- 构建脚本支持 `EFMD_TOOLS_DIR` / `ESBUILD_BINARY_PATH` 覆盖工具链路径。完整实现、边界与 MuMu（Android 15）验证记录见 [`docs/ANDROID-KEEPALIVE.md`](ANDROID-KEEPALIVE.md)。

## 2026-12-27 合奏 / Ensemble（服务端共享播放状态）

- 服务端新增 `server/ensemble.js` 与接口 `GET /api/ensemble`、`GET /api/ensemble/events`（SSE）、`POST /api/ensemble/command`（`select` / `enqueue` / `remove` / `play` / `pause` / `seek` / `next` / `ended` / `clear`）；状态在内存，按 `revision` 防过期，`positionMs + updatedAt` 外推进度；多设备同时 `ended` 由 revision 去重。CORS 只对 `file://` / 同主机 / `localhost` / 无 Origin 客户端开放 `OPTIONS` 预检与 GET/HEAD/POST，允许 `file://` 壁纸 POST，同时拒绝公网网页跨站调用。
- 网页导航「其他」新增「合奏」(`/ensemble`)；`server/themes.js` 会为旧主题/已保存导航自动把 `ensemble` 补进「其他」分组（`visible:false` 可显式隐藏）。`public/app.js` 新增 `/ensemble` 路由、导航高亮与返回键退出；安卓 `EFMD_back` 优先退出合奏页。
- 新增 `public/ensemble.js` + `public/ensemble.css`：与 Wallpaper 同款全屏视觉（封面档案卡 / 模糊背景 / EFMD 配色 / 粒子 / 频谱 / LRC 居中歌词 / 时钟），并加入网页端点歌搜索面板（歌曲/作者/专辑/文件夹，仅 web 端）、立即播放 / 点歌入队 / 队列查看与移除 / 结束合奏、播放暂停、下一首、可拖动进度条。所有操作经共享状态广播，SSE 断线自动 2s 轮询兜底。
- EFMD Wallpaper 接入同一份共享状态：合奏活跃时自动进入 `shared` 模式播放共享曲目并按目标进度对齐（实测 6–65ms），`ended` 上报推进队列；`结束合奏` 后自动回到自有播放列表；壁纸不提供搜索/控制。`?ensemble=0` 可关闭同步用于固定预览。
- 自动化脚本 `scripts/test-ensemble.mjs`：两个独立浏览器上下文（1440×900 桌面 + 390×844 手机）端到端验证搜索点歌、暂停/恢复、进度 seek、队列、下一首、清空以及 Wallpaper 同步与恢复；实测两端时间差约 0.02–0.10s。文档 `docs/ENSEMBLE.md`，截图 `docs/screens/ensemble-*.png`。

## 2026-12-27 EFMD Wallpaper（Wallpaper Engine 网页壁纸）

- 新增 `wallpaper/efmd-wallpaper/` Wallpaper Engine Web Wallpaper 工程：`project.json`、`index.html`、`style.css`、`app.js`、`preview.jpg`、本地 Saira / MiSans 字体与许可；不依赖构建步骤或外链 CDN。
- 内容来自 EFMD：`/api/library` + `/api/collections/:id` 汇总播放列表，`/media/:id` 播放音频，`/api/lyrics/:id` 解析 LRC 并逐行同步居中，`/api/art/:id` 显示封面与模糊动态背景；Canvas 从封面提取强调色（灰白封面回退琥珀）。
- 实时频谱（Web Audio AnalyserNode）支持柱条 / 波形，并接入 Wallpaper Engine `wallpaperRegisterAudioListener` 系统音频作为备用；支持属性热更新、`fps` 限制、暂停、自动重连与自动播放被拦截时的点击开始卡片。
- 17 项属性：服务地址、文件夹、随机、音量、时钟 / 24h / 秒、歌词开关与字号、频谱开关与样式、进度、封面取色、强调色、粒子、模糊、暗度；已用 1920×1080 / 3440×1440 / 1366×768 / 1080×1920 验证无溢出。
- `scripts/make-wallpaper-preview.mjs` 生成 `preview.jpg` 并冒烟测试歌词推进 / 取色 / 布局；说明见 `docs/WALLPAPER.md` 与 `wallpaper/efmd-wallpaper/README.md`。

## Assets

- `EFMD-Archive.apk` — Android client, arm64 not required (WebView), debug-signed.
- `EFMD-Server.apk` — Android server with embedded Node 18, arm64 only; over GitHub's 100 MB file limit, attach to the Release.
- `EFMD-Setup.exe` — Windows installer.

## Notes

- Login is **off by default**. Open `http://127.0.0.1:8788` on the server machine to create an admin and enable it.
- Server APK reads `/sdcard/EFMD/library`; shared files go to `/sdcard/EFMD/files`.
- The Android Server APK omits `sharp`; thumbnails fall back to original images.
- Debug-signed APKs are for personal/sideload use; use your own release key for public distribution.

SHA-256 checksums are in `SHA256SUMS.txt`.
