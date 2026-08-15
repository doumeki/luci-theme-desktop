# 代码组织 TODO（技术债）

> 复杂逻辑分散、职责不集中、多处重复的实现问题。按优先级排序。

## P1 — 状态读取分散：desktop-config 到处直接 JSON.parse

**问题**：`#desktop-config` 是全局状态注入点，但被 10 个文件各自 `JSON.parse(document.getElementById('desktop-config'))` 直接读取（widget.js、stickynote.js、taskbar.js、desktop.js、startmenu.js、shell.js、iframe-bridge.js、theme-config.js、themesettings.js、wallpaper-settings.js），无统一访问层。

**建议**：在 shell.js 的 LuCIDesktop 暴露 `LuCIDesktop.getConfig()` / `getSection(name)` / `setSection(name, data)` 单一入口，各文件改为调用它；同时可在 getConfig 内做解析容错（坏 JSON 返回 {}）和变更通知。

## P2 — widget.js 1268 行单体

**问题**：WidgetManager 一个对象承载注册/生命周期/配置持久化/设置面板 UI/拖拽/缩放全部逻辑（`_buildSettingsHTML` ~130 行、`_bindSettingsEvents` ~160 行、`_makeDraggable`/`_makeResizable` 各 ~50 行），render 无关的 UI 代码与核心生命周期混在一起。

**建议**：拆 `settings-panel.js`（面板 HTML/事件/选项表单）与 `widget-resize.js`（拖拽/缩放），WidgetManager 只留注册/生命周期/持久化。

## P2 — stickynote 的存储访问散落 22 处

**问题**：stickynote.js 内 `getSyncMap()/writeSyncMap()` 直接调用 22 次，每次都要 `JSON.parse(el.textContent)` + `saveDesktopSection`，且 XHR 是 fire-and-forget（快速关页可能丢最后一次写入——已知测试时序 caveat，也是真实风险）。

**建议**：收敛为一个小 store 模块（读缓存 + 写防抖 + beforeunload flush）；或至少统一到 P1 的 getSection/setSection。

## P3 — theme-config.js 与 themesettings.js 职责重叠

**问题**：字段定义在 theme-config.js（Field Definitions），渲染/交互在 themesettings.js（Field Rendering/Tabs），但 theme-config.js 又自己 parse desktop-config 2 次、wallpaper-settings.js 3 次——配置读取的"单一事实来源"不明确。

**建议**：明确 theme-config.js = 纯字段 schema（无 DOM/无解析），themesettings.js = 渲染+交互，统一经 P1 的访问层读值。

## P3 — controller/desktop.lua 1036 行

**问题**：Lua 后端单文件包含 save/壁纸/带宽/平台探测/uci_changes 全部端点（15 个 action），两分支各自维护、手工同步易漏（本次审计已发现并修正多处）。

**建议**：拆 wallpapers.lua / bandwidth.lua / platform.lua 子模块，controller 只做路由；两分支 diff 纳入常规检查。

## P3 — 探针 lib.js 登录双路径

**问题**：`login()` 按 PROBE_SSH 环境变量分支（ubus 铸 session vs curl 空密码），且 253 的 sysauth cookie 名（sysauth vs sysauth_http）硬编码在注释与代码中——换 runtime 易踩坑。

**建议**：从路由器探测 cookie 名（读取 uhttpd 配置或尝试两种），消除分支与硬编码。

## 已完成（不再需要）
- ~~run-headless 两分支实现分裂（master 旧 Marionette / ucode 新 geckodriver）~~ → 已统一到 ucode-native 的 geckodriver 版（master e7ea2c8）
