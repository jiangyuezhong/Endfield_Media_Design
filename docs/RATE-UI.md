# Rate UI 逆向与 EFMD 移植：`rate-ui`

**输入：** `D:\DOWN\Rate+UI视频展示版.apk`（用户本地提供）  
**APK SHA-256：** `169367c4fa7d1f757e534660f884034ff2dffeb01ba1f3a4bb916590ced7449f`  
**分析产物：** `Rate_UI_v17.klwp` → `preset.json`（`a371f20b5bc2ff5e7ec1b6cc1db349f36bf44eed34be406b7aeddd37f3cd44c9`）  
**结论：** Rate UI 不是一套原生 Android 界面代码，而是一个 **KLWP（Kustom Live Wallpaper）主题包**。真正的平面设计、布局和动效逻辑全部在 `assets/wallpapers/Rate_UI_v17.klwp` 的 KLWP JSON preset 里。本移植没有复用原插画与字体，只把设计 token 和动效语法重写进 EFMD 主题。

## 1. 拆包路径

```
Rate+UI视频展示版.apk
└─ assets/wallpapers/Rate_UI_v17.klwp             14,736,247 bytes
   ├─ preset.json                                  507,583 bytes
   ├─ preset_thumb_portrait.jpg / landscape.jpg    实际是 PNG 缩略图
   ├─ bitmaps/IMG...                              7 张位图（含浅/深色壁纸、封面）
   ├─ fonts/Geometos.ttf, MiSans-Medium.ttf, …     21 个字体 / 图标字体
   └─ icons/…                                      Kustom 图标字体数据
```

APK 本身只有 53 个 zip 条目：`AndroidManifest.xml`、`classes.dex`、`resources.arsc`、Kustom dashboard 的少量系统资源和上述 KLWP 文件。模拟器（MuMu Android 15）上安装 `KLWP 3.74`、`KLWP Pro`、`Rate UI` 后，点 Rate UI 卡片即可进入 `WpAdvancedEditorActivity` 并看到真实 preset 预览；我以此核对了 `preset.json` 与渲染效果。

`preset_info`：

```json
{
  "version": 11,
  "title": "Rate UI v1.7",
  "description": "修复日历，适配澎湃，Flyme\n锁屏壁纸白屏可以自己去变量换一下壁纸.",
  "author": "zero",
  "width": 632,
  "height": 1390,
  "xscreens": 3,
  "yscreens": 3,
  "features": "CALENDAR MUSIC DOWNLOAD NOTIFICATIONS",
  "locked": false
}
```

- **100 个全局变量**（`globals_list`）：颜色、字体、壁纸、动画状态、天气 API、音乐标签、农历、逐日进度、歌词偏移等。
- **99 个顶层图层**，递归共 **262 Shape / 256 OverlapLayer / 128 Text / 18 FontIcon / 26 Progress / 7 Bitmap / 6 Komponent / 4 StackLayer**。
- **374 条动画**，**31 个交互事件**。
- 无圆角 props（`corner_radius` 计数 0）：Rate UI 的卡片、图片、按钮都是**直角**。
- 原包使用 `Geometos.ttf` 做大号数字 / 拉丁标题，`MiSans-Medium` 做中文正文；字体与插画属于原主题资产，**不进入 EFMD 主题包**。

## 2. 平面设计还原

| 层 | Rate UI 原始规格 | EFMD `rate-ui` 映射 |
| --- | --- | --- |
| 浅色 ground | 浅蓝/粉/紫的柔焦光场 + 细噪点；浅色壁纸 `IMG1ec4…jpg`（2000×3238 插画），主图卡片取同一张画的一部分 | `body::before` 四层 radial + linear 渐变，`filter: blur(48px)`；`#ru-ambient` 三颗缓慢漂移的 `blur(70px)` 光斑；`body::after` 细点噪点 |
| 深色 ground | 深色壁纸 `IMGb5e…png`（另一张插画），深色模式底色 `#0B0D14` 级 | `darkTokens` 的深蓝黑 ground + 洋红/紫光斑；主线强调色从蓝 `#4A81FF` 切到酸黄 `#E1FA27`，卡片 `#131313` |
| 主色 | 浅色 `#FF4A81FF`（ARGB，实际 RGB `#4A81FF`）；深色 `#C6E1FA27`（带 alpha，实际亮黄绿 `#E1FA27`） | `--ef-signal`：light `#4a81ff` / dark `#e1fa27`；背景光斑加 `--ru-glow-b` 粉、`--ru-glow-c` 紫 |
| 中性色 | 黑 `#000000` / 白 `#FFFFFF`；次级灰 `#939393` / `#717171`；浅灰 chip `#CBD1DE`；浅色卡 `#FFFFFF`；深色卡 `#131313`、`#161616` | EFMD `--ef-ink` / `--ef-ink-2`、`--ru-label`、`--ru-chip`、`--ru-card`、`--ru-card-soft` |
| 字号层级 | `65` 大时钟；`35` / `30` 曲名；`25` 常规；`18`、`15` 元数据；`13` 极小；`340` 引号装饰；`63` 大字曲名 | Saira Variable 800：`clamp(4.4rem,7.4vw,5.9rem)` 时钟；`clamp(1.35rem,2.7vw,2.05rem)` 当前标题；`.82rem` 元信息；`.52rem` 等宽标签；中文回退 MiSans / 系统字体（**不打包原字体**） |
| 像素标签 | 大量 `[b]EVENT[/b]`、`[b]WEATHER[/b]`、`[b]MUSIC[/b]`、`[b]LYRICS[/b]`；`//` 小标题 | `WELCOME`、`NOW PLAYING`、`EVENT`、`WEATHER`、`NOW / INDEX / FILES`；mono 小字 + `letter-spacing`；`NOW` 下加蓝色 24×3 短横 |
| 主卡构图 | 顶部 WELCOME → 蓝大时钟 → 日期 → 大幅方图 → 白色媒体卡（标题 / 作者 chip / 进度 / 封面叠在图底）→ EVENT / WEATHER → 两个蓝色方形图标 → 三角折叠 → 底部电池百分比 | `.ru-dash-head` + `.ru-board`：`WELCOME`、实时时钟、日期、双色圆形 mark；`ru-feature` 1.06:1 图；`ru-card` 白色方角；`ru-now` 标题 / artist chip / 进度 / 右侧叠出的 `ru-now-cover`；`EVENT / WEATHER`、蓝方搜 / 文件按钮、三角、进度条、Battery API 百分比 |
| 图标 | Rate UI 用 material / community-material 字形；太阳 / 日历蓝色方块 | 不用原图标字体；内联 SVG 放大镜 / 文件格，蓝方形；不增加网络依赖 |
| 材质 | 硬边直角 + 细点纹理 + 透出光场；没有大圆角、没有粗边框 | `border-radius: 0`，`--ru-card` 硬白；`.ru-card::before` 4px 点纹；半透明 nav / player 用 `backdrop-filter`；边框一律 `--ru-line` |

### 视觉差异说明

EFMD 是网页，不是手机桌面：Rate UI 原版没有浏览器导航与文件夹列表；移植版保留了 EFMD 的导航、搜索、主题、插件和媒体库内容，把这套构图放进首页的 **`.ru-dash`**（由主题 JS 生成、原生 `.hero` 仅作为被隐藏的数据源）。因此：

- 首页 = Rate UI 式的时钟 / 大图 / 媒体卡 + 下方原生 EFMD 文件夹列表；
- 其他页面（文件夹、文件、主题、编辑器、播放器、弹窗）套同一 token 与表面质感，不复制另一套业务 DOM；
- 原版天气、日历、节假日、在线评论 API **没有移植**，替换为 EFMD 真实数据：最新归档文件夹、在线状态、文件夹 / 图像 / 曲目统计、是否正在播放、播放进度、电池百分比（Battery Status API；无 API 时显示 LOCAL）。

### 2.1 标志性波浪线

Rate UI 的歌词 / 天气 / 日程页反复出现**三条相互交错的正弦曲线**（主蓝线 + 淡蓝回声线）作为分隔与强调。移植主题把它重建成可复用的内联 SVG：`WAVE_SVG`（`viewBox="0 0 1200 56"`，三条相位交错的采样正弦 path），不依赖原主题位图。

- 首页：白色媒体卡的 NOW 区与 `EVENT / WEATHER` 之间固定一条 `.ru-wave-card`（30px 高，线路宽 2px / 1.3px / 1px，主色 `--ef-signal`）。
- 其他页面：`ensurePageWaves()` 在文件夹统计 `.collection-fields`、文件页 `.files-head`、搜索页 `.page-head`、主题页 `.themes-hero` 后插入 `.ru-page-wave`（52px 高）。
- 主题动效：`wavePath()` 采样 1200 个单位（两个 600 单位周期 tile，周期 300）；`.ru-wave-svg` 宽度 200%，`ru-wave-flow` 以 linear 18s 把整条波形 `translateX(0 → -50%)`，循环无缝滚动（歌词选中条内 13s）。关闭特效 / `prefers-reduced-motion` 时停止。
- 深色模式自动继承 `--ef-signal`（酸黄），不再固定蓝色。

### 2.2 横屏排版

Rate UI 是手机桌面，原 preset 只有竖屏的 632×1390 坐标；直接把它做成网页窄列会在横屏（模拟器 1600×900、手机旋转 844×390）里出现“上面大图、下面白卡被截在首屏外”的怪异感觉。因此 `rate-ui` 增加两档横屏布局：

- **横屏电脑 / 平板** `(orientation: landscape) and (max-height: 1020px) and (min-width: 900px)`：`.ru-dash` 改用 1120px 两栏 grid；左栏 `WELCOME + 时钟 + 日期 → 白卡 → 状态脚注`，右栏大图拉伸填满；`.ru-board { display: contents }` 让三块参与同一个 grid；隐藏三角箭头。
- **手机横屏** `(orientation: landscape) and (max-height: 620px) and (min-width: 620px)`：更紧凑的两栏（左栏宽约 60% / 右图 40%），缩小时钟、卡片 padding、封面、tab 与文字；卡片高度约 260px，在 844×390 里完整显示。
- 短横屏导航：`(orientation: landscape) and (max-height: 620px) and (min-width: 821px)` 下压缩 rail：品牌图标 30px、隐藏英文 small、导航项 2.4rem、隐藏 `net-state`，五项导航 + 语言 / 夜间按钮都在 390px 高度内可达；头栏可滚动兜底。
- 两档布局都加了顶部 padding 防止 `WELCOME` 顶到页眉线；`overflow-x` 实测为 0。

### 2.3 更新缓存

此前 `/theme-assets/<id>/theme.css`、`theme.js` 以 `Cache-Control: public, max-age=3600` 返回，且 URL 没有版本参数；主题导入后浏览器可能继续使用旧的 CSS / JS 最长一小时，看起来就像“波浪线和横屏修复没生效”。现已修复：

- `ThemeStore.publicTheme()` 给每个主题资源 URL（CSS / JS / 字体 / 背景 / 预览图）追加 `?v=<mtime><size>` 内容时间戳，主题重新保存或导入后 URL 立即改变；
- CSS / JS 的响应改为 `public, max-age=0, must-revalidate`；图片 / 字体仍可缓存一小时（带版本参数后失效即时）；
- `/api/theme/boot.js` 本身保持 `no-store`，所以普通刷新即可拿到新的带版本 CSS / JS 链接。

若已经在旧页面里，仍需要刷新一次让 boot script 重新生成带新 `?v=` 的链接；之后修改主题不必再手动清缓存。

### 2.4 浮动 / 顶部导航与语言选择器

用户把主题布局里的 `layout.nav` 改成了 `floating`（浮动玻璃顶栏）后，暴露出两处只在 rail 模式外出现的细节：

- 之前 `.site-head button:not(.pbtn)` 通用按钮规则误伤了 `.nav-trigger`（“更多” / 插件按钮）：它们被改成 mono 字体、`.62rem`、墨色，和旁边的链接不是同一套字体。现在该规则排除了 `.nav-trigger`，并增加通用 `.main-nav .nav-trigger` 字体规则；浮动 / 顶部导航下“更多”与其它导航项同为 Saira Variable 700 / 15px / 次级墨色。
- `.lang-picker` 包装层与内部 `<select>` 之前使用 `color-mix(…74%, transparent)` / transparent，浮动玻璃头的背景会透出来；现改为实底 `var(--ru-card)`（浅色白、深色 `#15171d`），hover 边框不再影响可读性，下拉 `option` 也用同一实底。
- 此次只替换已安装主题的 `theme.css`（保留用户保存的 `layout.nav = floating`），没有用默认 manifest 覆盖用户的定制；样例主题默认仍是 rail。

### 2.5 播放界面：Rate UI 歌词视图

原版 Rate UI 的歌词页不是 EFMD 原先的“左封面信息 + 右歌词列表”白色模态框，而是：

1. 弹出窗口内的模糊专辑封面 ground（封面主色被拉到铺满整个弹窗底色）；
2. 顶部一张白色媒体卡：方形封面在左，曲名蓝色大字，艺人 chip；
3. 巨大、左对齐的歌词行；当前行横贯整行的浅色半透明带 + 左侧强调色竖条 + 三条穿行的波浪线；
4. 后面的歌词行逐行变淡并 blur，前面的行略暗但清晰；
5. 没有频谱 / 笔记侧栏挡在歌词前面（它们仍在 DOM，只是这个主题的歌词视图隐藏）。

`rate-ui` 的移植做法：

- **背景**：`decorateNowPlaying()` 读取 `#np-art` 当前 src，写入 `dialog#nowplaying` 的 `--ru-np-art`；`.np-shell::before` 在弹窗内部铺满 cover + `blur(62px) saturate(1.35) brightness(.78)`，`.np-shell::after` 压暗渐变保证白字可读。
- **白色媒体卡**：`.np-left` 变成 `min(100%,780px)` 白色 card；封面方形白边、蓝色标题、灰色 artist chip、底部蓝色短横线；`.np-facts` / `.np-notes` / `.np-viz-wrap` / `.np-lyrics-head` 在歌词页隐藏。
- **歌词排版**：`.lyric-line` 用 `clamp(1.55rem,4.2vw,3.05rem)` 800 字重、左对齐 `padding-left: clamp(1rem,7vw,6rem)`；当前行整行浅色带 + 左侧 `--ef-signal` 竖条，`color/–webkit-text-fill-color` 强制不透明白（覆盖 karaoke 渐变把 text-fill 设为 transparent 的规则）。
- **前后行淡化**：`[aria-current] ~ .lyric-line` 逐级 0.7 / 0.46 / 0.27 / 0.14 / 0.06 并逐级 `blur(0.5→3.6px)`；` :has(~ [aria-current])` 给当前行之前的词 0.55 透明度。
- **当前行波浪**：主题 JS 每次 `aria-current` 变化时，给当前 `.lyric-line` 追加一个 `span.ru-lyric-wave`（复用 `WAVE_SVG`），`z-index:-1` + `isolation:isolate` 让它压在文字下面、背景带上；13s 无缝滚动。`MutationObserver` 监听 dialog 的 open / aria-current / src 变化；切换歌词自动搬移波浪，不留下重复节点。
- 手机竖屏用 `clamp(1.32rem,6.4vw,2rem)`、封面 5.2rem；短横屏用更小的行高、3px 竖条、`.np-head` 隐藏标题只留下载 / 关闭；所有尺寸都无横向溢出。

### 2.6 弹出窗口容器（保留歌词效果）

按反馈把已改成 100vw×100dvh 全屏的播放歌词页改回居中弹出窗口，同时**保留 2.5 的所有内部效果**：

- `dialog#nowplaying`：`position:fixed; inset:0; margin:auto`；桌面 `width:min(1180px, calc(100vw - 2rem))`、`height:min(820px, calc(100dvh - 1.5rem))`；`max-width:none; max-height:none`，保留直角、`1px solid var(--ru-line)` 边框与 `0 40px 130px` 阴影；
- `::backdrop`：`rgb(6 8 13 / .58)` + `blur(9px) saturate(.9)`，让弹窗后面的页面仍可见且明显退后；
- 弹窗内部继续显示：模糊专辑封面 ground、白色媒体卡、大号左对齐歌词、当前行高亮带 + 强调竖条 + 流动波浪、后续行淡出模糊；
- 实测桌面 1440×1000：`x=130, y=90, 1180×820`；手机 390×844：`x=16, y=12, 358×820`；手机横屏 844×390：`x=16, y=12, 812×366`，均居中、无横向溢出。

## 3. 动效代码逆向：原始 KLWP 的 374 条动画

### 3.1 状态切换（`动画` 全局变量）

所有页面/卡片切换的核心是一个数值全局 `动画`，取值 0–4，由 `SINGLE_TAP / SWITCH_GLOBAL` 修改；图层用 **FORMULA** 动画读取：

```json
{
  "type": "FORMULA",
  "action": "FADE",
  "formula": "$if(gv(动画)=0,1,0)$",
  "duration": 3
}
```

完整状态机（31 个事件中 21 个是切全局）：

| 目标值 | 含义（按图层 / 事件还原） | 触发示例 |
| --- | --- | --- |
| 0 | 主首页 | 「首页」图标、返回键 |
| 1 | 音乐主卡 / 歌词入口 | `cover`、`音乐`、`FontIconModule` |
| 2 | 歌词 / 播放控制页 | `OverlapLayerModule`、`音乐` |
| 3 | 评论 / 热评页 | `音乐`、`OverlapLayerModule` |
| 4 | 专辑 / 详情页 | `专辑`、`ShapeModule` |

配套的 `FORMULA / ADVANCED` 常见偏移（KLWP 坐标单位，632×1390 基准）：

```json
{"position":100,"value":-790,"property":"Y_OFFSET","ease":"NORMAL"}
{"position":100,"value":12,"property":"X_OFFSET","ease":"OVERSHOOT"}
{"position":100,"value":40,"property":"Y_OFFSET","ease":"OVERSHOOT"}
```

动画时长 `2 / 3 / 4 / 5 / 8`（Kustom 帧刻度）；整体模式是 **快速淡入 + 不同 Y / X 偏移 + OVERSHOOT 回弹**。`Homepage`、`Raymond` 等组还有反向的 `FADE_INVERTED`，保证新旧状态同时滑入 / 滑出。

### 3.2 滚动相关的 76 条 ADVANCED + 12 条 SCALE

```json
// main：速度 16、缩放幅度 20
{"type":"SCROLL","action":"SCALE","speed":16,"amount":20}
// main：越过第二屏中心后继续位移
{"type":"SCROLL","action":"ADVANCED","center":"SCREEN2","rule":"FROM_CENTER",
 "animator":[{"position":100,"value":-300,"property":"Y_OFFSET","ease":"STRAIGHT"}]}
// 主图：同样随滚动缩放 20%
{"type":"SCROLL","action":"SCALE","speed":16,"amount":20}
// 剪切1 / 剪切2：遮罩纵向拉伸，制造“图片卡片展开成整页”的错觉
{"type":"SCROLL","action":"SCALE_Y","speed":47,"amount":71}
{"type":"SCROLL","action":"SCALE_Y","speed":65,"amount":100}
```

- `Homepage`：Y 偏移 `+300`（从 bottom 推入）、`FADE` 后交替进入。
- `返回键` / 顶部 `TAB`：`ROTATE` 25% + `FADE`；`TAB` 还有 `X_OFFSET -20` 的磁吸；`返回键` 同时 `Y_OFFSET 340`、`X_OFFSET -300`。
- `电池`：`SCALE` 60% + `FADE` 100%，`X_OFFSET -700` 滑出。
- `歌词2…6`：从 `X_OFFSET -700` 依次以 `speed 100 → 140` 进入，形成逐行延迟。
- `播放-1 / 暂停-1 / 添加-1 / 刷新-1`：`ROTATE 25%` 入场旋转；头像也旋转。
- `天气组件2` / `天气组件3`：纵向 `SCALE`、`FADE`、`Y_OFFSET -40 / -140 / -320` 分段折叠。

### 3.3 循环 / 呼吸（LOOP）

```json
{"type":"LOOP_2W","action":"SCALE_INVERTED","amount":10}       // 音乐底、音乐底2：10% 呼吸缩放
{"type":"LOOP_2W","action":"ADVANCED","animator":[{"position":100,"value":10,"property":"Y_OFFSET","ease":"NORMAL"}]}
{"type":"LOOP_2W","action":"FADE","amount":30}                  // 透明度 30% 呼吸
{"type":"LOOP_2W","action":"COLOR_INVERTED","amount":21}        // 颜色 21% 呼吸
{"type":"LOOP_FW","action":"ADVANCED","animator":[{"position":100,"value":488,"property":"X_OFFSET","ease":"STRAIGHT"}]} // 歌词选中条循环横移
```

### 3.4 开关 / 主题切换

- 设置齿轮对应一组 4 个 `设置` 图层，每个都有：

```json
{"type":"SWITCH","action":"SCALE_INVERTED","amount":15}
{"type":"SWITCH","action":"ROTATE","amount":50}
{"type":"SWITCH","action":"FADE"}  // 或 FADE_INVERTED
```

- `SCROLL / COLOR_INVERTED` 于 `Time2`（速度 110）做滚动变色。
- 音乐按钮用 `SINGLE_TAP / MUSIC` 的 `PREVIOUS` / `NEXT` / `PLAY` 等动作；天气刷新用 `KUSTOM_ACTION / WEATHER_UPDATE`。
- 全局 `深色模式` 控制 `壁纸`、卡色、强调色 (#4A81FF ↔ #E1FA27) 和图标填充。

## 4. 移植后的动效（`theme.js`）

| Rate UI 原动效 | EFMD `rate-ui` 实现 |
| --- | --- |
| `动画` 0–4 + FORMULA / ADVANCED + OVERSHOOT | `.ru-card` 的三态 `NOW / INDEX / FILES`，同位置网格叠放：`.ru-pane` `opacity 0 + translateY(18px) scale(.985)` → active 展开，500ms `cubic-bezier(.2,.9,.25,1.18)`（轻微 overshoot）；按钮自身 `translateY(-2px)` + 阴影 |
| 滚动 SCALE / Y_OFFSET | `#app.ru-route-in` 路由切换：`translateY(18px) scale(.992) blur(4px)` → 1；`.ru-reveal`（IntersectionObserver）卡片逐个进入：`translateY(18px) scale(.992)` → 1，按索引 `28ms` 级联；顶部大图随 `--ru-par` 0→1 做 `-10px` 视差 |
| `LOOP_2W / SCALE_INVERTED 10%` | 当前封面 `ru-breathe` 7s 呼吸 1 → 1.035；`ru-pulse` 直播圆点；三颗 `#ru-ambient` 光斑 25–37s 交替漂移 |
| `SWITCH ROTATE 50 / SCALE 15` | 导航、图标按钮、`ru-tabs` 悬停 / 激活时 `translateY + scale + 阴影` 过渡；选中 tab 抬起 `-2px` |
| 逐行歌词延迟 | `.ru-reveal` 按 DOM 顺序累计 `--ru-delay`，每个 28ms |
| 实时时钟 / 进度 / 电池 | `setInterval 500ms`：`data-ru-clock` 为 HH:MM，日期为 `YYYY MONTH D`；`#audio` 的 `timeupdate / durationchange / play / pause / ended` 驱动 `00:00 / 00:47` 与蓝色进度条；Battery Status API 驱动底部百分比（不支持时 `LOCAL`） |
| 壁纸 → 柔焦背景 | `tintFromImage()` 将当前封面 / 最新归档图缩到 24×24 取高饱和平均色，设为 `--ru-dyn-tint`，背景光斑跟着封面换色（失败时回退蓝 / 粉 / 紫静态 mesh） |
| 正在播放数据 | 只读取真实 EFMD DOM：`#player` 是否显示、`#player-title`、`#player-artist`、`#player-art`、`#audio.currentTime/duration`；点击自定义卡片标题 / 封面回到真实 `player-title` 的正在播放弹窗；空闲时显示最新归档、`LOCAL / READY` |

### 未移植 / 有意的取舍

- 原主题的天气 / 节假日 API、日历、逐秒百分比、网易云热评等网络依赖不搬。EFMD 页面不依赖外部 API。
- 原版多屏滚动是手机桌面手势；网页保留正常滚动与原生导航，只移植“视差 + 卡片入场 + 路由过渡”。
- 原版 99 个顶层图层中用于锁屏、通知、看板等页面不逐一复刻；首页主视觉先移植为 EFMD 的首页 dashboard，其他页统一用同套 token 重绘。
- 原主题字体 Geometos、MiSans 与 7 张插画只做逆向观察，**不提交到 EFMD 仓库 / 主题包**。EFMD 用自带 Saira（OFL）与系统中文回退。

## 5. 文件与验证

源文件：

- `themes-samples/rate-ui/theme.json` + `theme.css` + `theme.js` + `assets/cover.jpg`（自制预览截图）
- 构建：`node scripts/build-theme.mjs rate-ui` → `public/themes-samples/rate-ui.efmdtheme`、`rate-ui.jpg`、`index.json`
- 主题不打包进 APK / Setup（与其它示例主题规则一致）；主题页可「导入并启用」。

验证（Chromium / Edge）：

- 桌面 1440×1000：首屏 dashboard 宽度 560px、无横向溢出；通过 `NOW / INDEX / FILES` 三态切换，INDEX 显示 `17 / 192 / 38 / 3`（随媒体库实际变化），FILES 四个入口可点；深色切换后强调色 `#E1FA27`、卡片 `#15171D`。
- 波浪线：首页 `.ru-wave-card` 1 条、内含 3 条 SVG path；`/folder`、`/files`、`/search`、`/themes` 各正确插入 1 条 `.ru-page-wave`（前一兄弟分别为 `.collection-fields` / `.files-head` / `.page-head` / `.themes-hero`），无横向溢出。
- 横屏：1440×850、模拟器等效 1600×900 为两栏，左栏时钟 + 卡片 + 状态、右栏大图，`display:grid` 且无横向溢出；844×390 手机横屏左栏 398px 卡片高 261px、右图 274×366、底部 378px 仍在 390px 视口内；短横屏 rail 压缩后导航 / 语言 / 夜间按钮都可见。
- 浮动导航回归（用户保存的 `layout.nav=floating`，1920×960）：`更多` 触发器与 `首页` 链接 computed fontFamily 均为 `Saira Variable, MiSans, …`、fontSize 15px、fontWeight 700；语言 `.lang-picker` 与 `<select>` 的 computed background 均为 `rgb(255,255,255)`（不透明），下拉 option 实底；横屏 `display:grid` 与 `.ru-wave-card` 仍生效；无 pageerror / 无横向溢出。
- 波浪流动：`.ru-wave-card .ru-wave-svg` 的 computed `animationName` 为 `ru-wave-flow`，1.2s 内 transform 从 `matrix(...,-70.08,0)` 变为 `matrix(...,-112.14,0)`；当前歌词内 `.ru-lyric-wave .ru-wave-svg` 同样 `ru-wave-flow`（13s）。不再是原先几乎不可见的 ±1.2% sway。
- Rate UI 歌词页：从 `/folder/04 观测站电台` 播放并打开 `#player-art-btn` 后，dialog `data-ru-np=1`、`--ru-np-art` 写入封面 `/api/art/...`；当前歌词 `-webkit-text-fill-color` 为 `rgb(255,255,255)`、`background-clip: border-box`、`animationName: none`（不再被 karaoke 设成透明）；`.ru-lyric-wave` 1 个；后续行 opacity 0.7 / 0.46 / 0.27 / 0.14 / 0.06；桌面 1440×1000、手机 390×844、横屏 844×390 对话框均无横向溢出 / 无 pageerror。
- 播放：从 `/folder/04 观测站电台` 点击曲目 → SPA 回首页，卡片标题 `无人值守`、作者 `观测站`、封面 `/api/art/...`、进度 `00:03 / 00:47`、`NOW PLAYING`；底部真实播放器保留且隐藏原频谱条避免遮挡。
- 路由 / 滚动：`#app.ru-route-in` 生效后 820ms 移除；文件夹页 4 张照片依次 `ru-reveal`，滚动后全部显示；无 `pageerror` / console error。
- 移动端 390×844：无横向溢出，时钟 / 卡片 / 图片 358px 宽自适应；底部 tabbar 正常。
- `prefers-reduced-motion` / 关闭主题特效：主题 JS 不加载，`.ru-dash` 不存在，原生 `.hero` 作为白色直角 fallback 显示；静态渐变与 token 仍生效。
- 已加载 `/themes`、`/themes/editor?id=koharu-sky`、`/themes/editor`、`/files` 无报错、无横向溢出。
- 主题编辑器可读取/编辑 `rate-ui` 的 manifest / CSS / JS；因主题 JS 不参与编辑器静态预览，星轨等动态效果只在保存启用后出现。

> 研究素材（APK、KLWP、位图、原字体、模拟器截图）只保留在本地 `.cache/rate-ui/`，不提交；公开发布前请再确认 Rate UI 原作者 zero 的授权范围。

![Rate UI 移植 · 播放状态](screens/370-rate-ui-playing.png)

![Rate UI 移植 · INDEX 面板](screens/371-rate-ui-index.png)

![Rate UI 移植 · 手机](screens/372-rate-ui-mobile.png)

![Rate UI 移植 · 深色](screens/373-rate-ui-dark.png)

![Rate UI 移植 · 文件夹页](screens/374-rate-ui-folder.png)

![Rate UI 移植 · 横屏两栏](screens/375-rate-ui-landscape.png)

![Rate UI 移植 · 手机横屏](screens/376-rate-ui-phone-landscape.png)

![Rate UI 移植 · 播放界面歌词](screens/377-rate-ui-lyrics.png)

![Rate UI 移植 · 手机歌词](screens/378-rate-ui-lyrics-mobile.png)

![Rate UI 移植 · 横屏歌词](screens/379-rate-ui-lyrics-landscape.png)
