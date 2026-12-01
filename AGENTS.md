# AGENTS.md — AI 开发指引

> 本文档给使用 AI 编程工具（Cursor / Claude Code / Copilot 等）的开发者。
> 目标是让 AI 在改代码前 5 分钟内理解架构与约定，避免重复踩坑。

## 项目一句话

OpenWrt LuCI 的**桌面操作系统风格主题**：持久桌面外壳（任务栏、开始菜单、
窗口管理器、桌面 widget），所有 LuCI 页面在 iframe 窗口内加载
（`?embed=1` 区分外壳/内容渲染）。

## 快速验证

```sh
node tests/run-headless.js         # 单元测试（Node + Firefox + geckodriver）
node tests/layout-contract.js      # 布局契约（页面快照 × 多个视口宽度）
```

## 目录约定

- `doc/` — 维护者本地的内部资料目录（构建、部署、排查记录等），已在 `.gitignore`
  中，**不随仓库发布**；克隆下来没有这个目录属正常，忽略即可。
- `docs/` — 随仓库发布的文档（功能说明、格式约定、测试手册入口）。
- `plans/` — 设计计划（若存在）。

## 架构要点（改代码前必读）

1. **双 runtime 单包**：同一 ipk 同时装 ucode（`.ut`）与 Lua（`.htm`）模板，
   LuCI 按 runtime 自动选。**模板改动必须双份同步**：
   `files/usr/share/ucode/luci/template/themes/desktop/*.ut` ↔ `files/templates/*.htm`
   （footer/header/sysauth 三对）。
2. **controller 是 Lua**（`files/controller/desktop.lua`），平台差异全部收敛在
   `luci.desktop.runtime`（runtime.lua）：`isUcode() / cookieName() / sessionValid()
   / getChanges() / apply() / revert()`。**必须函数内 require**——modulecache 的
   字节码缓存会让模块级 local 变 nil，这是经典坑。
   **cookie 名随 runtime，不随固件**：`cookieName()` 是唯一权威
   （Lua→`sysauth`，ucode→`sysauth_http`）；探针读登录响应的真实 `Set-Cookie`，
   不要按固件名猜。
3. **前端**：`window.LuCIDesktop` 命名空间。模块划分（`files/htdocs/js/`）：
   - `shell.js` — boot 流程、开始菜单、通知
   - `wm.js` — 窗口管理器（open/close/focus/拖拽/标题）
   - `taskbar.js` — 任务栏、auto-refresh 开关（会话级）
   - `desktop.js` — 桌面门面：转发 `window.Desktop` 公共 API + 组合 init
   - `desktop-state.js` — 共享状态 `pinnedItems`/`hiddenIcons`/`iconLayout`
   - `desktop-icons.js` — 图标渲染/网格碰撞布局、图标选择器、quantum 拖拽
   - `desktop-menus.js` — 三套右键菜单 + 自定义链接对话框
   - `desktop-links.js` — 自定义 URL（normalize/resolve/open）+ 幽灵清理豁免
   - `mobile.js` — 移动端（switcher、无多窗口）
   - `widget.js` + `widgets/` — 桌面 widget 框架与组件
   - `iframe-bridge.js` — iframe 注入（隐藏 chrome、链接拦截、XHR 轮询控制、
     auto-refresh 广播、ttyd iframe 撑高）
4. **配置存储**：UCI `desktop` 配置（settings/widgets/pins/hidden/mobile_*）；
   便笺存 JSON 文件 `/etc/luci-theme-desktop/stickysync.json`（原子写，非 UCI）。
   种子默认配置在 `files/30_luci-theme-desktop`（`CONFIG_VERSION` 控制是否重写，
   **不要随意 bump**——会覆盖用户已有配置）。
5. **`__LUCI_RUNTIME__`**：footer 双模板注入（`ucode`/`lua`），前端按 runtime
   选路径。注入时机在 desktop.js 注册**之后**——依赖它的逻辑必须延迟解析或由
   shell.js boot 触发。
6. **依赖**：`luci-base + luci-lua-runtime`（Makefile DEPENDS，安装自动带上；
   controller 是 Lua 的，纯 ucode LuCI 不装兼容层则 controller 不加载——
   changes/* 403/HTML、保存静默失败；缺时手动
   `opkg install luci-lua-runtime` / `apk add luci-lua-runtime`）。

## 开发约定

- 改 JS 后跑 `node tests/run-headless.js`；新增测试文件要加进
  `tests/js/test-runner.html` 的 script 列表，漏加会被自动对照检查 fail
  （磁盘上的 `tests/js/*.test.js` 与清单多、少、重复都报错）。
- 改界面文案 = **只改 dict**（`files/htdocs/js/i18n.js` 的 `zh_cn` 块）+ 跑
  `node tools/gen-i18n.js` 生成 pot/po（dict 是唯一来源，改了没重生成会 fail）。
  不要手改 pot/po。
- 改模板/controller 后跑部署冒烟（`deploy-theme.sh` 自带：主题身份 / changes JSON）。
- 版本号：`Makefile` 的 `PKG_RELEASE` +1，提交信息用英文并注明版本。
- 只在本仓库操作，不要 `git add -A`（外层是更大的构建树）。

## 踩坑速查（AI 高频翻车点）

| 坑 | 对策 |
|---|---|
| 模板只改了一份 | `.ut` 与 `.htm` 双份同步 |
| controller 模块级 require | 函数体内 require（幂等） |
| ucode 模板用字符串方法 | 用 `match()` 正则（ucode 无 `.to_lower()` 等） |
| 布局测不出窄屏问题 | headless 视口下限 500px——测窄屏把 iframe 压到 390px |
| 第三方应用表格改不动 | 某些应用的行是 `tr{display:flex;flex-wrap:wrap}`，`table-layout` 无效 |
| i18n 报错/缺翻译 | 只改 `i18n.js` 的 dict → 跑 `node tools/gen-i18n.js` |
| widget 样式越渲染越乱 | 静态样式进 `widget.css`，动态值走内联/`--var`；**禁止 `el.style.cssText +=` 累加**（render 必须幂等） |
| 改了代码没生效（Lua track） | 清 `/tmp/luci-modulecache` + 重启 uhttpd |
| 按固件名推断 cookie 名 | 只问 runtime 的 `cookieName()`；探针读真实 `Set-Cookie` |
| geckodriver 残留 | 按端口 kill 残留（`[g]eckodriver --port` 模式）；不要裸 `pkill -f firefox` |
| ttyd 页面 iframe 不撑满 | 新版 luci-app-ttyd 的 iframe 是 JS 延迟注入——`fitTtydIframe` 有重试 |
| 弹出层开到屏幕外 | 先渲染再测量（空菜单量到 0×0）；宽高都夹进视口；统一入口 `_makeMenu(x,y,html)` |
| 子菜单方向不翻 | 右边缘翻到左侧（`.sub-left`），`mouseenter` 用捕获阶段监听 |
| 二级菜单移过去就没了 | 隐藏延迟：`.context-submenu` 保持 `display:block` + `visibility:hidden`（`transition: visibility 0s linear .2s`），显示那条不延迟 |
| 改 URL 丢图标/位置 | 图标、格子位置、隐藏状态按 URL 存，改 URL 要迁移（`_moveLinkMeta`） |
| 自定义 pin 被当幽灵删 | 不在菜单树里的 pin 要 `custom:true` 豁免（pins/hidden/icon_layout 三处） |
| 凭空假设手势门槛 | 先按真实视口实测再定约束（列表是否滚动会决定门槛是否失效） |
| 外壳模式没有 fonts.css | 外壳分支只链 shell/window/taskbar/startmenu/icon-picker/widget/mobile.css——`cascade.css`/`fonts.css` 只在 embed 分支；外壳要用图标字体需在 `startmenu.css` 自声明 `@font-face` |
| 加分类图标要改两处 | 单一来源 `startmenu.js` 的 `CAT_ICONS`（`slug → {g,c}`）+ CSS 通用 `[data-glyph]::before` |
| contenteditable 取值 | 别用 `textContent`（Enter 产生块级子元素），按 DOM 形状序列化 |

## 测试分层

- **L1**：`node tests/run-headless.js` — 浏览器单元测试 + 静态门禁（无需设备，CI 跑）
- **L2**：`tests/lua/test-runtime.lua` — runtime 抽象层（需在 OpenWrt 环境运行）
- **L3**：`probe/` — 部署/冒烟/真机探针（可选；需自备设备，配置用 `.local-env.example` 模板）

详见 `tests/README.md`。

## 更多文档

- `tests/README.md` — 测试手册（三级别、CI）
