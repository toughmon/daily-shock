//! 메뉴바 아이콘과 팝오버 창.

use std::sync::atomic::{AtomicI64, AtomicUsize, Ordering};

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Runtime, WebviewWindow};
use tauri_plugin_positioner::{Position, WindowExt};

pub const TRAY_ID: &str = "main";
pub const POPOVER: &str = "main";

/// 팝오버가 포커스를 잃어 숨겨진 시각(ms). 메뉴바 아이콘 클릭으로 숨겨진 직후
/// 같은 클릭이 다시 여는 것을 막는다.
static LAST_BLUR_HIDE_MS: AtomicI64 = AtomicI64::new(0);
const REOPEN_GUARD_MS: i64 = 250;

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

pub fn create<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "열기", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "설정…", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "DailyShock 종료", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &settings, &sep, &quit])?;

    TrayIconBuilder::with_id(TRAY_ID)
        .icon_templated(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .tooltip("DailyShock")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_popover(app),
            "settings" => {
                show_popover(app);
                let _ = app.emit("ui:navigate", "settings");
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            tauri_plugin_positioner::on_tray_event(tray.app_handle(), &event);
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                toggle_popover(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

/// 메뉴바 아이콘 옆 미완료 개수
/// 마지막으로 표시한 개수. 매 틱 호출되므로 바뀔 때만 메뉴바를 건드린다.
static SHOWN_COUNT: AtomicUsize = AtomicUsize::new(usize::MAX);

pub fn set_count<R: Runtime>(app: &AppHandle<R>, count: usize) {
    if SHOWN_COUNT.swap(count, Ordering::Relaxed) == count {
        return;
    }
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let title = (count > 0).then(|| count.to_string());
        let _ = tray.set_title(title);
    }
}

fn popover<R: Runtime>(app: &AppHandle<R>) -> Option<WebviewWindow<R>> {
    app.get_webview_window(POPOVER)
}

pub fn show_popover<R: Runtime>(app: &AppHandle<R>) {
    let Some(w) = popover(app) else { return };
    // 트레이 위치를 아직 모르면(트레이 클릭 전) 화면 오른쪽 위로
    if w.move_window_constrained(Position::TrayBottomCenter).is_err() {
        let _ = w.move_window(Position::TopRight);
    }
    let _ = w.show();
    let _ = w.set_focus();
    log::debug!("popover shown at {:?}", w.outer_position());
}

pub fn hide_popover<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = popover(app) {
        let _ = w.hide();
    }
}

pub fn toggle_popover<R: Runtime>(app: &AppHandle<R>) {
    let Some(w) = popover(app) else { return };
    if w.is_visible().unwrap_or(false) {
        let _ = w.hide();
    } else if now_ms() - LAST_BLUR_HIDE_MS.load(Ordering::Relaxed) > REOPEN_GUARD_MS {
        show_popover(app);
    }
}

/// 포커스를 잃으면 숨긴다 (macOS 팝오버 관례)
pub fn on_blur<R: Runtime>(app: &AppHandle<R>) {
    let Some(w) = popover(app) else { return };
    #[cfg(debug_assertions)]
    if w.is_devtools_open() {
        return;
    }
    if w.is_visible().unwrap_or(false) {
        log::debug!("popover hidden on blur");
        LAST_BLUR_HIDE_MS.store(now_ms(), Ordering::Relaxed);
        let _ = w.hide();
    }
}
