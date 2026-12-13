import type { Json } from '../lib/database.types';
import type { RideAppCode, RidePoint } from '../platform/rideApps';
import { db, nullable, unwrap } from './client';
import type { ActivationProposal, ActivationStop } from './rideActivation';

// "Outros aplicativos" (20261212090000): other ride apps listed beside the WorkEasy network.
// Nothing here talks to those companies. The server answers which apps are listed for a measured
// route of the passenger and, when an administrator entered reference values, WorkEasy's own
// estimate range; a handoff records the choice and answers the two points for the link.

/** WorkEasy's own range, from the measured distance and minutes and the reference values of `observed_at`. */
export interface ExternalRideEstimate {
  low_cents: number;
  high_cents: number;
  /** YYYY-MM-DD: when the reference values were observed. */
  observed_at: string;
  source_url: string;
}
export interface ExternalRideOption {
  code: RideAppCode;
  has_prefill: boolean;
  /** Null when no reference values were entered; always null for inDrive. */
  estimate: ExternalRideEstimate | null;
}
export interface ExternalRideHandoff {
  id: string;
  app: RideAppCode;
  has_prefill: boolean;
  replayed: boolean;
  /** Null for an app without a prefilled link. */
  origin: RidePoint | null;
  destination: RidePoint | null;
}

/** Reference values of an app's estimate, as an administrator enters them. */
export interface ExternalEstimateParams {
  base_cents: number;
  km_cents: number;
  minute_cents: number;
  minimum_cents: number;
  /** Width of the range on each side, in basis points (0 to 5000). */
  spread_bps: number;
  source_url: string;
  /** YYYY-MM-DD. */
  observed_at: string;
}
export interface ExternalSwitchState {
  enabled: boolean;
  evidence_ref: string | null;
  valid_until: string | null;
}
export interface ExternalAppState {
  code: RideAppCode;
  enabled: boolean;
  position: number;
  estimate: ExternalEstimateParams | null;
  evidence_ref: string | null;
  valid_until: string | null;
}
export interface AdminExternalApp extends ExternalAppState {
  has_prefill: boolean;
  /** Enabled and, in the live environment, with its act still in force. */
  listed: boolean;
  updated_at: string;
}
export interface AdminExternalApps {
  environment: 'simulation' | 'live';
  /** Live: turning on or entering values is a proposal another administrator approves. */
  four_eyes: boolean;
  module_enabled: boolean;
  quote_enabled: boolean;
  /** What the passenger screens read: the switch, the module, the quote and, live, the acts in force. */
  in_effect: boolean;
  /** The direct entry (any two addresses): the switch and, live, its validity; it needs neither the module nor the quote. */
  direct_in_effect?: boolean;
  switch: ExternalSwitchState;
  apps: AdminExternalApp[];
}
/** Rehearsal: applied with the new state. Live: a proposal (applied false) or an immediate stop. */
export interface ExternalAdminResult<S> {
  applied: boolean;
  state?: S;
  proposal?: ActivationProposal;
  stop?: ActivationStop;
}
/** The act behind an administrative change: evidence and validity to turn on, a reason to turn off. */
export interface ExternalAdminAct {
  evidenceRef: string | null;
  /** ISO instant. */
  validUntil: string | null;
  reason: string | null;
}

export const externalRideOptions = async (routeCaseId: string) =>
  unwrap<ExternalRideOption[]>(await db().rpc('ride_external_options', { p_route_case: routeCaseId }));

export const recordExternalHandoff = async (key: string, app: RideAppCode, routeCaseId: string) =>
  unwrap<ExternalRideHandoff>(await db().rpc('ride_external_handoff', { p_key: key, p_app: app, p_route_case: routeCaseId }));

/** The same list for a leg of the passenger's standalone ride whose search ended without a driver (20261212100000). */
export const externalRideLegOptions = async (legId: string) =>
  unwrap<ExternalRideOption[]>(await db().rpc('ride_external_leg_options', { p_leg: legId }));

export const recordExternalLegHandoff = async (key: string, app: RideAppCode, legId: string) =>
  unwrap<ExternalRideHandoff>(await db().rpc('ride_external_leg_handoff', { p_key: key, p_app: app, p_leg: legId }));

/**
 * Direct entry (20261213130000): the listed apps for any two addresses, without a route case and without the
 * WorkEasy network. Never an estimate. The handoff records the choice only: the two points stay in the browser,
 * which builds the link, so the answer carries none.
 */
export const externalRideDirectOptions = async () => unwrap<ExternalRideOption[]>(await db().rpc('ride_external_direct_options'));

export const recordExternalDirectHandoff = async (key: string, app: RideAppCode) =>
  unwrap<ExternalRideHandoff>(await db().rpc('ride_external_direct_handoff', { p_key: key, p_app: app }));

export const adminExternalRideApps = async () => unwrap<AdminExternalApps>(await db().rpc('ride_admin_external_apps'));

export const setExternalRideAppsEnabled = async (key: string, enabled: boolean, act: ExternalAdminAct) =>
  unwrap<ExternalAdminResult<ExternalSwitchState>>(
    await db().rpc('ride_admin_set_external_apps_enabled', {
      p_key: key,
      p_enabled: enabled,
      p_evidence_ref: nullable(act.evidenceRef),
      p_valid_until: nullable(act.validUntil),
      p_reason: nullable(act.reason),
    }),
  );

/** One app described whole: `estimate` null leaves it without an estimate. */
export const setExternalRideApp = async (
  key: string,
  app: RideAppCode,
  enabled: boolean,
  estimate: ExternalEstimateParams | null,
  act: ExternalAdminAct,
) =>
  unwrap<ExternalAdminResult<ExternalAppState>>(
    await db().rpc('ride_admin_set_external_app', {
      p_key: key,
      p_app: app,
      p_enabled: enabled,
      p_estimate: estimate ? ({ ...estimate } satisfies Json) : nullable<Json>(null),
      p_evidence_ref: nullable(act.evidenceRef),
      p_valid_until: nullable(act.validUntil),
      p_reason: nullable(act.reason),
    }),
  );
