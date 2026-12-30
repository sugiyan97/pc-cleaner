//! データベースの一部である `.log` ファイルの見分け。
//!
//! 拡張子が `.log` でも、動作記録ではなく、まだ本体に書き込まれていない
//! データを持つファイルがある。消すと、アプリの設定やサイトの保存データが
//! 失われたり、データベースが開けなくなったりする（NF-SAF-01）。

use std::path::Path;

/// `path` が、データベースの一部である `.log` ファイルか。
///
/// 名前だけでは動作記録（`20260101.log` など）と区別できない場合は、同じ
/// フォルダにあるファイルも確かめる。
pub(crate) fn is_database_log(path: &Path) -> bool {
    let is_log = path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("log"));
    let Some(stem) = path.file_stem().and_then(|stem| stem.to_str()) else {
        return false;
    };
    is_log && (is_leveldb_log(path, stem) || is_ese_log(path, stem))
}

/// LevelDB / RocksDB（Chrome・Edge や Electron 製アプリの保存データなど）。
/// `000003.log` のような連番で、同じフォルダに必ず `CURRENT` を持つ。
fn is_leveldb_log(path: &Path, stem: &str) -> bool {
    stem.bytes().all(|b| b.is_ascii_digit()) && has_sibling(path, "CURRENT")
}

/// Windows 標準の ESE データベース（`WebCache` など）。
///
/// 3文字の名前（`edb` / `V01` など）に、何も付かないか、`tmp` か、5桁または
/// 8桁の16進数の連番が付く。
fn is_ese_log(path: &Path, stem: &str) -> bool {
    let Some((base, rest)) = stem.split_at_checked(3) else {
        return false;
    };
    let is_generation = matches!(rest.len(), 5 | 8) && rest.bytes().all(|b| b.is_ascii_hexdigit());
    if !(rest.is_empty() || rest.eq_ignore_ascii_case("tmp") || is_generation) {
        return false;
    }
    let is_version =
        base.starts_with(['V', 'v']) && base.bytes().skip(1).all(|b| b.is_ascii_digit());
    base.eq_ignore_ascii_case("edb") || is_version || has_sibling(path, &format!("{base}.chk"))
}

/// 同じフォルダに `name` があるか。確かめられない場合は、あるものとして扱う。
fn has_sibling(path: &Path, name: &str) -> bool {
    path.with_file_name(name).try_exists().unwrap_or(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn recognises_leveldb_logs_by_the_current_file_next_to_them() {
        let dir = tempfile::tempdir().unwrap();
        let log = dir.path().join("000003.log");
        assert!(!is_database_log(&log), "日付などの数字だけの動作記録");
        fs::write(dir.path().join("CURRENT"), "MANIFEST-000001\n").unwrap();
        assert!(is_database_log(&log));
        assert!(is_database_log(&dir.path().join("000003.LOG")));
        assert!(!is_database_log(&dir.path().join("debug.log")));
        assert!(!is_database_log(&dir.path().join("000003.txt")));
    }

    #[test]
    fn recognises_ese_logs() {
        let dir = tempfile::tempdir().unwrap();
        for name in [
            "edb.log",
            "edbtmp.log",
            "edb0001A.log",
            "V01.log",
            "V0100012.log",
            "v010000001F.log",
        ] {
            assert!(is_database_log(&dir.path().join(name)), "{name}");
        }
        for name in [
            "app.log",
            "app00001.log",
            "edb-tool.log",
            "v1.log",
            "v1.2.log",
            "ログ.log",
        ] {
            assert!(!is_database_log(&dir.path().join(name)), "{name}");
        }
        fs::write(dir.path().join("app.chk"), "").unwrap();
        assert!(is_database_log(&dir.path().join("app00001.log")));
    }
}
