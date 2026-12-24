import type { Json } from '../lib/database.types';
import { db, nullable, unwrap } from './client';
import type { InvoicePayment } from './rideBusiness';

// "Liberação do turno" (20261128100701): the live activation records with four eyes. Turning
// something on or widening it is a proposal that a different finance administrator approves;
// turning it off is immediate. The jsonb answers are typed here; the server checks every rule.

/** Registered domains. Later migrations may add more; the screen shows unknown ones as raw state. */
export type ActivationDomain =
  | 'area'
  | 'modality'
  | 'network'
  | 'safety'
  | 'staffing'
  | 'psp'
  | 'method'
  | 'fleet_receiving'
  | 'org_billing'
  | 'signal'
  | 'proximity'
  | 'live_position'
  | (string & {});
export type ProposalStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'withdrawn';

export interface AreaState {
  area: string;
  legal_ref: string;
  privacy_ref: string;
  ops_ref: string;
  until_at: string;
  quote_enabled: boolean;
  dispatch_enabled: boolean;
  monetization_enabled: boolean;
}
export interface ModalityState {
  market: string;
  modality: string;
  label: string;
  operational: boolean;
  status: 'inventory' | 'pilot' | 'authorized';
  authorization_ref: string | null;
  valid_until: string | null;
  open_from: string | null;
  open_until: string | null;
  roles: ('passenger' | 'driver')[];
}
/** The dispatch by position of one market (plan DM-03). */
export interface ProximityState {
  market: string;
  enabled: boolean;
  offer_seconds: number;
  max_candidates: number;
  radius_m: number;
  evidence_ref: string | null;
  valid_until: string | null;
  /** The position of the drivers is on; without it nobody would be found, and the server refuses the proposal. */
  location: boolean;
}
/** The car on the map since the accept, in one market (plan DM-06). */
export type LivePositionState = Pick<ProximityState, 'market' | 'enabled' | 'evidence_ref' | 'valid_until' | 'location'>;
export interface Readiness {
  area_quote: boolean;
  area_dispatch: boolean;
  area_monetization: boolean;
  modality_car: boolean;
  finance_release: boolean;
  /** A live insurance policy in force in both directions between two live areas with quote. */
  safety_policy: boolean;
}
export interface NetworkState {
  module_enabled: boolean;
  quote_enabled: boolean;
  dispatch_enabled: boolean;
  monetization_enabled: boolean;
  release_ref: string | null;
  release_until: string | null;
  readiness?: Readiness;
}
export type StateRecord = Record<string, Json | undefined>;

export interface ActivationProposal {
  id: string;
  domain: ActivationDomain;
  label: string;
  target: StateRecord;
  payload: StateRecord;
  /** State when proposed; null when the record does not exist yet. */
  before: StateRecord | null;
  /** State the approval writes. */
  after: StateRecord;
  evidence_ref: string;
  valid_until: string;
  proposer_label: string | null;
  /** Proposed by the person reading: they may withdraw it, never approve it. */
  mine: boolean;
  created_at: string;
  expires_at: string;
  status: ProposalStatus;
  approver_label: string | null;
  decided_at: string | null;
  decision_note: string | null;
}
export interface ActivationStop {
  id: string;
  domain: ActivationDomain;
  target: StateRecord;
  before: StateRecord | null;
  after: StateRecord | null;
  reason: string;
  actor_label: string | null;
  stopped_at: string;
  changed?: boolean;
}
export interface ActivationDomainState {
  domain: ActivationDomain;
  label: string;
  live: Json;
}
export interface ActivationOverview {
  /** Deployment environment; the live records take effect only in a live deployment. */
  environment: 'simulation' | 'live';
  active_admins: number;
  domains: ActivationDomainState[];
  readiness: Readiness;
  finance_release: { enabled: boolean; evidence_ref: string | null; until_at: string | null };
  pending: ActivationProposal[];
  decisions: ActivationProposal[];
  stops: ActivationStop[];
}

export interface ProposalInput {
  domain: ActivationDomain;
  target: StateRecord;
  payload: StateRecord;
  evidenceRef: string;
  /** ISO instant. */
  validUntil: string;
}

export const liveOf = <T>(overview: ActivationOverview, domain: ActivationDomain): T | null =>
  (overview.domains.find((d) => d.domain === domain)?.live as T | undefined) ?? null;

export const rideActivation = {
  invoiceCollection: async (invoice: string) => unwrap<InvoicePayment & { invoice_id: string; month: string; account_name: string; payment_id: string | null }>(
    await db().rpc('admin_ride_invoice_collection', { p_invoice: invoice }),
  ),
  overview: async () => unwrap<ActivationOverview>(await db().rpc('admin_ride_activation_overview')),
  propose: async (input: ProposalInput, key: string) =>
    unwrap<ActivationProposal>(
      await db().rpc('admin_ride_activation_propose', {
        p_key: key,
        p_domain: input.domain,
        p_target: input.target as Json,
        p_payload: input.payload as Json,
        p_evidence_ref: input.evidenceRef,
        p_valid_until: input.validUntil,
      }),
    ),
  decide: async (proposal: string, approve: boolean, note: string | null, key: string) =>
    unwrap<ActivationProposal>(
      await db().rpc('admin_ride_activation_decide', {
        p_key: key,
        p_proposal: proposal,
        p_approve: approve,
        p_note: nullable(note)!,
      }),
    ),
  withdraw: async (proposal: string, key: string) =>
    unwrap<ActivationProposal>(await db().rpc('admin_ride_activation_withdraw', { p_key: key, p_proposal: proposal })),
  disable: async (domain: ActivationDomain, target: StateRecord, reason: string, key: string) =>
    unwrap<ActivationStop>(
      await db().rpc('admin_ride_activation_disable', {
        p_key: key,
        p_domain: domain,
        p_target: target as Json,
        p_reason: reason,
      }),
    ),
  /** Rehearsal insurance policy (20261128100702): one administrator, applied at once, simulation only. */
  saveSafetyRehearsal: async <T>(target: object, payload: object, approvalRef: string, until: string, key: string) =>
    unwrap<T>(
      await db().rpc('admin_ride_safety_simulation', {
        p_key: key,
        p_target: target as Json,
        p_payload: payload as Json,
        p_approval_ref: approvalRef,
        p_until: until,
      }),
    ),
};
