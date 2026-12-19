import type { WorldPoint } from '../components/mobility/WorldPointInput';

export type RideEnd = 'origin' | 'destination';
export interface RideDraft {
  origin: WorldPoint | null;
  destination: WorldPoint | null;
  text: Record<RideEnd, string>;
  active: RideEnd;
  instruction: string;
}

// Only the one-time handle goes through the OTP return URL. The actual draft
// never goes to storage, the auth provider, browser history or another tab.
let pending: { handle: string; draft: RideDraft } | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;

export function holdRideDraft(draft: RideDraft) {
  const handle = crypto.randomUUID();
  pending = { handle, draft };
  clearTimeout(expiry);
  expiry = setTimeout(() => releaseRideDraft(handle), 15 * 60_000);
  return '/corridas?retomar=' + handle;
}

export function readRideDraft(handle: string | null) {
  return pending?.handle === handle ? pending.draft : undefined;
}

export function releaseRideDraft(handle: string | null) {
  if (pending?.handle !== handle) return;
  clearTimeout(expiry);
  pending = undefined;
}
