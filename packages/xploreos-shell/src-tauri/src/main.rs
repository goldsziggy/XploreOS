#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use tauri::Manager;

const WAYLAND_APP_ID: &str = "xploreos-shell";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PlatformInfo {
    os: &'static str,
    arch: &'static str,
    app_id: &'static str,
    product_name: &'static str,
    version: &'static str,
    is_wayland: bool,
    agent_url: String,
}

#[tauri::command]
fn get_platform_info() -> PlatformInfo {
    PlatformInfo {
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        app_id: WAYLAND_APP_ID,
        product_name: "XploreOS Shell",
        version: env!("CARGO_PKG_VERSION"),
        is_wayland: std::env::var_os("WAYLAND_DISPLAY").is_some(),
        agent_url: std::env::var("XPLOREOS_AGENT_URL")
            .unwrap_or_else(|_| "http://127.0.0.1:4000".to_string()),
    }
}

#[cfg(target_os = "linux")]
extern "C" {
    fn g_set_prgname(prgname: *const std::ffi::c_char);
    fn g_set_application_name(application_name: *const std::ffi::c_char);
}

#[cfg(target_os = "linux")]
fn configure_linux_wayland_environment() {
    // Prefer native Wayland under Sway so `assign [app_id="xploreos-shell"]` matches reliably.
    if std::env::var_os("WAYLAND_DISPLAY").is_some() && std::env::var_os("GDK_BACKEND").is_none() {
        std::env::set_var("GDK_BACKEND", "wayland");
    }

    // GTK/GLib derives the Wayland xdg_toplevel app_id from prgname when no GtkApplication ID is set.
    // SAFETY: Static NUL-terminated UTF-8 C strings passed before starting the GTK/Tauri event loop.
    unsafe {
        g_set_prgname(c"xploreos-shell".as_ptr());
        g_set_application_name(c"XploreOS Shell".as_ptr());
    }
}

#[cfg(not(target_os = "linux"))]
fn configure_linux_wayland_environment() {}

#[cfg(target_os = "linux")]
fn configure_linux_window(window: &tauri::WebviewWindow) {
    // SAFETY: Re-assert prgname after Tauri/GTK initialization so Sway app_id stays `xploreos-shell`.
    unsafe {
        g_set_prgname(c"xploreos-shell".as_ptr());
    }
    let _ = window.set_decorations(false);
    let _ = window.set_resizable(true);
    let _ = window.set_fullscreen(true);
}

#[cfg(not(target_os = "linux"))]
fn configure_linux_window(_window: &tauri::WebviewWindow) {}

fn main() {
    configure_linux_wayland_environment();

    tauri::Builder::default()
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                configure_linux_window(&window);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_platform_info])
        .run(tauri::generate_context!())
        .expect("error while running XploreOS Shell");
}
