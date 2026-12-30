//! 直近の走査結果と選択の状態。画面からの操作はすべてここを通る。
//!
//! 選択の真実の値はここに置く。画面から受け取るのは「何番目を選ぶか」だけ
//! で、パスは受け取らない（画面側の不具合で任意のパスが消える経路を作らない）。

use pc_cleaner_core::platform::Platform;
use pc_cleaner_core::{
    Config, DeleteMode, DeletePlan, DeleteRequest, Rule, RuleSet, ScanEntry, ScanProgress,
    apply_rule_prefs, preview, safety_scope, scan_pipeline_with_progress,
};

use crate::dto::{
    CommandError, CommandResult, EntryDto, ErrorCode, Plans, RuleDto, ScanResult, Selection,
    SkippedRule,
};

/// 走査が終わった時点の結果。
pub struct Scanned {
    rules: Vec<Rule>,
    all_rules: Vec<Rule>,
    entries: Vec<ScanEntry>,
    skipped: Vec<SkippedRule>,
    issues: Vec<String>,
}

/// 走査する。CLI の `scan_and_apply_prefs` と同じ core の呼び出し列を保つ
/// （F-CLI-08）。
pub fn scan(
    platform: &dyn Platform,
    config: &Config,
    all: bool,
    mut on_progress: impl FnMut(&ScanProgress),
) -> Scanned {
    let rule_set = RuleSet::load(platform, config);
    let rules = rule_set.for_safeties(&safety_scope(all), platform.is_elevated());
    let mut skipped = Vec::new();
    let entries = scan_pipeline_with_progress(platform, &rules, config, |event| {
        if let ScanProgress::RuleSkipped { rule_id, reason } = &event {
            skipped.push(SkippedRule::new(rule_id.clone(), reason));
        }
        on_progress(&event);
    });
    Scanned {
        rules,
        all_rules: rule_set.all().to_vec(),
        entries,
        skipped,
        issues: rule_set
            .issues()
            .iter()
            .map(|i| i.message.clone())
            .collect(),
    }
}

#[derive(Default)]
pub struct Session {
    scan_id: u64,
    rules: Vec<Rule>,
    entries: Vec<ScanEntry>,
}

impl Session {
    /// 走査結果を取り込み、画面へ渡す形にする。
    pub fn accept(
        &mut self,
        platform: &dyn Platform,
        config: &Config,
        scanned: Scanned,
    ) -> ScanResult {
        self.scan_id += 1;
        self.rules = scanned.rules;
        self.entries = scanned.entries;

        let elevated = platform.is_elevated();
        ScanResult {
            scan_id: self.scan_id,
            rules: scanned
                .all_rules
                .into_iter()
                .map(|rule| RuleDto {
                    permitted: rule.is_permitted(elevated),
                    scanned: self.rules.iter().any(|r| r.id == rule.id),
                    pref: config.rule_prefs.get(&rule.id).copied().unwrap_or_default(),
                    path: platform.known_dir(rule.base),
                    id: rule.id,
                    label: rule.label,
                    description: rule.description,
                    safety: rule.safety,
                    age_threshold_days: rule.age_threshold_days,
                    is_user_defined: rule.is_user_defined,
                })
                .collect(),
            entries: self
                .entries
                .iter()
                .map(|e| EntryDto::new(e, &self.rules))
                .collect(),
            skipped: scanned.skipped,
            issues: scanned.issues,
            plans: self.plans(platform, config),
        }
    }

    fn check(&self, scan_id: u64) -> CommandResult<()> {
        if scan_id == self.scan_id {
            Ok(())
        } else {
            Err(CommandError::new(ErrorCode::Stale, "stale scan result"))
        }
    }

    pub fn entry(&self, scan_id: u64, index: usize) -> CommandResult<&ScanEntry> {
        self.check(scan_id)?;
        self.entries
            .get(index)
            .ok_or_else(|| CommandError::new(ErrorCode::Stale, "no such entry"))
    }

    pub fn set_selected(
        &mut self,
        scan_id: u64,
        indices: &[usize],
        selected: bool,
    ) -> CommandResult<()> {
        self.check(scan_id)?;
        for &index in indices {
            if let Some(entry) = self.entries.get_mut(index) {
                entry.selected = selected;
            }
        }
        Ok(())
    }

    /// 選択を、推奨と「ルールごとの既定」に従った状態へ戻す。`rule_id` を
    /// 指定すると、そのルールの分だけを戻し、他の手動の選択は保つ。
    pub fn reset_selection(&mut self, config: &Config, rule_id: Option<&str>) {
        for entry in &mut self.entries {
            if rule_id.is_none_or(|id| id == entry.rule_id) {
                apply_rule_prefs(std::slice::from_mut(entry), config);
            }
        }
    }

    pub fn selection(&self, platform: &dyn Platform, config: &Config) -> Selection {
        Selection {
            selected: self.entries.iter().map(|e| e.selected).collect(),
            plans: self.plans(platform, config),
        }
    }

    pub fn plans(&self, platform: &dyn Platform, config: &Config) -> Plans {
        let plan = |request| {
            let mode = DeleteMode::resolve(config, request);
            (&preview(platform, &self.entries, &self.rules, mode)).into()
        };
        Plans {
            trash: plan(DeleteRequest::execute()),
            permanent: plan(DeleteRequest::permanent_unconfirmed()),
        }
    }

    /// 実行する計画を作る。`confirmed_count` は、確認画面でユーザーが見た
    /// （完全削除では自分で入力した）件数。食い違うときは実行させない。
    ///
    /// 成功すると、手元の走査結果は古くなるため無効にする。
    pub fn take_plan(
        &mut self,
        platform: &dyn Platform,
        config: &Config,
        scan_id: u64,
        permanent: bool,
        confirmed_count: usize,
    ) -> CommandResult<DeletePlan> {
        self.check(scan_id)?;
        let request = if permanent {
            DeleteRequest::permanent_confirmed()
        } else {
            DeleteRequest::execute()
        };
        let mode = DeleteMode::resolve(config, request);
        if mode.is_dry_run() {
            return Err(CommandError::new(ErrorCode::Other, "trash is disabled"));
        }
        let plan = preview(platform, &self.entries, &self.rules, mode);
        if plan.is_empty() || plan.item_count() != confirmed_count {
            return Err(CommandError::new(
                ErrorCode::CountMismatch,
                format!("{} != {confirmed_count}", plan.item_count()),
            ));
        }
        self.scan_id += 1;
        self.entries.clear();
        Ok(plan)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use pc_cleaner_core::platform::{ElevateError, ElevateResult, PlatformError, Result};
    use pc_cleaner_core::{KnownDir, Os, RulePref};
    use std::fs;
    use std::path::{Path, PathBuf};

    struct TestPlatform(tempfile::TempDir);

    impl Platform for TestPlatform {
        fn os(&self) -> Os {
            Os::Macos
        }
        fn known_dir(&self, kind: KnownDir) -> Option<PathBuf> {
            match kind {
                KnownDir::RecycleBin => Some(self.0.path().join("trash")),
                KnownDir::Cache => Some(self.0.path().join("cache")),
                KnownDir::XcodeDerivedData => Some(self.0.path().join("xcode")),
                _ => None,
            }
        }
        fn to_trash(&self, _path: &Path) -> Result<()> {
            Err(PlatformError::Unsupported("to_trash"))
        }
        fn requires_admin(&self, _path: &Path) -> bool {
            false
        }
        fn config_dir(&self) -> Option<PathBuf> {
            None
        }
        fn is_elevated(&self) -> bool {
            false
        }
        fn elevate(&self, _args: &[String]) -> ElevateResult {
            Err(ElevateError::Unsupported)
        }
    }

    /// xcode/a・xcode/b（注意）と trash/c（ゴミ箱の中）を走査した状態。
    fn scanned() -> (TestPlatform, Config, Session, ScanResult) {
        let dir = tempfile::tempdir().unwrap();
        for (folder, name) in [("xcode", "a"), ("xcode", "b"), ("trash", "c")] {
            fs::create_dir_all(dir.path().join(folder)).unwrap();
            fs::write(dir.path().join(folder).join(name), "x").unwrap();
        }
        let platform = TestPlatform(dir);
        let config = Config::default();
        let mut session = Session::default();
        let scanned = scan(&platform, &config, true, |_| {});
        let result = session.accept(&platform, &config, scanned);
        (platform, config, session, result)
    }

    fn index_of(result: &ScanResult, name: &str) -> usize {
        result.entries.iter().position(|e| e.name == name).unwrap()
    }

    #[test]
    fn a_stale_scan_id_is_rejected() {
        let (platform, config, mut session, result) = scanned();
        let stale = result.scan_id - 1;
        let error = session.set_selected(stale, &[0], true).unwrap_err();
        assert_eq!(error.code, ErrorCode::Stale);
        let error = session.take_plan(&platform, &config, stale, false, 1);
        assert_eq!(error.unwrap_err().code, ErrorCode::Stale);
    }

    #[test]
    fn a_plan_is_only_given_for_the_confirmed_count_and_only_once() {
        let (platform, config, mut session, result) = scanned();
        let id = result.scan_id;
        session
            .set_selected(id, &[index_of(&result, "a")], true)
            .unwrap();

        let error = session.take_plan(&platform, &config, id, false, 2);
        assert_eq!(error.unwrap_err().code, ErrorCode::CountMismatch);
        let plan = session.take_plan(&platform, &config, id, false, 1).unwrap();
        assert_eq!(plan.item_count(), 1);
        let error = session.take_plan(&platform, &config, id, false, 1);
        assert_eq!(error.unwrap_err().code, ErrorCode::Stale);
    }

    #[test]
    fn nothing_selected_never_makes_a_plan() {
        let (platform, config, mut session, result) = scanned();
        let error = session.take_plan(&platform, &config, result.scan_id, true, 0);
        assert_eq!(error.unwrap_err().code, ErrorCode::CountMismatch);
    }

    #[test]
    fn trash_contents_are_only_in_the_permanent_plan() {
        let (platform, config, mut session, result) = scanned();
        let all: Vec<usize> = (0..result.entries.len()).collect();
        session.set_selected(result.scan_id, &all, true).unwrap();
        let plans = session.plans(&platform, &config);
        assert_eq!((plans.trash.count, plans.trash.requires_permanent), (2, 1));
        assert_eq!(plans.permanent.count, 3);
    }

    #[test]
    fn trash_cannot_run_while_disabled_in_the_settings() {
        let (platform, mut config, mut session, result) = scanned();
        config.use_trash = false;
        session.set_selected(result.scan_id, &[0], true).unwrap();
        assert!(session.plans(&platform, &config).trash.trash_disabled);
        let error = session.take_plan(&platform, &config, result.scan_id, false, 1);
        assert_eq!(error.unwrap_err().code, ErrorCode::Other);
    }

    #[test]
    fn resetting_one_rule_keeps_the_manual_choices_of_the_others() {
        let (_, mut config, mut session, result) = scanned();
        let (a, c) = (index_of(&result, "a"), index_of(&result, "c"));
        session.set_selected(result.scan_id, &[c], true).unwrap();
        config
            .rule_prefs
            .insert("xcode_derived_data".into(), RulePref::AlwaysSelect);
        session.reset_selection(&config, Some("xcode_derived_data"));
        assert!(session.entries[a].selected);
        assert!(session.entries[c].selected, "手動の選択は残る");
        session.reset_selection(&config, None);
        assert!(!session.entries[c].selected);
    }
}
