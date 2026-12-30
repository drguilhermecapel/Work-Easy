import { createContext } from 'react';

export type ToastTone = 'info' | 'success' | 'error';

export type ToastApi = {
  /** Shows a short message and returns its id. `duration` in ms; 0 keeps it until dismissed. With `of`, the account it is about: nobody else using the phone sees it. */
  show: (message: string, options?: { tone?: ToastTone; duration?: number; of?: string }) => number;
  dismiss: (id: number) => void;
};

export const ToastContext = createContext<ToastApi | null>(null);
