import { invoke } from "@tauri-apps/api/core";
import type {
  AppInfo,
  CleanResult,
  CommandError,
  Config,
  History,
  Plans,
  RestoreResult,
  RulePref,
  ScanResult,
  Selection,
} from "./types";

export const api = {
  getAppInfo: () => invoke<AppInfo>("get_app_info"),
  scan: (all: boolean) => invoke<ScanResult>("scan", { all }),
  setSelected: (scanId: number, indices: number[], selected: boolean) =>
    invoke<Plans>("set_selected", { scanId, indices, selected }),
  resetSelection: () => invoke<Selection>("reset_selection"),
  setRulePref: (ruleId: string, pref: RulePref) =>
    invoke<Selection>("set_rule_pref", { ruleId, pref }),
  updateConfig: (config: Config) => invoke<Plans>("update_config", { config }),
  clean: (scanId: number, permanent: boolean, confirmedCount: number) =>
    invoke<CleanResult>("clean", { scanId, permanent, confirmedCount }),
  getHistory: () => invoke<History>("get_history"),
  restoreRun: (runId: number) => invoke<RestoreResult>("restore_run", { runId }),
  revealEntry: (scanId: number, index: number) => invoke<void>("reveal_entry", { scanId, index }),
  openDiskAccessSettings: () => invoke<void>("open_disk_access_settings"),
  restartAsAdmin: () => invoke<void>("restart_as_admin"),
};

export function toCommandError(error: unknown): CommandError {
  if (typeof error === "object" && error !== null && "code" in error) return error as CommandError;
  return { code: "other", message: String(error) };
}
