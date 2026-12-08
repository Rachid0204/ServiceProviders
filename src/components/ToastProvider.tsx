import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react';
import { uiText } from '../i18n/uiCopy.ts';

export type ToastTone = 'success' | 'info' | 'error';

interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export const useToast = () => useContext(ToastContext);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 3400);
    },
    [dismissToast]
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="fixed bottom-16 md:bottom-5 end-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
        >
          {toasts.map((toast) => {
            const Icon =
              toast.tone === 'error'
                ? AlertCircle
                : toast.tone === 'info'
                ? Info
                : CheckCircle2;
            const toneClasses =
              toast.tone === 'error'
                ? 'bg-rose-900 text-white border-rose-800'
                : toast.tone === 'info'
                ? 'bg-slate-900 text-white border-slate-800'
                : 'bg-slate-900 text-white border-emerald-700';

            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl border shadow-lg text-xs font-medium transition-opacity duration-150 ${toneClasses}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      toast.tone === 'error'
                        ? 'text-rose-300'
                        : toast.tone === 'info'
                        ? 'text-sky-300'
                        : 'text-emerald-400'
                    }`}
                  />
                  <span className="leading-snug">{toast.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label={
                    uiText(typeof document !== 'undefined' && document.documentElement.lang === 'ar')
                      .ux.toastCloseAria
                  }
                  className="p-1 text-slate-300 hover:text-white rounded cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
};
