# Reports and requests

**English** · [한국어](../ko/reports.md) · [日本語](../ja/reports.md) · [简体中文](../zh-CN/reports.md) · [繁體中文](../zh-TW/reports.md)

[Project home](../../README.md) · [Getting started](getting-started.md) · [My Turn](my-turn.md) · [Village activity](village.md) · [Message format](messages.md) · [Architecture](architecture.md)

The assigned `node …/brief.mjs <key>` command shows your tasks, constraints and a report example. Append `--full` for all rules. Refresh them if the server flags a stale version.

A legacy three-line report uses a string for its question. Structured reports use `"ask":{"q":"Question"}` or omit `ask`. Completion needs at least one piece of evidence. The server stores it as a claim, not independent verification.

## Example request

```json
{"v":1,"kind":"ask","rv":"r2","src":"villager:sender1","dst":"villager:worker1","goal":"Check the interface","do":["Open chat"],"accept":"The list appears","ban":["deploy","merge"],"unk":[]}
```

Use the existing watch endpoint and acknowledgment flow. `key` and `to` are aliases for `src` and `dst`. Use the active rule version, not necessarily the example. Put the assigned request ID in `re` or prefix the conclusion with the original request marker.

## Checking delivery and performance

`/api/live?reports=delta` sends a full snapshot, then changed sessions only. Include history when it cannot be reconstructed. A sequence gap requires a new snapshot. `[protocol]` logs request type, status, bytes, rule match and structured format. Ratios count successful requests per route since startup: current version for context, structured usage for reports and requests.
