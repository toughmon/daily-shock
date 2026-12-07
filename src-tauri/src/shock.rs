//! 화면 전체 전기쇼크 오버레이 창.
//!
//! 앱 시작 때 숨긴 채로 만들어 두고, 쇼크 때만 지금 작업 중인 화면 크기로 띄운다.
//! - 클릭 통과 (setIgnoresMouseEvents) — 하던 작업을 막지 않는다
//! - 포커스를 뺏지 않는다 — tao의 show()는 makeKeyAndOrderFront라 쓰지 않고 orderFrontRegardless
//! - 메뉴바·전체 화면 앱 위 — 창 레벨을 화면보호기 수준으로, 모든 Space에 따라다니게

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const LABEL: &str = "shock";
const PLAY_EVENT: &str = "shock:play";
/// 오버레이가 shock_done을 못 부르더라도 이 시간 뒤엔 숨긴다 (효과 1.3초 + 여유)
const SAFETY_HIDE: Duration = Duration::from_millis(3000);

/// 쇼크마다 증가. 안전 타이머가 이전 쇼크의 것인지 구분한다.
static GENERATION: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShockPayload {
    pub title: String,
    pub days: i64,
    pub heat: u8,
    pub seed: u32,
}

impl ShockPayload {
    pub fn new(title: impl Into<String>, days: i64) -> Self {
        let seed = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.subsec_nanos() ^ (d.as_secs() as u32))
            .unwrap_or(7);
        Self { title: title.into(), days, heat: crate::schedule::heat(days), seed }
    }
}

pub fn create<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let w = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("shock.html".into()))
        .title("DailyShock")
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .focusable(false)
        .focused(false)
        .visible(false)
        .build()?;
    w.set_ignore_cursor_events(true)?;
    Ok(())
}

pub fn fire<R: Runtime>(app: &AppHandle<R>, payload: ShockPayload) {
    let Some(w) = app.get_webview_window(LABEL) else {
        log::warn!("shock window missing");
        return;
    };
    let _ = w.set_ignore_cursor_events(true);
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    log::info!("shock: {} ({}일째)", payload.title, payload.days);
    // 창을 화면에 올린 다음에 재생 신호를 보낸다 — 숨은 상태에서 받으면 첫 프레임이 늦어진다
    let emitter = app.clone();
    order_front(&w, move || {
        let _ = emitter.emit_to(LABEL, PLAY_EVENT, payload);
    });

    let handle = app.clone();
    let probe = w.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        log::debug!(
            "shock window: visible={:?} pos={:?} size={:?}",
            probe.is_visible(),
            probe.outer_position(),
            probe.outer_size()
        );
        tokio::time::sleep(SAFETY_HIDE - Duration::from_millis(300)).await;
        if GENERATION.load(Ordering::SeqCst) == generation {
            hide(&handle);
        }
    });
}

pub fn hide<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.hide();
    }
}

/// 지금 키보드로 작업 중인 화면(NSScreen.mainScreen)을 덮고 맨 앞에 띄운다.
/// 화면 선택·배치를 Cocoa 좌표로 직접 한다 — 배율이 다른 모니터가 섞이면 Tauri의 물리 좌표 변환이 어긋난다.
#[cfg(target_os = "macos")]
fn order_front<R: Runtime>(w: &WebviewWindow<R>, then: impl FnOnce() + Send + 'static) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSScreen, NSWindow, NSWindowCollectionBehavior};

    /// NSScreenSaverWindowLevel — 메뉴바(24)·전체 화면 앱 위
    const LEVEL: isize = 1000;

    let win = w.clone();
    let _ = w.run_on_main_thread(move || {
        let Some(mtm) = MainThreadMarker::new() else { return };
        let Ok(ptr) = win.ns_window() else { return };
        // SAFETY: ns_window()는 이 창의 살아 있는 NSWindow를 가리키고, 지금은 메인 스레드다
        let ns: &NSWindow = unsafe { &*(ptr as *const NSWindow) };
        let screen = NSScreen::mainScreen(mtm).or_else(|| NSScreen::screens(mtm).firstObject());
        if let Some(screen) = screen {
            ns.setFrame_display(screen.frame(), true);
        }
        ns.setLevel(LEVEL);
        ns.setCollectionBehavior(
            NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::Stationary
                | NSWindowCollectionBehavior::IgnoresCycle
                | NSWindowCollectionBehavior::FullScreenAuxiliary,
        );
        ns.setHasShadow(false);
        ns.orderFrontRegardless();
        then();
    });
}

#[cfg(not(target_os = "macos"))]
fn order_front<R: Runtime>(w: &WebviewWindow<R>, then: impl FnOnce() + Send + 'static) {
    let _ = w.show();
    then();
}

/// 오버레이 페이지의 진행 상황을 Rust 로그로 남긴다 (오버레이 창은 개발자 도구를 열 수 없어서)
#[tauri::command]
pub fn shock_trace(msg: String) {
    log::debug!("shock page: {msg}");
}
