import { $, browser, expect } from "@wdio/globals";
import { type Fixture, prepare, standard } from "./sandbox";

/** サンプルを用意し、起動した直後の状態から始める。 */
export async function start(fixture: Partial<Fixture> = {}) {
  await browser.tauri.restoreAllMocks();
  prepare({ files: standard, ...fixture });
  // 読み込み直しに巻き込まれた命令には、返事が来ない。混んでいると、この命令
  // 自身の返事も失われるため、短い時間で見切り、下の確認へ進む。
  await browser.setTimeout({ script: 3_000 });
  await browser
    .execute(() => {
      document.body.dataset.stale = "true";
      setTimeout(() => location.reload(), 100);
    })
    .catch(() => {});
  await browser.pause(300);
  await browser.waitUntil(
    () =>
      browser.execute(
        () => !document.body.dataset.stale && !!document.querySelector('[data-testid="selection"]'),
      ),
    { timeout: 20_000, timeoutMsg: "the first scan did not finish" },
  );
}

/** 値が期待どおりになるまで待つ。ならなければ、最後の値を見せて失敗する。 */
export async function eventually<T>(read: () => Promise<T> | T, expected: T) {
  let last: T | undefined;
  try {
    await browser.waitUntil(
      async () => {
        last = await read();
        return JSON.stringify(last) === JSON.stringify(expected);
      },
      { interval: 50 },
    );
  } catch {
    expect(last).toEqual(expected);
  }
}

export const button = (name: string) => $(`//button[normalize-space(.)="${name}"]`);
export const scope = (name: "安全なものだけ" | "すべて") =>
  $(`//button[@role="radio" and normalize-space(.)="${name}"]`);
export const nav = (name: string) => $(`//nav//button[starts-with(normalize-space(.), "${name}")]`);
export const field = (label: string) => $(`[aria-label="${label}"]`);
export const search = () => $('input[type="search"]');
export const row = (name: string) => $(`[data-entry="${name}"]`);
export const details = () => $("aside");
export const dialog = () => $("dialog[open]");
export const dialogButton = (name: string) =>
  $(`//dialog[@open]//button[normalize-space(.)="${name}"]`);

/** 一覧の項目名。上から順。 */
export const names = () =>
  browser.execute(() =>
    [...document.querySelectorAll<HTMLElement>("[data-entry]")].map((e) => e.dataset.entry!),
  );
/** 選択されている項目名。上から順。 */
export const selectedNames = () =>
  browser.execute(() =>
    [...document.querySelectorAll<HTMLElement>("[data-entry]")]
      .filter((e) => e.querySelector("input")!.checked)
      .map((e) => e.dataset.entry!),
  );
/** 選択中の合計。例: `5.0 MB 2 件を選択中` */
export const selection = () =>
  browser.execute(() =>
    [...document.querySelectorAll('[data-testid="selection"] > span')]
      .map((e) => e.textContent)
      .join(" "),
  );
export const pageHas = (text: string) =>
  browser.execute((t) => document.body.innerText.includes(t), text);
export const expectText = (text: string) => eventually(() => pageHas(text), true);
export const expectNoText = (text: string) => eventually(() => pageHas(text), false);

export const toggle = (name: string) => row(name).$("input").click();

export async function showAll() {
  await scope("すべて").click();
  await expect(nav("古いダウンロード")).toBeDisplayed();
  await expect(field("表示中の項目をすべて選択")).toBeDisplayed();
}

/** 選択肢を選ぶ。組み込みのドライバーでは <option> のクリックが効かない。 */
export const choose = (label: string, value: string) =>
  browser.execute(
    (l, v) => {
      const select = document.querySelector<HTMLSelectElement>(`select[aria-label="${l}"]`)!;
      select.value = v;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    },
    label,
    value,
  );

/** 選択中の項目をゴミ箱へ移し、終わるまで待つ。 */
export async function moveToTrash() {
  await button("ゴミ箱に移動").click();
  await dialogButton("ゴミ箱に移動").click();
  await expectText("ゴミ箱に移動しました");
  await expect($('[data-testid="selection"]')).toBeDisplayed();
}
