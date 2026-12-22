import { useSyncExternalStore } from 'react';
import { loadPublicSettings } from '../config/features';
import { useAsync } from './useAsync';
import { applyChoiceFromQuery, rememberedModes, showsNewScreen } from './uiMode';
import { storedRoleMode, subscribeRoleMode, type RoleMode } from './roleMode';

/**
 * Whether the menus are in the simple mode (ui_journeys.cliente, plan SC-01), whether the work area
 * is in its own (ui_journeys.trabalho, plan QT-08) and the role chosen on this device.
 * The menus ship with the first screen, so this reads the settings the Navbar already loads (same cache key) and
 * the modes last seen on the device, instead of the full useJourney with its timers.
 */
export const useSimpleNav = (): { simple: boolean; work: boolean; role: RoleMode | null } => {
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const modes = settings.data?.uiJourneys ?? rememberedModes();
  const choice = typeof window !== 'undefined' ? applyChoiceFromQuery(window.location.search) : null;
  const role = useSyncExternalStore(subscribeRoleMode, storedRoleMode, () => null);
  return { simple: showsNewScreen(modes.cliente, choice), work: showsNewScreen(modes.trabalho, choice), role };
};
