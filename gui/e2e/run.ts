import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// spec ごとに一時フォルダとポートを分け、並べて実行する。アプリは一時フォルダ
// の中にサンドボックスを作るため、互いのファイルに触れない。
// 使い方: pnpm e2e [spec 名...]（例: pnpm e2e clean history）
const specDir = path.join(import.meta.dirname, "specs");
const FIRST_PORT = 4445;

const wanted = process.argv.slice(2);
const specs = fs
  .readdirSync(specDir)
  .filter((file) => file.endsWith(".e2e.ts"))
  .filter((file) => wanted.length === 0 || wanted.some((name) => file.startsWith(name)));
if (specs.length === 0) throw new Error(`no spec matches: ${wanted.join(", ")}`);

function run(spec: string, port: number): Promise<boolean> {
  // Windows の一時フォルダは短縮名（RUNNER~1 など）のことがあるため、正式な名前にする。
  const temp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "pc-cleaner-wdio-")));
  const wdio = path.join(import.meta.dirname, "../node_modules/@wdio/cli/bin/wdio.js");
  const args = [wdio, "run", path.join(import.meta.dirname, "wdio.conf.ts")];
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [...args, "--spec", path.join(specDir, spec)], {
      env: {
        ...process.env,
        TMPDIR: temp,
        TEMP: temp,
        TMP: temp,
        // WebView2 のデータも分ける。同じ場所だと、並べて起動したときに取り合う。
        WEBVIEW2_USER_DATA_FOLDER: path.join(temp, "webview2"),
        TAURI_WEBDRIVER_PORT: String(port),
      },
    });
    let output = "";
    child.stdout.on("data", (data) => (output += data));
    child.stderr.on("data", (data) => (output += data));
    child.on("close", (code) => {
      console.log(`===== ${spec}: ${code === 0 ? "passed" : "FAILED"}\n${output}`);
      try {
        fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      } catch (error) {
        // 終了直後の WebView2 がまだつかんでいることがある。結果には影響しない。
        console.warn(`could not remove ${temp}: ${error}`);
      }
      resolve(code === 0);
    });
  });
}

const results = await Promise.all(specs.map((spec, i) => run(spec, FIRST_PORT + i)));
if (results.includes(false)) process.exitCode = 1;
