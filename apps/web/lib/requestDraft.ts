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

// Only the pending order IDs and a digest of their answers are kept across restarts. Form data stays in session storage.
const pendingKey = (clientId: string) => `workeasy:pedido-envio:${clientId}`;
const UUID_V4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
/** Whoever changes the answers after a lost one, and then goes back to the first ones, still finds their ID. */
const PENDING_KEPT = 5;

const digest = (text: string): string => {
  let value = 0;
  for (let i = 0; i < text.length; i += 1) value = (Math.imul(value, 31) + text.charCodeAt(i)) | 0;
  return (value >>> 0).toString(36);
};

/** `id:digest` of the last sends without an answer, the newest first. */
const pendingSends = (clientId: string): string[] => {
  try {
    return (localStorage.getItem(pendingKey(clientId)) ?? '').split(' ').filter(send => UUID_V4.test(send.split(':')[0]));
  } catch {
    return [];
  }
};

const keepPending = (clientId: string, sends: string[]): void => {
  try {
    if (sends.length) localStorage.setItem(pendingKey(clientId), sends.join(' '));
    else localStorage.removeItem(pendingKey(clientId));
  } catch {
    // The screen retains the ID for retries if storage is unavailable.
  }
};

/**
 * The ID to send this request with. Sending the same answers again reuses it, so a retry never makes a second
 * request; other answers get a new one, or the server would answer with the request sent before.
 */
export const pendingRequestId = (clientId: string, answers: readonly unknown[]): string => {
  const mark = digest(JSON.stringify(answers));
  const sends = pendingSends(clientId);
  const same = sends.find(send => send.endsWith(`:${mark}`));
  if (same) return same.split(':')[0];

  // getRandomValues also works in native webviews with custom URL schemes.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  keepPending(clientId, [`${id}:${mark}`, ...sends].slice(0, PENDING_KEPT));
  return id;
};

/** Forgets the one that was answered, or all of them. */
export const clearPendingRequestId = (clientId: string, id?: string): void =>
  keepPending(clientId, id === undefined ? [] : pendingSends(clientId).filter(send => !send.startsWith(id)));
