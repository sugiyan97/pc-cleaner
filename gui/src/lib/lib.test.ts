import { describe, expect, it } from "vitest";
import { checkState, visibleEntries } from "./entries";
import { formatBytes, shortLabel, splitPath } from "./format";
import { messagesFor } from "./i18n";
import type { Entry } from "./types";

const entry = (name: string, size: number, ageDays: number | null, selected = false): Entry => ({
  ruleId: name.startsWith("log") ? "old_logs" : "user_temp",
  path: `/base/${name}`,
  name,
  parent: "/base",
  size,
  fileCount: 1,
  modifiedSecs: null,
  ageDays,
  reason: "",
  selected,
  isLarge: false,
  duplicates: 0,
});
const entries = [entry("b", 10, 3), entry("log-a", 30, null), entry("C", 20, 9)];
const names = (...args: Parameters<typeof visibleEntries>) =>
  visibleEntries(...args).map((item) => item.entry.name);

describe("visibleEntries", () => {
  it("sorts by each column and keeps the original index", () => {
    const bySize = visibleEntries(entries, null, "", { key: "size", descending: true });
    expect(bySize.map((item) => item.index)).toEqual([1, 2, 0]);
    expect(names(entries, null, "", { key: "name", descending: false })).toEqual([
      "b",
      "C",
      "log-a",
    ]);
    expect(names(entries, null, "", { key: "age", descending: true })).toEqual(["C", "b", "log-a"]);
  });

  it("filters by category and by any part of the path, ignoring case", () => {
    const sort = { key: "name", descending: false } as const;
    expect(names(entries, "old_logs", "", sort)).toEqual(["log-a"]);
    expect(names(entries, null, " base/c ", sort)).toEqual(["C"]);
  });
});

describe("checkState", () => {
  const of = (...selected: boolean[]) =>
    checkState(selected.map((s, index) => ({ index, entry: entry("a", 1, 1, s) })));
  it("tells all, some and none apart", () => {
    expect([of(true, true), of(true, false), of(false), of()]).toEqual([
      "all",
      "some",
      "none",
      "none",
    ]);
  });
});

describe("formatBytes", () => {
  it("matches the CLI", () => {
    expect([0, 1023, 1024, 1536 * 1024, 5 * 1024 ** 4].map(formatBytes)).toEqual([
      "0 B",
      "1023 B",
      "1.0 KB",
      "1.5 MB",
      "5.0 TB",
    ]);
  });
});

describe("messagesFor", () => {
  it("uses each system's name for the Trash", () => {
    expect(messagesFor("En", "macos").moveToTrash).toBe("Move to Trash");
    expect(messagesFor("En", "windows").moveToTrash).toBe("Move to Recycle Bin");
    expect(messagesFor("En", "windows").confirmTrashTitle(1)).toBe(
      "Move 1 item to the Recycle Bin?",
    );
    expect(messagesFor("En", "windows").safety.Safe).toBe("Safe");
  });
});

describe("shortLabel and splitPath", () => {
  it("drops only a trailing note", () => {
    expect(["古いログ（180日超）", "Old logs (over 180 days)", "ゴミ箱"].map(shortLabel)).toEqual([
      "古いログ",
      "Old logs",
      "ゴミ箱",
    ]);
  });
  it("keeps the last folder of paths from either system", () => {
    expect(splitPath("/Users/me/Library")).toEqual(["/Users/me", "/Library"]);
    expect(splitPath("C:\\Users\\me")).toEqual(["C:\\Users", "\\me"]);
    expect(splitPath("/tmp")).toEqual(["", "/tmp"]);
  });
});
