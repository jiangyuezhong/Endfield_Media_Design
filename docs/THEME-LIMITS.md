# 主题能改到多大？——上限、层次与边界

EFMD 的主题不是“换几个颜色”，而是一套**分层的页面接管能力**。从轻到重可以用四档：

| 档位 | 用什么 | 能改什么 | 典型代表 |
| --- | --- | --- | --- |
| 1. 令牌层 | `tokens` / `darkTokens` / `layout` / `lyrics` / `audio` / `video` / `fonts` | 配色、字体、背景图/视频、导航位置、播放器、圆角、歌词与频谱样式 | `koharu-sky`、`summer-tide` |
| 2. 样式层 | `css` 文件 / `customCss` | 任意选择器重排、隐藏或重塑组件，伪元素，`clip-path`、网格、混合模式、动画、响应式；视觉上可以把每个页面重新设计一遍 | 两个示例主题的自定义 CSS |
| 3. DOM / 运行时层 | `js` 文件 / `customJs` + `EFMDTheme` | 在页面内执行完整脚本：Canvas、指针光晕、HUD、定时器、MutationObserver、`fetch` 当前用户可访问的 API、按 `route` 重绘自己的组件 | **`orbital-link`（星环终端）** |
| 4. 整页接管 | 第 3 档继续向下做 | 理论上可在 `#app` 上用自建界面替换全部 SPA 视图（只需自己重新实现数据读取与路由）。可以做，但维护成本高，主题升级后也最容易碎；官方不建议把整站交互都推倒重写。 | 暂无（演示上限的合理边界） |

## 极限示例：`orbital-link`（星环终端）

源码：`themes-samples/orbital-link/`；主题包：`public/themes-samples/orbital-link.efmdtheme`（约 0.1 MB，无外部图片依赖）。

它同时使用了三层能力：

![星环终端 · 桌面](screens/350-orbital-desktop.png)

![星环终端 · 手机](screens/351-orbital-mobile.png)

![星环终端 · 正在播放](screens/352-orbital-nowplaying.png)

- **样式层**：深空控制台配色、切角霓虹面板、巨型描边海报字、扫描线、蓝色→琥珀色渐变主按钮、等宽字导航编号、深色玻璃播放器、重新着色的频谱 / 歌词、移动端底栏换肤。
- **Canvas / DOM 运行时**：自建 `#ol-starfield` 星轨与流星 Canvas（约 70–260 颗星，视口尺寸自适应）、`#ol-glow` 跟随鼠标的径向光晕、固定 `#ol-hud` 时钟 / 节点状态。
- **API 遥测**：主题 JS 自己 `fetch('/api/library')`，把文件夹 / 图片 / 曲目 / 视频数量注入首页 hero 的 `.ol-console` 遥测条。
- **路由感知**：用 `EFMDTheme.on('route', …)` + MutationObserver 在 SPA 切换后重新装饰新渲染的 hero（不会重复添元素）。
- **完整配置**：`layout.nav=rail`、`layout.player=glass`、`layout.lyrics=karaoke`、`layout.audio.visualizer=wave`、自定义 `navigation.entries`（总览 / 检索 / 档案 / 系统→终端·主题换装·链路 / 模块）。

体验方式：主题页 → 示例主题 → 「导入并启用」，或在主题编辑器里把 `orbital-link` 载入看它的配置。安装版（APK / Setup）不打包任何示例主题，需要手动导入主题包。

关闭「主题特效」时：主题 JS 整段不加载，Canvas、HUD、遥测、扫描线 / 光晕动画全部消失；CSS 的 backdrop-filter、模糊、过渡与循环动画也被性能模式关闭，但静态配色、字体与布局仍保留。`prefers-reduced-motion` 自动等价于关闭特效。

## 硬边界

- **只能改客户端呈现，不能改服务端逻辑**。主题包没有 Node 路由、文件系统或鉴权能力；主题 JS 能访问的 API 仅限当前浏览器会话本来就能访问的范围（不能越权读别人的数据或绕过登录）。
- **主题 JS 拥有页面完整权限**，没有沙箱。与插件一样：只安装/运行可信来源的主题。它能改 DOM、联网请求、读写本页 `localStorage`。
- **编辑器里的“实时预览”是静态同款 CSS 预览**，不会执行自定义 JS。`orbital-link` 的星轨、HUD、遥测条需要保存并启用后才会真实运行。
- **体积上限**：主题包最多 700 个文件、单文件 64MB、解压后 150MB；单个 CSS / JS 文件 600KB，内联 `customCss` / `customJs` 各 200KB。主题编辑器上传的单个图片 / 字体素材上限 20MB，保存请求 JSON 上限 32MB。
- **文件类型白名单**：`json css js mjs png jpg jpeg webp gif svg avif woff2 woff ttf otf mp4 webm txt md`；不支持 `.html`、`.php` 等。要自定义 UI 用 JS 创建 DOM 即可。
- **响应式要自己负责**：CSS 断点、窄屏可读性、横屏短视口、`prefers-reduced-motion`、关闭特效时的降级都应自己写好。主题平台只保证基础布局变量和 `data-ef-*` 属性可用。
- **激活、切换或删除主题会刷新页面**，以确保自定义 CSS / JS 干净卸载；主题不能在没有刷新的情况下跨主题保留自己的全局变量。
- **主题 id 是 CSS 作用域的一部分**（`html[data-ef-theme='<id>']`）。复制主题改 id 时，主题编辑器会改写 CSS/JS 中 `data-ef-theme="旧ID"` 的选择器；更复杂的硬编码 id 需要自己检查。
- 主题不能改变 Android 原生外壳、状态栏品牌、APP 启动图标或打包进安装包（示例主题明确不打包）。

## 想继续往上推的路线

1. 先做“换肤 + 重排”到极致：把每个页面、弹窗、空状态、错误状态都审视一遍，再决定是否需要 JS。
2. 用 CSS 能做的不动 JS（可维护、性能好、兼容关闭特效）。
3. 需要环境氛围再做 Canvas / 指针效果；加 `visibilitychange` 暂停、按面积限制粒子数、尊重 `prefers-reduced-motion`。
4. 需要自己的信息模块再调用只读 API，不要替换整个 SPA（路由、鉴权、登录过期、错误状态都要自己重接，容易碎）。
5. 把主题包导出后从干净设备重新导入一次，并在 390px 手机、横屏 844×390 与关闭特效模式下回归——这比只在一台桌面浏览器里看效果更能说明“改到了上限”。
