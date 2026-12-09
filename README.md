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
scripts/release.sh       # 릴리스: 유니버설 .app + DMG → release/  (서명·공증·설치 안내: docs/RELEASE.md)
```

```bash
npm run dev                            # 브라우저 미리보기 (Tauri 없이, 샘플 데이터)
npm run check                          # svelte-check + tsc
(cd src-tauri && cargo test)           # 스케줄 로직·DB 단위 테스트
```

- dev 모드 알림은 발신자가 **Terminal**로 표시됨 (번들 전이라 정상). 실제 앱 이름·액션 확인은 `npm run tauri build -- --debug` 후 `.app` 실행.
- 브라우저 미리보기: `npm run dev` 후 http://localhost:1420 — Tauri 밖이면 `src/dev/mock.ts`가 가짜 백엔드로 붙는다 (프로덕션 빌드엔 안 들어감).
  상태 지정: `/?done` `/?empty` `/?toast` `/?detail=3` `/?settings` `/?onboarding`, 여러 화면 나란히: `/src/dev/preview.html?v=list,done,detail=3,settings`
- 전기쇼크 효과 미리보기: `npm run dev` 후 http://localhost:1420/src/dev/shock-preview.html (패턴·색·강도·동작 줄이기·효과음 조절, Space로 재생. `?pattern=fork&theme=3&seed=42&t=200`으로 특정 프레임 고정)
  - 실제 앱(debug 빌드)에서 바로 터뜨리기: `open -n src-tauri/target/debug/bundle/macos/DailyShock.app --args --shock-preview`
- 알림 수동 테스트: `scripts/notify-test.sh seed|status|clean` — 실행 중인 debug 앱의 dev DB에 단일·묶음·놓친 알림 상황을 만든다. 절차는 [docs/QA-M2.md](docs/QA-M2.md)
- DB: `~/Library/Application Support/com.boss.dailyshock/dailyshock-dev.db` (release는 `dailyshock.db`)

## 구조

```
src/                      프론트엔드 (표시만 담당)
  App.svelte              화면 전환 (목록 / 상세 / 설정), Rust 이벤트 구독
  views/                  ListView · DetailView · SettingsView · OnboardingView
  components/             TaskRow, DoneRow, HeatBadge, TimeChips, TimePicker, WeekdayPicker, Segmented, Toggle, Toast, Icon
  lib/api.ts              Rust 커맨드·이벤트 타입 래퍼
  lib/store.svelte.ts     전역 상태 (Rust에서 받은 사본 + 탭·토스트)
  lib/format.ts           경과일·다음 알림·요일 표시
  lib/shock.ts, zap.ts    전기쇼크 번개 생성·그리기, 효과음 합성
  ShockApp.svelte         전기쇼크 오버레이 창 페이지 (shock.html)
  styles/tokens.css       디자인 토큰 (Stitch 시안 기준)
  dev/                    브라우저 미리보기용 목업 (dev 전용)
src-tauri/src/            백엔드 (상태·알림 로직 전부)
  lib.rs                  앱 조립: 플러그인, Accessory 정책, 알림 액션 처리
  schedule.rs             순수 함수: 슬롯 계산, 틱 계획, 경과일·압박 단계, 알림 문구
  scheduler.rs            틱 루프(≤10초 폴링, 분 경계 처리), 묶음·놓친 알림 발송
  db.rs                   SQLite 연결, 마이그레이션(user_version), 설정
  repo.rs                 할 일 CRUD, TaskView
  commands.rs             웹뷰 커맨드, 변경 시 tasks:changed + 메뉴바 개수 갱신
  tray.rs                 메뉴바 아이콘·메뉴, 팝오버 토글/블러 숨김
  shock.rs                전기쇼크 오버레이 창 (작업 중인 화면 전체, 클릭 통과, 포커스 유지, 화면보호기 레벨)
design/                   아이콘 원본 SVG (`npx tauri icon design/app-icon.svg`)
  stitch/                 Stitch 시안 원본 — 01 목록 · 02 목록 상태 · 03–04 상세 · 05–06 설정·온보딩 · 07 알림·아이콘, DESIGN_SYSTEM.md
```

## 디자인 메모

- 목록·상세·설정·첫 실행 온보딩 모두 `design/stitch/` 시안 기준.
- 시안과 다른 점
  - 글꼴: Noto Sans KR·JetBrains Mono(Google Fonts) 대신 로컬 번들 Pretendard·SF Mono (오프라인·CSP)
  - 라이트 모드 `오늘` 배지 배경을 한 단계 진하게(#E5E5E7)
  - 알림 권한 거부 배너(시안 02)는 미구현: 데스크톱 notification 플러그인이 권한 상태를 항상 `granted`로 돌려줘서 감지할 수 없음. 대신 설정에 안내 문구와 알림 테스트 버튼
  - 알림 배너 레이아웃(시안 07)은 macOS가 그린다. 문구만 시안과 맞춤. 액션 버튼 2개는 macOS에서 "옵션" 메뉴로 묶임 (PRD §8 R1)

## 다음 단계

- v0.1.0 준비 완료 ([CHANGELOG.md](CHANGELOG.md)) — ad-hoc 서명. 다른 맥에 배포하려면 Developer ID 서명·공증 필요 ([docs/RELEASE.md](docs/RELEASE.md))
- 남은 수동 확인: 알림 액션 버튼 UX ([docs/QA-M2.md](docs/QA-M2.md))
- M3(조건부): 액션 버튼 UX가 부족하면 UNUserNotificationCenter 브릿지
