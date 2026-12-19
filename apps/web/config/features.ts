import { backendEnabled, supabase } from '../lib/supabase';

// Build flags come from VITE_* variables; runtime flags come from the public
// keys of platform_settings. Sensitive features (escrow, commission) start
// off and stay off unless the database says otherwise.

/** Digits only, with country code; null when not configured or malformed. */
const conciergeNumber = (): string | null => {
  const digits = (import.meta.env.VITE_CONCIERGE_WHATSAPP ?? '').replace(/\D/g, '');
  return digits.length >= 12 && digits.length <= 15 ? digits : null;
};

export type StoreBuild = 'android' | 'ios';
export type LoginMethod = 'email' | 'phone';

/** VITE_STORE_BUILD: the app store this build is made for; anything else is not a store build. */
const storeBuild = (): StoreBuild | null => {
  const value = (import.meta.env.VITE_STORE_BUILD ?? '').trim().toLowerCase();
  return value === 'android' || value === 'ios' ? value : null;
};

/** VITE_LOGIN_METHODS: "email", "phone" or both separated by a comma. Empty or unreadable = both. */
const loginMethods = (): LoginMethod[] => {
  const listed = (import.meta.env.VITE_LOGIN_METHODS ?? '')
    .split(',')
    .map(item => item.trim().toLowerCase())
    .filter((item): item is LoginMethod => item === 'email' || item === 'phone');
  const unique = [...new Set(listed)];
  return unique.length > 0 ? unique : ['email', 'phone'];
};

const siteUrl = (): string | null => {
  const value = (import.meta.env.VITE_SITE_URL ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\//.test(value) ? value : null;
};

export const features = {
  /** Supabase configured: real login, requests and account. */
  backendEnabled,
  /** Concierge WhatsApp number used by /pedido when there is no backend. */
  get conciergeWhatsApp(): string | null {
    return conciergeNumber();
  },
  get siteUrl(): string | null {
    return siteUrl();
  },
  /** "android" or "ios" in a build made for an app store; null on the site, the desktop apps and in development. */
  get storeBuild(): StoreBuild | null {
    return storeBuild();
  },
  /** Whether the care line is part of this build. A store build leaves it out (docs/DECISOES.md, D12). */
  get careLineInBuild(): boolean {
    return storeBuild() === null;
  },
  /**
   * Whether the AI assistants are part of this build. The first iOS version ships without them
   * (docs/lojas/app-store.md, D6); every other build shows them, behind the recorded consent.
   */
  get aiAssistInBuild(): boolean {
    return storeBuild() !== 'ios';
  },
  /** Ways of receiving the sign-in code this build offers, in the order of the tabs. */
  get loginMethods(): LoginMethod[] {
    return loginMethods();
  },
};

export interface PublicSettings {
  commissionEnabled: boolean;
  serviceRecurringCommissionEnabled: boolean;
  escrowEnabled: boolean;
  proposalLimit: number;
  laborLockDaysPerWeek: number;
  /** Care line shown in the menu to everyone (D12); off = only accounts already in it and admins. */
  careLineOpen: boolean;
  /** Slugs of the neighborhoods the pilot serves; empty = every neighborhood. */
  pilotNeighborhoods: string[];
}

/** Only explicit server switches can enable service commissions. */
export const DEFAULT_SETTINGS: PublicSettings = {
  commissionEnabled: false,
  serviceRecurringCommissionEnabled: false,
  escrowEnabled: false,
  proposalLimit: 3,
  laborLockDaysPerWeek: 2,
  careLineOpen: false,
  pilotNeighborhoods: [],
};

const SETTING_KEYS: Record<string, keyof PublicSettings> = {
  commission_enabled: 'commissionEnabled',
  service_recurring_commission_enabled: 'serviceRecurringCommissionEnabled',
  escrow_enabled: 'escrowEnabled',
  proposal_limit: 'proposalLimit',
  labor_lock_days_per_week: 'laborLockDaysPerWeek',
  care_line_open: 'careLineOpen',
  pilot_neighborhoods: 'pilotNeighborhoods',
};

/** Turns platform_settings rows into typed settings, ignoring unknown keys and wrong types. */
export const parseSettings = (rows: Array<{ key: string; value: unknown }>): PublicSettings => {
  const settings: PublicSettings = { ...DEFAULT_SETTINGS };
  for (const { key, value } of rows) {
    const field = SETTING_KEYS[key];
    if (!field) continue;
    const fallback = DEFAULT_SETTINGS[field];
    if (typeof fallback === 'boolean' && typeof value === 'boolean') (settings[field] as boolean) = value;
    if (typeof fallback === 'number' && typeof value === 'number' && Number.isFinite(value)) (settings[field] as number) = value;
    if (Array.isArray(fallback) && Array.isArray(value)) {
      (settings[field] as string[]) = value.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
    }
  }
  return settings;
};

let settingsPromise: Promise<PublicSettings> | undefined;

/**
 * Public platform settings, read once per session. RLS exposes only the keys
 * that are not internal. Without a backend, or on any failure, the safe defaults.
 */
export const loadPublicSettings = (): Promise<PublicSettings> =>
  (settingsPromise ??= (async () => {
    if (!supabase) return DEFAULT_SETTINGS;
    const { data, error } = await supabase.from('platform_settings').select('key, value');
    if (error || !data) {
      settingsPromise = undefined; // try again next time
      return DEFAULT_SETTINGS;
    }
    return parseSettings(data as Array<{ key: string; value: unknown }>);
  })());
