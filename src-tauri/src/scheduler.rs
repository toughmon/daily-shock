//! 백그라운드 틱 루프와 알림 발송. 웹뷰 상태와 무관하게 돈다.

use std::collections::BTreeMap;
use std::time::Duration;

use chrono::{Local, NaiveDateTime, Timelike};
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_notification::{Action, ActionPerformed, ActionType, NotificationExt};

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

/// 사용자가 알림에 한 일
#[derive(Debug, PartialEq, Eq)]
pub enum NoticeAction {
    Complete(String),
    Snooze(String),
    /// 알림 본문 클릭(tap) — 할 일 하나짜리 알림이면 그 id
    Open(Option<String>),
}

impl From<&ActionPerformed> for NoticeAction {
    fn from(p: &ActionPerformed) -> Self {
        let task_id = p
            .notification()
            .and_then(|n| n.extra().get(EXTRA_TASK_ID))
            .and_then(|v| v.as_str())
            .map(str::to_owned);
        match (p.action_id(), task_id) {
            (ACTION_COMPLETE, Some(id)) => Self::Complete(id),
            (ACTION_SNOOZE, Some(id)) => Self::Snooze(id),
            (action, id) => {
                if action != "tap" {
                    log::warn!("unexpected notification action {action:?} (task {id:?})");
                }
                Self::Open(id)
            }
        }
    }
}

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
    let (notices, sound, active, shock) = {
        let conn = state.db.lock().expect("db lock poisoned");
        let settings = db::get_settings(&conn)?;
        let dnd = repo::dnd_from(&settings);
        let plan = schedule::plan_tick(db::get_last_tick(&conn)?, now);
        let tasks = repo::active_schedules(&conn, plan.due.0.date().min(now.date()))?;
        let by_id = |id: &str| tasks.iter().find(|t| t.id == id);

        let mut notices = Vec::new();
        // 이번 틱에 새로 울린 할 일 (제목, 경과일) — 전기쇼크 대상 고르기용
        let mut fired: Vec<(String, i64)> = Vec::new();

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
            fired.extend(fresh.iter().map(|t| (t.title.clone(), schedule::elapsed_days(t.created, now.date()))));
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

        // 전기쇼크: 제시각 알림 중 조건에 맞는 가장 오래된 하나 (놓친 알림 요약에는 터뜨리지 않는다)
        let rule = schedule::ShockRule {
            enabled: settings.shock_enabled,
            only_old: settings.shock_only_old,
            min_days: settings.shock_min_days,
        };
        let candidates: Vec<(&str, i64)> = fired.iter().map(|(t, d)| (t.as_str(), *d)).collect();
        let shock = schedule::pick_shock(&candidates, &rule).map(|(t, d)| crate::shock::ShockPayload::new(t, d));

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
        // 앱 밖에서 DB가 바뀌어도(테스트 스크립트 등) 메뉴바 숫자가 1분 안에 맞춰지도록 매 틱 다시 센다
        let active = repo::active_count(&conn)?;
        (notices, settings.sound_enabled, active, shock)
    };
    crate::tray::set_count(app, active);

    if let Some(payload) = shock {
        crate::shock::fire(app, payload);
    }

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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tauri_plugin_notification::NotificationData;

    /// 플러그인과 같은 경로: 보낼 때 NotificationData를 직렬화 → 응답의 notification으로 역직렬화
    fn performed(action: &str, extra: serde_json::Value) -> ActionPerformed {
        let data: NotificationData = serde_json::from_value(json!({
            "id": 7,
            "title": "보고서 쓰기",
            "body": "아직 안 끝났어요 · 3일째",
            "actionTypeId": ACTION_TYPE_TASK,
            "extra": extra,
        }))
        .expect("NotificationData");
        let notification = serde_json::to_value(&data).unwrap();
        serde_json::from_value(json!({ "actionId": action, "inputValue": null, "notification": notification }))
            .expect("ActionPerformed")
    }

    #[test]
    fn task_id_survives_the_round_trip() {
        let extra = json!({ EXTRA_TASK_ID: "task-1" });
        assert_eq!(NoticeAction::from(&performed(ACTION_COMPLETE, extra.clone())), NoticeAction::Complete("task-1".into()));
        assert_eq!(NoticeAction::from(&performed(ACTION_SNOOZE, extra.clone())), NoticeAction::Snooze("task-1".into()));
        assert_eq!(NoticeAction::from(&performed("tap", extra)), NoticeAction::Open(Some("task-1".into())));
    }

    #[test]
    fn grouped_notification_only_opens() {
        assert_eq!(NoticeAction::from(&performed("tap", json!({}))), NoticeAction::Open(None));
        // 묶음 알림엔 액션이 없지만, 혹시 와도 할 일을 건드리지 않는다
        assert_eq!(NoticeAction::from(&performed(ACTION_COMPLETE, json!({}))), NoticeAction::Open(None));
    }
}
