import { createContext } from 'react';

export type ToastTone = 'info' | 'success' | 'error';

export type ToastApi = {
  /** Shows a short message and returns its id. `duration` in ms; 0 keeps it until dismissed. */
  show: (message: string, options?: { tone?: ToastTone; duration?: number }) => number;
  dismiss: (id: number) => void;
};

export const ToastContext = createContext<ToastApi | null>(null);
