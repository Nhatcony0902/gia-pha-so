import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  CircleAlert,
  CircleCheck,
  CircleQuestionMark,
  CircleX,
  Info,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
} from "../../lib/ui-classes";

type Tone = "success" | "info" | "warning" | "error";
type Toast = { id: number; message: string; tone: Tone };
type Dialog =
  | { kind: "alert"; title: string; message: string; tone: Tone }
  | {
      kind: "confirm";
      title: string;
      message: string;
      labels?: ConfirmLabels;
      resolve: (value: boolean) => void;
    };
/** Chữ trên hai nút của hộp xác nhận (mặc định "Xác nhận" và "Hủy"). */
export type ConfirmLabels = { confirm?: string; cancel?: string };
type NotificationContextValue = {
  toast: (message: string, tone?: Tone) => void;
  alert: (title: string, message: string, tone?: Tone) => void;
  confirm: (title: string, message: string, labels?: ConfirmLabels) => Promise<boolean>;
};
const NotificationContext = createContext<NotificationContextValue | null>(
  null,
);

const TOAST_MS = 3500;

/** Biểu tượng và màu của từng loại thông báo: nền nhạt cho vòng biểu tượng, màu đậm cho nét và thanh thời gian. */
const toneStyle: Record<Tone, { Icon: LucideIcon; icon: string; bar: string }> = {
  success: { Icon: CircleCheck, icon: "bg-[#e4f4ea] text-[#2f8552]", bar: "bg-[#3f9b63]" },
  info: { Icon: Info, icon: "bg-[#e5eef0] text-[#3d6b78]", bar: "bg-[#52796e]" },
  warning: { Icon: TriangleAlert, icon: "bg-[#fbf0dc] text-[#a06e2b]", bar: "bg-[#c28b32]" },
  error: { Icon: CircleX, icon: "bg-[#fbe7e3] text-[#b5412f]", bar: "bg-[#c84d3c]" },
};

const dialogIcon = (dialog: Dialog) =>
  dialog.kind === "confirm"
    ? { Icon: CircleQuestionMark, icon: "bg-[#fbf0dc] text-[#a06e2b]" }
    : dialog.tone === "error"
      ? { Icon: CircleAlert, icon: toneStyle.error.icon }
      : toneStyle[dialog.tone];

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialogs, setDialogs] = useState<Dialog[]>([]);
  const nextId = useRef(0);
  const previousFocus = useRef<HTMLElement | null>(null);
  const actionRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const active = dialogs[0];
  const dismissToast = useCallback(
    (id: number) =>
      setToasts((items) => items.filter((item) => item.id !== id)),
    [],
  );
  const toast = useCallback(
    (message: string, tone: Tone = "info") => {
      const id = ++nextId.current;
      setToasts((items) => [...items, { id, message, tone }]);
      window.setTimeout(() => dismissToast(id), TOAST_MS);
    },
    [dismissToast],
  );
  const alert = useCallback(
    (title: string, message: string, tone: Tone = "error") =>
      setDialogs((items) => [
        ...items,
        { kind: "alert", title, message, tone },
      ]),
    [],
  );
  const confirm = useCallback(
    (title: string, message: string, labels?: ConfirmLabels) =>
      new Promise<boolean>((resolve) =>
        setDialogs((items) => [
          ...items,
          { kind: "confirm", title, message, labels, resolve },
        ]),
      ),
    [],
  );
  const close = useCallback((answer = false) => {
    setDialogs((items) => {
      const first = items[0];
      if (first?.kind === "confirm") first.resolve(answer);
      return items.slice(1);
    });
  }, []);
  useEffect(() => {
    if (!active) return;
    previousFocus.current = document.activeElement as HTMLElement;
    actionRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(false);
      if (event.key === "Tab") {
        const controls = panelRef.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled), [href], input:not(:disabled)",
        );
        if (!controls?.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previousFocus.current?.focus();
    };
  }, [active, close]);
  const value = useMemo(
    () => ({ toast, alert, confirm }),
    [toast, alert, confirm],
  );
  return (
    <NotificationContext.Provider value={value}>
      {children}
      {createPortal(
        <>
          <div
            className="pointer-events-none fixed right-4 bottom-4 z-100 grid w-[min(24rem,calc(100vw-2rem))] gap-2.5"
            aria-live="polite"
          >
            {toasts.map((item) => {
              const { Icon, icon, bar } = toneStyle[item.tone];
              return (
                <div
                  key={item.id}
                  role={item.tone === "error" ? "alert" : "status"}
                  className="pointer-events-auto relative flex animate-[toast-in_0.22s_ease-out] items-start gap-3 overflow-hidden rounded-xl border border-border-default bg-white py-3 pr-2.5 pl-3 text-ink shadow-[0_10px_30px_rgba(24,51,46,0.14),0_2px_6px_rgba(24,51,46,0.06)]"
                >
                  <span className={`grid size-8 shrink-0 place-items-center rounded-full ${icon}`}>
                    <Icon size={18} strokeWidth={2.2} />
                  </span>
                  <p className="m-0 min-w-0 flex-1 self-center py-0.5 text-sm leading-5 font-medium text-ink">
                    {item.message}
                  </p>
                  <button
                    className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-ink-subtle transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-focus"
                    type="button"
                    aria-label="Đóng thông báo"
                    onClick={() => dismissToast(item.id)}
                  >
                    <X size={16} />
                  </button>
                  <span
                    aria-hidden
                    className={`absolute bottom-0 left-0 h-[3px] w-full origin-left opacity-70 ${bar}`}
                    style={{ animation: `toast-progress ${TOAST_MS}ms linear forwards` }}
                  />
                </div>
              );
            })}
          </div>
          {active && (
            <div className="fixed inset-0 z-110 grid animate-[fade-in_0.15s_ease-out] place-items-center bg-[rgba(16,34,30,0.45)] p-4 backdrop-blur-[3px]">
              <div
                ref={panelRef}
                className="w-[min(26rem,100%)] animate-[dialog-in_0.18s_ease-out] rounded-2xl border border-border-default bg-white p-6 text-center text-ink shadow-[0_24px_60px_rgba(16,34,30,0.25)]"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="dialog-title"
                aria-describedby="dialog-description"
              >
                {(() => {
                  const { Icon, icon } = dialogIcon(active);
                  return (
                    <span className={`mx-auto mb-4 grid size-12 place-items-center rounded-full ${icon}`}>
                      <Icon size={22} strokeWidth={2.1} />
                    </span>
                  );
                })()}
                <h2
                  id="dialog-title"
                  className="m-0 font-display text-lg leading-snug font-semibold text-ink"
                >
                  {active.title}
                </h2>
                <p
                  id="dialog-description"
                  className="mt-2 mb-0 text-[0.95rem] leading-6 whitespace-pre-line text-ink-muted"
                >
                  {active.message}
                </p>
                <div className="mt-6 flex justify-center gap-2.5">
                  {active.kind === "confirm" && (
                    <button
                      type="button"
                      className={`${compactSecondaryButtonClass} min-w-24`}
                      onClick={() => close(false)}
                    >
                      {active.labels?.cancel ?? "Hủy"}
                    </button>
                  )}
                  <button
                    ref={actionRef}
                    type="button"
                    className={`${compactPrimaryButtonClass} min-w-24`}
                    onClick={() => close(true)}
                  >
                    {active.kind === "confirm"
                      ? (active.labels?.confirm ?? "Xác nhận")
                      : "Đã hiểu"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>,
        document.body,
      )}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const value = useContext(NotificationContext);
  if (!value)
    throw new Error(
      "useNotifications must be used inside NotificationProvider",
    );
  return value;
}
