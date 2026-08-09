# 兼容性说明 — luci-theme-desktop

> 平台兼容性与移动端一致性现状记录（调研结论，非 spec）
> 记录日期：2026-08-09 · 对应版本：0.1.0-61
> 移动端设计规格见 [MOBILE-SPEC.md](MOBILE-SPEC.md)，本文档只记录**现状与风险**

---

## Part A — 平台兼容性（x86 → ARM 移植影响）

包元数据：`PKGARCH:=all`、`DEPENDS:=+libc` —— 包本身架构无关，纯脚本/JS/模板。
平台依赖全部集中在后端控制器 [files/controller/desktop.lua](files/controller/desktop.lua)。

### A1. 平台相关点清单

| 依赖点 | 位置 | 风险 | 说明 |
|---|---|---|---|
| **dmidecode -t 17**（物理内存"贴纸容量"） | desktop.lua:133 | **中** | dmidecode 读 SMBIOS，**x86 固件特有，ARM 板没有**。有 fallback 链：dmidecode → `/proc/iomem` System RAM 段求和 → MemTotal（desktop.lua:145-153）。不会崩，但 ARM 上拿不到标称容量（如 16G），显示内核实际映射 RAM |
| **curl**（在线壁纸下载） | desktop.lua:325、libexec/online_wallpaper | **中** | **Makefile DEPENDS 未声明 curl**（只有 +libc）——隐性依赖，x86 这台机器碰巧有。干净/裁剪固件（尤其 ARM 定制固件）可能没有 → 在线壁纸静默失败 |
| **busybox top 输出格式**（CPU%） | desktop.lua:94 | 低 | `top -n 1 \| grep '^CPU:'` 依赖 busybox top 特定输出。换编译目标后 busybox 配置可能不同，需在新平台验证一次 |
| **/sys/class/thermal/thermal_zoneN/temp** | desktop.lua:163 | 低（ARM 反而更好） | 内核通用 ABI（毫摄氏度）。x86 桌面机常没有 thermal zone → 温度为空；多数 ARM 板有 |
| /proc/loadavg、/proc/meminfo、/proc/net/dev、/proc/iomem | desktop.lua:98/112/188/146 | 无 | 标准 procfs，全平台一致 |
| CPU 型号/板型 | header.htm `ubus system board` | 无 | ubus 全平台通用 |
| /bin/mv、/bin/cp、/bin/date、/bin/sed、awk、expr | desktop.lua / online_wallpaper | 无 | busybox 基础命令 |

### A2. 移植结论

架构移植的实际工作：
1. **Makefile DEPENDS 补 `+curl`**（顺手修掉隐性依赖）
2. 接受物理内存显示退化（回退到 iomem/MemTotal）
3. 新平台上跑一遍 action_system_status 验证 top 格式与 thermal

无架构级障碍，半天以内的验证量。

---

## Part B — 移动端判定与一致性

### B1. 判定机制（现状）

两端判定**全部在浏览器端**，服务端不参与：

- **样式层**：[header.htm:140](files/templates/header.htm#L140) **无条件加载** mobile.css（无 UA 条件），靠自身 `@media (max-width: 768px)`（mobile.css:15）生效 → **纯视口宽度**判定
- **行为层**：[shell.js:22](files/htdocs/js/shell.js#L22) / [mobile.js:16](files/htdocs/js/mobile.js#L16)：
  `isMobile() = __IS_MOBILE__ === true || (max-width: 768px || pointer: coarse)`
- `__IS_MOBILE__` 是预留的服务端注入口（模板/后端**从未写入**——grep 确认无任何赋值方），实际恒为 undefined

### B2. 一致性矩阵（样式 vs 行为）

| 场景 | 样式（mobile.css） | 行为（isMobile） | 一致性 |
|---|---|---|---|
| 手机竖屏（≤768px，触摸） | 移动 | 移动 | ✓ 一致 |
| 桌面鼠标（>768px，fine） | 桌面 | 桌面 | ✓ 一致 |
| **横屏手机 / 平板**（>768px，触摸） | **桌面**（宽屏布局） | **移动**（widget 禁用、窗口全屏、配置走 mobile_*） | ✗ **漂移** |
| **触屏一体机 / 触屏台式机**（宽屏，触摸） | 桌面 | **移动** | ✗ **误判——真桌面用户被降级** |

漂移的实质：`pointer: coarse` 一票即可决定行为端为移动，但样式只看宽度。

### B3. 风险清单（现状）

1. ~~横屏/平板/触屏一体机交互降级~~ **已修复（0.1.0-62）**：footer.htm Lua UA 检测注入 `__IS_MOBILE__`（服务端权威），JS 判定 = UA 移动 → mobile；否则窄视口(≤768px) 或 纯触摸(coarse 且无 fine) 才 mobile。触屏一体机（有鼠标 → fine 存在）→ desktop ✓。
2. ~~`__IS_MOBILE__` 服务端注入口空置~~ **已启用（0.1.0-62）**：footer.htm 用 HTTP_USER_AGENT 检测（android/iphone/ipod/ipad/mobile/windows phone/opera mini）。已知局限：iPadOS 13+ UA 伪装 Mac → 需靠前端纯触摸兜底判定（仍正确判为移动）。
3. **配置分离是设计特性，不是缺陷**：mobile_widgets/mobile_pins/mobile_hidden 独立于桌面配置（widget.js:393/455/465、desktop.js:13-43）。手机布局不显示桌面 widget，反之亦然——若产品目标是"手机看同一桌面"，此机制达不到。
4. **移动端无端到端测试**：isMobile 判定逻辑已有 8 个单元测试（shell.test.js，matchMedia/__IS_MOBILE__ 全组合），但移动端行为（窗口全屏、widget 禁用）无浏览器级测试（无触屏事件仿真）。

### B4. 平台探测与日志（0.1.0-62 起）

- 后端 `action_platform`（GET /cgi-bin/luci/admin/desktop/platform）：arch、dmidecode 有无、curl 有无、thermal_zone 数、top CPU% 格式、安装版本（version.txt）
- 前端 boot 时探测一次（会话级）：降级项 → TrayManager.notify 警告通知（dmidecode/curl 缺失、top 格式异常）；全部信息写 `/var/log/desktop-ui.log`（`[platform] ver= arch= ua= mobile= dmidecode= curl= thermal= top_ok=`）——发布后远程 `cat /var/log/desktop-ui.log` 即可判断平台
- 热区不提示：thermal_zones=0 不警告（x86 常态）

---

## 版本变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| 0.1.0-61 | 2026-08-09 | 首次记录（平台依赖调研 + 移动端判定矩阵） |
| 0.1.0-62 | 2026-08-09 | 平台探测+通知+日志（action_platform）；__IS_MOBILE__ 注入；isMobile 判定修订（UA 优先 + 纯触摸兜底）；8 个判定单测 |
