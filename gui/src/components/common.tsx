import { CircleAlert, CircleCheck, TriangleAlert, X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { formatBytes } from "../lib/format";
import { useI18n } from "../lib/i18n";
import type { FailureGroup, Safety } from "../lib/types";

const SAFETY_STYLE: Record<Safety, string> = {
  Safe: "bg-safe-soft text-safe",
  Caution: "bg-caution-soft text-caution",
  Review: "bg-danger-soft text-danger",
};

export const SAFETY_DOT: Record<Safety, string> = {
  Safe: "bg-safe",
  Caution: "bg-caution",
  Review: "bg-danger",
};

export function SafetyBadge({ safety }: { safety: Safety }) {
  const { t } = useI18n();
  return <span className={`badge ${SAFETY_STYLE[safety]}`}>{t.safety[safety]}</span>;
}

const NOTICE = {
  success: { style: "bg-safe-soft text-safe", Icon: CircleCheck },
  warning: { style: "bg-caution-soft text-caution", Icon: TriangleAlert },
  error: { style: "bg-danger-soft text-danger", Icon: CircleAlert },
};

interface NoticeProps {
  tone: keyof typeof NOTICE;
  children: ReactNode;
  action?: ReactNode;
  onClose?: () => void;
}

export function Notice({ tone, children, action, onClose }: NoticeProps) {
  const { t } = useI18n();
  const { style, Icon } = NOTICE[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex shrink-0 items-start gap-2.5 border-b px-4 py-2.5 ${style}`}
    >
      <Icon size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
      {onClose && (
        <button onClick={onClose} aria-label={t.close} className="rounded p-0.5 hover:bg-hover">
          <X size={16} />
        </button>
      )}
    </div>
  );
}

export function Failures({ groups }: { groups: FailureGroup[] }) {
  const { t } = useI18n();
  return groups.map(({ message, paths }) => (
    <details key={message} className="mt-1">
      <summary>
        {message} ({t.items(paths.length)})
      </summary>
      <ul className="mt-1 max-h-32 overflow-auto pl-4 text-xs select-text">
        {paths.map((path) => (
          <li key={path} className="break-all">
            {path}
          </li>
        ))}
      </ul>
    </details>
  ));
}

interface DialogProps {
  title: string;
  children?: ReactNode;
  action: string;
  danger?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** 確認のためのダイアログ。Esc とキャンセルは、何もせずに閉じる。 */
export function Dialog(props: DialogProps) {
  const { title, children, action, danger, disabled, onConfirm, onClose } = props;
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="dialog-title"
      className="m-auto w-[480px] rounded-xl border bg-bg p-5 text-text shadow-2xl"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (disabled) return;
          onClose();
          onConfirm();
        }}
      >
        <h2 id="dialog-title" className="text-base font-semibold">
          {title}
        </h2>
        {children}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button
            type="submit"
            disabled={disabled}
            className={`btn ${danger ? "border-transparent bg-danger-soft text-danger" : "btn-primary"}`}
          >
            {action}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export interface Share {
  key: string;
  label: string;
  count: number;
  size: number;
}

/** 全体に占める割合の一覧。 */
export function ShareList({ title, shares }: { title: string; shares: Share[] }) {
  const { t } = useI18n();
  const total = shares.reduce((sum, share) => sum + share.size, 0);
  return (
    <section>
      <h3 className="mb-1 text-xs font-medium text-text-2">{title}</h3>
      <ul className="space-y-1.5">
        {shares.map(({ key, label, count, size }) => (
          <li key={key}>
            <div className="flex gap-2 text-xs">
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <span className="text-text-2">{t.items(count)}</span>
              <span className="w-16 text-right tabular-nums">{formatBytes(size)}</span>
            </div>
            <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-hover">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${total === 0 ? 0 : (size / total) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface PlaceholderProps {
  icon: ReactNode;
  title: string;
  hint?: ReactNode;
  children?: ReactNode;
}

/** 一覧の代わりに、中央に出す案内。 */
export function Placeholder({ icon, title, hint, children }: PlaceholderProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <div className="mb-1 text-text-2">{icon}</div>
      <p className="text-base font-semibold">{title}</p>
      {hint && <p className="max-w-md text-text-2">{hint}</p>}
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}
