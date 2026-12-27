# 安卓客户端：息屏/后台保活与歌曲信息联动

适用于两个 WebView 客户端：

- `EFMD-Archive.apk`（源码在 `android/`，连接局域网/远程服务器）
- `EFMD-Server.apk`（源码在 `android-server/`，内置 Node 服务与本机 Web 页面）

两者共用同一套原生 `PlaybackService`（包名不同，逻辑一致）和网页端媒体桥。

## 1. 网页端 → 原生：歌曲信息同步

`public/app.js` 在检测到原生桥（`window.EFMD_NATIVE.updateMediaState` 或 `window.EFMD.updateMediaState`）时启用：

- 播放、暂停、切歌、加载元数据、`seeked` 以及每秒节流的 `timeupdate` 会调用 `syncNativeMedia()`，把以下字段序列化后交给原生：
  `id`、`title`、`artist`、`album`、`artUrl`（绝对地址）、`durationMs`、`positionMs`、`playing`、`index`、`count`。
- 关闭播放器（`stopPlayer`）调用 `mediaStop()`，原生会立即撤销通知、MediaSession 和 WakeLock。
- 原生侧与本机 WebView 的 `navigator.mediaSession` 互斥：APK 中由原生 `MediaSession` 统一对外，浏览器（含 GeckoView 客户端）继续使用网页标准 `mediaSession`，不会出现双会话。
- 页面重新加载时 `wirePlayer()` 会先清理上一次遗留的播放通知。

原生桥方法：

| 方向 | 方法 | 说明 |
| --- | --- | --- |
| JS → Java | `EFMD_NATIVE.updateMediaState(json)` / `EFMD.updateMediaState(json)` | 更新歌曲信息、播放状态与进度 |
| JS → Java | `EFMD_NATIVE.mediaStop()` / `EFMD.mediaStop()` | 停止播放会话并释放资源 |
| Java → JS | `window.EFMDMedia.command('play'\|'pause'\|'toggle'\|'next'\|'prev'\|'seek'\|'stop', value)` | 通知栏、锁屏、耳机/蓝牙按键回传控制 |

`seek` 的 `value` 为秒；`EFMDMedia.sync()` 可主动触发一次全量同步，`EFMDMedia.command()` 返回 `true`。

## 2. 原生 PlaybackService

文件：`android-server/src/com/efmd/server/PlaybackService.java`、`android/src/com/efmd/archive/PlaybackService.java`。

- **前台服务类型**：`mediaPlayback`，Android 14+ 声明 `FOREGROUND_SERVICE_MEDIA_PLAYBACK` 权限；通知渠道 `efmd_playback`（IMPORTANCE_LOW、无声、锁屏公开）。
- **MediaSession**：`EFMDPlayback`，写入标题、作者、专辑、时长、曲目序号/总数、封面 Bitmap；播放状态包含播放/暂停、上一首/下一首、拖动进度、停止等 action。
- **通知栏 / 锁屏**：MediaStyle 通知显示封面、标题、作者、专辑，提供上一首 / 播放暂停 / 下一首 / 停止；Android 11+ 的系统媒体卡片直接读取 MediaSession。
- **保活锁**：仅在 `playing=true` 时持有：
  - `PARTIAL_WAKE_LOCK`（tag `efmd:playback`）—— 息屏后保持 CPU 与 WebView 音频线程运行；
  - `WifiLock`（Android 10+ 用 `WIFI_MODE_FULL_LOW_LATENCY`，更早用 `WIFI_MODE_FULL_HIGH_PERF`）—— 息屏时保持 Wi-Fi 连接，Archive 客户端远程拉流不断流。
  - 暂停时立即释放锁，避免后台待机耗电；通知保留暂停态，可直接继续播放。
- **封面**：原生线程从 `artUrl` 下载并解码（4 MB 上限、2.5s/4s 超时），加载完成后刷新 MediaSession 与通知大图；失败时保留文字信息。
- **生命周期**：
  - 播放中按 Home/息屏：服务保持前台，WebView 不暂停（Archive 客户端仅在 `PlaybackService.isSessionActive()` 为 false 时才调用 `webView.onPause()`）。
  - 用户从最近任务滑掉 App：`onTaskRemoved()` 停止服务并清掉通知。
  - Archive 客户端 `onDestroy()` 会调用 `mediaStop()`，避免 Activity 销毁后留下僵尸通知。
  - 暂停时 Android 可能回收服务；重新播放时由网页桥再次启动。

## 3. 服务端保活（Server APK）

`ServerService`（内置 Node HTTP 服务）在 Android 14+ 改用 `specialUse` 前台服务类型：

- Manifest 声明 `FOREGROUND_SERVICE_SPECIAL_USE` 与 `PROPERTY_SPECIAL_USE_FGS_SUBTYPE`（`Local media archive HTTP server on 127.0.0.1:8787`），清单类型为 `dataSync|specialUse`。
- `Build.VERSION.SDK_INT >= 34` 时以 `FOREGROUND_SERVICE_TYPE_SPECIAL_USE` 调用 `startForeground`；API 29–33 仍用 `dataSync`，更低版本使用无类型。
- 目的：Android 15（targetSdk 35）对 `dataSync` 前台服务有 6 小时/24 小时超时限制，本地媒体服务需要全天可访问，`specialUse` 不受该超时影响。

## 4. 构建

```powershell
npm run apk          # EFMD-Archive.apk（自动递归编译 android/src 下全部 Java）
npm run server-apk   # EFMD-Server.apk（已把 PlaybackService.java 加入编译列表）
```

两个 Kotlin/Java 依赖都只用 Android Framework API（无 AndroidX）。可选环境变量：

- `EFMD_TOOLS_DIR`：指定包含 `jdk/` 与 `android-sdk/` 的工具链根目录（默认 `./tools`）。
- `ESBUILD_BINARY_PATH`：`server-apk` 打包 Node bundle 时指定 esbuild 可执行文件。

## 5. MuMu 模拟器验证记录（Android 15 / arm64 转译）

验证环境：MuMu 模拟器 Android 15，900×1600，`com.efmd.server` 与 `com.efmd.archive` 均安装调试签名包。

| 项目 | 结果 |
| --- | --- |
| Server APK 启动 | 内置 Node 正常启动，`/sdcard/EFMD/library` 1 个音乐文件夹 3 首曲目可播 |
| `ServerService` | `foregroundId=1818 types=0x40000000`（`SPECIAL_USE`），无 dataSync 超时类型 |
| `PlaybackService` | `foregroundId=1819 types=0x00000002`（`MEDIA_PLAYBACK`），通知 4 个 action、`vis=PUBLIC` |
| MediaSession | `state=PLAYING`，元数据 `无人值守, 观测站, 夜间频段`；封面为 72×72 Bitmap 大图 |
| 锁与保活 | 播放中 `PARTIAL_WAKE_LOCK 'efmd:playback'` 与 `WifiLock{efmd:playback}` 持有；暂停后 WakeLock 记录 `REL` |
| 媒体按键联动 | `input keyevent 85` 暂停：状态变 `PAUSED`、唤醒锁释放、网页暂停；`87` 下一首：切换为 `远岸` 并重新播放、重新持锁 |
| 息屏播放 | 播放中 `keyevent 26` 息屏 22 秒，MediaSession 状态持续 `PLAYING`，进度从 11.4s 走到 33.7s，亮屏后网页进度 0:39 |
| 通知栏 / 媒体卡片 | 显示封面、标题 `远岸`、作者 `观测站`、上一首/暂停/下一首与进度 |
| Archive 客户端 | 发现并连接 `127.0.0.1:8787`，播放 `无人值守` 后按 Home 进入后台，状态保持 `PLAYING`，唤醒锁由 `com.efmd.archive` 持有，媒体卡片显示 `无人值守` |

截图：`docs/screens/keep-05-playing.png`、`keep-08-after-screenoff.png`、`keep-09-shade.png`、`keep-12-archive-playing.png`、`keep-14-archive-shade.png`。

## 6. 边界与说明

- 音频本体仍在 WebView 的 `<audio>` 中解码；原生服务负责保活、系统媒体会话和远程控制，不改变音频数据通路。
- 系统“强行停止”应用或厂商省电策略仍可能终止进程；需要长期后台播放时，请在系统设置中允许 EFMD 后台运行/不限制电量。
- `EFMD-Gecko.apk`（GeckoView 客户端）本次未接入该原生桥，仍使用 GeckoView 自身媒体行为；本次改动集中在两个 WebView 客户端。
