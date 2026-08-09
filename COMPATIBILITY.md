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

### B3. 风险清单

1. **横屏/平板/触屏一体机交互降级**（B2 后两行）：宽屏渲染 + 移动交互，widget 全禁、窗口不能拖拽。P2 目标（MOBILE-SPEC 第 3 条"平板横屏体验"）未达成前即为现状。
2. **`__IS_MOBILE__` 服务端注入口空置**：设计意图应该是让 Lua 用 UA 做权威判定（可区分真手机 vs 触屏一体机），目前无人写。
3. **配置分离是设计特性，不是缺陷**：mobile_widgets/mobile_pins/mobile_hidden 独立于桌面配置（widget.js:393/455/465、desktop.js:13-43）。手机布局不显示桌面 widget，反之亦然——若产品目标是"手机看同一桌面"，此机制达不到。
4. **移动端无自动化测试**：现有 383 个测试全在桌面视口（无触屏事件、无窄视口），isMobile 分支行为无回归保护。

### B4. 建议（未实施）

- 若要修漂移：最小改动是模板注入 `__IS_MOBILE__`（Lua UA 检测），让服务端判定优先——但 UA 也区分不了触屏一体机，根治需把行为端判定改为"宽度 + 触摸共存才移动"或提供设置项
- 补 `pointer: fine` 触屏设备的白名单/设置开关（桌面模式强制关闭 mobile 行为）

---

## 版本变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| 0.1.0-61 | 2026-08-09 | 首次记录（平台依赖调研 + 移动端判定矩阵） |
