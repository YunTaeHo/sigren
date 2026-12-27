# Working on Sigren

**English** · [한국어](docs/ko/agent-guide.md) · [日本語](docs/ja/agent-guide.md) · [简体中文](docs/zh-CN/agent-guide.md) · [繁體中文](docs/zh-TW/agent-guide.md)

## Before editing

1. Open the [architecture guide](docs/en/architecture.md) yourself and identify the affected flow and files.
2. Read the one relevant guide below. If the link points into the architecture guide, go straight from that section to the code.
3. Read the implementation and its test (`name.test.mjs`). When the implementation and docs disagree, follow the code and update the docs in the same change.

| Task | Start here |
|---|---|
| Find a translation | [Documentation index](docs/README.md) |
| Delayed, duplicate or unconfirmed delivery | [Delivery checks](docs/en/architecture.md#delayed-or-missing-messages) |
| Missing questions or incorrect terminal state | [My Turn](docs/en/my-turn.md) |
| Add a server endpoint | [Request order](docs/en/architecture.md#request-order) |
| Change outgoing message titles or bodies | [Message format](docs/en/messages.md) |
| Missing results or report ordering | [Reports and requests](docs/en/reports.md) |
| Character behavior | [Village activity](docs/en/village.md) |
| Setup, provider selection or lead connection | [Getting started](docs/en/getting-started.md) |

## Invariants

1. Deliver direct owner messages immediately, even to a busy agent. Only explicitly deferred messages and automatic notifications wait.
2. If delivery is uncertain, check the receipt before retrying. Never deliver a message twice.
3. Display unknown values as unverified, never as zero or healthy.
4. Check access in `sigren-access.mjs` before handling any request.

## Code style

- Do not add comments. Use names for meaning, test names for behavior, and commit bodies for rationale. Document cross-file rules in the architecture guide.
- Keep one responsibility per function and one action per line. Limit lines to 160 characters.
- Use descriptive names such as `message` and `watch`, not `m` and `w`.
- Use early returns for invalid conditions. Do not hard-code numbers or IDs. Resolve roles through `shared/game-rules/teams.js`.
- Use `apps/server/json-store.mjs` for file storage rather than creating another implementation.
- Add endpoints to the appropriate `routes-*.mjs` and behavior to separate modules. Use `sigren.mjs` and `App.jsx` only for wiring.
- Do not add dependencies. If one is essential, explain why and ask the owner first.

## Refactoring

Clean up only files you touch. Separate cleanup from behavior changes in different commits. Before removing a comment, preserve its rationale in tests or documentation if it is missing there.

```sh
node scripts/code-rules.mjs
node scripts/same-code.mjs HEAD apps/server/outbox.mjs
node scripts/code-rules.mjs --lower
```

These commands check the rules, compare executable code before and after cleanup, and tighten limits to match improvements. Never raise limits.

## Completion checklist

1. Tests cover the changed behavior.
2. The full test suite and UI build pass.
3. For UI changes, inspect the result at widths of 1440 and 390 pixels.
4. Update the architecture guide when endpoints, files or stored data change. Keep it within 120 lines and put details in feature guides.
5. Do not include company names, personal email addresses, real conversation IDs or addresses. Run `node scripts/company-text.mjs` and confirm no matches. Regenerate notices with `node scripts/notices.mjs` after package changes.

## Ask first

Obtain approval before remote pushes, publication, external messages, paid operations, permission or access changes, or deleting records. Never read or print tokens or secrets.

## Guide language selectors

| Topic | Language selector |
|---|---|
| Architecture | [Choose a language](docs/architecture.md) |
| Getting started | [Choose a language](docs/getting-started.md) |
| My Turn | [Choose a language](docs/my-turn.md) |
| Village activity | [Choose a language](docs/village.md) |
| Reports and requests | [Choose a language](docs/reports.md) |
| Message format | [Choose a language](docs/messages.md) |
