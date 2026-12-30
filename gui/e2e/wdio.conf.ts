import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const binary = `pc-cleaner-gui${process.platform === "win32" ? ".exe" : ""}`;

// ビルドしたアプリの実物を、`e2e` feature で組み込んだ WebDriver サーバー
// 経由で操作する。先に `pnpm e2e:build` でビルドしておくこと。
export const config: WebdriverIO.Config = {
  runner: "local",
  specs: ["./specs/**/*.e2e.ts"],
  tsConfigPath: path.join(import.meta.dirname, "tsconfig.json"),
  // どの spec も同じサンドボックスを使うため、並べて実行しない。
  maxInstances: 1,
  services: [["@wdio/tauri-service", { driverProvider: "embedded" }]],
  capabilities: [
    {
      browserName: "tauri",
      "tauri:options": { application: path.join(root, "../target/debug", binary) },
    } as WebdriverIO.Capabilities,
  ],
  logLevel: "warn",
  waitforTimeout: 5_000,
  connectionRetryTimeout: 30_000,
  connectionRetryCount: 1,
  framework: "mocha",
  reporters: ["spec"],
  mochaOpts: { ui: "bdd", timeout: 30_000 },
};
