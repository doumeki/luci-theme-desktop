# 重构计划

## 原则

集中管理、集中路由、集中逻辑。散落各处的逻辑全部集中化。

---

## P0: 面板拖拽去重

**现状：** `makeDraggable()` 在 `themesettings.js` 和 `widget.js` 各实现了一遍，遮罩、缩放、mousemove 逻辑完全一样。

**方案：** 新建 `panel-helper.js`，导出 `makeDraggable(panel)` + `makeResizable(panel)`。

---

## P1: 默认值单一定义

**现状：** 同一组默认值散落在三处：

| 位置 | 示例 |
|------|------|
| `shell.css :root` | `--taskbar-bg: rgba(13,13,28,0.94);` |
| `themesettings.js FIELDS[].color/def` | `{id:'taskbar_color', color:'#0d111c'}` |
| `30_luci-theme-desktop` | UCI 种子 JSON |

CSS 改了忘记改 JS → 面板显示值和实际渲染不一致。JS 改了忘记改 UCI 种子 → 新装用户看到错误默认。

**方案：** 在 `themesettings.js` 定义唯一的 `DEFAULT_THEME` 对象（包含所有字段的默认值）。`shell.js boot` 从它读值注入 CSS 变量（替换 `:root` 硬编码）。UCI 种子也引用同一份。

---

## P1: 配置读写统一

**现状：** 三个 POST 写入分散在三个函数，controller 有三个 action：

| 写入函数 | POST URL | Controller action |
|----------|----------|-------------------|
| `saveConfig()` | `/admin/desktop/save_theme` | `action_save_theme` |
| `widget.js _saveToUCI()` | `/admin/desktop/save_widgets` | `action_save_widgets` |
| `desktop.js savePins()` | `/admin/desktop/save_pins` | `action_save_pins` |

读取也是三处 `io.popen`。

**方案：** 通用函数 `saveDesktopSection(section, json)` → POST `/admin/desktop/save`?section=xxx&data=...`。Controller 合并为一个 action。

---

## P2: applyCss 调用收拢

**现状：** `applyCss(readForm())` 在 8 个地方重复调用（color input、range input、子面板 input ×2、Apply、OK、X 关闭、Reset、boot）。

**方案：** 所有 input 事件统一走 `onFieldChange()` → `markDirty()` + `applyCssFromForm()`。Apply/OK/X/Reset/boot 是特例事件，显式调用。

---

## 其他可整理项

- **startmenu.js / desktop.js / widget.js** 各自用 `esc()` 做 HTML 转义，重复实现。可抽到 `shell.js`。
- **`desktop-config` 和内联合并脚本**（header.htm 里 `desktop-config-inner` + merge JS）多余。可简化。
- **`themesettings.js FIELDS` 定义**和 `applyCss` 里 setProperty 的部分对应关系散乱，可做成声明式映射表。

---

## ✅ 已完成 (2026-07-16)

### #5: 拖拽遮罩统一
- `wm.js` 的 `showOverlay()`/`hideOverlay()` → `shell.js` 的 `DESKTOP.showDragOverlay(opts)`/`DESKTOP.hideDragOverlay()`
- `panel-helper.js` 的 inline overlay → 统一调用 `DESKTOP.showDragOverlay({cursor:'move'})`
- 统一管理 iframe pointerEvents 禁用/恢复
- 测试: 15 个新测试 (clamp + overlay)

### #6: clamp() 工具函数
- `shell.js` 新增 `DESKTOP.clamp(value, min, max)`
- `wm.js` resize/drag 的 `Math.max()` → `DESKTOP.clamp(..., MIN, Infinity)`
- `panel-helper.js` resize 的 `Math.max()` → `DESKTOP.clamp()`

### Bug 修复 (随本次重构发现)
- `wm.js getEmbedUrl` 缺少 `return url + sep + 'embed=1';` — 之前的 sed 损坏
- `iframe-bridge.js getEmbedUrl` 缺少 `};` 关闭对象 + return 位置错误 — 同上
