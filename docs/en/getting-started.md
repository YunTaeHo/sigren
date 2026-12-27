# Getting started

**English** · [한국어](../ko/getting-started.md) · [日本語](../ja/getting-started.md) · [简体中文](../zh-CN/getting-started.md) · [繁體中文](../zh-TW/getting-started.md)

[Project home](../../README.md) · [My Turn](my-turn.md) · [Village activity](village.md) · [Reports and requests](reports.md) · [Message format](messages.md) · [Architecture](architecture.md)

After installation, open the village and enter your name. Check the connection, connect the lead, then send one small task. The check is free; connecting the lead and working can consume Claude usage. The interface is Korean. These labels describe the actions, not a language setting.

**Try this:** “Suggest three names for a reading group and explain each in one sentence.” No repository or commands are needed. Look for the reply in the lead’s chat. If you skip setup, resume it from the remaining button. Once complete, reopen the guide in Settings. Progress survives restarts in `onboarding.json`.

## If a reply is late

Do not click twice. The server waits up to 12 seconds, the UI times out at 20 seconds and polls every 3 seconds. A known failure returns 409 rather than a misleading 502–504. An unknown connection is not ready. Before creating a second lead, look for the same conversation title; stop if the list cannot be read. Check `delegations.json` → `attempts`.

Record the first task before sending. Retry only after two minutes without a receipt. Receipt requires the exact message ID echoed by Claude Code. Stop after 15 minutes of silence and record why. Further assignments to a busy lead are queued one at a time. Retry undelivered assignments after one minute, never delivered ones even if the reply failed.

## Implementation

| Task | Source |
|---|---|
| Launch | `apps/server/start-personal.mjs` |
| Step order and examples | `shared/game-rules/onboarding.js` |
| Progress and first task | `apps/server/onboarding.mjs` |
| Tool check | `apps/server/tool-check.mjs` |
| Connection and assignments | `apps/server/connection-choice.mjs` |
| Launch / interrupt / resume | `apps/server/claude-engine.mjs` · `claude-command.mjs` |
| Sign-in check | `apps/server/claude-access.mjs` |
| Conversation ledger | `apps/server/claude-ledger.mjs` |
| Lead tools | `apps/server/staff-tools.mjs` |
| Delegation queue | `apps/server/delegation-line.mjs` |
| Onboarding API | `apps/server/routes-onboarding.mjs` |
| UI and copy | `apps/office/src/Onboarding.jsx` · `useOnboarding.js` · `onboarding-text.js` |
| Lead session | `apps/server/personal-connect.mjs` |

Only Claude Code is supported. Use the exit status of `claude auth status`, never credentials. Keep conversation data in `claude/`. Retain old assignments in `connection.json` when removing a provider. Extend discovery, checks and `conversation-run.mjs` together; keep login arguments, environment and checks in the access adapter.

Allow only file operations in `claude/work` and web search, never shell access or personal integrations. Enforce the tool list at launch; stop on unexpected tools. Only direct owner messages count as instructions, not search results, files or delegated replies.

`--restricted` · `--tools` · `--permission-prompts none` · `--disallowedTools` · `EndConversation`

Load village models via `useModel` in `model-loader.js`. After three immediate retries, retry only failed assets after 5, 15, 30 and 60 seconds.
