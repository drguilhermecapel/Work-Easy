// Optional dark theme: off unless the person turns it on in Minha conta. The choice stays in this
// browser (localStorage). The page asks for the stylesheet (theme-dark.css) only when the theme is on.

export type Theme = 'light' | 'dark';

const KEY = 'workeasy:theme';
let sheet: Promise<unknown> | null = null;
let active: Theme = 'light';
const listeners = new Set<() => void>();

/** The page colour of the dark theme (the background theme-dark.css gives the document). */
export const DARK_PAGE_COLOR = '#10141c';
let lightBar: string | null = null;

// The browser bar (<meta name="theme-color">) follows the page: the dark page colour once the dark
// stylesheet has arrived, and the colour index.html declares otherwise, so the bar is never dark over a
// page that is still light. The installed app's status bar is not this tag.
const paintBar = (theme: Theme): void => {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) return;
  lightBar ??= meta.content;
  meta.content = theme === 'dark' ? DARK_PAGE_COLOR : lightBar;
};

const show = (theme: Theme): void => {
  active = theme;
  if (theme === 'dark') document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
  if (theme === 'light') paintBar('light');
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
    () => {
      // Someone who went back to light while the stylesheet was on its way keeps the light bar
      if (active === 'dark') paintBar('dark');
      return active;
    },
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
