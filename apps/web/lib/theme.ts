// Optional dark theme: off unless the person turns it on in the footer. The choice stays in this
// browser (localStorage). The page asks for the stylesheet (theme-dark.css) only when the theme is on.

export type Theme = 'light' | 'dark';

const KEY = 'workeasy:theme';
let sheet: Promise<unknown> | null = null;
let active: Theme = 'light';
const listeners = new Set<() => void>();

const show = (theme: Theme): void => {
  active = theme;
  if (theme === 'dark') document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
  for (const listener of listeners) listener();
};

/** The theme the page shows now. It differs from the stored choice when the stylesheet could not be fetched. */
export const activeTheme = (): Theme => active;

/** Calls back whenever the shown theme changes; returns the function that stops it. */
export const subscribeTheme = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The stored choice; light when there is none or the storage cannot be read. */
export const storedTheme = (): Theme => {
  try {
    return window.localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
};

/**
 * Shows the theme and, for dark, fetches the stylesheet once. Resolves with the theme the page ended
 * up showing: light when the stylesheet could not be fetched (offline, or a deploy that replaced it).
 */
export const applyTheme = (theme: Theme): Promise<Theme> => {
  if (theme === 'light') {
    show('light');
    return Promise.resolve(active);
  }
  show('dark');
  const pending = (sheet ??= import('../theme-dark.css'));
  return pending.then(
    () => active,
    () => {
      // The next attempt fetches again. Someone who went back to light meanwhile stays there.
      if (sheet === pending) sheet = null;
      if (active === 'dark') show('light');
      return active;
    },
  );
};

/** Remembers the choice and applies it. A storage that refuses the write only loses the memory. */
export const setTheme = (theme: Theme): Promise<Theme> => {
  try {
    if (theme === 'dark') window.localStorage.setItem(KEY, 'dark');
    else window.localStorage.removeItem(KEY);
  } catch {
    // private mode or a full quota: the theme still changes for this visit
  }
  return applyTheme(theme);
};
