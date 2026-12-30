import { type ReactNode, useState } from "react";
import { useI18n } from "../lib/i18n";
import type { AppInfo, Config, Rule, RulePref } from "../lib/types";
import { SafetyBadge } from "./common";

const MIB = 1024 * 1024;
const PREFS: RulePref[] = ["AskEachTime", "AlwaysSelect", "Exclude"];

interface SettingsViewProps {
  info: AppInfo;
  rules: Rule[];
  busy: boolean;
  onChange: (patch: Partial<Config>) => void;
  onPref: (ruleId: string, pref: RulePref) => void;
}

export function SettingsView({ info, rules, busy, onChange, onPref }: SettingsViewProps) {
  const { t } = useI18n();
  const { config } = info;
  const toggle = (
    key: "use_trash" | "audit_log_enabled" | "detect_duplicates" | "user_rules_enabled",
    label: string,
    hint: ReactNode,
  ) => (
    <Row label={label} hint={hint}>
      <input
        type="checkbox"
        aria-label={label}
        checked={config[key]}
        onChange={(event) => onChange({ [key]: event.target.checked })}
      />
    </Row>
  );

  return (
    <fieldset disabled={busy} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
        <Section title={t.general}>
          <Row label={t.language}>
            <select
              aria-label={t.language}
              className="field"
              value={config.lang}
              onChange={(event) => onChange({ lang: event.target.value as Config["lang"] })}
            >
              <option value="Ja">日本語</option>
              <option value="En">English</option>
            </select>
          </Row>
        </Section>
        <Section title={t.deletion}>
          {toggle("use_trash", t.useTrash, t.useTrashHint)}
          {toggle("audit_log_enabled", t.auditLog, t.auditLogHint)}
        </Section>
        <Section title={t.scanSection}>
          <Row label={t.largeFile} hint={t.largeFileHint}>
            <NumberField
              label={t.largeFile}
              unit="MB"
              max={1024 * 1024}
              value={Math.max(1, Math.round(config.large_file_threshold_bytes / MIB))}
              onCommit={(value) => onChange({ large_file_threshold_bytes: value * MIB })}
            />
          </Row>
          {toggle("detect_duplicates", t.duplicates, t.duplicatesHint)}
          {toggle(
            "user_rules_enabled",
            t.userRules,
            <>
              {t.userRulesHint} {t.userRuleCount(rules.filter((rule) => rule.isUserDefined).length)}
            </>,
          )}
        </Section>
        <Section title={t.rulesSection} hint={t.rulesHint}>
          {rules
            .filter((rule) => rule.permitted)
            .map((rule) => (
              <Row
                key={rule.id}
                label={
                  <span className="flex items-center gap-2">
                    {rule.label}
                    <SafetyBadge safety={rule.safety} />
                  </span>
                }
              >
                {rule.ageThresholdDays !== null && !rule.isUserDefined && (
                  <NumberField
                    label={`${rule.label} ${t.threshold}`}
                    unit={t.days}
                    max={3650}
                    value={rule.ageThresholdDays}
                    onCommit={(value) =>
                      onChange({ age_thresholds: { ...config.age_thresholds, [rule.id]: value } })
                    }
                  />
                )}
                <select
                  aria-label={rule.label}
                  className="field"
                  value={config.rule_prefs[rule.id] ?? "AskEachTime"}
                  onChange={(event) => onPref(rule.id, event.target.value as RulePref)}
                >
                  {PREFS.map((pref) => (
                    <option key={pref} value={pref}>
                      {t.pref[pref]}
                    </option>
                  ))}
                </select>
              </Row>
            ))}
        </Section>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs text-text-2">
          <dt>{t.version}</dt>
          <dd>{info.version}</dd>
          <dt>{t.configDir}</dt>
          <dd className="break-all select-text">{info.configDir}</dd>
        </dl>
      </div>
    </fieldset>
  );
}

interface SectionProps {
  title: string;
  hint?: string;
  children: ReactNode;
}

function Section({ title, hint, children }: SectionProps) {
  return (
    <section>
      <h2 className="font-semibold">{title}</h2>
      {hint && <p className="text-xs text-text-2">{hint}</p>}
      <div className="mt-2 divide-y rounded-lg border">{children}</div>
    </section>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-12 items-center gap-3 px-4 py-2">
      <div className="min-w-0 flex-1">
        {label}
        {hint && <p className="text-xs text-text-2">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  unit: string;
  value: number;
  max: number;
  onCommit: (value: number) => void;
}

/** 入力の途中では反映せず、Enter を押すか欄を離れたときに確定する。 */
export function NumberField({ label, unit, value, max, onCommit }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    setDraft(null);
    const entered = Math.round(Number(draft));
    if (!draft?.trim() || Number.isNaN(entered)) return;
    const next = Math.min(max, Math.max(1, entered));
    if (next !== value) onCommit(next);
  };
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-text-2">
      <input
        aria-label={label}
        inputMode="numeric"
        value={draft ?? value}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === "Enter" && commit()}
        className="field w-20 text-right text-text tabular-nums"
      />
      {unit}
    </span>
  );
}
