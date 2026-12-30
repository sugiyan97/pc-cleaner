import type { Entry } from "./types";

export type SortKey = "name" | "age" | "size";
export interface Sort {
  key: SortKey;
  descending: boolean;
}

/** 走査結果の中での番号を持たせた項目。番号でバックエンドとやり取りする。 */
export interface IndexedEntry {
  index: number;
  entry: Entry;
}

/** 表示する項目を、絞り込んで並べ替える。 */
export function visibleEntries(
  entries: Entry[],
  ruleId: string | null,
  query: string,
  sort: Sort,
): IndexedEntry[] {
  const needle = query.trim().toLowerCase();
  const direction = sort.descending ? -1 : 1;
  return entries
    .map((entry, index) => ({ index, entry }))
    .filter(
      ({ entry }) =>
        (ruleId === null || entry.ruleId === ruleId) &&
        (needle === "" || entry.path.toLowerCase().includes(needle)),
    )
    .sort((a, b) => direction * compare(a.entry, b.entry, sort.key) || a.index - b.index);
}

function compare(a: Entry, b: Entry, key: SortKey): number {
  if (key === "name") return a.name.localeCompare(b.name);
  if (key === "size") return a.size - b.size;
  return (a.ageDays ?? -1) - (b.ageDays ?? -1);
}

export type CheckState = "all" | "some" | "none";

export function checkState(items: IndexedEntry[]): CheckState {
  const selected = items.filter((item) => item.entry.selected).length;
  if (selected === 0) return "none";
  return selected === items.length ? "all" : "some";
}

export function totals(entries: Entry[]): Map<string, { count: number; size: number }> {
  const result = new Map<string, { count: number; size: number }>();
  for (const { ruleId, size } of entries) {
    const total = result.get(ruleId) ?? { count: 0, size: 0 };
    result.set(ruleId, { count: total.count + 1, size: total.size + size });
  }
  return result;
}
