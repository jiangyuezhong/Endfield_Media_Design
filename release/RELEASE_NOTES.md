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
