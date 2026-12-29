import { useCallback, useContext, useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { falha } from '../../copy/comum/falha';
import { errorMessage } from '../../lib/errors';
import { atPath, stillAt } from '../../lib/whenHere';
import { ToastContext } from './toastContext';

/**
 * What came of something sent from a screen the person already left, or closed: over whatever is open by then. While
 * they are still on it, the screen itself says so and nothing is shown here. `path` is a page that also tells it.
 */
export const useLateNotice = () => {
  const toasts = useContext(ToastContext);
  const { key } = useLocation();
  const of = useAuth().authUser?.id;
  const drawn = useRef<string | null>(null);
  useLayoutEffect(() => {
    drawn.current = key;
    return () => {
      drawn.current = null;
    };
  }, [key]);
  const show = useCallback(
    (message: string, options: Parameters<NonNullable<typeof toasts>['show']>[1], path?: string) => {
      if ((drawn.current !== null && stillAt(drawn.current)) || (path !== undefined && atPath(path))) return;
      toasts?.show(message, { ...options, of });
    },
    [toasts, of],
  );
  return {
    /** `what` completes "Não deu certo …". It stays until it is closed: nothing else would tell. */
    failed: useCallback((what: string, error: unknown, path?: string) => show(falha.depois(what, errorMessage(error)), { tone: 'error', duration: 0 }, path), [show]),
    done: useCallback((message: string, path?: string) => show(message, { tone: 'success' }, path), [show]),
  };
};
