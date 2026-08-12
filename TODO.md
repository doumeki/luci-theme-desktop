# TODO — Desktop Theme

## 潜在 Bug（未处理，仅记录）

<details>
<summary>2026-08-12 记录 — 开始菜单根页面扁平化（LuCI 24.10+ / ucode dispatcher）</summary>

**现象**：登录后落在根 URL `/cgi-bin/luci/`（请求路径为空）时，开始菜单退化为单分类「管理权」+ 全部页面直链 —— 无子项、logout 漏进菜单、生成的链接缺 admin 段（点击 404）。

**触发条件**：本线（Lua）跑在 LuCI 24.10+（`disp.menu_json` 存在）时走 `render_ucode`，同样触发；旧版 LuCI 走 `render_lua`（有钻入逻辑）不受影响。

**修复参考（ucode-native 分支 commit `d2ae7fd8af21095dce0a40686fae6e85d8f9fc56` — "startmenu: fix flat menu on root page (empty category fallback)"）**：`files/root/usr/lib/lua/luci/desktop/compat.lua` render_ucode 增加钻入逻辑（category 落空时钻入唯一顶层节点 + cat_name 跟随保 URL 段）；`files/usr/share/ucode/luci/template/themes/desktop/header.ut` build_menu_json 同修（ucode 主模板）。

**待办**：master 若继续维护需同步这两处，或直接以 ucode-native 为准。本线代码未改动（master 当前无实际故障）。

</details>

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
<details>
<summary>2026-08-08 会话 — iframe 重构 / passwall2 修复 / i18n 完成</summary>

23. ~~passwall2 节点列表切订阅消失~~ — 标签页 `return cbi_t_switch(...)` 的 return false 被 capture 阶段拦截器杀死；重构为 bubble phase + `e.defaultPrevented` 先判（页面先决策，拦截器只兜底）
24. ~~iframe-bridge 拦截器重构~~ — href 原地重写、_blank 重定向进 frame、tabmenu li 委托、`?embed=1` 损坏修复（query 解析拆分 &、丢弃损坏段）
25. ~~DDNS 编辑嵌套桌面风险验证~~ — tblsection extedit 是 input 按钮 + JS 导航（不经过点击拦截器，bounce 兜底）→ 重构无影响
26. ~~i18n 多语言支持~~ — i18n.js `_()` + `__I18N.zh_cn`（160 键）；po/template.pot + po/zh_Hans 同步（149 msgid）；taskbar 标题/clock 模式名收尾

</details>
<details>
<summary>2026-08-09 会话 — 老 LuCI app 兼容（xhr_poll_status）</summary>

32. ~~**nlbw/usage（wrtbwmon 老 app）在 desktop 主题下卡「正在收集数据...」**~~ — 根因：模板 JS `$('xhr_poll_status').onclick`（wrtbwmon.htm:430）在元素缺失时抛 TypeError → registerTableEventHandlers 崩溃 → updateData 永不执行。官方四主题 header 都提供该轮询指示器，desktop 主题没有。修复：header.htm embedded 分支补上（含 on/off 标签 + 点击切换）；顺带修 auto-refresh 包装的 halt 死锁（页面自身 halt 不应 latch _blocked，阻塞只归父窗口的 set-auto-refresh 消息管）；embedded.css 给指示器加样式（不能 !important——xhr.js 靠清 style.display 显示它）；新增 wrtbwmon-compat.test.js 回归测试（忠实复刻 app 初始化代码）+ run-headless 失败详情输出；350/350 全绿；提交 5539907

</details>
<details>
<summary>2026-08-09 会话 — widget 卡片视觉统一 + clearable 反默认</summary>

34. ~~**system-info 出现无意义「Clear data」按钮**~~ — WM 默认 `clearable: def.clearable !== false`（**默认开**），每个无内容 widget 靠记得写 `clearable:false` 关；system-info 漏写 → 按钮出现（clock 之前同样翻过车）。修复：反默认 `clearable: def.clearable === true`（**默认关**，有内容的 widget 显式声明）；stickynote 显式 `clearable:true`；clock/net-traffic 删冗余声明；新增 5 个回归测试（默认 off、显式 true、面板无按钮）；355/355 全绿
35. ~~**widget 卡片视觉统一 + hover 悬浮 + 自定义背景色**~~ — shell.css widget 变量升级（底色 `rgba(10,14,20,.55)` 冷色调 + 边框 + 双层阴影）；`.widget-card`/`.widget-sysinfo`/`.widget-clock` 统一 hover 悬浮（translateY(-2px) + 阴影加深 + 边框提亮 + 过渡）；**WM 新增 `_render` 统一入口**（def.render + `_applyOptionStyles` 后处理）——任何 widget 声明 `bg` color option 即自动应用卡片背景（'' 回退主题默认），widget 自己不用写应用代码；clock/system-info/net-traffic 各加 `bg` option（设置面板内选色，即选即存即渲染）；i18n 三文件同步 'Card background'='卡片背景'

</details>
<details>
<summary>2026-08-09 会话 — net-traffic 数据链路修复</summary>

33. ~~**网络流量 widget 永远 `--`（bandwidth_status 收不到 iface）**~~ — `action_bandwidth(iface)` 是 LuCI `call()` 处理器：参数只从 **URL 路径**来（官方带宽页 `build_url("admin/nlbw/realtime/bandwidth_status", dev)`），query string 永远到不了函数参数。widget 用 `?iface=X` 请求 → iface=nil → `luci-bwc -i nil` → `[]` → `--`。实测确认：`?iface=br-lan` 返回 `[]`、`/bandwidth_status/br-lan` 返回实时数据。修复：net-traffic.js 两处 fetch 改路径参数（首取 + pickRealIface 重试），widget-async.test.js 补 URL 形状断言防回归；350/350 全绿；提交 102252d

</details>
<details>
<summary>2026-08-09 会话 — widget 视觉统一：透明度只控背景 + 颜色回归主题默认</summary>

38. ~~**widget 透明度改为只控制背景色的透明度（不影响内部元素）**~~ — 之前 slider 设整卡 `opacity`（文字一起变淡）。重构：slider 改写 `--widget-bg-alpha`；widget.css 背景链 `color-mix(in srgb, var(--widget-bg-color, rgb(var(--widget-bg-rgb))) alpha%, transparent)`（无 color-mix 的浏览器回退 `--widget-bg` 固定背景）；shell.css `--widget-bg` 拆成 `--widget-bg-rgb`（10,14,20 / 255,255,255）+ `--widget-bg-alpha`（0.55）。`bg` option 改导出 `--widget-bg-color` 变量（不再设 inline background），自定义背景色同样受 slider 控制
39. ~~**per-widget 颜色回归主题默认（system-info/net-traffic 不用强调色/卡片色）**~~ — 两 widget 删除 accent/bg options（文字用 `--widget-fg` 前景、卡片用主题背景）；WM accent 机制与 CSS 变量链保留（未来 widget 可单行 opt-in，当前无消费者）；i18n 'Accent color' 从 dict/pot/po 三处删除（164 对齐）
40. ~~**桌面时钟加回卡片背景色**~~ — clock 恢复 `bg` color option（只有它，无 accent；数字恒用 `--widget-fg`）；`.widget-clock` 加背景（同一条 color-mix 链，圆角 + 内边距）；删掉失去意义的 `.widget-instance:hover` opacity 规则；360/360 全绿；提交 8156798

</details>
<details>
<summary>2026-08-09 会话 — accent 范围扩大（强调色作用于 widget 字体）</summary>

36. ~~**强调色应该针对 widget 里的字体而不是只有少数**~~ — 之前 accent 只内联在 system-info 标题，数值不动。重构：WM._applyOptionStyles 统一把 accent option 导出为 widget 根上的 `--widget-accent` CSS 变量；widget.css 让 `.widget-sysinfo-title`/`.widget-card-title`/行 `.value`/`.widget-clock` 全部消费该变量（未设回退默认前景）；net-traffic/clock 新增 `accent` color option（设置面板选色即存即渲染）；system-info 删标题内联色改走统一机制；headless 测试注入 widget.css accent 规则做端到端 var() 链断言（runner 不加载 CSS）；357/357 全绿；提交 857e404

37. ~~**net-traffic 接口选择下次打开面板回退第一个**~~ — 根因链：真实接口（br-lan/pppoe-wan）从不在静态 `{wan,lan}` 占位里 → select 渲染时无选中项 → 浏览器显示第一个 → loadOptions 异步填充读到的 cur 已是错值 → 用户的选择每次开面板都丢。修复：(a) `_buildOptionsHTML` 当前值不在静态列表时**追加选中 option**（面板永远反映已存值）；(b) loadOptions 填充同款兜底（ppp 掉线接口暂缺时保留）；(c) `pickRealIface` 只在 iface 仍是 `wan` 占位符时自动适配——用户显式选择不再被静默替换 + saveConfig。新增 3 回归测试（渲染兜底/填充保持选中/用户选择不被替换）；360/360 全绿；提交 e766cf0

</details>
<details>
<summary>2026-08-09 会话 — Widget API 正式化</summary>

27. ~~**Widget API 正式化**~~ — widget.js 增量正式化（options schema 5 类型 → 设置面板自动控件；api 第三参 {instanceId, typeId, data, rerender, saveConfig, disable}；async update 防重叠 + rejection 吞掉）；三个 widget 迁移示范（clock 顶层 updateInterval / stickynote api 用法 / system-info 完整范本并**生产启用**）；docs/WIDGET-API.md；335/335 全绿 ×3；提交 1e28ccc（12 文件 +724/-47）
   - 修：features.test.js `defaults.updateInterval===3000` — register 补旧式 defaults.updateInterval 兼容读取；stickynote defaults 恢复 updateInterval:3000

28. ~~**网络流量 widget（首个真实 API 消费者）**~~ — widgets/net-traffic.js：bandwidth_status 采样差分算速率（同 LuCI 实时图算法）+ luci.rpc/sys 运行时枚举接口（lo 过滤，wan/lan 静态兜底）+ 1s 轮询 + `--` fallback；暴露 API 缺口 → **select loadOptions 契约**（面板打开时异步填充、保留选中、失败静默）；345/345 全绿 ×3；提交 27b619c

29. ~~**enable 立即首跑 update**~~ — widget.js enable 里 tick() 先跑一次再 setInterval（启用即出数，不干等一个周期）；同步测试断言首跑发生；async 防重叠测试兼容验证

30. ~~**i18n 一致性自动校验**~~ — run-headless.js 启动即查 dict ↔ template.pot ↔ zh_Hans.po 四向差集（FAIL exit 1，不启动浏览器）；首跑抓出 pot 历史漏登 9 个 msgid（Desktop Clock/Sticky Note/System Info/d /h/Tray item "/Tray item requires an id/Picsum Auto Refresh/移动端提示）已补 + 转义引号对齐（`Tray item \"`）；msgfmt 校验通过；346/346 全绿 ×3

31. ~~**widget 数据源适配新版 LuCI（git-26.x）**~~ — 实测发现：luci.rpc/jsonrpc 机制整个移除；overview JSON 无 `load`/`thermal` 字段（CPU% 是 `cpuusage`）；bandwidth_status 移到 `admin/nlbw/realtime/`。修复：desktop.lua 新增版本无关端点 `system_status`（/proc + top 直读，CPU% 算法同官方 overview 页）+ `interfaces`（/proc/net/dev）；system-info/net-traffic 改走新端点；net-traffic 内联样式统一为 `.widget-card` 共享卡片（与 system-info 同款视觉）；346/346 全绿；路由器 0.1.0-53 实测 CPU%/温度/带宽数据正常

</details>

---

## 待完成（按难度排序）

### 简单

1. ~~**URL 自带 App 地址处理**~~ — shell.js boot() 解析 `?app=` 并调用 WM.open（shell.js:210）

2. ~~**不存在 App 的清理**~~ — desktop.js init 幽灵图标清理（desktop.js:60）

3. ~~**桌面便签**~~ — widgets/stickynote.js（8 色 + UCI 持久化）

### 中等

4. **图标系统**
   - 桌面图标、开始菜单、任务栏图标散落各处
   - 需要统一的图标注册/获取机制
   - 支持自定义图标（URL 或内置）
   - 改动：新 icon-registry.js，各模块引用

5. **更多 Widget**
   - ~~system-info widget：CPU / 内存 / 温度~~ — widgets/system-info.js
   - ~~网络流量 widget：接口实时速率~~ — widgets/net-traffic.js（bandwidth_status 采样差分 + 动态接口枚举）
   - 改动：新 widget 文件 + `/proc` 读取

6. **键盘快捷键优化**
   - Alt+Tab / Win / Alt+F4 体验不好
   - 需要分析当前问题并重新设计
   - 改动：shell.js `_initKeyboard`

7. ~~**Widget API 正式化**~~ — widget.js options schema（5 类型）+ api 上下文 + async update；system-info 完整范本已启用；docs/WIDGET-API.md（1e28ccc）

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

10. ~~**移动端适配**~~ — mobile.js（小屏幕提示 + 组件禁用）

---

## 容易反复出错的坑

- **模板注释禁用 `<%` 和 `%>`** — LuCI 模板引擎在注释中也扫描这些符号
- **部署后必须清缓存** — `rm -rf /tmp/luci-*cache && /etc/init.d/uhttpd restart`
- **编译必须从项目根目录** — `cd 5.4LEDE && make ...`
