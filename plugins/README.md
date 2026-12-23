# 插件示例

EFMD 的插件是单个 `.mjs` 文件，**不随安装包内置**。从这里分别下载，按任意一种方式安装：

1. 本机后台 `http://127.0.0.1:8788` → 「插件」→ 填文件名并粘贴代码 / 选择 `.mjs` 文件 → 安装 → 重启服务；
2. 或者手动放进 `extensions/` 目录后重启服务（插件开发见 `docs/PLUGINS.md`）。

| 文件 | 插件 id | 入口 | 说明 |
| --- | --- | --- | --- |
| `sd-webui.mjs` | `sd-webui` | 插件 → AI 生成 | 对接 Stable Diffusion WebUI (A1111) API：文生图 / 图生图 / 放大，结果可归档进媒体库。后台配置 A1111 地址、超时、默认文件夹、Basic 认证。 |
| `netease-music.mjs` | `netease` | 插件 → 网易云音乐 | 搜索、二维码扫码登录（weapi）、试听（可停止）、按音质下载入库（ID3v2.3 标签 + `.lrc` 歌词）。单文件已内置加密与 SVG 二维码生成。 |
| `image-stack.mjs` | `image-stack` | 插件 → 图片堆栈 | 浏览器 Canvas 多图合成：平均值降噪 / 中值去杂物 / 最大值光绘·星轨 / 最小值 / 景深合成，流式内存，适合手机处理高像素连拍。 |
| `image-editor.mjs` | `image-editor` | 插件 → 图片编辑 | 浏览器 Canvas 单张图片编辑：裁剪（拖动取景框）、旋转 / 翻转、缩放、亮度 / 对比度 / 饱和度 / 色温 / 色调 / 色相 / 模糊 / 暗角 / 灰度 / 复古、8 个预设，导出 PNG / JPEG / WebP 并另存进媒体库。图片查看器顶部不再提供快捷入口。 |
| `ai-chat.mjs` | `ai-chat` | 插件 → AI 对话 | OpenAI / Anthropic 标准的多模型对话，13 个服务商预设（OpenAI、Anthropic、DeepSeek、OpenRouter、Gemini、xAI、Qwen、Moonshot、GLM、SiliconFlow、Groq、Ollama、自定义）；本机 API Key、系统提示词、每分钟 / 每小时限流、附件上传（图片 / PDF / 文本 / 其他文件）与文件管理 Agent，详见 `docs/AI-CHAT.md`。 |
| `example-metadata.mjs` | `example-metadata` | 无 UI | 最小示例：`/ping` 与按需生成占位封面 `/cover/:id.svg`。 |

说明：

- 文件都是自包含的 ESM，不依赖项目 `node_modules`，可直接用后台上传。
- 后台「插件」页面可启用 / 停用 / 删除，并按每个插件声明的字段配置（写回 `config.json`，保存立即生效）。
- 插件在主进程内运行，拥有文件与网络权限，只安装可信来源的代码。
- 开发与 API 约定：`docs/PLUGINS.md`、`docs/EXTENSIONS.md`；网易云、图片堆栈、图片编辑细节见 `docs/NETEASE.md`、`docs/IMAGE-STACK.md`、`docs/IMAGE-EDITOR.md`。
