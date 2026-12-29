#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use plumi_core::{Result, commands::Engine, models::Action, settings, system, utils::err};
use serde_json::{Value, json};
use std::sync::Arc;
use tauri::{
    AppHandle, Emitter, Manager, State,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_updater::UpdaterExt;

fn show(app: &AppHandle, action: &str) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        if !action.is_empty() {
            let _ = w.emit("plumi", json!({"event":"navigate","action":action}));
        }
    }
}
fn shortcut(args: &[String]) -> String {
    args.iter()
        .filter_map(|s| s.strip_prefix("--game="))
        .find(|s| {
            s.len() < 260
                && s.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_.:!".contains(&b))
        })
        .map(|id| format!("game/{id}"))
        .unwrap_or_default()
}
#[tauri::command]
async fn dispatch(engine: State<'_, Arc<Engine>>, request: Action) -> Result<Value> {
    engine.inner().clone().run(request).await
}
#[tauri::command]
async fn desktop(app: AppHandle, action: String, value: Option<String>) -> Result<Value> {
    let w = app.get_webview_window("main").ok_or("Window not found")?;
    let enabled = app.config().plugins.0.contains_key("updater");
    match action.as_str() {
        "config" => {
            return Ok(
                json!({"autostart":app.autolaunch().is_enabled().unwrap_or(false),"updates":enabled,"shortcut":shortcut(&std::env::args().collect::<Vec<_>>()),"version":app.package_info().version.to_string()}),
            );
        }
        "minimize" => w.minimize().map_err(err)?,
        "maximize" => {
            if w.is_maximized().map_err(err)? {
                w.unmaximize().map_err(err)?
            } else {
                w.maximize().map_err(err)?
            }
        }
        "hide" => w.hide().map_err(err)?,
        "exit" => app.exit(0),
        "autostart" => {
            if value.as_deref() == Some("true") {
                app.autolaunch().enable().map_err(err)?
            } else {
                app.autolaunch().disable().map_err(err)?
            }
        }
        "notify" => {
            app.notification()
                .builder()
                .title("Plumi")
                .body(
                    value
                        .unwrap_or_default()
                        .chars()
                        .take(180)
                        .collect::<String>(),
                )
                .show()
                .map_err(err)?;
        }
        "update" if enabled => {
            if let Some(update) = app.updater().map_err(err)?.check().await.map_err(err)? {
                if system::confirm(
                    "Plumi",
                    &format!("Install the signed update to {}?", update.version),
                ) {
                    update
                        .download_and_install(|_, _| {}, || {})
                        .await
                        .map_err(err)?;
                    app.restart();
                }
                return Ok(json!(true));
            }
            return Ok(json!(false));
        }
        _ => return Err("Unsupported desktop action".into()),
    }
    Ok(Value::Null)
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            show(app, &shortcut(&args))
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        & !tauri_plugin_window_state::StateFlags::VISIBLE
                        & !tauri_plugin_window_state::StateFlags::DECORATIONS,
                )
                .build(),
        )
        .setup(|app| {
            if app.config().plugins.0.contains_key("updater") {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            let handle = app.handle().clone();
            let engine = Engine::new(
                app.path().app_local_data_dir()?,
                Arc::new(move |v| {
                    let _ = handle.emit("plumi", v);
                }),
            )
            .map_err(std::io::Error::other)?;
            let prefs = engine
                .db()
                .and_then(|db| settings::prefs(&db))
                .map_err(std::io::Error::other)?;
            app.manage(engine);
            let open = MenuItem::with_id(app, "open", "Open Plumi", true, None::<&str>)?;
            let recent = MenuItem::with_id(app, "recent", "Recently Played", true, None::<&str>)?;
            let settings = MenuItem::with_id(app, "settings", "Settings", true, None::<&str>)?;
            let exit = MenuItem::with_id(app, "exit", "Exit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &recent, &settings, &exit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().ok_or("Missing icon")?.clone())
                .tooltip("Plumi")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "exit" => show(app, "exit"),
                    "open" => show(app, ""),
                    id => show(app, id),
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show(tray.app_handle(), "")
                    }
                })
                .build(app)?;
            let w = app.get_webview_window("main").ok_or("Missing window")?;
            if prefs["startTray"] != true
                || !shortcut(&std::env::args().collect::<Vec<_>>()).is_empty()
            {
                w.show()?;
                if prefs["startMinimized"] == true {
                    w.minimize()?
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.emit("plumi", json!({"event":"navigate","action":"close"}));
            }
        })
        .invoke_handler(tauri::generate_handler![dispatch, desktop])
        .run(tauri::generate_context!())
        .expect("Plumi failed to start")
}
