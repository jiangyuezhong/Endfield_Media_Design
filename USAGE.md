# EFMD 使用说明

> EFMD Local Archive · 本地图像、音乐与文件库  
> 适用于 Windows 服务端、Android 客户端（EFMD-Archive）和 Android 独立服务端（EFMD-Server）

![EFMD 桌面首页](docs/screens/01-home-desktop.png)

## 目录

- [1. 先分清两个 APK](#1-先分清两个-apk)
- [2. Windows 端使用方法](#2-windows-端使用方法)
- [3. EFMD-Archive.apk 客户端](#3-efmd-archiveapk-客户端)
- [4. EFMD-Server.apk 独立服务端](#4-efmd-serverapk-独立服务端)
- [5. 选择哪种组合](#5-选择哪种组合)
- [6. 登录、权限与配置](#6-登录权限与配置)
- [7. 常见问题](#7-常见问题)
- [8. 默认端口与目录](#8-默认端口与目录)
- [9. 安全提醒](#9-安全提醒)

---

## 1. 先分清两个 APK

| | **EFMD-Archive.apk** | **EFMD-Server.apk** |
|---|---|---|
| 作用 | 客户端 | 服务端 |
| 包名 | `com.efmd.archive` | `com.efmd.server` |
| 大小 | 约 0.58 MB | 约 100.3 MB |
| 是否需要其他服务端 | **需要** | **不需要** |
| 内置 Node.js | 无 | 有，Node 18 |
| 媒体库位置 | 由连接的服务端决定 | `/sdcard/EFMD/library` |
| 适用场景 | 手机连接电脑或另一台手机 | 手机独立当服务器 |
| 首次权限 | 基本无 | 所有文件访问权限 |
| 启动后界面 | 连接页 | 自己的本地 WebView |
| 最低 Android | Android 6 / API 23 | Android 7 / API 24 |
| 架构 | 通用 WebView | 仅 arm64 |

一句话：

- **只看电脑上的媒体：安装 Archive。**
- **没有电脑，手机自己当服务器：安装 Server。**
- **两个可以同时安装，互不冲突。**

![Android 客户端连接页](docs/screens/12-home-mobile.png)

---

## 2. Windows 端使用方法

Windows 端有两种使用方式：

1. 安装程序 `EFMD-Setup.exe`，适合普通使用。
2. 源码目录 `一键启动.cmd`，适合开发和修改。

### 2.1 方式 A：安装程序（推荐）

1. 双击 [`EFMD-Setup.exe`](dist/EFMD-Setup.exe)。
2. 默认安装到当前用户目录：

```text
%LOCALAPPDATA%\EFMD
```

例如：

```text
C:\Users\你的用户名\AppData\Local\EFMD
```

3. 安装完成后，从桌面或开始菜单打开 **EFMD 本地媒资库**。
4. 会打开一个命令行窗口，并自动打开浏览器：

```text
http://127.0.0.1:8787/
```

5. **命令行窗口不要关闭**。关闭窗口就是停止服务。

### 2.2 新建文件夹与空文件夹

文件页（`/files`）提供 **新建文件夹**：

1. 选择“目标文件夹”，根目录或已有分类。
2. 输入名称，点“新建文件夹”。
3. 空文件夹也会出现在文件夹列表和首页，不会因为没有媒体而被扫描器忽略。

### 2.3 安装版的媒体目录

```text
%LOCALAPPDATA%\EFMD\library
```

示例：

```text
library\
  01 北境\
    2026-03-18 0742 雪线以北.jpg
    2026-03-20 0910 风口.jpg
  04 观测站电台\
    01 低频信标.mp3
    01 低频信标.lrc
    cover.jpg
```

- 每个一级文件夹就是首页的一个分类。
- 文件夹内可以有子目录。
- 图片支持 JPG、PNG、WebP、HEIC 等常见格式。
- 音乐支持 MP3、WAV、FLAC、M4A、AAC、OGG 等。
- 同名 `.lrc` 会被自动读取。
- 文件夹里的 `cover.jpg`、`folder.jpg`、`front.jpg` 可作为封面。

### 2.4 方式 B：源码一键启动

在项目根目录双击：

```text
一键启动.cmd
```

首次运行会检查 Node.js，并自动：

- 安装根目录依赖
- 安装 `RhineLab` 依赖
- 构建三维终端
- 启动服务并打开浏览器

源码版媒体目录：

```text
<项目目录>\library
```

例如：

```text
D:\efmd\library
```

也可以手动启动：

```powershell
cd <项目目录>
npm install
npm --prefix v3 install
npm run v3
npm start
```

服务地址：

```text
http://127.0.0.1:8787/
```

### 2.5 局域网访问

1. 查看电脑 IP：

```powershell
ipconfig
```

找到类似：

```text
IPv4 地址 . . . . . . . . . . . . : 192.168.5.80
```

2. 手机和电脑连接同一个 Wi-Fi。
3. 手机浏览器打开：

```text
http://192.168.5.80:8787/
```

4. 如果手机打不开，右键管理员运行：

```text
开放防火墙端口.cmd
```

该脚本会放行：

- TCP `8787–8797`
- UDP `45888`

### 2.6 启动参数与端口

默认端口：

```text
8787
```

如果 8787 被占用，服务会尝试 8788–8797 中下一个可用端口。实际地址以命令行窗口输出为准。

常用环境变量：

```powershell
$env:EFMD_PORT = "8787"
$env:EFMD_LIBRARY = "D:\Media"
npm start
```

### 2.7 Windows 端停止服务

- 关闭启动时弹出的命令行窗口。
- 或在命令行窗口按 `Ctrl+C`。

它不是 Windows 服务，不会开机自动启动。

---

## 3. EFMD-Archive.apk 客户端

安装包：[`EFMD-Archive.apk`](dist/EFMD-Archive.apk)

### 3.1 它是客户端

Archive **不包含媒体库**，也不启动 Node 服务。

它只负责：

- 连接 EFMD 服务端
- 浏览媒体
- 播放音乐
- 上传和下载文件
- 登录
- 显示服务端页面

它不会读取手机里的 `/sdcard/EFMD/library`，除非它连接的就是本机 Server APK。

### 3.2 自动发现

1. 确认 Windows 服务端或 Server APK 正在运行。
2. 手机和服务器在同一个 Wi-Fi。
3. 打开 Archive。
4. 等待“正在搜索同一 Wi-Fi 下的服务器”。
5. 列表中点击 **连接**。

自动发现使用：

```text
UDP 45888
EFMD_DISCOVER_V1
```

### 3.3 手动连接

在连接页“服务器地址 / URL”输入：

```text
192.168.5.80:8787
```

或完整 URL：

```text
http://192.168.5.80:8787
https://efmd.example.com
```

HTTP 默认端口 **8787**；HTTPS 默认 **443**。

### 3.4 登录

如果服务端启用了登录：

1. 连接后出现登录页。
2. 输入 admin 创建的用户名和密码。
3. 登录成功后才能浏览和操作。

角色不同，权限不同：

- `viewer`：只读
- `editor`：可上传、移动、删除
- `admin`：全部权限

### 3.5 上传和下载

连接 Windows 时：

- 图片/音频/LRC → Windows 媒体库
- 其他文件 → Windows 共享区

连接 Server APK 时：

- 图片/音频/LRC → `/sdcard/EFMD/library`
- 其他文件 → `/sdcard/EFMD/files`

Archive 本身不决定保存位置，位置由所连接的服务端决定。

### 3.6 HTTPS 与证书警告

Archive 支持：

- `http://`
- `https://`
- 域名
- 端口
- 路径和查询串

连接非内网 HTTP 地址时会提示明文风险。

HTTPS 证书异常时会单独弹窗：

- 证书已过期
- 证书尚未生效
- 域名不匹配
- 自签名 / CA 不受信任
- 证书格式无效

默认取消；只有明确点“仍然继续”才会放行。

---

## 4. EFMD-Server.apk 独立服务端

安装包：[`EFMD-Server.apk`](dist/EFMD-Server.apk)

### 4.1 它包含什么

Server APK 内置：

- Node.js 18
- EFMD server
- 浏览器界面
- 文件管理
- MIDI 可视化
- 音频转换
- 登录/权限/限速
- 本机配置服务
- 可选的三维终端

不需要 Termux，也不需要电脑。

### 4.2 首次启动

1. 安装 APK。
2. 打开 **EFMD Server**。
3. 允许“所有文件访问权限”。
4. App 启动前台服务。
5. 自动打开自己的 WebView：

```text
http://127.0.0.1:8787/
```

### 4.3 放媒体

手机存储路径：

```text
/sdcard/EFMD/library
```

共享文件路径：

```text
/sdcard/EFMD/files
```

可以通过以下方式放入：

- USB / MTP 从电脑复制
- 手机文件管理器
- 网页文件页上传
- Archive 客户端上传

### 4.4 局域网访问

查看手机 Wi-Fi IP，例如：

```text
192.168.5.35
```

其他设备浏览器打开：

```text
http://192.168.5.35:8787/
```

Archive 客户端也可以自动发现它。

### 4.5 本机配置

Server APK 的管理配置页：

```text
http://127.0.0.1:8788/
```

只能在手机本机访问。

如果要在电脑上打开：

```powershell
adb forward tcp:8788 tcp:8788
```

然后电脑浏览器：

```text
http://127.0.0.1:8788/
```

### 4.6 停止服务

- 点通知里的 **Stop**。
- 或在系统设置中强制停止 App。

切到后台后，前台服务会继续运行。

### 4.7 息屏播放与锁屏歌曲信息

- 两个安卓 APK（`EFMD-Archive.apk` 与 `EFMD-Server.apk`）在播放音乐时都会启动原生 `PlaybackService`（`mediaPlayback` 前台服务）。
- 锁屏、通知栏媒体卡片与蓝牙耳机/媒体按键显示当前歌曲标题、作者、专辑、封面，并可播放/暂停、上一首/下一首、拖动进度；操作会回传到网页播放器。
- 播放中持有 `PARTIAL_WAKE_LOCK`（`efmd:playback`）和 `WifiLock`，息屏后继续播放；暂停时自动释放省电，停止播放器或滑掉任务会移除通知与保活锁。
- Android 14+ 的本地服务通知改用 `specialUse` 前台类型，避免 Android 15 对 `dataSync` 的 6 小时超时。完整实现与验证记录见 [`docs/ANDROID-KEEPALIVE.md`](docs/ANDROID-KEEPALIVE.md)。

### 4.8 Server APK 的限制

- 仅 arm64。
- 约 100 MB。
- 没有 `sharp`，缩略图/封面回退到原图。
- 需要“所有文件访问权限”。
- 内置的是手机服务，不适合作为多用户公网服务器。
- 公网暴露前必须启用登录并加 HTTPS/反代认证。

---

## 5. 选择哪种组合

### 方案 1：电脑当服务器 + 手机当客户端

安装：

- Windows：`EFMD-Setup.exe`
- 手机：`EFMD-Archive.apk`

手机连接电脑的 `IP:8787`。

这是最常用、最稳定的方式。

### 方案 2：手机独立当服务器

只安装：

- 手机：`EFMD-Server.apk`

手机自己的 WebView、其他设备浏览器、Archive 都能访问。

### 方案 3：手机 Server + 平板/另一台手机客户端

- 手机 A：`EFMD-Server.apk`
- 手机 B / 平板：`EFMD-Archive.apk`

B 自动发现 A，或手动输入 A 的 `IP:8787`。

### 方案 4：两个 APK 装在同一台手机

可以，包名不同：

- **EFMD Server**：启动服务端
- **EFMD Archive**：连接 Windows 或其他服务器

两者用途不同，不要混淆。

### IPv6 / 双栈访问

服务默认监听 `::`（IPv4 + IPv6 双栈）；IPv6 不可用时自动回退 `0.0.0.0`。浏览器和安卓客户端手动输入 IPv6 地址时用方括号形式，例如 `http://[fd00::1]:8787`；链路本地地址还需 zone id，如 `http://[fe80::1234%25wlan0]:8787`。连接页会列出 IPv4 / IPv6 地址并标注 `IPv6`；**由网卡 MAC 推导的 EUI-64 IPv6（接口标识含 `ff:fe`）不会显示 / 返回**，只显示隐私扩展随机地址或 ULA。发现协议 UDP 45888 也同时监听 IPv4 与 IPv6。旧配置里若写死了 `"host": "0.0.0.0"`，改成 `"::"` 即可开启双栈。详见 [`docs/IPV6.md`](docs/IPV6.md)。

---

## 6. 登录、权限与配置

### 6.1 默认关闭登录

EFMD 默认**不启用登录**，避免升级后把原来的局域网访问锁死。

公网/内网穿透前，必须：

1. 在服务器本机打开配置页。
2. 创建至少一个 admin。
3. 启用登录。
4. 重新连接客户端。

Windows：

```text
http://127.0.0.1:8788/
```

Server APK：

```text
手机浏览器 http://127.0.0.1:8788/
```

### 6.2 角色

| 角色 | 权限 |
|---|---|
| `viewer` | 浏览、搜索、播放、下载 |
| `editor` | viewer + 上传、移动、删除、重扫 |
| `admin` | editor + 用户/限速配置 |

### 6.3 限速默认值

- 普通请求：每 IP 60 秒 300 次
- 登录：每 IP 5 分钟 10 次

超过限制返回 `429`。

### 6.4 密码和会话

- 密码保存为 scrypt 哈希。
- 会话使用 HttpOnly Cookie。
- 默认有效期 168 小时。
- 重启服务后需要重新登录。
- 最后一个管理员不能删除或降级。

---

## 7. 常见问题

### 手机搜不到服务器

依次检查：

1. 服务端窗口是否还开着。
2. 手机和电脑是否在同一个 Wi-Fi。
3. 路由器是否开启“访客网络”或“AP 隔离”。
4. Windows 防火墙是否放行 TCP 8787 和 UDP 45888。
5. 直接手动输入 `电脑IP:8787`。

### 手机能打开网页，但 Archive 搜不到

手动连接即可。UDP 广播被部分路由器/系统限制很常见。

### Server APK 显示 0 个文件夹

检查：

- 是否授予“所有文件访问权限”。
- `/sdcard/EFMD/library` 是否存在并有文件。
- 点“重新扫描媒体库”。

### 页面要求登录

服务端已启用登录。

- 使用 admin 创建的用户登录。
- 忘记密码：在服务端本机配置页重置。

### 上传/删除按钮没反应

当前账号可能是 `viewer` 只读角色。用 `editor` 或 `admin` 登录。

### APK 安装失败

- 允许“安装未知来源应用”。
- Server APK 只支持 arm64。
- MIUI 拦截 ADB 安装时，把 APK 放到手机 `Download/` 手动点安装。

### 打不开 8787

Windows 服务窗口已关闭、端口被占用，或防火墙未放行。

服务可能自动切换到 8788–8797，查看窗口里的实际地址。

### HTTPS 证书报错

- 检查域名是否匹配。
- 检查证书是否过期。
- 自签名证书只应在自己的可信网络继续。
- 公网隧道建议使用 Caddy/Nginx 自动证书。

---

## 8. 默认端口与目录

| 项目 | 默认值 |
|---|---|
| HTTP | `8787` |
| 管理配置 | `127.0.0.1:8788` |
| UDP 发现 | `45888` |
| Windows 安装目录 | `%LOCALAPPDATA%\EFMD` |
| Windows 媒体库 | `%LOCALAPPDATA%\EFMD\library` |
| 源码媒体库 | `<项目目录>\library` |
| Android 媒体库 | `/sdcard/EFMD/library` |
| Android 共享区 | `/sdcard/EFMD/files` |
| Windows 共享区 | 安装版 `app\shared`，源码版 `shared` |
| 登录配置 | `security.json` |

---

## 9. 安全提醒

- 默认没有登录保护，只适合可信内网。
- 暴露到公网前必须启用登录，并建议加反向代理认证。
- 没有内置证书生成器；HTTPS 需要自备证书或使用 Caddy/Nginx。
- 登录、上传、删除、文件管理都会通过服务端权限检查。
- 不要把 `security.json`、`config.json` 和个人 `library/` 提交到公开仓库。
- 内网穿透时建议：
  - Cloudflare Access
  - Tailscale
  - Nginx Basic Auth
  - Caddy Basic Auth
  - 只允许自己的 IP

---

## 快速开始

### 只想在电脑上看

```text
安装 EFMD-Setup.exe
打开桌面快捷方式
浏览器访问 http://127.0.0.1:8787/
```

### 手机看电脑媒体

```text
电脑运行 EFMD-Setup.exe
手机安装 EFMD-Archive.apk
同一 Wi-Fi
手机打开 Archive，连接 电脑IP:8787
```

### 手机独立服务器

```text
安装 EFMD-Server.apk
允许所有文件访问权限
把媒体放到 /sdcard/EFMD/library
打开 App
其他设备访问 http://手机IP:8787/
```


## 三维终端 RhineLab（原 v3）

终端入口：`/rhinelab/`（旧的 `/v3/` 会自动跳转过来）。

- **专辑式详情**：音乐详情页按唱片档案排版——左侧封面卡（无封面时显示“待上架”占位），右侧元数据（发行年份、歌手、归档、曲目数、格式、大小、专辑、时长）、细长播放器、歌单、专辑介绍、歌词、笔记、访问日志。
- **图片也是封面式**：图像在左侧同一张画框卡里显示，右侧给格式、尺寸、大小、归档时间、文件夹与笔记状态。
- **笔记**：每个媒体都能写笔记，自动保存到服务端 `data/notes.json`；列表版（图片查看器、正在播放面板）和终端共用同一份笔记。
- **夜间模式**：右上角 `◐ DAY / NIGHT` 切换，偏好保存在本机浏览器，三维场景会一起压暗。
- **360° 档案模型**：详情页左下角的“查看档案模型”会打开原版 RhineLab 的模型查看器（拆解 / 一键重组）。
- **视频上传**：文件夹页的“上传文件”与文件页都接受视频（mp4 / webm / mov / m4v / mkv / avi 等），会直接归档进媒体库并自动抽封面。
- **音频频谱**：终端音频详情页在播放条上方实时显示频谱，`系统设置 → AUDIO VISUALIZER` 可关闭；列表版频谱铺满整个播放栏（反色），歌词弹窗里另有一条；柱条 / 波形两种样式、灵敏度 0.4×–2.4× 均可调，点「谱」弹出面板随时调整（不必先打开歌词），开关对两处同时生效。
- **文件夹笔记**：每个文件夹都能写笔记（文件夹页顶部的 FOLDER NOTES 区块），列表版文件夹行会标记“笔”，终端详情页也会在信息/介绍页展示该文件夹的笔记。
- **视频**：支持 mp4 / webm / mov / m4v / mkv / avi 等格式；服务端用 ffmpeg 抽封面帧做海报（缓存到 `.cache/posters`）。列表版有视频区块和播放弹窗；终端里点“播放视频”会把档案回正、淡入成居中播放窗口（Esc / CLOSE 收回）。


## 接口与扩展

- `GET /api/version`、`/api/stats`、`/api/items`、`/api/openapi.json` 都已可用；完整说明见 `docs/API.md`。
- 扩展放在 `extensions/`，启动时自动加载，路由前缀 `/api/ext/<id>`；示例见 `extensions/example-metadata.mjs`，说明见 `docs/EXTENSIONS.md`。


## 内置内核客户端（旧设备）

- `dist/EFMD-Gecko.apk`：GeckoView 146（Firefox 内核）客户端，存档页不依赖系统 WebView，约 88MB，arm64，Android 8.0+。
- 适合华为等 WebView 版本低、页面白屏或样式崩的设备；连接页可勾选“桌面视图”以获得完整的三维终端。
- 发现页是本地 WebView HTML（1.1.0 起），与网页端同一套版式；Android 12+ 会读取系统莫奈色，浅色/深色、三色条、按钮和状态栏一起适配，不支持时回退默认纸感配色。
- 功能：局域网发现、手动连接、最近连接、上传（系统文件选择器）、下载（DownloadManager）、音频/视频播放、全屏视频。
- 构建与实测记录见 `docs/GECKO-CLIENT.md`。


## 插件

- 导航栏「插件」下拉列出所有声明了 UI 的插件；内置的 `sd-webui` 打开「AI 生成」面板（文生图 / 图生图 / 放大，可直接归档进媒体库）。
- 内置「图片堆栈」：在图片文件夹里打开，勾选多张（不限张数）做平均值降噪 / 中值去杂物 / 最大值光绘 / 景深合成，结果直接存回媒体库，见 `docs/IMAGE-STACK.md`。
- 「图片编辑」插件：从 **插件 → 图片编辑** 打开；浏览器 Canvas 裁剪（拖动取景框）、旋转 / 翻转、10 项调色、8 个预设、最大边 / JPEG·PNG·WebP / 质量设置，保存文件夹 + 文件名另存进媒体库，不覆盖原图；也可直接下载，说明见 `docs/IMAGE-EDITOR.md`。图片查看器右上角的「图片编辑」「AI 重绘」按钮已按需求移除。
- 「AI 对话」插件：从 **插件 → AI 对话** 打开；右侧选择服务商预设并填 API Key（OpenAI / Anthropic 标准），可改 Base URL、模型、系统提示词、Temperature、上下文条数，以及每分钟 / 每小时限流。输入框左侧「附件」可上传图片、PDF、文本 / 代码与其他任意文件（每轮最多 8 个、单个 20MB，可拖入或粘贴）；图片、PDF 与文本会送入模型，其他二进制可让 Agent 保存。可开启文件管理 Agent：查看媒体库概况、列目录、搜索、读取文本；在共享区写文本、建文件夹、移动、删除（默认关闭）；把共享区媒体导入媒体库；也能把上传的附件保存到媒体库 / 共享区。说明见 `docs/AI-CHAT.md`。
- 内置「网易云音乐」：搜索、试听（可停止）、下载到媒体库（ID3 + `.lrc`）；后台填 `MUSIC_U` 可用账号权限下载 VIP/高音质，见 `docs/NETEASE.md`。
- 本机后台 `http://127.0.0.1:8788` → 「插件」：上传安装 `.mjs`、启用/停用、删除、以及按插件声明的字段编辑配置（写回 `config.json`，保存即生效）。
- 开发说明见 `docs/PLUGINS.md`，模块 API 见 `docs/EXTENSIONS.md`。


## 主题

- 导航「主题」(`/themes`)：上传 / 拖入 `.efmdtheme`（zip）主题包，一键启用、导出、删除、恢复默认；示例源有「下江小春 · 天穹」、「晴夏 · 潮汐」（用户提供的夏日插画）、极限示例「星环终端 · ORBITAL LINK」（Canvas 星轨 / HUD / API 遥测 / 霓虹控制台）与 Rate UI 移植「RATE UI · 流光档案」（模糊光场 / 超大时钟 / 白色媒体卡 / NOW·INDEX·FILES 状态面板 / 真实播放进度联动）。**示例主题不打包进 APK / Setup**，安装版请在主题页手动导入对应的 `.efmdtheme`。主题上限与边界见 `docs/THEME-LIMITS.md`，Rate UI 逆向与移植说明见 `docs/RATE-UI.md`。
- 主题包可替换：配色 tokens（含暗色）、字体、背景（图/视频/遮罩/模糊）、导航位置（top/left/rail/bottom/floating）、歌词样式（classic/cinema/karaoke/poster/minimal）、播放器与频谱、视频样式、圆角与毛玻璃，以及自定义 CSS/JS。
- 「入口与性能」：可用 JSON 编辑当前主题 / 默认主题的 `navigation.entries`（改名、排序、隐藏、分组），保存后桌面侧栏与手机底栏一起生效；「恢复主题定义」回到主题包自带入口。默认把「莱茵生命终端」「连接」「主题」收进「其他」，手机底栏只留 5 格。
- 「关闭主题特效」：停用主题自定义 JS、视频背景、毛玻璃 / 模糊、过渡与循环动画，保留静态配色和背景；适合安卓 WebView。设置保存在当前浏览器，`prefers-reduced-motion` 自动生效。
- 恢复原装：主题页「恢复默认主题」始终可见；如果主题把页面弄坏，直接打开 `/?theme=default` 即可强制恢复原装 Endfield 主题。
- 网页左上角的 EFMD 品牌图标已换成与 Android 应用相同的字母应用图标（同时用于 favicon / PWA 图标）；各主题的圆角与光环装饰继续生效。
- 主题编辑器（`/themes/editor`）：在主题页右上角点「打开主题编辑器」新建主题，或在已安装主题卡片点「编辑」。左侧改配色 / 背景图 / 封面 / 字体上传 / 布局 / 歌词 / 频谱 / 视频 / 导航 JSON / 自定义 CSS·JS，右侧实时预览（桌面 1440 / 手机 390，首页 / 播放器 / 正在播放，夜间预览）。可仅保存、保存并启用、导出 `.efmdtheme`；素材支持 png/jpeg/webp/gif/svg/avif 图片与 woff2/woff/ttf/otf 字体，单个素材上限 20MB。修改 ID 保存为副本时会自动改写 CSS/JS 里的旧 `data-ef-theme` 选择器。
- 播放器修复：竖屏音乐播放条不再被左侧栏偏移挤窄；正在播放弹窗的封面 / 标题 / 笔记区在手机上正常排布。横屏短视口下弹窗内容自适应并独立滚动，频谱使用高对比 `--ef-viz-accent`。
- 插件通过 CSS 变量与 `EFMDTheme.colors()` 读取主题色；格式与 API 见 `docs/THEMES.md`，示例源在 `themes-samples/koharu-sky/`，`node scripts/build-theme.mjs koharu-sky` 重新打包。
