mod backup;
mod database;
mod icloud_sync;

use database::DatabaseState;
use serde::Deserialize;
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem, Submenu, HELP_SUBMENU_ID},
    AppHandle, Emitter, Manager, Runtime, State,
};
use tauri_plugin_global_shortcut::{Builder as ShortcutBuilder, ShortcutState};

#[cfg(target_os = "macos")]
use objc2_app_kit::{NSEvent, NSWindow};

const HELP_SHORTCUT_MENU_PREFIX: &str = "help-shortcut-";

#[cfg(target_os = "macos")]
fn install_function_key_input_forwarder() {
    use block2::RcBlock;
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSEvent, NSEventMask, NSEventModifierFlags, NSTextInputContext};
    use std::ptr::NonNull;

    const MACOS_FUNCTION_KEY_CODE: u16 = 63;

    let handler = RcBlock::new(|event_ptr: NonNull<NSEvent>| -> *mut NSEvent {
        let event = unsafe { event_ptr.as_ref() };
        let is_function_key = event.keyCode() == MACOS_FUNCTION_KEY_CODE
            || event
                .modifierFlags()
                .contains(NSEventModifierFlags::Function);

        if is_function_key {
            if let Some(main_thread) = MainThreadMarker::new() {
                if let Some(input_context) = NSTextInputContext::currentInputContext(main_thread) {
                    if input_context.handleEvent(event) {
                        return std::ptr::null_mut();
                    }
                }
            }
        }

        event_ptr.as_ptr()
    });

    let monitor = unsafe {
        NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::FlagsChanged, &handler)
    };

    if let Some(monitor) = monitor {
        // AppKit owns the monitor for the lifetime of the application. Keeping
        // this token alive also lets the handler continue receiving Fn changes.
        std::mem::forget(monitor);
    } else {
        log::warn!("failed to install the macOS Fn input-method event forwarder");
    }
}

/// A clickable control the drag region must leave alone, in points measured from
/// the window's top-left corner.
#[derive(Clone, Copy, Debug, Deserialize)]
struct NativeDragExclusion {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

impl NativeDragExclusion {
    fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.x && x < self.x + self.width && y >= self.y && y < self.y + self.height
    }
}

/// Window-drag region reported by the web view, in points measured from the
/// window's top-left corner, minus the interactive controls it covers.
#[derive(Clone, Debug)]
struct NativeDragRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    exclusions: Vec<NativeDragExclusion>,
}

impl NativeDragRect {
    fn contains(&self, x: f64, y: f64) -> bool {
        let inside =
            x >= self.x && x < self.x + self.width && y >= self.y && y < self.y + self.height;
        inside
            && !self
                .exclusions
                .iter()
                .any(|excluded| excluded.contains(x, y))
    }
}

#[derive(Default)]
struct NativeDragState {
    rect: Mutex<Option<NativeDragRect>>,
}

#[tauri::command]
fn set_native_drag_region(
    state: State<'_, NativeDragState>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    exclusions: Vec<NativeDragExclusion>,
) {
    *state.rect.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) =
        Some(NativeDragRect {
            x,
            y,
            width,
            height,
            exclusions,
        });
}

// AppKit expects a window drag to start by handing the original mouse-down event to
// the window server. Tauri's `data-tauri-drag-region` instead asks for the drag over
// IPC, by which time that event may already have been dispatched; the drag then fails
// to start, which is what happens with the trackpad's three-finger drag.
#[cfg(target_os = "macos")]
fn install_native_window_drag<R: Runtime>(app: &AppHandle<R>) {
    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2_app_kit::{NSEventMask, NSEventType};
    use std::ptr::NonNull;

    let Some(main_window) = app.get_webview_window("main") else {
        return;
    };
    let Ok(raw_window) = main_window.ns_window() else {
        return;
    };
    let Some(window) = (unsafe { Retained::retain(raw_window.cast::<NSWindow>()) }) else {
        return;
    };
    let app = app.clone();

    let handler = RcBlock::new(move |event_ptr: NonNull<NSEvent>| -> *mut NSEvent {
        let event = unsafe { event_ptr.as_ref() };
        if event.r#type() == NSEventType::LeftMouseDown
            && handles_native_window_drag(&window, event, &app)
        {
            return std::ptr::null_mut();
        }
        event_ptr.as_ptr()
    });

    let monitor = unsafe {
        NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::LeftMouseDown, &handler)
    };

    if let Some(monitor) = monitor {
        // AppKit owns the monitor for the lifetime of the application.
        std::mem::forget(monitor);
    } else {
        log::warn!("failed to install the macOS native window drag monitor");
    }
}

#[cfg(target_os = "macos")]
fn handles_native_window_drag<R: Runtime>(
    window: &NSWindow,
    event: &NSEvent,
    app: &AppHandle<R>,
) -> bool {
    use objc2::MainThreadMarker;
    use objc2_app_kit::NSApplication;

    // Double-clicks keep going to Tauri's script, which zooms on mouse-up like a native title bar.
    if event.clickCount() >= 2 {
        return false;
    }
    let Some(state) = app.try_state::<NativeDragState>() else {
        return false;
    };
    let rect = state
        .rect
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone();
    let Some(rect) = rect else {
        return false;
    };
    let Some(main_thread) = MainThreadMarker::new() else {
        return false;
    };
    let Some(event_window) = event.window(main_thread) else {
        return false;
    };
    if !std::ptr::eq(&*event_window, window) {
        return false;
    }

    let location = event.locationInWindow();
    let y_from_top = window.frame().size.height - location.y;
    if !rect.contains(location.x, y_from_top) {
        return false;
    }

    // The traffic lights overlap the region but are not web content; leave them to AppKit.
    let Some(content_view) = window.contentView() else {
        return false;
    };
    let frame_view = unsafe { content_view.superview() };
    let lands_on_web_content = frame_view
        .and_then(|frame_view| frame_view.hitTest(location))
        .is_some_and(|hit| {
            std::ptr::eq(&*hit, &*content_view) || hit.isDescendantOf(&content_view)
        });
    if !lands_on_web_content {
        return false;
    }

    // A swallowed mouse-down never reaches -sendEvent:, which is what would otherwise
    // bring an inactive window to the front.
    if !window.isKeyWindow() {
        window.makeKeyAndOrderFront(None);
        #[allow(deprecated)]
        NSApplication::sharedApplication(main_thread).activateIgnoringOtherApps(true);
    }
    window.performWindowDragWithEvent(event);
    true
}

#[derive(Clone, Debug, Deserialize)]
struct ShortcutDefinition {
    id: String,
    label: String,
    display: String,
    accelerator: Option<String>,
}

fn shortcut_catalog() -> Vec<ShortcutDefinition> {
    serde_json::from_str(include_str!("../../src/data/shortcuts.json"))
        .expect("embedded shortcut catalog must be valid JSON")
}

fn show_main_window<R: Runtime>(app: &AppHandle<R>, event: &str) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
    let _ = window.emit(event, ());
}

fn toggle_quick_capture<R: Runtime>(app: &AppHandle<R>) {
    let Some(window) = app.get_webview_window("quick-capture") else {
        return;
    };
    if window.is_visible().unwrap_or(false) {
        let _ = window.hide();
    } else {
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("quick-capture-shown", ());
    }
}

fn build_app_menu<R: Runtime>(
    app: &AppHandle<R>,
    shortcuts: &[ShortcutDefinition],
) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;
    let help_item = menu.get(HELP_SUBMENU_ID).ok_or_else(|| {
        std::io::Error::new(std::io::ErrorKind::NotFound, "default Help menu is missing")
    })?;
    let help_menu = help_item.as_submenu().ok_or_else(|| {
        std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "Help menu is not a submenu",
        )
    })?;

    let shortcut_menu = Submenu::with_id(app, "help-shortcuts", "键盘快捷键", true)?;
    for shortcut in shortcuts {
        let menu_id = format!("{HELP_SHORTCUT_MENU_PREFIX}{}", shortcut.id);
        let title = format!("{}    {}", shortcut.label, shortcut.display);
        let actionable = matches!(shortcut.id.as_str(), "quick-capture" | "search");
        let item = MenuItem::with_id(app, menu_id, title, actionable, None::<&str>)?;
        shortcut_menu.append(&item)?;
    }

    help_menu.append(&shortcut_menu)?;

    Ok(menu)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shortcuts = shortcut_catalog();
    let quick_capture_accelerator = shortcuts
        .iter()
        .find(|shortcut| shortcut.id == "quick-capture")
        .and_then(|shortcut| shortcut.accelerator.as_deref())
        .expect("quick capture shortcut must define an accelerator");

    let shortcut_plugin = ShortcutBuilder::new()
        .with_shortcut(quick_capture_accelerator)
        .expect("parse global shortcut")
        .with_handler(|app, _shortcut, event| {
            if event.state() != ShortcutState::Pressed {
                return;
            }
            toggle_quick_capture(app);
        })
        .build();
    let menu_shortcuts = shortcuts.clone();

    let app = tauri::Builder::default()
        .plugin(shortcut_plugin)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .menu(move |app| build_app_menu(app, &menu_shortcuts))
        .on_menu_event(|app, event| match event.id().as_ref() {
            "help-shortcut-quick-capture" => toggle_quick_capture(app),
            "help-shortcut-search" => show_main_window(app, "open-search"),
            _ => {}
        })
        .setup(|app| {
            #[cfg(target_os = "macos")]
            install_function_key_input_forwarder();

            app.manage(NativeDragState::default());
            #[cfg(target_os = "macos")]
            install_native_window_drag(app.handle());

            let database_path = app.path().app_data_dir()?.join("zhaoxi.sqlite3");
            database::initialize(&database_path).map_err(std::io::Error::other)?;
            app.manage(DatabaseState::new(database_path));

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            backup::export_backup_file,
            backup::pick_backup_file,
            backup::save_protection_backup,
            icloud_sync::load_icloud_sync_context,
            icloud_sync::write_icloud_sync_file,
            icloud_sync::write_icloud_sync_state,
            database::get_database_status,
            database::load_planner_data,
            database::save_planner_data,
            database::migrate_legacy_data,
            database::quick_capture_add_task,
            set_native_drag_region,
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application");

    app.run(|app_handle, event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = event {
            show_main_window(app_handle, "app-reopened");
        }
    });
}

#[cfg(test)]
mod tests {
    use super::shortcut_catalog;
    use std::collections::HashSet;

    #[test]
    fn shortcut_catalog_is_complete_and_has_unique_ids() {
        let shortcuts = shortcut_catalog();
        let ids = shortcuts
            .iter()
            .map(|shortcut| shortcut.id.as_str())
            .collect::<HashSet<_>>();

        assert_eq!(shortcuts.len(), 8);
        assert_eq!(ids.len(), shortcuts.len());
        assert!(shortcuts.iter().any(|shortcut| {
            shortcut.id == "quick-capture"
                && shortcut.accelerator.as_deref() == Some("Option+Shift+N")
        }));
    }

    #[test]
    fn native_drag_region_covers_the_sidebar_but_not_its_controls() {
        let region = super::NativeDragRect {
            x: 0.0,
            y: 0.0,
            width: 260.0,
            height: 700.0,
            exclusions: vec![
                // A nav item and the settings button.
                super::NativeDragExclusion {
                    x: 16.0,
                    y: 96.0,
                    width: 228.0,
                    height: 52.0,
                },
                super::NativeDragExclusion {
                    x: 16.0,
                    y: 620.0,
                    width: 228.0,
                    height: 52.0,
                },
            ],
        };

        assert!(region.contains(40.0, 20.0), "the title strip stays draggable");
        assert!(region.contains(40.0, 350.0), "blank sidebar stays draggable");
        assert!(region.contains(0.0, 0.0));
        assert!(
            !region.contains(260.0, 20.0),
            "the right edge stays exclusive"
        );
        assert!(!region.contains(40.0, 100.0), "a nav item is excluded");
        assert!(!region.contains(40.0, 640.0), "the settings item is excluded");
    }
}
