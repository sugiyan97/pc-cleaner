#!/usr/bin/env bash
# Windows 上で、配布用の .exe（CLI と GUI）を作って dist/ に置く。
# リリースと CI の両方で使う。どちらの .exe も、単体で起動できる。
#
# 使い方: scripts/package-windows.sh <ファイル名に入れる版>
set -euo pipefail

label="$1"
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Visual C++ のランタイム DLL を組み込む。GUI は tauri が同じことをする。
RUSTFLAGS="-C target-feature=+crt-static" cargo build --release -p pc-cleaner-cli --target-dir target/cli
# 画面を実行ファイルに組み込むため、GUI は `cargo build` ではなく tauri でビルドする。
(cd gui && pnpm tauri build --no-bundle)

cli=target/cli/release/pc-cleaner.exe
gui=target/release/pc-cleaner-gui.exe
scripts/check-windows-dlls.sh "$cli" "$gui"

mkdir -p dist
cp "$cli" "dist/pc-cleaner-${label}-windows-x86_64.exe"
cp "$gui" "dist/pc-cleaner-gui-${label}-windows-x86_64.exe"
