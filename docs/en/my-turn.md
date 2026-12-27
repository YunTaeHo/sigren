# My Turn

**English** · [한국어](../ko/my-turn.md) · [日本語](../ja/my-turn.md) · [简体中文](../zh-CN/my-turn.md) · [繁體中文](../zh-TW/my-turn.md)

[Project home](../../README.md) · [Getting started](getting-started.md) · [Village activity](village.md) · [Reports and requests](reports.md) · [Message format](messages.md) · [Architecture](architecture.md)

Press **Q**, use the top button, or enter the owner’s office. A question mark means some status is unknown, not that the inbox is empty.

1. **Questions:** reply or explicitly dismiss. Reading the report does not close its question.
2. **Stopped:** failed sessions or undelivered messages disappear on recovery or acknowledgment.
3. **Waiting in another terminal:** answer in the original terminal.
4. **New reports:** read in chat or mark as read. Reports without questions do not count toward the badge.

## What closes a question?

Keep up to 200 reports with questions for up to 90 days. A quoted reply or `ask:` dismissal closes a report question. For chat, the delivered reply must be written **after** the question. Late delivery of older text, newer reports, notifications and other agents’ replies do not qualify. Merge duplicate questions in one turn, but keep a second unanswered question.

Greetings and delegated follow-ups to the lead are excluded. Punctuation and request phrases are heuristics; polite sign-offs are ignored. Put important decisions in `report.ask`.

## Terminal guests

Only `claude agents --json` is used. No history or preferences are read or changed. Exclude Sigren sessions by ID and `claude/work`. A missing command, error or unexpected result is unknown. Initial folder trust prompts are not listed.

For `waiting`, `waitingFor` distinguishes `permission prompt` from `input needed`; otherwise show generic waiting (Claude Code 2.1.354, 2026-12-25). `plaza-guests.js` reuses this data. Up to six guests appear: waiting first, then working, then idle. Show the overflow count. Select a guest or press **E** nearby. No guests are inferred when data is missing.

| Task | Source |
|---|---|
| Endpoint | `apps/server/routes-my-turn.mjs` |
| Sections | `apps/server/my-turn.mjs` |
| Question detection | `apps/server/my-turn-questions.mjs` |
| Terminal status | `apps/server/open-claude.mjs` |
| UI | `apps/office/src/MyTurn.jsx` · `my-turn-words.js` · `useMyTurn.js` |
