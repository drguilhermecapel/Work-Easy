import { DEFAULT_SETTINGS, loadPublicSettings } from '../config/features';
import { backendEnabled } from './supabase';
import { useAsync } from './useAsync';
import { useRideNetwork } from './useRideNetwork';

export interface RidesShown {
  /** The rides are part of the site: their pages, the door of who drives and the answer of the search. */
  shown: boolean;
  /** Nobody has answered yet: a page of the rides waits, everything else stays as if they were out. */
  loading: boolean;
}

/**
 * Whether the site says anything about rides (DD238, surface_rides). Off, no screen mentions them and their addresses go
 * to the Home. Once the network opens they are shown whatever the switch says: nobody may be left without the way to a ride
 * that is being taken. The demo has no server to ask and keeps its fictitious screens.
 */
export const useRidesShown = (): RidesShown => {
  const settings = useAsync(loadPublicSettings, 'public-settings');
  const network = useRideNetwork();
  const shown = !backendEnabled || network.open || (settings.data ?? DEFAULT_SETTINGS).surfaces.rides;
  return { shown, loading: !shown && ((settings.loading && !settings.data) || network.loading) };
};
