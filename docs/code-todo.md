# 代码组织 TODO（技术债）

> 复杂逻辑分散、职责不集中、多处重复的实现问题。按优先级排序。

## P1 — 状态读取分散：desktop-config 到处直接 JSON.parse

**问题**：`#desktop-config` 是全局状态注入点，但被 10 个文件各自 `JSON.parse(document.getElementById('desktop-config'))` 直接读取（widget.js、stickynote.js、taskbar.js、desktop.js、startmenu.js、shell.js、iframe-bridge.js、theme-config.js、themesettings.js、wallpaper-settings.js），无统一访问层。

**进展（0.1.0-102/124）**：访问层已落地 —— shell.js 暴露
`LuCIDesktop.getConfig()`（单次 parse + 缓存 + DOM 文本变化自动重解析 + 坏 JSON 容错为 {}）、
`getSection(name)`、`setSectionLocal(name,data)`（仅 DOM）、`setSection(name,data)`（DOM+POST）、
`saveDesktopSection(section,data,sync)`（返回 XHR，支持同步发送）。
首个迁移完成：stickynote.js（22 处调用点全收敛到 getSection/setSectionLocal）。

**⚠️ 语义**：getConfig/getSection 返回**活对象**——消费者改值必须经 setSection/setSectionLocal 写回。

**剩余**：widget.js（543/606）、taskbar.js、desktop.js、startmenu.js、shell.js（自身 3 处）、
iframe-bridge.js、theme-config.js、themesettings.js、wallpaper-settings.js 仍直读 DOM。
注意 wallpaper-settings/themesettings 的 snapshot-restore 语义（DOM 即缓存），迁移时要保序。

## P2 — ~~widget.js 1268 行单体~~（未做，见下）

**问题**：WidgetManager 一个对象承载注册/生命周期/配置持久化/设置面板 UI/拖拽/缩放全部逻辑（`_buildSettingsHTML` ~130 行、`_bindSettingsEvents` ~160 行、`_makeDraggable`/`_makeResizable` 各 ~50 行），render 无关的 UI 代码与核心生命周期混在一起。

**建议**：拆 `settings-panel.js`（面板 HTML/事件/选项表单）与 `widget-resize.js`（拖拽/缩放），WidgetManager 只留注册/生命周期/持久化。
**代价**：新脚本文件要进两分支 FORKED header 模板的 script 列表 + test-runner.html；模板错一步即 bootstrap 回退。暂缓。

## ~~P2 — stickynote 的存储访问散落 22 处~~ 已完成（0.1.0-102/124）

**方案落地**：stickynote.js 内收敛为 store（读走 `LuCIDesktop.getSection`；写 = setSectionLocal 即时更新 DOM + **500ms 防抖** + **串行化**（在途 POST 完成后补发最新 map，杜绝乱序覆盖）+ **pagehide/beforeunload 同步 flush**，快速关页不再丢最后一次输入）。测试钩子 `window.__stickynoteStore`（flush/pending/setDebounce/reset）。新增 4 个 store 行为测试（合并、flush、在途重发、DOM 即时性）。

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
