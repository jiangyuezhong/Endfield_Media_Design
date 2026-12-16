# EFMD Gecko 客户端（内置高版本内核）

`EFMD-Gecko.apk` 是一个独立的 Android 客户端，存档页面由 **GeckoView 146（Firefox 内核）** 渲染，不依赖系统的 Android System WebView，所以在旧 ROM / 旧 WebView 的设备上也能完整运行列表版与 RhineLab 三维终端。

发现页（连接页）从 1.1.0 起改为 **本地 WebView + HTML/CSS**，与网页端/普通 APK 使用同一套版式；WebView 只承载这个本地页面，选择服务器后立即切到 GeckoView 加载存档，不参与存档页渲染。

- 包名：`com.efmd.gecko`（可与原 `com.efmd.archive` 共存）
- 架构：`arm64-v8a`；最低 Android 8.0（API 26，GeckoView 146 的硬性要求）
- 体积：约 88 MB
- 签名：与原客户端相同的开发密钥（`android/debug.keystore`）
- 当前版本：`1.1.0`（versionCode 2）

## 功能

| 能力 | 实现 |
| --- | --- |
| 发现页 | 本地 `assets/discovery.html` 由 WebView 打开，支持扫描进度、找到的服务器、最近连接、手动地址；点击服务器后切换到 GeckoView |
| 局域网发现 | 每次打开都向 UDP 45888 广播 `EFMD_DISCOVER_V1`，按回复 JSON 的 `port` 与源 IP 生成地址；服务器 IP 变化后重启服务即可 |
| 莫奈取色 | Android 12+ 读取 `system_accent1/2/3`、`system_neutral1/2` 的 Material You 色板，发现页的纸张、墨色、分隔线、三色条、按钮与系统状态栏会跟随系统；支持浅色/深色。API < 31 或厂商未实现时自动回退琥珀色纸感设计 |
| 手动连接 | 输入 `http://IP:8787`，记住上次地址与最近服务器 |
| 桌面视图 | 勾选“桌面视图”后使用桌面 UA + 桌面视口，RhineLab 三维终端按 1920×1080 布局；横屏平板推荐勾选 |
| 文件上传 | `PromptDelegate.onFilePrompt` → 系统 DocumentsUI 选择器（支持多选） |
| 下载 | `ContentDelegate.onExternalResponse` → 系统 DownloadManager，存入下载目录 |
| 视频 | 页面内 `<video>` 播放，`onFullScreen` 进入沉浸全屏 |
| 外部链接 | 非服务器域名的 http(s) 跳系统浏览器，其余同源放行 |
| 返回键 | 视频全屏 → 退出全屏；可后退 → 页面后退；否则回到连接页 |

## 构建

工程在 `android-gecko/`（Gradle 8.11.1 + AGP 8.9.1 + JDK 17，`tools/` 内自带）。发现页在 `android-gecko/app/src/main/assets/`，字体同为本地 `Saira.ttf`，不依赖网络。

```bash
# 1) GeckoView 不在 Maven Central / 阿里云镜像上，mozilla maven 对 JVM 的 TLS 握手不稳定，
#    因此把两个 AAR + POM 放进本地仓库 android-gecko/.repo/
#    org/mozilla/geckoview/geckoview-arm64-v8a/146.0.20251217121356/
#    org/mozilla/geckoview/geckoview-exoplayer2/146.0.20251217121356/
# 2) 构建
cd android-gecko
JAVA_HOME=D:/efmd/tools/jdk/jdk-17.0.21+9 ../tools/gradle-8.11.1/bin/gradle assembleRelease --no-daemon
# 3) 产物
#    app/build/outputs/apk/release/app-release.apk  →  dist/EFMD-Gecko.apk
```

依赖拉取走阿里云镜像（google / public）+ 本地 `.repo`；SDK 需要 `platforms;android-36` 与 `build-tools;36.0.0`（AGP 8.9 + GeckoView 依赖的 androidx.core 1.17 要求）。

## 已在华为平板（BTK-W00，Android 12，1440×2200）实测

- 1.1.0 发现页由系统 WebView 加载本地 HTML；冷启动扫描、找到 `192.168.5.80:8787`、点击连接后切到 GeckoView 打开首页，返回键回到发现页，均正常
- Android 12 莫奈浅色/深色：页面纸张、墨色、分隔线、三色条、连接按钮和系统状态栏一起换色；`cmd uimode night yes/no` 切换后无需重启
- 列表版首页 / 文件夹页 / 歌词弹窗 / 底部播放器 + 反色频谱
- 音乐播放（AAudio `state:started`）、视频弹窗播放（首帧解码正常）
- RhineLab：启动画面 → 三维档案架 → 详情页频谱；`ENTER SYSTEM` 可跳过开场
- 上传按钮唤起系统文件选择器
- 局域网发现列出两台服务（192.168.5.35 / .80）；每次冷启动都会重新询问，并保留“上次连接”一键直达

![Gecko 发现页（莫奈浅色）](screens/110-gecko-discovery-monet.png)

![Gecko 发现页（莫奈深色）](screens/111-gecko-discovery-dark.png)

![Gecko 内容页](screens/112-gecko-home.png)

## 未覆盖 / 注意

- 只有 `arm64-v8a`，x86 模拟器与 32 位机型不可用。
- 发现页使用系统 WebView；如果 ROM 的 WebView 极旧（Chrome < 60），页面仍可显示但网格间距等细节可能退化。存档页始终由 GeckoView 渲染，不受影响。
- 莫奈取色依赖厂商实现 Android 12+ 动态色资源；华为/荣耀等部分 ROM 会返回固定色或直接回退，此时页面自动保持默认纸感配色。
- 下载使用公开下载目录，Android 10+ 不需要存储权限；9 及以下需要允许写入。
- 若要同时装在小米上作为客户端，直接 `adb install dist/EFMD-Gecko.apk` 即可，与服务端 APK 互不冲突。
