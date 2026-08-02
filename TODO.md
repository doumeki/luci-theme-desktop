# TODO — Desktop Theme

## 已完成 ✅

<details>
<summary>P0 — Bugs</summary>

1. ~~搜索功能无效~~
2. ~~Tab 渲染错误~~
3. ~~`<%+header%>` 双重 include~~ — pcall guard
4. ~~DDNS 编辑打开桌面嵌套~~ — iframe-bridge 检测缺失 embed=1

</details>
<details>
<summary>P1 — 基础功能</summary>

5. ~~小组件 UCI 持久化~~
6. ~~菜单分组 (status/system/network)~~
7. ~~Pin to Desktop + 改名~~
8. ~~退出按钮 + 确认~~

</details>
<details>
<summary>P2 — 体验增强</summary>

9.  ~~亮色主题~~ — config 级别 dark/light
10. ~~字体缩放~~ — config 级别
11. ~~记忆窗口大小~~ — 暂不考虑

</details>
<details>
<summary>新功能需求</summary>

12. ~~Auto-refresh 开关~~ — 任务栏滑动开关
13. ~~桌面图标阴影选项~~ — Fonts 标签 Desktop 分组
14. ~~菜单字体颜色~~ — `--startmenu-fg`
15. ~~Config 版本管理~~ — `config_version=1`
16. ~~Builtin 自定义随机池~~ — WallpaperManager 勾选 + Save to Built-in

</details>
<details>
<summary>2026-08-02 会话 — 保存&应用 / 壁纸预览 / iframe 修复</summary>

17. ~~KMS 保存&应用不生效~~ — 表单 POST 注入 embed=1（否则桌面外壳 bounce 掐死 apply_xhr）；按钮值先捕获再改文字（"应用: not found"）；XHR 包装器补拷静态成员
18. ~~vlmcsd Config File 页空白~~ — ini 路径 `/etc/vlmcsd/vlmcsd.ini` → `/etc/vlmcsd.ini`（补丁 `patches/vlmcsd/002-luci-vlmcsd-config-path.patch`）
19. ~~首次切 bing/picsum 下载预览 + toast 提示~~ — `random_wallpaper?preview=1`（只写缓存不动桌面基线）；toast 事件链修复（emit → TrayManager.notify 从未注册）
20. ~~已保存图片切走再切回按钮复活~~ — checkSavedState 去 `?v=` + 缓存命中后重新检查
21. ~~页面 li tab 点不上~~ — tabmenu li 委托（`ul.tabs > li[class^=tabmenu-item-]` + `ul.cbi-tabmenu > li`）；`Text.closest` polyfill；链接拦截 fallback
22. ~~测试体系全绿~~ — test-runner 缺 i18n.js 导致 128 失败 → 修复后 286/286

</details>
<details>
<summary>架构修复</summary>

- ~~拖拽遮罩统一~~ — shell.js showDragOverlay/hideDragOverlay
- ~~clamp() 工具函数~~ — shell.js
- ~~wm.js getEmbedUrl 缺少 return~~
- ~~iframe-bridge.js getEmbedUrl 结构损坏~~
- ~~主题镜像代码残留清理~~

</details>

---

## 待完成（按难度排序）

### 简单

1. **URL 自带 App 地址处理**
   - `?app=status/overview` 参数 → 直接打开对应窗口
   - 桌面启动时或直接访问 embed URL 时触发
   - 改动：shell.js boot() 里解析 URL，调用 WM.open

2. **不存在 App 的清理**
   - UCI pins/hidden 里可能有已卸载 app 的配置
   - 启动时比对可用菜单，删除无效项
   - 避免"幽灵图标"或点击无反应
   - 改动：desktop.js init 里加一次校验

3. **桌面便签**
   - 可拖动的便签贴纸，纯文本
   - 多种颜色选择
   - 内容持久化到 UCI
   - 改动：新 widget 文件

### 中等

4. **图标系统**
   - 桌面图标、开始菜单、任务栏图标散落各处
   - 需要统一的图标注册/获取机制
   - 支持自定义图标（URL 或内置）
   - 改动：新 icon-registry.js，各模块引用

5. **更多 Widget**
   - system-info widget：CPU / 内存 / 温度
   - 网络流量 widget：接口实时速率
   - 改动：新 widget 文件 + `/proc` 读取

6. **键盘快捷键优化**
   - Alt+Tab / Win / Alt+F4 体验不好
   - 需要分析当前问题并重新设计
   - 改动：shell.js `_initKeyboard`

7. **Widget API 正式化**
   - 当前 `widget.js` / `widgets/` 是约定式写法
   - 定义正式 API：生命周期、配置面板、UCI 读写
   - 让第三方独立写插件，不改核心代码
   - 改动：widget.js 重构 + 文档

### 困难

8. **内置浏览器**
   - 桌面环境内嵌简易浏览器
   - 地址栏输入 URL、前进/后退/刷新
   - 可作为独立窗口或 widget
   - 改动：新 browser.js + 窗口 + iframe sandbox

9. **统一交互管理中心**
   - 当前三块各自为政：桌面管理 / 开始菜单 / 主题设置
   - 抽取中心管理器，统一定义操作（颜色、字体、背景图等）
   - 三块只负责触发，管理器负责执行和通知订阅者
   - 改动：几乎所有模块

10. **移动端适配**
    - 小屏幕回退到标准 LuCI 布局
    - 或简化桌面交互
    - 改动：CSS 响应式 + JS 检测

---

## 容易反复出错的坑

- **模板注释禁用 `<%` 和 `%>`** — LuCI 模板引擎在注释中也扫描这些符号
- **部署后必须清缓存** — `rm -rf /tmp/luci-*cache && /etc/init.d/uhttpd restart`
- **编译必须从项目根目录** — `cd 5.4LEDE && make ...`
