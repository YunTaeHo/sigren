# Sigren

[English](README.md) · [한국어](README.ko.md) · **日本語** · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md)

Mac で動く小さな 3D の村です。複数の AI に仕事を任せ、質問や止まった仕事を「自分の番」でまとめて確認できます。ご自身でインストールしてログインした Claude Code を使います。

**アプリの表示は韓国語のみです。** この日本語版はドキュメントの翻訳です。

![中央の城と各チームの建物](./sigren-village.jpg)

*Claude Code との接続前。「?」はターミナルの状態をまだ確認できないことを示します。*

個人開発の初期版です。Anthropic による制作、推奨、支援は受けていません。Claude と Claude Code は Anthropic の商標です。

## できること

複数のターミナルを使う開発者向けです。初期設定を済ませると、リーダー、調査、開発、検証、レビューの 5 人と話せます。質問、中断、新着報告は一つの画面に集まります。他のターミナルで動く Claude Code の状態も確認できますが、返答は元のターミナルで行います。

## インストールと起動

macOS 13 以降、Node.js 22.13 以降、Claude の有料プランまたは Console アカウントが必要です。無料プラン、Windows、Linux は対象外です。

`curl -fsSL https://claude.ai/install.sh | bash` でインストールし、`claude` を起動してログインします。

```sh
git clone https://github.com/YunTaeHo/sigren.git
cd sigren
(cd apps/office && npm ci && npx vite build)
node apps/server/start-personal.mjs
```

次回からは `sigren` 内で最後の行だけを実行します。ブラウザーで http://127.0.0.1:48470/office/ が開きます。使用中なら別のポートの URL が表示されます。停止は Control+C です。

保存先、ポート、自動起動の設定：`~/Library/Application Support/SigrenPersonal` · `--data <folder>` · `--port <number>` · `--no-open`

## 料金とプライバシー

- ご自身の Claude の利用枠または API クレジットを消費します。並行作業では消費が早まります。
- 入力と AI が読むファイルは、利用者の契約に従って Claude Code 経由で Anthropic に送信されます。AI は確認なしでウェブを検索し、会話やファイルの一部が検索語に含まれることがあります。
- 端末の `ANTHROPIC_API_KEY` が引き継がれると、プランの代わりにキーに課金される場合があります。Sigren はログイン情報を読み取ったり保存したりせず、外部サーバーを運営していません。

## 保護できないこと

AI はデータフォルダーの `runtime/claude/work` 内を確認なしで編集します。シェルコマンドの実行は有効にできませんが、変更したスクリプトを自分で実行すると自分の権限で動きます。先に差分を確認してください。同じ Mac 上の別のプログラムが会話を読んだり、本人として送信したりする可能性があります。脆弱性は公開せず [セキュリティ窓口](docs/ja/security.md)へ。

## ガイド

- [はじめに](docs/ja/getting-started.md) · [自分の番](docs/ja/my-turn.md) · [村の様子](docs/ja/village.md)
- [報告と依頼](docs/ja/reports.md) · [メッセージの書式](docs/ja/messages.md) · [設計ガイド](docs/ja/architecture.md)
- [AI 向け開発ガイド](docs/ja/agent-guide.md)

## テスト

```sh
(cd apps/server && node --test *.test.mjs)
node --test scripts/*.test.mjs apps/office/*.test.mjs apps/office/src/*.test.mjs shared/protocol/*.test.js
```

依存関係を変更したら `node scripts/notices.mjs` でライセンス表記を更新してください。

## ライセンス

Sigren は [MIT](LICENSE) です。[外部ソフトウェアと素材](docs/ja/third-party.md)には各提供元のライセンスが適用されます。
