# luci-theme-desktop 测试指南

> 2026-08-16 整理。三级测试体系：**单元测试（本机）→ Lua 运行时单测（本机/路由器）→ 真机集成验证（探针）**。
> 改动代码后按此指南逐级验证；1.1（ucode）与 253（Lua）都要覆盖。

---

## 级别总览

| 级别 | 名称 | 运行位置 | 自动化 | 覆盖 | 命令 |
|---|---|---|---|---|---|
| **L1** | JS 单元测试 | 本机（firefox headless + geckodriver） | ✅ | shell/wm/widget/tray/theme/mobile 等 453 用例 + i18n 三方契约 + 模板注入契约 | `node tests/run-headless.js` |
| **L2** | Lua 运行时单测 | 本机（需 lua5.1）**或** 路由器（253/1.1 自带） | ⚠️ 本机缺 lua5.1 时自动跳过 | runtime.lua `getChanges()` 双格式规范化（7 用例） | 见下方 L2 节 |
| **L3** | 真机集成探针 | 路由器真实浏览器（geckodriver 驱动） | ❌ 手动 | 渲染/保存/刷新持久化/快捷方式/通知等端到端 | `node probe/<script>.js` |

---

## L1 — JS 单元测试（本机，全自动）

**跑什么**：全部 JS 模块逻辑（shell 访问层、window 管理、widget 系统、tray 通知、mobile switcher、theme 设置、wallpaper 预览…）+ node 侧契约检查（i18n dict/pot/po 三方一致、footer 注入 `__IS_MOBILE__`/`__LUCI_RUNTIME__`/boot-app、auto-embed 禁令）。

**怎么跑**：

```bash
cd package/custom/luci-theme-desktop
node tests/run-headless.js          # 期望输出: ✅ Tests: 453/453 passed
```

**前置**：geckodriver + firefox headless（snap）。`tests/js/test-runner.html` 是浏览器宿主，**新增测试文件必须加进它的 script 列表**（曾漏加导致测试没跑）。

**注意**：跑之前自动 kill 残留 headless firefox/geckodriver；firefox 偶发 SIGKILL 时重跑即可。

---

## L2 — Lua 运行时单测（runtime.lua）

**跑什么**：`tests/lua/test-runtime.lua` — `Runtime.getChanges()` 的 ucode 数组格式 / Lua dict 格式规范化（add/set/remove/list-add/排序/跨格式混合，7 用例）。

**本机跑**（需 lua5.1，LEDE 构建树 hostpkg 或系统包）：

```bash
# 方式 A：LEDE 构建树（run-headless.js 自动发现）
LEDE_ROOT=/media/cry/a62b1c0f-a5d0-465d-b6ea-61df65da43b8/branch/5.4LEDE node tests/run-headless.js

# 方式 B：直接跑
lua5.1 tests/lua/test-runtime.lua
```

**路由器跑**（本机无 lua5.1 时，253/1.1 自带 `/usr/bin/lua5.1`；**当前盲区补法**）：

```bash
# 253（Lua runtime）
scp -i ~/.ssh/id_ed253 tests/lua/test-runtime.lua root@192.0.2.1:/tmp/
ssh -i ~/.ssh/id_ed253 root@192.0.2.1 'lua5.1 /tmp/test-runtime.lua /'

# 1.1（ImmortalWrt ucode runtime）
scp tests/lua/test-runtime.lua root@192.0.2.1:/tmp/
ssh root@192.0.2.1 'lua5.1 /tmp/test-runtime.lua /'
```

期望：`test-runtime.lua: 7 passed, 0 failed`。

---

## L3 — 真机集成探针（dev1 / dev2 真实浏览器）

**跑什么**：端到端行为——部署后主题身份、widget 保存后 F5 保留、移动端 auto-refresh 会话状态、终端快捷方式可见性、通知抑制等。**每次改动涉及对应功能时必须跑**。

**怎么跑**：

```bash
cd package/custom/luci-theme-desktop

# 部署（自动 smoke：主题身份/favicon/changes JSON）
bash probe/deploy-theme.sh <device>       # ucode track（ImmortalWrt 25.12，apk 包管理器）
bash probe/deploy-theme.sh <device>       # Lua track（opkg）

# 核心探针（默认设备 1.1；253 用 PROBE_ROUTER/PROBE_SSH 环境变量）
node probe/runtime-matrix.js         # 双机 runtime 探测（platform.runtime=ucode/lua）
node probe/wallpaper-smoke.js        # 壁纸渲染冒烟
node probe/mobile-bell-review.js     # 移动端铃铛 forceReview
node probe/shortcuts-probe.js        # 终端快捷方式可见性（ttyd 装/未装两态）
node probe/sticky-store-probe.js     # 便笺写路径（pagehide flush）

# 253 指定：
PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/<script>.js
```

**探针铁律**（详见 memory/probe-README）：
- ExecuteScript 只用单行表达式
- 杀残留用 `'[f]irefox.*--headless'` / `'[g]eckodriver --port'` 模式，**绝不裸 `pkill firefox`**
- 1.1（新固件）是 **apk** 包管理器：deploy-theme.sh 自动 ipk2apk 转换（需本机 `/tmp/ipk2apk` + `/tmp/apk.static`）

---

## 改动后验证流程（推荐顺序）

```
改代码
  → L1: node tests/run-headless.js        （JS 单测 + i18n 契约）
  → L2: lua5.1 tests/lua/test-runtime.lua  （runtime.lua 改动时）
  → 部署: bash probe/deploy-theme.sh <device> / 253
  → L3: 跑涉及功能的探针（1.1 优先，253 补）
```

---

## 测试缺口状态（2026-08-16）

1. ✅ **probeDefaultShortcuts 时序**（0.1.0-134）：探测移出 Desktop.init，由 shell.js boot() 在 footer 注入 `__LUCI_RUNTIME__` 后统一执行。`tests/js/desktop.test.js` 5 用例（ucode/lua 路径探测、菜单树命中跳过、boot 时序回归、init 不早探测）。
2. ✅ **installable 终端快捷方式**（0.1.0-135）：探测 404 的默认快捷方式不再隐藏——渲染为可安装态（`.installable` 半透明 + 绿色 `+` 角标），右键菜单 Install → 后台装 ttyd+luci-app-ttyd（apk/opkg 自适应，`action_install_ttyd` 会话校验 + nohup 后台 + `ttyd_status` 轮询 2s，装完自动重载）。desktop.test.js 追加 installable describe 5 用例；**253 已装态回归**（正常图标/无 Install/端点幂等 already）；1.1 真机全链路（未装态 → 安装 → 已装态）PASS。测试注意：firefox 的 `location.reload` 不可配置 → 用 `Desktop._reloadPage` 注入钩子。
3. ⚠️ **本机无 lua5.1**：L2 自动跳过，靠路由器手动补（见上）。
4. ⚠️ tests/ 下历史探针（probe*.js、e2e/ 等）未纳入本指南，待清理或归并。
