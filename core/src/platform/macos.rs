//! macOS 向け [`Platform`](super::Platform) 実装（B1 / Issue #44）。
//!
//! 触れるのはログイン中のユーザー自身の領域だけで、管理者権限が要る場所は
//! 対象にしない。ゴミ箱への移動と復元は `NSFileManager` に任せる。
//!
//! `trash` クレートを使わないのは、既定の方式が Finder の操作許可を求める
//! ダイアログを出すことと、macOS では一覧・復元に対応していないため。

#[cfg(target_os = "macos")]
pub(super) use imp::*;

#[cfg(target_os = "macos")]
mod imp {
    use crate::platform::{
        ElevateError, ElevateResult, KnownDir, Os, Platform, PlatformError, RestoreItemOutcome,
        Result, TrashEntry,
    };
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    use serde::{Deserialize, Serialize};
    use std::fs::{self, OpenOptions};
    use std::io::Write;
    use std::os::unix::fs::MetadataExt;
    use std::path::{Path, PathBuf};
    use std::time::SystemTime;

    /// GUI の bundle identifier（`gui/src-tauri/tauri.conf.json` と揃える）。
    /// 実行中の自分自身のキャッシュを候補にしないために使う。
    const APP_IDENTIFIER: &str = "io.github.sugiyan97.pc-cleaner";

    /// `com.apple.` で始まらないが、macOS 自身が管理しているキャッシュ・一時
    /// ファイルの名前。
    const SYSTEM_NAMES: &[&str] = &[
        "AMSDataMigratorTool",
        "Animoji",
        "CloudKit",
        "FamilyCircle",
        "GameKit",
        "GeoServices",
        "Metadata",
        "PassKit",
        "TemporaryItems",
        "askpermissiond",
        "familycircled",
        "knowledge-agent",
    ];

    /// Finder がひとかたまりのファイルとして見せるフォルダの拡張子。中身を
    /// ばらばらに消すと壊れるため、内側のファイルは候補にしない。
    const PACKAGE_EXTENSIONS: &[&str] = &[
        "app",
        "appex",
        "bundle",
        "framework",
        "imovielibrary",
        "key",
        "kext",
        "logicx",
        "musiclibrary",
        "numbers",
        "pages",
        "photoslibrary",
        "pkg",
        "plugin",
        "rtfd",
        "xcarchive",
        "xcodeproj",
        "xcworkspace",
    ];

    /// どこへ移したかの記録。macOS はゴミ箱の項目の元の場所を取り出す方法を
    /// 公開していないため、復元できるように自分で残す。
    const TRASH_INDEX_FILE_NAME: &str = "trash_index.jsonl";

    #[derive(Debug, Clone, Serialize, Deserialize)]
    struct TrashRecord {
        trashed_path: PathBuf,
        original_path: PathBuf,
        deleted_at_secs: u64,
        size: u64,
        /// ゴミ箱が空にされた後、同じ名前の別のファイルが捨てられても取り違え
        /// ないための目印。
        inode: u64,
    }

    impl TrashRecord {
        /// 記録した項目が、今も同じ場所にあるか。
        fn is_in_trash(&self) -> bool {
            fs::symlink_metadata(&self.trashed_path).is_ok_and(|m| m.ino() == self.inode)
        }
    }

    pub(in crate::platform) struct MacosPlatform {
        home: Option<PathBuf>,
        temp: Option<PathBuf>,
    }

    pub(in crate::platform) use self::MacosPlatform as PlatformImpl;

    impl MacosPlatform {
        pub(in crate::platform) fn new() -> Self {
            MacosPlatform {
                home: std::env::var_os("HOME")
                    .map(PathBuf::from)
                    .filter(|p| p.is_absolute() && p.parent().is_some()),
                temp: Some(std::env::temp_dir()).filter(|p| is_user_temp(p)),
            }
        }

        fn library(&self, rest: &str) -> Option<PathBuf> {
            self.home.as_ref().map(|h| h.join("Library").join(rest))
        }

        fn trash_index_path(&self) -> Option<PathBuf> {
            self.config_dir().map(|d| d.join(TRASH_INDEX_FILE_NAME))
        }

        fn load_trash_index(&self) -> Vec<TrashRecord> {
            self.trash_index_path()
                .and_then(|path| fs::read_to_string(path).ok())
                .unwrap_or_default()
                .lines()
                .filter_map(|line| serde_json::from_str(line).ok())
                .collect()
        }

        fn append_trash_index(&self, record: &TrashRecord) -> std::io::Result<()> {
            let Some(path) = self.trash_index_path() else {
                return Ok(());
            };
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent)?;
            }
            let line = serde_json::to_string(record)?;
            let mut file = OpenOptions::new().create(true).append(true).open(path)?;
            writeln!(file, "{line}")
        }

        /// もうゴミ箱に無い項目の記録を捨てる。失敗しても次の機会に片付く。
        fn prune_trash_index(&self, records: &[TrashRecord]) {
            let Some(path) = self.trash_index_path() else {
                return;
            };
            let lines: String = records
                .iter()
                .filter_map(|r| serde_json::to_string(r).ok())
                .map(|line| line + "\n")
                .collect();
            let _ = fs::write(path, lines);
        }

        fn restore_one(&self, record: &TrashRecord) -> RestoreItemOutcome {
            if !record.is_in_trash() {
                return RestoreItemOutcome::NotFound;
            }
            if fs::symlink_metadata(&record.original_path).is_ok() {
                return RestoreItemOutcome::SkippedCollision;
            }
            let moved = (|| {
                if let Some(parent) = record.original_path.parent() {
                    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                }
                let from = file_url(&record.trashed_path)?;
                let to = file_url(&record.original_path)?;
                // 移動先が既にあると失敗する（上書きしない）。確認から移動までの
                // 間に作られた場合も既存のファイルは壊れない。
                NSFileManager::defaultManager()
                    .moveItemAtURL_toURL_error(&from, &to)
                    .map_err(|e| e.localizedDescription().to_string())
            })();
            match moved {
                Ok(()) => RestoreItemOutcome::Restored,
                Err(message) => RestoreItemOutcome::Failed { message },
            }
        }
    }

    /// ユーザーごとに分かれた一時領域か。`TMPDIR` が書き換えられていて、共有の
    /// `/tmp` やホームを指している場合に、その中身を候補にしないための確認。
    fn is_user_temp(path: &Path) -> bool {
        ["/var/folders", "/private/var/folders"]
            .iter()
            .any(|root| path.starts_with(root) && path != Path::new(root))
    }

    fn file_url(path: &Path) -> std::result::Result<objc2::rc::Retained<NSURL>, String> {
        let path = path
            .to_str()
            .ok_or("ファイル名に扱えない文字が含まれているため処理できませんでした。")?;
        Ok(NSURL::fileURLWithPath(&NSString::from_str(path)))
    }

    fn size_of(path: &Path) -> u64 {
        let Ok(metadata) = fs::symlink_metadata(path) else {
            return 0;
        };
        if !metadata.is_dir() {
            return metadata.len();
        }
        fs::read_dir(path)
            .map(|children| children.flatten().map(|c| size_of(&c.path())).sum())
            .unwrap_or(0)
    }

    impl Platform for MacosPlatform {
        fn os(&self) -> Os {
            Os::Macos
        }

        fn is_protected(&self, path: &Path) -> bool {
            let is_finder_file = path
                .file_name()
                .is_some_and(|n| n == ".DS_Store" || n == ".localized");
            if is_finder_file {
                return true;
            }

            let is_inside_package = path.ancestors().skip(1).any(|dir| {
                dir.extension()
                    .and_then(|e| e.to_str())
                    .is_some_and(|e| PACKAGE_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
            });
            if is_inside_package && !path.starts_with(self.library("").unwrap_or_default()) {
                return true;
            }

            [KnownDir::Cache, KnownDir::UserTemp, KnownDir::Logs]
                .into_iter()
                .filter_map(|kind| self.known_dir(kind))
                .filter_map(|base| path.strip_prefix(base).ok()?.components().next())
                .any(|first| {
                    let name = first.as_os_str().to_string_lossy();
                    name.starts_with("com.apple.")
                        || name == APP_IDENTIFIER
                        || SYSTEM_NAMES.contains(&name.as_ref())
                })
        }

        fn known_dir(&self, kind: KnownDir) -> Option<PathBuf> {
            match kind {
                KnownDir::UserTemp => self.temp.clone(),
                KnownDir::Cache => self.library("Caches"),
                KnownDir::Logs => self.library("Logs"),
                KnownDir::LocalAppData => self.library("Application Support"),
                KnownDir::XcodeDerivedData => self.library("Developer/Xcode/DerivedData"),
                KnownDir::RecycleBin => self.home.as_ref().map(|h| h.join(".Trash")),
                KnownDir::Downloads => self.home.as_ref().map(|h| h.join("Downloads")),
                KnownDir::SystemTemp
                | KnownDir::ThumbnailCache
                | KnownDir::WindowsUpdateCache
                | KnownDir::DeliveryOptimizationCache => None,
            }
        }

        fn to_trash(&self, path: &Path) -> Result<()> {
            // 移した後では元のパスから調べられないため、先に控えておく。
            let size = size_of(path);
            let inode = fs::symlink_metadata(path)?.ino();

            let url = file_url(path).map_err(PlatformError::Trash)?;
            let mut trashed = None;
            NSFileManager::defaultManager()
                .trashItemAtURL_resultingItemURL_error(&url, Some(&mut trashed))
                .map_err(|e| PlatformError::Trash(e.localizedDescription().to_string()))?;

            if let Some(trashed_path) = trashed.and_then(|url| url.path()) {
                // 記録に失敗しても、ゴミ箱への移動自体は済んでいる。アプリからの
                // 復元ができなくなるだけなので、削除の失敗としては扱わない。
                let _ = self.append_trash_index(&TrashRecord {
                    trashed_path: PathBuf::from(trashed_path.to_string()),
                    original_path: path.to_path_buf(),
                    deleted_at_secs: SystemTime::now()
                        .duration_since(SystemTime::UNIX_EPOCH)
                        .map(|d| d.as_secs())
                        .unwrap_or(0),
                    size,
                    inode,
                });
            }
            Ok(())
        }

        /// 自分の領域（ホームと、ユーザーごとの一時領域）以外はすべて、触れては
        /// ならない場所として扱う。
        fn requires_admin(&self, path: &Path) -> bool {
            ![&self.home, &self.temp]
                .into_iter()
                .flatten()
                .any(|root| path.starts_with(root))
        }

        fn config_dir(&self) -> Option<PathBuf> {
            self.library("Application Support/pc-cleaner")
        }

        fn is_elevated(&self) -> bool {
            false
        }

        /// macOS では、使用中のファイルも書き込み用に開ける。既定の実装は常に
        /// 「使用中でない」と答えてしまうため、判定できないものとして扱い、
        /// 経過日数による判断に任せる（NF-SAF-01）。
        fn is_file_in_use(&self, _path: &Path) -> Option<bool> {
            None
        }

        fn elevate(&self, _args: &[String]) -> ElevateResult {
            Err(ElevateError::Unsupported)
        }

        /// このアプリがゴミ箱へ移した項目だけを返す（他のアプリが捨てた項目は、
        /// 元の場所が分からず復元できない）。
        fn list_trash(&self) -> Result<Vec<TrashEntry>> {
            let mut records = self.load_trash_index();
            let recorded = records.len();
            records.retain(TrashRecord::is_in_trash);
            if records.len() != recorded {
                self.prune_trash_index(&records);
            }
            Ok(records
                .into_iter()
                .map(|r| TrashEntry {
                    id: r.trashed_path.to_string_lossy().into_owned(),
                    original_path: r.original_path,
                    deleted_at_secs: Some(r.deleted_at_secs),
                    size: Some(r.size),
                })
                .collect())
        }

        fn restore_from_trash(&self, ids: &[String]) -> Vec<(String, RestoreItemOutcome)> {
            let records = self.load_trash_index();
            ids.iter()
                .map(|id| {
                    let outcome = records
                        .iter()
                        .rev()
                        .find(|r| r.trashed_path.to_string_lossy() == *id)
                        .map_or(RestoreItemOutcome::NotFound, |r| self.restore_one(r));
                    (id.clone(), outcome)
                })
                .collect()
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        fn platform(home: &Path) -> MacosPlatform {
            MacosPlatform {
                home: Some(home.to_path_buf()),
                temp: Some(PathBuf::from("/var/folders/ab/cd/T")),
            }
        }

        #[test]
        fn resolves_user_directories() {
            let p = platform(Path::new("/Users/me"));
            assert_eq!(
                p.known_dir(KnownDir::Cache),
                Some("/Users/me/Library/Caches".into())
            );
            assert_eq!(
                p.known_dir(KnownDir::Logs),
                Some("/Users/me/Library/Logs".into())
            );
            assert_eq!(p.known_dir(KnownDir::SystemTemp), None);
        }

        #[test]
        fn only_a_per_user_temp_directory_is_accepted() {
            assert!(is_user_temp(Path::new("/var/folders/ab/cd/T/")));
            for path in ["/tmp", "/Users/me", "/", "/var/folders", "/var/foldersX/a"] {
                assert!(!is_user_temp(Path::new(path)), "{path}");
            }
        }

        #[test]
        fn everything_outside_the_users_own_area_is_off_limits() {
            let p = platform(Path::new("/Users/me"));
            assert!(!p.requires_admin(Path::new("/Users/me/Library/Caches/x")));
            assert!(!p.requires_admin(Path::new("/var/folders/ab/cd/T/x")));
            for path in [
                "/Library/Caches/x",
                "/System/x",
                "/Users/other/x",
                "/Users/me2/x",
            ] {
                assert!(p.requires_admin(Path::new(path)), "{path}");
            }
        }

        #[test]
        fn protects_what_belongs_to_macos() {
            let p = platform(Path::new("/Users/me"));
            for path in [
                "/Users/me/Library/Caches/com.apple.Safari",
                "/Users/me/Library/Caches/CloudKit",
                "/Users/me/Library/Caches/io.github.sugiyan97.pc-cleaner",
                "/Users/me/Library/Logs/com.apple.x/y.log",
                "/var/folders/ab/cd/T/com.apple.launchd",
                "/Users/me/.Trash/.DS_Store",
                "/Users/me/Downloads/Old.app/Contents/Info.plist",
            ] {
                assert!(p.is_protected(Path::new(path)), "{path}");
            }
            for path in [
                "/Users/me/Library/Caches/com.google.Chrome",
                "/Users/me/Library/Caches/Homebrew",
                "/Users/me/Downloads/report.pdf",
                "/Users/me/.Trash/Old.app",
            ] {
                assert!(!p.is_protected(Path::new(path)), "{path}");
            }
        }

        #[test]
        fn use_of_a_file_is_reported_as_unknown() {
            let file = tempfile::NamedTempFile::new().unwrap();
            assert_eq!(MacosPlatform::new().is_file_in_use(file.path()), None);
        }

        /// 項目を「ゴミ箱」役のフォルダへ移して記録し、復元まで確かめる。
        #[test]
        fn restores_a_recorded_item_without_overwriting() {
            let home = tempfile::tempdir().unwrap();
            let p = platform(home.path());
            let trash = home.path().join(".Trash");
            fs::create_dir_all(&trash).unwrap();
            let original = home.path().join("gone/a.txt");
            let trashed = trash.join("a.txt");
            let record = || {
                fs::write(&trashed, "data").unwrap();
                p.append_trash_index(&TrashRecord {
                    trashed_path: trashed.clone(),
                    original_path: original.clone(),
                    deleted_at_secs: 1,
                    size: 4,
                    inode: fs::symlink_metadata(&trashed).unwrap().ino(),
                })
                .unwrap();
                p.list_trash().unwrap()[0].id.clone()
            };

            let id = record();
            let restored = p.restore_from_trash(std::slice::from_ref(&id));
            assert_eq!(restored, [(id.clone(), RestoreItemOutcome::Restored)]);
            assert_eq!(fs::read_to_string(&original).unwrap(), "data");
            assert!(p.list_trash().unwrap().is_empty());

            fs::write(&original, "newer").unwrap();
            let id = record();
            let restored = p.restore_from_trash(&[id]);
            assert_eq!(restored[0].1, RestoreItemOutcome::SkippedCollision);
            assert_eq!(fs::read_to_string(&original).unwrap(), "newer");
        }

        #[test]
        fn does_not_confuse_a_different_file_with_the_same_name() {
            let home = tempfile::tempdir().unwrap();
            let p = platform(home.path());
            let trashed = home.path().join("a.txt");
            fs::write(&trashed, "someone else's").unwrap();
            p.append_trash_index(&TrashRecord {
                trashed_path: trashed.clone(),
                original_path: home.path().join("b.txt"),
                deleted_at_secs: 1,
                size: 4,
                inode: fs::symlink_metadata(&trashed).unwrap().ino() + 1,
            })
            .unwrap();
            let restored = p.restore_from_trash(&[trashed.to_string_lossy().into_owned()]);
            assert_eq!(restored[0].1, RestoreItemOutcome::NotFound);
            assert!(trashed.exists());
        }

        /// 実際のゴミ箱を使うため、明示的に頼んだときだけ動かす
        /// （`cargo test -- --ignored`）。作った一時ファイルは元に戻して消す。
        #[test]
        #[ignore = "uses the real Trash"]
        fn round_trips_through_the_real_trash() {
            let home = tempfile::tempdir().unwrap();
            let p = platform(home.path());
            let target = home.path().join("target.txt");
            let file = home.path().join("pc-cleaner-test.txt");
            let link = home.path().join("pc-cleaner-link");
            fs::write(&target, "keep").unwrap();
            fs::write(&file, "data").unwrap();
            std::os::unix::fs::symlink(&target, &link).unwrap();

            for path in [&file, &link] {
                p.to_trash(path).unwrap();
                assert!(fs::symlink_metadata(path).is_err());
                assert!(target.exists(), "リンク先には触れない");
                let id = p.list_trash().unwrap()[0].id.clone();
                let restored = p.restore_from_trash(&[id]);
                assert_eq!(restored[0].1, RestoreItemOutcome::Restored);
                assert!(fs::symlink_metadata(path).is_ok());
            }
        }
    }
}
