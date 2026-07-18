# LuCI Desktop 主题 — 实施计划（TDD）

## 背景

基于 **iframe shell** 方案，为 OpenWrt 构建一个桌面操作系统风格的 LuCI 主题。
主题一次性渲染持久的桌面外壳（任务栏、开始菜单、窗口管理器），
之后所有 LuCI 页面都在可拖拽的 iframe 窗口中加载 —— 消除全局刷新，
同时**零改动 LuCI 后端代码**。

**项目:** 5.4LEDE (Lean-lede), Linux 6.12, x86_64, LuCI 24.10 ucode
**路由器:** 192.0.2.1, AMD Ryzen 7 9800X3D
**约束:** 所有自定义内容通过 `patches/` 系统 + `diy.sh` 管理，theme 包放 `package/custom/`

### 源码分析结论

- **不存在任何 iframe/SPA 主题** —— 这是全新领域
- **模板变量**: `media` (`/luci-static/<name>`), `resource` (`/luci-static/resources`), `theme`, `controller`, `url()`, `token` (CSRF)
- **xhr.js** (240行，纯JS) 提供 `XHR.get/post/poll/send_form` —— shell 中可直接使用
- **cbi.js** (1542行) 处理表单验证 —— 在 iframe 内无需改动即可正常工作
- **所有导航都是整页刷新** —— 无 SPA/History API。我们通过向 iframe 注入 JS 来拦截
- **同源 iframe** 自动共享 session cookie —— CSRF token 和认证透明传递
- **uhttpd** 可能设置 `X-Frame-Options`，同源 iframe 通常不受影响

---

## 架构决策: `?embed=1` 查询参数

iframe 内加载的 LuCI 页面 URL 会追加 `?embed=1`。
主题的 `header.htm` 和 `footer.htm` 在服务端检查此参数：

- **无 `?embed=1`** → 渲染完整桌面外壳（任务栏、桌面、窗口容器）
- **有 `?embed=1`** → 渲染最小化 chrome（仅 CSS 链接，无导航、无菜单）

这避免了外壳递归嵌套，保持 iframe 内页面干净。
模板中检测: `luci.http.formvalue('embed') == '1'`

---

## TDD 测试策略

### 测试分层

```
┌─────────────────────────────────────────────────┐
│ E2E: Puppeteer 驱动路由器浏览器测试              │
│   (完整桌面 → 开窗口 → 拖拽 → 提交表单)          │
├─────────────────────────────────────────────────┤
│ 集成测试: 路由器上 curl + JS DOM 验证             │
│   (header.htm 渲染验证 / embed 模式切换)         │
├─────────────────────────────────────────────────┤
│ JS 单元测试: Node.js + jsdom                     │
│   (wm.js / iframe-bridge.js / taskbar.js ...)   │
├─────────────────────────────────────────────────┤
│ Lua 模板单元测试: 路由器上 luci 直接 require      │
│   (menu 序列化 / embed 检测逻辑)                 │
└─────────────────────────────────────────────────┘
```

### 测试目录结构

```
memory/desktop-theme-plan.md          # 本文件
package/custom/luci-theme-desktop/
├── tests/                            # 测试文件（随主题包一起，但不安装到路由器）
│   ├── js/                           # JS 单元测试
│   │   ├── test-runner.html          # 浏览器内测试运行器
│   │   ├── wm.test.js               # 窗口管理器测试
│   │   ├── iframe-bridge.test.js    # iframe 桥接测试
│   │   ├── taskbar.test.js          # 任务栏测试
│   │   └── startmenu.test.js        # 开始菜单测试
│   ├── lua/                          # Lua 模板测试
│   │   └── test-template.lua        # 模板渲染验证脚本
│   └── e2e/                          # 端到端测试
│       └── desktop.spec.js          # Puppeteer 测试脚本
└── files/...                         # 主题源文件
```

### TDD 循环

每个阶段遵循:

```
1. 写失败的测试（RED）
2. 写最小实现让测试通过（GREEN）
3. 重构清理（REFACTOR）
4. 确保所有旧测试仍然通过（回归）
```

### 每阶段的测试先行要求

在开始实现任何模块之前，先写出该模块的测试文件，
明确预期行为的接口契约。

---

## 文件清单

全部放在 `package/custom/luci-theme-desktop/` 下:

```
luci-theme-desktop/
├── Makefile
├── files/
│   ├── 30_luci-theme-desktop         # uci-defaults 注册脚本
│   ├── templates/
│   │   ├── header.htm                # ~200行 Lua+HTML
│   │   └── footer.htm                # ~30行
│   └── htdocs/
│       ├── css/
│       │   ├── shell.css             # 桌面布局（壁纸、定位）
│       │   ├── window.css            # 窗口 chrome：标题栏、边框、玻璃效果
│       │   ├── taskbar.css           # 底部任务栏
│       │   ├── startmenu.css         # 开始菜单弹出面板
│       │   └── embedded.css          # embed 模式样式（最小化）
│       ├── js/
│       │   ├── shell.js              # 入口：初始化所有模块
│       │   ├── wm.js                 # 窗口管理器：创建/关闭/拖拽/缩放/层叠
│       │   ├── iframe-bridge.js      # Chrome 抑制 + 链接拦截
│       │   ├── taskbar.js            # 任务栏按钮 + 时钟 + 托盘
│       │   ├── startmenu.js          # 从 LuCI 节点树构建开始菜单
│       │   └── desktop.js            # 壁纸 + 快捷方式图标 + 右键菜单
│       ├── img/
│       │   └── wallpaper.svg
│       └── favicon.ico
└── tests/                            # 测试文件（不安装到路由器）
    ├── js/
    │   ├── test-runner.html          # 浏览器内测试运行器
    │   ├── wm.test.js
    │   ├── iframe-bridge.test.js
    │   ├── taskbar.test.js
    │   └── startmenu.test.js
    ├── lua/
    │   └── test-template.lua
    └── e2e/
        └── desktop.spec.js
```

---

## 实施阶段

### 阶段 1: 包骨架 + 测试基础设施

**目标:** 可编译的空主题包，加上测试框架搭建。

**先写测试:**
- `tests/js/test-runner.html` — 浏览器内运行器：加载所有 `*.test.js`，内嵌断言库，在页面上渲染通过/失败结果
- `tests/lua/test-template.lua` — 在路由器上运行的 Lua 脚本：
  ```lua
  #!/usr/bin/lua
  -- 验证 header.htm 可被 require 且不报语法错误
  -- 验证 ?embed=1 参数检测逻辑
  local http = {formvalue = function(k) return nil end}  -- mock
  -- ... 断言 ...
  ```

**实现:**
- `Makefile` — 参考 `luci-theme-atmaterial` 的结构，使用 `$(INCLUDE_DIR)/package.mk`
- `files/30_luci-theme-desktop` — uci batch 注册主题
- `files/templates/header.htm` — 最小化：渲染 `<html><head>` 链接 CSS，`<body>`
- `files/templates/footer.htm` — 闭合 `</body></html>`

**验证:**
- `make package/custom/luci-theme-desktop/compile` 无错误
- 安装后 LuCI → 系统 → 语言和界面 → 选择 Desktop Theme，页面正常渲染
- `test-runner.html` 在浏览器中可加载（此时无测试，显示 0/0）

---

### 阶段 2: `?embed=1` 检测 + 双模式模板

**目标:** 同一个 header/footer 根据 embed 参数渲染不同内容。

**先写测试:**
- `tests/js/wm.test.js` — 暂不写（窗口管理器测试在阶段3）
- `tests/lua/test-template.lua` — 扩展，加入 embed 检测测试:
  ```lua
  -- 模拟 http.formvalue('embed') 返回 nil → 应输出 desktop shell HTML
  -- 模拟 http.formvalue('embed') 返回 '1' → 应输出 embedded 模式 HTML
  -- 验证 embedded 模式下不出现 #desktop, #taskbar, #start-menu
  -- 验证 shell 模式下必须出现以上元素
  ```

**实现:**
- `header.htm` 顶部加入 Lua 代码:
  ```lua
  <% local embed = (luci.http.formvalue('embed') or '') == '1' %>
  ```
- 根据 `embed` 变量分支输出不同 HTML
- `footer.htm` 同样双模式

**验证:**
- `test-template.lua` 在路由器上运行，断言 embed 检测逻辑正确
- 正常加载 LuCI 页面 → 看到外壳布局
- 追加 `?embed=1` → 看到无导航的最小化页面

---

### 阶段 3: 窗口管理器 (`wm.js`)

**目标:** 创建、销毁、拖拽、缩放、最小化、最大化、聚焦包含 iframe 的窗口。

**先写测试 (`tests/js/wm.test.js`):**
```javascript
// 测试套件: WM（窗口管理器）
describe('WM', function() {
  beforeEach(function() {
    // 创建测试 DOM 骨架
    document.body.innerHTML = '<div id="window-container"></div>';
    LuCIDesktop.boot(); // 或 WM.init()
  });

  describe('.open(url, title)', function() {
    it('应该在 #window-container 中创建一个 .window 元素', ...);
    it('应该生成唯一的 data-window-id', ...);
    it('应该创建包含指定 title 的标题栏', ...);
    it('应该创建包含 ?embed=1 的 iframe src', ...);
    it('应该返回 windowId', ...);
    it('应该在任务栏注册该窗口', ...);
  });

  describe('.close(id)', function() {
    it('应该从 DOM 中移除窗口元素', ...);
    it('应该从 windows{} 映射中移除', ...);
    it('应该从任务栏移除对应按钮', ...);
    it('关闭不存在窗口时应该静默无操作', ...);
  });

  describe('.focus(id)', function() {
    it('应该更新 activeWindow', ...);
    it('应该提升窗口 z-index 到全局最大值', ...);
    it('应该在任务栏高亮对应按钮', ...);
  });

  describe('.minimize(id) / .restore(id)', function() {
    it('最小化后窗口应该 display:none', ...);
    it('恢复后窗口应该重新可见', ...);
    it('最小化后任务栏按钮应该变暗', ...);
  });

  describe('拖拽', function() {
    it('mousedown 在标题栏上应该开始拖拽', ...);
    it('mousemove 应该更新 left/top', ...);
    it('mouseup 应该停止拖拽', ...);
    it('拖拽不应超出视口边界（可选约束）', ...);
  });

  describe('缩放', function() {
    it('mousedown 在缩放手柄上应该开始缩放', ...);
    it('mousemove 应该更新 width/height', ...);
    it('窗口不应小于 min-width/min-height', ...);
  });

  describe('.getEmbedUrl(url)', function() {
    it('无查询参数时追加 ?embed=1', ...);
    it('有查询参数时追加 &embed=1', ...);
    it('已有 embed=1 时不去重追加', ...);
  });

  describe('级联定位', function() {
    it('第一个窗口应定位在默认位置', ...);
    it('第二个窗口应偏移 +30,+30', ...);
    it('超出视口时应重置到起始位置', ...);
  });
});
```

**实现:**
- `wm.js` — 窗口 DOM 结构:
  ```html
  <div class="window" data-window-id="..." style="left:X;top:Y;width:W;height:H;z-index:Z">
    <div class="window-titlebar">
      <span class="window-title">页面标题</span>
      <div class="window-controls">
        <button class="btn-minimize">─</button>
        <button class="btn-maximize">□</button>
        <button class="btn-close">✕</button>
      </div>
    </div>
    <div class="window-body">
      <iframe src="/cgi-bin/luci/admin/...?embed=1"></iframe>
    </div>
    <!-- 8 个方向缩放手柄 -->
  </div>
  ```
- 拖拽: 标题栏 `mousedown` → document 级别 `mousemove`/`mouseup` → 更新 `left`/`top`
- 缩放: 8 方向手柄 (N/S/E/W/NE/NW/SE/SW)
- 层叠: 全局 `zIndexCounter` 递增
- 级联: 新窗口偏移 (+30px, +30px)

**验证:**
- `test-runner.html` 中所有 wm.test.js 测试通过
- 浏览器交互验证: 打开多窗口、拖拽、缩放、最小化/最大化/关闭

---

### 阶段 4: Iframe 桥接 (`iframe-bridge.js`)

**目标:** 隐藏 iframe 内部 chrome，拦截导航链接，启用 shell↔iframe 消息通信。

**先写测试 (`tests/js/iframe-bridge.test.js`):**
```javascript
describe('IframeBridge', function() {
  describe('injectChromeHider(iframe)', function() {
    it('应该向 iframe contentDocument.head 注入 <style>', ...);
    it('注入的 CSS 应该隐藏 header, .main-left, footer', ...);
    it('.main-right margin-left 应该为 0', ...);
  });

  describe('injectLinkInterceptor(iframe, winId)', function() {
    it('应该拦截 /cgi-bin/luci/... 链接的点击', ...);
    it('应该拦截 /admin/... 相对路径', ...);
    it('不应该拦截 #hash 链接', ...);
    it('不应该拦截 javascript: 链接', ...);
    it('不应该拦截外部 https://... 链接', ...);
    it('被拦截时应该 postMessage open-window 到父窗口', ...);
  });

  describe('getEmbedUrl(url)', function() {
    // 同 wm.js 中的测试，放在 bridge 或 wm 中
  });

  describe('postMessage 协议', function() {
    it('收到 open-window 消息应该调用 WM.open', ...);
    it('收到 set-title 消息应该更新窗口标题栏', ...);
    it('收到 uci-changed 消息应该更新任务栏指示器', ...);
  });

  describe('登录检测', function() {
    it('iframe 重定向到登录页时应该通知外壳', ...);
    it('登出时应该关闭所有窗口', ...);
  });
});
```

**实现:**
- 每个 iframe `load` 事件时注入 CSS 隐藏 chrome
- 注入捕获阶段 click 监听器拦截导航链接
- postMessage 协议:
  | 方向 | Type | Payload |
  |------|------|---------|
  | iframe→shell | `open-window` | `{url, title}` |
  | iframe→shell | `set-title` | `{title}` |
  | iframe→shell | `uci-changed` | `{count}` |
  | shell→iframe | `focus` | `{}` |
  | shell→iframe | `close` | `{}` |

**验证:**
- `test-runner.html` 中 iframe-bridge.test.js 测试通过
- 浏览器交互: iframe 内链接点击 → 新窗口打开，表单提交正常

---

### 阶段 5: 任务栏 + 开始菜单 + 桌面图标

**目标:** 完整的桌面交互体验。

**先写测试 (`tests/js/taskbar.test.js`):**
```javascript
describe('Taskbar', function() {
  describe('初始化', function() {
    it('应该渲染 #taskbar 包含 start-button, window-list, tray', ...);
    it('时钟应该显示当前时间', ...);
  });
  describe('addWindow(winId, title)', function() {
    it('应该在 window-list 中创建按钮', ...);
    it('按钮文本应该截断过长标题', ...);
  });
  describe('removeWindow(winId)', function() {
    it('应该从 window-list 移除按钮', ...);
  });
  describe('setActive(winId)', function() {
    it('应该高亮对应按钮', ...);
    it('应该取消之前活跃按钮的高亮', ...);
  });
  describe('按钮点击行为', function() {
    it('点击非活跃窗口按钮 → WM.focus(winId)', ...);
    it('点击活跃窗口按钮 → WM.minimize(winId)', ...);
  });
  describe('时钟', function() {
    it('应该每30秒更新显示', ...);
  });
});
```

**先写测试 (`tests/js/startmenu.test.js`):**
```javascript
describe('StartMenu', function() {
  beforeEach(function() {
    window.LuCIMenuData = [
      {title:'状态', id:'status', subs:[
        {title:'概览', href:'/admin/status/overview'},
        {title:'路由表', href:'/admin/status/routes'}
      ]},
      {title:'系统', id:'system', href:'/admin/system/admin'}
    ];
  });
  describe('toggle()', function() {
    it('隐藏时调用 → 显示菜单', ...);
    it('显示时调用 → 隐藏菜单', ...);
  });
  describe('render()', function() {
    it('应该基于 LuCIMenuData 渲染分类列表', ...);
    it('应该渲染每个分类的子项', ...);
    it('点击子项应该调用 WM.open 并关闭菜单', ...);
  });
  describe('搜索', function() {
    it('输入搜索词应该过滤菜单项', ...);
  });
  describe('关闭', function() {
    it('点击外部 → 关闭', ...);
    it('按 Escape → 关闭', ...);
  });
});
```

**实现:**
- `taskbar.js` — 底部栏: 开始 + 窗口列表 + 时钟
- `startmenu.js` — 双栏开始菜单，搜索过滤
- `desktop.js` — 壁纸 + 快捷方式图标 + 双击打开 + 右键菜单

**验证:**
- 所有 taskbar/startmenu test 通过
- 浏览器交互: 完整工作流 —— 开始菜单 → 打开窗口 → 任务栏按钮 → 最小化/聚焦

---

### 阶段 6: CSS 设计系统

**目标:** 所有样式表，视觉上像一个真正的桌面 OS。

**测试方式:**
CSS 层的"测试"主要是视觉回归，用 Puppeteer 截图对比。此阶段没有传统意义的单元测试，但有验证清单。

**先写测试 (`tests/e2e/desktop.spec.js`):**
```javascript
// Puppeteer 端到端测试
describe('Desktop Theme E2E', function() {
  before(async function() {
    await page.goto('https://192.0.2.1/');
    // 假设已登录
  });

  it('应该渲染桌面外壳（任务栏 + 开始按钮 + 桌面区域）', async () => {
    const taskbar = await page.$('#desktop-taskbar');
    expect(taskbar).not.toBeNull();
    const startBtn = await page.$('#taskbar-start-button');
    expect(startBtn).not.toBeNull();
    const desktop = await page.$('#desktop');
    expect(desktop).not.toBeNull();
  });

  it('开始按钮点击后应该显示开始菜单', async () => {
    await page.click('#taskbar-start-button');
    const menu = await page.$('#desktop-startmenu');
    const visible = await menu.isIntersectingViewport();
    expect(visible).toBe(true);
  });

  it('点击菜单项应该打开窗口', async () => {
    // 点击第一个菜单项
    await page.click('#desktop-startmenu .menu-item:first-child');
    const windows = await page.$$('.desktop-window');
    expect(windows.length).toBeGreaterThan(0);
  });

  it('窗口应该可拖拽', async () => {
    const titlebar = await page.$('.desktop-window .desktop-window-titlebar');
    const bbox = await titlebar.boundingBox();
    await page.mouse.move(bbox.x + 10, bbox.y + 10);
    await page.mouse.down();
    await page.mouse.move(bbox.x + 100, bbox.y + 100);
    await page.mouse.up();
    const win = await page.$('.desktop-window');
    const {left, top} = await win.boundingBox();
    // 位置应该改变了
    expect(left).not.toEqual(originalLeft);
  });

  it('窗口应该可关闭', async () => {
    await page.click('.desktop-window .btn-close');
    const windows = await page.$$('.desktop-window');
    expect(windows.length).toBe(0);
  });

  it('多个窗口应该可以层叠', ...);
  it('移动端视图应该回退到标准布局', ...);
});
```

**实现:**
- CSS 自定义属性设计令牌
- 窗口 chrome（标题栏、按钮、阴影、玻璃效果）
- 任务栏（固定底部、模糊背景）
- 开始菜单（弹出面板、分类列表、搜索框）
- 桌面（壁纸、图标网格、右键菜单）
- embed 模式（最小化样式，仅 for iframe 内页面）

**验证:**
- 视觉检查: 在路由器上激活主题，浏览器截图对比
- Puppeteer 测试通过

---

### 阶段 7: 集成 + 路由部署

**目标:** 将主题接入 `diy.sh` patch 系统，确保完整的编译-安装-激活链路。

- 在 `feeds.conf.custom` 或 diy.sh 中加入 `package/custom/` 源的索引
- 在 `diy.sh` 中加入构建后复制逻辑（如需要）
- 编写路由器上的集成测试脚本 `tests/lua/test-integration.lua`:
  ```lua
  -- 1. SSH 到路由器验证 header.htm 存在
  -- 2. curl 验证 shell 模式 HTML 包含 #desktop
  -- 3. curl '?embed=1' 验证不包含 #desktop
  -- 4. 验证 uci 配置正确
  ```

**验证:**
- `./diy.sh` → 选 1 打补丁 → `make package/custom/luci-theme-desktop/compile` 成功
- 路由器安装后完整工作流正常

---

### 阶段 8: 打磨

- 登录页处理
- 移动端响应式回退
- 窗口动画过渡
- 键盘快捷键
- 错误状态处理
- 未保存变更指示器

---

## CSS 设计系统

```css
:root {
  --win-titlebar-bg: #1a1a2e;
  --win-titlebar-fg: #e0e0e0;
  --win-titlebar-height: 32px;
  --win-border-radius: 8px;
  --win-shadow: 0 8px 32px rgba(0,0,0,0.4);
  --win-body-bg: #f5f6fa;
  --taskbar-height: 42px;
  --taskbar-bg: rgba(16, 16, 32, 0.92);
  --taskbar-fg: #ccc;
  --desktop-bg: #0d1117;
  --startmenu-bg: rgba(26, 26, 46, 0.96);
  --startmenu-width: 360px;
  --startmenu-height: 520px;
}
```

---

## JS 模块架构

全局命名空间 `window.LuCIDesktop`:

```
LuCIDesktop
├── .boot()                   # 入口（footer.htm 调用）
├── .windows{}                # winId → 窗口对象映射
├── .nextZIndex               # z-index 计数器
├── .subsystems{}             # 注册的子系统
├── .register(name, impl)     # 子系统注册
└── WM (窗口管理器)
    ├── .open(url, title)     # 创建窗口 + iframe
    ├── .close(id)
    ├── .focus(id)
    ├── .minimize/restore/toggleMaximize(id)
    └── .getEmbedUrl(url)
```

所有 JS 纯原生实现，无 jQuery 依赖。

---

## 测试运行命令

```bash
# JS 单元测试（在开发机上用浏览器打开）
firefox package/custom/luci-theme-desktop/tests/js/test-runner.html

# Lua 模板测试（在路由器上）
ssh root@192.0.2.1 'lua /usr/lib/lua/luci/view/themes/desktop/../../tests/test-template.lua'

# E2E 测试（开发机）
cd package/custom/luci-theme-desktop/tests/e2e
npx puppeteer --no-sandbox desktop.spec.js

# 编译验证
make package/custom/luci-theme-desktop/compile V=s

# 集成验证（路由器上）
ssh root@192.0.2.1 << 'EOF'
  curl -sk 'https://127.0.0.1/cgi-bin/luci/admin/status/overview' | grep -q 'id="desktop"' && echo "SHELL OK"
  curl -sk 'https://127.0.0.1/cgi-bin/luci/admin/status/overview?embed=1' | grep -qv 'id="desktop"' && echo "EMBED OK"
EOF
```
