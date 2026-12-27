# 핵심 지도

[English](../en/architecture.md) · **한국어** · [日本語](../ja/architecture.md) · [简体中文](../zh-CN/architecture.md) · [繁體中文](../zh-TW/architecture.md)

[시그렌 소개](../../README.ko.md) · [처음 안내](getting-started.md) · [내 차례](my-turn.md) · [마을 활동](village.md) · [보고와 부탁](reports.md) · [메시지 형식](messages.md)

시그렌이 하는 일은 하나입니다. **대표님의 말을 맞는 AI에게 빠짐없이 전하고, 결과를 대표님이 판단할 수 있게 돌려줍니다.**

## 세 가지 흐름

| 흐름 | 순서 | 핵심 파일 |
|---|---|---|
| 말 전달 | 대화창 → 우체통 → AI 대화 → 도착 확인 | `TalkKit.jsx` · `outbox.mjs` · `send-priority.mjs` · `conversation-run.mjs` |
| 부탁 | AI가 부탁 → 받음 → 결과 → 부탁한 AI를 깨움 | `watches.mjs` · `brief.mjs` · `msg-v1.js` |
| 보고 | AI가 보고 → 저장 → [내 차례](my-turn.md)에서 확인 | `team-context.mjs` · `my-turn.mjs` · `MyTurn.jsx` |

절대 깨지면 안 되는 것은 [AGENTS.md](../../AGENTS.md)에 있습니다.

## 말이 늦거나 안 갔을 때 보는 순서

1. `outbox.mjs`: 대기열에 들어왔는지, 바로 보내기인지 끝나면 보내기인지 본다.
2. `send-priority.mjs`: 무엇을 먼저 꺼내는지 본다.
3. `session-work.mjs`: 상대가 일하는 중인지 어떻게 판단했는지 본다.
4. `villager-conversation-send.mjs`: 실제로 보낸 결과를 본다.

도착 기록은 받는 쪽 대화에 남은 전달 번호입니다. `session-work.mjs`의 hasArrived가 찾습니다. 도착이 불확실하면 다시 보내지 않습니다. 보통 2분 동안 기록을 확인한 뒤 못 찾으면 실패로 표시합니다. 단, `mode`가 없고 `dedupKey`가 `phone-` 또는 `route-`로 시작하는 일회성 전달은 바로 실패로 표시합니다. 도착 확인 대상은 실패 후 사람이 「다시 보내기」를 눌러도 기록을 다시 확인합니다. 도착 기록이 있으면 재전송하지 않고 완료로 바꿉니다.

## 서버: 요청이 지나는 길

새 주소는 담당 `routes-*.mjs`에 추가하고 아래 표도 갱신합니다.
GET 이외의 요청은 405 응답 전에 처리해야 하므로 그 뒤에 호출되는 `routes-stream.mjs`와 `routes-office.mjs`에 넣지 않습니다.

`sigren.mjs`가 접속을 확인한 뒤 아래 순서로 넘깁니다. 자기 주소가 아니면 다음 파일로 넘어갑니다. `services-*.mjs`는 서버가 켜질 때 기능을 만들어 연결합니다.

| 파일 | 맡은 주소 |
|---|---|
| `routes-onboarding.mjs` | 개인 앱 [처음 안내](getting-started.md) `/api/onboarding*` |
| `routes-personal.mjs` | 개인 앱의 실장·팀장 대화 만들기와 연결 |
| `routes-my-turn.mjs` | [내 차례](my-turn.md)와 켜 둔 터미널 대화 상태 `/api/my-turn` |
| `routes-system.mjs` | 상태 확인, 카메라 기록 |
| `routes-session-read.mjs` | 대화 읽기, 지금 하는 일, 버튼 목록 |
| `routes-agent.mjs` | AI의 보고, 부탁, 맥락 |
| `routes-orders.mjs` | 대표님 말 전달, 보고 표시 |
| `routes-stream.mjs` | 실시간 자료, 대화 원문, 기다리는 부탁 |
| `routes-office.mjs` | 마을 화면 |

| 파일 | 준비하는 기능 |
|---|---|
| `services-conversation.mjs` | Claude Code로 말 보내기와 대화 읽기 연결 |
| `services-sessions.mjs` | 대화 목록 읽기 |
| `services-records.mjs` | 보고, AI용 열쇠, 맥 알림 |
| `services-delivery.mjs` | 우체통 |
| `services-watch.mjs` | 부탁 지켜보기 |
| `services-live.mjs` | 화면에 보낼 실시간 자료 |

## 화면

| 무엇 | 파일 (`apps/office/src`) |
|---|---|
| 창 열고 닫기 | `App.jsx` · `TopBar.jsx`(위 단추) |
| 내 차례 | `MyTurn.jsx` · `my-turn-words.js` |
| 열린 화면 갱신 | `OfficeUpdate.jsx` · 초안과 전송 중인 글 보호 |
| 대화 | `TalkKit.jsx` · `SessionPanels.jsx` |
| 설정, 연결 상태, 확인 창 | `Hud.jsx` |
| 3D 마을 | `World.jsx` · `plaza-guests.js`(광장 손님) · `kit.jsx` · `Workshop.jsx` |

채팅 본문은 `ChatText.jsx` 한 곳에서 요약·펼치기·실시간 표시를 정하고 `RichText.jsx`로 그린다.
글 서식만 적용한다. 이미지는 불러오지 않고 「[이미지 · 이름]」으로 표시한다.

## 같이 쓰는 규칙

| 무엇 | 파일 |
|---|---|
| 담당자 명단과 부서 | `shared/game-rules/teams.js` |
| 첫 판에 보이는 담당 자리 | `shared/game-rules/default-roster.js`의 OPEN_ROSTER |
| AI끼리 쓰는 말 형식 | `shared/protocol/msg-v1.js` |
| AI가 따르는 팀 규칙 | `shared/protocol/dict-v1.js` |

- 캐릭터 자리 고정은 `worker-seats.js`에서 브라우저별로 설정(`sigren-fixed-workers`)과 팀별 자리의 세션 식별자(`sigren-worker-seats`)만 저장한다.

## 자료가 저장되는 곳

개인판은 `~/Library/Application Support/SigrenPersonal`에, 서버만 따로 켜면 `apps/server/.sigren-runtime`에 저장하고 저장소에는 올리지 않습니다. 이 폴더에는 토큰도 있으니 내용을 출력하지 않습니다.

| 자료 | 파일 |
|---|---|
| 전달할 말 | outbox.json |
| 부탁 | watches.json |
| 보고 | agent-reports.json |
| 이름과 담당자 | owner.json |
| 맡긴 일 | delegations.json |
| 보고 읽음과 물음 닫음 | report-marks.json |
| 처음 안내 | onboarding.json |
| 고른 AI와 AI별 담당자 | connection.json |
| Claude Code 대화 장부와 작업 폴더 | `claude/` |
