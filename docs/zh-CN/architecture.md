# 架构指南

[English](../en/architecture.md) · [한국어](../ko/architecture.md) · [日本語](../ja/architecture.md) · **简体中文** · [繁體中文](../zh-TW/architecture.md)

[项目主页](../../README.zh-CN.md) · [快速上手](getting-started.md) · [轮到我了](my-turn.md) · [村庄动态](village.md) · [报告与委托](reports.md) · [消息格式](messages.md)

Sigren 将消息送到对应队友，并把结果交还给用户。先定位出问题的流程。

1. **投递**：对话 → 发件箱 → 队友 → 回执。
2. **委托**：分派 → 确认 → 返回结果 → 唤醒委托方。
3. **报告**：保存 → 在[轮到我了](my-turn.md)查看。

1. `TalkKit.jsx` → `outbox.mjs` → `send-priority.mjs` → `conversation-run.mjs`
2. `watches.mjs` · `brief.mjs` · `msg-v1.js`
3. `team-context.mjs` · `my-turn.mjs` · `MyTurn.jsx`

## 延迟或未送达

依次检查 `outbox.mjs` 的立即或延后投递、`send-priority.mjs` 的顺序、`session-work.mjs` 的忙碌状态及 `villager-conversation-send.mjs` 的实际结果。用户直接发言即使忙碌也立即投递，只有指定延后和自动通知需要等待。

`hasArrived` 在接收方会话中查找投递编号。未知时先核对2分钟再判失败。没有 `mode` 且 `dedupKey` 以 `phone-` 或 `route-` 开头的单次投递立即判失败。手动重试也要先核对，已送达则完成，不重复发送。

## 请求顺序

`sigren.mjs` 先通过 `sigren-access.mjs` 检查访问权限，再按顺序处理。非 GET 请求必须在405判断前处理，不放入最后两个模块。服务在启动时连接。

| 用途 | 文件 |
|---|---|
| 引导 /api/onboarding* | `routes-onboarding.mjs` |
| 连接主管与组长 | `routes-personal.mjs` |
| 收件箱及终端 /api/my-turn | `routes-my-turn.mjs` |
| 健康检查与镜头 | `routes-system.mjs` |
| 对话与活动及操作 | `routes-session-read.mjs` |
| 报告与委托及上下文 | `routes-agent.mjs` |
| 用户消息与已读标记 | `routes-orders.mjs` |
| 实时数据和对话原文及待办委托 | `routes-stream.mjs` |
| 村庄界面 | `routes-office.mjs` |

| 用途 | 文件 |
|---|---|
| Claude Code 收发 | `services-conversation.mjs` |
| 会话列表 | `services-sessions.mjs` |
| 报告及密钥和 Mac 通知 | `services-records.mjs` |
| 发件箱 | `services-delivery.mjs` |
| 委托跟踪 | `services-watch.mjs` |
| 实时更新 | `services-live.mjs` |

## `apps/office/src`

| 用途 | 文件 |
|---|---|
| 导航 | `App.jsx` · `TopBar.jsx` |
| 轮到我了 | `MyTurn.jsx` · `my-turn-words.js` |
| 刷新时保护草稿 | `OfficeUpdate.jsx` |
| 对话 | `TalkKit.jsx` · `SessionPanels.jsx` |
| 只排版文字不加载图片 | `ChatText.jsx` · `RichText.jsx` |
| 设置与连接确认 | `Hud.jsx` |
| 村庄和访客 | `World.jsx` · `plaza-guests.js` · `kit.jsx` · `Workshop.jsx` |

团队与初始分工见 `shared/game-rules/teams.js` 和 `default-roster.js`（`OPEN_ROSTER`）。消息与规则见 `shared/protocol/msg-v1.js` 和 `dict-v1.js`。`worker-seats.js` 只在浏览器保存固定位置偏好和各队的会话位置。

`sigren-fixed-workers` · `sigren-worker-seats`

## 本地数据

个人版使用 `~/Library/Application Support/SigrenPersonal`，独立服务器使用 `apps/server/.sigren-runtime`。其中可能包含令牌，切勿打印或提交。

| 用途 | 文件 |
|---|---|
| 待发消息 | `outbox.json` |
| 委托 | `watches.json` |
| 报告 | `agent-reports.json` |
| 用户与分工 | `owner.json` |
| 已分派工作 | `delegations.json` |
| 已读与关闭记录 | `report-marks.json` |
| 引导 | `onboarding.json` |
| 连接与分工 | `connection.json` |
| 会话记录及工作目录 | `claude/` |
