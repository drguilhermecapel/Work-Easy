import React, { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { ToastContext, type ToastApi, type ToastTone } from './toastContext';

type Toast = { id: number; message: string; tone: ToastTone; of?: string };

const tones: Record<ToastTone, string> = {
  info: 'border-gray-200 text-gray-800',
  success: 'border-green-200 text-green-800',
  error: 'border-red-200 text-red-700',
};

const DEFAULT_DURATION = 5000;

/**
 * Short messages at the bottom of the screen. The region is always in the page and is
 * aria-live="polite", so a message is announced when it appears without taking the focus.
 * Each one leaves by itself after `duration` or by its close button. Below md the region
 * stays above the BottomNav (3.5rem plus the safe area), which is fixed to the same edge.
 * It is one level above the update notice (PwaUpdateNotice, z-50), which sits in the same place:
 * the answer to what the person just did must not be hidden behind a notice that can wait.
 */
const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const who = useAuth().authUser?.id;
  const [all, setToasts] = useState<Toast[]>([]);
  const toasts = all.filter(toast => toast.of === undefined || toast.of === who);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts(list => list.filter(toast => toast.id !== id));
  }, []);

  const show = useCallback<ToastApi['show']>(
    (message, { tone = 'info', duration = DEFAULT_DURATION, of } = {}) => {
      const id = nextId.current++;
      setToasts(list => [...list, { id, message, tone, of }]);
      if (duration > 0) timers.current.set(id, setTimeout(() => dismiss(id), duration));
      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(timer => clearTimeout(timer));
  }, []);

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        data-toast-region=""
        className="pointer-events-none fixed inset-x-0 bottom-0 z-60 flex max-md:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] flex-col items-center gap-2 p-4"
      >
        {toasts.map(toast => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border bg-white px-4 py-3 text-base shadow-lg ${tones[toast.tone]}`}
          >
            <span className="flex-1">{toast.message}</span>
            <button type="button" aria-label="Fechar aviso" className="-m-3 flex min-h-11 min-w-11 shrink-0 items-center justify-center text-gray-500 hover:text-gray-700" onClick={() => dismiss(toast.id)}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export default ToastProvider;
