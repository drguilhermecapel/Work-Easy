import { useContext } from 'react';
import { ToastContext, type ToastApi } from './toastContext';

/** Access to the toast region; the screen must be under ToastProvider. */
export const useToast = (): ToastApi => {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside ToastProvider');
  return api;
};
