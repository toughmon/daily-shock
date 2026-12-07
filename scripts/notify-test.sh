#!/bin/zsh
# 알림 수동 테스트 도우미 (M2). debug 빌드/`tauri dev`가 쓰는 dev DB에만 손댄다.
#
#   scripts/notify-test.sh seed     # 테스트 할 일 생성: 놓친 알림 1 · 1분 뒤 단일 1 · 2분 뒤 묶음 2
#   scripts/notify-test.sh status   # 테스트 할 일 상태와 발송 기록
#   scripts/notify-test.sh clean    # 테스트 할 일과 기록 삭제
#
# 앱은 매 틱마다 DB를 다시 읽으므로 실행 중에 seed 해도 된다.
set -euo pipefail

DB="$HOME/Library/Application Support/com.boss.dailyshock/dailyshock-dev.db"
[[ -f "$DB" ]] || { echo "dev DB가 없어요. 앱을 한 번 실행하세요: $DB" >&2; exit 1; }

# sqlite3 CLI는 외래키가 기본으로 꺼져 있어 CASCADE를 쓰려면 켜야 한다
q() { sqlite3 -cmd "PRAGMA foreign_keys=ON;" "$DB" "$@"; }
fmt() { date -r "$1" "+%Y-%m-%dT%H:%M:%S"; }
hm() { date -r "$1" "+%H:%M"; }

clean() {
  q "DELETE FROM task WHERE id LIKE 'qa-%';" # notification_log·snooze·alarm은 CASCADE
}

case "${1:-}" in
  seed)
    clean
    now=$(date +%s)
    # 다음 분 경계가 10초 안이면 한 분 더 미뤄서 알림을 볼 여유를 둔다
    (( 60 - now % 60 < 10 )) && now=$(( now + 60 ))
    single=$(hm $(( now + 60 ))); group=$(hm $(( now + 120 ))); missed=$(hm $(( now - 300 )))
    q <<SQL
INSERT INTO task(id,title,weekdays,created_at,updated_at) VALUES
 ('qa-missed','QA 놓친 알림',127,'$(fmt $(( now - 2*86400 )))','$(fmt $now)'),
 ('qa-single','QA 단일 — 완료 버튼 눌러보기',127,'$(fmt $(( now - 4*86400 )))','$(fmt $now)'),
 ('qa-group-a','QA 묶음 A',127,'$(fmt $(( now - 11*86400 )))','$(fmt $now)'),
 ('qa-group-b','QA 묶음 B',127,'$(fmt $now)','$(fmt $now)');
INSERT INTO task_alarm(task_id,time) VALUES
 ('qa-missed','$missed'),('qa-single','$single'),('qa-group-a','$group'),('qa-group-b','$group');
-- 15분 전에 마지막으로 확인한 것처럼 → 다음 틱에서 "자는 동안 놓친 알림"
INSERT OR REPLACE INTO setting(key,value) VALUES('last_tick_at','"$(date -r $(( now - 900 )) "+%Y-%m-%dT%H:%M:00")"');
SQL
    echo "놓친 알림  → 다음 틱(10초 안)   ($missed 예정분)"
    echo "단일 알림  → $single           '5일째' 문구 + 완료/오늘은 그만"
    echo "묶음 알림  → $group           '미완료 2개'"
    ;;
  status)
    echo "# 할 일"; q -column -header "SELECT id, title, completed_at FROM task WHERE id LIKE 'qa-%' ORDER BY id;"
    echo; echo "# 오늘은 그만"; q -column -header "SELECT task_id, date FROM snooze WHERE task_id LIKE 'qa-%';"
    echo; echo "# 발송 기록"; q -column -header "SELECT task_id, slot, sent_at, kind FROM notification_log WHERE task_id LIKE 'qa-%' ORDER BY sent_at;"
    echo; echo "# 최근 로그"; grep -E "notification|ERROR|WARN" "$HOME/Library/Logs/com.boss.dailyshock/DailyShock.log" 2>/dev/null | tail -5 || true
    ;;
  clean)
    clean; echo "테스트 할 일을 지웠어요"
    ;;
  *)
    sed -n '2,8p' "$0"; exit 1
    ;;
esac
