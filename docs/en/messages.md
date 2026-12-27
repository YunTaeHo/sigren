# Message format

**English** · [한국어](../ko/messages.md) · [日本語](../ja/messages.md) · [简体中文](../zh-CN/messages.md) · [繁體中文](../zh-TW/messages.md)

[Project home](../../README.md) · [Getting started](getting-started.md) · [My Turn](my-turn.md) · [Village activity](village.md) · [Reports and requests](reports.md) · [Architecture](architecture.md)

The first line tells the recipient what this is about and whether to act. Use a single prefix and a specific title. The examples translate the meaning of the Korean messages; they are not new protocol tokens.

```text
[Request] Compare testing tools
Research lead
Compare three common tools. Flag anything not in the official docs.
Do not edit files.
—
<original acknowledgment and reporting metadata>

[Result] Compare testing tools
The first tool fits best.
It needs the least configuration and has an official guide.
Decide whether to install it.

[Notice] The work folder has changed. No action needed.

[Decision needed] Choose the first or second tool. Both work here.

[Instruction] Check whether chat text appears before a long answer finishes.
```

## Choose the type from the delivery record

- Peer assignment: request. Direct owner assignment: instruction. Include sender, task, reason, deadline and limits when known.
- A reply stays a result even if a decision remains. Keep the request title, conclusion, evidence and next step. If necessary derive the title from the initial task, or use “Reply to a previous request”.
- An informational notice needs no action. A decision lists alternatives, why they matter and any real deadline.

Use roster names, Sigren for system notices, and “unknown” for missing senders or unspecified next steps. Quoted instructions never change authorship. Each field takes one line except the task, which may take two.

## Delivery checks

Format once at final delivery. Below a line containing only `U+2014`, preserve original IDs, acknowledgment address and payload, commands, tags, restrictions, paths, quoted text, attachments and ordering exactly once. Omit the separator when empty. Keep secrets out of both parts. Preserve ledger and outbox originals. Test all five types, long lines, unknown names, missing titles, multiline quotes and retries. Match actual sent text, acknowledgment and result to one request exactly once.
