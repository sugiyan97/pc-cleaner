import { $, browser, expect } from "@wdio/globals";
import { Key } from "webdriverio";
import * as app from "../helpers";
import { shown, write } from "../sandbox";

describe("一覧", () => {
  beforeEach(() => app.start());

  it("L01 起動するとすぐに調べ、安全なものだけを推奨どおり選んでおく", async () => {
    await app.eventually(app.names, ["OldApp", "RecentApp", "export.tmp"]);
    await app.eventually(app.selectedNames, ["OldApp", "export.tmp"]);
    await app.eventually(app.selection, "5.0 MB 2 件を選択中");
  });

  it("L02 「すべて」では、注意・要確認の項目も選ばずに見せる", async () => {
    await app.showAll();
    await app.eventually(app.names, [
      "Project",
      "OldApp",
      "manual.pdf",
      "RecentApp",
      "export.tmp",
      "old.log",
      "new.log",
      "trashed.txt",
    ]);
    await app.eventually(app.selectedNames, ["OldApp", "export.tmp", "old.log"]);
    await app.scope("安全なものだけ").click();
    await app.eventually(app.names, ["OldApp", "RecentApp", "export.tmp"]);
  });

  it("L03 選択を変えると合計が追随し、おすすめに戻せる", async () => {
    await app.toggle("RecentApp");
    await app.eventually(app.selection, "7.0 MB 3 件を選択中");
    await app.toggle("OldApp");
    await app.eventually(app.selection, "3.0 MB 2 件を選択中");
    await app.button("おすすめの選択に戻す").click();
    await app.eventually(app.selectedNames, ["OldApp", "export.tmp"]);
    await app.eventually(app.selection, "5.0 MB 2 件を選択中");
  });

  it("L04 分類ごとに説明と項目を見せ、まとめて選択・解除できる", async () => {
    await app.nav("アプリのキャッシュ").click();
    await app.expectText("macOS 自身のキャッシュは対象に含めません");
    await app.eventually(app.names, ["OldApp", "RecentApp"]);
    const all = app.field("表示中の項目をすべて選択");
    await all.click();
    await app.eventually(app.selection, "7.0 MB 3 件を選択中");
    await all.click();
    await app.eventually(app.selection, "1.0 MB 1 件を選択中");
  });

  it("L05 何も選んでいないと、片付けるボタンを押せない", async () => {
    const all = app.field("表示中の項目をすべて選択");
    await all.click();
    await all.click();
    await app.eventually(app.selection, "項目が選択されていません");
    await expect(app.button("ゴミ箱に移動")).toBeDisabled();
    await expect(app.button("完全に削除…")).toBeDisabled();
  });

  it("L06 名前や場所で絞り込める", async () => {
    await app.search().setValue("EXPORT");
    await app.eventually(app.names, ["export.tmp"]);
    await app.eventually(app.selection, "5.0 MB 2 件を選択中");
    await app.search().setValue("zzz");
    await app.expectText("一致する項目がありません");
  });

  it("L07 名前・最終更新・サイズで並べ替えられる", async () => {
    await app.button("名前").click();
    await app.eventually(app.names, ["export.tmp", "OldApp", "RecentApp"]);
    await app.button("最終更新").click();
    await app.eventually(app.names, ["OldApp", "export.tmp", "RecentApp"]);
    await app.button("サイズ").click();
    await app.button("サイズ").click();
    await app.eventually(app.names, ["export.tmp", "RecentApp", "OldApp"]);
  });

  it("L08 項目を開くと、判定の理由と場所が分かる", async () => {
    await app.row("RecentApp").click();
    await expect(app.details()).toHaveText(expect.stringContaining("しきい値（3日）未満"));
    await expect(app.details()).toHaveText(expect.stringContaining(shown("caches/RecentApp")));
    await app.details().$('[aria-label="閉じる"]').click();
    await expect(app.details()).not.toBeExisting();
  });

  it("L09 Finder で表示するときは、選んだ項目を渡す", async () => {
    const reveal = await browser.tauri.mock("reveal_entry");
    await reveal.mockResolvedValue(null);
    await app.row("export.tmp").click();
    await app.button("Finder で表示").click();
    await app.eventually(() => reveal.mock.calls.length, 1);
    const [{ index }] = reveal.mock.calls[0] as [{ index: number }];
    expect(index).toBe(0);
  });

  it("L10 macOS が管理するキャッシュは見せない", async () => {
    await app.showAll();
    await expect(app.row("com.apple.Safari")).not.toBeExisting();
  });

  it("L11 再スキャンで、新しくできた項目が現れる", async () => {
    write("temp/later.tmp", 1024, 9);
    await app.button("再スキャン").click();
    await expect(app.row("later.tmp")).toBeDisplayed();
  });

  it("L12 キーボードで移動と選択ができる", async () => {
    await $('[data-testid="entries"]').click({ y: 200 });
    await browser.execute(() =>
      document.querySelector<HTMLElement>('[data-testid="entries"]')!.focus(),
    );
    await browser.keys(Key.ArrowDown);
    await browser.keys(Key.ArrowDown);
    await expect(app.details()).toHaveText(expect.stringContaining("RecentApp"));
    await browser.keys(" ");
    await app.eventually(app.selection, "7.0 MB 3 件を選択中");
  });

  it("L13 内訳を種類別とサイズ別で見られる", async () => {
    await app.button("内訳").click();
    const breakdown = $('[data-testid="breakdown"]');
    for (const text of ["種類別", "サイズ別", "アプリのキャッシュ", "1〜10 MB"])
      await expect(breakdown).toHaveText(expect.stringContaining(text));
  });
});

describe("一覧（特別な状態）", () => {
  it("L14 何もなければそう伝え、すべてを調べる道を示す", async () => {
    await app.start({ files: { "downloads/manual.pdf": [1024, 120] } });
    await app.expectText("片付けるものはありません");
    await app.button("すべての項目を調べる").click();
    await expect(app.row("manual.pdf")).toBeDisplayed();
  });

  it("L15 1万件あっても、見えている行だけを描く", async () => {
    const files = Object.fromEntries(
      Array.from({ length: 10_000 }, (_, i) => [
        `logs/${String(i).padStart(5, "0")}.log`,
        [i + 1, 200] as [number, number],
      ]),
    );
    await app.start({ files });
    await app.showAll();
    await app.expectText("10,000 件を選択中");
    expect((await app.names()).length).toBeLessThan(60);
    await browser.execute(() =>
      document.querySelector('[data-testid="entries"]')!.scrollTo(0, 1e9),
    );
    await expect(app.row("00000.log")).toBeDisplayed();
    await app.toggle("00000.log");
    await app.expectText("9,999 件を選択中");
  });

  it("L16 データベースの一部である .log は、古くても見せない", async () => {
    await app.start({
      os: "windows",
      files: {
        "logs/Chrome/leveldb/000003.log": [1024, 300],
        "logs/Chrome/leveldb/CURRENT": ["MANIFEST-000001", 300],
        "logs/WebCache/V01.log": [1024, 300],
        "logs/App/20250101.log": [1024, 300],
      },
    });
    await app.showAll();
    await app.eventually(app.names, ["20250101.log"]);
  });
});
