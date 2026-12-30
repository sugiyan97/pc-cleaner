import { createContext, useContext } from "react";
import { formatCount } from "./format";
import type {
  BlockReason,
  ErrorCode,
  Lang,
  Os,
  RulePref,
  Safety,
  SizeBucket,
  SkipReason,
} from "./types";

const n = formatCount;

const ja = {
  // 共通
  close: "閉じる",
  cancel: "キャンセル",
  items: (count: number) => `${n(count)} 件`,

  // ツールバーとサイドバー
  scopeSafe: "安全なものだけ",
  scopeAll: "すべて",
  scopeLabel: "表示する範囲",
  search: "名前や場所で絞り込む",
  rescan: "再スキャン",
  allCategories: "すべての項目",
  needsAdminGroup: "管理者権限が必要",
  restartAsAdmin: "管理者として開き直す",
  history: "履歴",
  settings: "設定",

  // 一覧
  scanning: "スキャンしています",
  scannedFiles: (label: string, files: number) =>
    files > 0 ? `${label}（${n(files)} 件を確認）` : label,
  preparing: "準備しています",
  inspecting: "同じ内容のファイルを探しています",
  allDescription:
    "見つかった項目の一覧です。おすすめの項目は、はじめから選択されています。気になるものは選択を外してください。",
  selectAll: "表示中の項目をすべて選択",
  selectEntry: (name: string) => `${name} を選択`,
  colName: "名前",
  colAge: "最終更新",
  colSize: "サイズ",
  age: (days: number | null) => (days === null ? "不明" : days === 0 ? "今日" : `${n(days)} 日前`),
  large: "大容量",
  duplicate: "重複",
  nothingFound: "片付けるものはありません",
  nothingFoundHint: "この範囲では、削除できる項目が見つかりませんでした。",
  showAll: "すべての項目を調べる",
  noMatch: "一致する項目がありません",
  noMatchHint: "別の言葉で絞り込んでください。",

  // 詳細
  details: "詳細",
  location: "場所",
  fileCount: "ファイル数",
  category: "分類",
  whyTitle: "判定の理由",
  duplicateDetail: (count: number) => `同じ内容のファイルが他に ${n(count)} 件あります。`,
  reveal: (os: Os): string => (os === "macos" ? "Finder で表示" : "エクスプローラーで表示"),

  // 操作
  selected: (count: number) => `${n(count)} 件を選択中`,
  nothingSelected: "項目が選択されていません",
  breakdown: "内訳",
  byRule: "種類別",
  bySize: "サイズ別",
  resetSelection: "おすすめの選択に戻す",
  moveToTrash: "ゴミ箱に移動",
  deletePermanently: "完全に削除…",
  trashOnlyHint: (count: number) =>
    `選択中の ${n(count)} 件は既にゴミ箱の中にあり、「完全に削除」でのみ消せます。`,
  trashDisabledHint: "設定で「ゴミ箱を使う」がオフのため、ゴミ箱には移動できません。",
  blockedHint: (count: number) => `安全のため、選択中の ${n(count)} 件は対象から外します。`,

  // 確認
  confirmTrashTitle: (count: number) => `${n(count)} 件をゴミ箱に移動しますか？`,
  confirmTrashBody: "ゴミ箱に残っている間は、履歴から元の場所に戻せます。",
  confirmPermanentTitle: (count: number) => `${n(count)} 件を完全に削除しますか？`,
  confirmPermanentBody: "ゴミ箱を通さずに削除します。元に戻すことはできません。",
  typeCount: (count: number) => `続けるには、件数「${count}」を入力してください。`,
  deleteAction: "完全に削除",
  cleaning: "片付けています",
  cleaningProgress: (done: number, total: number) => `${n(done)} / ${n(total)} 件`,

  // 結果
  trashedResult: (count: number, size: string) =>
    `${n(count)} 件（${size}）をゴミ箱に移動しました。ゴミ箱を空にすると容量が空きます。`,
  deletedResult: (count: number, size: string) =>
    `${n(count)} 件を削除し、${size} の容量を空けました。`,
  failedResult: (count: number) => `${n(count)} 件は処理できませんでした。`,
  missingResult: (count: number) => `${n(count)} 件は既になくなっていました。`,
  recordWarning: "結果を記録できませんでした。",
  undo: "元に戻す",
  restoring: "元の場所に戻しています",
  restoredResult: (count: number) => `${n(count)} 件を元の場所に戻しました。`,
  skippedResult: (count: number) =>
    `${n(count)} 件は、同じ名前のものが元の場所にあるため戻しませんでした。`,
  notFoundResult: (count: number) => `${n(count)} 件はゴミ箱に見つかりませんでした。`,
  nothingRestored: "戻せる項目がゴミ箱に見つかりませんでした。",

  // 履歴
  totalCleaned: "これまでに片付けた容量",
  runs: (count: number) => `${n(count)} 回`,
  runSummary: (count: number) => `${n(count)} 件`,
  runFailed: (count: number) => `失敗 ${n(count)} 件`,
  permanentRun: "完全に削除",
  noHistory: "まだ履歴はありません",
  noHistoryHint: "片付けた結果が、ここに記録されます。",
  confirmRestoreTitle: (count: number) => `${n(count)} 件を元の場所に戻しますか？`,
  confirmRestoreBody: "同じ名前のものが既にある場合は、上書きせずにゴミ箱に残します。",
  log: "削除ログ",
  logCount: (shown: number, total: number) =>
    shown < total ? `${n(total)} 件中、新しい ${n(shown)} 件` : `${n(total)} 件`,
  logDisabled: "削除ログの記録は、設定でオフになっています。",
  historyError: "履歴の一部を読み込めませんでした。",
  outcome: { deleted: "削除", missing: "対象なし", notAttempted: "未実行", failed: "失敗" },

  // 設定
  general: "全般",
  language: "表示言語",
  deletion: "削除",
  useTrash: "ゴミ箱を使う",
  useTrashHint: "オフにすると、「完全に削除」だけが使えます。",
  auditLog: "削除ログを記録する",
  auditLogHint:
    "いつ何を削除したかを、場所と一緒に残します。オフの間に片付けた項目は、元に戻せません。",
  scanSection: "スキャン",
  largeFile: "大容量とみなすサイズ",
  largeFileHint: "このサイズ以上の項目に「大容量」の印を付けます。",
  duplicates: "同じ内容のファイルを探す",
  duplicatesHint: "スキャンに時間がかかるようになります。",
  userRules: "ルール定義ファイルを使う",
  userRulesHint: "設定フォルダの rules.json で、ルールを追加・変更できます。",
  userRuleCount: (count: number) => `追加したルール: ${n(count)} 件`,
  rulesSection: "ルールごとの既定",
  rulesHint: "スキャンした直後に、選択しておくかどうかを決めます。",
  threshold: "日数の目安",
  days: "日",
  configDir: "設定の保存先",
  version: "バージョン",
  pref: {
    AskEachTime: "おすすめに従う",
    AlwaysSelect: "常に選択",
    Exclude: "常に外す",
  } satisfies Record<RulePref, string>,

  safety: { Safe: "安全", Caution: "注意", Review: "要確認" } satisfies Record<Safety, string>,
  bucket: {
    UnderMib: "1 MB 未満",
    Mib1To10: "1〜10 MB",
    Mib10To100: "10〜100 MB",
    Mib100ToGib: "100 MB〜1 GB",
    OverGib: "1 GB 以上",
  } satisfies Record<SizeBucket, string>,
  skip: {
    needsAdmin: "管理者権限がないため、調べられませんでした。",
    unknownBase: "この環境では、場所を特定できませんでした。",
    unreadable: "中を見る権限がないため、調べられませんでした。",
    missingThreshold: "日数の目安が決められていないため、対象外です。",
  } satisfies Record<SkipReason, string>,
  diskAccessHint:
    "「プライバシーとセキュリティ」の「フルディスクアクセス」で PC Cleaner を許可し、アプリを開き直してください。",
  openSettings: "システム設定を開く",
  blocked: {
    UnknownRule: "許可されたルールに含まれていません",
    NeedsAdmin: "管理者権限が必要です",
    OutsideRuleBase: "対象の場所の外にあります",
    UnresolvedBase: "場所を特定できません",
    Protected: "システムやアプリが管理しています",
  } satisfies Record<BlockReason, string>,

  // 通知
  ruleIssues: "ルール定義ファイルに問題があります。",
  elevationFailed:
    "管理者権限で開き直しましたが、権限を確認できませんでした。管理者権限が必要な項目は対象外のままです。",
  adminTitle: "管理者として開き直しますか？",
  adminBody: "確認画面で「はい」を選んでください。今のウィンドウは閉じ、選択した内容は失われます。",
  adminAction: "開き直す",
  error: {
    stale: "一覧が古くなっていたため、スキャンし直しました。もう一度操作してください。",
    busy: "別の処理が終わるまでお待ちください。",
    countMismatch: "対象の件数が変わったため、中止しました。内容を確認し直してください。",
    cancelled: "キャンセルしました。",
    saveFailed: "設定を保存できませんでした。",
    other: "処理できませんでした。",
  } satisfies Record<ErrorCode, string>,
};

export type Messages = typeof ja;

const en: Messages = {
  close: "Close",
  cancel: "Cancel",
  items: (count) => `${n(count)} ${count === 1 ? "item" : "items"}`,

  scopeSafe: "Safe only",
  scopeAll: "Everything",
  scopeLabel: "What to show",
  search: "Filter by name or location",
  rescan: "Rescan",
  allCategories: "All items",
  needsAdminGroup: "Needs administrator",
  restartAsAdmin: "Reopen as administrator",
  history: "History",
  settings: "Settings",

  scanning: "Scanning",
  scannedFiles: (label, files) => (files > 0 ? `${label} (${n(files)} checked)` : label),
  preparing: "Getting ready",
  inspecting: "Looking for files with the same contents",
  allDescription:
    "Everything that was found. Recommended items are already selected. Clear the ones you want to keep.",
  selectAll: "Select all shown items",
  selectEntry: (name) => `Select ${name}`,
  colName: "Name",
  colAge: "Last modified",
  colSize: "Size",
  age: (days) =>
    days === null
      ? "Unknown"
      : days === 0
        ? "Today"
        : `${n(days)} ${days === 1 ? "day" : "days"} ago`,
  large: "Large",
  duplicate: "Duplicate",
  nothingFound: "Nothing to clean up",
  nothingFoundHint: "No items that can be removed were found here.",
  showAll: "Check everything",
  noMatch: "No matching items",
  noMatchHint: "Try filtering by something else.",

  details: "Details",
  location: "Location",
  fileCount: "Files",
  category: "Category",
  whyTitle: "Why",
  duplicateDetail: (count) =>
    `${n(count)} other ${count === 1 ? "file has" : "files have"} the same contents.`,
  reveal: (os) => (os === "macos" ? "Show in Finder" : "Show in Explorer"),

  selected: (count) => `${n(count)} selected`,
  nothingSelected: "Nothing is selected",
  breakdown: "Breakdown",
  byRule: "By type",
  bySize: "By size",
  resetSelection: "Reset to recommended",
  moveToTrash: "Move to Trash",
  deletePermanently: "Delete permanently…",
  trashOnlyHint: (count) =>
    `${n(count)} selected ${count === 1 ? "item is" : "items are"} already in the Trash and can only be deleted permanently.`,
  trashDisabledHint:
    'Items can\'t be moved to the Trash because "Use the Trash" is off in Settings.',
  blockedHint: (count) =>
    `${n(count)} selected ${count === 1 ? "item" : "items"} will be left alone for safety.`,

  confirmTrashTitle: (count) => `Move ${en.items(count)} to the Trash?`,
  confirmTrashBody: "You can put them back from History while they are still in the Trash.",
  confirmPermanentTitle: (count) => `Permanently delete ${en.items(count)}?`,
  confirmPermanentBody: "This skips the Trash and can't be undone.",
  typeCount: (count) => `Type the number of items, ${count}, to continue.`,
  deleteAction: "Delete permanently",
  cleaning: "Cleaning up",
  cleaningProgress: (done, total) => `${n(done)} of ${n(total)}`,

  trashedResult: (count, size) =>
    `Moved ${en.items(count)} (${size}) to the Trash. Empty the Trash to free up the space.`,
  deletedResult: (count, size) => `Deleted ${en.items(count)} and freed ${size}.`,
  failedResult: (count) => `${en.items(count)} couldn't be processed.`,
  missingResult: (count) => `${en.items(count)} had already been removed.`,
  recordWarning: "The result couldn't be recorded.",
  undo: "Put back",
  restoring: "Putting items back",
  restoredResult: (count) => `Put back ${en.items(count)}.`,
  skippedResult: (count) =>
    `Left ${en.items(count)} in the Trash because something with the same name is already there.`,
  notFoundResult: (count) => `${en.items(count)} couldn't be found in the Trash.`,
  nothingRestored: "There was nothing left in the Trash to put back.",

  totalCleaned: "Cleaned up so far",
  runs: (count) => `${n(count)} ${count === 1 ? "time" : "times"}`,
  runSummary: (count) => en.items(count),
  runFailed: (count) => `${n(count)} failed`,
  permanentRun: "Permanent",
  noHistory: "No history yet",
  noHistoryHint: "What you clean up will be recorded here.",
  confirmRestoreTitle: (count) => `Put back ${en.items(count)}?`,
  confirmRestoreBody:
    "If something with the same name already exists, it isn't overwritten and the item stays in the Trash.",
  log: "Deletion log",
  logCount: (shown, total) =>
    shown < total ? `Latest ${n(shown)} of ${n(total)}` : en.items(total),
  logDisabled: "The deletion log is turned off in Settings.",
  historyError: "Part of the history couldn't be loaded.",
  outcome: { deleted: "Deleted", missing: "Not found", notAttempted: "Not run", failed: "Failed" },

  general: "General",
  language: "Language",
  deletion: "Deletion",
  useTrash: "Use the Trash",
  useTrashHint: "When off, items can only be deleted permanently.",
  auditLog: "Keep a deletion log",
  auditLogHint:
    "Records what was deleted, when and from where. Items cleaned up while this is off can't be put back.",
  scanSection: "Scanning",
  largeFile: "Large item size",
  largeFileHint: 'Items of this size or more are marked "Large".',
  duplicates: "Look for files with the same contents",
  duplicatesHint: "Makes scanning slower.",
  userRules: "Use the rule definition file",
  userRulesHint: "Add or change rules with rules.json in the settings folder.",
  userRuleCount: (count) => `Added rules: ${n(count)}`,
  rulesSection: "Defaults for each rule",
  rulesHint: "Choose what is selected right after a scan.",
  threshold: "Age limit",
  days: "days",
  configDir: "Settings folder",
  version: "Version",
  pref: {
    AskEachTime: "Follow the recommendation",
    AlwaysSelect: "Always select",
    Exclude: "Never select",
  },

  safety: { Safe: "Safe", Caution: "Caution", Review: "Review" },
  bucket: {
    UnderMib: "Under 1 MB",
    Mib1To10: "1–10 MB",
    Mib10To100: "10–100 MB",
    Mib100ToGib: "100 MB–1 GB",
    OverGib: "1 GB or more",
  },
  skip: {
    needsAdmin: "This couldn't be checked without administrator privileges.",
    unknownBase: "The location couldn't be determined on this computer.",
    unreadable: "This couldn't be checked because PC Cleaner isn't allowed to look inside.",
    missingThreshold: "This is skipped because no age limit is set.",
  },
  diskAccessHint:
    "Allow PC Cleaner under Privacy & Security > Full Disk Access, then reopen the app.",
  openSettings: "Open System Settings",
  blocked: {
    UnknownRule: "Not covered by an allowed rule",
    NeedsAdmin: "Needs administrator privileges",
    OutsideRuleBase: "Outside the rule's location",
    UnresolvedBase: "Location couldn't be determined",
    Protected: "Managed by the system or an app",
  },

  ruleIssues: "There are problems in the rule definition file.",
  elevationFailed:
    "The app was reopened as administrator, but the privileges couldn't be confirmed. Items that need them are still left out.",
  adminTitle: "Reopen as administrator?",
  adminBody:
    'Choose "Yes" when Windows asks. This window will close and your current selection will be lost.',
  adminAction: "Reopen",
  error: {
    stale: "The list was out of date, so it was scanned again. Please try once more.",
    busy: "Please wait until the current task finishes.",
    countMismatch: "The number of items changed, so nothing was done. Please check them again.",
    cancelled: "Cancelled.",
    saveFailed: "Settings couldn't be saved.",
    other: "Something went wrong.",
  },
};

/** Windows では「Trash」を OS の呼び方に合わせる。 */
function withRecycleBin(messages: Messages): Messages {
  const convert = (value: unknown): unknown => {
    if (typeof value === "string") return value.replaceAll("Trash", "Recycle Bin");
    if (typeof value === "function")
      return (...args: unknown[]) => convert((value as (...a: unknown[]) => unknown)(...args));
    return Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, convert(v)]));
  };
  return convert(messages) as Messages;
}

const enWindows = withRecycleBin(en);

export function messagesFor(lang: Lang, os: Os): Messages {
  if (lang === "Ja") return ja;
  return os === "windows" ? enWindows : en;
}

export const I18nContext = createContext<{ t: Messages; lang: Lang; os: Os }>({
  t: ja,
  lang: "Ja",
  os: "macos",
});
export const useI18n = () => useContext(I18nContext);
