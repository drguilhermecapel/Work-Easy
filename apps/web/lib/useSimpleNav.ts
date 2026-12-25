import { useSyncExternalStore } from 'react';
import { DEFAULT_SETTINGS, loadPublicSettings } from '../config/features';
import { useAsync } from './useAsync';
import { applyChoiceFromQuery, rememberedModes, showsNewScreen } from './uiMode';
import { storedRoleMode, subscribeRoleMode, type RoleMode } from './roleMode';
import { useRideNetwork } from './useRideNetwork';
import { useRidesShown } from './useRidesShown';

/** What the server and the device say about the menus, besides the account (components/navItems.ts). */
export interface NavMode {
  /** The simple menus (ui_journeys.cliente, plan SC-01). */
  simple: boolean;
  /** The menus of who works (ui_journeys.trabalho, plan QT-08). */
  work: boolean;
  /** The side a person with a registration used last on this device (lib/roleMode.ts). */
  role: RoleMode | null;
  /** Rides are being taken now (DD237). */
  rides: boolean;
  /** The site has the rides, open or not (DD238). Only the old menus list them closed. */
  ridesShown: boolean;
}

/**
 * The menus ship with the first screen, so this reads the settings the Navbar already loads (same cache key) and
 * the modes last seen on the device, instead of the full useJourney with its timer.
 */
export const useSimpleNav = (): NavMode => {
  const settings = useAsync(loadPublicSettings, 'public-settings');
  // A failed read answers with the defaults themselves: the menu keeps what this device last saw, as the screens do
  const modes = settings.data && settings.data !== DEFAULT_SETTINGS ? settings.data.uiJourneys : rememberedModes();
  const choice = typeof window !== 'undefined' ? applyChoiceFromQuery(window.location.search) : null;
  const role = useSyncExternalStore(subscribeRoleMode, storedRoleMode, () => null);
  const { open: rides } = useRideNetwork();
  const { shown: ridesShown } = useRidesShown();
  return { simple: showsNewScreen(modes.cliente, choice), work: showsNewScreen(modes.trabalho, choice), role, rides, ridesShown };
};
