import { db, nullable, unwrap } from './client';

// Partner autonomous vehicle (O17 stage 6, PAR-609), rehearsal only. The passenger asks inside an
// authorized zone and its hours, then explicitly confirms a ride with no driver on board or
// refuses it and gets the alternative with a driver (the normal quote path). Partner events come
// from the partner integration with the service key; in the rehearsal an administrator may play
// the partner. Amounts are integer cents and only recorded. The server stays the authority.

export type AvTripState =
  | 'awaiting_confirmation'
  | 'confirmed'
  | 'accepted'
  | 'arriving'
  | 'in_trip'
  | 'safe_stop'
  | 'assisted_recovery'
  | 'completed'
  | 'declined';
export type AvEventKind = 'accepted' | 'arriving' | 'in_trip' | 'safe_stop' | 'assisted_recovery' | 'completed';
export type AvSupportCode = 'assisted' | 'rebooked' | 'escalated';

export interface AvZone {
  id: string;
  partner_id: string;
  partner_name: string;
  name: string;
  areas: string[];
  /** "HH:MI" São Paulo wall time; both null when the zone has no hour limit. */
  open_from: string | null;
  open_until: string | null;
  conditions: string;
  /** A condition out of the envelope suspends the zone (for example, heavy rain). */
  paused_reason: string | null;
  fare_cents: number;
  enabled: boolean;
  support_channel: string;
}
export interface AvZones {
  simulation: boolean;
  available: boolean;
  zones: AvZone[];
}
/** Administrative configuration, independent of the partner's current availability. */
export interface AdminAvZone extends AvZone {
  configured_enabled: boolean;
}
export interface AvTrip {
  id: string;
  simulation: boolean;
  state: AvTripState;
  expired: boolean;
  origin: string;
  destination: string;
  pickup_at: string;
  fare_cents: number;
  /** Always false: the rehearsal records the fare and charges nothing. */
  charged: boolean;
  /** Always false: the partner vehicle has no driver on board. */
  driver_on_board: boolean;
  confirm_by: string;
  confirmed_at: string | null;
  declined_at: string | null;
  declined_from: AvTripState | null;
  decline_reason: string | null;
  can_confirm: boolean;
  can_decline: boolean;
  partner: {
    name: string;
    technology_partner: string;
    contract_ref: string;
    insurance_ref: string;
    authorization_ref: string;
    support_channel: string;
  };
  zone: { name: string; conditions: string };
  /** The ride with a driver, offered after a refusal or at a safe stop. */
  alternative: { kind: 'driver'; origin: string; destination: string; pickup_at: string; available: boolean } | null;
  support: { opened_at: string; resolved_at: string | null; code: AvSupportCode | null; channel: string } | null;
  events: { kind: AvEventKind; occurred_at: string; note: string | null }[];
  created_at: string;
  updated_at: string;
}
export interface AvPartner {
  id: string;
  name: string;
  technology_partner: string;
  contract_ref: string;
  insurance_ref: string;
  authorization_ref: string;
  support_channel: string;
  valid_until: string | null;
  enabled: boolean;
}
export interface AvRegistry {
  simulation: boolean;
  areas: string[];
  partners: AvPartner[];
  zones: AdminAvZone[];
  trips: AvTrip[];
}
export interface AvPartnerInput {
  id: string;
  name: string;
  technology_partner: string;
  contract_ref: string;
  insurance_ref: string;
  authorization_ref: string;
  support_channel: string;
  valid_until: string;
  enabled: boolean;
}
export interface AvZoneInput {
  id: string;
  partner: string;
  name: string;
  areas: string[];
  open_from: string | null;
  open_until: string | null;
  conditions: string;
  paused_reason: string | null;
  fare_cents: number;
  enabled: boolean;
}

export const rideAutonomous = {
  zones: async () => unwrap<AvZones>(await db().rpc('ride_av_zones')),
  request: async (origin: string, destination: string, pickupAt: string | null, key: string) =>
    unwrap<AvTrip>(
      await db().rpc('ride_av_request', {
        p_origin: origin,
        p_destination: destination,
        p_pickup_at: nullable(pickupAt)!,
        p_key: key,
      }),
    ),
  /** `noDriverAck` is the passenger's explicit acceptance that nobody drives the vehicle. */
  confirm: async (trip: string, noDriverAck: boolean, key: string) =>
    unwrap<AvTrip>(await db().rpc('ride_av_confirm', { p_trip: trip, p_no_driver_ack: noDriverAck, p_key: key })),
  decline: async (trip: string, reason: string | null, key: string) =>
    unwrap<AvTrip>(await db().rpc('ride_av_decline', { p_trip: trip, p_reason: nullable(reason)!, p_key: key })),
  trip: async (trip: string) => unwrap<AvTrip>(await db().rpc('ride_av_trip', { p_trip: trip })),
  mine: async () => unwrap<AvTrip[]>(await db().rpc('ride_av_my_trips')),
  registry: async () => unwrap<AvRegistry>(await db().rpc('admin_ride_av_registry')),
  adminTrip: async (trip: string) => unwrap<AvTrip>(await db().rpc('admin_ride_av_trip', { p_trip: trip })),
  savePartner: async (p: AvPartnerInput) =>
    unwrap<AvPartner>(
      await db().rpc('admin_save_ride_av_partner', {
        p_id: p.id,
        p_name: p.name,
        p_technology_partner: p.technology_partner,
        p_contract_ref: p.contract_ref,
        p_insurance_ref: p.insurance_ref,
        p_authorization_ref: p.authorization_ref,
        p_support_channel: p.support_channel,
        p_valid_until: p.valid_until,
        p_enabled: p.enabled,
      }),
    ),
  saveZone: async (z: AvZoneInput) =>
    unwrap<AdminAvZone>(
      await db().rpc('admin_save_ride_av_zone', {
        p_id: z.id,
        p_partner: z.partner,
        p_name: z.name,
        p_areas: z.areas,
        p_open_from: nullable(z.open_from)!,
        p_open_until: nullable(z.open_until)!,
        p_conditions: z.conditions,
        p_paused_reason: nullable(z.paused_reason)!,
        p_fare_cents: z.fare_cents,
        p_enabled: z.enabled,
      }),
    ),
  /** Simulation only: the administrator plays the partner with the same rules as the integration. */
  rehearseEvent: async (trip: string, kind: AvEventKind, eventId: string, note: string | null = null) =>
    unwrap<AvTrip>(
      await db().rpc('admin_ride_av_rehearse_event', { p_trip: trip, p_kind: kind, p_event_id: eventId, p_note: nullable(note)! }),
    ),
  resolveSupport: async (trip: string, code: AvSupportCode) =>
    unwrap<AvTrip>(await db().rpc('admin_resolve_ride_av_support', { p_trip: trip, p_code: code })),
};
