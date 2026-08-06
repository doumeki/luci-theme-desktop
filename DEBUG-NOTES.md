# LuCI Debug Notes — 踩坑记录

> 记录本主题开发中遇到的非显然问题与根因，避免重蹈覆辙。
> **适用版本：0.1.0-17 及以上**（KMS 保存&应用、li tab、壁纸预览修复均在此版本完整）
> 最后更新：2026-08-06（预览状态机）

## 一、KMS 保存&应用后服务不启动（只有 desktop 主题复现）

### 现象
argon 主题下 KMS 保存&应用正常；切到 desktop 主题后，配置已保存但 vlmcsd 不重启。
错误链：`sh: 应用: not found`（logread）→ 修复后变 `POST /cgi-bin/luci/servicectl/restart/vlmcsd → 500`。

### 根因（三个叠加 bug）

**1. 表单 POST 丢失 `embed=1`（核心）**
- embedded 页面 URL 带 `?embed=1`，但 cbi 表单 action 是裸路径（无 query）。
- POST 后服务端渲染的是**桌面外壳**（shell 模式），外壳 header 里的 bounce 脚本
  （`if (window.top !== window && href 无 embed) location.replace('?embed=1')`）
  在 **apply_xhr 脚本执行前**把页面跳走。
- LuCI 的异步应用机制（POST 响应渲染 `cbi/apply_xhr` → XHR `servicectl/restart` → `luci-reload`）
  从未执行 → UCI 已提交但服务没重启。
- 修复：**所有**从 embedded 页面发出的表单提交（含原生提交路径）强制注入 `embed=1` 到 action。
- 教训：凡是在 iframe 里跑的页面，任何"提交后还会继续执行前端脚本"的响应（apply_xhr 等）
  都必须保证响应仍处于 embed 模式，否则 bounce 脚本会打断后续 JS。

**2. 按钮值被修改后重放（`sh: 应用: not found` 的来源）**
- 拦截流程：点击 → `_disableApplyBtn()`（把按钮文字改成"正在应用…"）→ `_submitWithApply()`
  读 `btn.value` 构造隐藏域重放 `cbi.apply`。
- 读到的已是改后的值"应用"（旧 i18n）→ 服务端收到垃圾值。
- "保存&应用"含 `&`，被 shell 解析成两条命令 → `sh: 应用: not found`。
- 修复：点击时**先捕获原始值再改值**。
- 教训：先读值，后做有副作用的修改（side-effect ordering）。

**3. 诊断补丁自身崩溃（浪费了大量排查时间）**
- 排查时给 `/usr/lib/lua/luci/model/uci.lua` 的 `Cursor.apply` 加追踪日志，用了 `io.open`。
- luci 的 Lua 沙箱**故意不暴露全局 `io`**（安全设计）→ `attempt to index global 'io' (a nil value)`
  → `Cursor.apply` 一执行就抛异常 → `servicectl/restart` 500 → luci-reload 没跑。
- 追踪日志写不进去（io 是 nil），看起来就像"apply 从未被调用"——**假象**。
- 教训：诊断补丁必须用沙箱可用 API（见下节），且要先验证日志本身能写。

## 二、LuCI Lua 环境（luci-lua-runtime）调试铁律

| 操作 | 必须 |
|---|---|
| 写文件 | 用 `nixio.fs.open(path, "a")`（模板 `<% %>` 内 `io` 可用，但模块沙箱没有 `io`） |
| 执行命令 | `luci.sys.exec` / `os.execute`（模块沙箱有 `os`） |
| 改系统 Lua 文件后 | `rm -rf /tmp/luci-modulecache /tmp/luci-indexcache` + 重启 uhttpd |
| 改主题模板后 | 重启 uhttpd（模板内存缓存不检测 mtime） |
| 诊断补丁 | 必须包 `pcall`，且日志路径用沙箱可用 API |

## 三、性能教训（调试日志导致系统变慢）

- **同步 XHR 写日志**（`xhr.open(..., false)`）阻塞主线程，每次 ~20-60ms —— 页面脚本里频繁调用会让整个 UI 卡顿。
- **`debug.traceback()` 每次 exec 都调用**（exec 追踪器）—— 每个 CGI 请求几十次 exec × traceback 栈展开，登录/页面渲染全变慢。
- 上线前必须清理：`_ulog`/ui-logger/exec tracer 全链移除。

## 四、主题 XHR 包装器陷阱

- 包装 `window.XHR` 时必须补拷**静态成员**（`XHR.poll/run/halt`），只拷 `prototype` 会导致
  `XHR.poll is not a function`，页面脚本崩。
