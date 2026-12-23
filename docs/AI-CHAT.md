# AI 对话插件（`ai-chat`）

插件文件：`plugins/ai-chat.mjs`（自包含 ESM，单文件，约 52 KB，无第三方依赖）。  
网页入口：**插件 → AI 对话**（`ui.panel = 'ai-chat'`）。

支持 OpenAI Chat Completions 标准与 Anthropic Messages 标准，内置主要模型服务商预设、API Key 输入、系统提示词、请求限流和一组**范围受限的文件管理 Agent 工具**。聊天记录与界面在 `public/ai-chat.js` / `public/ai-chat.css` 中，和现有 `sd-webui` / `image-editor` 插件面板同一套接入方式。

![AI 对话桌面界面](screens/380-ai-chat.png)

![AI 对话手机界面](screens/381-ai-chat-mobile.png)

![AI 对话附件上传与图片预览](screens/382-ai-chat-attachments.png)

## 1. 安装与使用

1. 打开本机后台 `http://127.0.0.1:8788` →「插件」→ 安装 `plugins/ai-chat.mjs`，或把文件放进 `extensions/ai-chat.mjs`，然后重启 EFMD 服务。
2. 打开 EFMD 网页 → 右上「插件」→ **AI 对话**（手机在底部「Plugins / 插件」）。
3. 在右侧面板选择服务商预设（例如 OpenAI / Anthropic / DeepSeek），填写 API Key，按需改模型或 Base URL，点「保存设置」。
4. 发送消息即可聊天。需要 Agent 时保持「启用工具调用」勾选；可关闭写入、删除权限或增加工具步数限制。

API Key 只写入服务器本机 `config.json` 的 `aiChat.apiKey`，面板的 `GET /settings` / `/bootstrap` 只返回 `hasKey` 与 `••••1234` 尾号，不会把明文 Key 回填到输入框。不要把 `config.json` 提交或公开分享。

## 2. 服务商预设

预设只负责填入 **Base URL、协议建议与常见模型名称**；模型输入框是可编辑的（带 datalist），模型名随服务商更新可直接手改。

| 预设 | 协议 | Base URL | 说明 |
| --- | --- | --- | --- |
| OpenAI | OpenAI | `https://api.openai.com/v1` | `gpt-4.1-mini` 等 |
| Anthropic / Claude | Anthropic | `https://api.anthropic.com` | 自动拼 `/v1/messages`；`x-api-key` + `anthropic-version` |
| DeepSeek | OpenAI | `https://api.deepseek.com` | `deepseek-chat` / `deepseek-reasoner` |
| OpenRouter | OpenAI | `https://openrouter.ai/api/v1` | 多家模型聚合 |
| Google Gemini | OpenAI 兼容 | `https://generativelanguage.googleapis.com/v1beta/openai` | Gemini OpenAI 兼容端点 |
| xAI / Grok | OpenAI | `https://api.x.ai/v1` | Grok |
| 阿里云百炼 / Qwen | OpenAI | `https://dashscope.aliyuncs.com/compatible-mode/v1` | Qwen |
| Moonshot / Kimi | OpenAI | `https://api.moonshot.cn/v1` | Kimi |
| 智谱 GLM | OpenAI | `https://open.bigmodel.cn/api/paas/v4` | GLM |
| SiliconFlow | OpenAI | `https://api.siliconflow.cn/v1` | 开源模型托管 |
| Groq | OpenAI | `https://api.groq.com/openai/v1` | 低延迟推理 |
| Ollama（本机） | OpenAI 兼容 | `http://127.0.0.1:11434/v1` | 无需 Key；模型名填本机已 pull 的模型 |
| 自定义 | OpenAI / Anthropic 可选 | 自填 | 支持任意符合两种标准之一的网关 / 代理 |

预设模型名称只是示例，服务商的可用模型以控制台为准。`custom` 可切换协议。非本机的服务商必须填写 API Key；`localhost` / `127.0.0.1` / Ollama 可留空。

## 3. 设置

所有设置保存在 `config.json.aiChat`：

```json
{
  "aiChat": {
    "provider": "openai",
    "protocol": "openai",
    "baseUrl": "https://api.openai.com/v1",
    "model": "gpt-4.1-mini",
    "apiKey": "",
    "systemPrompt": "",
    "temperature": 0.7,
    "maxTokens": 2048,
    "ratePerMinute": 12,
    "ratePerHour": 120,
    "maxToolSteps": 4,
    "agentEnabled": true,
    "allowWrite": true,
    "allowDelete": false,
    "maxHistoryMessages": 30,
    "requestTimeoutMs": 120000
  }
}
```

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| `provider` / `protocol` | `openai` / `openai` | 服务商预设 id / 实际协议（`openai` 或 `anthropic`） |
| `baseUrl` | `https://api.openai.com/v1` | 代理或自定义网关可直接改 |
| `model` | `gpt-4.1-mini` | 输入 + datalist，可任意输入模型名 |
| `apiKey` | 空 | 只存本机；可清除；从未回填到页面 |
| `systemPrompt` | 空 | 用户附加系统提示词，追加在内置提示之后，最长 12000 字符 |
| `temperature` | 0.7 | 0–2 |
| `maxTokens` | 2048 | 单次上游输出上限（16–65536） |
| `maxHistoryMessages` | 30 | 发给服务器的最近 user / assistant 条数（2–100），服务器另有 12 万字符近似上限 |
| `ratePerMinute` | 12 | 每分钟聊天请求上限（1–600） |
| `ratePerHour` | 120 | 每小时聊天请求上限（1–100000） |
| `agentEnabled` | true | 是否向上游提供工具定义并运行工具循环 |
| `allowWrite` | true | 允许共享区写入 / 建目录 / 移动 / 导入媒体库 |
| `allowDelete` | false | 允许删除共享区单个文件；必须同时 `allowWrite` |
| `maxToolSteps` | 4 | 一轮对话内最多上游工具往返步数（0–12），最后一步不给工具以促使模型收束 |
| `requestTimeoutMs` | 120000 | 单次上游请求超时（5s–10min） |

内置系统提示始终存在（回答语言与准确表述 + Agent 范围说明）；`systemPrompt` 是其后的附加要求。关闭 Agent 时会显式加入“当前未启用文件工具，不要声称已读取/修改文件”。

## 4. 限流

- 滑动窗口：最近 60 秒与最近 60 分钟各一笔记录，每个 `/chat` 用户回合占一个名额（内部工具多轮上游调用不重复消耗用户限流名额，但受 `maxToolSteps` 限制）。
- 超限返回 `429 rate_limited`、`Retry-After`（秒）、`X-RateLimit-*` 头与 `{rate}` 快照；界面在聊天中显示错误气泡。
- 同一时刻只处理一条 `/chat`（并发时 `429 busy` + `Retry-After: 2`）。
- `/bootstrap` / `/settings` / `/chat` 返回 `rate`（perMinute / perHour / used / remaining / resetAt）；响应中 `usage` 是本次输入 / 输出 / 总 token（来自上游 usage 字段）。
- 限流窗口和累计用量保存在内存里，重启服务清零；设置面板的「重置用量」按钮或 `POST /usage/reset` 也可立即清零（不会清除 API Key）。

## 5. 文件管理 Agent 工具

工具通过 OpenAI `tools` / `function` 或 Anthropic `tools` / `tool_use` 让模型调用，所有执行在 EFMD 服务端进程内，不运行 shell 命令。

| 工具 | 作用 | 范围 |
| --- | --- | --- |
| `library_overview` | 媒体库分类数、各分类条目数、字节数；共享区文件数与样例 | 只读 |
| `list_files` | 列目录（可按 `recursive`，最多 4 层；默认 80 条，最多 200 条） | library / shared |
| `search_files` | 按文件名搜索，可筛 `image/audio/video/text/other` | library / shared / all |
| `read_text_file` | 读取文本（`.txt/.md/.lrc/.json/.mjs/.css/.html/.csv/.log` 等）；默认 16KB、最多 64KB；拒绝二进制 | library / shared |
| `save_attachment` | 把用户上传的附件按 `attachment_id` 保存到指定目录：shared 可存任意文件；library 只接受图片 / 音频 / 视频 / LRC 并触发扫描；默认不覆盖、重名自动编号 | 写入操作，需 `allowWrite` |
| `write_text_file` | 创建 / 覆盖 / 追加 UTF-8 文本，最多 240KB | 仅 shared；`allowWrite` |
| `create_folder` | 递归创建文件夹 | 仅 shared；`allowWrite` |
| `move_file` | 移动或重命名；目标存在默认拒绝，`overwrite=true` 才能覆盖文件 | 仅 shared；`allowWrite` |
| `delete_file` | 删除单个文件，不能删除目录 | 仅 shared；`allowWrite && allowDelete` |
| `import_shared_to_library` | 把 shared 中的图片 / 音频 / 视频 / LRC 移动到媒体库根目录（重名自动编号）并触发后台扫描 | 写入操作，需 `allowWrite` |

**边界与安全**

- `library` 的根目录是 `ctx.library.root`，永远只读（Agent 不能写 / 删 / 移走媒体库文件；只允许把共享区媒体“导入”进去）。
- `shared` 的根目录优先取 `process.env.EFMD_SHARED`，否则为 EFMD root 下的 `shared`；Android Server 上对应 `/sdcard/EFMD/files`。
- 所有相对路径都会解析并校验是否在允许根目录内；拒绝绝对路径、`..` 越界与指向根目录之外的符号链接（`assertRealInside` 检查最近存在祖先的真实路径）。读写目录列目录会跳过点目录、常见缓存目录与符号链接。
- 删除默认关闭（`allowDelete=false`），且必须同时允许写入；删除只接受单个普通文件，不接受目录。工具调用错误会以 JSON `{ok:false,error}` 回传模型而不是崩溃。
- 模型上下文中只带工具结果，工具调用参数与结果在界面展示为 `<details>` 追踪（最多保留 1200 字符结果摘要）。

## 6. 附件上传（图片与其他文件）

输入框左侧「附件」按钮（隐藏的 `<input type=file multiple>`）可上传任意文件，也支持拖入或粘贴剪贴板文件。每轮最多 **8 个**、单个最大 **20MB**；上传中显示转圈和文件名，上传完成后显示图片缩略图或文件 chip，点 `×` 可移除并删除临时附件。

- 上传走 `POST /api/ext/ai-chat/attachments`（raw body，`Content-Type: application/octet-stream`，`X-File-Name`（URL 编码）、`X-File-Type`（原始 MIME）），**不经过全局 `express.json`**；附件存到 `ctx.dirs.data/ai-chat/attachments/<id>.bin` 与 `<id>.json`。
- 服务端按扩展名分类：`image`（jpg/jpeg/png/webp/gif）、`pdf`、`text`（txt/md/lrc/json/mjs/js/cjs/css/html/csv/log/ini/yaml/xml/toml/srt/vtt 等）与 `other`。
- 发送聊天时客户端仅提交 `attachments:[id…]`；服务端重新读取文件并转换成上游协议内容：
  - **OpenAI 协议**：图片 → `image_url` data URL；PDF → Chat Completions 的 `file` 内容块（`file_data: data:application/pdf;base64,…`）；文本 → 带文件名 / id 的 text 块（单文件最多 16k 字符、整轮约 48k，超出截断）。
  - **Anthropic 协议**：图片 → `image` base64 块；PDF → `document` base64 块；文本 → text 块。
  - 其他二进制 → 仅提供 `name / mime / size / id` 说明，模型可用 `save_attachment` 将其保存到共享区；**不会自动改写或清理原始上传文件**。
- 附件 id 列在消息内容标注 `[图片附件: 文件名 | id=… | …]` 中，因此用户可以直接说“把这张图片存到媒体库”或“把这个文件放共享区”，Agent 会调用 `save_attachment`（省略路径用原文件名，重名自动编号；默认不覆盖，`overwrite=true` 才覆盖）。
- 历史中保留附件元数据与 `/api/ext/ai-chat/attachments/<id>` URL，刷新后图片预览仍可显示；附件存于服务器本地 data 目录，不发往除所选模型服务商以外的任何位置。`GET /attachments/:id` 用于缩略图 / 下载，`DELETE /attachments/:id` 删除临时文件。
- **模型兼容性**：图片输入与 PDF 文件块依赖具体模型是否支持（例如部分纯文本 DeepSeek 模型可能不接受图片 / PDF；OpenAI 兼容代理是否转发 `file` 块也取决于代理）。如上游不支持，会把上游错误提示显示在聊天中，可改用支持多模态的模型 / Anthropic 预设，或关闭 Agent 后只用文本文件。

## 7. API（`/api/ext/ai-chat`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/bootstrap` | `presets` + 脱敏 `settings` + `rate` + `stats` + 已启用 `tools` + `defaults` |
| GET | `/settings` | 脱敏设置、`rate`、`stats`（含 `hasKey` / `apiKeyHint`，从不返回 `apiKey`） |
| PUT | `/settings` | 保存设置；`apiKey` 留空或省略保持原 Key；`clearApiKey:true` 清除 Key；非法 Base URL / 空模型返回 400 |
| POST | `/attachments` | raw 上传（≤20MB），返回 `{attachment:{id,name,mime,kind,size,url}}` |
| GET | `/attachments/:id` | 读取已上传附件（图片预览 / 下载） |
| DELETE | `/attachments/:id` | 删除附件文件与元数据 |
| POST | `/chat` | `{messages:[{role:'user'|'assistant',content:'…',attachments?:[id]}]}`；服务器自行运行工具循环，返回 `{reply,trace,usage,model,provider,protocol,rate,stats}` |
| POST | `/usage/reset` | 清零限流窗口与内存用量统计 |

它也出现在本机后台的插件配置表单中（`fields`：provider / baseUrl / model / apiKey / systemPrompt / ratePerMinute / ratePerHour）。完整高级选项（Temperature、Agent 开关、工具步数等）在聊天面板右侧设置。

### 上游请求

- **OpenAI 协议**：`POST {baseUrl}/chat/completions`，`Authorization: Bearer <key>`；`messages` 首位为 system；若启用工具带 `tools:[{type:'function',function…}]`、`tool_choice:'auto'`。工具调用时发送 assistant `tool_calls` 与 `role:'tool'` 结果。`o1/o3/o4` 系列使用 `max_completion_tokens`，其他用 `max_tokens`。
- **Anthropic 协议**：`POST {baseUrl}/v1/messages`（若 baseUrl 已以 `/v1` 结尾则 `/messages`），`x-api-key` + `anthropic-version: 2023-06-01`；`system` 独立传，`tools` 使用 `input_schema`；工具调用时回传 assistant content 块数组，再发送 user `tool_result` 块数组（包含 `is_error`）。
- 上游错误保留状态码并映射为用户可读中文（401/403/404/429/5xx）；超时 504。

## 8. 聊天界面

- 桌面双栏：左侧消息 / 底部输入框，右侧设置面板；手机上设置面板从右侧滑入，覆盖聊天区，可通过「设置 / 收起」切换。
- 消息渲染：助手回复支持轻量 Markdown（标题、粗体、列表、代码块、引用、行内代码、http(s) 链接）；先 HTML 转义再生成标记，模型输出不能注入页面 HTML。
- 对话记录存在浏览器 `localStorage['efmd.aiChat.history.v1']`，最多保留最近 80 条（含附件元数据 / URL）；刷新仍在，换浏览器不同步；「清空对话」清空。只发送 user/assistant 文本与附件 id，错误气泡不会回传给上游。
- 触屏 / 手机：Enter 发送，Shift+Enter 换行；中文输入法 composition 期间不会误发送；输入框自动增高（46–180px）。
- 面板在打开时懒加载 `/bootstrap`，不阻塞主页面启动；关闭后再次打开保持设置 / 历史。当前主题的 `--ef-paper` / `--ef-ink` / `--ef-signal` / `--ef-font-*` 变量会自动套用浅色 / 深色和主题配色。

## 9. 测试与限制

已用本地 mock 上游验证：

- OpenAI `chat/completions` 列表 / 搜索 / 读 / 写 / 建目录 / 移动 / 导入 / 删除工具循环与鉴权头；Anthropic `/v1/messages` 的 `x-api-key`、`anthropic-version`、`tool_use` / `tool_result`。
- 工具越界（`../config.json`）被 `bad_path` 拒绝；删除默认不可用、开启 `allowDelete` 后才能删；关闭 Agent 后不发送 `tools` 并加入“未启用文件工具”提示。
- 限流：每分钟 1 次时第二次 `429 rate_limited` + `Retry-After`；重置后可继续。
- 附件：文本 / PNG / PDF raw 上传与 GET 读取；OpenAI `image_url` + PDF `file` + 文本块；Anthropic `image` + `document` + 文本块；`save_attachment` 到 library / shared；附件删除；仅附件无文字的消息。
- UI：1440×1000 与 390×844 面板可打开、设置可保存、Key 脱敏、聊天回复与 Markdown / usage 渲染、附件选择 / 上传 chip / 图片预览 / 发送后消息渲染、手机设置抽屉无横向溢出；截图见 `screens/380-ai-chat.png`、`screens/381-ai-chat-mobile.png`。

当前限制（第一版）：

- 非流式响应：工具循环需要完整 JSON，所以界面在请求期间显示“正在思考”；一次请求可能因工具多轮而耗时较长，受 `requestTimeoutMs` 与 `maxToolSteps` 限制。
- 历史为客户端本地保存，不跨设备 / 浏览器同步；不做多会话管理或服务端持久化。
- 任意文件都可上传，但只有图片 / PDF / 文本类会送入模型；其他二进制（如 docx / xlsx / zip）只显示元数据并可交给 Agent 保存到共享区，不会在服务端解析正文。图片 / PDF 是否被上游模型接受取决于服务商与模型；自定义 OpenAI 兼容服务若不支持 tools，请关闭 Agent 或换支持 function calling 的模型。
- 预设模型名随服务商更新可能过期，模型输入框可直接填写当前可用名称。
- 插件在主进程内运行，Key 与请求由插件处理；只应从可信来源安装插件并保护好本机 `config.json`。本机后台（仅回环）的插件配置页会比网页面板拥有更高本机权限，需同一台可信电脑使用。
