---
name: bg-business-rules
description: "Wallpaper business rules — preview, refresh, apply, save behaviors for all modes"
metadata: 
  node_type: memory
  type: reference
  originSessionId: dc09cae5-67fd-4c35-b8f4-736b06fd2b90
---

# Wallpaper 业务规则

> **适用版本：0.1.0-17 及以上**（预览状态机：弹回桌面图 / 首次候选保持 / Apply 闸门）
> **v76（F5 永不刷新）**：登录主动刷新、F5 优先旧图 —— 用户定义语义。
> **v77（Defaults 预览同步）**：恢复默认值会把壁纸预览/按钮同步回 gradient 视图。

## 四种模式

| 模式 | 图片来源 | 说明 |
|---|---|---|
| **Gradient** | CSS 渐变 | 用户自定义颜色、位置、角度。无外部文件。 |
| **Built-in** | 本地 `/background/` 目录 | 管理员上传的图片。随机循环。 |
| **Bing** | Bing Daily API | 每次登录主动刷新一次（无 TTL，服务端总是重新下载）。 |
| **Picsum** | Picsum Photos API | 每次 Refresh 即兴换一张。 |

## 预览（状态机）

Bing / Picsum 预览遵循三态状态机（`_ensurePreviewDownload`），核心原则：**预览永远 = "当前应显示的桌面图"**。

1. **已确认过**（`wallpaper_<mode>_desktop.jpg` 存在）→ 预览**弹回当前桌面图**，不下载、不打扰。之前 Refresh 留下的新图**不显示**（Refresh 是可撤回的"看看"）。
2. **未确认 + 有首次候选记忆**（localStorage `__desktop_wp_candidate_<mode>`）→ **保持候选**，不重新下载（首次下载没有可撤回的旧桌面，所以保持）。
3. **都没有** → 自动下载首次候选（`random_wallpaper?mode=X&preview=1`，只写缓存不动 `_desktop.jpg`）→ 显示 + **写入 localStorage 记忆**。
   - 下载过程：toast「正在下载预览…」→ loading → 完成 + 「预览已就绪」；失败 → 「预览下载失败 / 网络错误」。

切到 Gradient → 预览窗显示渐变效果（可拖动圆点调参）。
切到 Built-in → 从本地图库随机选一张。

## Refresh 按钮

Refresh 的目的是**在确认前先看下喜欢不喜欢**。仅在 Bing 和 Picsum 可见。它是**唯一强制重新下载**的途径（`force=1&preview=1`）。

点击 Refresh → 从互联网下载一张新图 → 仅在**预览窗**显示 → 桌面不受影响。用户可以反复点 Refresh 看不同的图。

**撤回语义**：Refresh 的图**不写入 localStorage 记忆**。若未 Apply 就关闭面板，下次打开预览**弹回当前桌面图**（或首次候选）—— Refresh 的图被撤回，除非 Apply 确认它。

## Apply（应用）

Apply 的意思是「把预览当前显示的图**确认**为桌面」。分模式：

- **Gradient**：保存颜色参数，清除桌面背景图。
- **Built-in**：把当前预览的那张本地图设为桌面。
- **Bing / Picsum（关键闸门）**：
  - 预览 = 确认桌面图（未 Refresh）→ **跳过 confirm**，只应用 `_desktop.jpg` → **桌面不变** —— 调字体/颜色等其它参数时，绝不会在用户不知情下换掉壁纸。
  - 预览 = 候选图（Refresh 后或首次候选）→ confirm（缓存 → `_desktop.jpg`）→ 桌面更新为新图。

Apply 不关闭面板，方便继续微调。

## OK（确定）

等同于 Apply + 关闭面板。先应用确认的逻辑，再关闭窗口。

## Close（取消）

取消的意思是**放弃本次所有预览操作**。面板关闭，桌面保持打开前的状态不变。预览窗看到的图不会留下任何痕迹。

## Save to Built-in

Save 的目的是**把当前预览看到的图永久收藏到 Built-in 本地图库**。仅在 Bing 和 Picsum 可见。

点击 Save → 检测预览图的内容（大小 + md5）。若本地图库已有相同内容的图片，不重复保存，提示已存在。若没有，存入 `/background/` 目录，之后在 Built-in 模式中参与随机。

已保存过 → 按钮变灰不可点。切换到另一张预览图（Refresh）→ 重新检测 → 未存过则恢复可点。

## 桌面后台刷新（v76 语义）

**核心规则（用户定义）：选中 Bing 的意义 = 每次登录后主动刷新一次。有新图就用新图，没有就保持。F5 永不刷新。手动刷新走 Refresh 按钮，只有确定/应用才生效。**

- **F5 / Ctrl+R 永不刷新（零 wallpaper 请求）**：
  - `header.htm` 把 `_desktop.jpg`（最后确认的桌面图）**内联**进 `#desktop-wallpaper` 样式 —— F5 加载时零 JS 下载。
  - `boot()` 快速路径 `_applyWallpaper({forceRefresh:false})` 只应用缓存 URL，不发 XHR。
  - `_backgroundRefresh` 仅在 `_isNewSession`（sessionStorage `_desktop_sid` 不存在 = 登录）时执行；F5 页面直接跳过。
  - 即便下载中途 F5，F5 后的页面也只会读到 UCI 里最后确认的 URL —— F5 永远优先旧图。
- **登录后（延迟 5 秒）静默执行一次**（`random_wallpaper?mode=X`，不带 preview、不带 force）：
  - 登录瞬间先显示旧图（快速路径），bg-refresh 下载完成才可能换。
  - 服务端 `CACHE_TTL=0` → 总是重新下载；**有新图（URL 变化）才换，失败/无 URL 保持旧图**（跳过 `r.cached` 响应）。
  - **mode 防覆盖 guard**：下载期间用户切换了模式并应用 → 不覆盖用户更新的选择。
  - 面板打开且预览模式不同 → 不更新预览窗。
- **Bing**：登录后总是刷新。**Picsum**：仅当 `picsum_auto_refresh=1` 时刷新（登录闸门同样生效）。
- 后台刷新（无 preview 参数）→ 服务端**同步更新确认文件**（`cp cache → _desktop.jpg`），下次 F5 直接内联新图。

用户主动点击 Refresh 是独立行为（preview=1 只写缓存），与后台刷新的桌面更新互不影响。

## Defaults（恢复默认值）

Defaults 是**面板内预览级别的操作**：重置表单到默认值（壁纸模式回 gradient）、应用 CSS、标记 dirty、同步预览状态。壁纸相关：select 回 gradient → 预览窗切回渐变视图、Refresh/Manage/Save 按钮隐藏。**不触发任何 wallpaper confirm** —— 桌面在 Apply/OK 之前保持不变。

## 文件关系总结

- **Gradient**：无文件。CSS 变量参数存在 UCI。
- **Built-in**：图库在 `/background/`，启用/禁用列表在 UCI。
- **Bing / Picsum**：两份文件 + 一份记忆 ——
  - 缓存文件 `wallpaper_<mode>.jpg`（首次候选下载 / Refresh / 后台刷新更新）
  - 确认文件 `wallpaper_<mode>_desktop.jpg`（**两处更新**：Apply/OK 的 `confirm_wallpaper` 复制，以及后台刷新（无 preview 参数）的服务端同步复制；`preview=1` 永不更新它。F5 读取它；面板预览弹回它）
  - localStorage `__desktop_wp_candidate_<mode>`（首次候选记忆 —— 未确认时保持候选不重下；Apply 确认后自然失效）
- 下载路径区分（`random_wallpaper` 端点）：
  - `preview=1`（面板首次自动下载、手动 Refresh）→ 只写缓存文件，**不动确认文件** —— 未 Apply 前桌面始终不变
  - 无 `preview`（桌面后台刷新）→ 写缓存文件 + 同步确认文件（静默换桌面）
  - `force=1` 仅影响"是否绕过缓存 TTL 强制下载"，与 preview 正交