# Widget API — luci-theme-desktop

第三方可独立编写桌面小组件（widget），无需修改核心代码。一个 widget 就是一个自注册的 JS 文件，放在 `files/htdocs/js/widgets/`，由 `WidgetManager` 驱动渲染、调度和持久化。

## 快速开始

最小可用 widget（10 行）：

```js
/* files/htdocs/js/widgets/my-widget.js */
(function() {
    'use strict';
    WidgetManager.register({
        id: 'my-widget',                 // 唯一类型 ID（必填）
        name: _('My Widget'),            // 显示名（msgid，i18n）
        render: function(el, data, api) {
            el.innerHTML = '<div>Hello Desktop</div>';
        }
    });
})();
```

在 `files/templates/header.htm` 的 widget 脚本区加入 `<script src="<%=media%>/js/widgets/my-widget.js"></script>` 即可。用户在桌面右键 → Widgets 里启用。

## 完整示例（带配置面板 + 异步刷新 + 持久化）

```js
WidgetManager.register({
    id: 'network-stats',
    name: _('Network Stats'),
    updateInterval: 3000,            // 刷新间隔（ms）

    // 实例默认位置与行为（位置/透明度/穿透由 WM 管理，可省略）
    defaults: { x: -210, y: 120, opacity: 0.6, clickThrough: true },

    // 配置 schema → 设置面板自动生成控件（可选）
    options: {
        interface: { type: 'select',   label: _('Interface'),
                     options: { wan: 'WAN', lan: 'LAN' }, default: 'wan' },
        showRate: { type: 'checkbox',  label: _('Show rate'), default: true },
        accent:   { type: 'color',     label: _('Accent'),   default: '#4a90d9' },
        refresh:  { type: 'number',    label: _('Refresh (s)'), min: 1, max: 60,
                    default: 3, apply: false }   // apply:false = 只存值不重渲染
    },

    // 全量重建 el 内容（mode 切换、options 变更默认都走这里）
    render: function(el, data) {
        el.innerHTML = '<div class="net">' +
            '<b style="color:' + (data.accent || '#4a90d9') + '">' + data.interface + '</b>' +
            (data.showRate ? '<span class="rate">--</span>' : '') +
            '</div>';
    },

    // 可选：周期刷新。返回 Promise 即异步模式（见下文）
    update: function(el, data) {
        return fetch('/cgi-bin/luci/admin/status/iface_status/' + data.interface)
            .then(function(r) { return r.json(); })
            .then(function(j) {
                var rate = el.querySelector('.rate');
                if (rate) rate.textContent = j.rx + '/' + j.tx;
            })
            .catch(function() {
                var rate = el.querySelector('.rate');
                if (rate) rate.textContent = '--';
            });
    },

    // 可选：销毁前清理（DOM 由 WM 移除）
    destroy: function(el, data) {
        // 冲刷未保存内容等
    }
});
```

## API 参考

### register({...}) 字段

| 字段 | 必填 | 类型 | 说明 |
|---|---|---|---|
| `id` | ✔ | string | 唯一类型 ID（`sticky-note`），实例 ID 为 `id-N` |
| `name` | | string | 显示名，msgid（包 `_()`） |
| `multi` | | boolean | 是否多实例（默认 false 单实例；true 时上限 `maxInstances`，默认 3） |
| `maxInstances` | | number | 多实例上限 |
| `updateInterval` | | number | 刷新周期 ms。旧式 `defaults.updateInterval` 仍兼容（持久化配置优先） |
| `clearable` | | boolean | 默认 true；无用户内容（如时钟）设 false 隐藏 "Clear data" |
| `resizable` | | boolean | 默认 false；true 时右下角手柄拖动实例的 px 宽高（`_makeResizable`），尺寸随配置持久化。拖动下限是卡片内容的自然尺寸（拖拽开始时测量；无卡片的组件回退 140×120）——固定下限会把 system-info 的行裁掉、又让 net-traffic（仅两行）拖到最小时空出一截 |
| `modes` | | object | `{modeId: label}`，设置面板生成 mode 下拉，切换走 render |
| `data` | | object | 内容数据初始值（便签的 notes 等），并入每个实例的 `data` |
| `defaults` | | object | 实例默认值：位置/透明度/穿透/缩放 + 业务字段 |
| `options` | | object | 配置 schema → 设置面板控件（见下） |
| `render(el, data, api)` | ✔ | fn | 全量重建 el 内容；每次调用重建 |
| `update(el, data, api)` | | fn | 周期刷新；可返回 Promise |
| `destroy(el, data, api)` | | fn | disable/关闭时在移除 DOM 前调用 |

### 生命周期

```
register → enable → render → (update × N) → disable → destroy
                              ↑  options/mode 变更 → render
```

- `enable`：创建实例、合并默认值（含 options 默认）、挂拖拽、启动 update 定时器、持久化
- `disable`：清定时器 → `destroy` → 移除 DOM → 配置存入保留区（数据不丢，重启用恢复）
- "Clear data" 按钮才真正删除保留配置

### options schema（5 种类型）

| type | 控件 | 附加字段 |
|---|---|---|
| `text` | `<input type="text">` | — |
| `number` | `<input type="number">` | `min`/`max`/`step` |
| `color` | `<input type="color">` | — |
| `checkbox` | `<input type="checkbox">` | — |
| `select` | `<select>` | `options: {value: label}`（label 是 msgid）、`loadOptions`（见下） |

通用字段：`label`（msgid，包 `_()`）、`default`。

**动态选项（loadOptions）**：select 的选项列表需要运行时获取（接口列表、卷挂载点等）时声明：

```js
options: {
    iface: {
        type: 'select',
        label: _('Interface'),
        options: { wan: 'WAN', lan: 'LAN' },   // 静态兜底：面板立刻可渲染
        loadOptions: function() {              // 可选：面板打开时异步填充
            return fetch('/cgi-bin/luci/rpc/sys', { method: 'POST', ... })
                .then(...)                     // → {value: label} 或 null
                .catch(function() { return null; });   // 失败保持静态选项
        },
        default: 'wan'
    }
}
```

- `loadOptions` 返回 Promise → `{value: label}`；label 直接作为显示文本（返回前自行 `_()` 或保持 msgid 原样）
- 填充时**保留当前选中值**；失败/null 静默保持静态 `options`（离线可用）
- 面板每次打开重新加载（刷新即时数据）

语义：
- 值存在 **每个实例的 `data[key]`**；`enable` 时缺失的 key 用 `default` 补齐（旧持久化数据自动获得默认）
- 控件变更 → `data[key]` 更新 → `saveConfig()` → **默认重渲染**（调 render）
- `apply: false` → 只存值不重渲染（适合刷新间隔这类下次 update 才生效的配置；本主题的 system-info 即此模式）

### api 上下文（render/update/destroy 第三参）

| 成员 | 说明 |
|---|---|
| `api.instanceId` | 当前实例 ID（如 `sticky-note-2`）——不要从 DOM 属性反推 |
| `api.typeId` | 类型 ID |
| `api.data` | 与第二参同一个数据对象 |
| `api.rerender()` | 正式重渲染入口。**不要**自己 `WidgetManager.registry[typeId].render.call(...)` |
| `api.saveConfig()` | 持久化当前实例状态 |
| `api.disable()` | 关闭当前实例（走正常 disable 流程：destroy → 保留配置） |

### 异步 update

```js
update: function(el, data) {
    return fetch(url).then(...).catch(...);   // 返回 Promise
}
```

- WM 保证 tick **不重叠**：上一次返回的 Promise 未 settle 时跳过后续 tick
- WM 吞掉 rejection（`p.catch(function(){})`），不会产生 unhandledrejection——**错误处理在 widget 自己的 catch 里做**（fallback 数据、显示占位）
- `apply:false` 的间隔类配置可在 update 内自节流（见 system-info 的 `refresh`）

## 持久化契约

- 实例状态（位置、透明度、`data` 全部字段）由 WM 统一序列化，widget 只需在改数据后调 `api.saveConfig()`
- 存储：页内 `<script id="desktop-config">`（`uci get desktop.widgets.config`）→ POST `/cgi-bin/luci/admin/desktop/save` → `uci set desktop.widgets.config`
- 桌面端存 `widgets` 键，移动端存 `mobile_widgets` 键（自动切换）
- 数据形状（勿手改）：`{instances: [{id, typeId, x, y, opacity, clickThrough, scale, mode, data: {...}, active}]}`
- `data` 里 `mode` 是保留键（mode 选择器用），widget 业务字段放其他 key

## i18n 约定

- `name`、`modes` 的 label、`options.label`、渲染里的所有用户可见字符串都是 msgid，包 `_('...')`
- 新 msgid 登记三处：`files/htdocs/js/i18n.js`（`__I18N.zh_cn`）、`po/template.pot`、`po/zh_Hans/luci-theme-desktop.po`
- `_()` 在 `<html lang>` 非 zh 时原样返回 msgid（英文）

## 现有 widget 迁移清单（范例索引）

| 文件 | 示范了 |
|---|---|
| `widgets/clock.js` | 最小声明、modes、`updateInterval` 顶层字段、`clearable:false` |
| `widgets/stickynote.js` | 多实例、交互型 widget（DOM 事件接线）、`api.rerender`/`api.disable`/`api.saveConfig`、destroy 冲刷数据 |
| `widgets/system-info.js` | options schema 三种语义（checkbox 重渲染、color 重渲染、number apply:false）、async update（Promise + 节流 + fallback） |
| `widgets/net-traffic.js` | `loadOptions` 动态 select（LuCI RPC 枚举接口 + 静态兜底）、真实 LuCI 数据源（bandwidth_status 采样差分算速率）、`clearable:false` |

## 测试

- 单测：`tests/js/widget-api.test.js`（options/面板/api/loadOptions 标记）、`tests/js/widget-async.test.js`（异步 update 真实行为：防重叠、rejection 吞掉、pending 时 disable、loadOptions 填充、net-traffic 差分速率）、`tests/js/system-info.test.js`、`tests/js/net-traffic.test.js`
- 跑法：`node tests/run-headless.js`（firefox headless + Marionette）
- 框架支持异步测试：`it()` 返回 Promise 则框架 await（10s 看门狗防挂起）后再跑下一个测试
