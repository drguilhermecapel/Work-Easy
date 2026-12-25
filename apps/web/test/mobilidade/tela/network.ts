import type { RideNetwork } from '../../../lib/useRideNetwork';

/** The rides being taken: what the page hands to the ride screen when the server says "open". */
export const openNetwork: RideNetwork = { open: true, loading: false, failed: false, retry: () => undefined };
