import { DEFAULT_SETTINGS, JOURNEYS, refreshPublicSettings } from '../config/features';
import type { Journey, JourneyMode, PublicSettings } from '../config/features';

// Which screen a journey shows: the simple one, which is the site since DD237, or the old one, kept for a way
// back. The server decides the mode of each journey (ui_journeys: off, opt_in or on). ?ui=nova asks for the simple
// screens and is kept on the device; ?ui=antiga asks for the old ones only while the tab is open, so no phone stays
// behind on them; ?ui=padrao forgets both. The last server value is also kept on the device, so a journey turned off
// does not flash the simple screen on every visit.

export type DeviceChoice = 'nova' | 'antiga' | null;

// Second version of both keys: a device that kept "off", or an old choice, from before DD237 starts over
const CHOICE_KEY = 'we-ui-2';
const MODES_KEY = 'we-ui-journeys-2';
/** How often the switches are read again while the app stays open. */
export const REFRESH_MS = 5 * 60 * 1000;

const storage = (kind: 'localStorage' | 'sessionStorage' = 'localStorage'): Storage | null => {
  try {
    return typeof window !== 'undefined' ? window[kind] : null;
  } catch {
    return null;
  }
};

export const deviceChoice = (): DeviceChoice => {
  if (storage('sessionStorage')?.getItem(CHOICE_KEY) === 'antiga') return 'antiga';
  return storage()?.getItem(CHOICE_KEY) === 'nova' ? 'nova' : null;
};

export const setDeviceChoice = (choice: DeviceChoice): void => {
  try {
    storage()?.removeItem(CHOICE_KEY);
    storage('sessionStorage')?.removeItem(CHOICE_KEY);
    if (choice) storage(choice === 'antiga' ? 'sessionStorage' : 'localStorage')?.setItem(CHOICE_KEY, choice);
  } catch {
    // Storage full or refused: the choice is only not kept
  }
};

/** Reads ?ui=nova, ?ui=antiga or ?ui=padrao from a query string and keeps the choice on the device. */
export const applyChoiceFromQuery = (search: string): DeviceChoice => {
  const value = new URLSearchParams(search).get('ui');
  if (value === 'nova' || value === 'antiga') setDeviceChoice(value);
  if (value === 'padrao') setDeviceChoice(null);
  return deviceChoice();
};

/** The rule in one place: off never shows the new screen; opt_in only on devices that asked; on unless the device asked for the old one. */
export const showsNewScreen = (mode: JourneyMode, choice: DeviceChoice): boolean => {
  if (mode === 'off') return false;
  if (mode === 'opt_in') return choice === 'nova';
  return choice !== 'antiga';
};

/** Keeps the last journey modes read from the server on the device. */
export const rememberModes = (settings: PublicSettings): void => {
  try {
    storage()?.setItem(MODES_KEY, JSON.stringify(settings.uiJourneys));
  } catch {
    // Storage full or refused: the next visit starts from the defaults
  }
};

/** The last journey modes seen on this device, or the defaults (all on). */
export const rememberedModes = (): Record<Journey, JourneyMode> => {
  const modes = { ...DEFAULT_SETTINGS.uiJourneys };
  try {
    const raw = storage()?.getItem(MODES_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    for (const journey of JOURNEYS) {
      const mode = parsed[journey];
      if (mode === 'off' || mode === 'opt_in' || mode === 'on') modes[journey] = mode;
    }
  } catch {
    // a broken value falls back to the defaults
  }
  return modes;
};

/**
 * Re-reads the switches when the app comes back to the foreground and every 5 minutes, so turning a
 * journey off takes effect without reopening the app. Returns the function that stops it.
 */
export const watchSwitches = (onRefresh: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => undefined;
  const refresh = () => {
    refreshPublicSettings();
    onRefresh();
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') refresh();
  };
  document.addEventListener('visibilitychange', onVisible);
  const timer = window.setInterval(refresh, REFRESH_MS);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.clearInterval(timer);
  };
};
