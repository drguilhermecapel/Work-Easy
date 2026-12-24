// Draft of /pedido, kept for the browser session so going to /entrar and
// back does not lose the form. Cleared on sign-out and account deletion, so
// the next person on a shared computer does not see it.

import { clearAllDrafts } from './useDraft';

const DRAFT_KEY = 'workeasy:pedido-rascunho';
const PROJECT_PREFIX = 'workeasy:projeto:';
export const projectDraftKey = (accountId: string) => `${PROJECT_PREFIX}${accountId}`;

export const clearAccountDrafts = (): void => {
  clearRequestDraft();
  clearAllDrafts();
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(PROJECT_PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    // Storage unavailable.
  }
};

export const readRequestDraft = (): Record<string, unknown> => {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

export const saveRequestDraft = (draft: object): void => {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage unavailable (private mode): the form still works, it just is not kept
  }
};

export const clearRequestDraft = (): void => {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Storage unavailable: nothing to clear
  }
};

// Only the pending order ID and a digest of its answers are kept across restarts. Form data stays in session storage.
const pendingKey = (clientId: string) => `workeasy:pedido-envio:${clientId}`;
const UUID_V4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

const digest = (text: string): string => {
  let value = 0;
  for (let i = 0; i < text.length; i += 1) value = (Math.imul(value, 31) + text.charCodeAt(i)) | 0;
  return (value >>> 0).toString(36);
};

/**
 * The ID to send this request with. Sending the same answers again reuses it, so a retry never makes a second
 * request; other answers get a new one, or the server would answer with the request sent before.
 */
export const pendingRequestId = (clientId: string, answers: readonly unknown[]): string => {
  const mark = digest(JSON.stringify(answers));
  try {
    const [stored, of] = (localStorage.getItem(pendingKey(clientId)) ?? '').split(':');
    if (of === mark && UUID_V4.test(stored)) return stored;
  } catch {
    // The screen retains the ID for retries if storage is unavailable.
  }

  // getRandomValues also works in native webviews with custom URL schemes.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  try {
    localStorage.setItem(pendingKey(clientId), `${id}:${mark}`);
  } catch {
    // The screen retains the ID for retries if storage is unavailable.
  }
  return id;
};

export const clearPendingRequestId = (clientId: string, id?: string): void => {
  try {
    const key = pendingKey(clientId);
    if (id === undefined || localStorage.getItem(key)?.startsWith(id)) localStorage.removeItem(key);
  } catch {
    // Storage unavailable.
  }
};
