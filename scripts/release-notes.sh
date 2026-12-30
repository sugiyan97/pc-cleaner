#!/usr/bin/env bash
# リリースページの先頭に載せる「どれを選ぶか」の案内を、標準出力へ書き出す。
# dist を渡すと、案内するファイルがそろっていることも確かめる。
#
# 使い方: scripts/release-notes.sh <tag> [dist]
set -euo pipefail

tag=${1:?"使い方: $0 <tag> [dist]"}
dist=${2:-}
base="https://github.com/${GITHUB_REPOSITORY:-sugiyan97/pc-cleaner}"

win_gui="pc-cleaner-gui-$tag-windows-x86_64.exe"
mac_gui="pc-cleaner-gui-$tag-macos-universal.dmg"
win_cli="pc-cleaner-$tag-windows-x86_64.exe"
mac_cli="pc-cleaner-$tag-macos-universal"

if [ -n "$dist" ]; then
  for file in "$win_gui" "$mac_gui" "$win_cli" "$mac_cli"; do
    if [ ! -f "$dist/$file" ]; then
      echo "error: $dist に $file がありません。" >&2
      exit 1
    fi
  done
fi

link() { echo "[$1]($base/releases/download/$tag/$1)"; }

cat <<EOF
## ダウンロード

**普段の掃除に使う場合は、お使いの OS の「アプリ」を1つだけ**ダウンロードしてください。

| | Windows | macOS（11 以降） |
|---|---|---|
| **アプリ**（画面で操作） | $(link "$win_gui") | $(link "$mac_gui") |
| コマンド版（自動化・定期実行向け） | $(link "$win_cli") | $(link "$mac_cli") |

- アプリとコマンド版は別々に動きます。アプリを使うのに、コマンド版は要りません。
- コマンド版は、ダブルクリックしても画面が出ません。ターミナルから使います。定期実行の登録は Windows のみ対応しています。
- 署名をしていないため、初めて開くときに警告が出ます。開き方は [README の「インストール」]($base/blob/$tag/README.md#インストール) をご覧ください。

EOF
