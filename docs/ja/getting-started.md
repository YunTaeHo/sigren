# はじめに

[English](../en/getting-started.md) · [한국어](../ko/getting-started.md) · **日本語** · [简体中文](../zh-CN/getting-started.md) · [繁體中文](../zh-TW/getting-started.md)

[プロジェクト概要](../../README.ja.md) · [自分の番](my-turn.md) · [村の様子](village.md) · [報告と依頼](reports.md) · [メッセージの書式](messages.md) · [設計ガイド](architecture.md)

インストール後に村を開き、名前を入力し、接続を確認します。リーダーにつないで小さな仕事を一つ頼みます。接続確認は無料ですが、リーダーの接続や作業には Claude の利用枠を使う場合があります。実際の画面は韓国語です。

**依頼例：**「読書会の名前を三つ考え、それぞれの理由を一文で説明してください」。リポジトリもコマンドも不要です。リーダーの会話で返答を確認します。途中でやめたら再開ボタン、完了後は設定から開き直せます。進捗は `onboarding.json` に残ります。

## 返答が遅いとき

連打は不要です。サーバーは最長12秒待ち、画面は20秒で打ち切り、3秒ごとに状態を確認します。原因が判明した失敗は502〜504ではなく409です。不明は準備完了ではありません。リーダーを再作成する前に同じ会話名を探し、一覧を読めなければ中止します。試行時刻は `delegations.json` の `attempts` にあります。

初回の依頼は送信前に記録し、受領記録が2分間ない場合だけ再依頼します。Claude Code が同じメッセージ ID を返したときだけ到着とします。15分間応答がなければ停止して理由を記録します。作業中の担当への追加依頼は順番に送り、未着なら1分後に再送します。到着後は返答に失敗しても再送しません。

## 実装

| 処理 | ファイル |
|---|---|
| 起動 | `apps/server/start-personal.mjs` |
| 手順と例 | `shared/game-rules/onboarding.js` |
| 進捗と最初の依頼 | `apps/server/onboarding.mjs` |
| 動作確認 | `apps/server/tool-check.mjs` |
| 接続先と担当 | `apps/server/connection-choice.mjs` |
| 起動・割り込み・再開 | `apps/server/claude-engine.mjs` · `claude-command.mjs` |
| ログイン確認 | `apps/server/claude-access.mjs` |
| 会話台帳 | `apps/server/claude-ledger.mjs` |
| リーダーのツール | `apps/server/staff-tools.mjs` |
| 依頼の順番 | `apps/server/delegation-line.mjs` |
| 初期設定 API | `apps/server/routes-onboarding.mjs` |
| 画面と文言 | `apps/office/src/Onboarding.jsx` · `useOnboarding.js` · `onboarding-text.js` |
| リーダーの会話 | `apps/server/personal-connect.mjs` |

対応は Claude Code のみです。認証情報は読まず `claude auth status` の終了値だけを使います。会話は `claude/` に保存します。接続先の廃止時は以前の担当を `connection.json` に残します。接続先の探索・確認・`conversation-run.mjs` を一緒に拡張し、認証の引数・環境・確認は別に扱います。

`claude/work` 内のファイル操作とウェブ検索だけを許可します。シェルと個人設定は無効です。起動引数で制限し、未知のツールがあれば停止します。指示は本人の直接の発言だけで、検索結果、ファイルや委託先の返答は含みません。

`--restricted` · `--tools` · `--permission-prompts none` · `--disallowedTools` · `EndConversation`

村のモデルは `model-loader.js` の `useModel` で読み込みます。直後に3回再試行し、失敗したものだけ5、15、30、60秒後に再取得します。
