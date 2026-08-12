# argon vs desktop 一致性对比（2026-08-13，约 1 小时探索）

方法：headless firefox DOM probe（theme-cmp-probe.js 解剖 + interact-cmp.js 交互），
argon 2.4.3 基线 → desktop 0.1.0-30 同操作对比。页面：system / network / overview / AdGuardHome。

## 已修复（0.1.0-30）

| 项 | argon | desktop（修复前 → 后） |
|---|---|---|
| 表格数据行背景 | `.cbi-section-table-row{background:#f4f4f4}` | 透明 → `#f4f4f4` ✓ |
| 表格表头行背景 | `#f6f9fc` | 无 → `#f6f9fc`（同 argon） |

## 一致项（无需处理）

- 保存/应用按钮区：`cbi-dropdown` 组合按钮「保存并应用 ▾」+ 保存 + 重置 —— class 结构完全一致
- tab 切换机制：`li.cbi-tab`/`cbi-tab-disabled` class 翻转 + data-tab，活动态均有色/底区分
- 保存 → `#indicators` badge「未保存的配置: N」—— 两主题均出现，点击均打开官方 modal（fixed 居中、diff 内容、恢复按钮）
- modal 遮罩：`position:fixed` 全屏 + body 锁定（argon 原生；desktop 为 0.1.0-29 补的官方规则）
- 表单控件：input/select 白底 1px #dee2e6 边框 4px 圆角（高度 40 vs 43px，minor）
- 卡片 .cbi-section：白底圆角阴影（argon 4px/16px vs desktop 6px/32px —— 主题个性化，保留）
- 老式 Lua cbi 页面（AdGuardHome/base）：两主题均正常渲染，按钮结构一致
- 恢复（Revert）后 badge 清除 —— 一致

## 记录待确认（跳过，未处理）

1. **「保存并应用」下拉菜单**（ComboButton 展开）：两主题 probe 均未抓到菜单项（选择器未命中）
   —— 需实机人工点开确认菜单项与样式
2. **modal 宽度**：argon 600px vs desktop 900px（跟随 LuCI 26 官方 `.uci-dialog` 900px 规则）
   —— 官方标准 vs argon 自定义，待用户确认是否收窄
3. **404 页面 title**：desktop 下 404 页 title 显示「管理权」（LuCI 404 渲染的固定 title），argon 显示站点名
4. **tab 活动态配色**：argon 蓝（#5e72e4 系）vs desktop 绿 —— 主题配色，保留
5. **移动端/窄屏**：未测（用户指示移动端系列最后做）

## 测试脚本

- tests/theme-cmp-probe.js `<theme>` [pageIndex] —— 页面解剖
- tests/interact-cmp.js `<theme>` —— 交互对比（tab/下拉/保存/modal）
- 切主题：`uci set luci.main.mediaurlbase=/luci-static/<name>` + commit
