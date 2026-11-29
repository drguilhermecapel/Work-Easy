import type { Json } from '../lib/database.types';
import { db, nullable, unwrap } from './client';

// Public transit and micromobility (O17 stage 6, PAR-607), rehearsal only. Line information is
// read-only (area labels, never a position, no charge). Tickets, unlocks and boat tickets stay
// pending until the responsible operator confirms them on its side; this product records the
// amount the operator states and moves no money (charged_cents is always zero).

export type TransitLineKind = 'bus' | 'metro' | 'train' | 'boat';
export type TransitRequestKind = 'transit_ticket' | 'bike' | 'scooter' | 'boat';
export type TransitRequestStatus = 'pending' | 'expired' | 'confirmed' | 'in_use' | 'declined' | 'cancelled' | 'ended';
export type TransitInterruptionReason = 'works' | 'incident' | 'strike' | 'weather' | 'other';
export type TransitDeclineReason = 'no_unit' | 'area_closed' | 'operator_refused' | 'other';

export interface TransitStop {
  seq: number;
  area: string;
  name: string;
  accessible: boolean;
  access_note: string | null;
}
export interface TransitInterruption {
  reason: TransitInterruptionReason;
  note: string;
  from: string;
  until: string;
}
export interface TransitLeg {
  line_id: string;
  code: string;
  name: string;
  kind: TransitLineKind;
  operator: string;
  licence_ref: string;
  /** null when the licence of the line data has no end date (rehearsal). */
  licence_until: string | null;
  from: TransitStop;
  to: TransitStop;
  stops: number;
  accessible: boolean;
  interruptions: TransitInterruption[];
}
export interface TransitOption {
  legs: TransitLeg[];
  /** The walk between two lines; null for a direct ride. */
  walk: { minutes: number; step_free: boolean; note: string | null; from: string; to: string } | null;
  accessible: boolean;
  interrupted: boolean;
}
export interface TransitInfo {
  simulation: boolean;
  origin: string;
  destination: string;
  at: string;
  accessible_only: boolean;
  /** Ticket sale reads its own authorization: line information never opens it. */
  ticket_sale: boolean;
  options: TransitOption[];
}
export interface TransitOptions {
  simulation: boolean;
  area: string;
  /** null when the kind is open in this area; otherwise the catalog reason. */
  kinds: Record<TransitRequestKind, string | null>;
  units: { operator_id: string; operator: string; kind: TransitRequestKind; units: number; free: number }[];
  lines: { id: string; code: string; name: string; kind: TransitLineKind; operator_id: string }[];
}
export interface TransitRequest {
  id: string;
  kind: TransitRequestKind;
  status: TransitRequestStatus;
  area: string;
  operator_id: string;
  operator: string | null;
  line: { id: string; code: string; name: string; kind: TransitLineKind } | null;
  created_at: string;
  expires_at: string;
  confirmation_ref: string | null;
  confirmed_at: string | null;
  /** The amount the operator says it charges on its side; nothing is charged here. */
  stated_cents: number | null;
  charged_cents: 0;
  started_at: string | null;
  ended_at: string | null;
  ended_by: 'passenger' | 'operator' | null;
  decline_reason: TransitDeclineReason | null;
  simulation: boolean;
  replayed?: boolean;
}

export interface TransitRegistry {
  simulation: boolean;
  areas: string[];
  operators: { id: string; name: string; contract_ref: string; kinds: string[]; valid_until: string | null; enabled: boolean }[];
  lines: {
    id: string;
    operator_id: string;
    code: string;
    name: string;
    kind: TransitLineKind;
    licence_ref: string;
    licence_until: string | null;
    enabled: boolean;
    stops: TransitStop[];
  }[];
  connections: {
    from_line: string;
    from_seq: number;
    to_line: string;
    to_seq: number;
    walk_minutes: number;
    step_free: boolean;
    note: string | null;
  }[];
  interruptions: (TransitInterruption & { id: string; line_id: string; active: boolean; recorded_at: string })[];
  inventory: {
    operator_id: string;
    area: string;
    kind: TransitRequestKind;
    units: number;
    taken: number;
    evidence_ref: string;
    valid_until: string | null;
  }[];
}
export interface TransitLineInput {
  id: string;
  operator: string;
  code: string;
  name: string;
  kind: TransitLineKind;
  licence_ref: string;
  licence_until: string;
  enabled: boolean;
  stops: { area: string; name: string; accessible: boolean; access_note?: string | null }[];
}

export const rideTransit = {
  info: async (origin: string, destination: string, at: string | null, accessibleOnly: boolean) =>
    unwrap<TransitInfo>(
      await db().rpc('ride_transit_info', {
        p_origin: origin,
        p_destination: destination,
        p_at: nullable(at)!,
        p_accessible_only: accessibleOnly,
      }),
    ),
  options: async (area: string) => unwrap<TransitOptions>(await db().rpc('ride_transit_options', { p_area: area })),
  /** A line is required for a ticket or a boat ticket and refused for a bike or scooter. */
  request: async (key: string, kind: TransitRequestKind, operator: string, area: string, line: string | null) =>
    unwrap<TransitRequest>(
      await db().rpc('ride_transit_request', {
        p_key: key,
        p_kind: kind,
        p_operator: operator,
        p_area: area,
        p_line: nullable(line)!,
      }),
    ),
  mine: async () => unwrap<TransitRequest[]>(await db().rpc('ride_transit_requests')),
  cancel: async (request: string) => unwrap<TransitRequest>(await db().rpc('ride_transit_cancel', { p_request: request })),
  endUse: async (request: string) => unwrap<TransitRequest>(await db().rpc('ride_transit_end_use', { p_request: request })),
  registry: async () => unwrap<TransitRegistry>(await db().rpc('admin_ride_transit_registry')),
  saveOperator: async (id: string, name: string, contractRef: string, kinds: string[], validUntil: string, enabled: boolean) =>
    unwrap<TransitRegistry['operators'][number]>(
      await db().rpc('admin_save_ride_transit_operator', {
        p_id: id,
        p_name: name,
        p_contract_ref: contractRef,
        p_kinds: kinds,
        p_valid_until: validUntil,
        p_enabled: enabled,
      }),
    ),
  saveLine: async (line: TransitLineInput) =>
    unwrap<TransitRegistry['lines'][number]>(
      await db().rpc('admin_save_ride_transit_line', {
        p_id: line.id,
        p_operator: line.operator,
        p_code: line.code,
        p_name: line.name,
        p_kind: line.kind,
        p_licence_ref: line.licence_ref,
        p_licence_until: line.licence_until,
        p_enabled: line.enabled,
        p_stops: line.stops as unknown as Json,
      }),
    ),
  saveConnection: async (
    fromLine: string,
    fromSeq: number,
    toLine: string,
    toSeq: number,
    walkMinutes: number,
    stepFree: boolean,
    note: string | null,
  ) =>
    unwrap<TransitRegistry['connections'][number]>(
      await db().rpc('admin_save_ride_transit_connection', {
        p_from_line: fromLine,
        p_from_seq: fromSeq,
        p_to_line: toLine,
        p_to_seq: toSeq,
        p_walk_minutes: walkMinutes,
        p_step_free: stepFree,
        p_note: nullable(note)!,
      }),
    ),
  /** Explicit, audited removal; false when the same connection was already removed. */
  removeConnection: async (fromLine: string, fromSeq: number, toLine: string, toSeq: number) =>
    unwrap<boolean>(await db().rpc('admin_remove_ride_transit_connection', {
      p_from_line: fromLine, p_from_seq: fromSeq, p_to_line: toLine, p_to_seq: toSeq,
    })),
  recordInterruption: async (
    id: string,
    line: string,
    from: string,
    until: string,
    reason: TransitInterruptionReason,
    note: string,
  ) =>
    unwrap<TransitRegistry['interruptions'][number]>(
      await db().rpc('admin_record_ride_transit_interruption', {
        p_id: id,
        p_line: line,
        p_from: from,
        p_until: until,
        p_reason: reason,
        p_note: note,
      }),
    ),
  saveInventory: async (
    operator: string,
    area: string,
    kind: TransitRequestKind,
    units: number,
    evidenceRef: string,
    validUntil: string,
  ) =>
    unwrap<TransitRegistry['inventory'][number]>(
      await db().rpc('admin_save_ride_transit_inventory', {
        p_operator: operator,
        p_area: area,
        p_kind: kind,
        p_units: units,
        p_evidence_ref: evidenceRef,
        p_valid_until: validUntil,
      }),
    ),
};
