mod backup;
mod database;
mod icloud_sync;

use database::DatabaseState;
use serde::Deserialize;
use tauri::{
    menu::{Menu, MenuItem, Submenu, HELP_SUBMENU_ID},
    AppHandle, Emitter, Manager, Runtime,
};
use tauri_plugin_global_shortcut::{Builder as ShortcutBuilder, ShortcutState};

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

        assert_eq!(shortcuts.len(), 5);
        assert_eq!(ids.len(), shortcuts.len());
        assert!(shortcuts.iter().any(|shortcut| {
            shortcut.id == "quick-capture"
                && shortcut.accelerator.as_deref() == Some("Option+Shift+N")
        }));
    }
}
