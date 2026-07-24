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

打开设置面板时，预览显示的是**上次确认的桌面图**。不是临时下载的图。

切到 Gradient → 预览窗显示渐变效果（可拖动圆点调参）。
切到 Built-in → 从本地图库随机选一张。
切到 Bing / Picsum → 显示已确认的桌面文件。若从未确认过，从现有缓存文件创建基准。

## Refresh 按钮

Refresh 的目的是**在确认前先看下喜欢不喜欢**。仅在 Bing 和 Picsum 可见。

点击 Refresh → 从互联网下载一张新图 → 仅在**预览窗**显示 → 桌面不受影响。用户可以反复点 Refresh 看不同的图。

Refresh 下载的图在预览窗中可见，但若关闭面板时不点 Apply/OK，它就被丢弃——下次打开面板仍显示上次确认的桌面图。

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

登录后 5 秒执行。仅对 Bing 和 Picsum 生效。

检查上次从互联网下载的时间。若超过 24 小时（Bing）/ 即时（Picsum）→ 下载新图 → 静默更新桌面。若未过期，不做任何操作。

用户主动点击 Refresh 不会重置 TTL 计时——TTL 是「从互联网下载」的间隔，不是「预览」间隔。

## 文件关系总结

- **Gradient**：无文件。CSS 变量参数存在 UCI。
- **Built-in**：图库在 `/background/`，启用/禁用列表在 UCI。
- **Bing / Picsum**：两份文件 ——
  - 缓存文件（Refresh 更新）
  - 确认文件（Apply/OK 更新，F5 读取）