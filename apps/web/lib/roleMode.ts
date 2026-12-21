// As whom a person with a professional profile is using the app right now: as a client (asking for services) or
// as a professional (answering them). The choice is explicit, one tap in Minha conta, and stays on this device
// (plan SC-01). Someone without a professional profile is always a client. The database decides access either way:
// this only chooses which menu to show.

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

/** The mode in use: the stored choice, or professional for whoever has a professional profile. */
export const roleModeFor = (hasProvider: boolean, stored: RoleMode | null = storedRoleMode()): RoleMode =>
  hasProvider ? (stored ?? 'profissional') : 'cliente';

export const setRoleMode = (mode: RoleMode): void => {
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
