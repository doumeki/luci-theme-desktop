# 便笺（Sticky Note）需求文档

## 1. 设计原则

便笺数据模型按以下 5 个维度划分，**除位置外全部跨视图共享**（桌面 ↔ 移动端读同一份数据）：

| # | 维度 | 字段 | 共享？ |
|---|------|------|--------|
| 1 | 存在性 | `closed` | ✅ 共享 |
| 2 | 位置 | `x` / `y`（每视图各存） | ❌ 不共享 |
| 3 | 内容 | `notes`（7 色各一页） | ✅ 共享 |
| 4 | show 的颜色 | `activeColor` | ✅ 共享 |
| 5 | 样式 | `opacity` / `clickThrough`（共享）；`width`/`height`/`scale`（不共享） | 部分共享 |

## 2. 数据结构（stickysync.json，存 /etc/luci-theme-desktop/）

```json
{
  "sticky-note-1": {
    "notes": {
      "#f9e74a": "黄色页内容",
      "#f78b6e": "珊瑚页内容",
      "#7ec8a0": "绿色页内容",
      "#6eb5f7": "蓝色页内容",
      "#c49bdb": "紫色页内容",
      "#f5a3c7": "粉色页内容",
      "#ffffff": "白色页内容"
    },
    "activeColor": "#7ec8a0",
    "closed": false,
    "opacity": 0.88,
    "clickThrough": false
  },
  "sticky-note-2": {
    "notes": { "#f9e74a": "", "#f78b6e": "", "#7ec8a0": "", "#6eb5f7": "", "#c49bdb": "", "#f5a3c7": "", "#ffffff": "" },
    "activeColor": "#f9e74a"
  },
  "sticky-note-3": {
    "notes": { "#f9e74a": "", "#f78b6e": "", "#7ec8a0": "绿3", "#6eb5f7": "", "#c49bdb": "", "#f5a3c7": "", "#ffffff": "" },
    "activeColor": "#7ec8a0",
    "closed": false,
    "opacity": 0.88,
    "clickThrough": false
  }
}
```

### 2.1 字段语义

- **`notes`**：内容。**7 个颜色各存一页内容**，颜色 ↔ 内容一一对应。
- **`activeColor`（show 的颜色）**：**当前显示的是哪个颜色页**。
  - 显示的内容 = `notes[activeColor]`
  - 便签背景色 = `activeColor`
  - **切换颜色 = 切换显示哪一页**：切到绿色就显示绿色页的内容，切到黄色就显示黄色页的内容，各页内容互不影响、各自保留。
- **`closed`**：存在性。✕ 关闭 = 标记 closed（全视图隐藏），**内容保留**；重新打开 = 清除标记；设置面板 Clear = **唯一真删除**（删整个槽位条目）。
- **`opacity` / `clickThrough`**：样式，跨视图共享。

### 2.2 per-view 字段（不共享，各视图独立）

存于 `desktop.widgets.config`（桌面）与 `desktop.mobile_widgets.config`（移动端）的实例配置中：

```json
{
  "id": "sticky-note-3",
  "typeId": "sticky-note",
  "x": 140, "y": 200,
  "width": 200, "height": 160,
  "scale": 1,
  "data": { "mobileHidden": false },
  "active": true
}
```

- `x` / `y`：位置
- `width` / `height`：大小（右下角拖拽，与 system-info / net-traffic 同款 handle）
- `scale`：缩放
- `mobileHidden`：移动端隐藏开关
- `active`：该视图是否启用

## 3. 交互行为

| 操作 | 行为 |
|------|------|
| 显示 | 槽位条目存在且 `closed=false` → 显示；内容 = `notes[activeColor]`，背景 = `activeColor` |
| 输入 | 写入**当前显示页**：`notes[activeColor] = 文本` |
| 切色 | 先把当前页内容保存到原色键，再改 `activeColor` 为所选颜色 → 显示该颜色页内容（**内容跟着页面变**） |
| ✕ 关闭 | `closed = true`（内容保留），全视图隐藏；该视图实例 disable |
| 重新打开 | 清除 `closed`，全视图恢复显示 |
| Clear | 删除整个槽位条目（唯一真删除） |
| 拖拽调大小 | 只改 per-view 的 `width` / `height`（右下角通用 handle，mouse + touch） |
| 移动 | 只改 per-view 的 `x` / `y` |

## 4. 读写规则

- **读**（页面注入）：模板读取 stickysync.json，注入 `#desktop-config` → 前端按 `activeColor` 取 `notes[activeColor]` 渲染。
- **写**（保存）：前端 POST → controller **原子写文件**（tmp + rename），不经过 UCI（避免击键级写入重写整个 config）。
- **迁移**：旧数据格式（`{content: ...}`）自动折叠回颜色页——内容落在 `activeColor` 对应页；`{notes, activeColor}` 老格式原样可用。
- **升级保护**：包不安装 stickysync.json（运行时创建），opkg 升级不会覆盖用户数据。
