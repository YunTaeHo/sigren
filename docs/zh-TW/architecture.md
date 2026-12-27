# 架構指南

[English](../en/architecture.md) · [한국어](../ko/architecture.md) · [日本語](../ja/architecture.md) · [简体中文](../zh-CN/architecture.md) · **繁體中文**

[專案首頁](../../README.zh-TW.md) · [快速上手](getting-started.md) · [輪到我了](my-turn.md) · [村莊動態](village.md) · [報告與委託](reports.md) · [訊息格式](messages.md)

Sigren 將訊息送到對應的隊友，並把結果交還給使用者。請先找出問題所在的流程。

1. **傳送**：對話 → 寄件匣 → 隊友 → 回條。
2. **委託**：交辦 → 確認 → 回傳結果 → 喚醒委託方。
3. **報告**：儲存 → 在[輪到我了](my-turn.md)查看。

1. `TalkKit.jsx` → `outbox.mjs` → `send-priority.mjs` → `conversation-run.mjs`
2. `watches.mjs` · `brief.mjs` · `msg-v1.js`
3. `team-context.mjs` · `my-turn.mjs` · `MyTurn.jsx`

## 延遲或未送達

依序檢查 `outbox.mjs` 的立即或延後傳送、`send-priority.mjs` 的順序、`session-work.mjs` 的忙碌狀態及 `villager-conversation-send.mjs` 的實際結果。使用者直接發言即使忙碌也立即傳送，僅指定延後和自動通知需要等待。

`hasArrived` 在接收方對話中尋找傳送編號。未知時先核對2分鐘再判失敗。沒有 `mode` 且 `dedupKey` 以 `phone-` 或 `route-` 開頭的單次傳送立即判失敗。手動重試也須先核對，已送達就完成，不重複傳送。

## 請求順序

`sigren.mjs` 先透過 `sigren-access.mjs` 檢查存取權限，再依序處理。非 GET 請求必須在405判斷前處理，不可放入最後兩個模組。服務於啟動時連接。

| 用途 | 檔案 |
|---|---|
| 導覽 /api/onboarding* | `routes-onboarding.mjs` |
| 連接主管與組長 | `routes-personal.mjs` |
| 收件匣及終端機 /api/my-turn | `routes-my-turn.mjs` |
| 健康檢查與鏡頭 | `routes-system.mjs` |
| 對話與活動及操作 | `routes-session-read.mjs` |
| 報告與委託及上下文 | `routes-agent.mjs` |
| 使用者訊息與已讀標記 | `routes-orders.mjs` |
| 即時資料和對話原文及待辦委託 | `routes-stream.mjs` |
| 村莊介面 | `routes-office.mjs` |

| 用途 | 檔案 |
|---|---|
| Claude Code 收發 | `services-conversation.mjs` |
| 對話清單 | `services-sessions.mjs` |
| 報告及金鑰和 Mac 通知 | `services-records.mjs` |
| 寄件匣 | `services-delivery.mjs` |
| 委託追蹤 | `services-watch.mjs` |
| 即時更新 | `services-live.mjs` |

## `apps/office/src`

| 用途 | 檔案 |
|---|---|
| 導覽 | `App.jsx` · `TopBar.jsx` |
| 輪到我了 | `MyTurn.jsx` · `my-turn-words.js` |
| 重新整理時保護草稿 | `OfficeUpdate.jsx` |
| 對話 | `TalkKit.jsx` · `SessionPanels.jsx` |
| 只排版文字不載入圖片 | `ChatText.jsx` · `RichText.jsx` |
| 設定與連線確認 | `Hud.jsx` |
| 村莊與訪客 | `World.jsx` · `plaza-guests.js` · `kit.jsx` · `Workshop.jsx` |

團隊與初始分工見 `shared/game-rules/teams.js` 和 `default-roster.js`（`OPEN_ROSTER`）。訊息與規則見 `shared/protocol/msg-v1.js` 和 `dict-v1.js`。`worker-seats.js` 僅在瀏覽器儲存固定位置偏好及各隊的工作階段位置。

`sigren-fixed-workers` · `sigren-worker-seats`

## 本機資料

個人版使用 `~/Library/Application Support/SigrenPersonal`，獨立伺服器使用 `apps/server/.sigren-runtime`。其中可能包含權杖，請勿輸出或提交。

| 用途 | 檔案 |
|---|---|
| 待傳訊息 | `outbox.json` |
| 委託 | `watches.json` |
| 報告 | `agent-reports.json` |
| 使用者與分工 | `owner.json` |
| 已交辦工作 | `delegations.json` |
| 已讀與關閉紀錄 | `report-marks.json` |
| 導覽 | `onboarding.json` |
| 連線與分工 | `connection.json` |
| 對話紀錄及工作目錄 | `claude/` |
