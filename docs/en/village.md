# Village activity

**English** · [한국어](../ko/village.md) · [日本語](../ja/village.md) · [简体中文](../zh-CN/village.md) · [繁體中文](../zh-TW/village.md)

[Project home](../../README.md) · [Getting started](getting-started.md) · [My Turn](my-turn.md) · [Reports and requests](reports.md) · [Message format](messages.md) · [Architecture](architecture.md)

Select a character to see their name, activity and one line about the task, then open chat. At a distance, use the team buildings, movement and a single overhead marker. When labels overlap, selected people and those who need attention take priority. Use Village activity to find people outside the camera view.

## Activity list, in order

1. **Stopped**: a current error, block or interruption. Movement stops; an exclamation mark appears. Show only confirmed reasons.
2. **Waiting**: an hourglass means approval or input is needed. An envelope means a separate new report.
3. **Working**: confirmed execution shows a tool and motion. Only show a real task title.
4. **Unknown**: missing data or a placeholder gets a question mark, never an inferred error or break.
5. **Idle**: a confirmed end or break puts the tools away.

## Fixed positions

Enabled by default. Up to seven people per team keep their spots when they return, unless reassigned or replaced. Disable to sort by status and recency. Re-enabling pins the current layout.

`activityFor(session)` in `apps/office/src/village-activity.js` derives `kind`, `label` and `detail` from evidence, not role, team or title. `activity-look.js` adds shapes and text alongside color. Show only safe labels and details, not raw data or IDs. Test recovery, deduplication, selection, chat, taps and return at widths 1440 and 390.
