import { db, unwrap, unwrapMaybe } from './client';

/** What cancelling costs, by the rule of the market (plan DM-13). */
export interface CancelPreview {
  /** What cancelling now costs to whoever asks. */
  fee_cents: number;
  /** What it costs after `free_until`; without a fee in the rule, zero and null. */
  later_cents: number;
  free_until: string | null;
  /** From when the driver may say that the passenger did not come; null before the arrival. */
  no_show_at: string | null;
  no_show_cents: number;
  /** Milliseconds to add to the clock of this device to have the one of the server. */
  skew: number;
}

/** Null when no rule covers the ride: nobody is charged, and the team looks at each case. */
export async function cancelPreview(leg: string): Promise<CancelPreview | null> {
  const row = unwrapMaybe<Omit<CancelPreview, 'skew'> & { now: string }>(await db().rpc('ride_cancel_preview', { p_leg: leg }));
  if (!row) return null;
  const { now, ...preview } = row;
  return { ...preview, skew: Date.parse(now) - Date.now() };
}

export const passengerAbsent = async (leg: string, key: string) => unwrap(await db().rpc('ride_no_show', { p_leg: leg, p_key: key }));
