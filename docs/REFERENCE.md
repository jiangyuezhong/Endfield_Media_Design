# 视觉来源与取舍

## 工作区里的参考工程

`RhineLabUI_源码与Blender工程_MIT_2026-09-09.zip` 解压后是一个完整的 **Rhine Lab · ANALYSIS OS** 项目：TypeScript + Three.js + Vite，包含三维档案阵列、磨砂盖板、Blender 源工程、启动动效、刻字音效和 40 份虚构档案。它的 README、DESIGN 和截图都被逐项看过。

它是一个**档案终端展示 Demo**，不是媒资库：没有扫描本地文件、缩略图、音频 Range 流、LRC 同步、局域网发现或 Android 客户端。它的三维阵列也不适合承载几百张照片和专辑的长列表。

## 借用的部分

- **MiSans 字体**：`public/fonts/MiSans-*.woff2` 来自参考工程，原文件未修改；许可见 `public/fonts/MiSans-license.pdf` 与 `NOTICE.txt`。中文标题、正文都改用它，拉丁字仍用 Saira。
- **档案盒模型**：`/v3` 使用 `v3/public/assets/archive-cassette.glb`，源文件来自参考工程；MIT 许可随文件放在 `v3/LICENSE`。场景、相机、灯光、标签和媒体数据绑定直接沿用并改造参考工程的 Three.js 源码。
- **视觉原则**：暖灰纸、黑墨、单一琥珀信号色、超大编号、细线分区、中英成对标题、克制的机械动效。这些原则与 `endfield-ui` 的规则一致。
- **档案语气**：文件夹编号、真实日期与计数、`//` 眉标、切角操作块。

## 第三版：直接改造原工程

`/v3/` 不是重写，而是把 `ref/RhineLabUI` 的源码复制到 `v3/` 后改造：

- 保留 `boot.ts`、`boot-motion.ts`、`scene.ts`、`archive-loop.ts`、`main.ts` 的启动序列、三维档案阵列、相机运动、搜索、收藏、设置和详情结构。
- `v3/src/data.ts` 不再导入 `content/archives.json`，改为读取 `/api/library` 与 `/api/collections/:id`，把真实文件夹映射为列、媒体映射为档案盒。
- `brand.ts`、`boot-motion.ts`、`main.ts` 里的 RHINE LAB 品牌文字换成 EFMD；`archive-cassette.glb`、MiSans 和原工程音效保留，MIT 许可放在 `v3/LICENSE`。
- 详情页保留原有阅读版式，右侧接入真实图像预览、`<audio>` 播放器、文件字段和同名 LRC；原档案文本、X-001 编号和 `archive-assembly.glb` 不进入页面。
- 原项目按 1920×1080 构图；竖屏手机显示 EFMD 文件夹/列表版入口，避免把终端压成一条。

## 没有搬用的部分

- 列表版没有使用 `archive-assembly.glb`、参考工程的 Three.js 场景/启动时间轴、Blender 工程或任何档案文本。
- 列表版没有使用参考工程里的音效和配乐；`/v3` 因为保留原工程的 `TerminalAudio`，继续使用其音效资源。
- 列表版的排布、查看器、播放器和 APK 连接页都是按照媒资库的真实结构重新做的；`/v3` 则保留参考工程的版式。

`/v3` 把每个媒体文件作为一个档案盒；文件夹是列，详情页直接看原图或播放音乐。
