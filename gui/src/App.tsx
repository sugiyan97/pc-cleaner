import { CircleCheck, LoaderCircle, LockKeyhole, SearchX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActionBar } from "./components/ActionBar";
import { Dialog, Failures, Notice, Placeholder, SafetyBadge } from "./components/common";
import { DetailPane } from "./components/DetailPane";
import { EntryList } from "./components/EntryList";
import { HistoryView } from "./components/HistoryView";
import { SettingsView } from "./components/SettingsView";
import { Sidebar, type View } from "./components/Sidebar";
import { Toolbar } from "./components/Toolbar";
import { type Sort, visibleEntries } from "./lib/entries";
import { formatBytes } from "./lib/format";
import { I18nContext, messagesFor, useI18n } from "./lib/i18n";
import type { FailureGroup, Rule } from "./lib/types";
import { type Cleaner, useCleaner } from "./lib/useCleaner";

export default function App() {
  const cleaner = useCleaner();
  const { info } = cleaner;
  const lang = info?.config.lang ?? "Ja";
  const os = info?.os ?? "macos";
  const i18n = useMemo(() => ({ t: messagesFor(lang, os), lang, os }), [lang, os]);

  useEffect(() => {
    document.documentElement.lang = lang === "Ja" ? "ja" : "en";
  }, [lang]);

  return (
    <I18nContext value={i18n}>
      <Main cleaner={cleaner} />
    </I18nContext>
  );
}

function Main({ cleaner }: { cleaner: Cleaner }) {
  const { info, scan, task, all } = cleaner;
  const { t } = useI18n();
  const [view, setView] = useState<View>({ kind: "entries", ruleId: null });
  const [query, setQuery] = useState("");
  const [isAdminDialogOpen, setIsAdminDialogOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const busy = task !== null;
  const rules = scan?.rules ?? [];

  const runScan = (scanAll: boolean) => {
    // 対象から外れた分類を開いたままにしない。
    const isGone = (rule: Rule) => !scanAll && rule.safety !== "Safe";
    if (view.kind === "entries" && rules.some((r) => r.id === view.ruleId && isGone(r)))
      setView({ kind: "entries", ruleId: null });
    void cleaner.runScan(scanAll);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || document.querySelector("dialog[open]")) return;
      if (event.key === "r") {
        event.preventDefault(); // WebView の再読み込みをさせない。
        if (!busy) void cleaner.runScan(all);
      }
      if (event.key === "f") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="flex h-full">
      <Sidebar
        rules={rules}
        entries={scan?.entries ?? []}
        skippedRuleIds={scan?.skipped.map((skip) => skip.ruleId) ?? []}
        view={view}
        onView={setView}
        onRestartAsAdmin={() => setIsAdminDialogOpen(true)}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        {view.kind === "entries" && (
          <Toolbar
            all={all}
            busy={busy}
            query={query}
            searchRef={searchRef}
            onScan={runScan}
            onQuery={setQuery}
          />
        )}
        <Notices cleaner={cleaner} />
        {view.kind === "entries" && (
          <EntriesView
            key={`${scan?.scanId}:${view.ruleId}`}
            cleaner={cleaner}
            ruleId={view.ruleId}
            query={query}
            onScanAll={() => runScan(true)}
          />
        )}
        {view.kind === "history" && (
          <HistoryView
            rules={rules}
            task={task}
            logEnabled={info?.config.audit_log_enabled ?? true}
            onRestore={(runId) => void cleaner.restore(runId)}
          />
        )}
        {view.kind === "settings" && info && (
          <SettingsView
            info={info}
            rules={rules}
            busy={busy}
            onChange={(patch) => void cleaner.updateConfig(patch)}
            onPref={(ruleId, pref) => void cleaner.setRulePref(ruleId, pref)}
          />
        )}
      </main>
      {isAdminDialogOpen && (
        <Dialog
          title={t.adminTitle}
          action={t.adminAction}
          onConfirm={() => void cleaner.restartAsAdmin()}
          onClose={() => setIsAdminDialogOpen(false)}
        >
          <p className="mt-1 text-text-2">{t.adminBody}</p>
        </Dialog>
      )}
    </div>
  );
}

const countPaths = (groups: FailureGroup[]) =>
  groups.reduce((sum, group) => sum + group.paths.length, 0);

function Notices({ cleaner }: { cleaner: Cleaner }) {
  const { t } = useI18n();
  const { info, scan, cleaned, restored, error, task } = cleaner;
  const [closedIssues, setClosedIssues] = useState("");
  const [isElevationClosed, setIsElevationClosed] = useState(false);
  const issues = scan?.issues.join("\n") ?? "";

  return (
    <>
      {error && (
        <Notice tone="error" onClose={cleaner.dismissError}>
          {t.error[error.code]}
          {(error.code === "other" || error.code === "saveFailed") && (
            <p className="text-xs select-text">{error.message}</p>
          )}
        </Notice>
      )}
      {info?.elevationFailed && !isElevationClosed && (
        <Notice tone="warning" onClose={() => setIsElevationClosed(true)}>
          {t.elevationFailed}
        </Notice>
      )}
      {issues && issues !== closedIssues && (
        <Notice tone="warning" onClose={() => setClosedIssues(issues)}>
          {t.ruleIssues}
          <ul className="max-h-24 overflow-y-auto text-xs select-text">
            {scan?.issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </Notice>
      )}
      {cleaned && (
        <Notice
          tone={cleaned.failures.length > 0 ? "warning" : "success"}
          onClose={cleaner.dismissCleaned}
          action={
            !cleaned.permanent &&
            cleaned.deleted > 0 &&
            info?.config.audit_log_enabled && (
              <button
                className="link"
                disabled={task !== null}
                onClick={() => void cleaner.restore(cleaned.runId)}
              >
                {t.undo}
              </button>
            )
          }
        >
          {cleaned.deleted > 0 && (
            <p>
              {(cleaned.permanent ? t.deletedResult : t.trashedResult)(
                cleaned.deleted,
                formatBytes(cleaned.freedBytes),
              )}
            </p>
          )}
          {cleaned.missing > 0 && <p>{t.missingResult(cleaned.missing)}</p>}
          {cleaned.failures.length > 0 && <p>{t.failedResult(countPaths(cleaned.failures))}</p>}
          <Failures groups={cleaned.failures} />
          {cleaned.warnings.map((warning) => (
            <p key={warning}>
              {t.recordWarning} <span className="text-xs select-text">{warning}</span>
            </p>
          ))}
        </Notice>
      )}
      {restored && (
        <Notice
          tone={restored.failures.length + restored.skipped > 0 ? "warning" : "success"}
          onClose={cleaner.dismissRestored}
        >
          {restored.restored > 0 && <p>{t.restoredResult(restored.restored)}</p>}
          {restored.skipped > 0 && <p>{t.skippedResult(restored.skipped)}</p>}
          {restored.notFound > 0 && <p>{t.notFoundResult(restored.notFound)}</p>}
          {restored.failures.length > 0 && <p>{t.failedResult(countPaths(restored.failures))}</p>}
          {restored.restored + restored.skipped + restored.notFound === 0 &&
            restored.failures.length === 0 && <p>{t.nothingRestored}</p>}
          <Failures groups={restored.failures} />
        </Notice>
      )}
    </>
  );
}

interface EntriesViewProps {
  cleaner: Cleaner;
  ruleId: string | null;
  query: string;
  onScanAll: () => void;
}

function EntriesView({ cleaner, ruleId, query, onScanAll }: EntriesViewProps) {
  const { scan, task, all } = cleaner;
  const { t, os } = useI18n();
  const [sort, setSort] = useState<Sort>({ key: "size", descending: true });
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const entries = scan?.entries;
  const items = useMemo(
    () => visibleEntries(entries ?? [], ruleId, query, sort),
    [entries, ruleId, query, sort],
  );

  if (task) return <Working cleaner={cleaner} />;
  if (!scan) return null;

  const findRule = (id: string) => scan.rules.find((rule) => rule.id === id);
  const rule = ruleId === null ? undefined : findRule(ruleId);
  const skipped = scan.skipped.find((skip) => skip.ruleId === ruleId);
  const active = activeIndex === null ? undefined : scan.entries[activeIndex];
  const blocked = scan.plans.permanent.blocked.find((entry) => entry.path === active?.path);

  const content = () => {
    if (skipped)
      return (
        <Placeholder
          icon={<LockKeyhole size={32} />}
          title={t.skip[skipped.reason]}
          hint={skipped.reason === "unreadable" && os === "macos" && t.diskAccessHint}
        >
          {skipped.reason === "unreadable" && os === "macos" && (
            <button className="btn" onClick={() => void cleaner.openDiskAccessSettings()}>
              {t.openSettings}
            </button>
          )}
        </Placeholder>
      );
    if (items.length === 0 && query.trim())
      return <Placeholder icon={<SearchX size={32} />} title={t.noMatch} hint={t.noMatchHint} />;
    if (items.length === 0)
      return (
        <Placeholder
          icon={<CircleCheck size={32} />}
          title={t.nothingFound}
          hint={t.nothingFoundHint}
        >
          {!all && ruleId === null && (
            <button className="btn" onClick={onScanAll}>
              {t.showAll}
            </button>
          )}
        </Placeholder>
      );
    return (
      <EntryList
        items={items}
        rules={ruleId === null ? scan.rules : undefined}
        sort={sort}
        activeIndex={activeIndex}
        onSort={setSort}
        onSelect={(indices, selected) => void cleaner.setSelected(indices, selected)}
        onActivate={setActiveIndex}
      />
    );
  };

  return (
    <>
      <div className="shrink-0 border-b px-4 py-3">
        <h1 className="flex items-center gap-2 text-base font-semibold">
          {rule?.label ?? t.allCategories}
          {rule && <SafetyBadge safety={rule.safety} />}
        </h1>
        <p className="mt-0.5 max-w-3xl text-text-2">{rule?.description ?? t.allDescription}</p>
      </div>
      <div className="flex min-h-0 flex-1">
        {content()}
        {active && (
          <DetailPane
            entry={active}
            rule={findRule(active.ruleId)}
            blocked={blocked && t.blocked[blocked.reason]}
            onReveal={() => void cleaner.reveal(activeIndex!)}
            onClose={() => setActiveIndex(null)}
          />
        )}
      </div>
      <ActionBar
        plans={scan.plans}
        rules={scan.rules}
        onReset={() => void cleaner.resetSelection()}
        onClean={(permanent, count) => void cleaner.clean(permanent, count)}
      />
    </>
  );
}

function Working({ cleaner }: { cleaner: Cleaner }) {
  const { t } = useI18n();
  const { task, progress, scan } = cleaner;
  const label = (id: string) => scan?.rules.find((rule) => rule.id === id)?.label ?? "";

  const hint = () => {
    if (progress?.kind === "scanning")
      return t.scannedFiles(label(progress.ruleId) || t.preparing, progress.files);
    if (progress?.kind === "inspecting") return t.inspecting;
    if (progress?.kind === "cleaning") return t.cleaningProgress(progress.done, progress.total);
    return t.preparing;
  };
  const title = { scanning: t.scanning, cleaning: t.cleaning, restoring: t.restoring };

  return (
    <Placeholder
      icon={<LoaderCircle size={32} className="animate-spin text-accent" />}
      title={title[task ?? "scanning"]}
      hint={task !== "restoring" && hint()}
    >
      {progress?.kind === "cleaning" && (
        <progress
          className="w-64 accent-accent"
          value={progress.done}
          max={progress.total}
          aria-label={t.cleaning}
        />
      )}
    </Placeholder>
  );
}
