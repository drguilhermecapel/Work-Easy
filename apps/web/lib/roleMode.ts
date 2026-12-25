// Which side of the app a person with a professional profile used last: asking for services or answering them. It
// follows the pages they open (components/BottomNav.tsx) and stays on this device, so the pages both sides share
// keep the menu the person came with (DD237; until then it was a choice in Minha conta, plan SC-01). Someone without a
// professional profile is always a client. The database decides access either way: this only chooses which menu to show.

export type RoleMode = 'cliente' | 'profissional';

const KEY = 'workeasy:papel';
const listeners = new Set<() => void>();

export const storedRoleMode = (): RoleMode | null => {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'cliente' || value === 'profissional' ? value : null;
  } catch {
    return null;
  }
};

/** The side in use: the last one, or work for whoever has a professional profile and has not opened either yet. */
export const roleModeFor = (hasProvider: boolean, stored: RoleMode | null = storedRoleMode()): RoleMode =>
  hasProvider ? (stored ?? 'profissional') : 'cliente';

export const setRoleMode = (mode: RoleMode): void => {
  if (mode === storedRoleMode()) return;
  try {
    window.localStorage.setItem(KEY, mode);
  } catch {
    // private mode: the choice lasts while the page is open
  }
  for (const listener of listeners) listener();
};

export const subscribeRoleMode = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
