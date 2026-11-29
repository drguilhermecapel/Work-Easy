import type { Json } from '../lib/database.types';
import { db, nullable, unwrap } from './client';

// Shared ride and shared corridor (O17, PAR-605), rehearsal only. The server groups compatible
// itineraries and offers each passenger their own proposal; it is the authority on every rule
// (capacity, detour, walk, price cap, gates). A passenger never receives another passenger's
// identity, address, price or receipt. Nothing is charged.

export type PoolKind = 'shared' | 'route_share';
export type PoolState = 'waiting' | 'offered' | 'accepted' | 'declined' | 'withdrawn' | 'expired';
/** Why a request still waits: nobody compatible yet, the car is full, the detour or the walk is above the limit, or the times do not match. */
export type PoolReason = 'no_match' | 'seats_full' | 'detour_above_limit' | 'walk_above_limit' | 'outside_window';

export interface PoolProposal {
  /** The passenger's own pickup: their area (shared) or the corridor stop. */
  stop_label: string;
  stop_at: string;
  detour_minutes: number;
  walk_minutes: number;
  departs_at: string;
  arrives_at: string;
  /** The answer is due until this instant; afterwards the seat is no longer held. */
  answer_by: string;
  /** How many other seats share the trip. Never who holds them. */
  other_seats: number;
  corridor: string | null;
}
export interface PoolRequest {
  id: string;
  kind: PoolKind;
  origin_area: string;
  destination_area: string;
  pickup_at: string;
  seats: number;
  max_detour_minutes: number;
  max_walk_minutes: number;
  price_cap_cents: number;
  price_cents: number;
  /** The solo alternative for the same route; null when no solo route exists. */
  solo_cents: number | null;
  charged_cents: number;
  state: PoolState;
  reason: PoolReason | null;
  proposal: PoolProposal | null;
  receipt: boolean;
  created_at: string;
  closed_at: string | null;
}
export interface PoolRequestResult extends PoolRequest {
  grouped: boolean;
}
export interface PoolStop {
  area: string;
  label: string;
  walk_minutes: number;
  offset_minutes: number;
}
export interface PoolCorridor {
  id: string;
  label: string;
  destination_area: string;
  seat_cents: number;
  minutes: number;
  stops: PoolStop[];
  departures: { id: string | null; departs_at: string; seats_left: number }[];
}
export interface PoolBoard {
  simulation: boolean;
  charged: boolean;
  shared_destinations: { destination_area: string; seats_total: number; window_minutes: number }[];
  origins: string[];
  corridors: PoolCorridor[];
  my_requests: PoolRequest[];
}
export interface PoolEstimate {
  kind: PoolKind;
  origin_area: string;
  destination_area: string;
  seats: number;
  price_cents: number;
  solo_cents: number | null;
  minutes: number;
  seats_total: number;
  window_minutes: number;
  corridor: { id: string; label: string; seat_cents: number; stop_label: string; walk_minutes: number } | null;
  charged_cents: number;
  simulation: boolean;
}
export interface PoolAsk {
  kind: PoolKind;
  origin: string;
  destination: string;
  pickupAt: string;
  seats: number;
  /** Shared ride only. */
  maxDetourMinutes: number | null;
  /** Shared corridor only. */
  maxWalkMinutes: number | null;
  priceCapCents: number;
}
export interface PoolReceipt {
  request_id: string;
  kind: PoolKind;
  simulation: boolean;
  origin_area: string;
  destination_area: string;
  stop_label: string;
  stop_at: string;
  arrives_at: string;
  seats: number;
  detour_minutes: number;
  walk_minutes: number;
  price_cents: number;
  solo_cents: number | null;
  charged_cents: number;
  refund_due_cents: number;
  state: PoolState;
  accepted_at: string;
  closed_at: string | null;
}

/** A shared corridor as the operation registry reads it (counts only, never passengers). */
export interface AdminPoolCorridor {
  id: string;
  label: string;
  destination_area: string;
  seat_cents: number;
  seats_total: number;
  minutes: number;
  window_minutes: number;
  evidence_ref: string;
  valid_until: string | null;
  enabled: boolean;
  stops: PoolStop[];
  /** Enabled, valid times of the daily schedule, "HH:MM" in São Paulo. */
  schedule: string[];
  departures: { id: string; departs_at: string; seats_total: number; seats_taken: number; state: 'forming' | 'departed' | 'cancelled' }[];
}
export interface AdminPoolRegistry {
  simulation: boolean;
  areas: string[];
  policies: PoolPolicy[];
  corridors: AdminPoolCorridor[];
  open_trips: number;
  waiting_requests: number;
}
export interface PoolPolicy {
  destination_area: string;
  seats_total: number;
  share_bps: number;
  extra_seat_bps: number;
  window_minutes: number;
  evidence_ref: string;
  valid_until: string | null;
  enabled: boolean;
}
export type PoolPolicyInput = Omit<PoolPolicy, 'valid_until'> & { valid_until: string };
export type PoolCorridorInput = Omit<AdminPoolCorridor, 'departures' | 'schedule' | 'valid_until'> & { valid_until: string };
export interface PoolScheduleTime {
  departs_local: string;
  /** null: the corridor's seats. */
  seats_total: number | null;
  evidence_ref: string;
  valid_until: string | null;
  enabled: boolean;
  updated_at: string;
}
export interface PoolSchedule {
  corridor_id: string;
  label: string;
  seats_total: number;
  enabled: boolean;
  schedule: PoolScheduleTime[];
  /** Slots ahead the schedule will not create again: their departure was moved or cancelled. */
  skipped: { departs_at: string; reason: 'moved' | 'cancelled' }[];
}
export interface PoolScheduleInput {
  corridor: string;
  departsLocal: string;
  seatsTotal: number | null;
  evidenceRef: string;
  validUntil: string;
  enabled: boolean;
}

// The operation side (finance administrators), added by 20261128100801_ride_catalog_followups.sql.
export const rideSharedAdmin = {
  registry: async () => unwrap<AdminPoolRegistry>(await db().rpc('admin_ride_pool_registry')),
  savePolicy: async (p: PoolPolicyInput) => unwrap<PoolPolicy>(await db().rpc('admin_save_ride_pool_policy', {
    p_destination: p.destination_area, p_seats_total: p.seats_total, p_share_bps: p.share_bps,
    p_extra_seat_bps: p.extra_seat_bps, p_window_minutes: p.window_minutes, p_evidence_ref: p.evidence_ref,
    p_valid_until: p.valid_until, p_enabled: p.enabled,
  })),
  saveCorridor: async (c: PoolCorridorInput) => unwrap<AdminPoolCorridor>(await db().rpc('admin_save_ride_pool_corridor', {
    p_id: c.id, p_label: c.label, p_destination: c.destination_area, p_seat_cents: c.seat_cents,
    p_seats_total: c.seats_total, p_minutes: c.minutes, p_window_minutes: c.window_minutes,
    p_stops: c.stops as unknown as Json, p_evidence_ref: c.evidence_ref, p_valid_until: c.valid_until, p_enabled: c.enabled,
  })),
  saveDeparture: async (id: string, corridor: string, departsAt: string) =>
    unwrap<AdminPoolCorridor>(await db().rpc('admin_save_ride_pool_departure', { p_id: id, p_corridor: corridor, p_departs_at: departsAt })),
  schedule: async (corridor: string) => unwrap<PoolSchedule>(await db().rpc('admin_ride_pool_schedule', { p_corridor: corridor })),
  saveSchedule: async (input: PoolScheduleInput) =>
    unwrap<PoolSchedule>(
      await db().rpc('admin_save_ride_pool_schedule', {
        p_corridor: input.corridor,
        p_departs_local: input.departsLocal,
        p_seats_total: nullable(input.seatsTotal)!,
        p_evidence_ref: input.evidenceRef,
        p_valid_until: input.validUntil,
        p_enabled: input.enabled,
      }),
    ),
  /** Only a departure nobody holds a seat on; its slot is not created again. */
  cancelDeparture: async (departure: string, reason: string) =>
    unwrap<AdminPoolCorridor>(await db().rpc('admin_cancel_ride_pool_departure', { p_id: departure, p_reason: reason })),
};

// The RPCs are added by 20261128100502_ride_shared.sql. A null limit is stored as 0 by the server, so 0 is sent instead.
export const rideShared = {
  board: async () => unwrap<PoolBoard>(await db().rpc('ride_pool_board')),
  estimate: async (kind: PoolKind, origin: string, destination: string, seats: number, pickupAt: string) =>
    unwrap<PoolEstimate>(
      await db().rpc('ride_pool_estimate', {
        p_kind: kind,
        p_origin: origin,
        p_destination: destination,
        p_seats: seats,
        p_pickup_at: pickupAt,
      }),
    ),
  request: async (ask: PoolAsk, key: string) =>
    unwrap<PoolRequestResult>(
      await db().rpc('ride_pool_request', {
        p_kind: ask.kind,
        p_origin: ask.origin,
        p_destination: ask.destination,
        p_pickup_at: ask.pickupAt,
        p_seats: ask.seats,
        p_max_detour_minutes: ask.maxDetourMinutes ?? 0,
        p_max_walk_minutes: ask.maxWalkMinutes ?? 0,
        p_price_cap_cents: ask.priceCapCents,
        p_key: key,
      }),
    ),
  answer: async (request: string, accept: boolean, key: string) =>
    unwrap<PoolRequest>(await db().rpc('ride_pool_answer', { p_request: request, p_accept: accept, p_key: key })),
  withdraw: async (request: string, key: string) =>
    unwrap<PoolRequest & { refund_due_cents: number }>(
      await db().rpc('ride_pool_withdraw', { p_request: request, p_key: key }),
    ),
  receipt: async (request: string) => unwrap<PoolReceipt>(await db().rpc('ride_pool_receipt', { p_request: request })),
};
