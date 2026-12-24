# IPv6 / 双栈访问

EFMD 的 HTTP 服务、UDP 发现、连接页和 Android 客户端都已加入 IPv6 支持。

## EUI-64 地址隐藏（隐私）

由网卡 MAC 推导的 **EUI-64** IPv6 接口标识（接口 ID 的第 3、4 字节为 `ff:fe`）默认**不对外发布**：

- `server/index.js` 的 `addresses()` 在源头丢弃 EUI-64 IPv6（包括全球地址与 `fe80::` 链路本地地址），因此不会进入 `/api/info`、连接页、UDP 发现回复、`/api/ping` 相关列表和启动日志。
- 临时 / 隐私扩展生成的随机 IPv6 接口 ID、以及 ULA 地址仍正常显示（如果路由器分配）。
- Android `DiscoveryClient` 也会对发现回复里的 IPv6 候选再做一次 EUI-64 过滤，避免旧服务端或第三方回复把 MAC 推导地址带入客户端列表。
- 如果网络只有 EUI-64 地址而没有隐私地址，列表里就不会出现 IPv6 地址（这是有意行为）；可在操作系统 / 路由器开启 IPv6 隐私扩展，或使用手动的隐私 / ULA 地址。

实现检测：把 IPv6 展开成 8 个 16 位分组，取接口 ID 的 `fffe` 中间字节；IPv4-mapped 地址不会被误判为 EUI-64。

## 1. 服务端默认双栈监听

`server/index.js` 的默认 `host` 从 `0.0.0.0` 改为 `::`，并使用 `ipv6Only: false` 的监听选项：

- 在 Linux / Windows 上 `::` 同时接受 IPv6 和 IPv4（IPv4-mapped `::ffff:a.b.c.d`）。
- 如果系统禁用 IPv6 或 `::` 绑定报 `EAFNOSUPPORT / EADDRNOTAVAIL / EINVAL`，启动时会自动回退 `0.0.0.0`，不会影响原来的 IPv4 启动。
- 如果旧配置里明确写了 `"host": "0.0.0.0"`，仍然只监听 IPv4；要启用双栈，把 `config.json` / `config.example.json` 的 `host` 改成 `"::"` 或删掉该字段。
- 也可用环境变量 `EFMD_HOST=::`（或一个具体的 IPv4 / IPv6 字面量）覆盖。
- 管理后台（8788）仍然只监听 `127.0.0.1`，不随主服务暴露到 IPv6 网络。

浏览器访问 IPv6 时地址必须加方括号：

```text
http://[::1]:8787/
http://[fd00::1]:8787/
http://[fe80::1234:5678%25wlan0]:8787/   # 链路本地地址需要 zone id；URL 中 % 写成 %25
```

## 2. `/api/info` 与「连接」页

`GET /api/info` 的 `addresses` 现在包含两种地址族，每项形如：

```json
{ "iface": "以太网", "address": "192.168.5.200", "family": "IPv4", "host": "192.168.5.200" }
{ "iface": "以太网", "address": "fd00::1234", "family": "IPv6", "host": "[fd00::1234]" }
{ "iface": "以太网", "address": "fe80::1234", "family": "IPv6", "host": "[fe80::1234%2512]", "linkLocal": true, "scope": 12 }
```

- `host` 字段是可直接放进 URL 的主机部分（IPv6 自动加方括号、zone id 百分号编码），连接页用它显示地址而不是拼接冒号。
- `primaryAddress` 仍优先选择 IPv4 私网地址（保持旧客户端兼容）；没有 IPv4 时回退到非链路本地 IPv6。
- 连接页给 IPv6 地址标注 `IPv6`，`localhost` / ULA / 链路本地的安全提示也会被识别为内网。
- 服务启动日志同时列出 IPv4、IPv6 与 `http://[::1]:端口`。

## 3. UDP 发现

`server/discovery.js` 现在：

- 继续在 `0.0.0.0:45888` 监听 UDP4 广播（兼容旧客户端）。
- 额外在 `[::]:45888` 监听 UDP6（`ipv6Only: true`，不与 UDP4 冲突），并尽力加入 IPv6 链路本地 all-nodes 组 `ff02::1`。
- 两种地址族收到 `EFMD_DISCOVER_V1` 都从原 socket 回复同一份 JSON；`addresses` 现在包含服务器全部 IPv4 / IPv6 地址。
- 若系统/路由器禁止 IPv6 多播或绑定失败，只记录日志，不影响 IPv4 发现。

Android 客户端 `DiscoveryClient`：

- IPv4 广播发现照旧。
- 在收到广播回复后，会从 `addresses` 里挑选可用的 IPv6（全球 / ULA，跳过 `fe80::/10`、`::`、Teredo `2001:0:`）并作为额外候选显示；`getUrl()` 对 IPv6 自动加方括号。
- `MainActivity.normalizeUrl()` 保留输入中的 IPv6 方括号，修复了带括号 IPv6 主机被去掉括号导致 URL 非法的问题；`isPrivateHost()` 能识别 `::1`、`fe80::/10`、`fc00::/7`（ULA）和 IPv4-mapped 地址。
- 发现页（`android/assets/discovery.html`）的手动输入提示改为 `[fd00::1]:8787` 形式，输入 `http://[fd00::1]:8787` 会直接交给 WebView 连接。

## 4. 兼容性与限制

- 这是**双栈**：IPv4 行为（监听、发现、连接）保持兼容。没有 IPv6 的环境自动回退 IPv4。
- 链路本地 IPv6 依赖接口 zone id；不同系统的 zone 写法不同（Windows 数字接口索引，Android `%wlan0`）。不确定时优先使用路由分配的全球单播 / ULA IPv6 地址，或 IPv4。
- 路由器需要开启 IPv6（SLAAC / DHCPv6 / 前缀委派），并且 Windows 防火墙 / 手机网络需要允许 TCP 8787-8797 与 UDP 45888。Windows 的 `开放防火墙端口.cmd` 规则默认对两个地址族生效（标准 Windows 防火墙规则按协议 / 端口匹配）。
- Android 客户端只把**全球单播 / ULA IPv6**作为广播回复后的候选；链路本地 IPv6 可通过手动输入带 zone 的地址使用（依赖 Android WebView / 网络栈对该接口的支持）。
- Android Server APK：Node 18 默认同样尝试 `::`，失败会自动回退 IPv4；手机需要有可用的 IPv6 网络才能用 IPv6 访问。
- 当前电脑测试环境没有公网 IPv6 前缀，已验证 `::1`、IPv4-mapped `::ffff:127.0.0.1`、双栈监听、UDP4/UDP6 发现及空 IPv6 回退路径；全球可达性取决于实际网络环境。

## 5. 快速自检

```powershell
# HTTP IPv6 loopback（Windows PowerShell 7 / curl）
curl.exe -g -s "http://[::1]:8787/api/ping"
curl.exe -s "http://127.0.0.1:8787/api/ping"

# 查看连接页里带方括号的地址
curl.exe -g -s "http://[::1]:8787/api/info"

# 端口是否处在 Listen（Windows）
netstat -ano | findstr ":8787"
```

```js
// Node 18+ 发送 UDP6 发现探测
import dgram from 'node:dgram';
const s = dgram.createSocket('udp6');
s.on('message', (m) => { console.log(m.toString()); s.close(); });
s.send(Buffer.from('EFMD_DISCOVER_V1'), 45888, '::1');
```

```powershell
# Android 客户端手动输入示例
http://[fd00::1]:8787
```

如果 IPv6 不可用，可临时在配置里填 `"host": "0.0.0.0"` 强制只走 IPv4，或保留默认 `"host": "::"` 让服务自动回退。
