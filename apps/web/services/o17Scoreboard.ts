import { db, nullable, unwrap } from './client';
import { firstWindowCapabilities } from '../lib/o17FirstWindow';

// The O17 scoreboard (DD126): technical acceptance per PAR, external proof per local criterion and
// commercial availability of the same slice, side by side. Shapes of the jsonb answers are stated
// here; the server stays the authority on every rule (freeze, exclusion, live proof, score).

export type ScoreMarket = 'corrida_avulsa' | 'transporte_prestador';
export type ScorePlatform = 'web' | 'android' | 'ios' | 'todas';
export type ProofEnvironment = 'simulation' | 'live';

export interface ScoreAcceptance {
  id: string;
  par_id: string;
  git_sha: string;
  test_ref: string;
  platform: ScorePlatform;
  observed: string;
  recorded_at: string;
}
export interface ScoreProof {
  id: string;
  criterion_id: string;
  environment: ProofEnvironment;
  responsible_role: string;
  document_ref: string;
  proved_on: string;
  document_sha256: string | null;
  recorded_at: string;
}
export interface ScoreAvailability {
  id: string;
  criterion_id: string;
  authorized_from: string;
  authorized_until: string;
  support_hours: string;
  first_real_trip_on: string | null;
  current: boolean;
  recorded_at: string;
}
export interface ScoreCriterion {
  id: string;
  par_id: string;
  subcapability: string;
  country: string;
  city: string;
  market: ScoreMarket;
  platform: ScorePlatform;
  modality: string | null;
  excluded: boolean;
  excluded_reason: string | null;
  excluded_at: string | null;
  frozen: boolean;
  live_proof: boolean;
  created_at: string;
  proofs: ScoreProof[];
  availability: ScoreAvailability[];
}
export interface ScoreFreeze {
  id: string;
  country: string;
  city: string;
  market: ScoreMarket;
  reference: string;
  criteria: number;
  frozen_at: string;
}
export interface ScorePar {
  id: string;
  stage: number;
  title: string;
  credited: boolean;
  /** Modalities a composite row names (taxi and moto for PAR-603); each needs a criterion. */
  modalities: string[];
  missing_modalities: string[];
  /** Whether the PAR has at least one technical acceptance; required for the credit. */
  accepted: boolean;
  acceptances: ScoreAcceptance[];
  criteria: number;
  excluded: number;
  frozen: number;
  live_proofs: number;
  rehearsal_proofs: number;
  available: number;
  first_trips: number;
}
export interface ScoreJourney {
  country: string;
  city: string;
  market: ScoreMarket;
  freeze: ScoreFreeze | null;
  denominator: number;
  excluded: number;
  live_proofs: number;
  rehearsal_proofs: number;
  available: number;
  first_trips: number;
  criteria: ScoreCriterion[];
}
export interface Scoreboard {
  /** Deployment environment: live proofs are only taken, and only count, in a live deployment. */
  environment: ProofEnvironment;
  credited: number;
  total: number;
  /** "X/47", computed by the server from live proofs only. */
  score: string;
  stages: { stage: number; credited: number; total: number }[];
  pars: ScorePar[];
  journeys: ScoreJourney[];
}

export interface CriterionInput {
  /** null adds a criterion; an id edits it while its journey is not frozen. */
  criterion: string | null;
  par: string;
  subcapability: string;
  country: string;
  city: string;
  market: ScoreMarket;
  platform: ScorePlatform;
  modality: string | null;
}
export interface FreezeInput {
  country: string;
  city: string;
  market: ScoreMarket;
  reference: string;
}
export interface AcceptanceInput {
  par: string;
  gitSha: string;
  testRef: string;
  platform: ScorePlatform;
  observed: string;
}
export interface ProofInput {
  criterion: string;
  environment: ProofEnvironment;
  responsibleRole: string;
  documentRef: string;
  provedOn: string;
  documentSha256: string | null;
}
export interface AvailabilityInput {
  criterion: string;
  authorizedFrom: string;
  authorizedUntil: string;
  supportHours: string;
  firstRealTripOn: string | null;
}

export const o17Scoreboard = {
  read: async () => unwrap<Scoreboard>(await db().rpc('admin_o17_scoreboard')),
  prepareFirstWindow: async (market: ScoreMarket, platform: ScorePlatform, key: string) =>
    unwrap<{ added: number; existing: number }>(
      await db().rpc('admin_o17_prepare_first_window', {
        p_key: key, p_market: market, p_platform: platform, p_capabilities: firstWindowCapabilities(market),
      }),
    ),
  saveCriterion: async (input: CriterionInput, key: string) =>
    unwrap<ScoreCriterion>(
      await db().rpc('admin_o17_save_criterion', {
        p_key: key,
        p_criterion: nullable(input.criterion)!,
        p_par: input.par,
        p_subcapability: input.subcapability,
        p_country: input.country,
        p_city: input.city,
        p_market: input.market,
        p_platform: input.platform,
        p_modality: nullable(input.modality)!,
      }),
    ),
  removeCriterion: async (criterion: string, key: string) =>
    unwrap<{ id: string; removed: true }>(
      await db().rpc('admin_o17_remove_criterion', { p_key: key, p_criterion: criterion }),
    ),
  freeze: async (input: FreezeInput, key: string) =>
    unwrap<ScoreFreeze>(
      await db().rpc('admin_o17_freeze_criteria', {
        p_key: key,
        p_country: input.country,
        p_city: input.city,
        p_market: input.market,
        p_reference: input.reference,
      }),
    ),
  exclude: async (criterion: string, reason: string, key: string) =>
    unwrap<ScoreCriterion>(
      await db().rpc('admin_o17_exclude_criterion', { p_key: key, p_criterion: criterion, p_reason: reason }),
    ),
  recordAcceptance: async (input: AcceptanceInput, key: string) =>
    unwrap<ScoreAcceptance>(
      await db().rpc('admin_o17_record_acceptance', {
        p_key: key,
        p_par: input.par,
        p_git_sha: input.gitSha,
        p_test_ref: input.testRef,
        p_platform: input.platform,
        p_observed: input.observed,
      }),
    ),
  recordProof: async (input: ProofInput, key: string) =>
    unwrap<ScoreProof>(
      await db().rpc('admin_o17_record_proof', {
        p_key: key,
        p_criterion: input.criterion,
        p_environment: input.environment,
        p_responsible_role: input.responsibleRole,
        p_document_ref: input.documentRef,
        p_proved_on: input.provedOn,
        p_document_sha256: nullable(input.documentSha256)!,
      }),
    ),
  recordAvailability: async (input: AvailabilityInput, key: string) =>
    unwrap<ScoreAvailability>(
      await db().rpc('admin_o17_record_availability', {
        p_key: key,
        p_criterion: input.criterion,
        p_authorized_from: input.authorizedFrom,
        p_authorized_until: input.authorizedUntil,
        p_support_hours: input.supportHours,
        p_first_real_trip_on: nullable(input.firstRealTripOn)!,
      }),
    ),
};
