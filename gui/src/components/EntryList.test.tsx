import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EntryList } from "./EntryList";

afterEach(() => vi.unstubAllGlobals());

// 新しい Chromium（Windows の WebView2）では scrollTo が Promise を返す。
// それを effect の戻り値にすると、一覧が消えるときに画面全体が落ちる。
it("can be removed when scrollTo returns a promise", () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollTo = vi.fn(() => Promise.resolve()) as never;
  const { unmount } = render(
    <EntryList
      items={[]}
      sort={{ key: "size", descending: true }}
      activeIndex={null}
      onSort={vi.fn()}
      onSelect={vi.fn()}
      onActivate={vi.fn()}
    />,
  );
  expect(Element.prototype.scrollTo).toHaveBeenCalled();
  expect(unmount).not.toThrow();
});
