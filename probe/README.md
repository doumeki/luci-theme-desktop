# probe/ — 真机渲染验证脚本

用 headless Firefox + geckodriver（Marionette 协议）探测路由器上 LuCI 页面的
**实际渲染**（DOM 断言：widget 配色、toast badge、bell toggle、bandwidth 端点等）。
本地 node 测试跑不了 LuCI runtime（无 ucode/lua），必须真机探测。

## 用法

```bash
# 在 theme git 根目录运行（package/custom/luci-theme-desktop/）
node probe/<script>.js
```

依赖：geckodriver + firefox headless（snap 安装，`/snap/bin/`）。

- **默认设备**：192.0.2.1（ucode track，空密码，直接登录）
- **2.253（Lua/master track，LuCI 有密码）**：
  ```bash
  PROBE_ROUTER=192.0.2.1 PROBE_SSH=192.0.2.1 PROBE_SSH_KEY=~/.ssh/id_ed253 node probe/<script>.js
  ```
  PROBE_SSH 模式：ssh 铸 ubus session（`ubus call session create/set`）注入 **`sysauth` cookie**
  ——Lua runtime 的 dispatcher 只认 `sysauth`（`sysauth_http` 是 ucode runtime 的名字）。
  注入后 lib 自动重新 nav 一次（首次 nav 渲染的是未登录引导页）。

## 铁律（踩过的坑，详见记忆 luci-debugging-lessons / marionette-test-runner）

- **ExecuteScript 只用单行表达式**——多语句脚本必挂（firefox headless 挂起三重根因之一）
- **杀进程用 `'[f]irefox.*--headless'` / `'[g]eckodriver --port'` pattern**——裸 `firefox` 会杀掉用户的桌面浏览器
- 设备分工：ucode 包只部署 1.1，2.253 只装 master 分支构建的包
- probe 操作 uci 配置前先备份到 /tmp 文件
- 不分析截图（Read 不支持），一律日志/DOM 文本诊断

## 运维工具（同目录）

- `deploy-theme.sh <device>|253` — 构建 + 部署主题包（md5 校验 + 分支防呆 + 253 自动清模板缓存）
- `theme-ctl.sh desktop|argon [dev1|dev2]` — 切换 luci 主题（只改 uci + rm 缓存，不重启 uhttpd）

## 文件

- `lib.js` — 公共库：启动 geckodriver（带重试）、登录、导航、断言主题、finish 清理
- `sticky-v4.js` — 便笺 v4（槽位身份模型）全场景 6 步验证：桌面/移动端加载 1+3 槽、关闭传播、**重载后 closed 存活**、重开同步
- `sticky-store-probe.js` — 便笺写路径真机验证（0.1.0-102/124）：防抖窗口内**快速刷新**靠 pagehide flush 保住写入；随后精确还原用户内容（可重复跑，不破坏数据）
- `clean-sticky.sh` — 便笺测试污染全清（stickysync + widgets/mobile_widgets 的 sticky-note 实例）
- `clean-sticky-keep.sh` — 保留有内容槽的清理：删 v3 残留 sticky-note 实例（布局缓存）+ 空槽条目，内容（便1/便3）不丢
- 各验证脚本 — 一次验证一个行为（badge-toast / bell-toggle / widget-colors / net-traffic-live / diag-master78 等）
