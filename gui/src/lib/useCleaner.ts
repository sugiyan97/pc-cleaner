import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, toCommandError } from "./api";
import type {
  AppInfo,
  CleanResult,
  CommandError,
  Config,
  Progress,
  RestoreResult,
  RulePref,
  ScanResult,
  Selection,
} from "./types";

export type Task = "scanning" | "cleaning" | "restoring" | null;

/** 走査をやり直さないと反映されない設定。 */
const SCAN_SETTINGS = [
  "lang",
  "age_thresholds",
  "large_file_threshold_bytes",
  "detect_duplicates",
  "user_rules_enabled",
] as const satisfies (keyof Config)[];

/** バックエンドとのやり取りと、画面全体で共有する状態。 */
export function useCleaner() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [all, setAll] = useState(false);
  const [task, setTask] = useState<Task>("scanning");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [cleaned, setCleaned] = useState<CleanResult | null>(null);
  const [restored, setRestored] = useState<RestoreResult | null>(null);
  const [error, setError] = useState<CommandError | null>(null);
  // 選択を続けて変えたとき、遅れて届いた古い計画で上書きしないための番号。
  const latestChange = useRef(0);

  const runScan = useCallback(async (scanAll: boolean) => {
    latestChange.current += 1;
    setAll(scanAll);
    setTask("scanning");
    setProgress(null);
    try {
      setScan(await api.scan(scanAll));
    } catch (e) {
      setError(toCommandError(e));
    } finally {
      setTask(null);
      setProgress(null);
    }
  }, []);

  /** 失敗を知らせる。一覧が古いだけなら、調べ直して最新にする。 */
  const fail = useCallback(
    async (e: unknown) => {
      const commandError = toCommandError(e);
      setError(commandError);
      if (commandError.code !== "busy") await runScan(all);
    },
    [all, runScan],
  );

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void listen<Progress>("progress", (event) => setProgress(event.payload));
    api
      .getAppInfo()
      .then((appInfo) => {
        setInfo(appInfo);
        return runScan(false);
      })
      .catch((e: unknown) => setError(toCommandError(e)));
  }, [runScan]);

  const applySelection = (selection: Selection) =>
    setScan(
      (current) =>
        current && {
          ...current,
          plans: selection.plans,
          entries: current.entries.map((entry, i) => ({
            ...entry,
            selected: selection.selected[i],
          })),
        },
    );

  const setSelected = async (indices: number[], selected: boolean) => {
    if (!scan || task) return;
    const change = ++latestChange.current;
    const changed = new Set(indices);
    // 押した感触が遅れないよう、チェックだけ先に反映する。合計はバックエンド
    // の計算を待つ。
    setScan({
      ...scan,
      entries: scan.entries.map((entry, i) => (changed.has(i) ? { ...entry, selected } : entry)),
    });
    try {
      const plans = await api.setSelected(scan.scanId, indices, selected);
      if (change === latestChange.current) setScan((current) => current && { ...current, plans });
    } catch (e) {
      await fail(e);
    }
  };

  const resetSelection = async () => {
    latestChange.current += 1;
    try {
      applySelection(await api.resetSelection());
    } catch (e) {
      await fail(e);
    }
  };

  const updateConfig = async (patch: Partial<Config>) => {
    if (!info) return;
    const config = { ...info.config, ...patch };
    try {
      const plans = await api.updateConfig(config);
      setInfo({ ...info, config });
      if (SCAN_SETTINGS.some((key) => key in patch)) await runScan(all);
      else setScan((current) => current && { ...current, plans });
    } catch (e) {
      setError(toCommandError(e));
    }
  };

  const setRulePref = async (ruleId: string, pref: RulePref) => {
    if (!info) return;
    latestChange.current += 1;
    try {
      applySelection(await api.setRulePref(ruleId, pref));
      setInfo({
        ...info,
        config: { ...info.config, rule_prefs: { ...info.config.rule_prefs, [ruleId]: pref } },
      });
    } catch (e) {
      setError(toCommandError(e));
    }
  };

  const clean = async (permanent: boolean, confirmedCount: number) => {
    if (!scan) return;
    setCleaned(null);
    setRestored(null);
    setError(null);
    setProgress(null);
    setTask("cleaning");
    try {
      setCleaned(await api.clean(scan.scanId, permanent, confirmedCount));
      await runScan(all);
    } catch (e) {
      setTask(null);
      await fail(e);
    }
  };

  const restore = async (runId: number) => {
    setCleaned(null);
    setRestored(null);
    setError(null);
    setTask("restoring");
    try {
      setRestored(await api.restoreRun(runId));
      await runScan(all);
    } catch (e) {
      setTask(null);
      setError(toCommandError(e));
    }
  };

  /** 状態を変えない操作。失敗だけを知らせる。 */
  const attempt = (action: Promise<void>) =>
    action.catch((e: unknown) => setError(toCommandError(e)));

  return {
    info,
    scan,
    all,
    task,
    progress,
    cleaned,
    restored,
    error,
    dismissCleaned: () => setCleaned(null),
    dismissRestored: () => setRestored(null),
    dismissError: () => setError(null),
    runScan,
    setSelected,
    resetSelection,
    updateConfig,
    setRulePref,
    clean,
    restore,
    reveal: (index: number) => scan && attempt(api.revealEntry(scan.scanId, index)),
    openDiskAccessSettings: () => attempt(api.openDiskAccessSettings()),
    restartAsAdmin: () => attempt(api.restartAsAdmin()),
  };
}

export type Cleaner = ReturnType<typeof useCleaner>;
