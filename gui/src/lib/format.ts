import type { Lang } from "./types";

const UNITS = ["B", "KB", "MB", "GB", "TB"];

/** core の `human_size` と同じ表記（CLI と画面で数字を揃える）。 */
export function formatBytes(bytes: number): string {
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < UNITS.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${bytes} B` : `${size.toFixed(1)} ${UNITS[unit]}`;
}

const locale = (lang: Lang) => (lang === "Ja" ? "ja-JP" : "en-US");

export const formatCount = (count: number) => count.toLocaleString("en-US");

export const formatDate = (secs: number, lang: Lang) =>
  new Date(secs * 1000).toLocaleDateString(locale(lang), { dateStyle: "medium" });

export const formatDateTime = (secs: number, lang: Lang) =>
  new Date(secs * 1000).toLocaleString(locale(lang), { dateStyle: "medium", timeStyle: "short" });

/** 「古いログ（180日超）」の括弧を省く。狭い場所で名前だけを見せるために使う。 */
export const shortLabel = (label: string) => label.replace(/\s*[（(][^（(]*[）)]$/, "");

/** 場所を、途中を省いてもよい前半と、必ず見せる最後のフォルダ名に分ける。 */
export function splitPath(path: string): [head: string, tail: string] {
  const at = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return at <= 0 ? ["", path] : [path.slice(0, at), path.slice(at)];
}
