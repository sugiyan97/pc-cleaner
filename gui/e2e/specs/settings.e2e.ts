import { $, browser, expect } from "@wdio/globals";
import { Key } from "webdriverio";
import * as app from "../helpers";
import { exists, lock, readJson, standard, unlock } from "../sandbox";

const config = () => readJson("config/config.json");
const openSettings = () => app.nav("設定").click();
const openList = () => app.nav("すべての項目").click();

async function enter(label: string, value: string) {
  await app.field(label).setValue(value);
  await browser.keys(Key.Enter);
}

describe("設定", () => {
  it("S01 表示言語を切り替えると、ルールの説明まで変わり、次回も続く", async () => {
    await app.start();
    await openSettings();
    await app.choose("表示言語", "En");
    await expect(app.nav("Settings")).toBeDisplayed();
    await app.eventually(() => config().lang, "En");
    await app.nav("App caches").click();
    await app.expectText("Caches that belong to macOS itself are never included");
    await expect(app.button("Move to Trash")).toBeDisplayed();
  });

  it("S02 保存した設定で起動する", async () => {
    await app.start({ config: { lang: "En", rule_prefs: { user_temp: "Exclude" } } });
    await expect(app.nav("Settings")).toBeDisplayed();
    await app.eventually(app.selectedNames, ["OldApp"]);
  });

  it("S03 ルールごとの既定を変えると、そのルールの選択だけが変わる", async () => {
    await app.start();
    await app.toggle("RecentApp");
    await openSettings();
    await app.choose("一時ファイル", "Exclude");
    await app.eventually(() => config().rule_prefs, { user_temp: "Exclude" });
    await openList();
    await app.eventually(app.selectedNames, ["OldApp", "RecentApp"]);
  });

  it("S04 日数の目安を変えると、調べ直して反映する", async () => {
    await app.start();
    await openSettings();
    await enter("アプリのキャッシュ 日数の目安", "1");
    await app.eventually(() => config().age_thresholds, { browser_cache: 1 });
    await openList();
    await app.eventually(app.selectedNames, ["OldApp", "RecentApp", "export.tmp"]);
  });

  it("S05 大容量とみなすサイズを変えると、印が付く", async () => {
    await app.start();
    await app.expectNoText("大容量");
    await openSettings();
    await enter("大容量とみなすサイズ", "4");
    await app.eventually(() => config().large_file_threshold_bytes, 4 * 1024 * 1024);
    await openList();
    await expect(app.row("OldApp")).toHaveText(expect.stringContaining("大容量"));
    await expect(app.row("RecentApp")).not.toHaveText(expect.stringContaining("大容量"));
  });

  it("S06 同じ内容のファイルに印を付ける", async () => {
    await app.start({
      files: { "temp/a.txt": ["same", 9], "temp/b.txt": ["same", 5], "temp/c.txt": ["else", 9] },
    });
    await openSettings();
    await app.field("同じ内容のファイルを探す").click();
    await app.eventually(() => exists("config/config.json") && config().detect_duplicates, true);
    await openList();
    await expect(app.row("b.txt")).toHaveText(expect.stringContaining("重複"));
    await expect(app.row("a.txt")).not.toHaveText(expect.stringContaining("重複"));
    await app.row("b.txt").click();
    await app.expectText("同じ内容のファイルが他に 1 件あります");
  });

  it("S07 ゴミ箱を使わない設定では、ゴミ箱に移動できない", async () => {
    await app.start();
    await openSettings();
    await app.field("ゴミ箱を使う").click();
    await app.eventually(() => exists("config/config.json") && config().use_trash, false);
    await openList();
    await app.expectText("設定で「ゴミ箱を使う」がオフのため");
    await expect(app.button("ゴミ箱に移動")).toBeDisabled();
    await expect(app.button("完全に削除…")).toBeEnabled();
  });

  it("S08 削除ログをオフにすると、記録しない", async () => {
    await app.start({ config: { audit_log_enabled: false } });
    await app.moveToTrash();
    expect(exists("config/deletion_log.jsonl")).toBe(false);
    await expect(app.button("元に戻す")).not.toBeExisting();
    await app.nav("履歴").click();
    await app.expectText("削除ログの記録は、設定でオフになっています");
  });

  it("S09 ルール定義ファイルのルールを使い、誤りは知らせる", async () => {
    const rule = {
      label: "自作ツールの控え",
      description: "自作ツールが残す控えです。",
      base: "Downloads",
      match: { kind: "Extension", extensions: ["bak"] },
    };
    await app.start({
      files: { ...standard, "downloads/tool.bak": [1024, 3] },
      rules: {
        schema_version: 1,
        rules: [
          { id: "my_backup", ...rule },
          { id: "too_safe", ...rule, safety: "Safe" },
        ],
      },
    });
    await app.expectText("ルール定義ファイルに問題があります");
    await app.showAll();
    await app.nav("自作ツールの控え").click();
    await app.eventually(app.names, ["tool.bak"]);
    await openSettings();
    await app.expectText("追加したルール: 1 件");
    await app.field("ルール定義ファイルを使う").click();
    await app.expectText("追加したルール: 0 件");
    await app.expectNoText("ルール定義ファイルに問題があります");
  });

  it("S10 保存できなければ、設定を変えずに知らせる", async () => {
    await app.start();
    lock("config", "change");
    await openSettings();
    await app.field("ゴミ箱を使う").click();
    await app.expectText("設定を保存できませんでした");
    await expect(app.field("ゴミ箱を使う")).toBeChecked();
    unlock("config");
    await $('[aria-label="閉じる"]').click();
    await app.expectNoText("設定を保存できませんでした");
  });
});
