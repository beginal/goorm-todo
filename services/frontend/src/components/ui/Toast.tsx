import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { X } from 'phosphor-react';

type ToastKind = 'info' | 'success' | 'error';

type Toast = {
  id: string;
  kind: ToastKind;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

type ToastContextValue = {
  pushToast: (toast: Omit<Toast, 'id'> & { durationMs?: number }) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const randomId = () => {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const remove = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<Toast, 'id'> & { durationMs?: number }) => {
      const id = randomId();
      const durationMs = toast.durationMs ?? 3500;
      const next: Toast = { id, kind: toast.kind, message: toast.message, actionLabel: toast.actionLabel, onAction: toast.onAction };
      setToasts((prev) => [...prev, next]);
      window.setTimeout(() => remove(id), durationMs);
    },
    [remove]
  );

  const value = useMemo(() => ({ pushToast }), [pushToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {createPortal(
        <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={clsx(
                "w-[320px] rounded-xl border shadow-lg bg-background px-4 py-3",
                t.kind === 'error'
                  ? "border-danger/30"
                  : t.kind === 'success'
                    ? "border-primary/30"
                    : "border-border"
              )}
            >
              <div className="flex items-start gap-3">
                <div
                  className={clsx(
                    "mt-0.5 h-2.5 w-2.5 rounded-full flex-shrink-0",
                    t.kind === 'error'
                      ? "bg-danger"
                      : t.kind === 'success'
                        ? "bg-primary"
                        : "bg-text-tertiary"
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-text break-words">{t.message}</div>
                  {t.actionLabel && t.onAction && (
                    <button
                      type="button"
                      className="mt-2 text-xs font-semibold text-primary hover:underline"
                      onClick={() => {
                        try {
                          t.onAction?.();
                        } finally {
                          remove(t.id);
                        }
                      }}
                    >
                      {t.actionLabel}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-text-tertiary hover:text-text hover:bg-surface"
                  onClick={() => remove(t.id)}
                  title="닫기"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>,
        document.body
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within <ToastProvider />');
  return ctx;
}

