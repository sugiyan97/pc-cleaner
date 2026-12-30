import { browser, expect } from "@wdio/globals";
import * as app from "../helpers";
import { lock, unlock } from "../sandbox";

describe("OS ごとの違いと失敗", () => {
  it("O01 macOS では、管理者権限が要る項目を出さない", async () => {
    await app.start();
    await app.expectNoText("管理者権限が必要");
    await app.showAll();
    await expect(app.nav("Xcode のビルドデータ")).toBeDisplayed();
    await expect(app.nav("サムネイルキャッシュ")).not.toBeExisting();
  });

  it("O02 Windows では、管理者として開き直す道を示す", async () => {
    await app.start({ os: "windows" });
    await expect(app.nav("サムネイルキャッシュ")).toBeDisplayed();
    await expect(app.nav("Xcode のビルドデータ")).not.toBeExisting();
    await app.expectText("Windows Update のダウンロード済みファイル");
    await app.button("管理者として開き直す").click();
    await app.dialogButton("開き直す").click();
    // サンドボックスは、確認画面で「いいえ」を選んだものとして答える。
    await app.expectText("キャンセルしました。");
  });

  it("O03 Windows の英語表示では、Recycle Bin と呼ぶ", async () => {
    await app.start({ os: "windows", config: { lang: "En" } });
    await expect(app.button("Move to Recycle Bin")).toBeDisplayed();
  });

  it("O04 ゴミ箱を見る権限がなければ、空とは言わず設定に案内する", async () => {
    await app.start();
    lock("recycle_bin", "read");
    try {
      await app.showAll();
      await app.nav("ゴミ箱").click();
      await app.expectText("中を見る権限がないため");
      await app.expectText("フルディスクアクセス");
      const open = await browser.tauri.mock("open_disk_access_settings");
      await open.mockResolvedValue(null);
      await app.button("システム設定を開く").click();
      await app.eventually(() => open.mock.calls.length, 1);
    } finally {
      unlock("recycle_bin");
    }
  });

  it("O05 一覧が古くなっていたら、何もせずに調べ直す", async () => {
    await app.start();
    const clean = await browser.tauri.mock("clean");
    await clean.mockRejectedValue({ code: "stale", message: "stale" });
    await app.button("ゴミ箱に移動").click();
    await app.dialogButton("ゴミ箱に移動").click();
    await app.expectText("一覧が古くなっていたため、スキャンし直しました");
    await app.eventually(app.selectedNames, ["OldApp", "export.tmp"]);
  });

  it("O06 スキャンに失敗したら知らせ、やり直せる", async () => {
    await app.start();
    const scan = await browser.tauri.mock("scan");
    await scan.mockRejectedValue("boom");
    await app.button("再スキャン").click();
    await app.expectText("処理できませんでした。");
    await app.expectText("boom");
    await scan.mockRestore();
    await app.button("再スキャン").click();
    await app.eventually(app.names, ["OldApp", "RecentApp", "export.tmp"]);
  });
});
