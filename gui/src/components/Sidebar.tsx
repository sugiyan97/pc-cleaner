import {
  AppWindow,
  Clock3,
  Download,
  FileCog,
  FileText,
  Hammer,
  Image,
  LayoutGrid,
  LockKeyhole,
  type LucideIcon,
  Settings,
  ShieldAlert,
  Timer,
  Trash2,
} from "lucide-react";
import type { ReactNode } from "react";
import { totals } from "../lib/entries";
import { formatBytes, shortLabel } from "../lib/format";
import { useI18n } from "../lib/i18n";
import type { Entry, Rule, Safety } from "../lib/types";
import { SAFETY_DOT } from "./common";

export type View = { kind: "entries"; ruleId: string | null } | { kind: "history" | "settings" };

const ICONS: Record<string, LucideIcon> = {
  user_temp: Timer,
  browser_cache: AppWindow,
  thumbnail_cache: Image,
  recycle_bin: Trash2,
  old_logs: FileText,
  old_downloads: Download,
  xcode_derived_data: Hammer,
};

interface SidebarProps {
  rules: Rule[];
  entries: Entry[];
  skippedRuleIds: string[];
  view: View;
  onView: (view: View) => void;
  onRestartAsAdmin: () => void;
}

export function Sidebar(props: SidebarProps) {
  const { rules, entries, skippedRuleIds, view, onView, onRestartAsAdmin } = props;
  const { t } = useI18n();
  const byRule = totals(entries);
  const locked = rules.filter((rule) => !rule.permitted);
  const current = view.kind === "entries" ? view.ruleId : undefined;

  return (
    <nav className="flex w-64 shrink-0 flex-col border-r bg-surface">
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2.5">
        <Item
          icon={LayoutGrid}
          label={t.allCategories}
          active={current === null}
          onClick={() => onView({ kind: "entries", ruleId: null })}
        >
          {formatBytes(entries.reduce((sum, entry) => sum + entry.size, 0))}
        </Item>
        <div className="mx-2 my-2 border-t" />
        {rules
          .filter((rule) => rule.scanned)
          .map((rule) => (
            <Item
              key={rule.id}
              icon={ICONS[rule.id] ?? FileCog}
              dot={rule.safety}
              label={rule.label}
              active={current === rule.id}
              onClick={() => onView({ kind: "entries", ruleId: rule.id })}
            >
              {skippedRuleIds.includes(rule.id) ? (
                <LockKeyhole size={13} aria-label={t.skip.unreadable} />
              ) : (
                formatBytes(byRule.get(rule.id)?.size ?? 0)
              )}
            </Item>
          ))}
        {locked.length > 0 && (
          <section className="px-2 pt-4">
            <h2 className="text-xs font-medium text-text-2">{t.needsAdminGroup}</h2>
            <ul className="my-1.5 space-y-1 text-xs text-text-2">
              {locked.map((rule) => (
                <li key={rule.id} title={rule.description}>
                  {rule.label}
                </li>
              ))}
            </ul>
            <button className="btn w-full" onClick={onRestartAsAdmin}>
              <ShieldAlert size={14} />
              {t.restartAsAdmin}
            </button>
          </section>
        )}
      </div>
      <div className="space-y-0.5 border-t p-2.5">
        <Item
          icon={Clock3}
          label={t.history}
          active={view.kind === "history"}
          onClick={() => onView({ kind: "history" })}
        />
        <Item
          icon={Settings}
          label={t.settings}
          active={view.kind === "settings"}
          onClick={() => onView({ kind: "settings" })}
        />
      </div>
    </nav>
  );
}

interface ItemProps {
  icon: LucideIcon;
  label: string;
  dot?: Safety;
  active: boolean;
  onClick: () => void;
  children?: ReactNode;
}

function Item({ icon: Icon, label, dot, active, onClick, children }: ItemProps) {
  const { t } = useI18n();
  return (
    <button
      onClick={onClick}
      title={dot ? `${label} (${t.safety[dot]})` : label}
      aria-current={active ? "page" : undefined}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-hover aria-[current=page]:bg-accent-soft aria-[current=page]:font-medium"
    >
      <span className="relative shrink-0 text-text-2">
        <Icon size={16} />
        {dot && (
          <span
            className={`absolute -right-0.5 -bottom-0.5 size-2 rounded-full border border-surface ${SAFETY_DOT[dot]}`}
          />
        )}
      </span>
      <span className="min-w-0 flex-1 truncate">{shortLabel(label)}</span>
      <span className="shrink-0 text-xs text-text-2 tabular-nums">{children}</span>
    </button>
  );
}
