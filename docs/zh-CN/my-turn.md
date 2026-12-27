# 轮到我了

[English](../en/my-turn.md) · [한국어](../ko/my-turn.md) · [日本語](../ja/my-turn.md) · **简体中文** · [繁體中文](../zh-TW/my-turn.md)

[项目主页](../../README.zh-CN.md) · [快速上手](getting-started.md) · [村庄动态](village.md) · [报告与委托](reports.md) · [消息格式](messages.md) · [架构指南](architecture.md)

按 **Q**、点击顶部按钮或进入负责人办公室。问号表示有状态尚未确认，不代表收件箱为空。

1. **问题**：回答或主动关闭。已读报告不会清除问题。
2. **中断**：失败的会话或未送达的消息在恢复或确认后消失。
3. **其他终端等待回答**：请在原终端回复。
4. **新报告**：在对话中阅读或标为已读。没有问题的报告不计入角标。

## 问题何时关闭？

含问题的报告最多保留200条、90天。引用报告回答或用 `ask:` 标记关闭。聊天回复必须在问题**提出之后撰写**并送达。迟到的旧消息、新报告、通知或其他成员的回复都不算。同一轮重复提问合并，另一个未答问题保留。

排除问候和发给主管的追问。根据问号和请求用语识别，忽略客套结尾。重要决定请写入 `report.ask`。

## 广场访客

只使用 `claude agents --json`，不读取或更改历史和设置。根据 ID 和 `claude/work` 排除自身会话。命令缺失、失败或格式异常均标为未知。首次信任文件夹的提示不会列出。

`waiting` 时按 `waitingFor` 区分 `permission prompt`（授权）和 `input needed`（提问），其余显示等待（2.1.354，2026-12-25）。`plaza-guests.js` 复用数据，按等待、工作、空闲排序，最多显示6人及剩余人数。点击访客或靠近按 **E**。无数据时不显示访客。

| 用途 | 文件 |
|---|---|
| 接口 | `apps/server/routes-my-turn.mjs` |
| 分组 | `apps/server/my-turn.mjs` |
| 问题识别 | `apps/server/my-turn-questions.mjs` |
| 终端状态 | `apps/server/open-claude.mjs` |
| 界面 | `apps/office/src/MyTurn.jsx` · `my-turn-words.js` · `useMyTurn.js` |
