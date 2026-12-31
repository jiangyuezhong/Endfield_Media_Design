# EFMD 声景档案 · Wallpaper Engine 网页壁纸

从 EFMD 媒体库获取音频、歌词与封面，在桌面后台自动播放并生成 EFMD 纸墨风格的音乐壁纸。当前主题配色会随 EFMD 一起生效：有封面时取封面强调色，没有封面时取 EFMD 当前主题色。

- 入口：`index.html`（`project.json` 为 Wallpaper Engine 项目描述，`preview.jpg` 为预览图）
- 数据源：EFMD `GET /api/library`、`/api/collections/:id`、`/api/lyrics/:id`、`/api/art/:id`、`/media/:id`、`/api/theme/active`
- 无构建步骤、无外链；字体、许可文件、等高线图与图标均在 `assets/` 内
- 设计语言：纸墨底色、单一强调色、宽体 Saira 英文 + 粗体 MiSans 中文、细线分区、等高线、真实编号/日期/曲目计数；不再使用模糊封面背景、柔光、粒子
- `/api/theme/active` 需要 EFMD 1.3.0+；旧服务端自动回退默认 EFMD 琥珀配色

## 使用

1. 启动 EFMD 服务（默认 `http://127.0.0.1:8787`）。
2. 将本文件夹复制到 Wallpaper Engine 的 `projects/myprojects/` 下，重启 Wallpaper Engine 后在「已安装」中选择 **EFMD 声景档案**。
3. 在右侧属性中设置 EFMD 服务地址、音乐文件夹、音量、频谱样式、歌词字号等。
4. 若壁纸显示「等待 EFMD 服务」，请确认 EFMD 正在运行且地址正确（手机/其他电脑上的 EFMD 请填 `http://IP:8787`）。

> 当前版本需要 EFMD 关闭登录保护；壁纸读取公开接口与媒体文件。开启登录时主题回退默认配色，媒体重连卡片会提示等待服务。

## 属性

完整属性表与实现说明见仓库 [`docs/WALLPAPER.md`](../../docs/WALLPAPER.md)。

| 属性 | 默认 | 说明 |
| --- | --- | --- |
| EFMD 服务地址 `serverurl` | `http://127.0.0.1:8787` | EFMD 服务根地址 |
| 音乐文件夹 `folder` | 空（全部） | 文件夹名称片段或 ID，如 `观测站`、`demo`、`网易云` |
| 随机播放 `shuffle` | 开 | 关 = 按文件夹/曲目顺序 |
| 播放音量 `volume` | 35 | 壁纸音频音量百分比 |
| 频谱样式 `vizstyle` | `bars` | `bars` 柱条 / `wave` 波形 |
| 从封面提取强调色 `tintfromcover` | 开 | 有封面时优先使用封面色 |
| 无封面时跟随 EFMD 当前主题色 `followtheme` | 开 | 没封面/封面无彩色时取当前主题的 `--ef-signal` |
| 离线备用强调色 `accent` | 琥珀 | EFMD 不可达或主题不可用时使用 |
| 显示歌词 / 频谱 / 进度 / 时钟 | 开 | 可分别关闭 |

旧版属性 `particles` / `blur` / `dim` 已随旧版模糊封面背景一起移除，旧配置中的这些字段会被忽略。

## 本地预览

直接用浏览器打开（Edge/Chrome 需要一次手势才能出声）：

```text
index.html?server=http://127.0.0.1:8787&folder=demo&shuffle=0
```

支持 `?server=`、`?folder=`、`?shuffle=0|1`、`?volume=`、`?vizstyle=bars|wave`、`?tintfromcover=0`、`?followtheme=0`、`?showviz=0`、`?ensemble=0`（关闭合奏同步）、`?newyear=burst|0`（预览/关闭跨年彩蛋）调试参数；方向键切歌、空格暂停（合奏同步中忽略）。

在仓库根目录可用 `node scripts/make-wallpaper-preview.mjs` 重新生成 `preview.jpg` 并跑一遍主题色/封面色/无封面回退/歌词/布局冒烟测试（需要 EFMD 运行中且存在 `demo`、`04 观测站电台` 示例媒体；无封面曲目从当前媒体库动态寻找）。

## 说明

- 音乐由壁纸自身的 `<audio>` 播放；画框封面、纸墨布局、频谱、歌词同步与播放进度都在壁纸内独立渲染。
- 实时频谱只保留在 Wallpaper：`showviz` 默认开启，`vizstyle` 可选平面柱条或波形；网页端合奏页已不带频谱。
- 合奏同步使用 EFMD 服务端 `/api/ensemble`（SSE + REST）；需要 EFMD 关闭登录保护。
- 跨年彩蛋：12/20 – 12/31 右上角时钟下方显示 `距 2027 · HH:MM:SS` 倒计时，01/01 – 01/05 显示 `2027 新年快乐`；零点自动弹出纸墨风「2027 新年快乐」卡片 14 秒。`?newyear=burst` 可立即预览，`?newyear=0` 关闭；`EFMD_WALLPAPER.newyearBurst(year)` / `.hideNewyearBurst()` 手动控制。
- EFMD 未启动时显示重连卡片并每 5 秒自动重试。
- 字体：Saira（SIL OFL）与 MiSans，许可文本见 `assets/fonts/`。
