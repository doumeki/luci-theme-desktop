# TODO — Desktop Theme

## P0 — Bugs

1. ~~**搜索功能无效**~~ ✅
2. ~~**Tab 渲染错误**~~ ✅
3. ~~**`<%+header%>` 双重 include**~~ ✅ — pcall guard 已实现
4. ~~**DDNS 编辑打开桌面嵌套**~~ ✅ — iframe-bridge 检测缺失 embed=1 并修复

## P1 — 已完成

5. ~~小组件 UCI 持久化~~ ✅
6. ~~菜单分组 (status/system/network)~~ ✅
7. ~~Pin to Desktop + 改名~~ ✅
8. ~~退出按钮 + 确认~~ ✅

## P2 — 体验增强

9. ~~**亮色主题**~~ ✅ — config 级别 dark/light 切换
10. ~~**字体缩放**~~ ✅ — config 级别
11. ~~**记忆窗口大小**~~ — 暂不考虑

## 新功能需求

12. ~~**Auto-refresh 开关**~~ ✅ — 任务栏滑动开关，控制所有 iframe 的 XHR 轮询，默认开
13. ~~**桌面图标阴影选项**~~ ✅ — Fonts 标签 Desktop 分组内
14. ~~**菜单字体颜色**~~ ✅ — 独立 `--startmenu-fg`，右键菜单用 `--contextmenu-fg` 分离
15. ~~**Config 版本管理**~~ ✅ — `config_version=1`，同版本跳过，异版/缺失覆盖
16. ~~**颜色选择器关闭问题**~~ — 暂不考虑

## 新需求

17. **更多 Widget** — system-info widget（CPU/内存/温度）、网络流量 widget
18. **移动端适配** — 小屏幕回退到标准布局
19. **键盘快捷键优化** — Alt+Tab/Win/Alt+F4 体验不好，需优化

## 新应用

26. **内置浏览器**
    - 在桌面环境中嵌入一个简易浏览器
    - 支持地址栏输入 URL、前进/后退、刷新
    - 可作为独立窗口或 widget 运行

27. **桌面便签**
    - 可拖动的便签贴纸，支持富文本或纯文本
    - 多种颜色选择
    - 内容持久化到 UCI

## 架构改进

20. **统一交互管理中心**
    - 当前三块各自为政：
      - 桌面管理：拖动、缩放、打开、关闭、隐藏、变色
      - 开始菜单：滑动、展开、变色
      - 主题设置：颜色选择、滑杆调节、checkbox、UCI 读写、下载图片、变色
    - 目标：抽取一个中心管理器，统一定义操作方法（颜色变更、字体大小变更、背景图变更等），
      三块只负责触发，管理器负责执行和通知订阅者。
    - 好处：Apply/OK 不再需要各自调 `applyCss` + `_applyWallpaper`，管理器自动同步。

21. **图标系统**
    - 桌面图标、开始菜单图标、任务栏图标目前散落各处
    - 需要一个图标注册/获取机制，支持自定义图标

22. **小组件代码结构化**
    - 当前 `widget.js` 和 `widgets/clock.js` 是约定式写法
    - 需要正式的 Widget API 定义（生命周期、配置面板、UCI 读写）
    - 让别人可以独立写插件，不用改核心代码

23. **不存在 App 的清理**
    - 如果 UCI pins/hidden 里配置了一个已经被删除的 app
    - 应该在启动时检测并主动隐藏或删除它
    - 避免桌面上出现"幽灵图标"或点击无反应

24. **URL 自带 App 地址的处理**
    - 场景：`https://tec.com/cgi-bin/luci/admin/status/overview?embed=1` 直接访问
    - 或桌面启动时 URL 带了 `?app=xxx` 参数
    - 需要决定：直接打开对应窗口？还是忽略？

25. **Builtin 自定义随机池**
    - 当前：`builtin` 模式从 `/background/` 目录全部图片中随机
    - 需求：用户可勾选哪些图参与随机，未勾选的图不出现
    - ~~需在 WallpaperManager 中加一个"启用/禁用"的开关，持久化到 UCI~~ ✅
    - 额外：添加 Save to Built-in 按钮，可将 bing/picsum 当前预览图永久保存到 builtin 目录

## 已知限制

17. ~~**主题镜像代码残留**~~ ✅ — 已全部清理
18. ~~**REFACTOR #5: 拖拽遮罩统一**~~ ✅ — shell.js showDragOverlay/hideDragOverlay
19. ~~**REFACTOR #6: clamp() 工具函数**~~ ✅ — shell.js clamp(value, min, max)
20. ~~**Bug: wm.js getEmbedUrl 缺少 return**~~ ✅ — 修复
21. ~~**Bug: iframe-bridge.js getEmbedUrl 结构损坏**~~ ✅ — 修复

## 容易反复出错的坑

- **模板注释禁用 `<%` 和 `%>`** — LuCI 模板引擎在注释中也扫描这些符号
- **部署后必须清缓存** — `rm -rf /tmp/luci-*cache && /etc/init.d/uhttpd restart`
- **编译必须从项目根目录** — `cd 5.4LEDE && make ...`
