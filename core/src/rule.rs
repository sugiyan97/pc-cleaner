//! 掃除ルール（許可リストの1項目）。判定支援の一次情報。

use crate::config::Config;
use crate::i18n::Lang;
use crate::platform::{KnownDir, Os};
use serde::Serialize;

/// ルールの安全度区分。既定の選択状態と表示方法を決定する（5.2.1）。
///
/// variant の宣言順はリスクの昇順（`Safe` が最も安全）。
///
/// `Serialize` はエクスポート機能（`export.rs` / Issue #52）の交換形式の
/// 一部。読み込みは行わない（一覧・レビュー用途の出力専用）ため
/// `Deserialize` は持たせない。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize)]
pub enum Safety {
    /// 再生成される一時領域・キャッシュ。既定でチェック ON。
    Safe,
    /// 状況次第（古いダウンロード、大きなログ等）。既定 OFF・注意色で表示。
    Caution,
    /// 中身の確認が必要。既定 OFF・確認前提。
    Review,
}

/// ルール内での対象絞り込み方式。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MatchKind {
    /// 基点配下の全件を対象とする。
    All,
    /// 指定拡張子のみを対象とする。
    ///
    /// 拡張子は先頭ドットなし・小文字で保持する（例: `"log"`, `"tmp"`）。
    Extension(Vec<String>),
    /// 走査時の絞り込み自体を経過日数で行う。`Rule::age_threshold_days` と
    /// 併用し、しきい値未満のものは走査結果に含めない。
    OlderThan,
}

/// 掃除ルール。許可リストの1項目であり、判定支援の一次情報。
///
/// 走査の基点・絞り込み条件・安全度・説明文などを保持する。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Rule {
    /// 安定した識別子（例: `"user_temp"`）。
    pub id: String,
    /// 表示名（例: 「ユーザー一時ファイル」）。
    pub label: String,
    /// このルールが何を・なぜ対象とするかの説明文（F-REC-01）。
    pub description: String,
    /// 走査の基点（抽象キー）。
    pub base: KnownDir,
    /// 対象の絞り込み方式。
    pub match_kind: MatchKind,
    /// 削除に管理者権限が要るか。`true` のルールは初版ではフィルタ除外する（F-SCAN-04）。
    pub needs_admin: bool,
    /// 安全度区分。
    pub safety: Safety,
    /// 経過日数のしきい値。
    ///
    /// `match_kind == MatchKind::OlderThan` のルールでは走査時の絞り込みに
    /// 使われる。それ以外の `match_kind` では [`crate::recommend::recommend`]
    /// 専用のしきい値であり、走査時の絞り込みには使わない。
    ///
    /// `builtin_rules` が `Config::age_threshold_days` を通じてルール毎の
    /// 既定値をユーザー設定で上書きした結果をここに解決済みの値として
    /// 埋め込む（NF-EXT-03 / C1 / Issue #47）。`Rule` 本体とは独立した
    /// フィールドのままにしているのは、`match_kind` の種類によって用途が
    /// 異なるため（前述のとおり）。
    pub age_threshold_days: Option<u64>,
    /// 「サイズが大きい」と見なすしきい値（バイト単位、C2 / Issue #48）。
    ///
    /// `Config::large_file_threshold_bytes` から `builtin_rules` が設定する。
    /// `recommend()` はこの値以上のエントリに注意書きを付け加えるだけで、
    /// 推奨可否そのものは変えない。大きな注意書きを出す意味が薄いルール
    /// （既に個別ファイル単位で確認が前提のもの等）では `None` のままでよい。
    pub large_file_threshold_bytes: Option<u64>,
    /// ルール定義ファイル（`<config_dir>/rules.json` / `crate::ruleset` /
    /// Issue #54）に由来するユーザー定義ルールか。組み込みルール
    /// （`builtin_rules`）は常に `false`。
    ///
    /// `crate::ruleset::build_user_rule` がユーザー定義ルールを組み立てる
    /// ときにのみ `true` を設定する。安全性の判定（`is_permitted` /
    /// `may_touch_admin_area`）には使わない：ユーザー定義ルールは
    /// `needs_admin` を宣言できず常に `false` になるため、既存の判定が
    /// そのまま安全側に働く。本フィールドは表示・集計用の由来情報。
    pub is_user_defined: bool,
}

impl Rule {
    /// このルールが、昇格状態 `elevated` のもとで走査・削除の対象になりうる
    /// か（F-SCAN-04 / A1 / Issue #40）。
    ///
    /// `scannable_rules` / `resolve_target`（scan.rs）/ `plan_entry`
    /// （delete.rs）/ `future_rules`（GUI）は、いずれもこのメソッドを経由する
    /// ことで判定を1箇所に集約する。
    pub fn is_permitted(&self, elevated: bool) -> bool {
        !self.needs_admin || elevated
    }

    /// 対象パスが管理者権限領域だったときに、それを許容してよいか。
    ///
    /// 管理者権限を要すると宣言したルール（`needs_admin == true`）が、
    /// 実際に昇格済みのときだけ `true` になる。昇格していても
    /// `needs_admin == false` のルールについては許容しない。これは、環境変数
    /// の設定ミス等で一般ルールの基点が意図せず管理者領域へ解決されて
    /// しまった場合の安全網（scan.rs / delete.rs の `Platform::requires_admin`
    /// 二次防御）を、昇格そのものによって無効化しないためである。昇格は
    /// 「ユーザーが選んだ管理者ルールへの同意」であって、全ルールへの
    /// 白紙委任ではない（NF-SAF-01 / Issue #40）。
    pub fn may_touch_admin_area(&self, elevated: bool) -> bool {
        self.needs_admin && elevated
    }
}

/// `old_logs` ルールの推奨判定に用いる経過日数のしきい値の既定値（日）。
/// `Config::age_thresholds` に上書きが無い場合に使われる（NF-EXT-03 / C1）。
const DEFAULT_OLD_LOG_THRESHOLD_DAYS: u64 = 180;

/// `old_downloads` ルールの走査時の絞り込みに用いる経過日数のしきい値の
/// 既定値（日）。`Config::age_thresholds` に上書きが無い場合に使われる
/// （NF-EXT-03 / C1）。
const DEFAULT_OLD_DOWNLOAD_THRESHOLD_DAYS: u64 = 90;

/// `os` の組み込みルールセット（許可リスト全体、5.7）。
///
/// `needs_admin` なルール（`system_temp`）も含む。UI は未昇格時、これらを
/// 一覧に「管理者権限が必要」として別枠表示するため（NF-SAF-05）、昇格状態を
/// 踏まえて走査・削除の対象だけに絞り込みたい場合は [`scannable_rules`] を
/// 使う。
///
/// `old_logs` / `old_downloads` の経過日数しきい値は `config` を通じて
/// ユーザーが上書きできる（`Config::age_threshold_days`）。上書きは
/// `age_threshold_days` フィールドだけでなく、`label` / `description` の
/// 表示文にも反映する（NF-EXT-03 / C1 / Issue #47）。`config` はまた、
/// #48（C2）で追加された大容量ファイルしきい値
/// （`Config::large_file_threshold_bytes`）をルールへ持ち込むためにも使う。
pub fn builtin_rules(os: Os, config: &Config) -> Vec<Rule> {
    match os {
        Os::Windows => windows_rules(config),
        Os::Macos => macos_rules(config),
    }
}

/// Windows の組み込みルール。
fn windows_rules(config: &Config) -> Vec<Rule> {
    let old_log_threshold_days =
        config.age_threshold_days("old_logs", DEFAULT_OLD_LOG_THRESHOLD_DAYS);
    let old_download_threshold_days =
        config.age_threshold_days("old_downloads", DEFAULT_OLD_DOWNLOAD_THRESHOLD_DAYS);

    vec![
        Rule {
            id: "user_temp".to_string(),
            label: match config.lang {
                Lang::Ja => "ユーザー一時ファイル",
                Lang::En => "User temporary files",
            }
            .to_string(),
            description: match config.lang {
                Lang::Ja => {
                    "アプリが処理の途中経過を書き出す一時ファイルの置き場です。\
                    必要になれば自動的に作り直されるため、削除しても設定やデータは失われません。\
                    本日更新されたものなど使用中の可能性があるものは、自動的に推奨から外します。"
                }
                Lang::En => {
                    "Where apps write temporary files for work in progress. \
                    They are recreated automatically when needed, so deleting them does not \
                    lose your settings or data. Files that may be in use, such as those \
                    updated today, are automatically excluded from the recommendation."
                }
            }
            .to_string(),
            base: KnownDir::UserTemp,
            match_kind: MatchKind::All,
            needs_admin: false,
            safety: Safety::Safe,
            age_threshold_days: None,
            large_file_threshold_bytes: Some(config.large_file_threshold_bytes),
            is_user_defined: false,
        },
        Rule {
            id: "browser_cache".to_string(),
            label: match config.lang {
                Lang::Ja => "ブラウザ / アプリのキャッシュ",
                Lang::En => "Browser / app cache",
            }
            .to_string(),
            description: match config.lang {
                Lang::Ja => {
                    "Web ページの画像やスクリプトなどを、次回アクセス時に再ダウンロード\
                    せずに済ませるための一時保存領域です。削除してもブックマーク・保存済み\
                    パスワード・閲覧履歴・ログイン状態は消えません。次にアクセスしたときに\
                    自動的に作り直され、その分だけ表示が少し遅くなります。"
                }
                Lang::En => {
                    "A temporary storage area so web page images and scripts don't \
                    need to be redownloaded next time. Deleting it does not remove \
                    bookmarks, saved passwords, browsing history, or login state. It is \
                    recreated automatically on next access, which may make pages load a \
                    little slower for a while."
                }
            }
            .to_string(),
            base: KnownDir::Cache,
            match_kind: MatchKind::All,
            needs_admin: false,
            safety: Safety::Safe,
            age_threshold_days: None,
            large_file_threshold_bytes: Some(config.large_file_threshold_bytes),
            is_user_defined: false,
        },
        Rule {
            id: "thumbnail_cache".to_string(),
            label: match config.lang {
                Lang::Ja => "サムネイルキャッシュ",
                Lang::En => "Thumbnail cache",
            }
            .to_string(),
            description: match config.lang {
                Lang::Ja => {
                    "エクスプローラーでフォルダを開いたときに、画像や動画の縮小版を\
                    すばやく表示するためのキャッシュです。削除しても元の画像・動画そのものは\
                    消えません。次に同じフォルダを開いたときに自動的に作り直されます。"
                }
                Lang::En => {
                    "A cache used to quickly show thumbnail previews of images and \
                    videos when you open a folder in Explorer. Deleting it does not remove \
                    the original images or videos. It is recreated automatically the next \
                    time you open the same folder."
                }
            }
            .to_string(),
            // 実体は %LOCALAPPDATA%\Microsoft\Windows\Explorer\thumbcache_*.db
            // のみ。LocalAppData 全体を基点にすると無関係な .db ファイルを
            // 巻き込むため、専用の基点 ThumbnailCache に絞っている（Issue #16）。
            base: KnownDir::ThumbnailCache,
            match_kind: MatchKind::Extension(vec!["db".to_string()]),
            needs_admin: false,
            safety: Safety::Safe,
            age_threshold_days: None,
            // サムネイルキャッシュの個々のファイルが大容量になることは
            // ほぼ無く、大容量注意の告知に意味がないため None のまま。
            large_file_threshold_bytes: None,
            is_user_defined: false,
        },
        Rule {
            id: "recycle_bin".to_string(),
            label: match config.lang {
                Lang::Ja => "ゴミ箱",
                Lang::En => "Recycle Bin",
            }
            .to_string(),
            description: match config.lang {
                Lang::Ja => {
                    "すでにゴミ箱へ移動済みのファイルです。ここで削除すると完全に消え、\
                    復元できなくなります。見覚えのないファイルが含まれていないか、実行前に\
                    一度ゴミ箱の中身を確認してください。"
                }
                Lang::En => {
                    "Files already moved to the Recycle Bin. Deleting them here \
                    removes them permanently and they cannot be restored. Please check the \
                    contents of the Recycle Bin before proceeding, in case it contains \
                    something you don't recognize."
                }
            }
            .to_string(),
            base: KnownDir::RecycleBin,
            match_kind: MatchKind::All,
            needs_admin: false,
            // 要件定義書 5.7 は Safe（既定 ON）と定めるが、ゴミ箱の中身を消す
            // 操作にはゴミ箱という退避先が無く、ワンクリック掃除（フロー①）が
            // 確認1回でゴミ箱を完全に空にしてしまう。設計目標 G2「ゴミ箱経由・
            // 復旧可能」との衝突を避けるため Caution（既定 OFF）に格下げする
            // （docs/requirements.md 5.7 も合わせて更新済み）。
            safety: Safety::Caution,
            age_threshold_days: None,
            // 既にユーザーが「実行前に中身を確認」する前提のルールであり、
            // 大容量注意の告知を重ねる意味が薄いため None のまま。
            large_file_threshold_bytes: None,
            is_user_defined: false,
        },
        Rule {
            id: "old_logs".to_string(),
            label: match config.lang {
                Lang::Ja => format!("古いログ（{old_log_threshold_days}日超）"),
                Lang::En => format!("Old logs (older than {old_log_threshold_days} days)"),
            },
            description: match config.lang {
                Lang::Ja => format!(
                    "アプリが動作記録として書き出したログファイルです。最終更新から\
                    {old_log_threshold_days}日以上経過したものを推奨対象としています。\
                    過去の不具合を調査する予定がなければ削除して問題ありません。\
                    現在調査中の不具合がある場合は残してください。"
                ),
                Lang::En => format!(
                    "Log files apps write as an operational record. Files last modified \
                    more than {old_log_threshold_days} days ago are recommended for \
                    deletion. It's fine to delete them if you have no plans to \
                    investigate past issues. Keep them if you're currently investigating \
                    an issue."
                ),
            },
            base: KnownDir::Logs,
            match_kind: MatchKind::Extension(vec!["log".to_string()]),
            needs_admin: false,
            safety: Safety::Caution,
            age_threshold_days: Some(old_log_threshold_days),
            large_file_threshold_bytes: Some(config.large_file_threshold_bytes),
            is_user_defined: false,
        },
        Rule {
            id: "old_downloads".to_string(),
            label: match config.lang {
                Lang::Ja => format!("古いダウンロード（{old_download_threshold_days}日超）"),
                Lang::En => {
                    format!("Old downloads (older than {old_download_threshold_days} days)")
                }
            },
            description: match config.lang {
                Lang::Ja => format!(
                    "ダウンロードフォルダにあり、最終更新から{old_download_threshold_days}日以上\
                    経過したファイルです。インストーラや資料など、本人にしか要否を判断できない\
                    ものが含まれます。既定では選択しません。削除する前に必ず中身を確認してください。"
                ),
                Lang::En => format!(
                    "Files in the Downloads folder last modified more than \
                    {old_download_threshold_days} days ago. These may include installers \
                    or documents that only you can judge whether you still need. Not \
                    selected by default. Please review the contents before deleting."
                ),
            },
            base: KnownDir::Downloads,
            match_kind: MatchKind::OlderThan,
            needs_admin: false,
            safety: Safety::Review,
            age_threshold_days: Some(old_download_threshold_days),
            large_file_threshold_bytes: Some(config.large_file_threshold_bytes),
            is_user_defined: false,
        },
        Rule {
            id: "system_temp".to_string(),
            label: match config.lang {
                Lang::Ja => "システム一時ファイル",
                Lang::En => "System temporary files",
            }
            .to_string(),
            description: match config.lang {
                Lang::Ja => {
                    "OS とシステムサービスが使う一時ファイルの置き場です。削除には\
                    管理者権限が必要なため、管理者として実行し直した場合のみ対象になります。\
                    使用中のファイルは削除できず、失敗として報告されます。"
                }
                Lang::En => {
                    "Where the OS and system services keep temporary files. \
                    Deleting them requires administrator privileges, so they are only \
                    included when you restart the app as administrator. Files in use \
                    cannot be deleted and will be reported as failures."
                }
            }
            .to_string(),
            base: KnownDir::SystemTemp,
            match_kind: MatchKind::All,
            needs_admin: true,
            // 実体は再生成される一時領域で意味的には Safe だが、管理者権限
            // 領域を既定 ON にすると、昇格したユーザーが確認なしにシステム
            // 領域を消せてしまう。A1（Issue #40）では needs_admin を false に
            // 倒すのではなく「昇格済みなら通す」形にしたため（Rule::is_permitted
            // 参照）、Safety はここでも Review のまま据え置く。recommend() も
            // needs_admin ルールを推奨しないため二重に防御される（NF-SAF-01）。
            // この Safety を Safe や Caution に上げてはならない。
            safety: Safety::Review,
            age_threshold_days: None,
            // 管理者権限領域で、既に個別確認が前提のルールのため None のまま。
            large_file_threshold_bytes: None,
            is_user_defined: false,
        },
        Rule {
            id: "windows_update_cache".to_string(),
            label: match config.lang {
                Lang::Ja => "Windows Update のダウンロード済みファイル",
                Lang::En => "Windows Update downloaded files",
            }
            .to_string(),
            description: match config.lang {
                Lang::Ja => {
                    "Windows Update が更新プログラムを適用するためにダウンロードした\
                    ファイルの置き場です。適用済みの更新については残しておく必要がなく、\
                    必要になれば自動的に再ダウンロードされます。削除には管理者権限が必要です。\
                    更新の適用中やダウンロード中のファイルは使用中のため削除できず、\
                    失敗として報告されます。その場合は再起動後にもう一度お試しください。"
                }
                Lang::En => {
                    "Where Windows Update stores files it downloaded to apply \
                    updates. There is no need to keep files for updates already applied; \
                    they will be redownloaded automatically if needed. Deleting them \
                    requires administrator privileges. Files currently being applied or \
                    downloaded are in use and cannot be deleted, and will be reported as \
                    failures — if that happens, try again after restarting."
                }
            }
            .to_string(),
            // 基点は SoftwareDistribution 全体ではなく Download サブフォルダに
            // 限定する。同階層の DataStore は更新履歴データベースであり、
            // 削除すると更新履歴が壊れるため対象にしてはならない（A3 /
            // Issue #42。KnownDir::WindowsUpdateCache の doc コメントも参照）。
            //
            // 本ルールの対応範囲はファイルの削除のみである。wuauserv
            // （Windows Update サービス）の停止は行わない。サービス制御は
            // このツールの責務を大きく超え、誤って行うと回復が難しいため、
            // 意図的にスコープ外としている。
            base: KnownDir::WindowsUpdateCache,
            match_kind: MatchKind::All,
            needs_admin: true,
            // system_temp と同じ理由で Review（既定 OFF・自動推奨なし）。
            // 解放できる容量が大きいことは「既定 ON にしてよい理由」には
            // ならない（NF-SAF-01）。この Safety を Safe や Caution に
            // 上げてはならない。
            safety: Safety::Review,
            age_threshold_days: None,
            // system_temp と同じ理由で None のまま。
            large_file_threshold_bytes: None,
            is_user_defined: false,
        },
        Rule {
            id: "delivery_optimization_cache".to_string(),
            label: match config.lang {
                Lang::Ja => "配信の最適化ファイル",
                Lang::En => "Delivery Optimization files",
            }
            .to_string(),
            description: match config.lang {
                Lang::Ja => {
                    "Windows Update やストアアプリの更新を、同じネットワーク上の\
                    他の PC と共有するために保存されているファイルです。削除しても、\
                    既に適用済みの更新には影響しません。必要になれば自動的に作り直されます。\
                    削除には管理者権限が必要です。"
                }
                Lang::En => {
                    "Files kept so Windows Update and Store app updates can be \
                    shared with other PCs on the same network. Deleting them does not \
                    affect updates already applied. They are recreated automatically when \
                    needed. Deleting them requires administrator privileges."
                }
            }
            .to_string(),
            // 実パスは NetworkService サービスアカウントのローカルプロファイル
            // 配下にある（KnownDir::DeliveryOptimizationCache の doc コメント
            // 参照）。グループポリシー DOModifyCacheDrive でキャッシュの保存先を
            // 変更している環境では、この固定パスは実体と一致せず走査結果が
            // 0件になる（エラーにはしない。他の基点が解決できないときと同じ
            // 「安全側に倒して黙って空にする」方針を踏襲する）。レジストリ
            // 照会による追従は本対応のスコープ外とし、必要になれば別 Issue と
            // する（A4 / Issue #43）。
            base: KnownDir::DeliveryOptimizationCache,
            match_kind: MatchKind::All,
            needs_admin: true,
            // system_temp / windows_update_cache と同じ理由で Review（既定
            // OFF・自動推奨なし）。解放できる容量が大きいことは「既定 ON に
            // してよい理由」にはならない（NF-SAF-01）。この Safety を Safe や
            // Caution に上げてはならない。
            safety: Safety::Review,
            age_threshold_days: None,
            // system_temp と同じ理由で None のまま。
            large_file_threshold_bytes: None,
            is_user_defined: false,
        },
    ]
}

/// macOS で、一時ファイルとキャッシュを推奨するまでの経過日数の既定値（日）。
///
/// macOS にはファイルのロックがなく、使用中のファイルも移動できてしまう。OS
/// 自身が一時領域を片付ける目安（3日間使われていないこと）に合わせる。
const DEFAULT_MACOS_IDLE_DAYS: u64 = 3;

/// macOS の組み込みルール（B1 / B3）。
///
/// 用途が同じルールは `id` を Windows と揃える。管理者権限が要る領域は対象に
/// しない（macOS では `needs_admin` なルールを持たない）。
fn macos_rules(config: &Config) -> Vec<Rule> {
    let lang = config.lang;
    let temp_days = config.age_threshold_days("user_temp", DEFAULT_MACOS_IDLE_DAYS);
    let cache_days = config.age_threshold_days("browser_cache", DEFAULT_MACOS_IDLE_DAYS);
    let large = Some(config.large_file_threshold_bytes);

    let mut rules = vec![
        Rule {
            id: "user_temp".to_string(),
            label: pick(lang, "一時ファイル", "Temporary files"),
            description: match lang {
                Lang::Ja => format!(
                    "アプリが処理の途中経過を書き出す一時ファイルの置き場です。\
                    必要になれば自動的に作り直されるため、削除しても設定やデータは失われません。\
                    {temp_days}日以内に更新されたものは、使用中の可能性があるため推奨から外します。"
                ),
                Lang::En => format!(
                    "Where apps write temporary files for work in progress. They are \
                    recreated automatically when needed, so deleting them does not lose \
                    your settings or data. Files updated within {temp_days} days may be in \
                    use and are excluded from the recommendation."
                ),
            },
            base: KnownDir::UserTemp,
            match_kind: MatchKind::All,
            needs_admin: false,
            safety: Safety::Safe,
            age_threshold_days: Some(temp_days),
            large_file_threshold_bytes: large,
            is_user_defined: false,
        },
        Rule {
            id: "browser_cache".to_string(),
            label: pick(lang, "アプリのキャッシュ", "App caches"),
            description: match lang {
                Lang::Ja => format!(
                    "ブラウザなどのアプリが、次回の表示や起動を速くするために保存している\
                    データです。削除しても書類や設定は消えず、必要になれば作り直されます。\
                    その分、次回の起動や表示が少し遅くなることがあります。macOS 自身のキャッシュは\
                    対象に含めません。{cache_days}日以内に更新されたものは推奨から外します。"
                ),
                Lang::En => format!(
                    "Data that browsers and other apps keep to open faster next time. \
                    Deleting it does not remove documents or settings, and it is recreated \
                    when needed, though the next launch may be a little slower. Caches that \
                    belong to macOS itself are never included. Items updated within \
                    {cache_days} days are excluded from the recommendation."
                ),
            },
            base: KnownDir::Cache,
            match_kind: MatchKind::All,
            needs_admin: false,
            safety: Safety::Safe,
            age_threshold_days: Some(cache_days),
            large_file_threshold_bytes: large,
            is_user_defined: false,
        },
        Rule {
            id: "xcode_derived_data".to_string(),
            label: pick(lang, "Xcode のビルドデータ", "Xcode build data"),
            description: pick(
                lang,
                "Xcode がビルドの途中で作る中間ファイルと索引です。ソースコードは含まれず、\
                次にビルドしたときに作り直されます。その分、次回のビルドは時間がかかります。",
                "Intermediate files and indexes Xcode creates while building. They do not \
                contain your source code and are recreated on the next build, which will take \
                longer.",
            ),
            base: KnownDir::XcodeDerivedData,
            match_kind: MatchKind::All,
            needs_admin: false,
            safety: Safety::Caution,
            age_threshold_days: None,
            large_file_threshold_bytes: None,
            is_user_defined: false,
        },
    ];

    // ゴミ箱・ログ・ダウンロードは Windows と文言も条件も同じ。
    rules.extend(
        windows_rules(config)
            .into_iter()
            .filter(|r| ["recycle_bin", "old_logs", "old_downloads"].contains(&r.id.as_str()))
            .map(|mut r| {
                if r.id == "recycle_bin" {
                    r.label = pick(lang, "ゴミ箱", "Trash");
                    r.description = r.description.replace("Recycle Bin", "Trash");
                }
                r
            }),
    );
    rules
}

fn pick(lang: Lang, ja: &str, en: &str) -> String {
    match lang {
        Lang::Ja => ja,
        Lang::En => en,
    }
    .to_string()
}

/// 走査・削除の対象となるルールを返す（F-SCAN-04 / A1 / Issue #40）。
///
/// `elevated` が `false` のときは `needs_admin` なルールを除外する。`true`
/// （＝A2 の昇格を経てユーザーが明示的に管理者権限を与えた）ときは含める。
/// 判定は [`Rule::is_permitted`] に一本化し、GUI 側の「管理者権限が必要」
/// 表示（`gui/src/components/Sidebar.tsx`）とは厳密な補集合の関係を保つ。
pub fn scannable_rules(os: Os, config: &Config, elevated: bool) -> Vec<Rule> {
    builtin_rules(os, config)
        .into_iter()
        .filter(|r| r.is_permitted(elevated))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn macos_rules_never_need_admin_and_use_macos_wording() {
        for lang in [Lang::Ja, Lang::En] {
            let config = Config {
                lang,
                ..Config::default()
            };
            let rules = builtin_rules(Os::Macos, &config);
            let ids: Vec<&str> = rules.iter().map(|r| r.id.as_str()).collect();
            assert_eq!(
                ids,
                [
                    "user_temp",
                    "browser_cache",
                    "xcode_derived_data",
                    "recycle_bin",
                    "old_logs",
                    "old_downloads"
                ]
            );
            for rule in rules {
                assert!(!rule.needs_admin, "id={}", rule.id);
                for word in ["Windows", "Recycle Bin", "Explorer", "エクスプローラー"] {
                    assert!(!rule.label.contains(word), "id={}", rule.id);
                    assert!(!rule.description.contains(word), "id={}", rule.id);
                }
            }
        }
    }

    #[test]
    fn safety_ordered_by_risk_ascending() {
        assert!(Safety::Safe < Safety::Caution);
        assert!(Safety::Caution < Safety::Review);
    }

    #[test]
    fn builtin_rules_have_stable_unique_ids() {
        let rules = builtin_rules(Os::Windows, &Config::default());
        let ids: HashSet<&str> = rules.iter().map(|r| r.id.as_str()).collect();
        let expected: HashSet<&str> = [
            "user_temp",
            "browser_cache",
            "thumbnail_cache",
            "recycle_bin",
            "old_logs",
            "old_downloads",
            "system_temp",
            "windows_update_cache",
            "delivery_optimization_cache",
        ]
        .into_iter()
        .collect();
        assert_eq!(ids, expected);
        assert_eq!(rules.len(), expected.len(), "id が重複していない");
    }

    #[test]
    fn every_rule_has_non_empty_id_label_description() {
        for rule in builtin_rules(Os::Windows, &Config::default()) {
            assert!(!rule.id.is_empty());
            assert!(!rule.label.is_empty());
            assert!(!rule.description.is_empty());
        }
    }

    #[test]
    fn builtin_rules_cover_all_safety_levels() {
        let rules = builtin_rules(Os::Windows, &Config::default());
        assert!(rules.iter().any(|r| r.safety == Safety::Safe));
        assert!(rules.iter().any(|r| r.safety == Safety::Caution));
        assert!(rules.iter().any(|r| r.safety == Safety::Review));
    }

    #[test]
    fn needs_admin_rules_are_excluded_unless_elevated() {
        let config = Config::default();
        let rules = builtin_rules(Os::Windows, &config);
        let mut admin_ids: Vec<&str> = rules
            .iter()
            .filter(|r| r.needs_admin)
            .map(|r| r.id.as_str())
            .collect();
        admin_ids.sort_unstable();
        assert_eq!(
            admin_ids,
            vec![
                "delivery_optimization_cache",
                "system_temp",
                "windows_update_cache",
            ]
        );

        let not_elevated = scannable_rules(Os::Windows, &config, false);
        assert_eq!(not_elevated.len(), rules.len() - admin_ids.len());
        assert!(
            not_elevated
                .iter()
                .all(|r| !admin_ids.contains(&r.id.as_str()))
        );

        let elevated = scannable_rules(Os::Windows, &config, true);
        assert_eq!(elevated.len(), rules.len(), "昇格時は全ルールが対象になる");
        for id in &admin_ids {
            assert!(elevated.iter().any(|r| &r.id == id));
        }
    }

    #[test]
    fn admin_rules_are_all_review() {
        // needs_admin なルールはすべて Safety::Review であること。管理者
        // 領域を既定 ON にしないための原則（system_temp のコメント参照）が、
        // ルールが増えても崩れないことの一般化した退行テスト（A3 / Issue #42、
        // A4 / Issue #43）。
        for rule in builtin_rules(Os::Windows, &Config::default())
            .into_iter()
            .filter(|r| r.needs_admin)
        {
            assert_eq!(
                rule.safety,
                Safety::Review,
                "id={} は needs_admin なのに Safety::Review でない",
                rule.id
            );
        }
    }

    #[test]
    fn is_permitted_truth_table() {
        let admin_rule = rule_with(true, Safety::Review);
        let normal_rule = rule_with(false, Safety::Safe);

        assert!(!admin_rule.is_permitted(false));
        assert!(admin_rule.is_permitted(true));
        assert!(normal_rule.is_permitted(false));
        assert!(normal_rule.is_permitted(true));
    }

    #[test]
    fn may_touch_admin_area_truth_table() {
        let admin_rule = rule_with(true, Safety::Review);
        let normal_rule = rule_with(false, Safety::Safe);

        // needs_admin なルールは、昇格しているときだけ管理者領域に触れてよい。
        assert!(!admin_rule.may_touch_admin_area(false));
        assert!(admin_rule.may_touch_admin_area(true));

        // needs_admin でないルールは、昇格していても管理者領域には触れられ
        // ない（環境変数の設定ミス等に対する安全網。Issue #40）。
        assert!(!normal_rule.may_touch_admin_area(false));
        assert!(!normal_rule.may_touch_admin_area(true));
    }

    #[test]
    fn system_temp_stays_review() {
        // system_temp の Safety を Safe / Caution へ引き上げてはならない
        // （NF-SAF-01。管理者領域を既定 ON にしないための二重防御の一部）。
        let rules = builtin_rules(Os::Windows, &Config::default());
        let system_temp = rules.iter().find(|r| r.id == "system_temp").unwrap();
        assert_eq!(system_temp.safety, Safety::Review);
    }

    fn rule_with(needs_admin: bool, safety: Safety) -> Rule {
        Rule {
            id: "test_rule".to_string(),
            label: "テストルール".to_string(),
            description: "テスト用".to_string(),
            base: crate::platform::KnownDir::UserTemp,
            match_kind: MatchKind::All,
            needs_admin,
            safety,
            age_threshold_days: None,
            large_file_threshold_bytes: None,
            is_user_defined: false,
        }
    }

    #[test]
    fn default_config_keeps_the_specified_age_thresholds() {
        for rule in builtin_rules(Os::Windows, &Config::default()) {
            let expected = match rule.id.as_str() {
                "old_logs" => Some(180),
                "old_downloads" => Some(90),
                _ => None,
            };
            assert_eq!(
                rule.age_threshold_days, expected,
                "id={} の age_threshold_days",
                rule.id
            );
        }
    }

    #[test]
    fn config_overrides_age_threshold_and_label() {
        let mut config = Config::default();
        config.age_thresholds.insert("old_logs".to_string(), 30);

        let rules = builtin_rules(Os::Windows, &config);
        let old_logs = rules.iter().find(|r| r.id == "old_logs").unwrap();

        assert_eq!(old_logs.age_threshold_days, Some(30));
        assert!(!old_logs.label.contains("180"));
        assert!(old_logs.label.contains("30"));
        assert!(!old_logs.description.contains("180"));
        assert!(old_logs.description.contains("30"));

        // 上書きしていない old_downloads は既定値のまま。
        let old_downloads = rules.iter().find(|r| r.id == "old_downloads").unwrap();
        assert_eq!(old_downloads.age_threshold_days, Some(90));
    }

    #[test]
    fn age_threshold_is_clamped_to_the_safe_range() {
        let mut config = Config::default();
        config.age_thresholds.insert("old_logs".to_string(), 0);
        config
            .age_thresholds
            .insert("old_downloads".to_string(), 99999);

        let rules = builtin_rules(Os::Windows, &config);
        let old_logs = rules.iter().find(|r| r.id == "old_logs").unwrap();
        let old_downloads = rules.iter().find(|r| r.id == "old_downloads").unwrap();

        assert_eq!(
            old_logs.age_threshold_days,
            Some(crate::config::AGE_THRESHOLD_MIN_DAYS)
        );
        assert_eq!(
            old_downloads.age_threshold_days,
            Some(crate::config::AGE_THRESHOLD_MAX_DAYS)
        );
    }

    #[test]
    fn rule_text_does_not_contain_a_raw_windows_path() {
        for rule in builtin_rules(Os::Windows, &Config::default()) {
            assert!(!rule.label.contains(':'), "id={}", rule.id);
            assert!(!rule.label.contains('\\'), "id={}", rule.id);
            assert!(!rule.description.contains(':'), "id={}", rule.id);
            assert!(!rule.description.contains('\\'), "id={}", rule.id);
        }
    }

    #[test]
    fn large_file_threshold_bytes_is_populated_from_config() {
        // C2 / Issue #48: Config::large_file_threshold_bytes をルールへ
        // 持ち込むルール（user_temp / browser_cache / old_logs / old_downloads）
        // では、設定値がそのまま反映されること。
        let config = Config {
            large_file_threshold_bytes: 12_345,
            ..Config::default()
        };
        let rules = builtin_rules(Os::Windows, &config);

        let with_threshold = ["user_temp", "browser_cache", "old_logs", "old_downloads"];
        for id in with_threshold {
            let rule = rules.iter().find(|r| r.id == id).unwrap();
            assert_eq!(rule.large_file_threshold_bytes, Some(12_345), "id={id}");
        }
    }

    #[test]
    fn en_lang_translates_labels_and_descriptions_but_keeps_ids() {
        // F-I18N-01 / Issue #58: 言語を切り替えても id 集合・順序は変わらず、
        // label / description だけが文言として変わること。
        let ja_rules = builtin_rules(Os::Windows, &Config::default());
        let en_config = Config {
            lang: Lang::En,
            ..Config::default()
        };
        let en_rules = builtin_rules(Os::Windows, &en_config);

        let ja_ids: Vec<&str> = ja_rules.iter().map(|r| r.id.as_str()).collect();
        let en_ids: Vec<&str> = en_rules.iter().map(|r| r.id.as_str()).collect();
        assert_eq!(ja_ids, en_ids, "id の集合・順序は言語に依存しない");

        let ja_user_temp = ja_rules.iter().find(|r| r.id == "user_temp").unwrap();
        let en_user_temp = en_rules.iter().find(|r| r.id == "user_temp").unwrap();
        assert_ne!(ja_user_temp.label, en_user_temp.label);
        assert_ne!(ja_user_temp.description, en_user_temp.description);
        assert!(en_user_temp.label.is_ascii(), "英語ラベルは ASCII のはず");
        assert!(
            en_user_temp.description.is_ascii(),
            "英語の説明文は ASCII のはず"
        );
    }
}
