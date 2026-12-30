import { useSyncExternalStore } from 'react';
import { storedRoleMode, subscribeRoleMode, type RoleMode } from './roleMode';
import { useRideNetwork } from './useRideNetwork';
import { useRidesShown } from './useRidesShown';

/** What the server and the device say about the menus, besides the account (components/navItems.ts). */
export interface NavMode {
  /** The side a person with a registration used last on this device (lib/roleMode.ts). */
  role: RoleMode | null;
  /** Rides are being taken now (DD237). */
  rides: boolean;
  /** The site has the rides, open or not (DD238). Only the demo lists them closed. */
  ridesShown: boolean;
}

export const useNavMode = (): NavMode => {
  const role = useSyncExternalStore(subscribeRoleMode, storedRoleMode, () => null);
  const { open: rides } = useRideNetwork();
  const { shown: ridesShown } = useRidesShown();
  return { role, rides, ridesShown };
};
