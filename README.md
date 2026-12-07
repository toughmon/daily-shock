# DailyShock ⚡︎

끝낼 때까지 매일, 정한 시각마다 찔러주는 macOS 메뉴바 할 일 앱.

- 기획: [docs/PRD.md](docs/PRD.md)
- 디자인 프롬프트·토큰: [docs/DESIGN_PROMPT.md](docs/DESIGN_PROMPT.md)

## 스택

Tauri 2 · Rust (rusqlite, tokio) · Svelte 5 + TypeScript + Vite · Pretendard

| 플러그인 | 용도 |
|---|---|
| `notification` | 알림 + 액션(완료 / 오늘은 그만) + 클릭 |
| `autostart` | 로그인 시 실행 (LaunchAgent) |
| `positioner` | 팝오버를 메뉴바 아이콘 아래에 배치 |
| `single-instance` | 중복 실행 방지 |
| `log` | 로그 (`~/Library/Logs/com.boss.dailyshock/`) |

## 실행

```bash
npm install
npm run tauri dev        # 메뉴바에 ⚡︎ 아이콘이 뜸 (Dock 아이콘 없음). 클릭하면 팝오버
npm run tauri build      # src-tauri/target/release/bundle/{macos,dmg}
```

```bash
npm run check                          # svelte-check + tsc
(cd src-tauri && cargo test)           # 스케줄 로직·DB 단위 테스트
```

- dev 모드 알림은 발신자가 **Terminal**로 표시됨 (번들 전이라 정상). 실제 앱 이름·액션 확인은 `npm run tauri build -- --debug` 후 `.app` 실행.
- DB: `~/Library/Application Support/com.boss.dailyshock/dailyshock-dev.db` (release는 `dailyshock.db`)

## 구조

```
src/                      프론트엔드 (표시만 담당)
  App.svelte              M0 임시 화면 — 디자인 확정 후 views/로 교체
  lib/api.ts              Rust 커맨드·이벤트 타입 래퍼
  lib/format.ts           경과일·다음 알림·요일 표시
  styles/tokens.css       디자인 토큰 (DESIGN_PROMPT.md §③)
src-tauri/src/            백엔드 (상태·알림 로직 전부)
  lib.rs                  앱 조립: 플러그인, Accessory 정책, 알림 액션 처리
  schedule.rs             순수 함수: 슬롯 계산, 틱 계획, 경과일·압박 단계, 알림 문구
  scheduler.rs            틱 루프(≤10초 폴링, 분 경계 처리), 묶음·놓친 알림 발송
  db.rs                   SQLite 연결, 마이그레이션(user_version), 설정
  repo.rs                 할 일 CRUD, TaskView
  commands.rs             웹뷰 커맨드, 변경 시 tasks:changed + 메뉴바 개수 갱신
  tray.rs                 메뉴바 아이콘·메뉴, 팝오버 토글/블러 숨김
design/                   아이콘 원본 SVG (`npx tauri icon design/app-icon.svg`)
```

## 다음 단계

M1: 디자인 시안 반영 — 목록/상세/설정 화면, 완료 애니메이션·실행 취소, 키보드 조작 (PRD §9)
