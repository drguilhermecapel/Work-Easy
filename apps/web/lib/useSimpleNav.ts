import { useSyncExternalStore } from 'react';
import { loadPublicSettings } from '../config/features';
import { useAsync } from './useAsync';
import { applyChoiceFromQuery, rememberedModes, showsNewScreen } from './uiMode';
import { storedRoleMode, subscribeRoleMode, type RoleMode } from './roleMode';

/**
 * Whether the menus are in the simple mode (ui_journeys.cliente, plan SC-01) and the role chosen on this device.
 * The menus ship with the first screen, so this reads the settings the Navbar already loads (same cache key) and
 * the modes last seen on the device, instead of the full useJourney with its timers.
 */
export const useSimpleNav = (): { simple: boolean; role: RoleMode | null } => {
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const mode = settings.data?.uiJourneys.cliente ?? rememberedModes().cliente;
  const choice = typeof window !== 'undefined' ? applyChoiceFromQuery(window.location.search) : null;
  const role = useSyncExternalStore(subscribeRoleMode, storedRoleMode, () => null);
  return { simple: showsNewScreen(mode, choice), role };
};
