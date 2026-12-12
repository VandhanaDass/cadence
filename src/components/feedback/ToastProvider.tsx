import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  pushToast: (input: { title: string; description?: string; tone?: ToastTone; durationMs?: number }) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_META: Record<
  ToastTone,
  { icon: typeof Info; border: string; iconColor: string }
> = {
  info: {
    icon: Info,
    border: 'border-[var(--cadence-info-border)]',
    iconColor: 'text-[var(--cadence-info)]',
  },
  success: {
    icon: CheckCircle2,
    border: 'border-[var(--cadence-success-border)]',
    iconColor: 'text-[var(--cadence-success)]',
  },
  warning: {
    icon: TriangleAlert,
    border: 'border-[var(--cadence-warning-border)]',
    iconColor: 'text-[var(--cadence-warning)]',
  },
  error: {
    icon: AlertCircle,
    border: 'border-[var(--cadence-error-border)]',
    iconColor: 'text-[var(--cadence-error)]',
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    ({
      title,
      description,
      tone = 'info',
      durationMs = 4000,
    }: {
      title: string;
      description?: string;
      tone?: ToastTone;
      durationMs?: number;
    }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      const timer = setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  useEffect(() => {
    const map = timersRef.current;
    return () => {
      for (const timer of map.values()) {
        clearTimeout(timer);
      }
      map.clear();
    };
  }, []);

  const value = useMemo(() => ({ pushToast, dismissToast }), [pushToast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-20 right-4 z-[var(--cadence-z-toast)] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 sm:bottom-6"
      >
        <AnimatePresence initial={false}>
          {toasts.map((item) => {
            const meta = TONE_META[item.tone];
            const Icon = meta.icon;
            return (
              <motion.div
                key={item.id}
                role="status"
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                transition={{ duration: 0.18 }}
                className={cn(
                  'pointer-events-auto flex items-start gap-3 rounded-2xl border bg-[var(--cadence-surface)] p-3.5 text-[var(--cadence-text)] shadow-[var(--cadence-shadow-elevated)] backdrop-blur-xl',
                  meta.border
                )}
              >
                <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', meta.iconColor)} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[var(--cadence-text)]">{item.title}</p>
                  {item.description && (
                    <p className="mt-0.5 text-xs text-[var(--cadence-text-muted)]">
                      {item.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(item.id)}
                  aria-label="Dismiss notification"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[var(--cadence-text-muted)] hover:bg-[var(--cadence-surface-muted)] hover:text-[var(--cadence-text)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
}
