# 報告與委託

[English](../en/reports.md) · [한국어](../ko/reports.md) · [日本語](../ja/reports.md) · [简体中文](../zh-CN/reports.md) · **繁體中文**

[專案首頁](../../README.zh-TW.md) · [快速上手](getting-started.md) · [輪到我了](my-turn.md) · [村莊動態](village.md) · [訊息格式](messages.md) · [架構指南](architecture.md)

使用指定的 `node …/brief.mjs <key>` 查看工作、限制及報告範例。加上 `--full` 查看完整規則，版本過期時重新讀取。

舊版三行報告以字串提問。結構化報告使用 `"ask":{"q":"問題"}`，沒有問題時省略。完成報告至少需要一項依據，伺服器僅記錄，不獨立查證。

## 委託範例

```json
{"v":1,"kind":"ask","rv":"r2","src":"villager:sender1","dst":"villager:worker1","goal":"檢查介面","do":["開啟對話"],"accept":"顯示清單","ban":["deploy","merge"],"unk":[]}
```

使用現有監看端點和確認流程。`key` 和 `to` 可代替 `src` 和 `dst`。請使用目前的規則版本。將委託編號填入 `re` 或在結論前加上原委託標記。

## 檢查傳輸與效能

`/api/live?reports=delta` 首次傳送完整快照，之後只傳有變動的對話。無法還原時附上歷史，序號中斷時重取快照。`[protocol]` 記錄請求類型、狀態、位元組數、規則版本是否相符及結構化情形。以啟動後各路徑成功請求數為分母，查看上下文最新版本占比及報告與委託的結構化占比。
