---
name: bg-business-rules
description: "Wallpaper business rules — preview, refresh, apply, save behaviors for all modes"
metadata: 
  node_type: memory
  type: reference
  originSessionId: dc09cae5-67fd-4c35-b8f4-736b06fd2b90
---

# Wallpaper 业务规则

## 四种模式

| 模式 | 图片来源 | 说明 |
|---|---|---|
| **Gradient** | CSS 渐变 | 用户自定义颜色、位置、角度。无外部文件。 |
| **Built-in** | 本地 `/background/` 目录 | 管理员上传的图片。随机循环。 |
| **Bing** | Bing Daily API | 每日自动更新（24h TTL）。 |
| **Picsum** | Picsum Photos API | 每次 Refresh 即兴换一张。 |

## 预览

打开设置面板时，Bing / Picsum 预览显示的是**最近一次下载的预览图**（缓存文件 `wallpaper_<mode>.jpg`）：
- 有缓存 → 直接显示，**不**下载（不打扰）。
- 无缓存（首次切换）→ **自动后台下载**（`random_wallpaper?mode=X&preview=1`）：
  - toast 提示「正在下载预览…」（4s 自动消失）→ 预览窗 loading 动画 → 完成显示 + toast「预览已就绪」。
  - 失败 → toast「预览下载失败 / 网络错误」。
- 预览下载**只写缓存文件**，不碰确认文件（`_desktop.jpg`）→ 桌面始终不受影响，直到用户 Apply。

切到 Gradient → 预览窗显示渐变效果（可拖动圆点调参）。
切到 Built-in → 从本地图库随机选一张。

## Refresh 按钮

Refresh 的目的是**在确认前先看下喜欢不喜欢**。仅在 Bing 和 Picsum 可见。它是**唯一强制重新下载**的途径（`force=1`）。

点击 Refresh → 从互联网下载一张新图 → 仅在**预览窗**显示 → 桌面不受影响。用户可以反复点 Refresh 看不同的图。

Refresh 下载的图写入缓存文件，**会留存** —— 下次打开面板预览仍显示这张图（除非再 Refresh 或 Apply 确认了别的图）。桌面（确认文件）仍只由 Apply/OK 更新。

## Apply（应用）

Apply 的意思是「把预览当前显示的图**确认**为桌面」。分模式：

- **Gradient**：保存颜色参数，清除桌面背景图。
- **Built-in**：把当前预览的那张本地图设为桌面。
- **Bing / Picsum**：持有预览的图，保存为确认的桌面文件。后续 F5 或重新登录始终显示这张确认图，不受 Refresh 影响。

Apply 不关闭面板，方便继续微调。

## OK（确定）

等同于 Apply + 关闭面板。先应用确认的逻辑，再关闭窗口。

## Close（取消）

取消的意思是**放弃本次所有预览操作**。面板关闭，桌面保持打开前的状态不变。预览窗看到的图不会留下任何痕迹。

## Save to Built-in

Save 的目的是**把当前预览看到的图永久收藏到 Built-in 本地图库**。仅在 Bing 和 Picsum 可见。

点击 Save → 检测预览图的内容（大小 + md5）。若本地图库已有相同内容的图片，不重复保存，提示已存在。若没有，存入 `/background/` 目录，之后在 Built-in 模式中参与随机。

已保存过 → 按钮变灰不可点。切换到另一张预览图（Refresh）→ 重新检测 → 未存过则恢复可点。

## 桌面后台刷新

登录后（延迟 5 秒）执行一次。仅对 Bing 和 Picsum 生效。调用 `random_wallpaper`（不带 preview）→ 下载新图 → 静默更新桌面（缓存 + 确认文件都更新）。

- **Bing**：无 TTL，登录后即刷新一次（服务端 CACHE_TTL=0，总是重新下载）。
- **Picsum**：仅当 `picsum_auto_refresh=1` 时刷新。

服务端缓存：`CACHE_TTL=0` → 所有下载请求都从互联网重新获取（缓存文件只用于离线兜底回退）。

用户主动点击 Refresh 是独立行为（preview=1 只写缓存），与后台刷新的桌面更新互不影响。

## 文件关系总结

- **Gradient**：无文件。CSS 变量参数存在 UCI。
- **Built-in**：图库在 `/background/`，启用/禁用列表在 UCI。
- **Bing / Picsum**：两份文件 ——
  - 缓存文件 `wallpaper_<mode>.jpg`（首次自动预览下载 / Refresh / 后台刷新更新；面板预览读取它）
  - 确认文件 `wallpaper_<mode>_desktop.jpg`（**仅 Apply/OK 的 confirm 复制更新**，F5 读取）
- 下载路径区分（`random_wallpaper` 端点）：
  - `preview=1`（面板首次自动下载、手动 Refresh）→ 只写缓存文件，**不动确认文件** —— 未 Apply 前桌面始终不变
  - 无 `preview`（桌面后台刷新）→ 写缓存文件 + 同步确认文件（静默换桌面）
  - `force=1` 仅影响"是否绕过缓存 TTL 强制下载"，与 preview 正交