import { Clock3, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api, toCommandError } from "../lib/api";
import { formatBytes, formatDateTime } from "../lib/format";
import { useI18n } from "../lib/i18n";
import type { CommandError, History, HistoryRun, Rule } from "../lib/types";
import type { Task } from "../lib/useCleaner";
import { Dialog, Notice, Placeholder } from "./common";

interface HistoryViewProps {
  rules: Rule[];
  task: Task;
  logEnabled: boolean;
  onRestore: (runId: number) => void;
}

export function HistoryView({ rules, task, logEnabled, onRestore }: HistoryViewProps) {
  const { t, lang } = useI18n();
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState<CommandError | null>(null);
  const [confirming, setConfirming] = useState<HistoryRun | null>(null);

  // 元に戻し終えたときにも、残りの件数を読み直す。
  useEffect(() => {
    if (task) return;
    api
      .getHistory()
      .then(setHistory)
      .catch((e: unknown) => setError(toCommandError(e)));
  }, [task]);

  if (error)
    return (
      <Notice tone="error">
        {t.historyError} {error.message}
      </Notice>
    );
  if (!history) return null;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {history.warnings.map((warning) => (
        <Notice key={warning} tone="warning">
          {t.historyError} <span className="select-text">{warning}</span>
        </Notice>
      ))}
      <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
        <header>
          <p className="text-text-2">{t.totalCleaned}</p>
          <p className="text-3xl font-semibold tabular-nums" data-testid="total">
            {formatBytes(history.totalFreedBytes)}
            <span className="ml-3 text-sm font-normal text-text-2">{t.runs(history.runCount)}</span>
          </p>
        </header>
        {history.runs.length === 0 ? (
          <Placeholder icon={<Clock3 size={32} />} title={t.noHistory} hint={t.noHistoryHint} />
        ) : (
          <ul className="divide-y rounded-lg border" data-testid="runs">
            {history.runs.map((run) => (
              <li
                key={`${run.runId}-${run.timestampSecs}`}
                className="flex min-h-12 items-center gap-3 px-4 py-2"
              >
                <span className="w-44 text-text-2">{formatDateTime(run.timestampSecs, lang)}</span>
                <span className="w-20 text-right font-medium tabular-nums">
                  {formatBytes(run.freedBytes)}
                </span>
                <span className="text-text-2">{t.runSummary(run.deletedCount)}</span>
                {run.failedCount > 0 && (
                  <span className="text-danger">{t.runFailed(run.failedCount)}</span>
                )}
                {run.permanent && (
                  <span className="badge bg-hover text-text-2">{t.permanentRun}</span>
                )}
                {run.restorable > 0 && (
                  <button
                    className="btn ml-auto"
                    disabled={task !== null}
                    onClick={() => setConfirming(run)}
                  >
                    <Undo2 size={14} />
                    {t.undo}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <section>
          <h2 className="mb-2 font-semibold">
            {t.log}
            {history.recordCount > 0 && (
              <span className="ml-2 text-xs font-normal text-text-2">
                {t.logCount(history.records.length, history.recordCount)}
              </span>
            )}
          </h2>
          {!logEnabled && <p className="mb-2 text-text-2">{t.logDisabled}</p>}
          <ul className="divide-y text-xs" data-testid="log">
            {history.records.map((record, i) => (
              <li key={i} className="flex items-baseline gap-3 py-1.5">
                <span className="w-36 shrink-0 text-text-2">
                  {formatDateTime(record.timestampSecs, lang)}
                </span>
                <span
                  className={`w-14 shrink-0 ${record.outcome === "failed" ? "text-danger" : ""}`}
                  title={record.message ?? undefined}
                >
                  {t.outcome[record.outcome]}
                </span>
                <span
                  className="min-w-0 flex-1 break-all select-text"
                  title={rules.find((rule) => rule.id === record.ruleId)?.label ?? record.ruleId}
                >
                  {record.path}
                </span>
                <span className="shrink-0 tabular-nums">{formatBytes(record.size)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {confirming && (
        <Dialog
          title={t.confirmRestoreTitle(confirming.restorable)}
          action={t.undo}
          onConfirm={() => onRestore(confirming.runId)}
          onClose={() => setConfirming(null)}
        >
          <p className="mt-1 text-text-2">{t.confirmRestoreBody}</p>
        </Dialog>
      )}
    </div>
  );
}
