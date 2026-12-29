import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface NotifyOptions {
  message: string;
  variant?: ToastVariant;
  /** Milliseconds before it goes by itself. */
  duration?: number;
}

interface Toasts {
  notify: (o: NotifyOptions) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  warning: (message: string) => void;
  info: (message: string) => void;
}

const Context = createContext<Toasts | null>(null);

const icons: Record<ToastVariant, ReactNode> = {
  success: <CheckCircle2 size={18} className="text-success" aria-hidden />,
  error: <XCircle size={18} className="text-danger" aria-hidden />,
  warning: <AlertTriangle size={18} className="text-warning" aria-hidden />,
  info: <Info size={18} className="text-calm" aria-hidden />,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Array<{ id: number; message: string; variant: ToastVariant }>>([]);
  const next = useRef(1);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const notify = useCallback(
    ({ message, variant = 'info', duration = variant === 'error' ? 8_000 : 4_500 }: NotifyOptions) => {
      const id = next.current++;
      setToasts((all) => [...all.slice(-2), { id, message, variant }]);
      const t = setTimeout(() => {
        timers.current.delete(t);
        dismiss(id);
      }, duration);
      timers.current.add(t);
    },
    [dismiss],
  );
  useEffect(() => {
    const all = timers.current;
    return () => all.forEach(clearTimeout);
  }, []);

  const value = useMemo<Toasts>(
    () => ({
      notify,
      success: (message) => notify({ message, variant: 'success' }),
      error: (message) => notify({ message, variant: 'error' }),
      warning: (message) => notify({ message, variant: 'warning' }),
      info: (message) => notify({ message, variant: 'info' }),
    }),
    [notify],
  );

  return (
    <Context.Provider value={value}>
      {children}
      {createPortal(
        <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-[110] flex flex-col gap-2 sm:left-auto sm:right-4 sm:w-[360px]">
          {toasts.map((t) => (
            <div key={t.id} className="settle pointer-events-auto flex items-start gap-3 rounded-[10px] border border-border-strong bg-surface-overlay p-3.5">
              <span className="mt-px shrink-0">{icons[t.variant]}</span>
              <p className="min-w-0 flex-1 text-[14px] leading-[1.45] text-white">{t.message}</p>
              <button type="button" onClick={() => dismiss(t.id)} className="shrink-0 rounded p-0.5 text-calm transition-colors hover:text-white" aria-label="Dismiss">
                <X size={15} />
              </button>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </Context.Provider>
  );
}

export function useToast(): Toasts {
  const t = useContext(Context);
  if (!t) throw new Error('useToast outside ToastProvider');
  return t;
}
