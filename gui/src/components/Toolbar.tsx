import { RefreshCw, Search } from "lucide-react";
import { type Ref } from "react";
import { useI18n } from "../lib/i18n";

interface ToolbarProps {
  all: boolean;
  busy: boolean;
  query: string;
  searchRef: Ref<HTMLInputElement>;
  onScan: (all: boolean) => void;
  onQuery: (query: string) => void;
}

export function Toolbar({ all, busy, query, searchRef, onScan, onQuery }: ToolbarProps) {
  const { t } = useI18n();
  return (
    <header className="flex h-13 shrink-0 items-center gap-3 border-b px-4">
      <div
        role="radiogroup"
        aria-label={t.scopeLabel}
        className="flex shrink-0 rounded-lg bg-surface p-0.5"
      >
        {[false, true].map((value) => (
          <button
            key={String(value)}
            role="radio"
            aria-checked={all === value}
            disabled={busy}
            onClick={() => all !== value && onScan(value)}
            className="rounded-md px-3 py-1 font-medium text-text-2 aria-checked:bg-bg aria-checked:text-text aria-checked:shadow-sm"
          >
            {value ? t.scopeAll : t.scopeSafe}
          </button>
        ))}
      </div>
      <label className="relative ml-auto w-64">
        <Search size={14} className="absolute top-2.5 left-2.5 text-text-2" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder={t.search}
          aria-label={t.search}
          className="field w-full pl-8"
        />
      </label>
      <button className="btn" disabled={busy} onClick={() => onScan(all)}>
        <RefreshCw size={14} />
        {t.rescan}
      </button>
    </header>
  );
}
