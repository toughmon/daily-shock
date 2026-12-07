mod commands;
mod db;
mod repo;
mod schedule;
mod scheduler;
mod tray;

use std::sync::Mutex;

use rusqlite::Connection;
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_notification::NotificationExt;

pub struct AppState {
    pub db: Mutex<Connection>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // 반드시 첫 번째: 두 번째 실행은 기존 인스턴스의 팝오버를 연다 (F3-6)
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| tray::show_popover(app)))
        .plugin(
            tauri_plugin_log::Builder::default()
                .level(if cfg!(debug_assertions) { log::LevelFilter::Debug } else { log::LevelFilter::Info })
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
        .plugin(tauri_plugin_positioner::init())
        .setup(|app| {
            // Dock·⌘Tab에 나타나지 않는 메뉴바 앱 (F3-1)
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            // DB: ~/Library/Application Support/com.boss.dailyshock/
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let file = if cfg!(debug_assertions) { "dailyshock-dev.db" } else { "dailyshock.db" };
            let conn = db::open(&dir.join(file))?;
            db::cleanup(&conn, chrono::Local::now().date_naive())?;
            let active = repo::active_count(&conn)?;
            let onboarded = db::get_settings(&conn)?.onboarded;
            app.manage(AppState { db: Mutex::new(conn) });

            tray::create(app.handle())?;
            tray::set_count(app.handle(), active);
            // 첫 실행: 온보딩을 보여주려고 팝오버를 바로 연다
            if !onboarded {
                tray::show_popover(app.handle());
            }

            // 알림 액션: 클릭 → 팝오버, 완료 / 오늘은 그만 (F2-4, F2-5)
            scheduler::register_actions(app.handle())?;
            let handle = app.handle().clone();
            app.notification().on_action(move |performed| {
                let task_id = performed
                    .notification()
                    .and_then(|n| n.extra().get(scheduler::EXTRA_TASK_ID))
                    .and_then(|v| v.as_str())
                    .map(str::to_owned);
                let state = handle.state::<AppState>();
                match (performed.action_id(), task_id) {
                    (scheduler::ACTION_COMPLETE, Some(id)) => {
                        let _ = commands::complete(&handle, &state, &id);
                    }
                    (scheduler::ACTION_SNOOZE, Some(id)) => {
                        let _ = commands::snooze(&handle, &state, &id, true);
                    }
                    (_, id) => {
                        tray::show_popover(&handle);
                        if let Some(id) = id {
                            let _ = handle.emit("ui:focus-task", id);
                        }
                    }
                }
            })?;

            scheduler::spawn(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::Focused(false) => tray::on_blur(window.app_handle()),
            // 창을 닫아도 종료하지 않는다 (F3)
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = window.hide();
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_tasks,
            commands::get_task,
            commands::create_task,
            commands::update_task,
            commands::complete_task,
            commands::reopen_task,
            commands::snooze_today,
            commands::delete_task,
            commands::clear_completed,
            commands::get_settings,
            commands::update_settings,
            commands::hide_popover,
            commands::send_test_notification,
            commands::quit_app,
        ])
        .run(tauri::generate_context!())
        .expect("error while running DailyShock");
}
