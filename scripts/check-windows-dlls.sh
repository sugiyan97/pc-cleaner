#!/usr/bin/env bash
# 配布する .exe が、利用者に用意してもらう必要のある DLL を使っていないことを
# 確かめる。使っていると、.exe だけを受け取った環境では起動しない。
#
# 使い方: scripts/check-windows-dlls.sh <exe>...
set -euo pipefail

for exe in "$@"; do
  imports=$(objdump -p "$exe" | sed -n 's/.*DLL Name: *//p' | tr -d '\r' | sort -fu)
  if [ -z "$imports" ]; then
    echo "error: $exe の DLL の一覧を読み取れませんでした。" >&2
    exit 1
  fi
  if extra=$(grep -iE '^(WebView2Loader|vcruntime|msvcp|libgcc|libstdc|libwinpthread)' <<<"$imports"); then
    echo "error: $exe は次の DLL がないと起動しません:" >&2
    echo "$extra" >&2
    exit 1
  fi
  echo "ok: $exe"
done
