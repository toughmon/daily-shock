//! 할 일 CRUD와 화면용 뷰 모델.

use std::collections::{HashMap, HashSet};

use chrono::{NaiveDate, NaiveDateTime, NaiveTime};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use crate::db::{self, DbResult, fmt_date, fmt_dt, parse_date, parse_dt};
use crate::schedule::{self, Dnd, TaskSchedule};

pub const MAX_ALARMS: usize = 8;

#[derive(Debug, thiserror::Error)]
pub enum RepoError {
    #[error(transparent)]
    Db(#[from] rusqlite::Error),
    #[error("{0}")]
    Invalid(&'static str),
    #[error("할 일을 찾을 수 없어요")]
    NotFound,
}

pub type RepoResult<T> = Result<T, RepoError>;

/// 프론트엔드에 내려주는 할 일.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskView {
    pub id: String,
    pub title: String,
    pub memo: String,
    pub weekdays: u8,
    pub alarms: Vec<String>,
    pub created_at: String,
    pub completed_at: Option<String>,
    /// 생성 당일 = 1. 완료된 할 일은 완료일 기준.
    pub elapsed_days: i64,
    /// 0~3 (PRD §5)
    pub heat: u8,
    pub snoozed_today: bool,
    /// 'YYYY-MM-DDTHH:MM:SS', 진행중일 때만
    pub next_alarm_at: Option<String>,
    /// 최근 30일 발송 횟수 (오래된 기록은 앱 시작 시 정리됨)
    pub sent_count: i64,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskPatch {
    pub title: Option<String>,
    pub memo: Option<String>,
    pub weekdays: Option<u8>,
    pub alarms: Option<Vec<String>>,
}

pub fn parse_hm(s: &str) -> Option<NaiveTime> {
    NaiveTime::parse_from_str(s, "%H:%M").ok()
}

pub fn dnd_from(settings: &db::Settings) -> Dnd {
    Dnd {
        enabled: settings.dnd_enabled,
        start: parse_hm(&settings.dnd_start).unwrap_or(NaiveTime::MIN),
        end: parse_hm(&settings.dnd_end).unwrap_or(NaiveTime::MIN),
    }
}

/// "HH:MM" 목록 검증 → 정렬·중복 제거
pub fn normalize_alarms(alarms: &[String]) -> RepoResult<Vec<String>> {
    let mut times: Vec<NaiveTime> = alarms
        .iter()
        .map(|a| parse_hm(a.trim()).ok_or(RepoError::Invalid("알림 시각 형식이 올바르지 않아요")))
        .collect::<Result<_, _>>()?;
    times.sort();
    times.dedup();
    if times.is_empty() {
        return Err(RepoError::Invalid("알림 시각은 최소 1개 필요해요"));
    }
    if times.len() > MAX_ALARMS {
        return Err(RepoError::Invalid("알림 시각은 최대 8개까지예요"));
    }
    Ok(times.iter().map(|t| t.format("%H:%M").to_string()).collect())
}

fn validate_weekdays(w: u8) -> RepoResult<u8> {
    if (1..=127).contains(&w) { Ok(w) } else { Err(RepoError::Invalid("요일을 하나 이상 골라주세요")) }
}

fn validate_title(t: &str) -> RepoResult<String> {
    let t = t.trim();
    if t.is_empty() { Err(RepoError::Invalid("제목을 입력해주세요")) } else { Ok(t.to_string()) }
}

// ---------------------------------------------------------------------------
// 조회
// ---------------------------------------------------------------------------

struct Row {
    id: String,
    title: String,
    memo: String,
    weekdays: u8,
    created_at: String,
    completed_at: Option<String>,
}

fn load_rows(conn: &Connection, where_sql: &str, args: &[&dyn rusqlite::ToSql]) -> DbResult<Vec<Row>> {
    let sql = format!(
        "SELECT id, title, memo, weekdays, created_at, completed_at FROM task {where_sql}"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(args, |r| {
        Ok(Row {
            id: r.get(0)?,
            title: r.get(1)?,
            memo: r.get(2)?,
            weekdays: r.get(3)?,
            created_at: r.get(4)?,
            completed_at: r.get(5)?,
        })
    })?;
    rows.collect()
}

fn load_alarms(conn: &Connection) -> DbResult<HashMap<String, Vec<String>>> {
    let mut stmt = conn.prepare("SELECT task_id, time FROM task_alarm ORDER BY time")?;
    let mut map: HashMap<String, Vec<String>> = HashMap::new();
    for row in stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
        let (id, time) = row?;
        map.entry(id).or_default().push(time);
    }
    Ok(map)
}

fn load_snoozes(conn: &Connection, from: NaiveDate) -> DbResult<HashMap<String, HashSet<NaiveDate>>> {
    let mut stmt = conn.prepare("SELECT task_id, date FROM snooze WHERE date >= ?1")?;
    let mut map: HashMap<String, HashSet<NaiveDate>> = HashMap::new();
    for row in stmt.query_map(params![fmt_date(from)], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
    })? {
        let (id, date) = row?;
        if let Some(d) = parse_date(&date) {
            map.entry(id).or_default().insert(d);
        }
    }
    Ok(map)
}

fn load_sent_counts(conn: &Connection) -> DbResult<HashMap<String, i64>> {
    let mut stmt = conn.prepare("SELECT task_id, COUNT(*) FROM notification_log GROUP BY task_id")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
    rows.collect()
}

fn to_schedule(row: &Row, alarms: &[String], snoozed: HashSet<NaiveDate>) -> TaskSchedule {
    TaskSchedule {
        id: row.id.clone(),
        title: row.title.clone(),
        created: parse_dt(&row.created_at).map(|t| t.date()).unwrap_or(NaiveDate::MIN),
        weekdays: row.weekdays,
        alarms: alarms.iter().filter_map(|a| parse_hm(a)).collect(),
        snoozed,
    }
}

/// 스케줄러용: 진행중 할 일 + `from` 이후 스누즈 날짜
pub fn active_schedules(conn: &Connection, from: NaiveDate) -> DbResult<Vec<TaskSchedule>> {
    let rows = load_rows(conn, "WHERE completed_at IS NULL", &[])?;
    let alarms = load_alarms(conn)?;
    let mut snoozes = load_snoozes(conn, from)?;
    Ok(rows
        .iter()
        .map(|r| {
            let a = alarms.get(&r.id).map(Vec::as_slice).unwrap_or(&[]);
            to_schedule(r, a, snoozes.remove(&r.id).unwrap_or_default())
        })
        .collect())
}

pub fn active_count(conn: &Connection) -> DbResult<usize> {
    conn.query_row("SELECT COUNT(*) FROM task WHERE completed_at IS NULL", [], |r| r.get::<_, i64>(0)).map(|n| n as usize)
}

pub fn list_tasks(conn: &Connection, completed: bool, now: NaiveDateTime) -> DbResult<Vec<TaskView>> {
    let where_sql = if completed {
        "WHERE completed_at IS NOT NULL ORDER BY completed_at DESC"
    } else {
        "WHERE completed_at IS NULL ORDER BY created_at ASC, id ASC"
    };
    let rows = load_rows(conn, where_sql, &[])?;
    let alarms = load_alarms(conn)?;
    let mut snoozes = load_snoozes(conn, now.date())?;
    let sent = load_sent_counts(conn)?;
    let dnd = dnd_from(&db::get_settings(conn)?);
    // 오래된 것이 위 (PRD F1-9): created_at 오름차순 = 경과일 내림차순
    Ok(rows
        .iter()
        .map(|r| {
            let a = alarms.get(&r.id).cloned().unwrap_or_default();
            let s = to_schedule(r, &a, snoozes.remove(&r.id).unwrap_or_default());
            view(r, a, &s, now, &dnd, sent.get(&r.id).copied().unwrap_or(0))
        })
        .collect())
}

pub fn get_task(conn: &Connection, id: &str, now: NaiveDateTime) -> RepoResult<TaskView> {
    let row = load_rows(conn, "WHERE id = ?1", &[&id])?.pop().ok_or(RepoError::NotFound)?;
    let a = load_alarms(conn)?.remove(id).unwrap_or_default();
    let sn = load_snoozes(conn, now.date())?.remove(id).unwrap_or_default();
    let s = to_schedule(&row, &a, sn);
    let dnd = dnd_from(&db::get_settings(conn)?);
    let sent = load_sent_counts(conn)?.remove(id).unwrap_or(0);
    Ok(view(&row, a, &s, now, &dnd, sent))
}

fn view(r: &Row, alarms: Vec<String>, s: &TaskSchedule, now: NaiveDateTime, dnd: &Dnd, sent_count: i64) -> TaskView {
    let end = r
        .completed_at
        .as_deref()
        .and_then(parse_dt)
        .map(|t| t.date())
        .unwrap_or(now.date());
    let elapsed = schedule::elapsed_days(s.created, end);
    let active = r.completed_at.is_none();
    TaskView {
        id: r.id.clone(),
        title: r.title.clone(),
        memo: r.memo.clone(),
        weekdays: r.weekdays,
        alarms,
        created_at: r.created_at.clone(),
        completed_at: r.completed_at.clone(),
        elapsed_days: elapsed,
        heat: schedule::heat(elapsed),
        snoozed_today: s.snoozed.contains(&now.date()),
        next_alarm_at: active.then(|| schedule::next_alarm(s, now, dnd)).flatten().map(fmt_dt),
        sent_count,
    }
}

// ---------------------------------------------------------------------------
// 변경
// ---------------------------------------------------------------------------

pub fn create_task(
    conn: &mut Connection,
    title: &str,
    alarms: Option<Vec<String>>,
    weekdays: Option<u8>,
    now: NaiveDateTime,
) -> RepoResult<String> {
    let settings = db::get_settings(conn)?;
    let title = validate_title(title)?;
    let alarms = normalize_alarms(&alarms.unwrap_or(settings.default_alarms))?;
    let weekdays = validate_weekdays(weekdays.unwrap_or(settings.default_weekdays))?;
    let id = uuid::Uuid::now_v7().to_string();
    let ts = fmt_dt(now);

    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO task (id, title, weekdays, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
        params![id, title, weekdays, ts],
    )?;
    insert_alarms(&tx, &id, &alarms)?;
    tx.commit()?;
    Ok(id)
}

fn insert_alarms(conn: &Connection, id: &str, alarms: &[String]) -> DbResult<()> {
    let mut stmt = conn.prepare("INSERT INTO task_alarm (task_id, time) VALUES (?1, ?2)")?;
    for a in alarms {
        stmt.execute(params![id, a])?;
    }
    Ok(())
}

pub fn update_task(conn: &mut Connection, id: &str, patch: TaskPatch, now: NaiveDateTime) -> RepoResult<()> {
    let tx = conn.transaction()?;
    let exists: Option<i64> =
        tx.query_row("SELECT 1 FROM task WHERE id = ?1", params![id], |r| r.get(0)).optional()?;
    if exists.is_none() {
        return Err(RepoError::NotFound);
    }
    if let Some(t) = patch.title {
        tx.execute("UPDATE task SET title = ?2 WHERE id = ?1", params![id, validate_title(&t)?])?;
    }
    if let Some(m) = patch.memo {
        tx.execute("UPDATE task SET memo = ?2 WHERE id = ?1", params![id, m])?;
    }
    if let Some(w) = patch.weekdays {
        tx.execute("UPDATE task SET weekdays = ?2 WHERE id = ?1", params![id, validate_weekdays(w)?])?;
    }
    if let Some(a) = patch.alarms {
        let a = normalize_alarms(&a)?;
        tx.execute("DELETE FROM task_alarm WHERE task_id = ?1", params![id])?;
        insert_alarms(&tx, id, &a)?;
    }
    tx.execute("UPDATE task SET updated_at = ?2 WHERE id = ?1", params![id, fmt_dt(now)])?;
    tx.commit()?;
    Ok(())
}

/// `Some(now)`이면 완료, `None`이면 되살리기 (생성일은 유지)
pub fn set_completed(conn: &Connection, id: &str, at: Option<NaiveDateTime>) -> RepoResult<()> {
    let n = conn.execute(
        "UPDATE task SET completed_at = ?2, updated_at = COALESCE(?2, updated_at) WHERE id = ?1",
        params![id, at.map(fmt_dt)],
    )?;
    if n == 0 { Err(RepoError::NotFound) } else { Ok(()) }
}

pub fn set_snooze(conn: &Connection, id: &str, date: NaiveDate, on: bool) -> RepoResult<()> {
    if on {
        conn.execute("INSERT OR IGNORE INTO snooze (task_id, date) VALUES (?1, ?2)", params![id, fmt_date(date)])?;
    } else {
        conn.execute("DELETE FROM snooze WHERE task_id = ?1 AND date = ?2", params![id, fmt_date(date)])?;
    }
    Ok(())
}

pub fn delete_task(conn: &Connection, id: &str) -> RepoResult<()> {
    conn.execute("DELETE FROM task WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn clear_completed(conn: &Connection) -> RepoResult<usize> {
    Ok(conn.execute("DELETE FROM task WHERE completed_at IS NOT NULL", [])?)
}

/// 발송 기록. 처음 기록되면 true (= 보내야 함), 이미 있으면 false.
pub fn record_sent(conn: &Connection, task_id: &str, slot: NaiveDateTime, sent_at: NaiveDateTime, kind: &str) -> DbResult<bool> {
    let n = conn.execute(
        "INSERT OR IGNORE INTO notification_log (task_id, slot, sent_at, kind) VALUES (?1, ?2, ?3, ?4)",
        params![task_id, slot.format(db::SLOT_FMT).to_string(), fmt_dt(sent_at), kind],
    )?;
    Ok(n == 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn now() -> NaiveDateTime {
        NaiveDateTime::parse_from_str("2026-12-07 10:00", "%Y-%m-%d %H:%M").unwrap()
    }

    #[test]
    fn create_list_complete_reopen() {
        let mut conn = db::open_in_memory().unwrap();
        let id = create_task(&mut conn, "  보고서 쓰기 ", None, None, now()).unwrap();
        let list = list_tasks(&conn, false, now()).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].title, "보고서 쓰기");
        assert_eq!(list[0].alarms, vec!["09:00", "13:00", "18:00"]);
        assert_eq!(list[0].next_alarm_at.as_deref(), Some("2026-12-07T13:00:00"));

        set_completed(&conn, &id, Some(now())).unwrap();
        assert_eq!(active_count(&conn).unwrap(), 0);
        set_completed(&conn, &id, None).unwrap();
        assert_eq!(list_tasks(&conn, false, now()).unwrap()[0].created_at, "2026-12-07T10:00:00");
    }

    #[test]
    fn alarms_are_validated() {
        assert_eq!(normalize_alarms(&["18:00".into(), "09:00".into(), "09:00".into()]).unwrap(), vec!["09:00", "18:00"]);
        assert!(normalize_alarms(&[]).is_err());
        assert!(normalize_alarms(&["25:00".into()]).is_err());
    }

    #[test]
    fn snooze_moves_next_alarm_to_tomorrow() {
        let mut conn = db::open_in_memory().unwrap();
        let id = create_task(&mut conn, "a", Some(vec!["13:00".into()]), Some(127), now()).unwrap();
        set_snooze(&conn, &id, now().date(), true).unwrap();
        let t = get_task(&conn, &id, now()).unwrap();
        assert!(t.snoozed_today);
        assert_eq!(t.next_alarm_at.as_deref(), Some("2026-12-08T13:00:00"));
    }

    #[test]
    fn record_sent_dedupes() {
        let mut conn = db::open_in_memory().unwrap();
        let id = create_task(&mut conn, "a", None, None, now()).unwrap();
        assert!(record_sent(&conn, &id, now(), now(), "single").unwrap());
        assert!(!record_sent(&conn, &id, now(), now(), "single").unwrap());
    }
}
