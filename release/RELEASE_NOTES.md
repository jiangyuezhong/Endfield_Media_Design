# EFMD v1.1.0

Local image + music archive for a home LAN, with Android client and optional embedded Node server.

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
