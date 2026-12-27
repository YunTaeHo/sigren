# Architecture

**English** · [한국어](../ko/architecture.md) · [日本語](../ja/architecture.md) · [简体中文](../zh-CN/architecture.md) · [繁體中文](../zh-TW/architecture.md)

[Project home](../../README.md) · [Getting started](getting-started.md) · [My Turn](my-turn.md) · [Village activity](village.md) · [Reports and requests](reports.md) · [Message format](messages.md)

Sigren delivers a message to the right teammate and brings the result back to the owner. Start with the flow that failed.

1. **Delivery**: chat → outbox → agent → receipt.
2. **Request**: assign → acknowledge → return result → wake requester.
3. **Report**: record → review in [My Turn](my-turn.md).

1. `TalkKit.jsx` → `outbox.mjs` → `send-priority.mjs` → `conversation-run.mjs`
2. `watches.mjs` · `brief.mjs` · `msg-v1.js`
3. `team-context.mjs` · `my-turn.mjs` · `MyTurn.jsx`

## Delayed or missing messages

Check `outbox.mjs` for immediate vs deferred delivery, `send-priority.mjs` for order, `session-work.mjs` for busy status and `villager-conversation-send.mjs` for the actual result. Direct owner messages go through even when busy. Only deferred sends and automatic notifications wait.

`hasArrived` looks for a delivery ID in the recipient’s conversation. When uncertain, check for two minutes before marking failure. A one-off without `mode` whose `dedupKey` starts with `phone-` or `route-` fails immediately. Recheck even on a manual retry. A receipt means complete, never send twice.

## Request order

`sigren.mjs` checks access in `sigren-access.mjs` first, then tries handlers in order. Handle non-GET requests before the 405 guard, not in the last two handlers. Services are wired at startup.

| Role | File |
|---|---|
| Setup /api/onboarding* | `routes-onboarding.mjs` |
| Connect lead and teams | `routes-personal.mjs` |
| Inbox and terminals /api/my-turn | `routes-my-turn.mjs` |
| Health and camera | `routes-system.mjs` |
| Chat / activity / actions | `routes-session-read.mjs` |
| Reports / requests / context | `routes-agent.mjs` |
| Owner messages and read marks | `routes-orders.mjs` |
| Live data / transcripts / pending requests | `routes-stream.mjs` |
| Village UI | `routes-office.mjs` |

| Role | File |
|---|---|
| Claude Code I/O | `services-conversation.mjs` |
| Session list | `services-sessions.mjs` |
| Reports / keys / Mac alerts | `services-records.mjs` |
| Outbox | `services-delivery.mjs` |
| Request tracking | `services-watch.mjs` |
| Live updates | `services-live.mjs` |

## `apps/office/src`

| Role | File |
|---|---|
| Navigation | `App.jsx` · `TopBar.jsx` |
| My Turn | `MyTurn.jsx` · `my-turn-words.js` |
| Protect drafts on refresh | `OfficeUpdate.jsx` |
| Conversations | `TalkKit.jsx` · `SessionPanels.jsx` |
| Text formatting without remote images | `ChatText.jsx` · `RichText.jsx` |
| Settings / connection / confirmation | `Hud.jsx` |
| Village and guests | `World.jsx` · `plaza-guests.js` · `kit.jsx` · `Workshop.jsx` |

Teams and initial roles: `shared/game-rules/teams.js` and `default-roster.js` (`OPEN_ROSTER`). Messages and rules: `shared/protocol/msg-v1.js` and `dict-v1.js`. `worker-seats.js` keeps only the fixed-position preference and per-team session positions in the browser.

`sigren-fixed-workers` · `sigren-worker-seats`

## Local data

The personal app uses `~/Library/Application Support/SigrenPersonal`; the standalone server uses `apps/server/.sigren-runtime`. Both can contain tokens. Never print or commit their contents.

| Role | File |
|---|---|
| Pending messages | `outbox.json` |
| Requests | `watches.json` |
| Reports | `agent-reports.json` |
| Owner and assignments | `owner.json` |
| Delegated work | `delegations.json` |
| Read and dismissed items | `report-marks.json` |
| Setup | `onboarding.json` |
| Provider assignments | `connection.json` |
| Ledger and work folder | `claude/` |
