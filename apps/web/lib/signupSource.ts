// Where a provider's registration came from (plan LO-07): the recruiting channel of O02, section 4. The link
// on the QR card or in the message carries ?origem=<canal>; the app keeps it on the device for 30 days and
// records it once, when the registration is created (services/providers.ts). Nothing else is kept.

export const SIGNUP_SOURCES = ['indicacao', 'portaria', 'comercio', 'grupo-bairro', 'escola', 'cate-sebrae', 'perfil-publico'] as const;
export type SignupSource = (typeof SIGNUP_SOURCES)[number];

const KEY = 'we-origem';
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export const isSignupSource = (value: unknown): value is SignupSource =>
  typeof value === 'string' && (SIGNUP_SOURCES as readonly string[]).includes(value);

const storage = (): Storage | null => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
};

/** Reads ?origem= from the address (also after the # of the native shells) and keeps a valid channel. */
export const captureSignupSource = (search: string, hash = '', now = Date.now()): SignupSource | null => {
  const query = hash.includes('?') ? hash.slice(hash.indexOf('?')) : '';
  const value = new URLSearchParams(search).get('origem') ?? new URLSearchParams(query).get('origem');
  if (!isSignupSource(value)) return null;
  storage()?.setItem(KEY, JSON.stringify({ source: value, at: now }));
  return value;
};

/** The same, from the page that led here: a link tapped before the app loads leaves ?origem= on that page. Only pages of ours count. */
export const captureSignupSourceOfLink = (referrer: string, origin: string): SignupSource | null =>
  referrer.startsWith(`${origin}/`) ? captureSignupSource(new URL(referrer).search) : null;

/** The channel kept on this device, if it is still within 30 days. */
export const storedSignupSource = (now = Date.now()): SignupSource | null => {
  try {
    const raw = storage()?.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { source?: unknown; at?: unknown };
    if (!isSignupSource(parsed.source) || typeof parsed.at !== 'number' || now - parsed.at > KEEP_MS) return null;
    return parsed.source;
  } catch {
    return null;
  }
};

export const clearSignupSource = (): void => {
  storage()?.removeItem(KEY);
};
