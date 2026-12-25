import { useCallback, useEffect, useState } from 'react';

// A draft that survives going to sign in and coming back, a reload or a closed tab, for up to 24 hours (plan FD-06,
// SC-05). Kept in this browser only; a draft older than its limit, or one that cannot be read, starts empty.

const PREFIX = 'workeasy:rascunho:';
const DAY_MS = 24 * 60 * 60 * 1000;

interface Stored<T> {
  savedAt: number;
  value: T;
}

export const readDraft = <T>(key: string, maxAgeMs = DAY_MS, now = Date.now()): T | null => {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Stored<T>;
    if (typeof stored?.savedAt !== 'number' || now - stored.savedAt > maxAgeMs) {
      window.localStorage.removeItem(PREFIX + key);
      return null;
    }
    return stored.value;
  } catch {
    return null;
  }
};

export const writeDraft = <T>(key: string, value: T, now = Date.now()): void => {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: now, value } satisfies Stored<T>));
  } catch {
    // private mode or a full quota: the draft lives only while the screen is open
  }
};

export const clearDraft = (key: string): void => {
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    // nothing to clear
  }
};

/** The kept drafts whose key begins with `prefix`, the last written first. */
export const draftKeys = (prefix: string): string[] => {
  try {
    return Object.keys(window.localStorage)
      .filter(key => key.startsWith(PREFIX + prefix))
      .map(key => ({ key: key.slice(PREFIX.length), savedAt: (JSON.parse(window.localStorage.getItem(key) ?? '{}') as Partial<Stored<unknown>>).savedAt ?? 0 }))
      .sort((a, b) => b.savedAt - a.savedAt)
      .map(({ key }) => key);
  } catch {
    return [];
  }
};

/** Clears every draft of this browser (sign-out and account deletion: the next person must not see them). */
export const clearAllDrafts = (): void => {
  try {
    for (let index = window.localStorage.length - 1; index >= 0; index--) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(PREFIX)) window.localStorage.removeItem(key);
    }
  } catch {
    // storage unavailable
  }
};

/** State that is also written as a draft; `clear` forgets it (after sending). */
export const useDraft = <T>(key: string, initial: T, maxAgeMs = DAY_MS): [T, (value: T) => void, () => void] => {
  const [value, setValue] = useState<T>(() => readDraft<T>(key, maxAgeMs) ?? initial);
  useEffect(() => {
    writeDraft(key, value);
  }, [key, value]);
  const clear = useCallback(() => clearDraft(key), [key]);
  return [value, setValue, clear];
};
