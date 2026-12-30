#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![deny(unsafe_code)]

//! pc-cleaner の GUI（Tauri）。
//!
//! 判定・削除のロジックは `pc-cleaner-core` にあり、ここは画面との受け渡し
//! だけを行う（F-GUI-07 / NF-MNT-01）。

mod commands;
mod dto;
#[cfg(feature = "sandbox")]
mod sandbox;
mod session;

use pc_cleaner_core::platform::Platform;

// e2e feature は任意のスクリプトを実行できる WebDriver サーバーを組み込む
// ため、配布するビルドに混ざらないようにする。
#[cfg(all(feature = "e2e", not(debug_assertions)))]
compile_error!("the `e2e` feature is for debug builds only");

/// この起動で使う `Platform`。`sandbox` feature のビルドでは、実行時の条件に
/// よらず必ずサンドボックスになる（実ファイルに触れる経路を残さない）。
fn make_platform() -> Box<dyn Platform> {
    #[cfg(feature = "sandbox")]
    return Box::new(sandbox::SandboxPlatform::new());
    #[cfg(not(feature = "sandbox"))]
    return pc_cleaner_core::platform::current();
}

fn main() {
    let builder = tauri::Builder::default();

    #[cfg(feature = "e2e")]
    let builder = builder
        .plugin(tauri_plugin_wdio::init())
        .plugin(tauri_plugin_wdio_webdriver::init());

    builder
        .manage(commands::AppState::new())
        .invoke_handler(tauri::generate_handler![
            commands::get_app_info,
            commands::scan,
            commands::set_selected,
            commands::reset_selection,
            commands::set_rule_pref,
            commands::update_config,
            commands::clean,
            commands::get_history,
            commands::restore_run,
            commands::reveal_entry,
            commands::open_disk_access_settings,
            commands::restart_as_admin,
        ])
        .setup(|_app| {
            // 他のウィンドウに隠れると WebKit が描画を止め、結果が画面の状態に
            // 左右されてしまう。
            #[cfg(feature = "e2e")]
            {
                use tauri::Manager;
                for window in _app.webview_windows().values() {
                    window.set_always_on_top(true)?;
                    window.set_visible_on_all_workspaces(true)?;
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to start the application");
}
