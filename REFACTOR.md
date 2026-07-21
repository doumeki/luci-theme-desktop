# 重构计划

## 原则

集中管理、集中路由、集中逻辑。散落各处的逻辑全部集中化。

---

## ✅ P0: 面板拖拽去重

**结论：** `themesettings.js` 已迁到 `panel-helper.js`。`widget.js` 的 `_makeDraggable` 是集中式 document 级拖动（管理多 widget 实例），和面板拖动不同架构，不需要统一。

---

## ✅ P1: 默认值单一定义

**已完成：** `theme-config.js` 添加 `DEFAULT_THEME` 预计算常量（`getDefaults()` 的别名）。`shell.js boot()` 始终调用 `applyCss(mergeDefaults(...))`，不再依赖 CSS `:root` 硬编码 fallback。UCI seed 值与 FIELDS 默认值一致。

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
