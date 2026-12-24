// "Letras e botões maiores" (plan FD-06): one switch for every screen, old or new. On, the document root goes to
// 125% (one rule in index.css), so 16 px text reads at 20 px and a 48 px button at 60 px. The choice stays in this
// browser (localStorage), like the theme (lib/theme.ts), and is applied in index.tsx before React paints.
// It replaces the ride-only "modo simplificado" (ride-simple), whose stored "on" still counts.

export type UiSize = 'normal' | 'large';

const KEY = 'workeasy:size';
const LEGACY_RIDE_KEY = 'ride-simple';
let active: UiSize = 'normal';
const listeners = new Set<() => void>();

/** The size the page shows now. */
export const activeUiSize = (): UiSize => active;

/** Calls back whenever the size changes; returns the function that stops it. */
export const subscribeUiSize = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The stored choice; normal when there is none or the storage cannot be read. */
export const storedUiSize = (): UiSize => {
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored === 'large' || stored === 'normal') return stored;
    return window.localStorage.getItem(LEGACY_RIDE_KEY) === 'on' ? 'large' : 'normal';
  } catch {
    return 'normal';
  }
};

/** Marks the document (html[data-ui-size="large"]) without remembering the choice. */
export const applyUiSize = (size: UiSize): void => {
  active = size;
  if (size === 'large') document.documentElement.dataset.uiSize = 'large';
  else delete document.documentElement.dataset.uiSize;
  for (const listener of listeners) listener();
};

/** Remembers the choice and applies it. A storage that refuses the write only loses the memory. */
export const setUiSize = (size: UiSize): void => {
  try {
    window.localStorage.setItem(KEY, size);
    window.localStorage.removeItem(LEGACY_RIDE_KEY);
  } catch {
    // private mode or a full quota: the size still changes for this visit
  }
  applyUiSize(size);
};
