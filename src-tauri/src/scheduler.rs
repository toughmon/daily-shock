//! 백그라운드 틱 루프와 알림 발송. 웹뷰 상태와 무관하게 돈다.

use std::collections::BTreeMap;
use std::time::Duration;

use chrono::{Local, NaiveDateTime, Timelike};
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_notification::{Action, ActionType, NotificationExt};

use crate::repo::{self, RepoResult};
use crate::schedule::{self, Slot, TaskSchedule};
use crate::{AppState, db};

pub const ACTION_TYPE_TASK: &str = "task";
pub const ACTION_COMPLETE: &str = "complete";
pub const ACTION_SNOOZE: &str = "snooze";
pub const EXTRA_TASK_ID: &str = "taskId";
/// macOS 시스템 사운드 이름 (/System/Library/Sounds)
const SOUND: &str = "Ping";

/// 깨어나는 최대 간격. 잠자기 복귀를 늦어도 이만큼 안에 알아챈다.
const MAX_SLEEP_MS: u64 = 10_000;

pub fn register_actions<R: Runtime>(app: &AppHandle<R>) -> tauri_plugin_notification::Result<()> {
    app.notification().register_action_types(vec![ActionType::builder(ACTION_TYPE_TASK)
        .actions(vec![
            Action::builder(ACTION_COMPLETE, "완료").build(),
            Action::builder(ACTION_SNOOZE, "오늘은 그만").build(),
        ])
        .build()])
}

pub fn spawn<R: Runtime>(app: AppHandle<R>) {
    tauri::async_runtime::spawn(async move {
        let mut last_minute: Option<NaiveDateTime> = None;
        loop {
            let now = Local::now().naive_local();
            let minute = schedule::truncate_to_minute(now);
            if last_minute != Some(minute) {
                if let Err(e) = tick(&app, minute) {
                    log::error!("scheduler tick failed: {e}");
                }
                last_minute = Some(minute);
            }
            let ms_into_minute = now.second() as u64 * 1000 + (now.nanosecond() / 1_000_000).min(999) as u64;
            let wait = (60_000 - ms_into_minute + 200).min(MAX_SLEEP_MS);
            tokio::time::sleep(Duration::from_millis(wait)).await;
        }
    });
}

#[derive(Debug)]
enum Notice {
    Single { task_id: String, title: String, elapsed: i64 },
    Group { count: usize, oldest_title: String },
    Missed { count: usize },
}

fn tick<R: Runtime>(app: &AppHandle<R>, now: NaiveDateTime) -> RepoResult<()> {
    let state = app.state::<AppState>();
    let (notices, sound) = {
        let conn = state.db.lock().expect("db lock poisoned");
        let settings = db::get_settings(&conn)?;
        let dnd = repo::dnd_from(&settings);
        let plan = schedule::plan_tick(db::get_last_tick(&conn)?, now);
        let tasks = repo::active_schedules(&conn, plan.due.0.date().min(now.date()))?;
        let by_id = |id: &str| tasks.iter().find(|t| t.id == id);

        let mut notices = Vec::new();

        // 제시각 알림: 같은 분끼리 묶는다
        let mut by_minute: BTreeMap<NaiveDateTime, Vec<&TaskSchedule>> = BTreeMap::new();
        for Slot { task_id, at } in schedule::slots_between(&tasks, plan.due.0, plan.due.1, &dnd) {
            if let Some(t) = by_id(&task_id) {
                by_minute.entry(at).or_default().push(t);
            }
        }
        for (at, group) in by_minute {
            let kind = if group.len() == 1 { "single" } else { "group" };
            let fresh: Vec<&TaskSchedule> = group
                .into_iter()
                .filter(|t| repo::record_sent(&conn, &t.id, at, now, kind).unwrap_or(false))
                .collect();
            match fresh.as_slice() {
                [] => {}
                [t] => notices.push(Notice::Single {
                    task_id: t.id.clone(),
                    title: t.title.clone(),
                    elapsed: schedule::elapsed_days(t.created, now.date()),
                }),
                many => {
                    let oldest = many.iter().min_by_key(|t| (t.created, t.id.clone())).expect("non-empty");
                    notices.push(Notice::Group { count: many.len(), oldest_title: oldest.title.clone() });
                }
            }
        }

        // 놓친 알림: 하나로 요약
        if let Some((from, to)) = plan.missed {
            let count = schedule::slots_between(&tasks, from, to, &dnd)
                .into_iter()
                .filter(|s| repo::record_sent(&conn, &s.task_id, s.at, now, "missed").unwrap_or(false))
                .count();
            if count > 0 {
                notices.push(Notice::Missed { count });
            }
        }

        db::set_last_tick(&conn, now)?;
        (notices, settings.sound_enabled)
    };

    for n in notices {
        if let Err(e) = send(app, n, sound, now) {
            log::error!("notification failed: {e}");
        }
    }
    Ok(())
}

/// 설정 화면의 "알림 테스트"
pub fn send_test<R: Runtime>(app: &AppHandle<R>, sound: bool) -> tauri_plugin_notification::Result<()> {
    let mut b = app.notification().builder().title("DailyShock").body("알림은 이렇게 와요 ⚡");
    if sound {
        b = b.sound(SOUND);
    }
    b.show()
}

fn send<R: Runtime>(app: &AppHandle<R>, notice: Notice, sound: bool, now: NaiveDateTime) -> tauri_plugin_notification::Result<()> {
    let mut b = app.notification().builder();
    b = match notice {
        Notice::Single { task_id, title, elapsed } => {
            let seed = now.num_seconds_from_midnight() / 60;
            b.title(title)
                .body(schedule::single_body(elapsed, seed))
                .action_type_id(ACTION_TYPE_TASK)
                .extra(EXTRA_TASK_ID, task_id)
        }
        Notice::Group { count, oldest_title } => {
            b.title(schedule::group_title(count)).body(schedule::group_body(&oldest_title, count))
        }
        Notice::Missed { count } => b.title(schedule::missed_title(count)).body(schedule::MISSED_BODY),
    };
    if sound {
        b = b.sound(SOUND);
    }
    b.show()
}
