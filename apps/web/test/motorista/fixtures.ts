import type { DriverProfile, Ride, RideDashboard, RideLeg } from '../../services/rides';

// Invented figures and places.
export const ME = 'driver-a';
export const NOW = Date.parse('2030-05-01T12:00:00Z');

export const leg = (status: string, extra: Partial<RideLeg> = {}): RideLeg => ({
  id: 'leg-1', seq: 1, origin: 'Bairro A', destination: 'Bairro B', payer: 'passenger', fare_cents: 2000, fee_cents: 200,
  driver_cents: 1800, extras_cents: 0, limit_cents: 2000, status, driver_id: ME, can_cancel: true, ...extra,
});
export const ride = (...legs: RideLeg[]): Ride => ({ id: 'ride-' + legs[0].id, kind: 'public', status: 'active', scheduled_at: null, booking_id: null, legs });
export const offer = (extra: Partial<RideDashboard['offers'][number]> = {}): RideDashboard['offers'][number] => ({
  leg_id: 'leg-1', origin: 'Bairro A', destination: 'Bairro B', pickup_at: null, driver_cents: 1800, approach_minutes: 4, approach_meters: 1200,
  trip_meters: 5400, trip_minutes: 16, ...extra,
});
export const panel = (extra: Partial<RideDashboard> = {}, driver: Partial<DriverProfile> = {}): RideDashboard => ({
  enabled: true, quote_enabled: true, dispatch_enabled: true, dispatch_waves: false, simulation: true, areas: [], rides: [], quotes: [], reviews: [], offers: [],
  driver: { status: 'approved', vehicle: 'sedan', valid_until: '2099-12-31', online: false, shifts: [], ...driver }, ...extra,
});
