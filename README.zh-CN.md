# Sigren

[English](README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · **简体中文** · [繁體中文](README.zh-TW.md)

Sigren 是在 Mac 上运行的 3D 村庄。你可以把任务分给多位 AI 队友，在“轮到我了”中集中查看待答问题和中断的任务。请自行安装 Claude Code 并登录。

**应用界面目前仅支持韩语。** 简体中文仅适用于文档。

![中央城堡和各团队的建筑](./sigren-village.jpg)

*连接 Claude Code 之前的村庄。“?”表示暂时无法确认终端会话的状态。*

这是个人开发的早期版本，并非由 Anthropic 制作、认可或赞助。Claude 和 Claude Code 是 Anthropic 的商标。

## 适用场景

如果你同时使用多个终端，可通过引导完成首次委托，与主管、调研、开发、验证和评审五位队友对话。问题、中断和新报告集中显示。其他终端中的 Claude Code 会话只显示状态，请回到原终端回答。

## 安装与启动

需要 macOS 13 或更高版本、Node.js 22.13 或更高版本，以及 Claude 付费套餐或 Console 账号。不支持免费套餐、Windows 或 Linux。

运行 `curl -fsSL https://claude.ai/install.sh | bash` 安装，再运行 `claude` 登录。

```sh
git clone https://github.com/YunTaeHo/sigren.git
cd sigren
(cd apps/office && npm ci && npx vite build)
node apps/server/start-personal.mjs
```

下次只需在 `sigren` 目录中运行最后一行。浏览器会打开 http://127.0.0.1:48470/office/ 。若端口被占用，请使用终端显示的新地址。按 Control+C 停止。

数据目录、端口和禁止自动打开浏览器：`~/Library/Application Support/SigrenPersonal` · `--data <folder>` · `--port <number>` · `--no-open`

## 费用与隐私

- 使用你自己的 Claude 配额或 API 余额。多人同时工作会加快消耗。
- 根据你与 Anthropic 的协议，输入内容和 AI 读取的文件会通过 Claude Code 发送给 Anthropic。AI 无需确认即可搜索网页，搜索词可能包含对话或文件片段。
- 终端里的 `ANTHROPIC_API_KEY` 会传给 Claude Code，费用可能记在该密钥下而非套餐内。Sigren 不读取或保存登录信息，也不运营远程服务器。

## 仍然存在的风险

AI 可直接修改数据目录下 `runtime/claude/work` 内的文件，不会先征求同意。它不能运行 shell 命令，也无法开启此权限。你自己运行修改过的脚本时，脚本具有你的权限，请先检查改动。同一台 Mac 上的其他程序可能读取对话并冒用你的身份发送消息。请按[安全说明](docs/zh-CN/security.md)私下报告漏洞，不要提交公开议题。

## 文档

- [快速上手](docs/zh-CN/getting-started.md) · [轮到我了](docs/zh-CN/my-turn.md) · [村庄动态](docs/zh-CN/village.md)
- [报告与委托](docs/zh-CN/reports.md) · [消息格式](docs/zh-CN/messages.md) · [架构指南](docs/zh-CN/architecture.md)
- [AI 开发指南](docs/zh-CN/agent-guide.md)

## 测试

```sh
(cd apps/server && node --test *.test.mjs)
node --test scripts/*.test.mjs apps/office/*.test.mjs apps/office/src/*.test.mjs shared/protocol/*.test.js
```

依赖变更后，请运行 `node scripts/notices.mjs` 更新许可声明。

## 许可证

Sigren 采用 [MIT 许可证](LICENSE)。[第三方软件和素材](docs/zh-CN/third-party.md)保留各自的许可条款。
