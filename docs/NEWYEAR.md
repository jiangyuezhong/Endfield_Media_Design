# 跨年彩蛋 · NEW YEAR PROTOCOL

EFMD 的跨年彩蛋是一套纯前端的跨年倒计时 / 零点庆祝层，挂在 `public/newyear.js` + `public/newyear.css`，不依赖服务端改动，所有页面（含 `/ensemble` 合奏页、列表播放器、自定义主题）共用同一套逻辑。Wallpaper 端另有一份同主题的倒计时与零点卡片。

![跨年倒计时](screens/newyear-01-countdown-desktop.png)

## 触发窗口

| 本地时间 | 页脚 chip | 覆盖层 / 行为 |
| --- | --- | --- |
| 12/20 – 12/31 | `距 <次年> HH:MM:SS`（超过 1 天显示 `N天 HH:MM:SS`，每秒刷新） | 点击 chip 打开全屏倒计时；最后 1 小时进度条开始推进，其余时间做扫描动画 |
| 12/31 23:59:59 → 01/01 00:00 | 切换为 `<新年> 新年快乐` | 零点自动弹出庆祝层（琥珀烟花 + `2027` + 新年快乐）；如果倒计时已经打开则原地切到庆祝，不自动关闭；若页面在零点后才打开且仍在 00:00–00:05 内，也会自动庆祝一次（`sessionStorage` 每会话一次） |
| 01/01 – 01/05 | `<新年> 新年快乐` | 点击 chip 直接播放庆祝（不倒数） |
| 其它日期 | 隐藏 | 无任何 UI 与计时开销（仅有 250ms 轻量心跳） |

- 自动弹出（页面未打开覆盖层时）的庆祝层 28 秒后自动收起；手动/预演打开的不会自动关闭，直到点击「继续浏览」、右上角关闭或按 `Esc`。
- 跨过零点时若覆盖层正在倒计时（用户主动打开），庆祝层不会自动关闭，由用户自行关闭。
- 设备休眠错过零点但仍在 5 分钟内唤醒时仍会庆祝；超过 5 分钟则跳过。
- 主覆盖层使用 `position: fixed; z-index: 2147483600`，高于合奏页（`2147483000`）、播放器（`z-index: 70/95`）与主题层，所以任何路由下都能盖住页面。

## 界面

- **页脚 chip**：注入在 `.site-foot` 的版本号之前（琥珀描边 + 闪烁指示点）。当路由切到 `/ensemble` 时，合奏页是全屏层会盖住页脚，chip 会自动挪进 `.ens-footer`（`#ensFooterState` 之前），离开合奏页后回到 `.site-foot`；两处共用同一个按钮节点与计时，状态不断。
- **倒计时视图**：背景年份描边水印（`2027`）+ `跨年协议 · 倒计时` 眉标 + 大号等宽数字（`时 : 分 : 秒`，超过 24 小时自动变成 `天 时 分 秒`）+ `距离 2027.01.01 00:00 · 还剩 …` + 最后 1 小时进度条 + `预演跨年` / `进入合奏` 两个按钮；四角 HUD 括角、网格背景、右上角关闭。
- **预演跨年**：不依赖真实时间，10 秒倒数（`00:00:10 → 00:00:01`）后立刻进入庆祝，眉标显示 `REHEARSAL COMPLETE · 跨年预演完成`，方便提前看效果或每年演示。
- **庆祝视图**：`NEW YEAR PROTOCOL COMPLETE · 旧年已归档` + 渐变琥珀大年份 + `新年快乐` + `HAPPY NEW YEAR` + 随机档案文案 + `合奏跨年`（跳 `/ensemble`，当前已在合奏页则保持原页）与 `继续浏览`。进入时年份有上浮入场，切歌式重播会重启动画。
- **文案**：`旧年已归档 · 新一年继续记录` / `愿所有片段都被妥善保存` / `档案封存完成 · 下一卷从今天开始` / `愿新一年，每一次播放都有回声` / `时间戳已写入 · 新年快乐`。

![零点庆祝](screens/newyear-04-celebrate-desktop.png)

## 烟花（Canvas）

- 纯原生 Canvas 2D，无外部库。粒子/火箭物理按帧间隔 `dt` 积分，无累积误差；拖动窗口或旋转屏幕会重设画布分辨率（DPR 上限 2）。
- 调色板固定为 EFMD 琥珀系（`#ffd76a / #ffb31f / #fff1cf / #ff8a2a / #ffe9b0 / #fff`），不跟随主题色：跨年瞬间保持统一的暖金色。
- 每约 0.19–0.44 秒发射 1–2 枚火箭，到达目标高度后随机分裂成 4 种花型之一：环形牡丹、填充牡丹、垂柳（长寿命、带拖尾）、花形；并附带一次白色闪光核。拖尾用 `destination-out` 逐帧淡出，不遮盖背景琥珀渐变与 UI。
- 粒子上限：宽度 `< 700px` 为 620，否则 1100；超出后自动降频、后续爆裂粒子减半，避免低端设备掉帧。
- 关闭特效 / 减少动态时不会启动 canvas 循环，而是显示 CSS 静态放射光（`repeating-conic-gradient`），画面依然完整。

![特效关闭时的静态庆祝](screens/newyear-06-fx-off.png)

## 性能模式与可访问性

- 与主题系统的「关闭主题特效」共用开关：根元素 `data-ef-effects="off"`（设置页/主题页切换）或系统 `prefers-reduced-motion: reduce` 时，`fx` 记为 `false`：无烟花循环、无粒子、无旋转/上浮动画，只保留静态庆祝光。
- 覆盖层 `role="dialog" aria-modal="true"`，打开时把焦点移到对话框自身（不会出现蓝色焦点框），`Esc` 关闭；按钮、链接均有 `:focus-visible` 琥珀描边。
- `html.ny-open` 打开时锁定页面滚动，关闭后恢复并清空 canvas、取消 `requestAnimationFrame`、清除自动关闭定时器。
- 覆盖层不播放任何声音，不会打断或盖住 EFMD 正在播放的音乐 / 合奏。

## 开关与调试

| 入口 | 作用 |
| --- | --- |
| `?newyear=1`（或 `open`） | 打开倒计时覆盖层（页脚 chip 也强制显示，方便演示） |
| `?newyear=burst`（或 `preview` / `rehearse`） | 打开覆盖层并立刻开始 10 秒预演 |
| `?newyear=0`（或 `off` / `false` / `no`） | 完全禁用彩蛋：不注入 chip、不加载覆盖层、不注册计时器与 API |
| `window.EFMD_NEWYEAR.state` | 只读状态：`phase`（`countdown`/`newyear`/`idle`）、`open`、`mode`（`idle`/`countdown`/`celebrate`）、`year`、`rehearsal`、`celebrating`、`fx`、`fxActive`、`particles`、`rockets`、`bursts`、`targetAt`、`targetYear`、`remainingMs`、`celebrated` |
| `EFMD_NEWYEAR.open()` / `.close()` | 打开（同点击 chip；1 月 1–5 日直接庆祝）或关闭 |
| `EFMD_NEWYEAR.preview()` | 打开并开始 10 秒预演 |
| `EFMD_NEWYEAR.celebrate(year)` | 直接进入指定年份的庆祝（不标记「已庆祝」） |
| `EFMD_NEWYEAR.setNow(fn)` | 测试用：注入时钟函数（返回毫秒时间戳），`null` 恢复真实时间；会重算目标与 chip |
| 事件 `window` 上的 `efmd:newyear` | `detail.event` 为 `celebrate`（附带 `year` / `rehearsal` / `auto`）或 `close`；主题 / 插件可据此联动 |

## 与其它模块的关系

- **合奏 `/ensemble`**：彩蛋心跳与覆盖层都在 `body` 层；chip 临时搬进合奏页脚（见上），所以合奏页也能看到倒计时并点击；零点时所有打开合奏页的设备与 Wallpaper 同时进入庆祝，庆祝层的「合奏跨年」会留在 / 回到合奏页。
- **主题系统**：覆盖层使用自身的深色琥珀视觉，不受主题纸墨/蓝色影响；关闭特效沿用 `data-ef-effects="off"`。
- **Android Server APK / Archive 客户端**：`public/newyear.*` 随网页资源一起打包，无需原生改动；返回键在页面层由 `EFMD_back` 先关播放器/合奏，覆盖层可用 `Esc` 或按钮关闭。
- **EFMD Wallpaper**：自带一套纸墨风格的倒计时与零点卡片（见 [`WALLPAPER.md`](WALLPAPER.md)）；网页端的 `?newyear` 参数不影响壁纸，壁纸用 `?newyear=burst` / `?newyear=0`。

| 手机竖屏倒计时 | 手机竖屏庆祝 | 手机横屏庆祝 |
| --- | --- | --- |
| ![手机竖屏倒计时](screens/newyear-vp-mobile-countdown.png) | ![手机竖屏庆祝](screens/newyear-vp-mobile-celebrate.png) | ![手机横屏庆祝](screens/newyear-vp-landscape-celebrate.png) |

| 合奏页脚 chip | 合奏页上打开覆盖层 | Wallpaper 零点卡片 |
| --- | --- | --- |
| ![合奏页脚](screens/newyear-07-ensemble-footer.png) | ![合奏页覆盖层](screens/newyear-07-over-ensemble.png) | ![壁纸零点卡片](screens/newyear-wallpaper-burst.png) |

## 自动化验证

```bash
node scripts/test-newyear.mjs   # 需要 EFMD 运行中（默认 http://127.0.0.1:8787）
```

脚本用 `EFMD_NEWYEAR.setNow()` 驱动模拟时钟，覆盖：

1. 页脚 chip 倒数文本、`/?newyear=1` 倒计时界面（单位、目标时间、剩余时间）；
2. 覆盖层打开状态下时钟跨过零点 → 自动切到庆祝、标记本会话已庆祝、Canvas 有可见像素；
3. 关闭后 chip 变为 `2027 新年快乐`，点击 chip 直接重播庆祝，`Esc` 关闭；
4. `预演跨年` 10 秒倒数 → `REHEARSAL COMPLETE` 庆祝；
5. 零点后 5 分钟内新开页面自动庆祝一次，同会话刷新不再重复；
6. `data-ef-effects="off"` → 不走 canvas 烟花、Canvas 为空、静态光仍显示；
7. 390×844 / 844×390 / 1024×768 三种视口下倒计时与庆祝关键元素均在视口内；
8. `/ensemble` 中 chip 位于 `.ens-footer`，覆盖层在最上层，点击 `进入合奏` 关闭覆盖层并留在 /ensemble，回到首页 chip 归位 `.site-foot`；
9. `?newyear=0` 完全禁用；
10. Wallpaper `?newyear=burst`：时钟显示倒计时/新年问候，零点卡片在 1920×1080 内，`hideNewyearBurst()` 可收起。

## 已知边界

- 倒计时使用**本机时间**，不向服务端校时；家里几台设备时钟相差几秒时，零点烟花会有同样量级的先后差。
- 自动庆祝按 `sessionStorage` 每会话一次，且只在 12/31–01/01 00:05 的窗口内触发；修改系统时间到该窗口也会触发（属于有意保留的演示便利）。
- 页脚 chip 依赖 `.site-foot`（普通页面）或 `.ens-footer`（合奏页）存在；如果主题完全移除了这两个页脚容器，则只在 `?newyear=1` / 零点自动弹出时可见。
- 覆盖层为无声音设计；如果需要烟花音效，需要在用户手势后另接 Web Audio，当前未做。
