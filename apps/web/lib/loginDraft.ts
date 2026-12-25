import type { OtpTarget } from '../contexts/AuthContext';

// Where the person was on the sign-in screen (plan SC-04): on the code step, with which e-mail or phone, going
// where. Kept for this tab only (sessionStorage), so a reload or a trip to the mail app does not lose the step.
// Cleared when the person signs in, and forgotten once the code cannot serve any more.

const KEY = 'workeasy:entrar';
/** The life of a code (otp_expiry in supabase/config.toml). */
const CODE_LIFE_MS = 60 * 60 * 1000;

export interface LoginDraft {
  target: OtpTarget;
  next: string;
  /** When the last code was sent (ms), for the "send again" countdown. */
  sentAt: number;
}

const valid = (value: unknown): value is LoginDraft => {
  const draft = value as LoginDraft | null;
  if (!draft || typeof draft.next !== 'string' || typeof draft.sentAt !== 'number' || !draft.target) return false;
  const { target } = draft;
  return (target.kind === 'email' && typeof target.email === 'string') || (target.kind === 'phone' && typeof target.phone === 'string');
};

export const readLoginDraft = (): LoginDraft | null => {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    return valid(parsed) && Date.now() - parsed.sentAt < CODE_LIFE_MS ? parsed : null;
  } catch {
    return null;
  }
};

export const saveLoginDraft = (draft: LoginDraft): void => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // storage unavailable: the step lasts while the page is open
  }
};

export const clearLoginDraft = (): void => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
};
