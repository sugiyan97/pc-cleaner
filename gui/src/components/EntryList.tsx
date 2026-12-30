import { ArrowDown, ArrowUp } from "lucide-react";
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { checkState, type IndexedEntry, type Sort, type SortKey } from "../lib/entries";
import { formatBytes, shortLabel, splitPath } from "../lib/format";
import { useI18n } from "../lib/i18n";
import type { Rule } from "../lib/types";
import { SAFETY_DOT } from "./common";

const ROW_HEIGHT = 48;
/** 画面の外に余分に描いておく行数。 */
const OVERSCAN = 6;

interface EntryListProps {
  items: IndexedEntry[];
  /** 行に分類を出すためのルール。1つの分類だけを見ているときは渡さない。 */
  rules?: Rule[];
  sort: Sort;
  activeIndex: number | null;
  onSort: (sort: Sort) => void;
  onSelect: (indices: number[], selected: boolean) => void;
  onActivate: (index: number) => void;
}

/** 項目の一覧。何万件あっても重くならないよう、見えている行だけを描く。 */
export function EntryList(props: EntryListProps) {
  const { items, rules, sort, activeIndex, onSort, onSelect, onActivate } = props;
  const { t } = useI18n();
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);

  useLayoutEffect(() => {
    const element = scroller.current!;
    const observer = new ResizeObserver(() => setHeight(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // 並べ替えたら先頭から見せる。
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [sort]);

  const state = checkState(items);
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const end = Math.ceil((scrollTop + height) / ROW_HEIGHT) + OVERSCAN;

  const onKeyDown = (event: KeyboardEvent) => {
    const position = items.findIndex((item) => item.index === activeIndex);
    if (event.key === " " && position >= 0) {
      event.preventDefault();
      const { index, entry } = items[position];
      onSelect([index], !entry.selected);
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const next = event.key === "ArrowDown" ? position + 1 : Math.max(0, position - 1);
    if (next >= items.length) return;
    onActivate(items[next].index);
    const element = scroller.current!;
    const top = next * ROW_HEIGHT;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + ROW_HEIGHT > element.scrollTop + element.clientHeight)
      element.scrollTop = top + ROW_HEIGHT - element.clientHeight;
  };

  const header = (key: SortKey, label: string, className: string) => {
    const active = sort.key === key;
    const Arrow = sort.descending ? ArrowDown : ArrowUp;
    return (
      <button
        aria-pressed={active}
        onClick={() => onSort({ key, descending: active ? !sort.descending : key !== "name" })}
        className={`flex items-center gap-1 py-1.5 hover:text-text ${className}`}
      >
        {label}
        {active && <Arrow size={12} />}
      </button>
    );
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b px-4 text-xs text-text-2">
        <input
          type="checkbox"
          aria-label={t.selectAll}
          checked={state === "all"}
          ref={(element) => {
            if (element) element.indeterminate = state === "some";
          }}
          onChange={() =>
            onSelect(
              items.map((item) => item.index),
              state !== "all",
            )
          }
        />
        {header("name", t.colName, "flex-1")}
        {header("age", t.colAge, "w-24 justify-end")}
        {header("size", t.colSize, "w-20 justify-end")}
      </div>
      <div
        ref={scroller}
        tabIndex={0}
        data-testid="entries"
        onKeyDown={onKeyDown}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        // 行を選んでいる間は、その行の色で位置が分かる。
        className={`min-h-0 flex-1 overflow-y-auto focus-visible:-outline-offset-2 ${activeIndex === null ? "" : "outline-none!"}`}
      >
        <ul className="relative" style={{ height: items.length * ROW_HEIGHT }}>
          {items.slice(start, end).map(({ index, entry }, i) => (
            <li
              key={index}
              data-entry={entry.name}
              aria-current={index === activeIndex}
              onClick={() => onActivate(index)}
              className="absolute flex w-full items-center gap-3 border-b px-4 hover:bg-surface aria-[current=true]:bg-accent-soft"
              style={{ height: ROW_HEIGHT, top: (start + i) * ROW_HEIGHT }}
            >
              <input
                type="checkbox"
                tabIndex={-1}
                aria-label={t.selectEntry(entry.name)}
                checked={entry.selected}
                onClick={(event) => event.stopPropagation()}
                onChange={() => onSelect([index], !entry.selected)}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-medium">{entry.name}</span>
                  {entry.isLarge && (
                    <span className="badge bg-caution-soft text-caution">{t.large}</span>
                  )}
                  {entry.duplicates > 0 && (
                    <span className="badge bg-hover text-text-2">{t.duplicate}</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-text-2">
                  <Category rule={rules?.find((rule) => rule.id === entry.ruleId)} />
                  <Location path={entry.parent} />
                </div>
              </div>
              <span className="w-24 text-right text-xs text-text-2">{t.age(entry.ageDays)}</span>
              <span className="w-20 text-right tabular-nums">{formatBytes(entry.size)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Category({ rule }: { rule: Rule | undefined }) {
  const { t } = useI18n();
  if (!rule) return null;
  return (
    <span className="flex shrink-0 items-center gap-1" title={t.safety[rule.safety]}>
      <span className={`size-2 rounded-full ${SAFETY_DOT[rule.safety]}`} />
      {shortLabel(rule.label)}
      <span className="mx-0.5">·</span>
    </span>
  );
}

/** 長い場所は、見分けに役立つ最後のフォルダ名を残して途中を省く。 */
function Location({ path }: { path: string }) {
  const [head, tail] = splitPath(path);
  return (
    <span className="flex min-w-0">
      <span className="truncate">{head}</span>
      <span className="max-w-60 shrink-0 truncate">{tail}</span>
    </span>
  );
}
