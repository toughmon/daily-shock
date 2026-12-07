//! 웹뷰에서 호출하는 커맨드. 모든 변경 뒤에는 `changed()`로 화면·메뉴바를 갱신한다.

use chrono::{Local, NaiveDateTime};
use tauri::{AppHandle, Emitter, Runtime, State};

use crate::db::{self, Settings};
use crate::repo::{self, TaskPatch, TaskView};
use crate::{AppState, tray};

type CmdResult<T> = Result<T, String>;

fn now() -> NaiveDateTime {
    Local::now().naive_local()
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// 할 일 변경 알림: 웹뷰에 이벤트, 메뉴바 개수 갱신
pub fn changed<R: Runtime>(app: &AppHandle<R>, state: &AppState) {
    if let Ok(conn) = state.db.lock()
        && let Ok(n) = repo::active_count(&conn)
    {
        tray::set_count(app, n);
    }
    let _ = app.emit("tasks:changed", ());
}

#[tauri::command]
pub fn list_tasks(state: State<AppState>, completed: bool) -> CmdResult<Vec<TaskView>> {
    let conn = state.db.lock().map_err(err)?;
    repo::list_tasks(&conn, completed, now()).map_err(err)
}

#[tauri::command]
pub fn get_task(state: State<AppState>, id: String) -> CmdResult<TaskView> {
    let conn = state.db.lock().map_err(err)?;
    repo::get_task(&conn, &id, now()).map_err(err)
}

#[tauri::command]
pub fn create_task(
    app: AppHandle,
    state: State<AppState>,
    title: String,
    alarms: Option<Vec<String>>,
    weekdays: Option<u8>,
) -> CmdResult<String> {
    let id = {
        let mut conn = state.db.lock().map_err(err)?;
        repo::create_task(&mut conn, &title, alarms, weekdays, now()).map_err(err)?
    };
    changed(&app, &state);
    Ok(id)
}

#[tauri::command]
pub fn update_task(app: AppHandle, state: State<AppState>, id: String, patch: TaskPatch) -> CmdResult<()> {
    {
        let mut conn = state.db.lock().map_err(err)?;
        repo::update_task(&mut conn, &id, patch, now()).map_err(err)?;
    }
    changed(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn complete_task(app: AppHandle, state: State<AppState>, id: String) -> CmdResult<()> {
    complete(&app, &state, &id).map_err(err)
}

pub fn complete<R: Runtime>(app: &AppHandle<R>, state: &AppState, id: &str) -> repo::RepoResult<()> {
    {
        let conn = state.db.lock().expect("db lock poisoned");
        repo::set_completed(&conn, id, Some(now()))?;
    }
    changed(app, state);
    Ok(())
}

#[tauri::command]
pub fn reopen_task(app: AppHandle, state: State<AppState>, id: String) -> CmdResult<()> {
    {
        let conn = state.db.lock().map_err(err)?;
        repo::set_completed(&conn, &id, None).map_err(err)?;
    }
    changed(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn snooze_today(app: AppHandle, state: State<AppState>, id: String, on: bool) -> CmdResult<()> {
    snooze(&app, &state, &id, on).map_err(err)
}

pub fn snooze<R: Runtime>(app: &AppHandle<R>, state: &AppState, id: &str, on: bool) -> repo::RepoResult<()> {
    {
        let conn = state.db.lock().expect("db lock poisoned");
        repo::set_snooze(&conn, id, now().date(), on)?;
    }
    changed(app, state);
    Ok(())
}

#[tauri::command]
pub fn delete_task(app: AppHandle, state: State<AppState>, id: String) -> CmdResult<()> {
    {
        let conn = state.db.lock().map_err(err)?;
        repo::delete_task(&conn, &id).map_err(err)?;
    }
    changed(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn clear_completed(app: AppHandle, state: State<AppState>) -> CmdResult<usize> {
    let n = {
        let conn = state.db.lock().map_err(err)?;
        repo::clear_completed(&conn).map_err(err)?
    };
    changed(&app, &state);
    Ok(n)
}

#[tauri::command]
pub fn get_settings(state: State<AppState>) -> CmdResult<Settings> {
    let conn = state.db.lock().map_err(err)?;
    db::get_settings(&conn).map_err(err)
}

#[tauri::command]
pub fn update_settings(app: AppHandle, state: State<AppState>, settings: Settings) -> CmdResult<Settings> {
    let mut s = settings;
    s.default_alarms = repo::normalize_alarms(&s.default_alarms).map_err(err)?;
    if !(1..=127).contains(&s.default_weekdays) {
        return Err("요일을 하나 이상 골라주세요".into());
    }
    if !(1..=99).contains(&s.shock_min_days) {
        return Err("기준 경과일은 1~99일이에요".into());
    }
    if repo::parse_hm(&s.dnd_start).is_none() || repo::parse_hm(&s.dnd_end).is_none() {
        return Err("방해금지 시각 형식이 올바르지 않아요".into());
    }
    {
        let conn = state.db.lock().map_err(err)?;
        db::set_settings(&conn, &s).map_err(err)?;
    }
    // 방해금지가 바뀌면 다음 알림 시각도 바뀐다
    changed(&app, &state);
    Ok(s)
}

#[tauri::command]
pub fn hide_popover(app: AppHandle) {
    tray::hide_popover(&app);
}

#[tauri::command]
pub fn send_test_notification(app: AppHandle, state: State<AppState>) -> CmdResult<()> {
    let sound = {
        let conn = state.db.lock().map_err(err)?;
        db::get_settings(&conn).map_err(err)?.sound_enabled
    };
    crate::scheduler::send_test(&app, sound).map_err(err)
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// 설정의 "미리보기": 가장 오래된 진행중 할 일로 쇼크를 한 번 보여준다 (설정과 무관하게)
#[tauri::command]
pub fn preview_shock(app: AppHandle, state: State<AppState>) -> CmdResult<()> {
    shock_preview(&app, &state).map_err(err)
}

pub fn shock_preview<R: Runtime>(app: &AppHandle<R>, state: &AppState) -> repo::RepoResult<()> {
    let oldest = {
        let conn = state.db.lock().expect("db lock poisoned");
        repo::list_tasks(&conn, false, now())?.into_iter().max_by_key(|t| t.elapsed_days)
    };
    let payload = match oldest {
        Some(t) => crate::shock::ShockPayload::new(t.title, t.elapsed_days),
        None => crate::shock::ShockPayload::new("미리보기 — 이렇게 찔러드려요", 7),
    };
    crate::shock::fire(app, payload);
    Ok(())
}

/// 오버레이가 효과를 다 그렸을 때
#[tauri::command]
pub fn shock_done(app: AppHandle) {
    crate::shock::hide(&app);
}
