# EFMD 主题系统（主题包 / 导入 / 自定义代码）

主题包是一个 `.efmdtheme`（zip）文件：`theme.json` 描述 tokens、字体、背景、导航位置、歌词/播放器/视频样式，并可附带 CSS / JS 文件。网页和手机端一致，不需要重新打包前端。

- 管理入口：导航「主题」(`/themes`)；导入 / 启用 / 导出 / 删除都在这里，或直接调用 API。
- 当前主题通过 `/api/theme/boot.js` 在 `<head>` 里**同步**注入 CSS 变量、字体、样式表与 `data-ef-*` 属性，首屏不闪。
- 安装位置：`<server root>/themes/<id>/`；激活状态：`themes/_active.json`。
- 示例主题：`plugins` 同级的 `themes-samples/koharu-sky/`，打包后位于 `public/themes-samples/koharu-sky.efmdtheme`，在「主题」页点「导入并启用」即可；也可 `node scripts/build-theme.mjs koharu-sky` 重新打包。

## 1. 主题包结构

```
koharu-sky.efmdtheme (zip)
├── theme.json            # 必需：清单（根目录，或包在单一顶层文件夹里）
├── theme.css             # 可选：自定义 CSS（在应用样式之后加载）
├── theme.js              # 可选：自定义 JS（页面内执行）
├── fonts/koharu-text.woff2
└── assets/background.jpg, cover.jpg, …
```

允许扩展名：`json css js mjs png jpg jpeg webp gif svg avif woff2 woff ttf otf mp4 webm txt md`；上限 700 个文件 / 单文件 64MB / 解压后 150MB。拒绝 `..`、隐藏文件、绝对路径与未知类型。

## 2. theme.json 清单

```jsonc
{
  "format": 1,
  "id": "koharu-sky",            // 小写字母/数字/-/_，≤40，可省略（由文件名推导）
  "name": "下江小春 · 天穹",
  "author": "EFMD Theme Lab",
  "version": "1.0.0",
  "description": "一句话描述",
  "mode": "light",               // 首次启用时的默认日夜模式：light | dark（仍可手动切换）
  "preview": "assets/cover.jpg", // 主题卡片预览图（可选）
  "tokens": { "--ef-signal": "#ef88ad", "…": "…" },
  "darkTokens": { "--ef-paper": "#1a1826", "…": "…" },
  "fonts": [
    { "family": "Koharu Text", "src": "fonts/koharu-text.woff2", "weight": "400 700", "style": "normal", "display": "swap" }
  ],
  "background": {
    "image": "assets/background.jpg",
    "video": "assets/loop.mp4",       // 可选视频背景（静音循环，置于图片/遮罩之下）
    "color": "#f7f3f9",
    "overlay": "linear-gradient(112deg, rgba(255,248,252,.92), rgba(232,243,255,.72))",
    "blur": 0, "brightness": 1, "opacity": 1,
    "fixed": true, "position": "center 20%", "size": "cover"
  },
  "layout": {
    "nav": "left",                 // top | left | rail | bottom | floating
    "player": "floating",          // dock | glass | floating | minimal
    "card": "rounded",             // cut | rounded | flat
    "glass": 0.8,                  // 0–1，毛玻璃强度
    "radius": 18,                  // 0–36，圆角基准
    "pageWidth": 1380, "navWidth": 222, "panelAlpha": 0.74
  },
  "lyrics": {
    "style": "cinema",             // classic | cinema | karaoke | poster | minimal
    "align": "center",             // left | center
    "size": 1.05, "lineHeight": 1.6, "blur": false, "glow": true, "highlight": "plain"
  },
  "audio": { "visualizer": "wave", "cover": "rounded", "height": 86 },  // bars|wave|none ; square|rounded|circle
  "video": { "radius": 18, "glow": true, "ambient": true },
  "css": ["theme.css"],            // 包内 .css，按顺序加载
  "js": ["theme.js"],              // 包内 .js/.mjs，按顺序执行
  "customCss": "", "customJs": ""  // 不便拆文件时可直接内联（各 ≤200KB）
}
```

### 2.1 颜色与字体 token

`tokens` 会写到 `:root[data-ef-theme="<id>"]`，`darkTokens` 写到同一选择器 + `[data-theme="dark"]`。常用变量：

| 变量 | 作用 |
| --- | --- |
| `--ef-paper` / `--ef-panel` / `--ef-chip` | 页面底色 / 卡片与弹窗 / 弱填充 |
| `--ef-ink` / `--ef-ink-2` / `--ef-rule` | 主文字 / 次文字 / 分隔线 |
| `--ef-signal` / `--ef-on-signal` | 主题强调色 / 强调色上的文字 |
| `--ef-tri-a|b|c` | 顶部/页面三色装饰条 |
| `--ef-font-ui` / `--ef-font-text` / `--ef-font-mono` | 界面 / 正文 / 等宽字体栈 |
| `--theme-accent-2` `--theme-halo` 等 | 自定义变量，可在自己的 CSS/JS 里使用 |

主题包也可以直接覆盖 `--ef-t-*`、`--ef-cut-k`、`--page-max` 等其余设计 token。

`fonts[].src` 既可以是包内相对路径，也可以是以 `/` 开头的站内字体（如 `/fonts/MiSans-Bold.woff2`），或外链 URL。

### 2.2 背景

- 图片 / 视频 / 纯色 / CSS 渐变遮罩（`overlay` 叠加在图片上方、内容下方）。
- `body::before` 作为固定背景层；视频背景由运行时创建 `<video id="ef-theme-bg-video">`。
- `blur`（0–40px）、`brightness`（0.2–2）、`opacity`（0–1）用来控制可读性。

### 2.3 导航位置

| `layout.nav` | 桌面效果 | 移动端 |
| --- | --- | --- |
| `top`（默认） | 顶部吸附导航 | 页头 + 底部 tabbar |
| `left` | 左侧固定竖栏（宽 `navWidth`，品牌 / 主导航 / 工具在底部），正文与播放器自动避让 | 断点 `<821px` 自动回落为顶部 / tabbar |
| `rail` | 左侧紧凑窄栏（`navWidth` 固定约 92px，隐藏品牌文字，仅显示小标签） | 同上回落 |
| `bottom` | 头部仅保留品牌与工具，主导航变成底部居中胶囊 Dock；播放时播放器自动上移（`min-width: 761px`） | 同上 |
| `floating` | 头部变成悬浮圆角玻璃条，正文自动让出顶部空间 | 保留底部 tabbar |

### 2.4 歌词样式

`layout.lyrics` 或 `lyrics.style`：

- `classic`：原有左对齐列表，当前行淡强调背景。
- `cinema`（示例主题）：居中大字号，当前行放大 1.1 倍、强调色发光，其余行半透明缩小。
- `karaoke`：当前行使用渐变文字 + 扫光动画（`background-clip: text`）。
- `poster`：超大粗体编辑排版，当前行强调下划线。
- `minimal`：紧凑小字号列表 + 左侧细竖线。

对齐、字号（`--theme-lyric-scale`）、行距（`--theme-lyric-leading`）由 manifest 控制；主题 CSS 还可以用 `.lyric-line[aria-current='true']` 任意美化，示例主题为其加了渐变下划线。

### 2.5 播放器 / 音频 / 视频

- `audio.height` → `--player-h`（播放器高度）；`audio.visualizer` 设置默认频谱样式（`wave` / `bars` / `none`，用户在弹层里的选择仍可覆盖，`none` 会隐藏频谱区）。
- `audio.cover`：`square`（直角）/ `rounded`（主题圆角）/ `circle`（圆形唱片）。
- `layout.player`：`dock`（默认贴底）/ `glass`（更透明磨砂）/ `floating`（悬浮圆角，左右留边距）/ `minimal`（隐藏封面，更紧凑）。
- `video.radius`、`video.glow` 控制视频弹窗圆角与舞台外发光。

## 3. 自定义 CSS / JS

- `css` 中的文件在应用样式之后加载，`html[data-ef-theme="<id>"]` 作用域下可直接覆盖任何组件；`customCss` 内联等价。
- `js` / `customJs` 在页面里以普通 `<script>` 执行，拥有与页面相同的权限（**只安装可信来源的主题**）。脚本可以监听 `window.EFMDTheme` 的事件、操作 DOM、添加 Canvas 特效等；示例主题 `theme.js` 用 Canvas 画了飘落的粉色羽毛与水波。

### 3.1 `window.EFMDTheme` API

默认主题下也存在（`active: false`），插件和主题都可以安全读取：

```js
EFMDTheme.active            // boolean
EFMDTheme.id / manifest     // 当前主题 id / 完整 manifest（未激活时为 null）
EFMDTheme.colors()          // { bg,panel,ink,ink2,rule,chip,accent,onAccent,danger,tri[],fontUi,fontText,fontMono,radius,mode,themeId }
EFMDTheme.cssVar('--ef-signal')
EFMDTheme.setVar('--theme-halo', '#ffd76a')
EFMDTheme.on(event, fn)     // 返回取消函数；也有 once / off / emit
```

事件：

| 事件 | 回调参数 | 触发时机 |
| --- | --- | --- |
| `ready` | `{ theme, api }` | DOM 就绪且主题 `js`/`customJs` 已执行完毕 |
| `route` | `{ path, fromHistory }` | 单页路由切换（含首次） |
| `track` | `{ item }` | 正在播放曲目变化 |
| `time` / `play` / `pause` / `ended` | `{ currentTime, duration }` | 音频元素事件（可用于自定义歌词/频谱） |
| `themechange` | `{ mode, colors, theme }` | 用户切换日/夜模式 |
| `colors` | `colors` | 调色板变化（含 `setVar`） |

同时会派发 DOM 事件 `window.addEventListener('efmd:theme-ready', …)`。

### 3.2 插件如何读取主题色

1. **CSS**：主题的 token 本身就是 `--ef-*` 设计变量，插件弹窗只要使用 `var(--ef-panel)` / `var(--ef-signal)` / `var(--ef-ink)` 就自动跟随（`sd-webui`、`netease`、`image-stack` 都是如此；`public/theme.css` 还会给对话框统一加圆角与毛玻璃）。
2. **JS**：

```js
const { accent, onAccent, bg, ink, mode } = window.EFMDTheme.colors();
window.EFMDTheme.on('themechange', ({ colors }) => redrawWith(colors));
```

## 4. HTTP API

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/theme/boot.js` | 公开 | 首屏同步脚本（tokens / 字体 / 背景 / 布局属性 / 主题 CSS 链接） |
| GET | `/api/theme/active` | 公开 | 当前激活主题（已解析资源 URL），默认返回 `active: null` |
| GET | `/api/themes` | 公开 | `{ active, themes[], samples[] }` |
| GET | `/api/themes/:id/export` | 公开 | 下载 `.efmdtheme` |
| GET | `/theme-assets/:id/*` | 公开 | 主题图片 / 字体 / CSS / JS / 视频（禁止隐藏文件与目录穿越） |
| POST | `/api/themes/import?filename=…` | 登录且非只读 | 请求体为 zip 二进制（`Content-Type: application/zip`）；或 `?sample=文件` 导入 `public/themes-samples/` |
| POST | `/api/themes/:id/activate` | 同上 | 启用主题；`:id = default` 恢复默认 |
| DELETE | `/api/themes/:id` | 同上 | 卸载主题（若为当前主题则自动回落默认） |

开启登录后，主题资源与读取接口保持公开（登录页也要渲染主题），写操作走正常的登录 + editor/admin 角色校验。

## 5. 制作主题的工作流

1. 复制 `themes-samples/koharu-sky/` 改成自己的 id，编辑 `theme.json`、`theme.css`、`theme.js`。
2. `node scripts/build-theme.mjs <id>` 生成 `public/themes-samples/<id>.efmdtheme` 并更新 `index.json`。
3. 打开 `/themes` → 示例区点「导入并启用」，或把 zip 拖进导入区。
4. 主题色与布局调试：DevTools 里直接改 `document.documentElement.style.setProperty('--ef-signal', '#…')` 或 `delete document.documentElement.dataset.efNav` 验证回落；满意后写回 `theme.json` 再导出。

### 已测试能力（示例主题 `koharu-sky`）

- 字体导入（`Koharu Text` 从包内 woff2 加载成功），自定义 CSS 覆盖导航、卡片、播放器、歌词。
- 背景图 + 遮罩、左侧导航、悬浮播放器、电影歌词（当前行粉色发光 + 渐变下划线）、波形频谱、视频圆角发光。
- Canvas 羽毛特效（遵循 `prefers-reduced-motion`）、`EFMDTheme.colors()` 返回主题色供插件读取。
- 导入 / 重新导入 / 启用 / 导出 / 删除 / 恢复默认；拒绝非法 zip 与 `../` 路径；`/theme-assets` 穿越返回 404。
- 变体回归：`bottom` / `floating` / `rail` 导航与 `glass` / `minimal` 播放器切换正常，无横向溢出；移动端 7 格 tabbar 正常。
