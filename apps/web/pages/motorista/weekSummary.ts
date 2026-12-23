import type { DriverBookEntry, DriverStatement } from '../../services/driverEconomics';
import { todayIn } from '../../lib/timezone';

export type PaymentState = 'pago' | 'receber' | 'apuracao';

export interface EarningsRide {
  leg: string;
  at: string;
  /** Null while nobody knows how much the ride is worth to the driver. */
  cents: number | null;
  kind: 'corrida' | 'cancelada' | 'ajuste';
  state: PaymentState;
}

export interface Earnings {
  today: number;
  week: number;
  /** Everything earned and not paid yet, without what is under review. Negative when a refund took more than there was. */
  toReceive: number;
  review: { cents: number; unknown: number };
  /** Of today, the newest first. */
  rides: EarningsRide[];
  /** Rides finished today. */
  finished: number;
}

const earned = (entries: DriverBookEntry[]) => entries.reduce((sum, e) => sum + e.income + e.reward, 0);
const paid = (entries: DriverBookEntry[]) => entries.reduce((sum, e) => sum + e.paid, 0);
const has = (entries: DriverBookEntry[], kind: string) => entries.some(e => e.kind === kind);

/** `entries` of one ride, the newest first: the last word of each matter is the one that counts. */
const underReview = (entries: DriverBookEntry[]) =>
  (has(entries, 'cancel_pending') && !has(entries, 'cancel_cost'))
  || entries.find(e => e.kind.startsWith('dispute_') || e.kind === 'chargeback')?.kind === 'dispute_open'
  || ['capture', 'payout', 'refund'].some(matter => entries.find(e => e.kind.startsWith(matter))?.kind === `${matter}_unknown`);

const byRide = (entries: DriverBookEntry[]) => {
  const rides = new Map<string, DriverBookEntry[]>();
  for (const entry of entries) rides.set(entry.leg_id, [...(rides.get(entry.leg_id) ?? []), entry]);
  return rides;
};

/**
 * The statement of the week turned into the numbers of the screen: one reading, so the day and the week always agree.
 * `before` has the entries of the week before: without them, what went under review on Sunday would leave the review on
 * Monday and look ready to be paid.
 */
export function summarize({ metrics, entries }: DriverStatement, before: DriverBookEntry[], timeZone: string, now = new Date()): Earnings {
  const newest = [...entries, ...before].sort((a, b) => Date.parse(b.at_time) - Date.parse(a.at_time));
  const day = todayIn(timeZone, now);
  const ofToday = newest.filter(e => todayIn(timeZone, new Date(e.at_time)) === day);
  const known = byRide(newest);
  const review = { cents: 0, unknown: 0 };
  for (const ride of known.values()) if (underReview(ride)) {
    review.cents += Math.max(0, earned(ride) - paid(ride));
    if (has(ride, 'cancel_pending') && !has(ride, 'cancel_cost')) review.unknown += 1;
  }
  const rides = [...byRide(ofToday)].flatMap(([leg, mine]): EarningsRide[] => {
    const whole = known.get(leg)!;
    const waiting = has(whole, 'cancel_pending') && !has(whole, 'cancel_cost');
    const cents = earned(mine);
    // A transfer of a ride of another day is not a ride of today
    if (cents === 0 && !waiting) return [];
    const kind = has(mine, 'earned') ? 'corrida' : mine.some(e => e.kind.startsWith('cancel_')) ? 'cancelada' : 'ajuste';
    const total = earned(whole);
    return [{ leg, at: (mine.find(e => e.kind === 'earned') ?? mine[0]).at_time, cents: waiting && cents === 0 ? null : cents, kind,
      state: underReview(whole) ? 'apuracao' : total > 0 && paid(whole) >= total ? 'pago' : 'receber' }];
  });
  return {
    today: earned(ofToday), week: metrics.income + metrics.rewards, toReceive: metrics.closing - review.cents, review, rides,
    finished: rides.filter(ride => ride.kind === 'corrida').length,
  };
}
