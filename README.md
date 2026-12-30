# pc-cleaner

Windows と macOS に対応した、手動選択型のディスク掃除ツール。Rust 製。

一般的なディスク掃除ツールは削除候補の一覧を提示するだけで「不要か否か」の判定をユーザーに丸投げしがちです。pc-cleaner はこれを避けるため、各候補に「何を・なぜ・どれだけ削除するのか」を必ず付与し、ユーザーが「白紙から選ぶ」のではなく「ツールの推奨をレビューして微調整する」立場になれることを目指しています。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/gui-dark.png">
  <img src="docs/images/gui-light.png" alt="見つかった項目の一覧。分類ごとの容量と、選んだ項目の判定の理由・場所を表示している">
</picture>

## できること

| 機能 | Windows | macOS |
|------|:---:|:---:|
| 一時ファイル・キャッシュ・古いログ・古いダウンロード・ゴミ箱の走査 | ✓ | ✓ |
| サムネイルキャッシュ | ✓ | — |
| Xcode のビルドデータ | — | ✓ |
| ゴミ箱への移動と、元の場所への復元 | ✓ | ✓ |
| 履歴・削除ログ・ルールの追加（`rules.json`） | ✓ | ✓ |
| 管理者権限が必要な領域（Windows Update のファイルなど） | ✓ | — |
| 定期実行（CLI） | ✓ | — |

Linux には未対応です（[#45](https://github.com/sugiyan97/pc-cleaner/issues/45)）。

## 設計方針

- **判定支援を核とする**：安全度（Safe / Caution / Review）による既定選択、経過日数・容量などのメタ情報、推奨理由の提示によって、ユーザーの判断を支援する。
- **誤削除を防ぐ**：削除はゴミ箱経由を既定とし、実行の前に必ず内容を示す（CLI はドライラン、GUI は確認画面）。対象は許可リスト方式（明示的に定義したルールに合致するもののみ）に限定する。
- **OS 依存を閉じ込める**：OS 固有の知識は `Platform` trait の裏に隠蔽し、固有実装を OS ごとの1ファイル（`core/src/platform/windows.rs` / `macos.rs`）に隔離する。
- **CLI/GUI で挙動を共有する**：判定・走査・削除ロジックは UI 非依存の `core` crate に集約し、CLI・GUI はいずれも `core` を呼び出すだけの薄い層とする。

詳細は [`docs/requirements.md`](docs/requirements.md)（要件定義書）を参照してください。初版スコープ外の将来対応は同書「8. 将来拡張要件」にまとめており、個別の項目は [Issues](https://github.com/sugiyan97/pc-cleaner/issues) で管理しています。

## インストール

### Windows

Rust のビルド環境は不要です。[Releases](https://github.com/sugiyan97/pc-cleaner/releases) ページから最新版の実行ファイルをダウンロードし、そのまま実行してください（インストーラなし、単一の `.exe`）。

- `pc-cleaner-<tag>-windows-x86_64.exe` … CLI（検証・自動化用）
- `pc-cleaner-gui-<tag>-windows-x86_64.exe` … GUI（手動選択 UI。通常はこちらを使う）

署名は行っていないため（[#57](https://github.com/sugiyan97/pc-cleaner/issues/57)）、初回起動時に Windows Defender SmartScreen の警告が出ることがあります。GUI の表示には、Windows 11 と更新済みの Windows 10 に標準で入っている WebView2 ランタイムを使います。

### macOS

v0.2.0 から、macOS 11 以降に対応しています（Intel / Apple シリコン両対応）。[Releases](https://github.com/sugiyan97/pc-cleaner/releases) から次のファイルをダウンロードしてください。

- `pc-cleaner-gui-<tag>-macos-universal.dmg` … GUI。開いて「アプリケーション」へコピーする
- `pc-cleaner-<tag>-macos-universal` … CLI。`chmod +x` で実行できるようにして使う

Apple の公証を受けていないため、初回は起動が止められます。一度開いたあと「システム設定」>「プライバシーとセキュリティ」で「このまま開く」を選んでください。

ゴミ箱の中身も調べたい場合は、同じ画面の「フルディスクアクセス」で PC Cleaner を許可してください。許可しなくても、他の項目の走査とゴミ箱への移動はできます。

### その他

ソースからビルドしたい場合、または Linux で `core` を使う場合は「[開発](#開発)」を参照してください。

## 使い方

### GUI

GUI（実行バイナリ名 `pc-cleaner-gui`）は、起動するとすぐに Safe ルールを走査し、おすすめの項目を選択した状態で一覧を出します。

1. 一覧を確認し、残したいものの選択を外す。項目を選ぶと、判定の理由と場所を確認できます。上部の「すべて」で Caution / Review の項目も調べられます。
2. 「ゴミ箱に移動」を押し、件数・容量・内訳を確認して実行する。直後の「元に戻す」か「履歴」から、元の場所に戻せます。

<img src="docs/images/gui-confirm.png" width="720" alt="実行前の確認画面。件数・容量と、種類別・サイズ別の内訳を表示している">

ゴミ箱を通さない「完全に削除」では、件数の入力を求めます。日数の目安・ルールごとの既定・表示言語（日本語 / 英語）などは「設定」で変えられ、`config.json` に保存されます。

### CLI

CLI の実行バイナリ名は `pc-cleaner` です（Releases の配布物を使う場合は、ダウンロードしたファイル名で読み替えてください）。

```sh
pc-cleaner scan               # Safe ルールを走査して一覧表示（削除しない）
pc-cleaner scan --all         # Caution / Review も含めて走査
pc-cleaner clean --dry-run    # 削除予定のプレビューのみ表示
pc-cleaner clean              # ゴミ箱経由で削除を実行
pc-cleaner clean --permanent  # 確認の上、完全削除（復旧不可）
pc-cleaner scan --admin       # 管理者権限が必要な領域も対象にする（UAC の確認を経て管理者として起動し直す）
pc-cleaner log                # 削除ログ（いつ何を削除したか）を表示する
pc-cleaner log --run <RUN_ID> # 指定した実行分のみ表示する
pc-cleaner scan --format json                       # 走査結果を JSON で標準出力へ
pc-cleaner clean --dry-run --format csv --output plan.csv  # 削除予定を CSV でファイルへ書き出す
pc-cleaner restore                    # ゴミ箱の復元候補を一覧表示するだけ（何も変更しない）
pc-cleaner restore --run <RUN_ID> --yes   # 指定した実行分をまとめて元の場所へ復元する
pc-cleaner schedule install            # タスクスケジューラへ登録（毎日 03:00・Safe のみ・ゴミ箱経由）
pc-cleaner schedule install --weekly --time 09:00 --dry-run  # 登録内容だけ確認（実際には登録しない）
pc-cleaner schedule status             # 登録状況を表示する
pc-cleaner schedule uninstall          # 登録を削除する
```

#### 削除ログ（`log`）

`log` は `clean` の実行結果を記録した削除ログ（`<config_dir>/deletion_log.jsonl`）を表示するだけで、何も削除しません。誤削除が起きた際の追跡用に、実行のたびにパス付きで項目単位の記録を残します（既定で有効。無効化する場合は `config.json` の `audit_log_enabled` を `false` にするか、GUI の設定で「削除ログを記録する」をオフにしてください）。

#### 機械可読出力（`--format` / `--output`）

`--format json|csv` はレビューや自動化連携向けに走査結果・削除計画を機械可読な形で出力するだけで、削除の実行可否そのものは変えません（`--format json` を付けても `clean` は通常どおり削除を実行します。プレビューだけが欲しい場合は `--dry-run` と併用してください）。`--output` を省略すると標準出力に出力し、その際は自動化のパイプを壊さないよう一覧やサマリなどの人間向け出力は表示しません。

#### 復元（`restore`）

`restore` は誤ってゴミ箱送りにしてしまった項目を元の場所へ戻すための導線です。

- ゴミ箱の中身と削除ログを突き合わせ、pc-cleaner が削除したと確認できるものだけを既定の対象にします。`--all-trash` を付けると、他アプリが削除した可能性があるものも含めて一覧・対象にします。
- 既定では一覧表示のみで何も変更せず、`--yes` を付けたときだけ実際に復元します。
- 復元先に既に同名のファイルがある場合は上書きせず、その項目だけスキップします。
- GUI では「履歴」の各行にある「元に戻す」ボタンから、その実行分をまとめて復元できます。

#### 管理者権限領域（`--admin`、Windows のみ）

`--admin` は未昇格の場合、UAC の確認画面を経て管理者権限で起動し直し、元のプロセスは終了します。`ShellExecuteW` で新しいコンソールウィンドウが開くため、出力は新しいウィンドウに表示され、処理完了と同時に閉じます。出力を確認したい場合は、あらかじめ管理者としてターミナルを開いてから `pc-cleaner` を実行してください（この場合 `--admin` は不要です）。

昇格すると、管理者権限が必要な領域（`system_temp` = `C:\Windows\Temp`）も走査・削除の対象になります。ただし既定では選択されず（Safety: Review）、内容を確認したうえで手動で選択する必要があります。

#### 定期実行（`schedule`、Windows のみ）

`schedule` は Windows のタスクスケジューラと連携し、無人の状態で定期的に自動掃除するための導線です（`install` は既存タスクがあれば内容を更新します）。登録される内容は常に `pc-cleaner clean --scheduled`（Safe ルールのみ・ゴミ箱経由・管理者権限不要）に固定されており、`--all` / `--permanent` / `--admin` を組み合わせることはできません。`--weekly` を付けない場合は毎日、付けた場合は毎週日曜日に実行します。

## ルール定義ファイル（`rules.json`）

`<config_dir>/rules.json` を置くと、組み込みルールの一部設定を上書きしたり、独自のルールを追加したりできます（無効化する場合は `config.json` の `user_rules_enabled` を `false` にするか、GUI の設定で「ルール定義ファイルを使う」をオフにしてください）。

```json
{
  "schema_version": 1,
  "overrides": {
    "old_logs": { "age_threshold_days": 365 }
  },
  "rules": [
    {
      "id": "my_app_cache",
      "label": "MyApp のキャッシュ",
      "description": "MyApp が再生成する一時データです。",
      "base": "LocalAppData",
      "match": { "kind": "Extension", "extensions": ["tmp", "cache"] },
      "safety": "Caution"
    }
  ]
}
```

安全のため、次の制約があります（ファイルからこれらを変更しようとした記述は無視され、`pc-cleaner scan`/`clean` 実行時に警告として表示されます）。

- `needs_admin` はファイルから変更できません（管理者権限領域を無確認で対象化させないため）。
- `base` に指定できるのは `UserTemp` / `LocalAppData` / `Cache` / `Downloads` / `ThumbnailCache` のみです。管理者権限領域やゴミ箱は指定できません。macOS では `LocalAppData` が `~/Library/Application Support`、`Cache` が `~/Library/Caches` を指し、`ThumbnailCache` は使えません。
- `overrides` の `safety` はリスクを下げる方向（例: `Review` → `Safe`）には変更できません。ユーザー定義ルール（`rules`）は `safety: Safe` を指定できません（既定 `Review`、`Caution` まで昇格可）。
- ユーザー定義ルールは最大32件までです。

ファイルが存在しない・壊れている場合は組み込みルールのみで動作し、個別のルール記述に誤りがある場合もそのルールだけを無視して続行します。

## 開発

以下はソースからビルドする場合や、コントリビュートする場合の情報です。実行ファイルを使うだけであれば上記の「[インストール](#インストール)」を参照してください。

### 構成

Cargo workspace で、3つの crate から成ります。

- `core` … ロジック本体（UI 非依存）。ルール定義と `rules.json` の解決（`rule.rs` / `ruleset.rs`）、走査と候補エントリ（`scan.rs` / `entry.rs`）、推奨判定（`recommend.rs`、純粋関数）、「走査 → プレビュー → 実行」を型で強制する削除実行（`delete.rs`）、削除ログとの突き合わせによる復元（`restore.rs`）、設定の JSON 永続化（`config.rs`）、CLI/GUI 共通の表示フォーマッタ（`format.rs`）、OS 固有知識を隠蔽する `Platform` trait（`platform/`。Windows・macOS の実装と他 OS 向け最小スタブ）を含む。
- `cli` … 薄い CLI（実行バイナリ名 `pc-cleaner`）。
- `gui` … Tauri 2 + React による GUI（実行バイナリ名 `pc-cleaner-gui`）。`gui/src-tauri` が Rust 側（crate）、`gui/src` が画面、`gui/e2e` が E2E テスト。

各モジュールの責務・機能要件の詳細は [`docs/requirements.md`](docs/requirements.md) を参照してください。

初版実装は [Issue #2](https://github.com/sugiyan97/pc-cleaner/issues/2)（親 Issue）以下の Sub Issue で管理し、完了済みです。以降の不具合対応・将来対応は [Issues](https://github.com/sugiyan97/pc-cleaner/issues) で管理しています。

### ビルド・テスト

Rust 1.92 以降が必要です（`Cargo.toml` の `rust-version` を参照）。

```sh
cargo build --workspace
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo fmt --all -- --check
```

OS 固有のコードと依存は `core/src/platform/` の OS 別ファイルに限っています。CI（GitHub Actions）は `windows-latest` と `macos-latest` で上記コマンドを、`ubuntu-latest` で画面側の検査を実行します。

実際のゴミ箱を使う macOS のテストは、普段は実行されません。`cargo test -p pc-cleaner-core -- --ignored` で、テスト用のファイルをゴミ箱へ移して戻すところまで確かめられます。

### ソースから実行する

GUI には Node.js（24.22.1 以降の 24 系を推奨）と pnpm が必要です。

```sh
cd gui
pnpm install
pnpm tauri dev      # 自分のファイルを実際に走査する
pnpm sandbox        # 一時フォルダに用意したサンプルだけを使う
```

見た目や操作の確認には `pnpm sandbox` を使ってください。走査・削除・ゴミ箱・設定のすべてが一時フォルダ（`pc-cleaner-sandbox`）の中で完結し、自分のファイルには触れません。フォルダを消すと、次の起動時にサンプルを作り直します。フォルダに `windows` または `macos` と書いた `os.txt` を置くと、その OS 向けの画面になります。

配布用と同じアプリは `pnpm tauri build` で作れます。`cargo build --release` だけでは、画面が実行ファイルに組み込まれません。

### GUI のテスト

```sh
cd gui
pnpm lint && pnpm fmt:check && pnpm test   # 静的検査と単体テスト
pnpm e2e:build && pnpm e2e                 # ビルドした実物のアプリを操作する E2E
```

E2E の内容と書き方は [`gui/e2e/README.md`](gui/e2e/README.md) を参照してください。CI では Windows で E2E を実行します。macOS での E2E は手元で実行してください。

### Windows 向けの確認用ビルド

PR の CI（`package` ジョブ）は、リリースと同じ手順で作った `.exe` を成果物 `windows` として 14 日間残します。DLL は不要で、`.exe` だけで起動できます。Windows 実機での確認にはこれを使ってください。

### macOS からの Windows 向けクロスビルド（ローカル動作確認用）

Windows 実機を持たない場合でも、`.exe` を手元でビルドすることは可能です。

```sh
brew install mingw-w64
rustup target add x86_64-pc-windows-gnu
(cd gui && pnpm install)
scripts/build-windows.sh
```

`dist/windows-local/` に `pc-cleaner-*.exe` / `pc-cleaner-gui-*.exe` / `WebView2Loader.dll` が出力されます。GUI は DLL と同じフォルダに置いて起動してください。生成したファイルを Windows 実機・VM に転送すれば動作確認できます。

注意点：

- 公式リリース（`.github/workflows/release.yml`）は `windows-latest` 上で **msvc** ターゲット向けにビルドしています。ここで作るのは **gnu** ターゲット（mingw-w64）向けのビルドで、配布物と完全に同一のバイナリではありません（基本的な動作は同等ですが、リンカ・ランタイムが異なります）。
- リンカ設定は `.cargo/config.toml` の `[target.x86_64-pc-windows-gnu]` に定義済みです。他のターゲットやネイティブ Windows / CI のビルドには影響しません。

### リリース手順（メンテナ向け）

`v*.*.*` 形式の Git タグ（例：`v0.1.0`）を push すると、`.github/workflows/release.yml` が Windows・macOS 向けのリリースビルドを作成し、GitHub Release として公開します（上記「インストール」の配布物はここで作られます。署名・インストーラは対象外。`docs/requirements.md`「8. 将来拡張要件」E3 の初版範囲）。

タグの値は `Cargo.toml` の `[workspace.package] version` と一致している必要があり、一致しない場合はワークフローが失敗します。リリース手順：

1. `Cargo.toml` の `[workspace.package] version` を更新するコミットを作成する
2. `git tag v<version>` でタグを付け、`git push origin v<version>` で push する
3. Actions が `pc-cleaner-<tag>-windows-x86_64.exe` / `pc-cleaner-gui-<tag>-windows-x86_64.exe` と、macOS 向けの CLI・dmg をビルドし、GitHub Release に添付する（リリースノートには、どのファイルを選ぶかの案内（`scripts/release-notes.sh`）と、自動生成の変更点が載る）

## ライセンス

[MIT](LICENSE)
