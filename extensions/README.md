# extensions/（开发目录）

这里是插件源码的**开发目录**，供 `npm start` 本地加载调试；**打包出的 Windows 安装包与安卓服务端 APK 不再内置任何插件**。

可直接分发的单文件插件示例位于仓库根目录 `plugins/`，在后台 `127.0.0.1:8788` → 插件 上传安装即可。

- `sd-webui.mjs`：文生图 / 图生图 / 放大
- `netease-music.mjs`：网易云搜索 / 扫码登录 / 下载（单文件，另含 `lib/netease-crypto.mjs` 源码）
- `image-stack.mjs`：图片堆栈
- `example-metadata.mjs`：最小示例

开发文档：`docs/PLUGINS.md`、`docs/EXTENSIONS.md`。
