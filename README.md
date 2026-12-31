# EFMD · 本地媒资库

一个跑在自己电脑上的图像与音乐库。浏览器或安卓 App 通过局域网打开，文件夹就是分类；图片、音乐按文件时间排列；音乐读取同名 `.lrc` 歌词、封面、作者与专辑信息。

![桌面首页](docs/screens/01-home-desktop.png)

## 能做什么

- **文件夹即大标题**：`library/` 下每个一级文件夹是一个分类，首页用编号和标题列出。
- **按时间排列**：图片优先读 EXIF 拍摄时间，没有则用文件修改时间；音乐用文件时间。详情页可切换图片顺序。
- **局域网访问**：Node 服务监听内网，手机/平板/另一台电脑用浏览器直接打开。
- **图片自适应**：网格用图片自身比例排布，窗口变宽变窄会重新分配列数；查看器 `object-fit: contain`，只缩放不拉伸。
- **音乐播放**：播放/暂停、上一首/下一首、进度、音量、Media Session（锁屏信息）、整文件夹连播；手机播放器右上角可关闭，也可以下滑收起，安卓返回键会先收起播放器。两个安卓 APK 已接入原生 `PlaybackService`：锁屏/通知栏/蓝牙耳机显示歌曲信息并可控制播放、上一首/下一首、拖动进度；播放中持有 `PARTIAL_WAKE_LOCK` + `WifiLock` 提升息屏与后台播放存活率，详见 [`docs/ANDROID-KEEPALIVE.md`](docs/ANDROID-KEEPALIVE.md)。
- **歌词、封面、作者**：同目录同名 `.lrc` 自动读取并逐行同步；封面读取内嵌图片或文件夹封面；作者、专辑、年份来自音乐标签。
- **Wallpaper Engine 网页壁纸**：[`wallpaper/efmd-wallpaper/`](wallpaper/efmd-wallpaper/) 可直接导入 Wallpaper Engine，从 EFMD 拉取音频 / 歌词 / 封面，采用纸墨工业排版；接入 EFMD 当前主题配色（有封面取封面色，无封面回退主题色），在桌面自动播放并显示同步歌词、播放进度与实时频谱；并自动跟随网页「合奏」房间的共享曲目与进度。
- **合奏 / Ensemble**：导航「其他 → 合奏」打开 Wallpaper 风格全屏播放器，所有进入该页面的浏览器与运行中的 EFMD Wallpaper 共用服务端共享播放状态：网页端搜索点歌 / 立即播放 / 加入队列 / 播放暂停 / 拖动进度，所有设备同步播放同一首歌（实测音频时间差 0.02–0.10s）；强调色接入 EFMD 当前配色（预设 / 自定义 / 莫奈取色），合奏页不显示频谱，频谱只保留在 Wallpaper。
- **跨年彩蛋 / NEW YEAR PROTOCOL**：12/20 起页脚出现跨年倒计时 chip（`距 2027 04:59:12`），点击进入全屏倒计时并可「预演跨年」10 秒速览；12/31 → 01/01 零点自动弹出琥珀烟花庆祝层与 `2027 新年快乐`（`/ensemble` 合奏页同样触发，页脚 chip 在合奏页自动搬到合奏页脚），手机竖屏 / 横屏 / 平板均适配；关闭特效时改为静态放射光。`?newyear=1` / `?newyear=burst` 可预览，`?newyear=0` 关闭，见 [`docs/NEWYEAR.md`](docs/NEWYEAR.md)。
- **Android APK**：主动向局域网广播 `EFMD_DISCOVER_V1`，自动找到当前 IP/端口；也可手动输入 `https://域名` 或 URL；记住最近服务器。
- **HTTPS / URL / 内网穿透**：服务端可选 TLS 或放在 Caddy/Nginx 后；客户端支持 https 域名；HTTP/HTTPS 连接和证书异常都会警告。
- **登录、角色权限、限速、本机配置**：viewer/editor/admin 三角色；默认关闭登录；`127.0.0.1:8788` 本机配置服务。
- **第三版原项目改造**：`/rhinelab/` 直接改造工作区的 RhineLabUI 源码，保留启动序列、三维阵列、搜索和详情，数据换成真实媒体，详情里看图、听歌，还能播视频（回正档案 → 播放窗口）。
- **文件管理 / 上传 / 下载**：`/files` 支持新建文件夹、识别空文件夹；图片、音频、LRC 自动放进媒体库，其他文件放进共享区；下载客户端 APK、Server APK、Windows 安装程序；文件导航里还有 **MIDI 可视化** 和 **音频转换** 两个二级入口。
- **多语言**：中文 / English / 日本語 / Français / Deutsch / Русский，语言选择在黑白切换左侧，非中文均标记 AI 翻译。
- **深浅主题、个性化配色、APK 内莫奈取色**：连接页可选 8 套预设、自定义强调色；Android 12+ APK 可读取 Material You 系统色，设备不支持时回退默认。
- 手机底部导航、减少动态效果支持、键盘可见焦点。

> 第二版 `/v2` 已移除，不再保留“三维档案”入口；导航现在固定为 **资料库 / 终端 / 搜索 / 文件 / 连接**。

### 界面

| 图像文件夹 | 自适应查看器 |
| --- | --- |
| ![图像文件夹](docs/screens/02-images-desktop.png) | ![查看器](docs/screens/04-viewer-narrow.png) |

| 音乐文件夹 | 同步歌词 |
| --- | --- |
| ![音乐文件夹](docs/screens/05-music-desktop.png) | ![同步歌词](docs/screens/07-lyrics-desktop.png) |

| 手机首页 | 手机播放器 | 安卓连接页 |
| --- | --- | --- |
| ![手机首页](docs/screens/12-home-mobile.png) | ![手机播放器](docs/screens/33-mobile-player-fixed.png) | ![安卓连接页](docs/screens/18-android-discovery.png) |

## 第三版：原项目改造的档案终端

导航栏的 **终端**，或打开 `/rhinelab/`。

第三版不是另写一套：它直接以工作区 zip 里的 **RhineLabUI 源码**为底稿（`RhineLab/`），保留原项目的启动序列、三维档案阵列、相机、搜索、收藏、设置和详情结构，只改了数据源、品牌和详情里的媒体部分：

- `RhineLab/src/data.ts` 改为从 `/api/library` 与 `/api/collections/:id` 读取真实文件夹和媒体，不再使用原来的 40 份虚构档案。
- 档案阵列的每一列是一个文件夹，每个档案盒是一件图像/音乐；盒面标签、档号、分类、数量都是真实数据。
- 详情页右侧保留原来的阅读版式，换成真实图像预览、音乐播放器、文件信息和同名 LRC 歌词；底部仍可打开原文件或跳回列表版文件夹。
- 品牌、启动文字、页脚和搜索都从 RHINE LAB 改成 EFMD；原创的启动/阵列/转场代码保留。
- 默认启动约 2.6 秒后进入阵列，不必每次等原 Demo 的 35 秒；页脚 `REINITIALIZE` 可重播完整启动。
- 桌面按原项目的 1920×1080 构图缩放；手机竖屏显示文件夹/列表版入口，避免把 1920 宽的终端压成一条。

![第三版档案终端](docs/screens/23-v3-archive.png)

| 图像详情 | 音乐歌词 |
| --- | --- |
| ![第三版图像详情](docs/screens/30-v3-detail-final.png) | ![第三版歌词](docs/screens/32-v3-audio-final.png) |

| 原项目搜索 | 手机入口 |
| --- | --- |
| ![第三版搜索](docs/screens/27-v3-search.png) | ![第三版手机入口](docs/screens/28-v3-mobile.png) |

构建：

```powershell
cd D:\efmd\v3
npm install
npm run build
```

Node 服务已经把 `RhineLab/dist` 挂在 `/rhinelab/`。原项目代码和素材来自 zip；MIT 许可见 [`RhineLab/LICENSE`](RhineLab/LICENSE)，字体许可见 `RhineLab/public/fonts/`。

更多截图在 [`docs/screens/`](docs/screens/)。

## 快速开始

完整步骤见 [使用说明](USAGE.md)。

要求 **Node.js 22+**（当前在 Node 24 上开发）。

```powershell
cd D:\efmd
npm install
npm start
```

也可以直接双击 **`一键启动.cmd`**。它会检查 Node、首次安装依赖、构建 `/rhinelab/`，然后启动服务并自动打开浏览器；`启动服务.cmd` 是同一个入口。

批处理文件已改成 **ASCII + CRLF、无 BOM**，避免 cmd 在中文代码页下把 UTF-8 中文读成乱码；不要用记事本另存为“UTF-8 带 BOM”。如果之前双击出现 `'--------------------------' 不是内部或外部命令`，重新使用当前这版脚本即可。

## 宣传片

`promo/` 里有两支单页 HTML 品牌片，双击就能播放（three.js 与素材都已内联，不联网也能跑），按 `C` 进录制模式隐藏控件，可直接录屏：

- **加长版 7:50** — `promo/full/index.html`，11 段，中英双语字幕，用真实界面截图逐项讲功能。详见 [promo/full/README.md](promo/full/README.md)。
- **短版 1:58** — `promo/index.html`，7 章，纯情绪片。详见 [promo/README.md](promo/README.md)。

最新导演脚本（尚未渲染进 `promo/` 播放器）：[《先放一首歌》3:50 版](docs/PROMO_SCRIPT_V2.md)——一首歌的开场 → 00:20 转场 → 同一首歌当 BGM → 用途 / 两个找文件的痛点 / 插件 → 回扣同一首歌；含 144 BPM 原创曲《把灯留着》规格与 60 秒竖屏剪辑表。

要导出成视频，双击 `promo/render/render.cmd`（逐帧渲染 1080p60 + 自动配乐，短版约 9 分钟、加长版约 35 分钟），流程与参数见 [promo/render/RENDER.md](promo/render/RENDER.md)。

## Windows 一键启动与安装

- 源码运行：双击 [`一键启动.cmd`](一键启动.cmd)。第一次运行会安装依赖、构建终端；之后直接启动。
- 安装版：双击 [`dist/EFMD-Setup.exe`](dist/EFMD-Setup.exe)，按向导安装到 `%LOCALAPPDATA%\EFMD`，自带 Node 运行时，不要求电脑预装 Node。
- 安装后桌面/开始菜单有 **EFMD 本地媒资库**；关闭启动窗口即停止服务。
- 安装包没有商业代码签名，Windows SmartScreen 可能提示；选择“更多信息 → 仍要运行”即可。
- 安装目录下：
  - `app/`：服务、列表版、`RhineLab/dist`、依赖
  - `library/`：演示媒体库；放入自己的文件夹和媒体即可
  - `data/source/`：完整源代码（server、public、RhineLab/src、RhineLab/public、android、scripts、installer、构建配置）
  - `data/EFMD-Archive.apk`：安卓安装包
- 卸载：Windows 设置 → 应用 → EFMD 本地媒资库。卸载不会删除你自己放入 `library` 的媒体。
- 重新生成安装包：`npm run installer`（需要 Inno Setup 6；当前已安装在用户目录）。

启动窗口会打印：

```text
本机    http://127.0.0.1:8787
内网    http://192.168.x.x:8787
发现    UDP 45888
```

把内网地址发给同一 Wi-Fi 下的手机，或者安装 APK。端口被占用时会自动尝试 8788–8797。

浏览器打开 `http://电脑IP:端口/` 是列表版；导航栏的 **终端** 进入 `/rhinelab/`。

### Windows 防火墙

第一次启动 Node 时如果弹出防火墙提示，请允许**专用网络**。

如果没有弹窗，或手机搜不到服务器，右键以管理员身份运行：

```powershell
.\开放防火墙端口.cmd
```

它会开放 TCP 8787–8797 与 UDP 45888。换端口后可以修改脚本里的范围。

## 媒体库怎么放

默认媒体库是项目下的 `library/`。每个一级文件夹是一个分类：

```text
library/
├─ 01 北境勘测/
│  ├─ 2026-03-18 0742 雪线以北.jpg
│  └─ 2026-03-18 0815 观测桩 No.07.jpg
├─ 04 观测站电台/
│  ├─ 01 低频信标.mp3
│  ├─ 01 低频信标.lrc
│  ├─ cover.jpg
│  └─ 02 远岸.mp3
└─ 06 回收站/
   ├─ 2026-05-20 1130 备用电池.jpg
   └─ 01 旧机测试.mp3
```

- 一级文件夹下可以有子文件夹，里面的媒体会并入该分类。
- 直接放在 `library/` 根目录的媒体会显示为“未分组”。
- 支持格式：
  - 图像：`jpg` `jpeg` `png` `webp` `gif` `avif` `bmp` `tif` `tiff` `heic` `heif`
  - 音乐：`mp3` `flac` `m4a` `aac` `ogg` `opus` `wav` `wma` `aiff` `aif`
- 音乐文件的封面优先级：内嵌封面 → 同名图片 → 同目录 `cover` / `folder` / `front` / `album` / `artwork` 图片。
- 作者、专辑、年份、时长、内嵌封面通过 `music-metadata` 读取；没有作者时显示“未标注作者”，不编造信息。
- 图片详情里的日期与尺寸来自实际文件和 EXIF。

### 歌词

歌词文件必须和音乐文件**同名、同目录**：

```text
01 低频信标.mp3
01 低频信标.lrc
```

LRC 支持 `[mm:ss.xx]`、一行多个时间戳、`[offset:]`；编码会自动识别 UTF-8、UTF-16 和 GB18030。没有歌词时界面会明确显示“未找到”，并提示应该放在哪里。

### 更换媒体库目录

复制 `config.example.json` 为 `config.json`：

```json
{
  "library": "D:\\照片和音乐",
  "port": 8787,
  "name": "EFMD ARCHIVE"
}
```

也可以用环境变量或命令行参数：

```powershell
$env:EFMD_LIBRARY = "D:\照片和音乐"
$env:EFMD_PORT = "8787"
npm start

# 或
node server/index.js --library "D:\照片和音乐" --port 8787
```

## 文件管理 / MIDI / 音频转换

导航栏的 **文件**，二级菜单为 **文件管理 / MIDI 可视化 / 音频转换**。

- **自动分流**：图片、音频、`.lrc` 上传后直接进入媒体库；APK、EXE、MID、ZIP 等其他文件进入共享区。上传前可以选择媒体库里的目标文件夹。
- **共享文件**：Windows 保存在 `shared/`，Android Server 保存在 `/sdcard/EFMD/files/`；图片/音频可以从共享区一键“移入媒体库”。
- **媒体库文件管理**：列出媒体文件，支持下载原文件和删除；删除音频时会一并删除同名 LRC。
- **安装包下载**：`EFMD-Archive.apk`、`EFMD-Server.apk`、`EFMD-Setup.exe` 带大小和下载按钮。Android Server 只带客户端 APK，Server APK/EXE 标为“仅 Windows 服务”。
- **MIDI 可视化**：上传 `.mid/.midi` 后本地解析，画钢琴卷帘，用 Web Audio 合成播放；支持 Format 0/1、PPQ 时间、Tempo Map、Note On/Off、Running Status。没有 SoundFont，音色是合成振荡器。
- **音频转换**：浏览器内解码源音频，可转 **WAV 16-bit PCM** 或 **MP3 192 kbps**（lamejs）；转换结果可以直接下载，也可以保存回媒体库。原始文件不修改。
- 上传限制：单文件最大 2 GB、单次最多 40 个；文件名按 UTF-8 处理，重名自动加序号。
- 没有账号和权限系统，**共享区只适合可信内网**；不要把端口映射到公网。

| 文件管理 | MIDI 可视化 | 音频转换 |
| --- | --- | --- |
| ![文件管理](docs/screens/80-file-manager.png) | ![MIDI](docs/screens/78-mid-page.png) | ![转换](docs/screens/79-convert-page.png) |

| 手机文件管理 | 手机 MIDI |
| --- | --- |
| ![手机文件管理](docs/screens/82-phone-file-manager.png) | ![手机 MIDI](docs/screens/83-phone-mid.png) |

## Android APK

**安装包：** [`dist/EFMD-Archive.apk`](dist/EFMD-Archive.apk)（v1.4.1）
网页下载副本：`http://<电脑IP>:8787/download/EFMD-Archive.apk`

- 最低 Android 6（API 23），目标 API 35。
- 打开后会先广播 UDP 45888；收到服务端回复后列出服务器，点“连接”进入。
- **Android Server APK 现在也会监听并应答 UDP 45888**；客户端可以自动发现手机服务，也可以手动输入 `手机IP:8787`。
- 找不到时可输入启动窗口里的地址，例如 `192.168.1.5:8787`，端口可省略。
- 连接过的服务器保存在本地，下次打开可直接点“打开”；另外仍会重新主动搜索。
- 安卓返回键会先关歌词/查看器、再收起底部播放器，最后退回上一页或连接页。
- 列表版音乐播放器在手机上有可见的关闭按钮，也可以下滑收起；不会再出现“播放器挡住导航且关不掉”。
- 播放歌曲时 `PlaybackService` 以 `mediaPlayback` 前台服务运行，锁屏/通知栏/蓝牙耳机同步歌曲信息与控制；息屏时持有唤醒锁与 Wi-Fi 锁，后台暂停或滑掉任务后自动释放。
- 播放器和导航的修复在服务端网页里，**已安装的 APK 不用重装**；完全退出 App 再打开即可，`app.js`/`styles.css` 已改为 `no-cache`。

### 安卓真机实测（BTK-W00 / Android 12 / WebView 14）

真机上首轮测试发现：播放器时间在走、系统也有 `USAGE_MEDIA` 播放器，但 **`audio.volume` 是 0**。原因是第一次运行时 `localStorage.getItem('volume')` 为 `null`，而 `Number(null)` 等于 `0`，被误判成用户把音量拖到了 0。

已改为：

```js
const storedVolume = localStorage.getItem('volume');
const savedVol = storedVolume === null ? NaN : Number(storedVolume);
const initialVol = Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1 ? savedVol : 0.8;
```

现在首次打开默认 **80%** 音量；真机确认 `audio.volume = 0.8`、播放器状态 `started`、输出设备为扬声器、媒体音量未静音。右上角 X 可关闭播放器。

![安卓真机播放器](docs/screens/61-device-player-fixed.png)

- 这是**调试签名**的 APK，适合自用安装，不用于应用商店。手机需要允许“安装未知来源应用”。
- 最终 APK 已重新构建，并去掉了测试用的 WebView 远程调试开关。

如果自动发现失败，依次检查：

1. 手机和电脑是否在同一个 Wi-Fi（不是手机热点、访客网络）。
2. 电脑上的服务是否仍在运行。
3. Windows 防火墙是否放行 UDP 45888 与 TCP 端口（运行 `开放防火墙端口.cmd`）。
4. 路由器是否开启了“AP 隔离/客户端隔离”；开启时设备之间不能互访。
5. 手动输入 `http://电脑IP:端口` 测试。

APK 只加载你选择的内网服务地址；不包含账号系统，也不上传文件。HTTP 为明文局域网访问，这是本地场景的刻意选择。

## Android 本地 Server APK（实验，arm64）

[`dist/EFMD-Server.apk`](dist/EFMD-Server.apk) 不是客户端，而是把 **Node 18 运行时 + EFMD server** 直接打进 APK：

- 不需要 Termux、不需要电脑；APK 启动后在手机前台服务里运行 `127.0.0.1:8787`。
- 媒体库固定为 **`/sdcard/EFMD/library`**；第一次启动需要授予“所有文件访问权限”。
- App 自身用 WebView 打开本地服务；同一 Wi-Fi 的其他设备可访问 `http://手机IP:8787/`。
- 监听并应答 **UDP 45888**，客户端可以自动发现手机 Server，也保留手动 `IP:8787` 连接。
- 内置 `EFMD_NATIVE` 原生桥，连接页可读取 Material You / 莫奈色；不支持时默认琥珀。
- 原生 `PlaybackService` 负责歌曲信息联动与息屏保活（MediaSession、锁屏/通知栏控制、`PARTIAL_WAKE_LOCK` + `WifiLock`）；`ServerService` 在 Android 14+ 使用 `specialUse` 前台服务类型，避开 Android 15 对 `dataSync` 的 6 小时限制，详见 [`docs/ANDROID-KEEPALIVE.md`](docs/ANDROID-KEEPALIVE.md)。
- 连接页的 **外观 / 配色** 还提供 8 套预设和自定义颜色；这些在 APK 和网页端都可用。
- 内置文件管理、MIDI 可视化、音频转换页面；上传图片/音频/LRC 进 `/sdcard/EFMD/library`，其他文件进 `/sdcard/EFMD/files`。
- 内置 `public/`、`RhineLab/dist`、server bundle 和 Node 项目；首次启动会解压到应用私有目录。更新 Server APK 时 `AssetExtractor` 会保留 `config.json`、`security.json`、`notes.json`、`themes/`、`extensions/`、`data/` 与 `plugins/`，登录账号、API Key、主题、插件、笔记和 AI 上传附件不会因升级丢失。
- `/files` 的共享上传写到 `/sdcard/EFMD/files/`；安装包下载里只带客户端 APK，Server APK/EXE 标记为仅 Windows 服务提供。
- Android 端没有 `sharp` 原生模块：缩略图/封面直接回退到原图，尺寸用纯 JS `image-size` 读取；HEIC/TIFF 不转码。
- 约 **100 MB**，只包含 `arm64-v8a`，面向 Android 24+。
- 这是调试签名 APK；MIUI 可能限制 ADB 安装，可把 APK 放到手机 `Download/` 后用文件管理器手动安装。

构建：

```powershell
npm run server-apk
```

需要工作区 `tools/android-ndk`、`tools/nodejs-mobile-*` 和 JDK/SDK。源码在 [`android-server/`](android-server/)，包含 `NodeRunner` JNI、`ServerService`、`AssetExtractor` 和内置 Node 项目。

当前这个包是**实验版**，但已经在 Redmi 22101317C（Android 14）上跑通：

- APK 内置 Node 18 启动成功，读取 `/sdcard/EFMD/library`。
- 前台服务保持运行；按 Home 回桌面后，局域网访问仍然返回 200。
- 手机 IP 为 `192.168.5.35`，`http://192.168.5.35:8787/` 可访问；`/media` Range 返回 206。
- App 内 WebView 直接显示本地列表页；`/rhinelab/` 静态资源也能从手机服务加载。

![Android 本地 Server](docs/screens/71-android-server-ui.png)

安装提示：MIUI 可能拦截 `adb install`；把 APK 放到手机 `Download/` 后手动点安装即可。首次打开允许“所有文件访问权限”，并在 `/sdcard/EFMD/library` 放入媒体。Android 14 的 WebView 跑 v3 三维终端会比较重，默认先用列表页。

## 跨年彩蛋（NEW YEAR PROTOCOL）

12/20 – 12/31 页脚显示跨年倒计时 chip；12/31 → 01/01 零点自动弹出全屏庆祝（琥珀烟花 + 年份 + 新年快乐）；01/01 – 01/05 chip 变为「2027 新年快乐」，点击可重播庆祝。

![跨年倒计时](docs/screens/newyear-01-countdown-desktop.png)

- **页脚 chip**：`距 2027 04:59:12`，每秒刷新；`/ensemble` 合奏页为全屏层，chip 会自动搬进合奏页脚（`// EFMD / ENSEMBLE PLAYBACK` 与状态文字之间），离开后回到页脚。点击打开全屏倒计时；1 月 1–5 日点击直接播放庆祝。
- **全屏倒计时**：`跨年协议 · 倒计时` 眉标、描边年份水印、大号 `时 : 分 : 秒` 数字（超过 24 小时自动显示 `天`）、目标时刻与剩余时间、最后 1 小时的进度条；`预演跨年` 立即跑 10 秒倒数进入庆祝（方便提前看效果），`进入合奏` 跳到 `/ensemble`。
- **零点庆祝**：`NEW YEAR PROTOCOL COMPLETE · 旧年已归档` + 渐变琥珀年份 + `新年快乐 / HAPPY NEW YEAR` + 随机档案文案 + `合奏跨年` / `继续浏览`。页面在 00:00 前打开时自动弹出（28 秒后自动收起）；在零点后 00:00–00:05 内首次打开页面也会弹出一次（按 `sessionStorage` 每会话一次）。覆盖层在 `body` 层、`z-index` 高于合奏页与播放器，合奏页与所有设备同时可见。
- **烟花**：纯 Canvas 2D（无外部库），EFMD 琥珀色系，环形 / 填充 / 垂柳 / 花形四种爆裂 + 火箭拖尾，粒子上限随屏幕宽度自适应；`data-ef-effects="off"`（主题页「关闭主题特效」）或系统减少动态时改为静态放射光、不启动 Canvas。
- **调试 / 开关**：`?newyear=1` 打开倒计时、`?newyear=burst` 打开并立刻 10 秒预演、`?newyear=0` 完全禁用；控制台 `EFMD_NEWYEAR.state` / `.open()` / `.close()` / `.preview()` / `.celebrate(year)` / `.setNow(fn)`，事件 `efmd:newyear`。
- **Wallpaper**：右上角时钟在 12/20 – 12/31 显示 `距 2027 · HH:MM:SS`，01/01 – 01/05 显示 `2027 新年快乐`，零点弹出纸墨风「2027 新年快乐」卡片 14 秒（`?newyear=burst` 预览、`?newyear=0` 关闭）。
- 截图：`docs/screens/newyear-*.png`；实现细节、接口与边界见 [`docs/NEWYEAR.md`](docs/NEWYEAR.md)；自动化验证：`node scripts/test-newyear.mjs`。

## 合奏 / Ensemble（多设备同步播放）

导航「其他 → 合奏」(`/ensemble`) 是一个与 Wallpaper 同款视觉的全屏共享播放器；服务端新增共享状态接口 `GET /api/ensemble`、`GET /api/ensemble/events`（SSE）、`POST /api/ensemble/command`（`select` / `enqueue` / `remove` / `play` / `pause` / `seek` / `next` / `ended` / `clear`），状态只在内存中：

![合奏播放](docs/screens/ensemble-04-desktop-playing.png)

- **点歌系统（仅网页端）**：右上角「点歌 / SEARCH」打开搜索面板，搜索 EFMD 音乐库（歌曲名 / 作者 / 专辑 / 文件夹）；「立即播放」让所有设备立即切歌，「点歌」加入共享队列；支持查看与移除队列、底部「结束合奏」清空房间。
- **同步播放**：当前曲目、播放/暂停、拖动进度、下一首、播放结束自动切队列都会广播给所有打开的 `/ensemble` 页面和 EFMD Wallpaper；各端按服务端 `positionMs + 本地时钟` 外推进度并在偏差 >1.25s 时自动 seek 校正。
- **播放器样式**：与 Wallpaper 共用纸墨设计语言与版式——直角封面画框、硬斜线阴影、等高线纸面、三色起始条、细线分区、真实曲目编号与宽体 Saira / 粗体 MiSans 字体；LRC 居中高亮歌词、进度条与播放控制；网页端合奏页不带频谱，实时频谱只保留在 Wallpaper 中；手机竖屏 / 横屏 / 平板均适配。配色从 EFMD 根主题变量读取。
- **Wallpaper 联动**：网页合奏有活跃曲目时，EFMD Wallpaper 自动进入合奏模式同步播放同一首歌；清空合奏后恢复自己的播放列表；壁纸没有搜索/控制 UI。
- 所有主题的「其他」分组都会自动补上「合奏」入口（主题仍可用 `visible:false` 显式隐藏）；`server/index.js` 增加 CORS 预检支持，便于 `file://` 壁纸 POST 状态。完整接口、实现与验证见 [`docs/ENSEMBLE.md`](docs/ENSEMBLE.md)；自动化验证：`node scripts/test-ensemble.mjs`。

## Wallpaper Engine 网页壁纸（EFMD Wallpaper）

[`wallpaper/efmd-wallpaper/`](wallpaper/efmd-wallpaper/) 是一个 Wallpaper Engine Web Wallpaper 工程（`project.json` / `index.html` / `style.css` / `app.js` / `preview.jpg` + 本地字体），把 EFMD 媒体库用作桌面壁纸内容源：

![EFMD Wallpaper](docs/screens/wallpaper-preview.png)

- 自动播放 EFMD 音乐（`/api/library` → `/api/collections/:id` → `/media/:id`），随机或按文件夹顺序循环；支持属性里指定文件夹（名称片段 / ID）。
- 读取 `/api/lyrics/:id` 的 LRC 实时同步：当前行高亮、前后行渐隐、自动居中滚动；`/api/art/:id` 封面显示在直角画框里；Canvas 从封面取色驱动进度条、频谱与标记，有封面取封面色，无封面回退 EFMD 当前主题色。背景采用 EFMD 的纸墨、细线、等高线与三色条设计，不再使用模糊封面、发光或粒子。
- 频谱可选**柱条 / 波形**：Web Audio `AnalyserNode` 直接读取壁纸播放的音频；若 Wallpaper Engine 提供系统音频数据（`wallpaperRegisterAudioListener`）则自动作为备用来源。
- 主题配色：从 `GET /api/theme/active` 读取当前 EFMD 主题 tokens 并映射纸色 / 墨色 / 强调色 / 三色条，启动、切换服务与每 30 秒刷新；主题色用于无封面回退，有封面时仍优先使用封面强调色。右侧属性保留服务地址、文件夹、随机播放、音量、时钟（24h / 秒）、歌词字号与开关、频谱样式与开关、进度条、封面取色、跟随主题、离线备用色；支持 `fps` 限制、语言与暂停。
- 服务未启动 / 文件夹无音乐 / 自动播放被拦截时显示对应状态卡片；离线每 5 秒自动重连，点击卡片即可开始播放。
- 详细安装、属性表、实现与边界见 [`docs/WALLPAPER.md`](docs/WALLPAPER.md)。预览生成与冒烟测试：`node scripts/make-wallpaper-preview.mjs`（需 EFMD 运行中，含 `demo` 与 `04 观测站电台` 示例媒体）。

## 外观 / 莫奈取色

导航栏 **连接** 页面底部有 **外观 / 配色**：

- **APK 专属莫奈取色**：Android 12+ 通过原生桥读取 `system_accent1/2`、`system_neutral1` 的 Material You 色；设备不支持（API < 31 或厂商缺少资源）时自动回退默认琥珀色。
- **网页端**：只显示预设和自定义配色，莫奈按钮标为“仅 APK”并禁用。
- **8 套预设**：琥珀、潮汐、深海、苔原、锈玫、紫蚀、赤铜、单色。
- **自定义颜色**：原生取色器，任何页面立即生效；文字颜色按亮度自动切换黑/白。
- **持久化**：配色写入 `localStorage`，刷新、重开、切换深浅主题都保留；选择“跟随系统”会记住莫奈状态。
- 实现是覆盖 CSS 变量 `--ef-signal` 和 `--ef-on-signal`，不重写组件样式。

![连接受外观](docs/screens/88-connect-monet-simulated.png)

## 多语言 / AI 翻译

顶部栏的 **语言选择** 位于 **夜间/日间** 左侧，支持：

- 中文（原文）
- English · AI translation
- 日本語 · AI 翻訳
- Français · Traduction IA
- Deutsch · KI-Übersetzung
- Русский · ИИ-перевод

除中文外的语言均带 **AI** 标识，表示由 AI 翻译，不是人工校对版本。选择会写入 `localStorage`，刷新和重开仍然保留；切换后当前页面会重新渲染并翻译静态与动态界面。

翻译层只作用于界面文案，不翻译文件名、曲名、作者、专辑等用户内容。AI 翻译可能仍有不自然或遗漏的短语，欢迎在 GitHub 提交修正。

| 桌面英文 | 手机法语 |
| --- | --- |
| ![English](docs/screens/97-lang-en-home.png) | ![Français mobile](docs/screens/98-lang-fr-mobile.png) |

## 登录、权限、限速与本机配置

### 首次配置

登录默认**关闭**，避免升级后把现有局域网访问锁死。公网/内网穿透前，先在服务器本机打开：

```text
http://127.0.0.1:8788/
```

这是**只绑定 127.0.0.1 的配置服务**，不会暴露到局域网或公网。

1. 创建至少一个 **admin** 用户。
2. 勾选“启用登录”，保存。
3. 客户端下次连接会看到登录页。

配置文件是 `security.json`，密码只保存 scrypt 哈希，不保存明文。

![本机配置](docs/screens/92-admin-localhost.png)

### 角色

| 角色 | 权限 |
| --- | --- |
| `viewer` | 浏览、搜索、播放、下载；不能上传/移动/删除 |
| `editor` | viewer + 上传、移动、删除、重扫 |
| `admin` | editor + 账号/限速配置（通过本机配置页） |

- 所有写接口在服务端强制校验，不只靠隐藏按钮。
- 最后一个管理员不能被删除或降级。
- 启用登录前必须至少有一个管理员，否则配置会被拒绝。

### 登录态

- Cookie 名：`efmd_session`，`HttpOnly`、`SameSite=Lax`、`Path=/`。
- HTTPS 下自动加 `Secure`。
- 会话默认 168 小时，可在本机配置页修改。
- 会话保存在服务进程内存里，重启服务后需要重新登录。
- 登录失败按 IP 限速，连续失败返回 `429`。

### 请求限速

默认：

- 普通请求：每 IP 每 60 秒 300 次。
- 登录：每 IP 每 5 分钟 10 次。

可在本机配置页调整。反向代理下所有客户端会共享代理 IP，需要按实际部署放宽或改用代理的真实 IP 头。

### 本机配置服务

- 固定绑定 `127.0.0.1:8788`，不经过公网服务。
- 提供账号增删改、角色、登录开关、会话时长和限速设置。
- 写请求要求 `X-EFMD-Admin: 1`，防跨站表单直接修改。
- 修改立即生效，不需要重启；TLS 证书变更仍需重启。

## MIDI 声音修复

安卓 WebView 之前可能出现“钢琴卷帘在走但没声”。只靠 Web Audio 在部分 WebView 上会被 `suspended` 状态或音频焦点拦住。

现在 MIDI 播放改成更稳的路径：

1. 在浏览器里把音符合成为 **22.05 kHz / 16-bit WAV**。
2. 用标准 `<audio>` 元素播放 Blob，和音乐播放器同一条媒体通道。
3. 仍然保留播放进度、停止、重播；失败会提示。
4. 最长合成 180 秒，避免手机内存被超长 MIDI 拖垮。

这样不依赖 Web Audio 的自动播放策略，APK 内也能出声。如果仍然没有声音，先检查手机媒体音量/静音，以及 WebView 是否被系统限制后台音频。

## HTTPS / URL / 内网穿透

服务端和客户端都支持 `http://` 与 `https://`。**不内置证书生成器，也不要求 EFMD 自己跑 TLS**；可以把 EFMD 放在 Caddy、Nginx、Cloudflare Tunnel、frp 等 HTTPS 入口后面。

### 客户端

- 安卓连接页可以输入：
  - `192.168.1.5:8787`（自动补 `http://`，HTTP 默认端口 8787）
  - `https://efmd.example.com`（HTTPS 默认 443）
  - `https://efmd.example.com:8443/`
- URL 会保留路径、查询串和端口；HTTPS 不会再被强行补成 `:8787`。
- 连接非内网地址时先弹出数据安全确认：
  - HTTP：警告明文传输、登录/上传/媒体可能被监听或篡改。
  - HTTPS：提示证书由系统/浏览器校验，仍需确认域名属于自己。
- WebView 遇到证书问题会单独弹窗，按错误类型提示：
  - 证书已过期 / 尚未生效 / 日期无效
  - 域名不匹配
  - 自签名或 CA 不受信任
  - 证书格式无效
  - 默认取消，用户可以明确选择“仍然继续”。
- 内网/本机地址不会弹数据警告，避免局域网使用被反复打断；证书问题仍会警告。

### 服务端

直接 TLS（可选）：

```powershell
$env:EFMD_TLS_CERT = "C:\certs\fullchain.pem"
$env:EFMD_TLS_KEY  = "C:\certs\privkey.pem"
$env:EFMD_PUBLIC_URL = "https://efmd.example.com"
npm start
```

也可以写进 `config.json`，见 [`config.example.json`](config.example.json)：

```json
{
  "publicUrl": "https://efmd.example.com",
  "tls": { "cert": "certs/fullchain.pem", "key": "certs/privkey.pem" }
}
```

- 未设置 `EFMD_TLS_CERT`/`EFMD_TLS_KEY` 时仍然只监听普通 HTTP。
- 已开启 `trust proxy`，放在 Nginx/Caddy 后面时能识别反向代理。
- **反代到域名根路径**最稳；`/efmd/` 这种子路径需要额外改写，当前不保证。
- UDP 发现的应答现在包含 `"scheme":"http|https"`，客户端会按协议打开；HTTPS 隧道通常无法被局域网 UDP 发现，直接手动填域名。
- API `/api/info` 返回 `scheme`、`secure`、`publicUrl`，便于前端显示当前传输状态。

### 页面提示

连接页会显示当前传输状态：

- **HTTPS**：提示已加密，证书问题由浏览器/WebView 处理。
- **HTTP**：提示明文风险，内网穿透/公网场景建议换 HTTPS。

> 证书过期、自签名或域名不匹配时，不要在不可信网络上点“仍然继续”；这等于绕过中间人防护。

## 安全边界

- 服务监听 `0.0.0.0`，同一内网内**任何能访问该端口的人**都可以浏览、上传和删除媒体库文件。
- 登录默认关闭；通过内网穿透暴露到公网前，必须先在 `127.0.0.1:8788` 创建管理员并启用登录，建议同时在外层加认证并强制 HTTPS。
- 启用登录后：viewer 只读，editor 可写，admin 可配置；未启用时仍有限速，但没有账号隔离。
- 上传、删除、转换会写入 `library/` 或 `shared/`；缩略图缓存写入 `.cache/`。
- 路径会经过根目录校验，URL 不能逃出媒体库。
- 如果要更严格，请用系统防火墙限制来源 IP，或在外层加反向代理和认证。

## 项目结构

```text
server/
  index.js       HTTP 服务、API、静态文件、Range 流
  library.js     扫描、元数据、缩略图、LRC、搜索
  ensemble.js    合奏共享播放状态（快照 / 命令 / SSE 广播）
  discovery.js   UDP 45888 主动发现
v3/
  src/           原 RhineLabUI 源码（启动、阵列、搜索、详情、设置）
  public/        原工程素材（GLB、MiSans、音效）
  dist/          Vite 构建产物，由服务器挂在 /rhinelab/
  LICENSE        原工程 MIT 许可
ref/
  RhineLabUI/    zip 解压后的原始参考工程
data/
  source/        面向用户的完整源代码副本（安装包会带上）
  EFMD-Archive.apk
installer/
  EFMD.iss       Inno Setup 安装脚本
build/
  installer-payload/  安装包临时载荷（可重新生成）
public/
  index.html     单页应用
  app.js         路由、网格、查看器、播放器、歌词同步
  ensemble.js    合奏页面（共享播放器 + 搜索点歌 + 队列）
  ensemble.css   合奏全屏样式（Wallpaper 视觉）
  newyear.js     跨年彩蛋（页脚倒计时 / 全屏倒计时 / 零点烟花）
  newyear.css    跨年彩蛋样式
  styles.css     终末地风味布局与响应式
  assets/        Saira、endfield.css、等高线、图标
  fonts/         MiSans（来自参考工程，许可见目录内 PDF）
android/
  src/           MainActivity + DiscoveryClient
  assets/        安卓连接页
  res/           图标、主题
android-server/
  src/           内置 Node Server 的 Activity/Service/JNI
  project/       Node 项目、public、v3/dist、server bundle
  jni/           libnode.so、libefmd_node.so、libc++_shared.so
wallpaper/
  efmd-wallpaper/  Wallpaper Engine 网页壁纸工程（project.json、index.html、预览图、字体）
scripts/
  make-demo.js   生成演示媒体库
  build-apk.js   无 Gradle 的 APK 构建与签名
  build-installer.cjs 生成安装包载荷并调用 Inno Setup
  final-shots.mjs 验证截图
library/         默认媒体库（自带演示内容）
promo/           宣传片：短版 index.html + 加长版 full/ + render/（逐帧导出 mp4）
shared/          共享文件上传目录（Windows）
dist/            已签名 APK、Server APK、Windows 安装程序
docs/            截图与来源说明
```

## API（只读为主）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/library` | 文件夹索引、统计、扫描状态 |
| GET | `/api/collections/:id` | 单个文件夹与媒体列表 |
| GET | `/api/lyrics/:id` | 同名 LRC 原文 |
| GET | `/api/thumb/:id?w=720` | 图片缩略图（磁盘缓存） |
| GET | `/api/art/:id` | 音乐封面 |
| GET | `/api/search?q=` | 文件名、曲名、作者、专辑、文件夹 |
| GET | `/api/manage` | 媒体库文件、共享文件、文件夹、安装包 |
| POST | `/api/manage/upload?collection=:id` | 按类型自动分流上传：媒体进库，其他进共享 |
| POST | `/api/manage/move` | 把共享区的图片/音频/LRC 移入媒体库 |
| DELETE | `/api/manage/library/:id` | 删除媒体库文件及同名 LRC |
| GET | `/api/files` | 共享文件、安装包可用性和大小 |
| POST | `/api/files/upload` | 上传任意文件到共享区（multipart） |
| POST | `/api/upload?collection=:id` | 上传图片/音乐/LRC 到指定文件夹 |
| GET | `/api/download/:id` | 以附件下载原图/音频 |
| GET | `/api/files/download/:name` | 下载共享文件 |
| GET | `/download/:name` | 下载 APK / Server APK / Setup EXE |
| GET | `/media/:id` | 原图/音频流，支持 HTTP Range |
| GET | `/api/info` | 服务、地址、媒体库、统计 |
| POST | `/api/rescan` | 重新扫描 |
| UDP | `45888` | `EFMD_DISCOVER_V1` → JSON 应答 |

## 设计与来源

**变体卡**

```text
变体：琥珀 / 暖纸 / 标准切角 / 等高线 / 标准密度 / 完整动效
主视觉：最近更新的图像文件夹封面，配真实编号、日期与占用
页面类型：首页展示；文件夹/搜索/连接阅读；播放器控制台
```

界面遵循 `endfield-ui` 的固定规则：单一琥珀信号色只做填充，切角只给可点击物，宽体拉丁大写配黑体中文，细线分区，编号/日期/计数全部来自真实数据，动效短而机械。

工作区原有 `RhineLabUI_源码与Blender工程_MIT_2026-09-09.zip` 已解压到 `ref/RhineLabUI` 并逐项查看。它是三维档案终端 Demo，不是媒资库。列表版借用了它的 **MiSans 字体**、暖灰纸/琥珀信号/档案编号的视觉方向；`/v3` 则直接改造原工程源码，保留启动、阵列、搜索、详情和设置，换成 EFMD 的媒体数据与详情。`archive-assembly.glb`、Blender 工程没有进入运行时页面。详细取舍见 [`docs/REFERENCE.md`](docs/REFERENCE.md)。

字体许可：

- Saira：SIL Open Font License 1.1，见 `public/assets/Saira-OFL.txt`。
- MiSans：小米字体许可，见 `public/fonts/MiSans-license.pdf` 与 `NOTICE.txt`。

演示媒体由 `scripts/make-demo.js` 生成（抽象图像、合成环境音乐、原创歌词），仅作功能演示，替换成自己的文件夹即可。

## 验证与重建

```powershell
npm run demo -- --force   # 重新生成演示媒体库（会覆盖演示文件）
npm run v3                # 重新构建原项目改造的终端
npm run apk               # 构建并签名 APK
npm run installer         # 构建 Windows 安装程序 dist/EFMD-Setup.exe
npm run server-apk        # 构建内置 Node 的 Android Server APK
npm run build:all         # v3 + APK
node scripts/final-shots.mjs
```

APK 构建需要 JDK 17 与 Android SDK 35（build-tools 35、platform 35），通过 `JAVA_HOME`、`ANDROID_SDK_ROOT` 指向；当前工作区的 `tools/` 已包含一套可用的工具链。构建脚本不依赖 Gradle，直接使用 `aapt2`、`javac`、`d8`、`zipalign` 和 `apksigner`。

已验证：

- 360 / 390 / 430 / 768 / 1024 / 1440 宽度无横向滚动。
- 图片查看器在 1440×1000 和 860×1180 窗口下按 `object-fit: contain` 显示，不拉伸。
- 音频 Range 请求返回 `206`；LRC 同步与无歌词状态可见。
- UDP 发现返回实际 HTTP 端口；APK 已编译、签名并通过 `apksigner verify`（v1/v2/v3 签名方案）。
- 手机 390×844 检查：底部播放器有可见的 X 关闭按钮，关闭后底部导航恢复；下滑收起和安卓返回键收起均通过。
- 列表版导航已移除第二版 `/v2`，桌面和手机保留资料库、终端、搜索、文件、连接。
- `/rhinelab/` 在 1440×900 下检查：列切换、搜索/收藏、图像详情、音乐播放器和 6 行 LRC 同步均通过；手机 390×844 显示文件夹/列表版入口。
- Windows 安装程序已生成并通过静默安装、启动服务、HTTP 200 检查；安装目录 `data/source` 包含完整源码。
- 已在 BTK-W00（Android 12）真机安装 APK，完成局域网连接、列表版音乐播放、音量 80%、播放器关闭和返回键收起验证。
- Android Server APK 在 Redmi 22101317C（Android 14）实测：Node 18 启动，读取 `/sdcard/EFMD/library`；局域网 `192.168.5.35:8787` 返回 200；`/media` Range 返回 206；前台服务回桌面后仍存活；从手机服务加载的列表页 `audio.volume=0.8` 且可播放。
- 文件页 `/files` 已验证：共享文件上传/下载/删除、客户端 APK/Server APK/Setup EXE 下载（200/attachment）、文件夹内媒体上传后自动重扫、查看器和正在播放面板的下载链接。
- Android 15 / targetSdk 35 已适配系统栏：状态栏、三键导航栏不再覆盖内容；Web 深浅主题会同步系统栏颜色和图标。
- 安卓客户端和 Server APK 都已加入 `WebChromeClient.onShowFileChooser` 与 `DownloadManager`；如果点“选择文件”没反应，说明装的是旧 APK，重新安装 [`dist/EFMD-Archive.apk`](dist/EFMD-Archive.apk) 或 [`dist/EFMD-Server.apk`](dist/EFMD-Server.apk)。
- 文件管理：图片/音频/LRC 自动进媒体库、其他文件进共享区；共享媒体可移入媒体库；媒体删除、下载、安装包下载均通过。
- 文件夹：文件页可新建文件夹；空文件夹会被扫描并以 `kind=empty` 显示；非法名称、路径分隔符和同名目录均被拒绝。
- APK 上传：上传入口改为原生 label 触发文件输入；浏览器 filechooser 与 APK 文件上传均验证；选择 APK 后进入共享区。
- V3 歌词：详情歌词容器改为独立滚动区，活动行按实际 rect 滚动，解决高亮/预览错位。
- 移动端点击高亮：主站、V3 和安卓发现页均设置 `-webkit-tap-highlight-color: transparent`。
- MIDI：`test.mid` 解析为 1 轨 8 音符，钢琴卷帘绘制与 Web Audio 播放通过，播放进度从 00:00 走到 00:01。
- 音频转换：`01 旧机测试.mp3` → WAV 3.3 MB、MP3 846 KB 均转换成功，WAV 保存回媒体库成功。
- Android Server APK 已开启 UDP 45888 应答：PC 向 `192.168.5.35:45888` 发送 `EFMD_DISCOVER_V1` 收到端口 8787 的 JSON 回复；手动连接继续可用。
- 连接页外观：8 套预设、自定义色、刷新持久化通过；模拟原生莫奈桥返回 `#6750A4` 时按钮状态、应用和持久化通过。
- 登录/权限：启用登录后未认证请求 401，登录成功建立会话；viewer 上传返回 403；admin 本机配置页可创建用户并启用登录。
- 限速：登录窗口设为 2 次时，第 3 次错误登录返回 429；本机配置写请求缺少 `X-EFMD-Admin: 1` 返回 403。
- MIDI：改为合成 WAV + 标准 `<audio>` 播放；浏览器测试进度从 00:00 到 00:01，APK 走同一条媒体通道。
- HTTPS/URL：`/api/info` 返回 `scheme/secure/publicUrl`；UDP 应答包含 `scheme`；连接页 HTTP 明文提示可见；服务端默认 HTTP 启动正常。TLS 与证书错误弹窗按要求未做真实证书测试。

## 许可

项目代码可自由修改使用。第三方字体和参考工程遵循各自许可；未包含游戏官方素材。


## 接口与扩展

- HTTP 接口文档：[`docs/API.md`](docs/API.md)，机器可读描述在 `/api/openapi.json`。
- IPv6 / 双栈访问：[`docs/IPV6.md`](docs/IPV6.md) — 默认 `host: "::"` 同时监听 IPv4 与 IPv6，`/api/info` 与连接页显示带方括号的 IPv6 地址，UDP 发现同时支持 UDP4 / UDP6，Android 客户端可手动输入 `http://[fd00::1]:8787`；**MAC 推导的 EUI-64 IPv6 地址在服务端源头过滤，不进入 API / 连接页 / 发现回复 / 日志 / 客户端候选**。
- 主题系统：[`docs/THEMES.md`](docs/THEMES.md) — 导入 `.efmdtheme`，自定义配色/字体/背景/导航位置/歌词样式/播放器与视频外观/自定义 CSS·JS；还可用 `navigation.entries` 编辑侧边栏 / 手机底栏入口（改名、隐藏、排序、分组），在主题页直接编辑 JSON 入口，或一键关闭主题特效（安卓 WebView 性能模式）。主题页始终可以「恢复默认主题」，坏主题可用 `/?theme=default` 逃生。
- **网页头部品牌图标**：使用与 Android 桌面相同的 EFMD 字母应用图标（`/assets/icon-192.png` / `icon-512.png`）；favicon、Apple 主屏图标与 PWA `manifest` 图标也统一为同一个应用图标。主题的圆角 / 光环装饰仍保留。
- **主题编辑器（`/themes/editor`）**：主题页右上角「打开主题编辑器」新建主题，或点已安装主题的「编辑」。表单可改 tokens / 深浅色 / 背景与封面（图片上传）/ 字体（woff2 / ttf 上传）/ 布局 / 歌词 / 频谱 / 视频 / 导航 JSON / 自定义 CSS·JS；右侧静态实时预览支持桌面 1440、手机 390、首页 / 播放器 / 正在播放、夜间预览。可「仅保存」「保存并启用」「导出 .efmdtheme」；修改 ID 保存为副本时自动改写 CSS / JS 的主题作用域选择器。
- 示例主题：`themes-samples/koharu-sky`（下江小春 · 天穹）、`themes-samples/summer-tide`（晴夏 · 潮汐，用户提供的夏日插画）、`themes-samples/orbital-link`（星环终端 · ORBITAL LINK：Canvas 星轨、指针光晕、HUD、API 遥测、霓虹控制台）与 `themes-samples/rate-ui`（RATE UI · 流光档案：受 Rate UI v1.7 KLWP preset 启发的模糊光场、超大时钟、白色媒体卡、NOW/INDEX/FILES 状态面板与播放联动），分别打包为 `public/themes-samples/*.efmdtheme`；**所有示例主题都不打包进 APK / Setup**，安装版需手动导入主题包。当前默认导航把「莱茵生命终端」「连接」「主题」收进「其他」分组。主题能改到哪一步、硬边界是什么，见 [`docs/THEME-LIMITS.md`](docs/THEME-LIMITS.md)；Rate UI 的逆向拆包、原始动效值与移植对照见 [`docs/RATE-UI.md`](docs/RATE-UI.md)。
- 竖屏播放器 / 正在播放修复：主题侧栏偏移只在桌面断点生效，手机播放条不再被挤成窄条；正在播放的封面、标题与笔记区改为正常网格流。横屏短视口下正在播放弹窗压缩并独立滚动，频谱/波形使用对比度更高的 `--ef-viz-accent`，不再粉底粉字。
- Wallpaper Engine 网页壁纸：[`docs/WALLPAPER.md`](docs/WALLPAPER.md) — `wallpaper/efmd-wallpaper/` 的安装、属性表、数据源（音频 / LRC 歌词 / 封面）、封面取色、频谱与 MuMu/浏览器验证记录；`node scripts/make-wallpaper-preview.mjs` 可重新生成 `preview.jpg`。
- 合奏 / Ensemble：[`docs/ENSEMBLE.md`](docs/ENSEMBLE.md) — `/ensemble` 页面、`/api/ensemble` 共享状态与 SSE 接口、`select/enqueue/play/pause/seek/next/ended/clear` 命令、队列语义、两设备 + Wallpaper 同步验证（`node scripts/test-ensemble.mjs`）。
- 跨年彩蛋：[`docs/NEWYEAR.md`](docs/NEWYEAR.md) — 页脚倒计时 chip、全屏倒计时与 10 秒预演、零点烟花庆祝、特效关闭静态模式、`/ensemble` 页脚 chip 联动、Wallpaper 倒计时时钟与零点卡片；验证脚本 `node scripts/test-newyear.mjs`。
- 扩展开法：[`docs/EXTENSIONS.md`](docs/EXTENSIONS.md)，把 `.mjs` 放进 `extensions/` 即可挂载到 `/api/ext/<id>`。
- 插件安装 / 配置 / 导航入口：[`docs/PLUGINS.md`](docs/PLUGINS.md)，本机后台 `http://127.0.0.1:8788`。
- **图片编辑插件（`plugins/image-editor.mjs`）**：入口「插件 → 图片编辑」。浏览器 Canvas 裁剪 / 旋转 / 翻转 / 缩放 / 10 项调色 / 8 个滤镜预设，导出 JPEG / PNG / WebP 并另存到媒体库（不覆盖原图）。图片查看器右上角的「图片编辑」「AI 重绘」按钮已按需求移除。说明见 [`docs/IMAGE-EDITOR.md`](docs/IMAGE-EDITOR.md)。
- **AI 对话插件（`plugins/ai-chat.mjs`）**：入口「插件 → AI 对话」。OpenAI / Anthropic 标准接口，内置 OpenAI、Anthropic、DeepSeek、OpenRouter、Gemini、xAI、Qwen、Moonshot、GLM、SiliconFlow、Groq、Ollama 与自定义预设；API Key 只保存在本机、设置可改系统提示词与每分钟 / 每小时限流；输入框「附件」支持上传图片、PDF、文本 / 代码与其他文件（可拖入 / 粘贴，每轮最多 8 个、单个 20MB），图片和 PDF 可按协议作为多模态内容发送；可选文件管理 Agent 可查看媒体库、搜索 / 读取文本，并在共享区写入、创建、移动、删除（默认关闭）、导入媒体库与 `save_attachment` 保存上传附件。说明见 [`docs/AI-CHAT.md`](docs/AI-CHAT.md)。


## 内置内核客户端

- 旧设备/低版本 WebView 可用 `dist/EFMD-Gecko.apk`（GeckoView，自带 Firefox 内核）；1.1.0 起发现页改为本地 WebView HTML，并适配 Android 12+ 莫奈色。详见 [`docs/GECKO-CLIENT.md`](docs/GECKO-CLIENT.md)。
