//! SQLite 연결, 마이그레이션, 설정 저장.

use std::path::Path;

use chrono::{NaiveDate, NaiveDateTime};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize, de::DeserializeOwned};

use crate::schedule::WEEKDAYS_WORKDAYS;

pub type DbResult<T> = Result<T, rusqlite::Error>;

/// 순서대로 한 번씩 적용된다. 이미 배포된 항목은 절대 수정하지 말고 뒤에 추가할 것.
const MIGRATIONS: &[&str] = &[r#"
CREATE TABLE task (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL CHECK (length(trim(title)) > 0),
  memo         TEXT NOT NULL DEFAULT '',
  weekdays     INTEGER NOT NULL DEFAULT 127 CHECK (weekdays BETWEEN 1 AND 127),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX idx_task_active ON task(completed_at) WHERE completed_at IS NULL;

CREATE TABLE task_alarm (
  task_id TEXT NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  time    TEXT NOT NULL CHECK (time GLOB '[0-2][0-9]:[0-5][0-9]'),
  PRIMARY KEY (task_id, time)
);

CREATE TABLE snooze (
  task_id TEXT NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  date    TEXT NOT NULL,
  PRIMARY KEY (task_id, date)
);

CREATE TABLE notification_log (
  task_id TEXT NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  slot    TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  kind    TEXT NOT NULL CHECK (kind IN ('single','group','missed')),
  PRIMARY KEY (task_id, slot)
);

CREATE TABLE setting (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
"#];

pub fn open(path: &Path) -> DbResult<Connection> {
    let conn = Connection::open(path)?;
    conn.pragma_update_and_check(None, "journal_mode", "WAL", |_| Ok(()))?;
    init(conn)
}

#[cfg(test)]
pub fn open_in_memory() -> DbResult<Connection> {
    init(Connection::open_in_memory()?)
}

fn init(mut conn: Connection) -> DbResult<Connection> {
    conn.pragma_update(None, "foreign_keys", true)?;
    migrate(&mut conn)?;
    Ok(conn)
}

fn migrate(conn: &mut Connection) -> DbResult<()> {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    for (i, sql) in MIGRATIONS.iter().enumerate().skip(version as usize) {
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", (i + 1) as i64)?;
        tx.commit()?;
    }
    Ok(())
}

/// 앱 시작 시 오래된 기록 정리.
pub fn cleanup(conn: &Connection, today: NaiveDate) -> DbResult<()> {
    let today_s = fmt_date(today);
    let log_cutoff = fmt_date(today - chrono::Duration::days(30));
    conn.execute("DELETE FROM snooze WHERE date < ?1", params![today_s])?;
    conn.execute("DELETE FROM notification_log WHERE slot < ?1", params![log_cutoff])?;
    Ok(())
}

// ---------------------------------------------------------------------------
// 날짜 포맷 — DB에는 항상 이 형식의 로컬 시각 문자열로 저장 (사전순 = 시간순)
// ---------------------------------------------------------------------------

pub const DATETIME_FMT: &str = "%Y-%m-%dT%H:%M:%S";
pub const SLOT_FMT: &str = "%Y-%m-%d %H:%M";
pub const DATE_FMT: &str = "%Y-%m-%d";

pub fn fmt_dt(t: NaiveDateTime) -> String {
    t.format(DATETIME_FMT).to_string()
}
pub fn parse_dt(s: &str) -> Option<NaiveDateTime> {
    NaiveDateTime::parse_from_str(s, DATETIME_FMT).ok()
}
pub fn fmt_date(d: NaiveDate) -> String {
    d.format(DATE_FMT).to_string()
}
pub fn parse_date(s: &str) -> Option<NaiveDate> {
    NaiveDate::parse_from_str(s, DATE_FMT).ok()
}

// ---------------------------------------------------------------------------
// 설정
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub default_alarms: Vec<String>,
    pub default_weekdays: u8,
    pub dnd_enabled: bool,
    pub dnd_start: String,
    pub dnd_end: String,
    pub sound_enabled: bool,
    /// 첫 실행 온보딩을 마쳤는지
    pub onboarded: bool,
    /// 알림 시각에 화면 전체 전기쇼크
    pub shock_enabled: bool,
    /// 켜면 경과일이 shock_min_days 이상인 할 일만
    pub shock_only_old: bool,
    pub shock_min_days: i64,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            default_alarms: vec!["09:00".into(), "13:00".into(), "18:00".into()],
            default_weekdays: WEEKDAYS_WORKDAYS,
            dnd_enabled: true,
            dnd_start: "23:00".into(),
            dnd_end: "07:00".into(),
            sound_enabled: true,
            onboarded: false,
            shock_enabled: true,
            shock_only_old: false,
            shock_min_days: 7,
        }
    }
}

const KEY_SETTINGS: &str = "settings";
const KEY_LAST_TICK: &str = "last_tick_at";

fn get_json<T: DeserializeOwned>(conn: &Connection, key: &str) -> DbResult<Option<T>> {
    let raw: Option<String> = conn
        .query_row("SELECT value FROM setting WHERE key = ?1", params![key], |r| r.get(0))
        .optional()?;
    Ok(raw.and_then(|s| serde_json::from_str(&s).ok()))
}

fn set_json<T: Serialize>(conn: &Connection, key: &str, value: &T) -> DbResult<()> {
    let raw = serde_json::to_string(value).expect("serializable setting");
    conn.execute(
        "INSERT INTO setting (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, raw],
    )?;
    Ok(())
}

pub fn get_settings(conn: &Connection) -> DbResult<Settings> {
    Ok(get_json(conn, KEY_SETTINGS)?.unwrap_or_default())
}

pub fn set_settings(conn: &Connection, s: &Settings) -> DbResult<()> {
    set_json(conn, KEY_SETTINGS, s)
}

pub fn get_last_tick(conn: &Connection) -> DbResult<Option<NaiveDateTime>> {
    Ok(get_json::<String>(conn, KEY_LAST_TICK)?.and_then(|s| parse_dt(&s)))
}

pub fn set_last_tick(conn: &Connection, t: NaiveDateTime) -> DbResult<()> {
    set_json(conn, KEY_LAST_TICK, &fmt_dt(t))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrates_and_roundtrips_settings() {
        let conn = open_in_memory().unwrap();
        let v: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(v as usize, MIGRATIONS.len());
        assert_eq!(get_settings(&conn).unwrap(), Settings::default());
        let s = Settings { sound_enabled: false, ..Default::default() };
        set_settings(&conn, &s).unwrap();
        assert_eq!(get_settings(&conn).unwrap(), s);
    }
}
