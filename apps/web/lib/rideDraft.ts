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
const DRAFT_TTL = 15 * 60_000;
let pending: { handle: string; draft: RideDraft; expiresAt: number } | undefined;
let expiry: ReturnType<typeof setTimeout> | undefined;

export function holdRideDraft(draft: RideDraft) {
  const handle = crypto.randomUUID();
  pending = { handle, draft, expiresAt: Date.now() + DRAFT_TTL };
  clearTimeout(expiry);
  expiry = setTimeout(() => releaseRideDraft(handle), DRAFT_TTL);
  return '/corridas?retomar=' + handle;
}

export function readRideDraft(handle: string | null) {
  if (!pending || pending.handle !== handle) return;
  // A suspended tab can resume the login before its cleanup timer runs.
  if (Date.now() >= pending.expiresAt) {
    releaseRideDraft(handle);
    return;
  }
  return pending.draft;
}

export function releaseRideDraft(handle: string | null) {
  if (pending?.handle !== handle) return;
  clearTimeout(expiry);
  pending = undefined;
}

type Place = { label: string; lat: number; lng: number };
/** The points of a ride already asked for, to ask again. */
export const rideDraftOf = (trip?: { origin: Place; destination: Place } | null): RideDraft | undefined => trip ? {
  origin: { ...trip.origin, context: '' }, destination: { ...trip.destination, context: '' },
  text: { origin: '', destination: '' }, active: 'destination', instruction: '',
} : undefined;
