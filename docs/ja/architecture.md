# 設計ガイド

[English](../en/architecture.md) · [한국어](../ko/architecture.md) · **日本語** · [简体中文](../zh-CN/architecture.md) · [繁體中文](../zh-TW/architecture.md)

[プロジェクト概要](../../README.ja.md) · [はじめに](getting-started.md) · [自分の番](my-turn.md) · [村の様子](village.md) · [報告と依頼](reports.md) · [メッセージの書式](messages.md)

Sigren は担当者へ確実に伝え、結果を本人に返します。問題のある流れから確認します。

1. **配信**：会話 → 送信箱 → 担当 → 受領。
2. **依頼**：委託 → 受領 → 結果 → 依頼元の再開。
3. **報告**：記録 → [自分の番](my-turn.md)で確認。

1. `TalkKit.jsx` → `outbox.mjs` → `send-priority.mjs` → `conversation-run.mjs`
2. `watches.mjs` · `brief.mjs` · `msg-v1.js`
3. `team-context.mjs` · `my-turn.mjs` · `MyTurn.jsx`

## 遅延・未着の調査

`outbox.mjs` で即時か保留か、`send-priority.mjs` で順番、`session-work.mjs` で作業中の判定、`villager-conversation-send.mjs` で実際の結果を確認します。本人の発言は作業中も即時で、保留指定と自動通知だけが待ちます。

`hasArrived` は相手の会話で配信 ID を探します。不明なら2分間確認してから失敗にします。`mode` がなく `dedupKey` が `phone-` または `route-` で始まる単発送信は即時失敗です。手動再送でも到着済みなら完了とし、重複送信しません。

## リクエストの順序

`sigren.mjs` は `sigren-access.mjs` で接続を確認してから順に処理します。GET 以外は405判定より前で扱い、末尾の2つには追加しません。サービスは起動時に接続します。

| 役割 | ファイル |
|---|---|
| 初期設定 /api/onboarding* | `routes-onboarding.mjs` |
| リーダー・チーム接続 | `routes-personal.mjs` |
| 受信箱・端末 /api/my-turn | `routes-my-turn.mjs` |
| 稼働確認・カメラ | `routes-system.mjs` |
| 会話・活動・操作 | `routes-session-read.mjs` |
| 報告・依頼・文脈 | `routes-agent.mjs` |
| 本人の発言・既読 | `routes-orders.mjs` |
| ライブ情報・会話原文・待機依頼 | `routes-stream.mjs` |
| 村の画面 | `routes-office.mjs` |

| 役割 | ファイル |
|---|---|
| Claude Code の入出力 | `services-conversation.mjs` |
| 会話一覧 | `services-sessions.mjs` |
| 報告・鍵・Mac 通知 | `services-records.mjs` |
| 送信箱 | `services-delivery.mjs` |
| 依頼追跡 | `services-watch.mjs` |
| ライブ更新 | `services-live.mjs` |

## `apps/office/src`

| 役割 | ファイル |
|---|---|
| 画面切替 | `App.jsx` · `TopBar.jsx` |
| 自分の番 | `MyTurn.jsx` · `my-turn-words.js` |
| 更新時の下書き保護 | `OfficeUpdate.jsx` |
| 会話 | `TalkKit.jsx` · `SessionPanels.jsx` |
| 画像を読み込まない書式表示 | `ChatText.jsx` · `RichText.jsx` |
| 設定・接続・確認 | `Hud.jsx` |
| 村とゲスト | `World.jsx` · `plaza-guests.js` · `kit.jsx` · `Workshop.jsx` |

チームと初期配置は `shared/game-rules/teams.js` と `default-roster.js`（`OPEN_ROSTER`）、通信と規則は `shared/protocol/msg-v1.js` と `dict-v1.js` です。`worker-seats.js` は固定設定とチーム別の席だけをブラウザーに保存します。

`sigren-fixed-workers` · `sigren-worker-seats`

## ローカルデータ

個人版は `~/Library/Application Support/SigrenPersonal`、単体サーバーは `apps/server/.sigren-runtime` を使用します。トークンを含むので表示・コミットしません。

| 役割 | ファイル |
|---|---|
| 送信待ち | `outbox.json` |
| 依頼 | `watches.json` |
| 報告 | `agent-reports.json` |
| 本人と担当 | `owner.json` |
| 委託した仕事 | `delegations.json` |
| 既読と終了記録 | `report-marks.json` |
| 初期設定 | `onboarding.json` |
| 接続ごとの担当 | `connection.json` |
| 会話台帳・作業場所 | `claude/` |
