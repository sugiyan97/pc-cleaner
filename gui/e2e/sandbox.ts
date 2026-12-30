import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** アプリの e2e ビルドが使う場所（gui/src-tauri/src/sandbox.rs の ROOT_NAME）。 */
const root = path.join(os.tmpdir(), "pc-cleaner-e2e");
const KB = 1024;
const MB = 1024 * KB;

export const at = (file: string) => path.join(root, file);
/** 画面に出る形（Windows では `\\` 区切り）の場所。 */
export const shown = (file: string) => file.split("/").join(path.sep);
export const exists = (file: string) => fs.existsSync(at(file));
export const readJson = (file: string) => JSON.parse(fs.readFileSync(at(file), "utf8"));

export interface Fixture {
  /** 場所 → [サイズ, 最終更新からの日数]。サイズの代わりに中身も書ける。 */
  files: Record<string, [number | string, number]>;
  os?: "macos" | "windows";
  config?: Record<string, unknown>;
  rules?: unknown;
}

/** 安全・注意・要確認が一通りそろった、標準のサンプル。 */
export const standard: Fixture["files"] = {
  "caches/OldApp/data": [4 * MB, 10],
  "caches/RecentApp/data": [2 * MB, 1],
  "caches/com.apple.Safari/data": [9 * MB, 30],
  "temp/export.tmp": [1 * MB, 8],
  "derived_data/Project/index": [8 * MB, 20],
  "logs/App/old.log": [512 * KB, 200],
  "logs/App/new.log": [100 * KB, 5],
  "downloads/manual.pdf": [3 * MB, 120],
  "downloads/fresh.pdf": [1 * MB, 1],
  "recycle_bin/trashed.txt": [6 * KB, 2],
};

export function write(file: string, content: number | string, ageDays: number) {
  const target = at(file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, typeof content === "string" ? content : "");
  // 中身のない（実際には容量を使わない）ファイルにする。
  if (typeof content === "number") fs.truncateSync(target, content);
  const modified = new Date(Date.now() - ageDays * 86_400_000 - 60_000);
  fs.utimesSync(target, modified, modified);
}

const isWindows = process.platform === "win32";
/** Windows のアクセス権で「全員」を表す識別子。 */
const EVERYONE = "*S-1-1-0";
const icacls = (...args: string[]) => execFileSync("icacls", args, { stdio: "ignore" });

/**
 * フォルダの権限を外す。`unlock` で戻す。
 * - `read`: 中を見られない
 * - `change`: 中のものを追加・移動・削除できない
 */
export function lock(dir: string, denied: "read" | "change") {
  const target = at(dir);
  if (!isWindows) return fs.chmodSync(target, denied === "read" ? 0o000 : 0o555);
  if (denied === "read") return icacls(target, "/deny", `${EVERYONE}:(RD)`);
  // Windows では、親が拒否していても、項目自身が許せば移動や削除ができる。
  for (const name of fs.readdirSync(target))
    icacls(path.join(target, name), "/deny", `${EVERYONE}:(DE)`);
  icacls(target, "/deny", `${EVERYONE}:(WD,AD,DC)`);
}

export function unlock(dir: string) {
  if (isWindows) icacls(at(dir), "/remove:d", EVERYONE, "/T", "/C");
  else fs.chmodSync(at(dir), 0o755);
}

export function prepare({ files, os: system = "macos", config, rules }: Fixture) {
  for (const dir of ["caches", "recycle_bin", "config"]) if (exists(dir)) unlock(dir);
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  fs.mkdirSync(at("config"), { recursive: true });
  fs.writeFileSync(at("os.txt"), system);
  for (const [file, [content, ageDays]] of Object.entries(files)) write(file, content, ageDays);
  if (config) fs.writeFileSync(at("config/config.json"), JSON.stringify(config));
  if (rules) fs.writeFileSync(at("config/rules.json"), JSON.stringify(rules));
}
