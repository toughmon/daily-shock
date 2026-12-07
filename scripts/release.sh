#!/bin/zsh
# 릴리스 빌드: 검사 → 테스트 → 유니버설(.app + .dmg) → release/ 에 DMG와 sha256
#
#   scripts/release.sh                # 커밋 안 된 변경이 있으면 멈춘다
#   scripts/release.sh --allow-dirty  # 확인용 빌드
#
# 서명·공증은 환경변수로 켠다 (docs/RELEASE.md):
#   APPLE_SIGNING_IDENTITY="Developer ID Application: 이름 (TEAMID)"
#   APPLE_ID / APPLE_PASSWORD(앱 암호) / APPLE_TEAM_ID   또는   APPLE_API_KEY / APPLE_API_ISSUER / APPLE_API_KEY_PATH
set -euo pipefail
cd "$(dirname "$0")/.."

version=$(node -p "require('./package.json').version")
conf=$(node -p "require('./src-tauri/tauri.conf.json').version")
cargo=$(sed -n 's/^version = "\(.*\)"/\1/p' src-tauri/Cargo.toml | head -1)
if [[ "$version" != "$conf" || "$version" != "$cargo" ]]; then
  echo "버전이 서로 달라요: package.json=$version tauri.conf.json=$conf Cargo.toml=$cargo" >&2
  exit 1
fi

if [[ "${1:-}" != "--allow-dirty" && -n "$(git status --porcelain)" ]]; then
  echo "커밋 안 된 변경이 있어요. 커밋하거나 --allow-dirty 로 실행하세요." >&2
  exit 1
fi

echo "▶ v$version 검사·테스트"
npm run --silent check
(cd src-tauri && cargo test --quiet 2>&1 | grep -E "^test result" | head -1)

args=(--target universal-apple-darwin)
if [[ -n "${APPLE_SIGNING_IDENTITY:-}" ]]; then
  args+=(--config "{\"bundle\":{\"macOS\":{\"signingIdentity\":\"$APPLE_SIGNING_IDENTITY\"}}}")
  echo "▶ 서명: $APPLE_SIGNING_IDENTITY"
  if [[ -n "${APPLE_ID:-}${APPLE_API_KEY:-}" ]]; then echo "▶ 공증: 켜짐"; else echo "▶ 공증: 꺼짐 (자격 증명 환경변수 없음)"; fi
else
  echo "▶ 서명: ad-hoc — 이 맥 밖에서는 Gatekeeper가 막아요 (docs/RELEASE.md 참고)"
fi

# CI=true: DMG 창 꾸미기(Finder AppleScript)를 건너뛴다 — 자동화 권한 없이도 빌드되게
CI=true npm run --silent tauri build -- "${args[@]}"

bundle=src-tauri/target/universal-apple-darwin/release/bundle
app="$bundle/macos/DailyShock.app"
dmg="$bundle/dmg/DailyShock_${version}_universal.dmg"
mkdir -p release
cp "$dmg" release/
out="release/$(basename "$dmg")"
(cd release && shasum -a 256 "$(basename "$dmg")" > "$(basename "$dmg").sha256")

echo
echo "▶ 결과"
echo "  DMG      $out ($(du -h "$out" | cut -f1 | xargs))"
echo "  sha256   $(cut -d' ' -f1 "$out.sha256")"
echo "  아키텍처 $(lipo -archs "$app/Contents/MacOS/dailyshock")"
echo "  서명     $(codesign -dv "$app" 2>&1 | sed -n 's/^Signature=//p;s/^Authority=\(Developer ID.*\)/\1/p' | head -1)"
if spctl --assess --type execute "$app" 2>/dev/null; then echo "  Gatekeeper 통과"; else echo "  Gatekeeper 거부 (서명·공증 전이면 정상)"; fi
