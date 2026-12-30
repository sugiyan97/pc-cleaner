import { $, browser, expect } from "@wdio/globals";
import { Key } from "webdriverio";
import * as app from "../helpers";
import { at, exists, lock, readJson, shown, unlock, write } from "../sandbox";

describe("片付け", () => {
  beforeEach(() => app.start());
  afterEach(() => unlock("caches"));

  it("C01 選んだ項目だけがゴミ箱に移り、一覧から消える", async () => {
    await app.moveToTrash();
    await app.expectText("2 件（5.0 MB）をゴミ箱に移動しました");
    await app.eventually(app.names, ["RecentApp"]);
    expect(exists("caches/OldApp")).toBe(false);
    expect(exists("temp/export.tmp")).toBe(false);
    for (const kept of ["caches/RecentApp/data", "caches/com.apple.Safari/data"])
      expect(exists(kept)).toBe(true);
  });

  it("C02 確認画面は件数・容量・内訳を示し、取り消せば何も起きない", async () => {
    await app.button("ゴミ箱に移動").click();
    for (const text of ["2 件をゴミ箱に移動しますか？", "5.0 MB", "アプリのキャッシュ"])
      await expect(app.dialog()).toHaveText(expect.stringContaining(text));
    await app.dialogButton("キャンセル").click();
    await expect(app.dialog()).not.toBeExisting();
    expect(exists("caches/OldApp")).toBe(true);
    await app.eventually(app.selection, "5.0 MB 2 件を選択中");
  });

  it("C03 完全な削除は、件数を正しく入力するまで実行できない", async () => {
    await app.button("完全に削除…").click();
    const run = app.dialogButton("完全に削除");
    await expect(run).toBeDisabled();
    const input = app.dialog().$("input");
    await input.setValue("3");
    await browser.keys(Key.Enter);
    await expect(run).toBeDisabled();
    expect(exists("caches/OldApp")).toBe(true);
    await input.setValue("2");
    await run.click();
    await app.expectText("2 件を削除し、5.0 MB の容量を空けました");
    expect(exists("caches/OldApp")).toBe(false);
    expect(exists("trashed")).toBe(false);
    await expect(app.button("元に戻す")).not.toBeExisting();
  });

  it("C04 ゴミ箱の中身は、完全な削除でだけ消える", async () => {
    await app.showAll();
    await app.nav("ゴミ箱").click();
    await app.toggle("trashed.txt");
    await app.expectText("選択中の 1 件は既にゴミ箱の中にあり");
    await app.button("完全に削除…").click();
    await app.dialog().$("input").setValue("4");
    await app.dialogButton("完全に削除").click();
    await app.expectText("4 件を削除し");
    expect(exists("recycle_bin/trashed.txt")).toBe(false);
    expect(exists("recycle_bin")).toBe(true);
  });

  it("C05 片付けた直後に、元に戻せる", async () => {
    await app.moveToTrash();
    await app.button("元に戻す").click();
    await app.expectText("2 件を元の場所に戻しました");
    expect(exists("caches/OldApp/data")).toBe(true);
    await app.eventually(app.names, ["OldApp", "RecentApp", "export.tmp"]);
  });

  it("C06 元の場所に同じ名前のものがあれば、上書きしない", async () => {
    await app.moveToTrash();
    write("temp/export.tmp", "新しい中身", 0);
    await app.button("元に戻す").click();
    await app.expectText("1 件を元の場所に戻しました");
    await app.expectText("1 件は、同じ名前のものが元の場所にあるため戻しませんでした");
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(at("temp/export.tmp"), "utf8")).toBe("新しい中身");
  });

  it("C07 一部が失敗しても残りを片付け、理由と場所を示す", async () => {
    lock("caches", "change");
    await app.moveToTrash();
    await app.expectText("1 件（1.0 MB）をゴミ箱に移動しました");
    await app.expectText("1 件は処理できませんでした");
    await $("summary").click();
    await app.expectText(shown("caches/OldApp"));
    expect(exists("caches/OldApp/data")).toBe(true);
    expect(exists("temp/export.tmp")).toBe(false);
  });

  it("C08 実行するまでになくなっていた項目は、失敗として扱わない", async () => {
    const { rmSync } = await import("node:fs");
    rmSync(at("temp/export.tmp"));
    await app.moveToTrash();
    await app.expectText("1 件は既になくなっていました");
    await app.expectNoText("処理できませんでした");
  });

  it("C09 履歴と削除ログに記録する", async () => {
    await app.moveToTrash();
    const { entries } = readJson("config/history.json");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ deleted_count: 2, freed_bytes: 5 * 1024 * 1024 });
    expect(exists("config/deletion_log.jsonl")).toBe(true);
  });
});
