# Sigren

[English](README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · **繁體中文**

Sigren 是在 Mac 上執行的 3D 村莊。你可以把工作分給多位 AI 隊友，在「輪到我了」集中查看待答問題和中斷的工作。請自行安裝 Claude Code 並登入。

**應用程式介面目前僅支援韓文。** 繁體中文僅適用於文件。

![中央城堡和各團隊的建築](./sigren-village.jpg)

*連接 Claude Code 前的村莊。「?」表示暫時無法確認終端機的工作階段狀態。*

這是個人開發的早期版本，並非由 Anthropic 製作、認可或贊助。Claude 和 Claude Code 是 Anthropic 的商標。

## 適用情境

若你同時使用多個終端機，可透過導覽完成首次委託，與主管、研究、開發、驗證及審查五位隊友交談。問題、中斷和新報告會集中顯示。其他終端機中的 Claude Code 工作階段僅顯示狀態，請回到原終端機回答。

## 安裝與啟動

需要 macOS 13 以上版本、Node.js 22.13 以上版本，以及 Claude 付費方案或 Console 帳號。不支援免費方案、Windows 或 Linux。

執行 `curl -fsSL https://claude.ai/install.sh | bash` 安裝，再執行 `claude` 登入。

```sh
git clone https://github.com/YunTaeHo/sigren.git
cd sigren
(cd apps/office && npm ci && npx vite build)
node apps/server/start-personal.mjs
```

下次只要在 `sigren` 目錄執行最後一行。瀏覽器會開啟 http://127.0.0.1:48470/office/ 。若連接埠已被占用，請使用終端機顯示的新網址。按 Control+C 停止。

資料目錄、連接埠及停用自動開啟瀏覽器：`~/Library/Application Support/SigrenPersonal` · `--data <folder>` · `--port <number>` · `--no-open`

## 費用與隱私

- 使用你自己的 Claude 額度或 API 點數。多人同時工作會加快消耗。
- 依你與 Anthropic 的合約，輸入內容和 AI 讀取的檔案會透過 Claude Code 傳送給 Anthropic。AI 無須確認即可搜尋網頁，搜尋詞可能含有對話或檔案片段。
- 終端機的 `ANTHROPIC_API_KEY` 會傳給 Claude Code，費用可能計入該金鑰而非方案。Sigren 不讀取或儲存登入資訊，也不營運遠端伺服器。

## 仍然存在的風險

AI 可直接修改資料目錄下 `runtime/claude/work` 內的檔案，不會先徵求同意。它不能執行 shell 指令，也無法開啟此權限。你親自執行修改過的指令稿時，指令稿具有你的權限，請先檢查變更。同一部 Mac 上的其他程式可能讀取對話並冒用你的身分傳送訊息。請依[安全說明](docs/zh-TW/security.md)私下回報漏洞，不要公開發文。

## 文件

- [快速上手](docs/zh-TW/getting-started.md) · [輪到我了](docs/zh-TW/my-turn.md) · [村莊動態](docs/zh-TW/village.md)
- [報告與委託](docs/zh-TW/reports.md) · [訊息格式](docs/zh-TW/messages.md) · [架構指南](docs/zh-TW/architecture.md)
- [AI 開發指南](docs/zh-TW/agent-guide.md)

## 測試

```sh
(cd apps/server && node --test *.test.mjs)
node --test scripts/*.test.mjs apps/office/*.test.mjs apps/office/src/*.test.mjs shared/protocol/*.test.js
```

相依套件變更後，請執行 `node scripts/notices.mjs` 更新授權聲明。

## 授權條款

Sigren 採用 [MIT 授權條款](LICENSE)。[第三方軟體和素材](docs/zh-TW/third-party.md)適用各自的授權條款。
