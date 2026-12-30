//! 画面から呼ばれるコマンド。
//!
//! 時間のかかる処理は別スレッドで行い、画面を止めない。

use pc_cleaner_core::platform::Platform;
use pc_cleaner_core::{
    Config, DeleteProgress, ElevateError, History, RulePref, ScanProgress, audit, config, delete,
    history, restore,
};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::SystemTime;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::dto::{
    AppInfo, CleanResult, CommandError, CommandResult, ErrorCode, HistoryDto, Plans, Progress,
    RecordDto, RestoreResult, RunDto, ScanResult, Selection,
};
use crate::make_platform;
use crate::session::{self, Session};

/// 昇格して起動し直したことを示す、内部用の起動引数（A2 / Issue #41）。
const ELEVATED_ARG: &str = "--elevated";
/// 画面に出す削除ログの最大件数。
const MAX_SHOWN_RECORDS: usize = 200;

pub struct AppState {
    config: Mutex<Config>,
    session: Mutex<Session>,
    busy: AtomicBool,
}

impl AppState {
    pub fn new() -> Self {
        AppState {
            // 画面が最初に呼ぶ `get_app_info` で読み込む。
            config: Mutex::default(),
            session: Mutex::default(),
            busy: AtomicBool::new(false),
        }
    }

    fn config(&self) -> Config {
        lock(&self.config).clone()
    }

    /// 走査・削除・復元が同時に走らないようにする。
    fn begin(&self) -> CommandResult<Busy<'_>> {
        if self.busy.swap(true, Ordering::AcqRel) {
            return Err(CommandError::new(ErrorCode::Busy, "busy"));
        }
        Ok(Busy(&self.busy))
    }

    /// 設定を保存してから反映する。保存できなければ、画面と食い違わない
    /// ように何も変えない。
    fn save_config(&self, platform: &dyn Platform, new: Config) -> CommandResult<Config> {
        let path = config::config_file_path(platform)
            .ok_or_else(|| CommandError::new(ErrorCode::SaveFailed, "no config directory"))?;
        config::save(&new, &path).map_err(|e| CommandError::new(ErrorCode::SaveFailed, e))?;
        *lock(&self.config) = new.clone();
        Ok(new)
    }
}

struct Busy<'a>(&'a AtomicBool);

impl Drop for Busy<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

/// 他のスレッドが途中で落ちていても、残った値で続ける。
fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

/// `work` を別スレッドで実行する。
async fn in_background<T: Send + 'static>(
    app: AppHandle,
    work: impl FnOnce(&AppHandle, &AppState) -> CommandResult<T> + Send + 'static,
) -> CommandResult<T> {
    tauri::async_runtime::spawn_blocking(move || work(&app, &app.state::<AppState>()))
        .await
        .map_err(|e| CommandError::new(ErrorCode::Other, e))?
}

#[tauri::command]
pub fn get_app_info(state: State<AppState>) -> AppInfo {
    let platform = make_platform();
    let elevated = platform.is_elevated();
    *lock(&state.config) = config::config_file_path(platform.as_ref())
        .map(|path| config::load(&path))
        .unwrap_or_default();
    AppInfo {
        os: platform.os(),
        elevated,
        elevation_failed: !elevated && std::env::args().any(|a| a == ELEVATED_ARG),
        config: state.config(),
        config_dir: platform.config_dir(),
        version: env!("CARGO_PKG_VERSION"),
    }
}

#[tauri::command]
pub async fn scan(app: AppHandle, all: bool) -> CommandResult<ScanResult> {
    in_background(app, move |app, state| {
        let _busy = state.begin()?;
        let platform = make_platform();
        let config = state.config();
        let scanned = session::scan(platform.as_ref(), &config, all, |event| {
            let progress = match event {
                ScanProgress::RuleStarted { rule_id, .. } => Progress::Scanning {
                    rule_id: rule_id.clone(),
                    files: 0,
                },
                ScanProgress::Walking {
                    rule_id,
                    files_scanned,
                    ..
                } => Progress::Scanning {
                    rule_id: rule_id.clone(),
                    files: *files_scanned,
                },
                ScanProgress::Inspecting { .. } => Progress::Inspecting,
                _ => return,
            };
            let _ = app.emit("progress", progress);
        });
        Ok(lock(&state.session).accept(platform.as_ref(), &config, scanned))
    })
    .await
}

#[tauri::command]
pub fn set_selected(
    state: State<AppState>,
    scan_id: u64,
    indices: Vec<usize>,
    selected: bool,
) -> CommandResult<Plans> {
    let mut session = lock(&state.session);
    session.set_selected(scan_id, &indices, selected)?;
    Ok(session.plans(make_platform().as_ref(), &state.config()))
}

#[tauri::command]
pub fn reset_selection(state: State<AppState>) -> Selection {
    let config = state.config();
    let mut session = lock(&state.session);
    session.reset_selection(&config, None);
    session.selection(make_platform().as_ref(), &config)
}

#[tauri::command]
pub fn set_rule_pref(
    state: State<AppState>,
    rule_id: String,
    pref: RulePref,
) -> CommandResult<Selection> {
    let platform = make_platform();
    let mut config = state.config();
    config.rule_prefs.insert(rule_id.clone(), pref);
    let config = state.save_config(platform.as_ref(), config)?;
    let mut session = lock(&state.session);
    session.reset_selection(&config, Some(&rule_id));
    Ok(session.selection(platform.as_ref(), &config))
}

/// 設定を置き換えて保存する。走査に関わる設定を変えた場合の再走査は画面側が
/// 行う。返すのは、新しい設定のもとでの計画。
#[tauri::command]
pub fn update_config(state: State<AppState>, config: Config) -> CommandResult<Plans> {
    let platform = make_platform();
    let config = state.save_config(platform.as_ref(), config)?;
    Ok(lock(&state.session).plans(platform.as_ref(), &config))
}

#[tauri::command]
pub async fn clean(
    app: AppHandle,
    scan_id: u64,
    permanent: bool,
    confirmed_count: usize,
) -> CommandResult<CleanResult> {
    in_background(app, move |app, state| {
        let _busy = state.begin()?;
        let platform = make_platform();
        let platform = platform.as_ref();
        let config = state.config();
        let plan = lock(&state.session).take_plan(
            platform,
            &config,
            scan_id,
            permanent,
            confirmed_count,
        )?;
        let outcome = delete::execute_with_progress(platform, plan, |event| {
            if let DeleteProgress::ItemFinished { done, total, .. } = event {
                let _ = app.emit("progress", Progress::Cleaning { done, total });
            }
        });

        // 記録に失敗しても削除は済んでいるので、結果に添えて知らせるだけに
        // する（F-HIST-06 / F-AUD-06）。
        let run_id = audit::next_run_id(SystemTime::now());
        let mut warnings = Vec::new();
        if let Some(Err(e)) = history::record_outcome(platform, &outcome, run_id) {
            warnings.push(e.to_string());
        }
        if let Some(Err(e)) = audit::record_outcome(platform, &config, &outcome, run_id) {
            warnings.push(e.to_string());
        }
        Ok(CleanResult::new(&outcome, run_id, warnings))
    })
    .await
}

#[tauri::command]
pub async fn get_history(app: AppHandle) -> CommandResult<HistoryDto> {
    in_background(app, |_, _| Ok(load_history(make_platform().as_ref()))).await
}

fn load_history(platform: &dyn Platform) -> HistoryDto {
    let mut warnings = Vec::new();
    let mut load = |path: Option<std::path::PathBuf>, read: &mut dyn FnMut(&Path) -> _| {
        if let Some(path) = path
            && let Err::<(), std::io::Error>(e) = read(&path)
        {
            warnings.push(format!("{}: {e}", path.display()));
        }
    };
    let mut past = History::default();
    let mut records = Vec::new();
    load(history::history_file_path(platform), &mut |path| {
        past = history::load(path)?;
        Ok(())
    });
    load(audit::audit_file_path(platform), &mut |path| {
        records = audit::load(path)?;
        Ok(())
    });

    let in_trash = restore::correlate(&platform.list_trash().unwrap_or_default(), &records);
    HistoryDto {
        total_freed_bytes: past.total_freed_bytes(),
        run_count: past.run_count(),
        runs: past
            .recent(history::MAX_ENTRIES)
            .into_iter()
            .map(|entry| {
                // run_id が 0 の実績は、削除ログと対応づけられない古い記録。
                let restorable = match entry.run_id {
                    0 => 0,
                    id => restore::candidates_for_run(&in_trash, id).len(),
                };
                RunDto::new(entry, restorable)
            })
            .collect(),
        records: records
            .iter()
            .rev()
            .take(MAX_SHOWN_RECORDS)
            .map(RecordDto::from)
            .collect(),
        record_count: records.len(),
        warnings,
    }
}

#[tauri::command]
pub async fn restore_run(app: AppHandle, run_id: u64) -> CommandResult<RestoreResult> {
    in_background(app, move |_, state| {
        let _busy = state.begin()?;
        let platform = make_platform();
        let platform = platform.as_ref();
        let other = |e: &dyn std::fmt::Display| CommandError::new(ErrorCode::Other, e);
        let trash = platform.list_trash().map_err(|e| other(&e))?;
        let records = match audit::audit_file_path(platform) {
            Some(path) => audit::load(&path).map_err(|e| other(&e))?,
            None => Vec::new(),
        };
        let candidates: Vec<_> =
            restore::candidates_for_run(&restore::correlate(&trash, &records), run_id)
                .into_iter()
                .cloned()
                .collect();
        Ok(RestoreResult::from(&restore::restore(
            platform,
            &candidates,
        )))
    })
    .await
}

#[tauri::command]
pub async fn reveal_entry(app: AppHandle, scan_id: u64, index: usize) -> CommandResult<()> {
    in_background(app, move |_, state| {
        let path = lock(&state.session).entry(scan_id, index)?.path.clone();
        tauri_plugin_opener::reveal_item_in_dir(path)
            .map_err(|e| CommandError::new(ErrorCode::Other, e))
    })
    .await
}

/// macOS の「フルディスクアクセス」の設定画面を開く。
#[tauri::command]
pub fn open_disk_access_settings() -> CommandResult<()> {
    tauri_plugin_opener::open_url(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles",
        None::<&str>,
    )
    .map_err(|e| CommandError::new(ErrorCode::Other, e))
}

/// 管理者権限で起動し直し、このプロセスを終える（A2 / Issue #41）。
#[tauri::command]
pub fn restart_as_admin(app: AppHandle) -> CommandResult<()> {
    let args = relaunch_args(std::env::args().skip(1));
    match make_platform().elevate(&args) {
        Ok(()) => {
            app.exit(0);
            Ok(())
        }
        Err(e @ ElevateError::Cancelled) => Err(CommandError::new(ErrorCode::Cancelled, e)),
        Err(e) => Err(CommandError::new(ErrorCode::Other, e)),
    }
}

fn relaunch_args(current: impl Iterator<Item = String>) -> Vec<String> {
    current
        .filter(|a| a != ELEVATED_ARG)
        .chain([ELEVATED_ARG.to_string()])
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn relaunch_args_carry_the_marker_exactly_once() {
        let args = |list: &[&str]| relaunch_args(list.iter().map(|a| a.to_string()));
        assert_eq!(args(&[]), ["--elevated"]);
        assert_eq!(args(&["--x", "--elevated"]), ["--x", "--elevated"]);
    }

    #[test]
    fn only_one_long_operation_runs_at_a_time() {
        let state = AppState {
            config: Mutex::default(),
            session: Mutex::default(),
            busy: AtomicBool::new(false),
        };
        let first = state.begin().unwrap();
        assert_eq!(state.begin().err().unwrap().code, ErrorCode::Busy);
        drop(first);
        assert!(state.begin().is_ok());
    }
}
