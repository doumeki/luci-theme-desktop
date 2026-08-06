# Mobile Adaptation Spec — luci-theme-desktop

> 移动端适配规格说明（先写 spec，后实现）
> 状态：Draft · 2026-08-02
> **对应版本：0.1.0-18+（开发中，尚未集成线上；移动 demo 见 dev.html?mobile=1 / mobile-demo.html）**

## 1. 背景与目标

桌面主题在手机/平板浏览器上目前**不可用**：
- 布局固定像素、无任何主题自有响应式断点
- 交互全部依赖 hover / 双击 / mousedown 拖拽 —— 触摸设备全部失效
- 视口禁用了用户缩放（`user-scalable=0`）
- 窗口系统（多窗口层叠、拖拽、缩放）在手机上没有意义

**目标**：
1. **P0 — 可用**：手机浏览器能打开主题、进入任意 LuCI 页面、完成基本配置操作
2. **P1 — 顺手**：触摸交互符合移动端习惯（大点击目标、全屏窗口、底部/顶部导航、手势返回）
3. **P2 — 打磨**：平板横屏体验、桌面/移动平滑过渡

**范围**：只改主题自身（CSS + JS + 模板）。LuCI 页面内容（iframe 内）的响应式由 LuCI 官方 CSS（cascade.css 已有 480/500px 断点）负责 —— 主题不重写它，只保证 iframe 容器正确。

## 2. 现状诊断

| 问题 | 位置 | 移动端后果 |
|---|---|---|
| 无响应式断点 | shell.css / window.css / taskbar.css / startmenu.css / widget.css / embedded.css（零 `@media`） | 布局溢出、元素错位 |
| hover 依赖 | 开始菜单、右键菜单、按钮样式 | 触摸无 hover，菜单打不开 |
| 双击依赖 | 图标打开（dblclick）、窗口最大化 | 触摸双击困难 |
| mousedown 拖拽 | 窗口、图标、widget、设置面板（PanelHelper） | 触摸完全无效 |
| `user-scalable=0` | header.htm viewport | 小字体无法放大 |
| iframe 滚动 | 窗口 body 内嵌 iframe 滚动 | 手机上滚动区域冲突（页面 vs iframe 双滚动） |
| 多窗口 | WM 层叠/聚焦/z-index | 手机上无意义且难操作 |

## 3. 设计原则

1. **降级而非重写**：桌面模式完全保留；移动端是同一套代码的降级视图（CSS 断点 + 少量 JS 分支），不引入第二套页面
2. **移动端 = 单窗口**：一次只显示一个窗口，全屏；无拖拽、无缩放、无层叠
3. **触摸优先**：点击目标 ≥ 44×44px；一切 hover 行为改为 tap；一切 dblclick 改为单击
4. **系统惯例**：底部任务栏（类 Android/iOS 手势条）+ 全屏开始菜单（抽屉式）+ 返回手势（Android back / 滑动返回）
5. **iframe 优先**：移动端的主任务是"打开配置页面干活"，桌面装饰（widget、图标）降级/隐藏

## 4. 交互模型（按组件）

### 4.1 断点与检测

```
移动模式触发：@media (max-width: 768px) 或 (pointer: coarse)
```

- CSS：`@media (max-width: 768px)` 覆盖所有主题 css
- JS：`window.__IS_MOBILE__ = matchMedia('(max-width: 768px)').matches || matchMedia('(pointer: coarse)').matches`
- 视口：`user-scalable=0` 改为允许缩放（保留 `width=device-width, initial-scale=1.0`，去掉 `maximum-scale` 限制）

### 4.2 窗口（wm.js）

| 行为 | 移动端 |
|---|---|
| 打开 | 全屏（`inset:0`，无边框圆角阴影） |
| 标题栏 | 保留（显示 app 名 + 关闭），无拖拽 |
| 最大化/还原 | 无意义，隐藏按钮 |
| 多窗口 | 打开新窗口 = 替换当前（或收进"最近"列表） |
| iframe | 占满窗口；滚动交给 iframe 内容（`-webkit-overflow-scrolling: touch`） |
| 返回 | Android back（`history` 监听 / `popstate`）关闭窗口或回上一窗口 |

### 4.3 任务栏（taskbar.js / shell.css）

- 固定**底部**（桌面在顶部），高度 48px
- 窗口按钮：只显示当前窗口（或收起的"窗口"按钮 + 抽屉列表）
- 时钟：保留（小号）
- 通知 ▲ / 自动刷新 / 显示桌面：**隐藏**（移动端无意义）
- 开始按钮：保留，打开全屏开始菜单

### 4.4 开始菜单（startmenu.js）

- 全屏抽屉（从底部滑入，或从左侧滑入）
- 分类 → 展开式列表（替代 hover 子菜单）
- 搜索框保留（移动键盘友好）
- 菜单项高度 ≥ 44px

### 4.5 桌面（desktop.js / shell.css）

- 图标：**隐藏或网格化**（P0 隐藏，P1 做成可横向滚动网格）
- 单击打开（替代 dblclick）
- 右键菜单：长按（`contextmenu` 事件在移动端=长按 ✓ 原生支持）或隐藏
- 壁纸：不变

### 4.6 桌面组件 widget（widget.js）

- 移动端**默认隐藏**（P0）；P1 可选在底部一行展示（sticky-note 等纯展示类）
- 禁用拖拽/缩放/点击穿透逻辑

### 4.7 设置面板（themesettings.js / PanelHelper）

- 全屏 sheet（从底部滑入，`position:fixed; inset:0`）
- 禁拖拽/缩放（PanelHelper 移动端 no-op）
- tab 按钮高度 ≥ 44px

### 4.8 通知 toast（tray.js）

- 位置：从底部（任务栏上方）弹出，宽度近全屏
- 点击目标（关闭/操作按钮）≥ 44px

### 4.9 iframe 链接/表单（iframe-bridge.js）

- 现有拦截逻辑不变（embed=1 注入、li tab 委托）
- 新增：移动端链接点击不做任何特殊处理（避免破坏 LuCI 自身的移动适配）

## 5. 技术方案

### 5.1 CSS

- 新文件 `files/htdocs/css/mobile.css`（独立断点文件，shell 分支按需加载或全量加载）
- 或在各 css 文件末尾追加 `@media (max-width: 768px)` 块（推荐：集中到 mobile.css，减少改动面）
- `touch-action` 统一设置：`html.touch { touch-action: manipulation; }`（消除 300ms 延迟 / 双击缩放）

### 5.2 JS

- `shell.js` boot：检测移动 → `document.documentElement.classList.add('touch')` + `window.__IS_MOBILE__`
- `wm.js`：移动分支（全屏、无拖拽、单窗口替换）
- `PanelHelper`：`if (__IS_MOBILE__) return;`（禁拖拽缩放）
- `desktop.js`：移动分支（图标处理）
- 双击检测（wm.js 手动 dblclick）：移动端跳过
- 拖拽相关（widget、图标、窗口）：移动端所有 mousedown 拖拽 no-op

### 5.3 模板（header.htm）

- viewport 调整（允许缩放）
- shell 分支加载 mobile.css
- （可选）`<meta name="theme-color">` 已存在 ✓

### 5.4 桌面模式不受影响

- 所有改动都在 `@media` 或 `__IS_MOBILE__` 分支内
- 桌面回归测试（现有 287 个测试 + 手动）保持通过

## 6. 里程碑

### P0 — 可用（核心）
- [ ] viewport 允许缩放 + mobile.css 骨架 + `touch` class
- [ ] 窗口全屏化 + 无拖拽 + 单窗口
- [ ] 开始菜单全屏抽屉 + 分类展开
- [ ] 任务栏底部化 + 精简（隐藏桌面模式专用按钮）
- [ ] 设置面板全屏 sheet
- [ ] iframe 滚动修复
- [ ] 桌面图标 P0 隐藏（右键菜单随之隐藏）

### P1 — 顺手
- [ ] 单击打开图标（网格化桌面）
- [ ] Android back 支持（窗口/菜单层级返回）
- [ ] toast 底部全宽 + 大点击目标
- [ ] 长按 = 右键（图标/窗口上下文）
- [ ] widget 移动端展示模式（可选一行）
- [ ] 触摸反馈（:active 高亮、ripple 轻量）

### P2 — 打磨
- [ ] 平板横屏（768-1024px）两栏（桌面图标左、窗口右）
- [ ] 主题设置面板移动端专属布局（颜色选择器大触控）
- [ ] 桌面/移动动态切换（旋转、窗口 resize 无刷新）
- [ ] 手势：边缘滑动返回

## 7. 测试方案

| 层 | 方法 |
|---|---|
| 单元/集成 | 现有 headless 测试套件扩展：`__IS_MOBILE__` 分支测试（mock matchMedia） |
| 布局 | Firefox DevTools 响应式模式（375×667 / 768×1024 / 1024×768）截图对比 |
| 真机 | 手机浏览器实测：打开应用页、表单保存、tab 切换、设置面板 |
| 回归 | 桌面模式全流程不受影响（现有 287 测试 + 手动） |

## 8. 不做的事（明确排除）

- 不重写 LuCI 页面内容（iframe 内部）的移动适配 —— 那是 LuCI 官方 CSS 的职责
- 不做独立移动端 URL/页面（同源同一页面，靠断点降级）
- 不做 PWA/离线（另有议题）
- 不做触控手势的复杂动画（跟随系统默认即可）
