import { db, unwrap } from './client';

// What the rides use per day and how near each limit is (plan DM-14, 20261222340001). Counts and times only.

export type RideLimitId = 'messages' | 'connections' | 'drivers' | 'rides';
export interface RideLimit { id: RideLimitId; used: number; ceiling: number }
export interface RideUsageDay {
  day: string;
  requests: number;
  rides_completed: number;
  heartbeats: number;
  drivers_peak: number;
  rides_peak: number;
  offers: number;
  offers_seen: number;
  seen_p50_ms: number | null;
  seen_p90_ms: number | null;
  /** Sent only; the provider bills also each device that receives them. */
  live_messages: number;
  router_calls: number;
  geocoder_calls: number;
}
export interface RideUsage { environment: 'simulation' | 'live'; limits: RideLimit[]; days: RideUsageDay[] }

export const rideUsage = async (days = 30) => unwrap<RideUsage>(await db().rpc('admin_ride_usage', { p_days: days }));

/** The same mark of the daily e-mail (signal L06). */
export const nearLimit = ({ used, ceiling }: RideLimit) => used >= ceiling * 0.7;
