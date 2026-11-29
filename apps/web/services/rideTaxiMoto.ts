import type { Json } from '../lib/database.types';
import { db, nullable, unwrap } from './client';
import type { ModeQuote } from './rideModes';

// Taxi and moto by local regime (O17 stage 6, PAR-603), rehearsal only. Shapes of the jsonb
// answers are stated here; the server stays the authority on permits, fares and clearances.

export type TaxiFareKind = 'meter' | 'table';
export type TaxiRouteRefusal = 'unsafe_route' | 'outside_permit_area' | 'road_blocked' | 'vehicle_issue' | 'other';

export interface TaxiMotoOptions {
  simulation: boolean;
  /** reason is null when the modality is open for this pickup; otherwise the catalog reason. */
  taxi: {
    reason: string | null;
    /** The admitted rule of the pickup area; null when the area has none. */
    rule: { kind: TaxiFareKind; reference: string; table_cents: number | null } | null;
  };
  moto: { reason: string | null };
}
export interface TaxiQuote extends ModeQuote {
  /** The final price the passenger accepts: it is the fare of the leg. */
  taxi: { final_cents: number; kind: TaxiFareKind; reference: string };
  replayed?: boolean;
}
export interface MotoQuote extends ModeQuote {
  /** Roads of the route the passenger declared, as the server stored them. */
  moto: { roads: string[] };
  replayed?: boolean;
}
export interface TaxiMotoState {
  leg_id: string;
  kind: 'taxi' | 'moto';
  status: string;
  price_cents: number | null;
  rule_kind: TaxiFareKind | null;
  reference: string | null;
  roads: string[];
  assigned_to_me: boolean;
  /** The caller is the assigned taxi driver and the leg is accepted, before departure. */
  may_refuse: boolean;
  refusals: number;
}
export interface TaxiRefusalResult {
  leg_id: string;
  reason: TaxiRouteRefusal;
  at: string;
  status: string;
  replayed: boolean;
}

export interface TaxiPermit {
  driver_id: string;
  driver_label: string | null;
  permit_ref: string;
  municipality: string;
  valid_until: string | null;
  reviewed_at: string;
}
export interface TaxiFareRule {
  id: string;
  area: string;
  kind: TaxiFareKind;
  flag_cents: number | null;
  km_cents: number | null;
  minute_cents: number | null;
  reference: string;
  reviewed_ref: string;
  valid_until: string | null;
  entries: { destination: string; cents: number }[];
}
export interface MotoClearance {
  driver_id: string;
  driver_label: string | null;
  licence_ref: string;
  vehicle_ref: string;
  vehicle_regular: boolean;
  helmets: number;
  insurance_ref: string;
  insurance_until: string | null;
  training_ref: string;
  areas: string[];
  roads: string[];
  valid_until: string | null;
  reviewed_at: string;
}
/** An approved driver of the deployment, to name in a new permit or clearance. */
export interface TaxiMotoDriver {
  id: string;
  label: string;
  vehicle: string;
}
export interface TaxiMotoRegistry {
  simulation: boolean;
  areas: string[];
  drivers: TaxiMotoDriver[];
  permits: TaxiPermit[];
  fare_rules: TaxiFareRule[];
  clearances: MotoClearance[];
}
export interface FareRuleInput {
  id: string;
  area: string;
  kind: TaxiFareKind;
  flag_cents: number | null;
  km_cents: number | null;
  minute_cents: number | null;
  entries: { destination: string; cents: number }[];
  reference: string;
  reviewed_ref: string;
  valid_until: string;
}
export interface ClearanceInput {
  driver: string;
  licence_ref: string;
  vehicle_ref: string;
  vehicle_regular: boolean;
  helmets: number;
  insurance_ref: string;
  insurance_until: string;
  training_ref: string;
  areas: string[];
  roads: string[];
  valid_until: string;
}

export const rideTaxiMoto = {
  options: async (origin: string, destination: string, at: string | null) =>
    unwrap<TaxiMotoOptions>(
      await db().rpc('ride_taxi_moto_options', { p_origin: origin, p_destination: destination, p_at: nullable(at)! }),
    ),
  quoteTaxi: async (key: string, scheduledAt: string | null, origin: string, destination: string) =>
    unwrap<TaxiQuote>(
      await db().rpc('ride_quote_taxi', {
        p_key: key,
        p_scheduled_at: nullable(scheduledAt)!,
        p_origin: origin,
        p_destination: destination,
      }),
    ),
  quoteMoto: async (key: string, scheduledAt: string | null, origin: string, destination: string, roads: string[]) =>
    unwrap<MotoQuote>(
      await db().rpc('ride_quote_moto', {
        p_key: key,
        p_scheduled_at: nullable(scheduledAt)!,
        p_origin: origin,
        p_destination: destination,
        p_roads: roads,
      }),
    ),
  state: async (leg: string) => unwrap<TaxiMotoState>(await db().rpc('ride_taxi_moto_state', { p_leg: leg })),
  /** The note is required for "other" and at most 200 characters. */
  refuseRoute: async (leg: string, reason: TaxiRouteRefusal, note: string | null, key: string) =>
    unwrap<TaxiRefusalResult>(
      await db().rpc('driver_refuse_taxi_route', { p_leg: leg, p_reason: reason, p_note: nullable(note)!, p_key: key }),
    ),
  registry: async () => unwrap<TaxiMotoRegistry>(await db().rpc('admin_ride_taxi_moto_registry')),
  savePermit: async (driver: string, permitRef: string, municipality: string, validUntil: string) =>
    unwrap<TaxiPermit>(
      await db().rpc('admin_save_ride_taxi_permit', {
        p_driver: driver,
        p_permit_ref: permitRef,
        p_municipality: municipality,
        p_valid_until: validUntil,
      }),
    ),
  saveFareRule: async (rule: FareRuleInput) =>
    unwrap<TaxiFareRule>(
      await db().rpc('admin_save_ride_taxi_fare_rule', {
        p_id: rule.id,
        p_area: rule.area,
        p_kind: rule.kind,
        p_flag_cents: nullable(rule.flag_cents)!,
        p_km_cents: nullable(rule.km_cents)!,
        p_minute_cents: nullable(rule.minute_cents)!,
        p_entries: rule.entries as unknown as Json,
        p_reference: rule.reference,
        p_reviewed_ref: rule.reviewed_ref,
        p_valid_until: rule.valid_until,
      }),
    ),
  saveClearance: async (c: ClearanceInput) =>
    unwrap<MotoClearance>(
      await db().rpc('admin_save_ride_moto_clearance', {
        p_driver: c.driver,
        p_licence_ref: c.licence_ref,
        p_vehicle_ref: c.vehicle_ref,
        p_vehicle_regular: c.vehicle_regular,
        p_helmets: c.helmets,
        p_insurance_ref: c.insurance_ref,
        p_insurance_until: c.insurance_until,
        p_training_ref: c.training_ref,
        p_areas: c.areas,
        p_roads: c.roads,
        p_valid_until: c.valid_until,
      }),
    ),
};
