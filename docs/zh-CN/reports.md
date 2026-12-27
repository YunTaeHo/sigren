# 报告与委托

[English](../en/reports.md) · [한국어](../ko/reports.md) · [日本語](../ja/reports.md) · **简体中文** · [繁體中文](../zh-TW/reports.md)

[项目主页](../../README.zh-CN.md) · [快速上手](getting-started.md) · [轮到我了](my-turn.md) · [村庄动态](village.md) · [消息格式](messages.md) · [架构指南](architecture.md)

使用指定的 `node …/brief.mjs <key>` 查看任务、限制和报告示例。加 `--full` 查看全部规则，版本过期时重新读取。

旧版三行报告用字符串提问。结构化报告使用 `"ask":{"q":"问题"}`，没有问题时省略。完成报告至少需要一项依据，服务器仅记录，不独立核实。

## 委托示例

```json
{"v":1,"kind":"ask","rv":"r2","src":"villager:sender1","dst":"villager:worker1","goal":"检查界面","do":["打开对话"],"accept":"显示列表","ban":["deploy","merge"],"unk":[]}
```

使用现有监听接口和确认流程。`key` 和 `to` 可代替 `src` 和 `dst`。使用当前规则版本而非照抄示例。将委托编号填入 `re` 或在结论前加原委托标记。

## 检查传输和性能

`/api/live?reports=delta` 首次发送完整快照，之后只发送有变动的会话。无法还原时附带历史，序号断开时重取快照。`[protocol]` 记录请求类型、状态、字节数、规则版本匹配和结构化情况。以启动后各路径成功请求数为分母，查看上下文最新版本占比及报告与委托的结构化占比。
