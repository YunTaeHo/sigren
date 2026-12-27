# 시그렌

[English](README.md) · **한국어** · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md)

내 맥에서 돌아가는 작은 3D 마을입니다. 여러 AI 팀원에게 일을 맡기고, **내가 답할 차례인 것**만 「내 차례」 한곳에서 봅니다. 사용자가 직접 깔고 로그인한 Claude Code를 실행합니다.

![시그렌 마을의 중앙 성과 팀별 건물, 상단의 내 차례 버튼](./sigren-village.jpg)

*Claude Code를 연결하기 전의 마을입니다. ‘내 차례’ 옆 물음표는 아직 터미널 대화 상태를 확인할 수 없다는 뜻입니다.*

**화면은 한국어만 됩니다.** 한 사람이 만든 초기 판입니다.

시그렌은 독립된 프로젝트입니다. Anthropic이 만들거나 보증하거나 후원하지 않습니다. Claude와 Claude Code는 Anthropic의 상표입니다.

## 누가 쓰나

터미널 여러 개에 Claude Code를 켜 두고, 어느 것이 내 답을 기다리는지 놓치는 개발자를 위한 것입니다.

## 필요한 것

- 맥(macOS 13 이상)
- Node.js 22.13 이상
- Claude Code. 터미널에 `curl -fsSL https://claude.ai/install.sh | bash`를 쳐서 깔고, `claude`를 열어 직접 로그인합니다.
- 본인의 Claude 유료 요금제나 Console 계정. 무료 요금제로는 Claude Code를 쓸 수 없습니다.

## 깔고 켜기

```sh
git clone https://github.com/YunTaeHo/sigren.git
cd sigren
(cd apps/office && npm ci && npx vite build)
node apps/server/start-personal.mjs
```

앞의 세 줄은 처음 한 번만 칩니다. 다음부터는 `sigren` 폴더에서 마지막 줄만 칩니다. 브라우저에 http://127.0.0.1:48470/office/ 가 열립니다. 그 번호를 이미 쓰고 있으면 다른 번호로 켜고 주소를 알려 줍니다. 끄려면 Control+C를 누릅니다.

자료는 `~/Library/Application Support/SigrenPersonal`에 있습니다. `--data 폴더`, `--port 번호`로 바꾸고, `--no-open`을 붙이면 브라우저를 열지 않습니다.

## 되는 것

- 처음 안내: 이름, 연결 확인, 첫 일 맡기기
- AI 팀원 다섯과 대화하기: 실장, 리서치, 개발, 검증, 리뷰
- 「내 차례」: 물음, 멈춘 일, 새 보고를 한 창에서 보기
- 다른 터미널에 켜 둔 Claude Code가 일하는지, 기다리는지, 쉬는지 보기. 답은 그 터미널에서 합니다.

## 아직 안 되는 것

- 한국어 말고 다른 언어
- 윈도우와 리눅스

## 비용과 개인정보

- **쓰는 만큼 본인의 Claude 사용량이나 API 비용이 나갑니다.** 여러 팀원이 함께 일하면 더 빨리 줄어듭니다.
- 내가 쓴 말과 AI가 읽은 파일은 Claude Code를 거쳐 Anthropic으로 갑니다. 본인과 Anthropic의 약관을 따릅니다.
- AI는 묻지 않고 웹을 검색합니다. 검색어에 대화나 파일의 내용이 섞여 나갈 수 있습니다.
- 터미널에 `ANTHROPIC_API_KEY`가 있으면 Claude Code에 그대로 넘어가, 요금제 대신 그 키로 비용이 나갈 수 있습니다.
- 시그렌은 로그인 정보를 읽거나 저장하지 않고, 따로 운영하는 서버도 없습니다.

## 막지 못하는 위험

- **AI는 작업 폴더의 파일을 묻지 않고 고칩니다.** 시그렌 자료 폴더 안의 `runtime/claude/work`입니다. 명령은 실행하지 못하고, 켜는 설정도 없습니다.
- AI가 고친 스크립트를 직접 실행하면 내 권한 그대로 돕니다. 바뀐 내용을 먼저 보세요.
- 이 맥에서 도는 다른 프로그램은 시그렌에 접속해 대화를 읽고, 나인 것처럼 말을 보낼 수 있습니다.

## 보안 문제를 찾았다면

공개 이슈로 올리지 말아 주세요. [보안 안내](docs/ko/security.md)에 알리는 방법이 있습니다.

## 어디부터 읽나

첫 줄은 사용 안내이고, 둘째 줄은 개발 문서입니다.

- [처음 안내](docs/ko/getting-started.md) · [내 차례](docs/ko/my-turn.md) · [마을 활동](docs/ko/village.md)
- [보고와 부탁](docs/ko/reports.md) · [메시지 형식](docs/ko/messages.md) · [핵심 지도](docs/ko/architecture.md)

| 폴더 | 내용 |
|---|---|
| `apps/server` | 서버. 말 전달, 부탁, 보고 |
| `apps/office` | 3D 마을 화면 |
| `shared` | 서버와 화면이 같이 쓰는 규칙과 AI끼리 쓰는 말 형식 |
| `scripts` | 검사 도구 |
| `docs` | 기능별 문서 |
- [AI 개발 지침](docs/ko/agent-guide.md)

## 시험

```sh
(cd apps/server && node --test *.test.mjs)
node --test scripts/*.test.mjs apps/office/*.test.mjs apps/office/src/*.test.mjs shared/protocol/*.test.js
```

사람 메일이나 긴 대화 번호가 들어오면 `scripts/company-text.test.mjs`가 떨어집니다. 패키지를 바꾸면 `node scripts/notices.mjs`로 고지 파일을 다시 만듭니다.

## 라이선스

시그렌에는 [MIT 라이선스](LICENSE)가 적용됩니다. 외부 소프트웨어, 그림, 3D 모델에는 각각의 원래 라이선스가 적용됩니다.

## 다른 사람의 공개 소프트웨어와 그림

[외부 소프트웨어와 그림의 라이선스](docs/ko/third-party.md)에 있습니다. 앱에서는 설정의 「쓰인 공개 소프트웨어」로 봅니다.
