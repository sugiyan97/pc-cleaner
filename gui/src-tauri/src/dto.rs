//! 画面へ渡す値の形。`gui/src/lib/types.ts` と揃えること。

use pc_cleaner_core::platform::RestoreItemOutcome;
use pc_cleaner_core::{
    AuditRecord, Config, DeleteOutcome, DeletePlan, DryRunReason, ExclusionReason, HistoryEntry,
    ItemOutcome, Os, RestoreOutcome, Rule, RulePref, Safety, ScanEntry, SizeBucket, SkipReason,
    breakdown,
};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// コマンドの失敗。`code` ごとの文言は画面側が言語に合わせて用意する。
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CommandError {
    pub code: ErrorCode,
    pub message: String,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum ErrorCode {
    /// 画面が見ている走査結果が、もう最新ではない。
    Stale,
    /// 走査や削除の実行中。
    Busy,
    /// 確認した件数と、実際に対象となる件数が違う。
    CountMismatch,
    /// 権限の確認画面でキャンセルされた。
    Cancelled,
    /// 設定を保存できなかった。
    SaveFailed,
    Other,
}

impl CommandError {
    pub fn new(code: ErrorCode, message: impl ToString) -> Self {
        CommandError {
            code,
            message: message.to_string(),
        }
    }
}

pub type CommandResult<T> = Result<T, CommandError>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub os: Os,
    pub elevated: bool,
    /// 昇格して起動し直したのに、昇格できていない。
    pub elevation_failed: bool,
    pub config: Config,
    pub config_dir: Option<PathBuf>,
    pub version: &'static str,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuleDto {
    pub id: String,
    pub label: String,
    pub description: String,
    pub safety: Safety,
    pub age_threshold_days: Option<u64>,
    pub is_user_defined: bool,
    /// 今の権限で対象にできるか。
    pub permitted: bool,
    /// 今回の走査の対象だったか。
    pub scanned: bool,
    pub pref: RulePref,
    pub path: Option<PathBuf>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryDto {
    pub rule_id: String,
    pub path: String,
    pub name: String,
    pub parent: String,
    pub size: u64,
    pub file_count: u64,
    pub modified_secs: Option<u64>,
    pub age_days: Option<u64>,
    pub reason: String,
    pub selected: bool,
    pub is_large: bool,
    /// 同じ内容のファイルが他に何件あるか（残す候補の1件には付けない）。
    pub duplicates: usize,
}

impl EntryDto {
    pub fn new(entry: &ScanEntry, rules: &[Rule]) -> Self {
        let threshold = rules
            .iter()
            .find(|r| r.id == entry.rule_id)
            .and_then(|r| r.large_file_threshold_bytes);
        let text = |p: Option<&Path>| p.map(|p| p.display().to_string()).unwrap_or_default();
        EntryDto {
            rule_id: entry.rule_id.clone(),
            path: entry.path.display().to_string(),
            name: text(entry.path.file_name().map(Path::new)),
            parent: text(entry.path.parent()),
            size: entry.size,
            file_count: entry.file_count,
            modified_secs: entry
                .modified
                .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs()),
            age_days: entry.age_days,
            reason: entry.reason.clone(),
            selected: entry.selected,
            is_large: threshold.is_some_and(|t| entry.size >= t),
            duplicates: entry
                .duplicate
                .filter(|d| !d.is_primary)
                .map_or(0, |d| d.group_size - 1),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkippedRule {
    pub rule_id: String,
    pub reason: &'static str,
}

impl SkippedRule {
    pub fn new(rule_id: String, reason: &SkipReason) -> Self {
        SkippedRule {
            rule_id,
            reason: match reason {
                SkipReason::NeedsAdmin => "needsAdmin",
                SkipReason::UnknownBase => "unknownBase",
                SkipReason::Unreadable => "unreadable",
                SkipReason::MissingThreshold => "missingThreshold",
            },
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    /// 走査結果の世代。以降の操作はこの値を添えて呼ぶ。
    pub scan_id: u64,
    pub rules: Vec<RuleDto>,
    pub entries: Vec<EntryDto>,
    pub skipped: Vec<SkippedRule>,
    /// ルール定義ファイルの問題点。
    pub issues: Vec<String>,
    pub plans: Plans,
}

/// 選択を変えた後の状態。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Selection {
    pub selected: Vec<bool>,
    pub plans: Plans,
}

/// 今の選択を「ゴミ箱へ移す場合」と「完全に削除する場合」の計画。どちらも
/// core の `preview()` の結果であり、画面側で合計を計算し直さない。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plans {
    pub trash: PlanDto,
    pub permanent: PlanDto,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanDto {
    pub count: usize,
    pub size: u64,
    pub by_rule: Vec<RuleShare>,
    pub by_size: Vec<SizeShare>,
    /// 完全削除でしか消せない（既にゴミ箱の中にある）件数。
    pub requires_permanent: usize,
    /// 選択されているが、安全のため対象から外したもの。
    pub blocked: Vec<BlockedEntry>,
    /// 設定でゴミ箱の利用が切られていて、実行できない。
    pub trash_disabled: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuleShare {
    pub rule_id: String,
    pub count: usize,
    pub size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SizeShare {
    pub bucket: SizeBucket,
    pub count: usize,
    pub size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockedEntry {
    pub path: String,
    pub reason: ExclusionReason,
}

impl From<&DeletePlan> for PlanDto {
    fn from(plan: &DeletePlan) -> Self {
        let items = breakdown::from_plan(plan);
        PlanDto {
            count: plan.item_count(),
            size: plan.total_size(),
            by_rule: breakdown::by_rule(&items)
                .into_iter()
                .map(|b| RuleShare {
                    rule_id: b.rule_id,
                    count: b.item_count,
                    size: b.total_size,
                })
                .collect(),
            by_size: breakdown::by_size_bucket(&items)
                .into_iter()
                .filter(|b| b.item_count > 0)
                .map(|b| SizeShare {
                    bucket: b.bucket,
                    count: b.item_count,
                    size: b.total_size,
                })
                .collect(),
            requires_permanent: plan
                .excluded()
                .iter()
                .filter(|e| e.reason == ExclusionReason::RequiresPermanent)
                .count(),
            blocked: plan
                .excluded()
                .iter()
                .filter(|e| {
                    !matches!(
                        e.reason,
                        ExclusionReason::NotSelected | ExclusionReason::RequiresPermanent
                    )
                })
                .map(|e| BlockedEntry {
                    path: e.path.display().to_string(),
                    reason: e.reason,
                })
                .collect(),
            trash_disabled: plan.mode().dry_run_reason() == Some(DryRunReason::TrashDisabled),
        }
    }
}

/// 同じ理由で失敗した項目のまとまり（#35）。
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FailureGroup {
    pub message: String,
    pub paths: Vec<String>,
}

/// 失敗を理由ごとにまとめ、件数の多い順に並べる。
fn group_failures<'a>(
    failures: impl Iterator<Item = (&'a PathBuf, &'a String)>,
) -> Vec<FailureGroup> {
    let mut groups: Vec<FailureGroup> = Vec::new();
    for (path, message) in failures {
        let path = path.display().to_string();
        match groups.iter_mut().find(|g| g.message == *message) {
            Some(group) => group.paths.push(path),
            None => groups.push(FailureGroup {
                message: message.clone(),
                paths: vec![path],
            }),
        }
    }
    groups.sort_by_key(|g| std::cmp::Reverse(g.paths.len()));
    groups
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanResult {
    /// 履歴から元に戻すときの識別子。
    pub run_id: u64,
    pub permanent: bool,
    pub deleted: usize,
    pub freed_bytes: u64,
    /// 実行までの間に、既になくなっていた件数。
    pub missing: usize,
    pub failures: Vec<FailureGroup>,
    /// 履歴や削除ログを記録できなかったときの説明。
    pub warnings: Vec<String>,
}

impl CleanResult {
    pub fn new(outcome: &DeleteOutcome, run_id: u64, warnings: Vec<String>) -> Self {
        CleanResult {
            run_id,
            permanent: outcome.method() == pc_cleaner_core::DeleteMethod::Permanent,
            deleted: outcome.deleted_count(),
            freed_bytes: outcome.freed_bytes(),
            missing: outcome
                .results
                .iter()
                .filter(|r| r.outcome == ItemOutcome::Missing)
                .count(),
            failures: group_failures(outcome.results.iter().filter_map(|r| match &r.outcome {
                ItemOutcome::Failed { message } => Some((&r.path, message)),
                _ => None,
            })),
            warnings,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreResult {
    pub restored: usize,
    /// 元の場所に同じ名前のものがあり、上書きを避けて戻さなかった件数。
    pub skipped: usize,
    pub not_found: usize,
    pub failures: Vec<FailureGroup>,
}

impl From<&RestoreOutcome> for RestoreResult {
    fn from(outcome: &RestoreOutcome) -> Self {
        RestoreResult {
            restored: outcome.restored_count(),
            skipped: outcome.skipped_count(),
            not_found: outcome.not_found_count(),
            failures: group_failures(outcome.results.iter().filter_map(|(path, o)| match o {
                RestoreItemOutcome::Failed { message } => Some((path, message)),
                _ => None,
            })),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryDto {
    pub total_freed_bytes: u64,
    pub run_count: usize,
    /// 新しい順。
    pub runs: Vec<RunDto>,
    /// 新しい順。多いと表示が重くなるため、最近のものだけ。
    pub records: Vec<RecordDto>,
    pub record_count: usize,
    pub warnings: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunDto {
    pub run_id: u64,
    pub timestamp_secs: u64,
    pub freed_bytes: u64,
    pub deleted_count: usize,
    pub failed_count: usize,
    pub permanent: bool,
    /// 今もゴミ箱にあり、元に戻せる件数。
    pub restorable: usize,
}

impl RunDto {
    pub fn new(entry: &HistoryEntry, restorable: usize) -> Self {
        RunDto {
            run_id: entry.run_id,
            timestamp_secs: entry.timestamp_secs,
            freed_bytes: entry.freed_bytes,
            deleted_count: entry.deleted_count,
            failed_count: entry.failed_count,
            permanent: entry.permanent,
            restorable,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordDto {
    pub timestamp_secs: u64,
    pub rule_id: String,
    pub path: String,
    pub size: u64,
    pub outcome: &'static str,
    pub message: Option<String>,
}

impl From<&AuditRecord> for RecordDto {
    fn from(record: &AuditRecord) -> Self {
        let (outcome, message) = match &record.outcome {
            ItemOutcome::Deleted => ("deleted", None),
            ItemOutcome::Missing => ("missing", None),
            ItemOutcome::NotAttempted => ("notAttempted", None),
            ItemOutcome::Failed { message } => ("failed", Some(message.clone())),
        };
        RecordDto {
            timestamp_secs: record.timestamp_secs,
            rule_id: record.rule_id.clone(),
            path: record.path.display().to_string(),
            size: record.size,
            outcome,
            message,
        }
    }
}

/// 走査・削除の途中経過（`progress` イベント）。
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum Progress {
    #[serde(rename_all = "camelCase")]
    Scanning {
        rule_id: String,
        files: u64,
    },
    Inspecting,
    Cleaning {
        done: usize,
        total: usize,
    },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failures_are_grouped_by_reason_most_common_first() {
        let failures = [
            (PathBuf::from("/a"), "使用中".to_string()),
            (PathBuf::from("/b"), "権限不足".to_string()),
            (PathBuf::from("/c"), "権限不足".to_string()),
        ];
        let groups = group_failures(failures.iter().map(|(p, m)| (p, m)));
        assert_eq!(groups[0].message, "権限不足");
        assert_eq!(groups[0].paths, ["/b", "/c"]);
        assert_eq!(groups[1].paths, ["/a"]);
    }
}
