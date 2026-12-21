import { DEFAULT_SETTINGS, JOURNEYS, refreshPublicSettings } from '../config/features';
import type { Journey, JourneyMode, PublicSettings } from '../config/features';

// Which screen a journey shows: the old one or the new, simpler one. The server decides the mode of each
// journey (ui_journeys: off, opt_in or on); the device can opt in or out with ?ui=nova or ?ui=antiga, and
// the choice is kept on the device, like the theme (lib/theme.ts). The last server value is also kept on
// the device, so a journey that is on does not flash the old screen while the network answers.

export type DeviceChoice = 'nova' | 'antiga' | null;

const CHOICE_KEY = 'we-ui';
const MODES_KEY = 'we-ui-journeys';
/** How often the switches are read again while the app stays open. */
export const REFRESH_MS = 5 * 60 * 1000;
/** How long a journey that is on waits for the server before drawing. */
export const WAIT_MS = 300;

const storage = (): Storage | null => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
};

export const deviceChoice = (): DeviceChoice => {
  const value = storage()?.getItem(CHOICE_KEY);
  return value === 'nova' || value === 'antiga' ? value : null;
};

export const setDeviceChoice = (choice: DeviceChoice): void => {
  const store = storage();
  if (!store) return;
  if (choice) store.setItem(CHOICE_KEY, choice);
  else store.removeItem(CHOICE_KEY);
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
  storage()?.setItem(MODES_KEY, JSON.stringify(settings.uiJourneys));
};

/** The last journey modes seen on this device, or the safe defaults (all off). */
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
