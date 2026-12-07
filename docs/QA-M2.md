# M2 — 실제 알림 검증

`npm run tauri build -- --debug --bundles app` 으로 만든 `.app`(ad-hoc 서명)에서 확인한다.
debug 빌드는 dev DB(`dailyshock-dev.db`)를 쓰므로 `scripts/notify-test.sh`로 상황을 만들 수 있다.

## 1. 자동으로 확인한 것 (2026-12-07)

| 항목 | 결과 | 근거 |
|---|---|---|
| 앱 이름·아이콘으로 알림 발송 | ✅ | 첫 알림 때 macOS가 "'DailyShock' 알림 — 경고, 사운드, 아이콘 배지…" 권한 요청을 번개 아이콘과 함께 표시 |
| 스케줄러 정시성 | ✅ | 단일 17:09:00, 묶음 17:10:00에 `sent_at` 기록 (지연 0초) |
| 놓친 알림 | ✅ | `last_tick_at`을 15분 전으로 두고 실행 → 시작 직후 `missed` 1건 |
| 묶음 | ✅ | 같은 분 2건이 `kind=group`으로 기록 |
| 중복 방지 | ✅ | 슬롯당 기록 1건 |
| 알림 액션 → 할 일 id 왕복 | ✅ | `scheduler::tests::task_id_survives_the_round_trip` — 플러그인과 같은 직렬화 경로 |
| 오류 로그 | ✅ | `~/Library/Logs/com.boss.dailyshock/DailyShock.log` 에 ERROR/WARN 없음 |

### 발견한 점
- **권한 허용 전에 보낸 알림은 사라진다.** 발송 기록에는 남아 같은 슬롯을 다시 보내지 않는다.
  → 온보딩의 "알림 허용하기"가 테스트 알림을 먼저 보내 권한 요청을 띄우므로 실사용에선 문제 없음. 온보딩을 건너뛴 경우만 첫 알림 하나를 놓칠 수 있다.
- **알림마다 응답 대기 스레드가 하나씩 남는다** (플러그인 macOS 구현). 사용자가 알림을 무시하면 앱을 다시 켤 때까지 유지. 하루 수십 개 수준이라 당장 문제는 아니지만, M3에서 UNUserNotificationCenter로 바꿀 근거 중 하나.

## 2. 사람이 확인할 것

준비: 시스템 설정 › 알림 › **DailyShock** 에서 알림 허용, 알림 스타일 **"알림"(지속)** 으로 두면 버튼을 보기 쉽다.

```bash
open src-tauri/target/debug/bundle/macos/DailyShock.app   # 이미 떠 있으면 생략
scripts/notify-test.sh seed     # 10초 안에 놓친 알림, 1분 뒤 단일, 2분 뒤 묶음
# … 알림에 반응 …
scripts/notify-test.sh status   # 결과 확인
scripts/notify-test.sh clean
```

| # | 할 것 | 기대 결과 | 결과 |
|---|---|---|---|
| 1 | 놓친 알림 배너 | 제목 "자는 동안 놓친 알림 1개", 본문 "확인하려면 클릭" | |
| 2 | 단일 알림 배너 | 제목 "QA 단일 — 완료 버튼 눌러보기", 본문 "벌써 5일째예요" 류, 소리 Ping | |
| 3 | 단일 알림의 버튼 | "Options" 드롭다운 안에 **완료 / 오늘은 그만** | |
| 4 | 드롭다운에서 **완료** | `status`에서 `qa-single`의 `completed_at` 채워짐, 메뉴바 숫자 감소 | |
| 5 | (다시 seed 후) **오늘은 그만** | `status`의 "오늘은 그만"에 `qa-single` 오늘 날짜 | |
| 6 | 묶음 알림 본문 클릭 | 팝오버가 열림 | |
| 7 | 단일 알림 본문 클릭 | 팝오버가 열리고 해당 행이 노랗게 깜빡임 | |

3번이 불편하면(드롭다운 이름 "Options", 버튼이 안 보임 등) M3에서 UNUserNotificationCenter 브릿지로 교체한다 (PRD §8 R1).
