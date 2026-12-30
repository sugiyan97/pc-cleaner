import { FolderOpen, X } from "lucide-react";
import type { ReactNode } from "react";
import { formatBytes, formatCount, formatDate } from "../lib/format";
import { useI18n } from "../lib/i18n";
import type { Entry, Rule } from "../lib/types";
import { SafetyBadge } from "./common";

interface DetailPaneProps {
  entry: Entry;
  rule: Rule | undefined;
  blocked: string | undefined;
  onReveal: () => void;
  onClose: () => void;
}

/** 中身を開かなくても残すかどうかを決められるだけの情報を出す（F-REC-08）。 */
export function DetailPane({ entry, rule, blocked, onReveal, onClose }: DetailPaneProps) {
  const { t, lang, os } = useI18n();
  return (
    <aside
      aria-label={t.details}
      className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-l p-4"
    >
      <div className="flex items-start gap-2">
        <h2 className="min-w-0 flex-1 font-semibold break-all select-text">{entry.name}</h2>
        <button onClick={onClose} aria-label={t.close} className="rounded p-0.5 hover:bg-hover">
          <X size={16} />
        </button>
      </div>
      <section className="rounded-lg bg-surface p-3">
        <h3 className="mb-1 flex items-center gap-2 text-xs font-medium text-text-2">
          {t.whyTitle}
          {rule && <SafetyBadge safety={rule.safety} />}
        </h3>
        <p>{entry.reason}</p>
        {entry.duplicates > 0 && <p className="mt-1">{t.duplicateDetail(entry.duplicates)}</p>}
        {blocked && <p className="mt-1 text-danger">{blocked}</p>}
      </section>
      <dl className="space-y-3">
        <Field label={t.colSize}>{formatBytes(entry.size)}</Field>
        {entry.fileCount > 1 && <Field label={t.fileCount}>{formatCount(entry.fileCount)}</Field>}
        <Field label={t.colAge}>
          {t.age(entry.ageDays)}
          {entry.modifiedSecs !== null && ` (${formatDate(entry.modifiedSecs, lang)})`}
        </Field>
        {rule && <Field label={t.category}>{rule.label}</Field>}
        <Field label={t.location}>
          <span className="break-all select-text">{entry.path}</span>
        </Field>
      </dl>
      <button className="btn" onClick={onReveal}>
        <FolderOpen size={14} />
        {t.reveal(os)}
      </button>
    </aside>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-text-2">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
