import { $, expect } from "@wdio/globals";
import * as app from "../helpers";
import { exists, prepare, shown, standard } from "../sandbox";

describe("履歴", () => {
  it("H01 はじめは空で、片付けると実績とログが増える", async () => {
    await app.start();
    await app.nav("履歴").click();
    await app.expectText("まだ履歴はありません");
    await app.nav("すべての項目").click();
    await app.moveToTrash();
    await app.nav("履歴").click();
    await expect($('[data-testid="total"]')).toHaveText(expect.stringContaining("5.0 MB"));
    await expect($('[data-testid="total"]')).toHaveText(expect.stringContaining("1 回"));
    for (const path of ["caches/OldApp", "temp/export.tmp"])
      await expect($('[data-testid="log"]')).toHaveText(expect.stringContaining(shown(path)));
  });

  it("H02 過去の実行を、確認してから元に戻せる", async () => {
    await app.start();
    await app.moveToTrash();
    await app.nav("履歴").click();
    const undo = $('[data-testid="runs"]').$("button");
    await undo.click();
    await expect(app.dialog()).toHaveText(expect.stringContaining("2 件を元の場所に戻しますか？"));
    await app.dialogButton("キャンセル").click();
    expect(exists("caches/OldApp")).toBe(false);
    await undo.click();
    await app.dialogButton("元に戻す").click();
    await app.expectText("2 件を元の場所に戻しました");
    expect(exists("caches/OldApp")).toBe(true);
    await expect(undo).not.toBeExisting();
  });

  it("H03 完全に削除した実行には、元に戻すボタンを出さない", async () => {
    await app.start();
    await app.button("完全に削除…").click();
    await app.dialog().$("input").setValue("2");
    await app.dialogButton("完全に削除").click();
    await app.expectText("容量を空けました");
    await app.nav("履歴").click();
    await expect($('[data-testid="runs"]')).toHaveText(expect.stringContaining("完全に削除"));
    await expect($('[data-testid="runs"]').$("button")).not.toBeExisting();
  });

  it("H04 履歴のファイルが壊れていれば、黙って空にせず知らせる", async () => {
    await app.start();
    prepare({ files: { ...standard, "config/history.json": ["{broken", 0] } });
    await app.nav("履歴").click();
    await app.expectText("履歴の一部を読み込めませんでした");
  });
});
