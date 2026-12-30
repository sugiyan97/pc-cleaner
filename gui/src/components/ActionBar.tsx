import { ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { formatBytes } from "../lib/format";
import { useI18n } from "../lib/i18n";
import type { Plan, Plans, Rule } from "../lib/types";
import { Dialog, ShareList } from "./common";

interface ActionBarProps {
  plans: Plans;
  rules: Rule[];
  onReset: () => void;
  onClean: (permanent: boolean, confirmedCount: number) => void;
}

export function ActionBar({ plans, rules, onReset, onClean }: ActionBarProps) {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [confirming, setConfirming] = useState<"trash" | "permanent" | null>(null);
  const { trash, permanent } = plans;
  // ゴミ箱の中身は完全削除でしか消せない。選択中の合計には、それも含める。
  const { count, size } = permanent;
  const Chevron = isOpen ? ChevronDown : ChevronUp;

  const hints = [
    trash.trashDisabled && t.trashDisabledHint,
    trash.requiresPermanent > 0 && t.trashOnlyHint(trash.requiresPermanent),
    permanent.blocked.length > 0 && t.blockedHint(permanent.blocked.length),
  ].filter((hint) => hint !== false);

  return (
    <footer className="shrink-0 border-t bg-surface">
      {isOpen && count > 0 && (
        <div className="max-h-60 overflow-y-auto border-b px-4 py-3" data-testid="breakdown">
          <Shares plan={permanent} rules={rules} />
        </div>
      )}
      {hints.map((hint) => (
        <p key={hint} className="px-4 pt-2 text-xs text-caution">
          {hint}
        </p>
      ))}
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1" data-testid="selection">
          {count === 0 ? (
            <span className="text-text-2">{t.nothingSelected}</span>
          ) : (
            <>
              <span className="text-lg leading-6 font-semibold tabular-nums">
                {formatBytes(size)}
              </span>
              <span className="ml-2 text-text-2">{t.selected(count)}</span>
            </>
          )}
          <div className="flex gap-3 text-xs">
            {count > 0 && (
              <button
                className="flex items-center gap-0.5 text-text-2 hover:text-text"
                aria-expanded={isOpen}
                onClick={() => setIsOpen(!isOpen)}
              >
                {t.breakdown}
                <Chevron size={12} />
              </button>
            )}
            <button className="text-text-2 hover:text-text" onClick={onReset}>
              {t.resetSelection}
            </button>
          </div>
        </div>
        <button
          className="btn btn-danger"
          disabled={count === 0}
          onClick={() => setConfirming("permanent")}
        >
          {t.deletePermanently}
        </button>
        <button
          className="btn btn-primary px-4"
          disabled={trash.count === 0 || trash.trashDisabled}
          onClick={() => setConfirming("trash")}
        >
          <Trash2 size={14} />
          {t.moveToTrash}
        </button>
      </div>
      {confirming && (
        <CleanDialog
          plan={plans[confirming]}
          rules={rules}
          permanent={confirming === "permanent"}
          onConfirm={(confirmedCount) => onClean(confirming === "permanent", confirmedCount)}
          onClose={() => setConfirming(null)}
        />
      )}
    </footer>
  );
}

function Shares({ plan, rules }: { plan: Plan; rules: Rule[] }) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-2 gap-6">
      <ShareList
        title={t.byRule}
        shares={plan.byRule.map((share) => ({
          ...share,
          key: share.ruleId,
          label: rules.find((rule) => rule.id === share.ruleId)?.label ?? share.ruleId,
        }))}
      />
      <ShareList
        title={t.bySize}
        shares={plan.bySize.map((share) => ({
          ...share,
          key: share.bucket,
          label: t.bucket[share.bucket],
        }))}
      />
    </div>
  );
}

interface CleanDialogProps {
  plan: Plan;
  rules: Rule[];
  permanent: boolean;
  onConfirm: (confirmedCount: number) => void;
  onClose: () => void;
}

/** 完全削除では、誤って押しても進まないように件数の入力を求める（F-DEL-06）。 */
function CleanDialog({ plan, rules, permanent, onConfirm, onClose }: CleanDialogProps) {
  const { t } = useI18n();
  const [typed, setTyped] = useState("");
  return (
    <Dialog
      title={permanent ? t.confirmPermanentTitle(plan.count) : t.confirmTrashTitle(plan.count)}
      action={permanent ? t.deleteAction : t.moveToTrash}
      danger={permanent}
      disabled={permanent && typed.trim() !== String(plan.count)}
      onConfirm={() => onConfirm(permanent ? Number(typed) : plan.count)}
      onClose={onClose}
    >
      <p className={`mt-1 ${permanent ? "text-danger" : "text-text-2"}`}>
        {permanent ? t.confirmPermanentBody : t.confirmTrashBody}
      </p>
      <p className="my-3 text-2xl font-semibold tabular-nums">{formatBytes(plan.size)}</p>
      <Shares plan={plan} rules={rules} />
      {permanent && (
        <label className="mt-4 block">
          {t.typeCount(plan.count)}
          <input
            autoFocus
            inputMode="numeric"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className="field mt-1 block w-full"
          />
        </label>
      )}
    </Dialog>
  );
}
