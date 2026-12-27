# EFMD 声景档案 · Wallpaper Engine 网页壁纸

从 EFMD 媒体库获取音频、歌词与封面，在桌面后台自动播放并生成沉浸式音乐壁纸。

- 入口：`index.html`（`project.json` 为 Wallpaper Engine 项目描述，`preview.jpg` 为预览图）
- 数据源：EFMD `GET /api/library`、`/api/collections/:id`、`/api/lyrics/:id`、`/api/art/:id`、`/media/:id`
- 无构建步骤、无外链；字体与图标均已放在 `assets/` 内并随附许可文件

## 使用

1. 启动 EFMD 服务（默认 `http://127.0.0.1:8787`）。
2. 将本文件夹复制到 Wallpaper Engine 的 `projects/myprojects/` 下，重启 Wallpaper Engine 后在「已安装」中选择 **EFMD 声景档案 · Acoustic Archive**。
3. 在右侧属性中设置 EFMD 服务地址、音乐文件夹、音量、频谱样式、歌词字号、背景模糊等。
4. 若壁纸显示「等待 EFMD 服务」，请确认 EFMD 正在运行且地址正确（手机/其他电脑上的 EFMD 请填 `http://IP:8787`）。

> 当前版本需要 EFMD 关闭登录保护；壁纸读取公开接口与媒体文件。

## 属性

完整属性表与实现说明见仓库 [`docs/WALLPAPER.md`](../../docs/WALLPAPER.md)。

常用属性：

| 属性 | 默认 | 说明 |
| --- | --- | --- |
| EFMD 服务地址 `serverurl` | `http://127.0.0.1:8787` | EFMD 服务根地址 |
| 音乐文件夹 `folder` | 空（全部） | 文件夹名称片段或 ID，如 `观测站`、`demo`、`网易云` |
| 随机播放 `shuffle` | 开 | 关 = 按文件夹/曲目顺序 |
| 播放音量 `volume` | 35 | 壁纸音频音量百分比 |
| 频谱样式 `vizstyle` | `bars` | `bars` 柱条 / `wave` 波形 |
| 从封面提取强调色 `tintfromcover` | 开 | 关闭时用 `accent` 颜色 |
| 显示歌词 / 频谱 / 进度 / 时钟 | 开 | 可分别关闭 |

## 本地预览

直接用浏览器打开（Edge/Chrome 需要一次手势才能出声）：

```text
index.html?server=http://127.0.0.1:8787&folder=demo&shuffle=0
```

支持 `?server=`、`?folder=`、`?shuffle=0|1`、`?volume=`、`?vizstyle=bars|wave`、`?ensemble=0`（关闭合奏同步）调试参数；方向键切歌、空格暂停（合奏同步中忽略）。

在仓库根目录可用 `node scripts/make-wallpaper-preview.mjs` 重新生成 `preview.jpg` 并跑一遍歌词/布局冒烟测试（需要 EFMD 运行中且存在 `demo` 与 `04 观测站电台` 示例媒体）。

## 说明

- 音乐由壁纸自身的 `<audio>` 播放；封面背景模糊、频谱、歌词同步与播放进度都在壁纸内独立渲染。
- 合奏同步使用 EFMD 服务端 `/api/ensemble`（SSE + REST）；需要 EFMD 关闭登录保护。
- EFMD 未启动时显示重连卡片并每 5 秒自动重试。
- 字体：Saira（SIL OFL）与 MiSans，许可文本见 `assets/fonts/`。
