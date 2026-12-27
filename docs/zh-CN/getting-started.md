# 快速上手

[English](../en/getting-started.md) · [한국어](../ko/getting-started.md) · [日本語](../ja/getting-started.md) · **简体中文** · [繁體中文](../zh-TW/getting-started.md)

[项目主页](../../README.zh-CN.md) · [轮到我了](my-turn.md) · [村庄动态](village.md) · [报告与委托](reports.md) · [消息格式](messages.md) · [架构指南](architecture.md)

安装后打开村庄，填写姓名，检查连接，再连接主管并交给他一个小任务。检查不消耗 Claude 额度，连接主管和执行任务可能消耗额度。实际界面为韩语。

**试一试：**“请给读书会起三个名字，每个用一句话解释。”无需仓库或命令。在主管对话里查看回复。跳过后可点继续按钮，完成后可在设置中重新打开。进度保存在 `onboarding.json`。

## 回复迟迟未到

不要重复点击。服务器最多等待12秒，界面20秒超时，每3秒查询一次。已知原因的失败返回409而非502至504。未知不等于就绪。重新创建主管前先查找同名会话，无法读取列表就停止。尝试时间见 `delegations.json` 的 `attempts`。

首次任务先记录再发送，满2分钟仍无回执才重试。仅当 Claude Code 返回相同消息 ID 时才算送达。静默15分钟后停止并记录原因。忙碌的组长按顺序接收追加委托，未送达的1分钟后重试，已送达但回答失败的不重发。

## 实现

| 用途 | 文件 |
|---|---|
| 启动 | `apps/server/start-personal.mjs` |
| 步骤和示例 | `shared/game-rules/onboarding.js` |
| 进度与首次任务 | `apps/server/onboarding.mjs` |
| 工具检查 | `apps/server/tool-check.mjs` |
| 连接与分工 | `apps/server/connection-choice.mjs` |
| 启动和恢复 | `apps/server/claude-engine.mjs` · `claude-command.mjs` |
| 登录检查 | `apps/server/claude-access.mjs` |
| 会话记录 | `apps/server/claude-ledger.mjs` |
| 主管工具 | `apps/server/staff-tools.mjs` |
| 委托队列 | `apps/server/delegation-line.mjs` |
| 引导 API | `apps/server/routes-onboarding.mjs` |
| 界面和文字 | `apps/office/src/Onboarding.jsx` · `useOnboarding.js` · `onboarding-text.js` |
| 主管会话 | `apps/server/personal-connect.mjs` |

仅支持 Claude Code。只看 `claude auth status` 的退出码，不读凭据。对话存放在 `claude/`。移除连接时将旧分工保留在 `connection.json`。新增连接需同时更新发现、检查和 `conversation-run.mjs`，登录参数、环境和检查由独立模块处理。

仅允许在 `claude/work` 中操作文件和搜索网页，不开放 shell 或个人集成。用启动参数限制工具，出现意外工具即停止。只有用户直接发送的消息才是指令，搜索结果、文件和委托回复都不是。

`--restricted` · `--tools` · `--permission-prompts none` · `--disallowedTools` · `EndConversation`

通过 `model-loader.js` 中的 `useModel` 加载模型。立即重试3次，再于5、15、30、60秒后仅重试失败的资源。
