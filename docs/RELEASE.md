# 릴리스

## 빌드

```bash
scripts/release.sh            # 버전 일치·깨끗한 작업 트리 확인 → check·test → 유니버설 빌드 → release/
```

| 산출물 | 위치 |
|---|---|
| DMG (Apple Silicon + Intel) | `release/DailyShock_<버전>_universal.dmg` (+ `.sha256`) |
| .app | `src-tauri/target/universal-apple-darwin/release/bundle/macos/DailyShock.app` |

버전은 `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` 세 곳을 같이 올린다. 다르면 스크립트가 멈춘다.

## 서명·공증

| 상태 | 결과 |
|---|---|
| **지금 (ad-hoc 서명)** | 이 맥에서는 그냥 실행됨. 다른 맥에서 받으면 Gatekeeper가 "확인되지 않은 개발자"로 막는다 |
| Developer ID 서명 + 공증 | 어느 맥에서나 더블클릭으로 실행 |

서명·공증하려면 [Apple Developer Program](https://developer.apple.com/programs/)(연 $99) 가입 후:

1. Xcode › Settings › Accounts 또는 developer.apple.com에서 **Developer ID Application** 인증서를 만들어 키체인에 설치
   - 확인: `security find-identity -v -p codesigning`
2. 공증용 자격 증명 — 둘 중 하나
   - Apple ID: [앱 암호](https://account.apple.com) 발급 → `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`
   - App Store Connect API 키: `APPLE_API_KEY`, `APPLE_API_ISSUER`, `APPLE_API_KEY_PATH`
3. 실행
   ```bash
   export APPLE_SIGNING_IDENTITY="Developer ID Application: 이름 (TEAMID)"
   export APPLE_ID=… APPLE_PASSWORD=… APPLE_TEAM_ID=…
   scripts/release.sh
   ```
   Tauri가 hardened runtime으로 서명하고 공증·스테이플까지 한다. 마지막 줄이 "Gatekeeper 통과"면 끝.

자격 증명은 커밋하지 말 것. 셸 환경변수나 키체인(`xcrun notarytool store-credentials`)에만 둔다.

## 설치 (사용자 안내)

1. DMG를 열고 **DailyShock을 Applications로 드래그**
   - DMG 안에서 바로 실행하지 말 것: "로그인 시 실행"이 DMG 경로로 등록된다
2. Applications에서 실행 → 메뉴바에 ⚡ 아이콘, 온보딩 팝오버가 열린다
3. **알림 허용하기** → macOS 알림 권한 요청에서 허용
   - 알림 기본 스타일은 "알림(지속)" — 완료/오늘은 그만 버튼이 사라지지 않는다. 시스템 설정 › 알림 › DailyShock에서 바꿀 수 있다

ad-hoc 빌드를 다른 맥에서 처음 열 때 막히면:
- 시스템 설정 › 개인정보 보호 및 보안 › 아래쪽 "DailyShock" 옆 **그래도 열기**
- 또는 터미널: `xattr -dr com.apple.quarantine /Applications/DailyShock.app`

## 데이터·삭제

| 항목 | 위치 |
|---|---|
| 할 일 DB | `~/Library/Application Support/com.boss.dailyshock/dailyshock.db` (debug 빌드는 `dailyshock-dev.db`) |
| 로그 | `~/Library/Logs/com.boss.dailyshock/` |
| 로그인 항목 | `~/Library/LaunchAgents/DailyShock.plist` |

완전 삭제: 메뉴바 우클릭 › 종료 → 위 세 경로와 `/Applications/DailyShock.app` 삭제.

## 알려진 제약 (v0.1)

- 알림 액션 2개가 macOS "Options" 드롭다운 안에 묶인다 (구식 NSUserNotification 경로 — PRD §8 R1)
- 알림 권한을 거부해도 앱이 감지하지 못한다 (데스크톱 플러그인 한계) — 설정의 "알림 테스트"로 확인
- 알림 하나마다 응답 대기 스레드가 남는다 — 앱을 다시 켜면 정리됨
