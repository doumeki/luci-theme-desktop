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
