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

/** The four journeys that get a new, simpler screen behind their own switch. */
export const JOURNEYS = ['cliente', 'trabalho', 'corrida', 'motorista'] as const;
export type Journey = (typeof JOURNEYS)[number];
/** off = old screen for everyone; opt_in = new screen only on devices that asked for it; on = new screen by default. */
export type JourneyMode = 'off' | 'opt_in' | 'on';
const JOURNEY_MODES: readonly JourneyMode[] = ['off', 'opt_in', 'on'];

/** Parts of the product that can leave the menu without being deleted. */
export interface Surfaces {
  /** Everything about rides (DD238); off = the site does not mention them. */
  rides: boolean;
  staffing: boolean;
  rideExtras: boolean;
  ensaio: boolean;
  prototypes: boolean;
}

export interface PublicSettings {
  commissionEnabled: boolean;
  serviceRecurringCommissionEnabled: boolean;
  escrowEnabled: boolean;
  proposalLimit: number;
  laborLockDaysPerWeek: number;
  /** Care line shown in the menu to everyone (D12); off = only accounts already in it. */
  careLineOpen: boolean;
  /** Slugs of the neighborhoods the pilot serves; empty = every neighborhood. */
  pilotNeighborhoods: string[];
  /** Mode of each journey's new screen (ui_journeys). */
  uiJourneys: Record<Journey, JourneyMode>;
  /** surface_* switches; true = shown. */
  surfaces: Surfaces;
  /** Oldest native build allowed to run; 0 = no floor. */
  minClientBuild: number;
  /** Journey steps are measured without identifying the person (FD-01); off = the app sends nothing. */
  journeyTrackingEnabled: boolean;
  /** Words of a search with no result are counted without the person (SC-14); off = the app sends nothing. */
  searchMissLogEnabled: boolean;
  /** Waiting screens are told to reread by the live inbox (FD-07); off = they only reread from time to time. */
  liveUpdatesEnabled: boolean;
  /** Notices on the person's devices (FD-10); off = no device registers and no card is shown. */
  devicePushEnabled: boolean;
  /** Booking confirmed at once for a closed price (SC-11); off = no option is looked for and no provider sees the choice. */
  instantBookingEnabled: boolean;
  /** An urgent request offered to several providers at once (SC-12); only counts with instantBookingEnabled on. */
  callNowEnabled: boolean;
  /** Who works takes the balance of the receiving account to an own Pix key (QT-12). */
  payoutEnabled: boolean;
  /** Public half of the key pair that signs browser notices; empty = not generated yet, so nothing is offered. */
  webPushPublicKey: string;
  /** Up to 6 occupation slugs shown as shortcuts on the simple Home (SC-03); empty = the launch cell's. */
  featuredOccupations: string[];
  /** Address changes of the ride screen (CP-02, plan decision 18), each with its own switch; all off = today's rule. */
  rideAddress: RideAddressFlags;
}

/** autosearch: ask the provider without a tap; reverse: a position or pin becomes a street; guest: search without an account. */
export interface RideAddressFlags {
  autosearch: boolean;
  reverse: boolean;
  guest: boolean;
}

/**
 * What the site does when the server says nothing: no network on a first visit, a failed read, no backend. Only
 * explicit server switches can enable service commissions. The simple screens are the site (DD237): the old ones
 * appear only when the server (ui_journeys) or the device (?ui=antiga) asks for them.
 */
export const DEFAULT_SETTINGS: PublicSettings = {
  commissionEnabled: false,
  serviceRecurringCommissionEnabled: false,
  escrowEnabled: false,
  proposalLimit: 3,
  laborLockDaysPerWeek: 2,
  careLineOpen: false,
  pilotNeighborhoods: [],
  uiJourneys: { cliente: 'on', trabalho: 'on', corrida: 'on', motorista: 'on' },
  surfaces: { rides: false, staffing: false, rideExtras: false, ensaio: false, prototypes: false },
  minClientBuild: 0,
  journeyTrackingEnabled: false,
  searchMissLogEnabled: false,
  liveUpdatesEnabled: false,
  devicePushEnabled: false,
  instantBookingEnabled: false,
  callNowEnabled: false,
  payoutEnabled: false,
  webPushPublicKey: '',
  featuredOccupations: [],
  rideAddress: { autosearch: false, reverse: false, guest: false },
};

export const SURFACE_KEYS: Record<string, keyof Surfaces> = {
  surface_rides: 'rides',
  surface_staffing: 'staffing',
  surface_ride_extras: 'rideExtras',
  surface_ensaio: 'ensaio',
  surface_prototypes: 'prototypes',
};

export const SETTING_KEYS: Record<string, keyof PublicSettings> = {
  commission_enabled: 'commissionEnabled',
  service_recurring_commission_enabled: 'serviceRecurringCommissionEnabled',
  escrow_enabled: 'escrowEnabled',
  proposal_limit: 'proposalLimit',
  labor_lock_days_per_week: 'laborLockDaysPerWeek',
  care_line_open: 'careLineOpen',
  pilot_neighborhoods: 'pilotNeighborhoods',
  min_client_build: 'minClientBuild',
  journey_tracking_enabled: 'journeyTrackingEnabled',
  search_miss_log_enabled: 'searchMissLogEnabled',
  live_updates_enabled: 'liveUpdatesEnabled',
  device_push_enabled: 'devicePushEnabled',
  instant_booking_enabled: 'instantBookingEnabled',
  call_now_enabled: 'callNowEnabled',
  provider_payout_enabled: 'payoutEnabled',
  web_push_public_key: 'webPushPublicKey',
  featured_occupations: 'featuredOccupations',
};

const parseJourneys = (value: unknown): Record<Journey, JourneyMode> => {
  const modes = { ...DEFAULT_SETTINGS.uiJourneys };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return modes;
  for (const journey of JOURNEYS) {
    const mode = (value as Record<string, unknown>)[journey];
    if (typeof mode === 'string' && (JOURNEY_MODES as readonly string[]).includes(mode)) modes[journey] = mode as JourneyMode;
  }
  return modes;
};

/** Turns platform_settings rows into typed settings, ignoring unknown keys and wrong types. */
export const parseSettings = (rows: Array<{ key: string; value: unknown }>): PublicSettings => {
  const settings: PublicSettings = { ...DEFAULT_SETTINGS, surfaces: { ...DEFAULT_SETTINGS.surfaces } };
  for (const { key, value } of rows) {
    if (key === 'ui_journeys') {
      settings.uiJourneys = parseJourneys(value);
      continue;
    }
    if (key === 'ride_address') {
      const flags = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
      settings.rideAddress = { autosearch: flags.autosearch === true, reverse: flags.reverse === true, guest: flags.guest === true };
      continue;
    }
    const surface = SURFACE_KEYS[key];
    if (surface) {
      if (typeof value === 'boolean') settings.surfaces[surface] = value;
      continue;
    }
    const field = SETTING_KEYS[key];
    if (!field) continue;
    const fallback = DEFAULT_SETTINGS[field];
    if (typeof fallback === 'boolean' && typeof value === 'boolean') (settings[field] as boolean) = value;
    if (typeof fallback === 'number' && typeof value === 'number' && Number.isFinite(value)) (settings[field] as number) = value;
    if (typeof fallback === 'string' && typeof value === 'string') (settings[field] as string) = value;
    if (Array.isArray(fallback) && Array.isArray(value)) {
      (settings[field] as string[]) = value.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
    }
  }
  return settings;
};

let settingsPromise: Promise<PublicSettings> | undefined;

/** Drops the cached settings so the next read goes to the server (used on foreground and every 5 minutes). */
export const refreshPublicSettings = (): void => {
  settingsPromise = undefined;
};

/**
 * Public platform settings, read once per session. RLS exposes only the keys
 * that are not internal. Without a backend, or on any failure, the safe defaults.
 */
export const loadPublicSettings = (): Promise<PublicSettings> =>
  (settingsPromise ??= (async () => {
    if (!supabase) return DEFAULT_SETTINGS;
    // A client that throws (offline, a half-built client) counts as a failed read, as the comment above promises.
    const { data, error } = await Promise.resolve()
      .then(() => supabase!.from('platform_settings').select('key, value'))
      .catch((caught: unknown) => ({ data: null, error: caught }));
    if (error || !data) {
      settingsPromise = undefined; // try again next time
      return DEFAULT_SETTINGS;
    }
    return parseSettings(data as Array<{ key: string; value: unknown }>);
  })());
