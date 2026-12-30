//! 一時フォルダの中だけで完結する `Platform`（`sandbox` feature 専用）。
//!
//! 目視確認と E2E で、core の走査・削除・復元の実際の処理を、ユーザーの
//! ファイルに触れずに動かすために使う。

use pc_cleaner_core::platform::{ElevateError, ElevateResult, Platform, PlatformError, Result};
use pc_cleaner_core::{KnownDir, Os, RestoreItemOutcome, TrashEntry};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// E2E は、テスト側（`gui/e2e/sandbox.ts`）が同じ場所にファイルを用意する。
const ROOT_NAME: &str = if cfg!(feature = "e2e") {
    "pc-cleaner-e2e"
} else {
    "pc-cleaner-sandbox"
};

/// ゴミ箱へ移した項目の、元の場所の記録。
#[derive(Serialize, Deserialize)]
struct Trashed {
    original_path: PathBuf,
    deleted_at_secs: u64,
    size: u64,
}

pub struct SandboxPlatform {
    root: PathBuf,
    os: Os,
}

impl SandboxPlatform {
    pub fn new() -> Self {
        let root = std::env::temp_dir().join(ROOT_NAME);
        if !root.exists() {
            seed(&root);
        }
        // `os.txt` で、別の OS 向けの画面とルールも確かめられる。
        let os = match fs::read_to_string(root.join("os.txt")).as_deref() {
            Ok("windows") => Os::Windows,
            Ok("macos") => Os::Macos,
            _ if cfg!(windows) => Os::Windows,
            _ => Os::Macos,
        };
        SandboxPlatform { root, os }
    }

    fn trashed_dir(&self) -> PathBuf {
        self.root.join("trashed")
    }

    fn restore_one(&self, id: &str) -> RestoreItemOutcome {
        let dir = self.trashed_dir().join(id);
        let Some(record) = read_record(&dir) else {
            return RestoreItemOutcome::NotFound;
        };
        if record.original_path.exists() {
            return RestoreItemOutcome::SkippedCollision;
        }
        match fs::rename(dir.join("item"), &record.original_path) {
            Ok(()) => {
                let _ = fs::remove_dir_all(dir);
                RestoreItemOutcome::Restored
            }
            Err(e) => RestoreItemOutcome::Failed {
                message: e.to_string(),
            },
        }
    }
}

fn read_record(dir: &Path) -> Option<Trashed> {
    serde_json::from_str(&fs::read_to_string(dir.join("record.json")).ok()?).ok()
}

impl Platform for SandboxPlatform {
    fn os(&self) -> Os {
        self.os
    }

    fn is_protected(&self, path: &Path) -> bool {
        self.os == Os::Macos
            && path
                .file_name()
                .is_some_and(|n| n.to_string_lossy().starts_with("com.apple."))
    }

    fn known_dir(&self, kind: KnownDir) -> Option<PathBuf> {
        let name = match kind {
            KnownDir::UserTemp => "temp",
            KnownDir::Cache => "caches",
            KnownDir::Logs | KnownDir::LocalAppData => "logs",
            KnownDir::RecycleBin => "recycle_bin",
            KnownDir::Downloads => "downloads",
            KnownDir::ThumbnailCache => "thumbnails",
            KnownDir::XcodeDerivedData => "derived_data",
            KnownDir::SystemTemp
            | KnownDir::WindowsUpdateCache
            | KnownDir::DeliveryOptimizationCache => return None,
        };
        Some(self.root.join(name))
    }

    fn to_trash(&self, path: &Path) -> Result<()> {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default();
        let dir = self.trashed_dir().join(now.as_nanos().to_string());
        let record = Trashed {
            original_path: path.to_path_buf(),
            deleted_at_secs: now.as_secs(),
            size: fs::symlink_metadata(path)?.len(),
        };
        fs::create_dir_all(&dir)?;
        if let Err(e) = fs::rename(path, dir.join("item")) {
            let _ = fs::remove_dir(&dir);
            return Err(PlatformError::Trash(e.to_string()));
        }
        let json = serde_json::to_string(&record).map_err(std::io::Error::from)?;
        fs::write(dir.join("record.json"), json)?;
        Ok(())
    }

    fn requires_admin(&self, path: &Path) -> bool {
        !path.starts_with(&self.root)
    }

    fn config_dir(&self) -> Option<PathBuf> {
        Some(self.root.join("config"))
    }

    fn is_elevated(&self) -> bool {
        false
    }

    fn is_file_in_use(&self, _path: &Path) -> Option<bool> {
        None
    }

    fn elevate(&self, _args: &[String]) -> ElevateResult {
        Err(ElevateError::Cancelled)
    }

    fn list_trash(&self) -> Result<Vec<TrashEntry>> {
        let Ok(children) = fs::read_dir(self.trashed_dir()) else {
            return Ok(Vec::new());
        };
        Ok(children
            .flatten()
            .filter_map(|child| {
                let record = read_record(&child.path())?;
                Some(TrashEntry {
                    id: child.file_name().to_string_lossy().into_owned(),
                    original_path: record.original_path,
                    deleted_at_secs: Some(record.deleted_at_secs),
                    size: Some(record.size),
                })
            })
            .collect())
    }

    fn restore_from_trash(&self, ids: &[String]) -> Vec<(String, RestoreItemOutcome)> {
        ids.iter()
            .map(|id| (id.clone(), self.restore_one(id)))
            .collect()
    }
}

/// 目視確認用のサンプル。中身のない（容量を実際には使わない）ファイルを作る。
fn seed(root: &Path) {
    const MB: u64 = 1024 * 1024;
    let files: &[(&str, u64, u64)] = &[
        ("caches/com.google.Chrome/data", 1834 * MB, 6),
        ("caches/com.spotify.client/data", 912 * MB, 12),
        ("caches/Homebrew/downloads", 640 * MB, 34),
        ("caches/ms-playwright/chromium", 498 * MB, 51),
        ("caches/com.microsoft.VSCode/index", 187 * MB, 0),
        ("caches/pip/http", 96 * MB, 88),
        ("caches/com.figma.Desktop/data", 71 * MB, 9),
        ("caches/typescript/5.9", 23 * MB, 41),
        ("temp/swift-generated-sources/out", 142 * MB, 15),
        ("temp/export-2f81.mov", 385 * MB, 7),
        ("temp/node-compile-cache/v26", 38 * MB, 1),
        ("temp/screenshot-buffer.tiff", 12 * MB, 20),
        ("thumbnails/thumbcache_256.db", 54 * MB, 8),
        ("derived_data/Weather-bqkz/index", 3210 * MB, 23),
        ("derived_data/Notes-fhwd/index", 1204 * MB, 70),
        ("logs/Zoom/zoom.log", 44 * MB, 220),
        ("logs/Adobe/installer.log", 18 * MB, 410),
        ("logs/sync-agent.log", 6 * MB, 2),
        ("downloads/ubuntu-26.04-desktop.iso", 5890 * MB, 190),
        ("downloads/design-review.mov", 742 * MB, 131),
        ("downloads/invoice-2026-03.pdf", MB, 245),
        ("recycle_bin/old-backup.zip", 1330 * MB, 3),
    ];
    for (path, size, age_days) in files {
        let path = root.join(path);
        let _ = path.parent().map(fs::create_dir_all);
        let Ok(file) = File::create(&path) else {
            continue;
        };
        let _ = file.set_len(*size);
        let age = Duration::from_secs(age_days * 24 * 60 * 60 + 60);
        if let Some(time) = SystemTime::now().checked_sub(age) {
            let _ = file.set_modified(time);
        }
    }
}
