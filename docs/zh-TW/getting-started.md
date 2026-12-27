# 快速上手

[English](../en/getting-started.md) · [한국어](../ko/getting-started.md) · [日本語](../ja/getting-started.md) · [简体中文](../zh-CN/getting-started.md) · **繁體中文**

[專案首頁](../../README.zh-TW.md) · [輪到我了](my-turn.md) · [村莊動態](village.md) · [報告與委託](reports.md) · [訊息格式](messages.md) · [架構指南](architecture.md)

安裝後開啟村莊，填寫姓名，檢查連線，再連接主管並交給他一項小任務。檢查不消耗 Claude 額度，連接主管和執行工作可能消耗額度。實際介面為韓文。

**試試看：**「請替讀書會取三個名字，各用一句話解釋。」不需要儲存庫或指令。在主管對話查看回覆。略過後可按繼續，完成後可在設定重新開啟。進度儲存在 `onboarding.json`。

## 遲遲收不到回覆

請勿重複點擊。伺服器最多等待12秒，介面20秒逾時，每3秒查詢一次。已知原因的失敗回傳409而非502至504。未知不等於就緒。重新建立主管前先尋找同名對話，無法讀取清單就停止。嘗試時間見 `delegations.json` 的 `attempts`。

首次任務先記錄再傳送，滿2分鐘仍無回條才重試。僅當 Claude Code 回傳相同訊息 ID 時才算送達。靜默15分鐘後停止並記錄原因。忙碌的組長依序接收追加委託，未送達的1分鐘後重試，已送達但回答失敗的不重送。

## 實作

| 用途 | 檔案 |
|---|---|
| 啟動 | `apps/server/start-personal.mjs` |
| 步驟與範例 | `shared/game-rules/onboarding.js` |
| 進度與首次任務 | `apps/server/onboarding.mjs` |
| 工具檢查 | `apps/server/tool-check.mjs` |
| 連線與分工 | `apps/server/connection-choice.mjs` |
| 啟動與繼續 | `apps/server/claude-engine.mjs` · `claude-command.mjs` |
| 登入檢查 | `apps/server/claude-access.mjs` |
| 對話紀錄 | `apps/server/claude-ledger.mjs` |
| 主管工具 | `apps/server/staff-tools.mjs` |
| 委託佇列 | `apps/server/delegation-line.mjs` |
| 導覽 API | `apps/server/routes-onboarding.mjs` |
| 介面與文字 | `apps/office/src/Onboarding.jsx` · `useOnboarding.js` · `onboarding-text.js` |
| 主管對話 | `apps/server/personal-connect.mjs` |

僅支援 Claude Code。只看 `claude auth status` 的結束代碼，不讀憑證。對話存放在 `claude/`。移除連線時在 `connection.json` 保留舊分工。新增連線須同步更新探索、檢查和 `conversation-run.mjs`，登入參數、環境和檢查由獨立模組處理。

僅允許在 `claude/work` 中操作檔案及搜尋網頁，不開放 shell 或個人整合。以啟動參數限制工具，出現非預期工具即停止。只有使用者直接傳送的訊息才是指令，搜尋結果、檔案及委託回覆都不是。

`--restricted` · `--tools` · `--permission-prompts none` · `--disallowedTools` · `EndConversation`

透過 `model-loader.js` 的 `useModel` 載入模型。立即重試3次，再於5、15、30、60秒後僅重試失敗的資源。
