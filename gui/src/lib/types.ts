// バックエンド（gui/src-tauri/src/dto.rs）と揃えること。

export type Lang = "Ja" | "En";
export type Os = "windows" | "macos";
export type Safety = "Safe" | "Caution" | "Review";
export type RulePref = "AlwaysSelect" | "Exclude" | "AskEachTime";
export type SizeBucket = "UnderMib" | "Mib1To10" | "Mib10To100" | "Mib100ToGib" | "OverGib";

/** core の `Config`。保存されるファイルと同じ名前を使う。 */
export interface Config {
  rule_prefs: Record<string, RulePref>;
  use_trash: boolean;
  dry_run_default: boolean;
  age_thresholds: Record<string, number>;
  large_file_threshold_bytes: number;
  detect_duplicates: boolean;
  audit_log_enabled: boolean;
  user_rules_enabled: boolean;
  lang: Lang;
}

export interface AppInfo {
  os: Os;
  elevated: boolean;
  elevationFailed: boolean;
  config: Config;
  configDir: string | null;
  version: string;
}

export interface Rule {
  id: string;
  label: string;
  description: string;
  safety: Safety;
  ageThresholdDays: number | null;
  isUserDefined: boolean;
  permitted: boolean;
  scanned: boolean;
  pref: RulePref;
  path: string | null;
}

export interface Entry {
  ruleId: string;
  path: string;
  name: string;
  parent: string;
  size: number;
  fileCount: number;
  modifiedSecs: number | null;
  ageDays: number | null;
  reason: string;
  selected: boolean;
  isLarge: boolean;
  duplicates: number;
}

export type SkipReason = "needsAdmin" | "unknownBase" | "unreadable" | "missingThreshold";
export type BlockReason =
  | "UnknownRule"
  | "NeedsAdmin"
  | "OutsideRuleBase"
  | "UnresolvedBase"
  | "Protected";

export interface Plan {
  count: number;
  size: number;
  byRule: { ruleId: string; count: number; size: number }[];
  bySize: { bucket: SizeBucket; count: number; size: number }[];
  requiresPermanent: number;
  blocked: { path: string; reason: BlockReason }[];
  trashDisabled: boolean;
}

export interface Plans {
  trash: Plan;
  permanent: Plan;
}

export interface Selection {
  selected: boolean[];
  plans: Plans;
}

export interface ScanResult {
  scanId: number;
  rules: Rule[];
  entries: Entry[];
  skipped: { ruleId: string; reason: SkipReason }[];
  issues: string[];
  plans: Plans;
}

export interface FailureGroup {
  message: string;
  paths: string[];
}

export interface CleanResult {
  runId: number;
  permanent: boolean;
  deleted: number;
  freedBytes: number;
  missing: number;
  failures: FailureGroup[];
  warnings: string[];
}

export interface RestoreResult {
  restored: number;
  skipped: number;
  notFound: number;
  failures: FailureGroup[];
}

export interface HistoryRun {
  runId: number;
  timestampSecs: number;
  freedBytes: number;
  deletedCount: number;
  failedCount: number;
  permanent: boolean;
  restorable: number;
}

export interface HistoryRecord {
  timestampSecs: number;
  ruleId: string;
  path: string;
  size: number;
  outcome: "deleted" | "missing" | "notAttempted" | "failed";
  message: string | null;
}

export interface History {
  totalFreedBytes: number;
  runCount: number;
  runs: HistoryRun[];
  records: HistoryRecord[];
  recordCount: number;
  warnings: string[];
}

export type Progress =
  | { kind: "scanning"; ruleId: string; files: number }
  | { kind: "inspecting" }
  | { kind: "cleaning"; done: number; total: number };

export type ErrorCode = "stale" | "busy" | "countMismatch" | "cancelled" | "saveFailed" | "other";
export interface CommandError {
  code: ErrorCode;
  message: string;
}
