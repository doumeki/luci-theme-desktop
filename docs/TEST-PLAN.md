# 测试计划 — luci-theme-desktop

> 记录于 2026-08-08。原则：先列清单，逐项消化；每一项都要有"为什么值"。

## 现状

- 框架：firefox headless + Marionette，`tests/run-headless.js` 驱动 `tests/js/test-runner.html`（file:// 加载全部源码 + 11 个测试文件，**295 例全绿**）
- 已覆盖：wm / iframe-bridge / taskbar / startmenu / widget / theme-config / theme-settings / tray / shell / wallpaper-preview / features
- 零覆盖：**i18n.js**（所有 `_()` 依赖它）、system-info.js、mobile.js（runner 未加载）
- Lua 侧：`tests/lua/test-template.lua` 在路由器上跑，独立于 headless 体系

## P0 — 本次会话改动直接相关

### 1. i18n.test.js（新建）
- `_()`：查表命中 / 未命中回退英文 / en 环境直返 / 空 lang 直返
- lang 检测：`zh_Hans → zh_cn` 映射；**`zh_CN`、`zh_TW` 不映射 → 现在落回英文（疑似 bug，测试一写就暴露）**
- `_f()` 格式化（`'Max %d instances of %s'` 类）
- dict 160 键全量断言：每个键 `_()` 后非空（防漏翻/错别字）

### 2. taskbar localizeChrome（补 taskbar.test.js）
- zh 环境：btn-home / btn-switcher / btn-notifications 的 title 被翻译
- en 环境：保持英文
- 元素缺失不抛错

### 3. clock widget i18n（补 widget.test.js）
- en 下注册定义 name/modes 为英文原值；zh 下为 '桌面时钟' / 指针 / 数字

## P1 — 防回归

### 4. getEmbedUrl 双副本一致性
- wm.js 与 iframe-bridge.js 各一份同实现；一组代表性输入（`?` 损坏 URL、embed 去重、非 LuCI URL）跑两份，断言输出全等，防只改一边

### 5. po ↔ dict 对齐校验（node 脚本，不入浏览器）
- `node tests/check-po-sync.js`：po msgid 集合 vs dict 键集合，不一致即 fail
- **现状已差 8 键**（dict 有 po 无）：
  `d `、`h`、`Desktop Clock`、`Sticky Note`、`System Info`、`Desktop widgets are disabled on mobile`、`Picsum Auto Refresh`、`Tray item "`

## P2 — 薄弱区补漏

### 6. system-info.js 零覆盖
- 注册定义、`d `/`h` 带后缀格式串的 `_f` 用法

### 7. mobile.js 零覆盖
- 是否纳入 headless 体系，还是保持手测

## 不可测（不是漏项）

- **header.htm bounce 脚本**：内嵌模板 JS，`window.top === window` 才执行，file:// 环境恒早退 → e2e/手测
- **Lua 模板/controller**：维持路由器上跑的模式

## passwall2 bug 回归（已有）

v52 修复时已在 iframe-bridge.test.js 内置回归测试：
- tab anchor `return cbi_t_switch()` 原生执行、不导航、href 不动（passwall2 case）
- onclick 返回 true（不接管）时 href 补 embed=1
- 点 li 空白处触发 tab 切换
- 可选增强：用真实 `node_list.htm` 结构（package/feeds/passwall2/.../node_list.htm）做 fixture，更贴近真页面
