# 主题测试规范（L0–L5 / 桌面 + 移动 / 固件轮换）

> 目标：日常改动 2 分钟内可判定；发版前用九槽固件矩阵确认集成面。
> 原则：**分层、可重复、失败可定位**；冷跑只记录，热跑才判定。

## 0. 分层总览

| 层 | 名称 | 环境 | 耗时 | 门禁 |
|---|---|---|---|---|
| **L0** | 静态门禁 | 任意机器（node） | < 10 s | **阻塞**（失败不许提交） |
| **L1** | JS 行为 + 布局契约 | 本地 headless Firefox | 1–2 min | **阻塞**（失败不许合并） |
| **L2** | Lua 运行时 | 一台 Lua 设备 | < 1 min | 记录（改 controller/runtime 时阻塞） |
| **L3** | 设备扫描 | 一台在线设备 | 5–10 min | 记录（bad 页必须解释） |
| **L4** | 行为用例 H1–H11 | 一台在线设备（冷+热） | 6–10 min | **阻塞**（热跑 0 fail） |
| **L5** | 固件矩阵 | 九槽换盘 | 90–120 min | 发版前阻塞 |

---

## 1. L0 静态门禁（每台机器都能跑）

`node tests/run-headless.js`（静态段先跑，随后才是浏览器段）

| 检查 | 判定内容 |
|---|---|
| `widgetStyleContractCheck` | 控件静态样式必须 CSS 驱动，禁止 `cssText +=` 累积 |
| `intervalOwnerCheck` | 每个 `setInterval` / `new Function` 必须带 `// interval-owner:` |
| `submenuHoverGraceCheck` | 子菜单延迟隐藏不得退化为 `display:none` |
| `templateSyncCheck` | Lua `.htm` 与 ucode `.ut` 锚点一致（资源/meta/i18n/id） |
| `cbiCacheBusterCheck` | `cbi.js` 必须带 `?v=<mtime>` |
| `controllerIndexEnvCheck` | `index()` 内禁止裸调同模块函数 |
| i18n 一致性 | dict / pot / po 键对齐 |
| `secretScan` | files/tests/tools/probe/docs/po/README 无密钥 |

## 2. L1 JS 行为 + 布局契约

| 脚本 | 检查 |
|---|---|
| `tests/run-headless.js` | shell / wm / taskbar / widgets / iframe-bridge 单元与交互 |
| `tests/layout-contract.js` | 4 页快照 × 2 个宽度（390 / 980）× 5 条不变式：无横向溢出、`td`=table-cell、dynlist 图标同行、标签与控件同行、可见 tab 条 ≤1 |
| `tests/tabs-matrix.js` | 需设备：兄弟 tab 策略矩阵 |

新增页面只丢快照进 `tests/fixtures/pages/`，**不写新断言**。

## 3. L2 Lua 运行时（设备）

`ssh root@<dev> 'lua5.1 /tmp/test-runtime.lua /usr/lib/lua/luci'` → 期望 8/8。

## 4. L3 设备扫描

| 探针 | 检查 |
|---|---|
| `compat-scan.js` | 遍历全部菜单页（40–74 页）→ ok/slow/bad |
| `ui-contract.js` | 菜单 sweep、tab href、静态资源 200 |
| `app-runtime.js` | 指定 app 的浏览器错误面 |
| `theme-geometry.js` | 按钮/输入/行高几何 |
| `tabs-matrix.js` | 聚合页/子页/普通页/全壳的 tab 行为 |
| `session-expiry-device.sh` | 会话过期机制（uci_changes/401） |

## 5. 桌面端检查清单

| 项 | 判据 |
|---|---|
| 窗口 chrome | 标题栏两行、tab 镜像、地址栏、控制按钮齐全 |
| 窗口操作 | 拖动/缩放/最大化/最小化/关闭/吸附 |
| 任务栏 | 窗口按钮、开始菜单、托盘、通知 |
| 桌面 | 图标拖放、右键菜单、壁纸、控件（widgets） |
| 内容区 | 表单两列、表格行单行、按钮垂直居中、滚动条主题化 |
| 键盘 | Tab 焦点、Esc 关菜单、快捷键 |

## 6. 移动端检查清单

| 项 | 判据 |
|---|---|
| 登录页 | 键盘弹出不顶动布局、输入框 16px、卡片位置 |
| 任务栏 | 下滑隐藏/上滑出现、隐藏后窗口长满、导航后恢复、底部不闪 |
| 手势 | 左右滑切 tab（90px 或快甩）、到头可绕回、横向容器内不触发 |
| 表单 | 两列（标签右对齐）、宽控件行标签自动宽度、控件 40px、16px 输入 |
| 列表 | dynlist 每条一行（输入框+图标）、表格在自身盒内横滚 |
| 页面宽度 | 无横向溢出（`.main-right` clientWidth == scrollWidth） |
| 滚动条 | 细、主题色、不出现白色亮条 |
| 兼容降级 | `shell_mode=off` / `compat_plain` 生效，页面可用 |

## 7. 固件矩阵（九槽）

| 槽位 | 固件 | LuCI 运行时 | 包管理 | 守护的差异 |
|---|---|---|---|---|
| openwrt | OpenWrt 25.12.5 | ucode | apk | ucode 模板、apk 安装 |
| openwrt2512 | OpenWrt 25.12.6 | ucode | apk | 官方 25.12 + 依赖缺失场景 |
| immortal2512-1 | ImmortalWrt 25.12.1 | ucode | apk | 厂商定制 + apk |
| istoreos2512 | iStoreOS 25.12.6 | ucode 优先 | apk | 厂商网络配置（LAN 100.1 / br-lan 只桥 dheth0） |
| openwrt2410 | OpenWrt 24.10.8 | Lua | opkg | 官方 24.10、需补 curl+luci-lua-runtime |
| istoreos | OpenWrt 24.10.5（iStoreOS 槽） | Lua | opkg | 厂商定制 + opkg |
| ez | EzOpWrt 24.10.5 | Lua | opkg | 第三方 build 差异 |
| immortal | ImmortalWrt 25.12-SNAPSHOT | ucode | apk | SNAPSHOT 漂移 |
| lenyu | LenYu（Immortal 系） | ucode | apk | 品牌定制 |

> 现状：253 = 24.10.5（Lua，opkg）；1.1 当前 = 24.10.8（Lua，opkg）。**ucode LuCI 路径需靠 25.12 槽验证**，不能只靠 1.1。

## 8. 什么时候轮换固件

| 触发 | 最小覆盖 | 用时 |
|---|---|---|
| 仅 CSS/JS 行为（布局、手势、图标） | 不换固件：L0+L1 + 253 上 L4 热跑 | 15 min |
| 改 header/footer 模板、新增变量 | **Lua 一槽 + ucode 一槽**（253 + 25.12 任一） | 40 min |
| 改 `deploy-theme.sh` / 打包 / 依赖 | 三种包管理各一槽：opkg(24.10) + apk(25.12) + 厂商槽 | 60 min |
| 改 runbook/换盘脚本/VM 配置 | 全九槽 | 2 h |
| 发版前 | 全九槽 | 2 h |

轮换注意：
1. 源镜像只读：只做 `.vmdk_<slot>` → `.vmdk` 单向复制；
2. 每次换盘先 `vm-wait`，再部署；
3. iStoreOS 新槽首启需串口配 LAN=1.1、WAN=eth1、br-lan 加 eth0，配置后写回槽盘；
4. 官方固件缺依赖：24.10 补 `curl luci-lua-runtime`，25.12 先补 `wan` 再 `apk update`；
5. 记录固件串（`DISTRIB_ID/RELEASE`）+ 主题版本，否则结果无法归因。

## 9. 固件差异到底在哪

| 维度 | 取值 | 影响 |
|---|---|---|
| **LuCI 运行时** | Lua（≤24.10）/ ucode（≥25.12） | 模板、controller、cbi.js 三套代码路径 |
| **包管理** | opkg / apk | 安装命令、依赖解析、ipk 格式 |
| LuCI 版本 | 23.05 / 24.10 / 25.12 | 菜单结构、cbi 实现、cookie 名（`sysauth` vs `sysauth_http`） |
| 厂商定制 | iStoreOS（quickstart/dheth0）、Immortal、LenYu、EzOpWrt | 菜单、网络模型、默认 LAN、自带 app |
| app 生态 | 第三方 app 的 DOM/类名复用 | 表格被压扁、dynlist 换行这类问题 |
| 依赖可用性 | 官方最小镜像常缺 `curl`/`luci-lua-runtime` | 部署失败但主题本身没问题 |
| DSA 命名 | eth0 vs dheth0 | iStoreOS 首次配置 |

## 10. 结果记录格式

每次跑完记录：`槽位 | 固件串 | 主题版本 | 部署 | L4 冷/热 | L3 bad | 指纹判定 | 备注`。
冷跑失败必须标注“是否热跑复现”，未复现的记为已知冷启竞态。
