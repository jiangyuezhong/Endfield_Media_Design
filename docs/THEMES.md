# EFMD 主题系统（主题包 / 导入 / 自定义代码）

主题包是一个 `.efmdtheme`（zip）文件：`theme.json` 描述 tokens、字体、背景、导航位置、歌词/播放器/视频样式，并可附带 CSS / JS 文件。网页和手机端一致，不需要重新打包前端。

- 管理入口：导航「主题」(`/themes`)；导入 / 启用 / 导出 / 删除都在这里，或直接调用 API。
- 当前主题通过 `/api/theme/boot.js` 在 `<head>` 里**同步**注入 CSS 变量、字体、样式表与 `data-ef-*` 属性，首屏不闪。
- 安装位置：`<server root>/themes/<id>/`；激活状态：`themes/_active.json`。
- 示例主题源码在 `themes-samples/`：`koharu-sky`（下江小春 · 天穹）、`summer-tide`（晴夏 · 潮汐，用户提供的夏日插画）、`orbital-link`（星环终端 · ORBITAL LINK，极限示例：主题 Canvas / HUD / 动态遥测）与 `rate-ui`（RATE UI · 流光档案，受 Rate UI v1.7 KLWP preset 启发的时钟 / 媒体卡 / 状态面板移植）。`node scripts/build-theme.mjs <id>` 会生成 `public/themes-samples/<id>.efmdtheme`；仓库 / 开发服务器里可以在「主题」页一键导入，**APK 与 Windows 安装包不打包任何示例主题**，安装版需要手动导入下载的 `.efmdtheme`。极限能做到什么程度、哪些做不到，见 [`THEME-LIMITS.md`](THEME-LIMITS.md)；Rate UI 逆向过程、原始动效值与本主题映射见 [`RATE-UI.md`](RATE-UI.md)。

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
  "navigation": { "entries": [ /* 见 2.6：侧边栏 / 手机底栏入口 */ ] },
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

### 2.6 侧边栏 / 手机底栏入口（`navigation.entries`）

主题可以重排、改名、隐藏入口，也可以把它们放进分组。桌面左侧栏与手机底栏共用同一份模型：

```json
{
  "navigation": {
    "entries": [
      { "id": "home", "label": "首页", "small": "Home" },
      { "id": "search", "label": "搜索", "small": "Search" },
      { "id": "files", "label": "归档", "small": "Files", "visible": true },
      {
        "id": "other", "label": "更多", "small": "More",
        "children": [
          { "id": "terminal", "label": "莱茵生命终端", "small": "Archive" },
          { "id": "themes", "label": "主题工坊", "small": "Themes" },
          { "id": "connect", "label": "连接", "small": "Status" }
        ]
      },
      { "id": "plugins", "label": "插件", "small": "Plugins" }
    ]
  }
}
```

- 内置叶子 `id`：`home` `/`、`search` `/search`、`files` `/files`、`terminal` `/rhinelab/`、`connect` `/connect`、`themes` `/themes`、`plugins`（动态插件菜单）。未知 `id` 会被忽略。
- `label`（中文）/ `small`（上方拉丁小字）可改名；`visible:false` 可隐藏。
- 带 `children` 的对象是分组，`children` 可包含叶子对象或 id 字符串；默认分组 `other` 是「其他」，不写 `children` 时沿用 `terminal / connect / themes`。默认主题、默认 `koharu-sky` 已把这三个入口放进「其他」，手机底栏只剩 5 项。
- 未写 `navigation` 时使用内置默认值；`navigation` 无效时自动回落默认值。
- 主题页「入口与性能」里可以直接编辑当前主题（或当前默认主题）的 JSON 入口，保存为 `themes/_navigation.json`，不会破坏主题包；「恢复主题定义」会删掉这层覆盖。覆盖也会写进导出的 `.efmdtheme`。

### 2.7 性能模式：关闭主题特效

「主题」页 →「入口与性能」→「关闭主题特效」会把 `efmdThemeEffects=off` 存在当前浏览器，并在 `<head>` 加载主题 CSS / JS 之前设置 `html[data-ef-effects='off']`。关闭后：

- 不加载主题的 `js` / `customJs`，不创建主题视频背景（飘羽 / Canvas 特效不会运行）；
- 去掉所有 `backdrop-filter`、滤镜模糊、过渡、循环动画与平滑滚动；
- 保留主题的静态配色、字体、背景图与布局；`prefers-reduced-motion` 也会自动进入该模式。

主题脚本可用 `EFMDTheme.effects` 读取是否开启；也可调用 `EFMDTheme.setEffects(false)`。该设置按浏览器保存，适合安卓 WebView 与低性能设备。

## 6. 可视化主题编辑器（`/themes/editor`）

打开方式：

- 主题页右上角「打开主题编辑器」→ 新建空白主题；
- 「已安装主题」卡片的「编辑」→ `/themes/editor?id=<id>` 载入已安装主题；
- 顶部「载入已安装主题」下拉可切换要编辑的主题。

编辑器分两栏：

1. **左侧表单**：基础信息（id / 名称 / 作者 / 版本 / 描述 / 默认模式）、浅色与深色 tokens、背景图与卡片预览图上传、背景遮罩 / 模糊 / 亮度 / 位置、字体上传与字体栈、nav / player / card / glass / radius / pageWidth / navWidth、歌词样式与高亮、音频频谱 / 封面形状 / 播放器高度、视频圆角 / 发光、入口 JSON（`navigation.entries`）、自定义 CSS / JS。
2. **右侧实时预览**：使用与真实站点相同的 `endfield.css` / `styles.css` / `theme.css` 的静态预览，可选择「桌面 1440 / 手机 390」「首页 / 播放器 / 正在播放」「夜间预览」。配色、tokens、背景、字体、布局、歌词与自定义 CSS 改动约 160ms 后刷新预览；已上传图片 / 字体立即出现在预览里。自定义 JS 拥有完整页面权限，静态预览不执行它，保存并启用后才会实际运行。

保存行为：

- **仅保存**：创建 / 更新主题，不改当前激活主题；**保存并启用**：保存后立即切换激活。
- 修改 ID 并保存为副本时，编辑器会把 CSS / JS 里的 `data-ef-theme="旧ID"` 选择器改写为新 ID，并复制原主题的字体 / 背景文件。覆盖同名主题前会弹出确认。
- 上传内容：背景图与卡片预览图支持 png / jpeg / webp / gif / svg / avif；字体支持 woff2 / woff / ttf / otf。素材以 base64 data URL 提交，单个素材上限 20MB，整体 JSON 上限 32MB。
- 保存位置：`themes/<id>/theme.css`、`theme.js`、`theme.json`；内联 `customCss` / `customJs` 会被合并进这两个文件，后续导出与重新导入保持完整。
- 「导出 .efmdtheme」会先保存，再下载 zip；导出内容包含编辑器写入的 CSS、JS、背景图、封面与字体。
- 预览是使用同款样式表的静态页面（不是 iframe 里跑完整 SPA），不加载主题脚本、不请求媒体接口，因此编辑大字体 / 大背景时也不会拖慢整个站点。

服务端保存由 `ThemeStore.saveEditor()` 完成：校验 id、规范化 manifest、处理可选 data-URL 素材、写入 `theme.css` / `theme.js` / `theme.json`，采用临时目录替换以防半写主题包，移除该主题旧的导航覆盖并可选激活。主题包原有字体 / 背景文件在未替换时会保留。

![主题编辑器桌面](screens/340-theme-editor-desktop.png)

![主题编辑器手机](screens/341-theme-editor-mobile.png)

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
| POST | `/api/themes/navigation` | 登录且非只读 | 保存当前主题 / 默认主题的入口覆盖；请求体 `{ "entries": [...] }` |
| POST | `/api/themes/navigation/reset` | 同上 | 删除当前主题 / 默认主题的入口覆盖，回到主题包定义 |
| GET | `/api/themes/:id/editor` | 登录 | 读取已安装主题的可编辑源码 `{ theme, cssText, jsText }` |
| POST | `/api/themes/editor` | 登录且非只读 | 保存可视化编辑器：`{ id, baseId?, theme, cssText, jsText, assets?, activate? }` |

开启登录后，主题资源与读取接口保持公开（登录页也要渲染主题），写操作走正常的登录 + editor/admin 角色校验。

### 4.1 恢复原装主题

- 「主题」页「当前主题」右侧的 **恢复默认主题** 按钮在启用任意主题时始终显示；点击后调用 `/api/themes/default/activate`，并清掉本机的日/夜覆盖。默认主题使用中时按钮仍保留，只是禁用。
- 如果主题 CSS/JS 把页面弄坏，直接打开 `/?theme=default`：页面在加载主题前发出恢复请求，成功后去掉查询参数重载为默认 Endfield 主题。这是给坏主题准备的逃生入口。
- 卸载当前主题、或主题文件丢失时，`activeId()` 会自动回落到默认主题。

## 5. 制作主题的工作流

1. 复制 `themes-samples/koharu-sky/` 改成自己的 id，编辑 `theme.json`、`theme.css`、`theme.js`。
2. `node scripts/build-theme.mjs <id>` 生成 `public/themes-samples/<id>.efmdtheme` 并更新 `index.json`。
3. 打开 `/themes` → 示例区点「导入并启用」，或把 zip 拖进导入区。
4. 主题色与布局调试：DevTools 里直接改 `document.documentElement.style.setProperty('--ef-signal', '#…')` 或 `delete document.documentElement.dataset.efNav` 验证回落；满意后写回 `theme.json` 再导出。

### 界面回归截图（2026-12-19）

![竖屏音乐播放条修复](screens/330-portrait-player-fixed.png)

![竖屏正在播放：封面、笔记与频谱不再重叠](screens/331-portrait-nowplaying-fixed.png)

![横屏正在播放：短视口自适应与高对比频谱](screens/332-landscape-nowplaying-fixed.png)

![“其他”分组：手机底栏 5 格](screens/336-nav-other-mobile.png)

![“其他”分组：桌面左侧栏飞出菜单](screens/337-nav-other-desktop.png)

![新示例主题 summer-tide（用户图片）](screens/333-summer-tide-desktop.png)

![主题页：关闭特效与入口 JSON 编辑](screens/335-theme-settings-mobile.png)

### 已测试能力（示例主题 `koharu-sky`）

- 字体导入（`Koharu Text` 从包内 woff2 加载成功），自定义 CSS 覆盖导航、卡片、播放器、歌词。
- 背景图 + 遮罩、左侧导航、悬浮播放器、电影歌词（当前行粉色发光 + 渐变下划线）、波形频谱、视频圆角发光。
- Canvas 羽毛特效（遵循 `prefers-reduced-motion`）、`EFMDTheme.colors()` 返回主题色供插件读取。
- 导入 / 重新导入 / 启用 / 导出 / 删除 / 恢复默认；拒绝非法 zip 与 `../` 路径；`/theme-assets` 穿越返回 404。
- 变体回归：`bottom` / `floating` / `rail` 导航与 `glass` / `minimal` 播放器切换正常，无横向溢出；移动端 5 格 tabbar（「其他」分组收纳终端 / 连接 / 主题）正常。
- `summer-tide`：用户提供的夏日插画作为背景 / 封面，`navigation.entries` 重排与改名（首页 / 归档 / 更多→终端·主题工坊·连接），静态主题 CSS 动画在关闭特效后停止。
- 主题页的入口 JSON 保存、恢复主题定义、关闭 / 开启特效；关闭后 `#ef-theme-fx-canvas` 不创建、`backdrop-filter` 为 `none`、`EFMDTheme.effects === false`。
- 安装样例：`summer-tide` 导入 / 启用 / 导出 / 删除；默认主题恢复与 `/?theme=default` 逃生入口。
- 打包排除：`EFMD-Server.apk` 与 Windows 安装包内不存在 `themes-samples/`；示例只保留在仓库 / 单独的主题包里。
- 主题编辑器：载入 `koharu-sky`、改 token 颜色实时刷新预览、切换 `layout.nav` / 首页·播放器·正在播放 / 桌面·手机；新建 `studio-test` 保存；上传背景图 / 封面 / `koharu-text.woff2` 字体并保存（manifest 记录字体与素材路径，真实站点字体 `loaded`、背景图生效）；修改 ID 保存副本时 CSS 中 `data-ef-theme='koharu-sky'` 改写为副本 ID。测试主题随后已删除，激活主题恢复 `koharu-sky`。
- 极限示例 `orbital-link`：桌面 1440 / 手机 390 无横向溢出；Canvas 星轨（171 / 70 颗星）与 HUD 时钟、API 遥测条（16 文件夹 / 189 图片 / 17 曲目 / 3 视频）正常；正在播放的卡拉 OK 歌词 / 波形频谱 / 深色弹窗正常；主题页 7 张卡片 + 编辑器入口正常；关闭特效后 Canvas / HUD / 遥测条均不创建、动画与 backdrop-filter 为 none。主题包约 0.1 MB，仅源码 / 示例包，不进入 APK / Setup。
- Rate UI 移植 `rate-ui`：桌面 1440×1000 与手机 390×844 无横向溢出；首页 `.ru-dash`（实时时钟 / 日期、最新归档图、NOW 播放卡、INDEX 统计、FILES 入口）正常；`NOW / INDEX / FILES` 三态切换、真实曲目播放后 `无人值守 / 00:03 / 00:47` 与封面更新、底部播放器正常；深色模式切成酸黄强调色 `#E1FA27`；三条交错正弦 `.ru-wave-*` 波浪线在首页白卡与 folder / files / search / themes 页面出现，且以 `ru-wave-flow` 连续流动（200% 宽度无缝 -50% 平移）；播放界面为居中弹出窗口（桌面 1180×820 / 手机 358×820 / 横屏 812×366），内部保留 Rate UI 风格模糊封面 + 白色媒体卡 + 整行高亮当前歌词 / 波浪 / 逐行淡出模糊；横屏 1440×850 为两栏、844×390 手机横屏紧凑两栏且短横屏 rail 可达；文件夹页滚动 reveal；关闭特效后 dashboard 不创建、原生 hero 白色直角 fallback；`/themes`、`/files`、`/themes/editor` 无报错。主题包约 0.1 MB（含自制预览图），不进入 APK / Setup。
