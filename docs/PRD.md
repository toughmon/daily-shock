# DailyShock (데일리쇼크) — 제품 기획서 v1.0

> 기한 없는 할 일을 등록하면, 끝낼 때까지 **매일, 내가 정한 시각마다** 찔러준다.

| 항목 | 값 |
|---|---|
| 앱 이름 | 데일리쇼크 / **DailyShock** |
| 번들 ID | `com.boss.dailyshock` |
| 플랫폼 | macOS 13+ (메뉴바 앱), Tauri 2 |
| 문서 상태 | MVP 범위 확정본 |

---

## 1. 제품 원칙

모든 기능 결정은 아래 세 문장으로 판단한다. 충돌하면 위가 이긴다.

1. **끝내야 멈춘다.** 알림을 멈추는 방법은 `완료`와 `삭제`뿐이다. 영구 스누즈, 전체 일시정지, "나중에"는 없다.
2. **기한은 없다, 경과일만 있다.** 날짜를 정하라고 요구하지 않는다. 대신 "며칠째 안 하고 있는지"를 계속 보여준다.
3. **할 일 하나 = 제목 + 알림 시각.** 프로젝트, 태그, 우선순위, 하위 작업, 캘린더 없음.

### 비목표 (하지 않는 것)
- 마감일/반복 일정 관리 (그건 캘린더·미리 알림의 몫)
- 협업, 공유, 계정
- iOS/Windows (Tauri 범위 밖이거나 MVP 밖)

---

## 2. 용어

| 용어 | 정의 |
|---|---|
| **할 일 (Task)** | 제목(필수), 메모(선택), 알림 시각 1개 이상, 요일 필터를 가진 항목 |
| **알림 시각 (Alarm)** | 할 일에 붙은 `HH:MM`. 하나의 할 일에 1~8개 |
| **슬롯 (Slot)** | 특정 날짜의 특정 알림 시각. 예: `2026-12-07 13:00`. 발송/중복 판단 단위 |
| **경과일** | `오늘 날짜 − 생성 날짜 + 1`. 생성 당일 = 1일째 |
| **오늘은 그만** | 해당 할 일의 **오늘 남은 슬롯만** 끈다. 다음 날 0시에 자동 해제 |
| **방해금지** | 설정한 시간대에 걸린 슬롯은 발송하지 않고 버린다 (몰아서 보내지 않음) |
| **놓친 알림** | 맥이 잠자기/꺼짐 상태라 제시각에 못 보낸 **오늘의** 슬롯 |

---

## 3. 기능 명세 (MVP)

### F1. 할 일

| ID | 기능 | 동작 / 수용 기준 |
|---|---|---|
| F1-1 | 빠른 추가 | 팝오버 하단 입력창에 제목 입력 → `Enter`. **기본 알림 시각 세트**와 **기본 요일**로 즉시 생성. 입력창은 비워지고 포커스 유지 (연속 입력 가능) |
| F1-2 | 상세 편집 | 제목, 메모, 알림 시각, 요일 수정. **자동 저장** (별도 저장 버튼 없음, 300ms 디바운스) |
| F1-3 | 알림 시각 | 칩 형태로 추가/삭제. 최소 1개, 최대 8개. 중복 시각 불가. 시각순 자동 정렬. 피커는 5분 단위, 직접 입력은 1분 단위 허용 |
| F1-4 | 요일 | 월~일 토글 + 프리셋 `매일` / `평일` / `주말`. 최소 1개 요일 필수 |
| F1-5 | 완료 | 체크 → 즉시 알림 중단 → 완료 애니메이션 후 목록에서 사라짐. **5초간 실행 취소 토스트** |
| F1-6 | 오늘은 그만 | 행 호버 시 🌙 버튼. 누르면 행이 흐려지고 "내일 09:00에 다시" 처럼 다음 알림 시각 표시. 같은 날 다시 누르면 해제 |
| F1-7 | 완료 목록 | 팝오버 상단 세그먼트 `진행중 · 완료`. 완료 항목에는 "N일 만에 완료" 표시. `되살리기` 시 **생성일 유지** (경과일 리셋 없음 — 원칙 2) |
| F1-8 | 삭제 | 상세 화면 하단. 확인 다이얼로그 1회. 완료 목록에서는 일괄 비우기 제공 |
| F1-9 | 정렬 | 진행중: 경과일 내림차순(오래 묵은 게 위) → 동률이면 생성순. 수동 정렬 없음 |

### F2. 알림 발송

**발송 조건** — 슬롯 하나가 아래를 모두 만족하면 발송 대상:

1. 할 일이 진행중 (`completed_at IS NULL`)
2. 오늘 요일이 할 일의 요일 필터에 포함
3. 오늘 날짜로 `오늘은 그만`이 걸려 있지 않음
4. 슬롯 시각이 방해금지 시간대 밖
5. `notification_log`에 같은 (할 일, 슬롯)이 없음

| ID | 기능 | 동작 / 수용 기준 |
|---|---|---|
| F2-1 | 단일 알림 | 같은 분에 대상 1개 → 제목: 할 일 제목, 본문: 경과일 단계별 문구(§5) |
| F2-2 | 묶음 알림 | 같은 분에 대상 2개 이상 → 1개로 묶음. 제목 `미완료 3개`, 본문: 가장 오래된 할 일 제목 + "외 2개" |
| F2-3 | 놓친 알림 | 잠자기 복귀/앱 시작 시, 오늘 놓친 슬롯을 **1개 알림으로 요약**: `자는 동안 놓친 알림 4개`. 어제 이전 슬롯은 버림 |
| F2-4 | 클릭 | 알림 클릭 → 팝오버 열림. 단일 알림이면 해당 할 일 행을 하이라이트 |
| F2-5 | 액션 버튼 | `완료` / `오늘은 그만`. 단일 알림에만 붙임 (묶음·놓친 알림은 클릭만). macOS 표시 방식 제약은 §8 R1 |
| F2-6 | 소리 | 설정에서 on/off. 시스템 기본 알림음 |

### F3. 메뉴바 / 백그라운드

| ID | 기능 | 동작 / 수용 기준 |
|---|---|---|
| F3-1 | Dock 숨김 | Activation policy = Accessory. Dock·⌘Tab에 안 나타남 |
| F3-2 | 메뉴바 아이콘 | 번개 모양 템플릿 이미지(다크/라이트 자동). 오른쪽에 진행중 개수 텍스트 (`⚡︎ 3`). 0개면 숫자 숨김 |
| F3-3 | 좌클릭 | 아이콘 바로 아래에 팝오버 토글. 포커스 잃으면 자동 숨김 |
| F3-4 | 우클릭 메뉴 | `열기` / `설정…` / 구분선 / `DailyShock 종료` |
| F3-5 | 자동 실행 | 로그인 시 자동 실행. 최초 실행 시 기본 ON, 설정에서 끌 수 있음 |
| F3-6 | 단일 인스턴스 | 두 번째 실행 시 기존 인스턴스의 팝오버를 연다 |

### F4. 설정

| 항목 | 기본값 | 비고 |
|---|---|---|
| 기본 알림 시각 | `09:00`, `13:00`, `18:00` | 새 할 일 생성 시 복사됨 (이후 변경은 기존 할 일에 영향 없음) |
| 기본 요일 | 평일 | |
| 방해금지 | 켜짐, `23:00`–`07:00` | 자정을 넘는 구간 지원 |
| 알림 소리 | 켜짐 | |
| 로그인 시 실행 | 켜짐 | |
| 알림 권한 상태 | — | 거부 상태면 경고 배너 + "시스템 설정 열기" 버튼 |

### F5. 키보드

| 키 | 동작 (팝오버 포커스 시) |
|---|---|
| `⌘N` | 추가 입력창 포커스 |
| `↑` `↓` | 행 이동 |
| `Space` | 선택 행 완료 |
| `⌘.` | 선택 행 오늘은 그만 |
| `Enter` | 선택 행 상세 열기 |
| `⌘,` | 설정 |
| `Esc` | 뒤로 / 팝오버 닫기 |
| `⌘Z` | 직전 완료 취소 (토스트 떠 있는 동안) |

---

## 4. 화면 구성

**창은 하나뿐이다.** 메뉴바 아래 뜨는 팝오버(360 × 520pt) 안에서 화면을 전환한다.

```
[팝오버 360×520]
 ├─ ① 목록 (기본)       헤더: 세그먼트 [진행중 3 · 완료] + ⚙︎
 │                      본문: 할 일 행 리스트 / 빈 상태
 │                      하단: "+ 할 일 추가" 입력창
 ├─ ② 상세 (← 뒤로)     제목·메모·알림 시각 칩·요일 토글·경과 정보·삭제
 └─ ③ 설정 (← 뒤로)     §F4 항목 + 앱 버전 + 종료
```

### 할 일 행 정보 위계
1. 체크 원 (완료)
2. 제목 (1줄, 말줄임)
3. 보조 줄: `다음 13:00` · 요일이 매일이 아니면 `평일`
4. 우측: **경과일 배지** `3일째` — 경과일에 따라 색이 단계적으로 진해짐 (§5)
5. 호버 시: 🌙 오늘은 그만, › 상세

---

## 5. 압박 단계 (경과일 에스컬레이션)

경과일은 이 앱의 유일한 압박 장치다. UI 배지 색과 알림 문구가 함께 올라간다.

알림 제목은 할 일 이름, 본문이 아래 문구다.

| 단계 | 경과일 | 배지 | 알림 본문 예시 |
|---|---|---|---|
| 0 · 새것 | 1일 | 회색 `오늘` | `오늘 시작했어요` |
| 1 · 미지근 | 2–3일 | 노랑 `3일째` | `아직 안 끝났어요 · 3일째` |
| 2 · 뜨거움 | 4–6일 | 주황 `5일째` | `벌써 5일째예요` |
| 3 · 위험 | 7일+ | 빨강 `12일째` + ⚡︎ | `12일째 그대로예요. 오늘은 끝내요` |

- 문구는 단계별 2~3개 변형 중 랜덤 선택 (같은 문구 반복 피로 방지). 문구 테이블은 Rust 쪽 상수로 관리.
- 톤: 친구가 옆에서 툭 치는 말투. 비난·욕설·과장된 위협 금지.

---

## 6. 데이터 모델 (SQLite, `rusqlite`)

DB 위치: `~/Library/Application Support/com.boss.dailyshock/dailyshock.db`

```sql
CREATE TABLE task (
  id           TEXT PRIMARY KEY,           -- uuid v7 (시간순 정렬 가능)
  title        TEXT NOT NULL CHECK (length(trim(title)) > 0),
  memo         TEXT NOT NULL DEFAULT '',
  weekdays     INTEGER NOT NULL DEFAULT 31 -- 비트마스크: 월=1,화=2,수=4,목=8,금=16,토=32,일=64 (31=평일, 127=매일)
                 CHECK (weekdays BETWEEN 1 AND 127),
  created_at   TEXT NOT NULL,              -- 로컬 ISO8601 'YYYY-MM-DDTHH:MM:SS'
  updated_at   TEXT NOT NULL,
  completed_at TEXT                        -- NULL = 진행중
);
CREATE INDEX idx_task_active ON task(completed_at) WHERE completed_at IS NULL;

CREATE TABLE task_alarm (
  task_id TEXT NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  time    TEXT NOT NULL CHECK (time GLOB '[0-2][0-9]:[0-5][0-9]'),  -- 'HH:MM'
  PRIMARY KEY (task_id, time)
);

CREATE TABLE snooze (                       -- 오늘은 그만
  task_id TEXT NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  date    TEXT NOT NULL,                    -- 'YYYY-MM-DD'
  PRIMARY KEY (task_id, date)
);

CREATE TABLE notification_log (             -- 중복 방지 + 통계
  task_id  TEXT NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  slot     TEXT NOT NULL,                   -- 예정 시각 'YYYY-MM-DD HH:MM' (실제 발송 시각 아님)
  sent_at  TEXT NOT NULL,                   -- 실제 발송 시각
  kind     TEXT NOT NULL CHECK (kind IN ('single','group','missed')),
  PRIMARY KEY (task_id, slot)
);

CREATE TABLE setting (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL                       -- JSON 인코딩
);
-- keys: 'settings'     → {"defaultAlarms":["09:00",...],"defaultWeekdays":31,"dndEnabled":true,
--                          "dndStart":"23:00","dndEnd":"07:00","soundEnabled":true}
--       'last_tick_at' → "YYYY-MM-DDTHH:MM:00"
-- 스키마 버전은 PRAGMA user_version
```

**원안 대비 변경점**
- `notification_log.fired_at` → `slot`(예정 시각) + `sent_at`(실제 시각) 분리. 늦게 보낸 알림도 중복 판단이 정확해짐.
- `setting` 테이블 추가. `last_tick_at`을 영속화해서 앱 재시작 시에도 놓친 알림 계산 가능.
- 요일 기본값 `127(매일)` → `31(평일)`은 설정의 기본 요일로 대체.
- 마이그레이션은 `PRAGMA user_version`으로 관리.
- 30일 지난 `notification_log`, 지난 날짜 `snooze`는 앱 시작 시 정리.

---

## 7. 스케줄러 (Rust)

알림 로직은 **전부 Rust**에 있다. 웹뷰가 숨겨져도, 닫혀도 동작해야 한다.

```
loop:
  sleep until 다음 분의 :00 (+200ms 여유)
  now = 로컬 현재 시각 (분 단위로 내림)
  last = setting.last_tick_at (없으면 now - 1분)

  if now - last > 2분:                     # 잠자기 복귀 / 앱 재시작
      missed = slots_between(max(last, 오늘 00:00), now - 1분)  # 오늘 것만
      due    = slots_at(now)
      missed = missed - due
      if missed 비어있지 않음: 요약 알림 1개 (kind='missed')
  else:
      due = slots_between(last + 1분, now)  # 보통 1개 분, 지연된 틱도 커버

  due를 같은 분끼리 그룹 → 1개면 single, 2개 이상이면 group 발송
  모든 발송 슬롯을 notification_log에 INSERT OR IGNORE
  setting.last_tick_at = now
```

- `slots_between`은 **순수 함수**로 분리해서 단위 테스트 (시각·요일·스누즈·방해금지·로그 입력 → 슬롯 목록).
- 할 일 변경 시 스케줄러는 재시작할 필요 없음 (매 틱 DB에서 조회).
- 시간대 변경/서머타임: 항상 로컬 벽시계 기준. 시계가 뒤로 가면 `notification_log` PK가 중복을 막는다.
- App Nap 대응: 백그라운드 앱의 타이머가 지연될 수 있음 → 위 로직이 지연을 흡수. 필요 시 `NSProcessInfo.beginActivity`로 App Nap 해제 (R3).

### 프론트엔드 ↔ Rust

| 커맨드 | 설명 |
|---|---|
| `list_tasks(status)` | 진행중/완료 목록 + 경과일·다음 알림 시각 계산값 포함 |
| `get_task(id)` | |
| `create_task(title, alarms?, weekdays?)` | 생략 시 설정 기본값 |
| `update_task(id, patch)` | |
| `complete_task(id)` / `reopen_task(id)` | |
| `snooze_today(id, on)` | |
| `delete_task(id)` / `clear_completed()` | |
| `get_settings()` / `update_settings(patch)` | |
| `notification_permission()` | `granted` / `denied` / `unknown` |

| 이벤트 (Rust → 웹뷰) | 설명 |
|---|---|
| `tasks:changed` | 어떤 경로로든 할 일이 바뀌면 (알림 액션 포함) |
| `ui:focus-task` | 알림 클릭 시 하이라이트할 할 일 id |

변경이 있을 때마다 Rust가 메뉴바 개수 텍스트도 갱신한다.

---

## 8. 리스크와 대응

| # | 리스크 | 영향 | 대응 |
|---|---|---|---|
| R1 | `tauri-plugin-notification` 2.8+는 데스크톱에서 클릭(`tap`)과 액션을 `on_action`으로 받을 수 있음. 단 macOS에선 (1) 액션이 2개 이상이면 **"옵션" 드롭다운 안에** 들어가고, (2) 내부적으로 구식 `NSUserNotification`(notify-rust) 경유, (3) 알림마다 응답 대기 스레드가 하나씩 생김 | F2-4, F2-5 UX | **M2는 플러그인으로 진행** (액션: `완료`·`오늘은 그만`, 할 일 id는 `extra`로 전달). 드롭다운 UX나 안정성이 부족하면 M3에서 Swift/objc2 `UNUserNotificationCenter` 브릿지로 교체 (버튼 2개 직접 노출) |
| R2 | `UNUserNotificationCenter`는 **번들된·서명된 .app**에서만 동작. `tauri dev`(번들 아님)에서는 권한 요청 실패 | 개발 편의 | 개발 중에는 `tauri-plugin-notification` 사용 (dev에선 알림 발신자가 Terminal로 표시됨 — 정상). 브릿지는 `tauri build --debug` 산출물(.app)로 테스트. Ad-hoc 서명으로 충분 |
| R3 | App Nap으로 타이머 지연 | 알림이 1~수 분 늦음 | 스케줄러가 지연 흡수. 체감 문제 시 App Nap 해제 |
| R4 | 알림 권한 거부 | 앱 가치 0 | 최초 실행 온보딩에서 권한 요청 + 거부 시 팝오버 상단 상시 배너 |
| R5 | 배포 시 Gatekeeper | 남에게 배포 불가 | 개인용은 ad-hoc 서명. 배포 시 Developer ID 서명 + 공증 (M4) |

---

## 9. 마일스톤

| 단계 | 내용 | 완료 기준 |
|---|---|---|
| **M0** 셋팅 | Tauri 2 + Svelte 5 + 플러그인, 메뉴바·팝오버 뼈대, DB 마이그레이션, 스케줄러 순수 로직 + 테스트 | `npm run tauri dev`로 메뉴바 아이콘·팝오버 뜸, `cargo test` 통과 |
| **M1** 할 일 | 목록·추가·상세·완료·오늘은 그만·완료 목록 UI (디자인 반영) | F1 전체 |
| **M2** 알림 | 스케줄러 루프, 단일/묶음/놓친 알림, 방해금지, 메뉴바 개수, 플러그인 액션(클릭·완료·오늘은 그만) | F2, F3 |
| **M3** 알림 품질 (조건부) | 플러그인 액션 UX가 부족하면 UNUserNotificationCenter 브릿지로 교체 | 버튼 2개 직접 노출 |
| **M4** 마감 | 설정, 자동 실행, 권한 온보딩, 아이콘, 서명/DMG | F4, v0.1 릴리스 |

## 10. v2 후보

- 전역 단축키 빠른 추가 (`⌥Space`) — 팝오버 없이 떠 있는 입력창
- 빠른 추가 문법: `보고서 쓰기 @9 @14:30 #평일`
- 경과 7일+ 할 일은 알림 소리 변경
- 통계: 평균 완료 소요일, 가장 오래 버틴 할 일
- 동기화 (iCloud Drive 파일 기반), 미리 알림 가져오기
