import { refreshPublicSettings } from '../config/features';

/** How often the switches are read again while the app stays open. */
export const REFRESH_MS = 5 * 60 * 1000;

/**
 * Re-reads the switches when the app comes back to the foreground and every 5 minutes, so what the server turns off
 * takes effect without reopening the app. Returns the function that stops it.
 */
export const watchSwitches = (onRefresh: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => undefined;
  const refresh = () => {
    refreshPublicSettings();
    onRefresh();
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') refresh();
  };
  document.addEventListener('visibilitychange', onVisible);
  const timer = window.setInterval(refresh, REFRESH_MS);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.clearInterval(timer);
  };
};
