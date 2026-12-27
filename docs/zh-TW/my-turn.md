# 輪到我了

[English](../en/my-turn.md) · [한국어](../ko/my-turn.md) · [日本語](../ja/my-turn.md) · [简体中文](../zh-CN/my-turn.md) · **繁體中文**

[專案首頁](../../README.zh-TW.md) · [快速上手](getting-started.md) · [村莊動態](village.md) · [報告與委託](reports.md) · [訊息格式](messages.md) · [架構指南](architecture.md)

按 **Q**、點選上方按鈕或進入負責人辦公室。問號表示有狀態尚未確認，不代表收件匣是空的。

1. **問題**：回答或主動關閉。已讀報告不會清除問題。
2. **中斷**：失敗的對話或未送達的訊息會在恢復或確認後消失。
3. **其他終端機等待回答**：請在原終端機回覆。
4. **新報告**：在對話中閱讀或標為已讀。沒有問題的報告不計入徽章。

## 問題何時關閉？

含問題的報告最多保留200筆、90天。引用報告回答或用 `ask:` 標記關閉。對話回覆必須在問題**提出之後撰寫**並送達。遲到的舊訊息、新報告、通知或其他成員的回覆都不算。同一輪重複提問合併，另一個未答問題保留。

排除問候和給主管的追問。依問號和請求用語辨識，忽略客套結尾。重要決定請寫入 `report.ask`。

## 廣場訪客

只使用 `claude agents --json`，不讀取或變更歷史和設定。依 ID 和 `claude/work` 排除自身工作階段。指令缺失、失敗或格式異常均標為未知。首次信任資料夾的提示不會列出。

`waiting` 時依 `waitingFor` 區分 `permission prompt`（授權）和 `input needed`（提問），其餘顯示等待（2.1.354，2026-12-25）。`plaza-guests.js` 沿用資料，依等待、工作、閒置排序，最多顯示6人及剩餘人數。點選訪客或靠近按 **E**。無資料時不顯示訪客。

| 用途 | 檔案 |
|---|---|
| 端點 | `apps/server/routes-my-turn.mjs` |
| 分組 | `apps/server/my-turn.mjs` |
| 問題辨識 | `apps/server/my-turn-questions.mjs` |
| 終端機狀態 | `apps/server/open-claude.mjs` |
| 介面 | `apps/office/src/MyTurn.jsx` · `my-turn-words.js` · `useMyTurn.js` |
