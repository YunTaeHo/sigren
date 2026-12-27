# Sigren

**English** · [한국어](README.ko.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md)

Sigren is a small 3D village that runs on your Mac. You give work to several AI teammates, and everything that needs *your* answer is collected in one place called **My Turn**. It runs Claude Code, which you install and sign in to yourself.

![Sigren’s 3D village with the central castle, team buildings, and My Turn in the top bar](./sigren-village.jpg)

*The village before Claude Code is connected. The question mark next to My Turn means Sigren can’t check terminal sessions yet.*

**The interface is in Korean only.** This is an early version made by one person.

Sigren is an independent project. It is not made, endorsed, or sponsored by Anthropic. Claude and Claude Code are trademarks of Anthropic.

## Who it is for

Developers who already use Claude Code in several terminals and lose track of which one is waiting for them.

## What you need

- A Mac with macOS 13 or later
- Node.js 22.13 or later
- Claude Code. Install it with `curl -fsSL https://claude.ai/install.sh | bash`, then run `claude` and sign in yourself.
- Your own paid Claude plan or Console account. Claude Code does not work on the free plan.

## Install and start

```sh
git clone https://github.com/YunTaeHo/sigren.git
cd sigren
(cd apps/office && npm ci && npx vite build)
node apps/server/start-personal.mjs
```

The first three lines are needed only once. Next time, run only the last line in the `sigren` folder. Your browser opens http://127.0.0.1:48470/office/. If that port is taken, Sigren picks another and prints the address. Press Control+C to stop.

Your data stays in `~/Library/Application Support/SigrenPersonal`. Use `--data <folder>`, `--port <number>`, or `--no-open` to change the defaults.

## What works

- Guided start: your name, connection check, first task
- Talking to five AI teammates: lead, research, development, verification, review
- My Turn: questions, stopped work, and new reports in one window
- Status of Claude Code sessions you opened in other terminals (working, waiting, idle). You answer in that terminal.

## What does not work yet

- Interface languages other than Korean
- Windows and Linux

## Costs and privacy

- **Using Sigren uses your own Claude usage or API credit.** Several teammates working at once use it faster.
- What you write, and the files the AI reads, are sent to Anthropic through Claude Code under your own agreement with Anthropic.
- The AI searches the web without asking. Search terms may include parts of your conversation or files.
- If `ANTHROPIC_API_KEY` is set in your terminal, it is passed on to Claude Code, which may bill that key instead of your plan.
- Sigren does not read or store your sign-in details, and it has no server of its own.

## Risks it cannot prevent

- **The AI edits files in its work folder without asking.** That folder is `runtime/claude/work` inside Sigren's data folder. It cannot run shell commands, and no setting turns that on.
- If you run a script the AI changed, it runs with your full permissions. Read the changes first.
- Other programs running on your Mac can connect to Sigren, read your conversations, and send messages as if they were you.

## Reporting a security problem

Please do not open a public issue. See [SECURITY.md](SECURITY.md).

## Where to start reading

Start with the first three guides to use the village. The second row covers the protocol and the codebase.

- [Getting started](docs/en/getting-started.md) · [My Turn](docs/en/my-turn.md) · [Village activity](docs/en/village.md)
- [Reports and requests](docs/en/reports.md) · [Message format](docs/en/messages.md) · [Architecture](docs/en/architecture.md)

| Folder | What is in it |
|---|---|
| `apps/server` | Server: message delivery, delegated tasks, reports |
| `apps/office` | 3D village screen |
| `shared` | Rules shared by the server and the screen, and the message format between AIs |
| `scripts` | Checking tools |
| `docs` | One document per feature |
- [AI contributor guide](AGENTS.md)

## Tests

```sh
(cd apps/server && node --test *.test.mjs)
node --test scripts/*.test.mjs apps/office/*.test.mjs apps/office/src/*.test.mjs shared/protocol/*.test.js
```

If an email address or a long conversation ID gets in, `scripts/company-text.test.mjs` fails. After changing packages, run `node scripts/notices.mjs` to rebuild the notices.

## License

Sigren is licensed under the [MIT License](LICENSE). Third-party software and assets retain their own licenses.

## Third-party software and images

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). In the app, open Third-party software in settings.
