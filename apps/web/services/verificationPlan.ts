import type { VerificationStep } from '../catalog/types';
import { db } from './client';

// The verification plan of a provider (plan QT-03): which step is asked for when, and where each one stands. The
// database decides (public.provider_verification_plan); the provider's screens and the administration only read it.

/** entrada: to send the registration; aprovacao: before the occupation is approved; repasse: before the first payout. */
export type VerificationStage = 'entrada' | 'aprovacao' | 'repasse';
export type PlanState = 'missing' | 'submitted' | 'accepted' | 'rejected';
export type DocumentPart = 'documento' | 'selfie';

export interface PlanStep {
  step: VerificationStep;
  stage: VerificationStage;
  state: PlanState;
  rejection_reason: string | null;
  /** Occupations that ask for the step, by slug. */
  occupations: string[];
  /** Only for documento_selfie: the photo document and the selfie, each with its state. */
  parts: { part: DocumentPart; state: PlanState; rejection_reason: string | null }[];
}

export interface VerificationPlan {
  /** Whether the steps are asked for by stage; false = every step is needed to send the registration. */
  progressive: boolean;
  steps: PlanStep[];
}

const isPlan = (value: unknown): value is VerificationPlan =>
  !!value && typeof value === 'object' && Array.isArray((value as VerificationPlan).steps);

/**
 * The plan of the caller or, for an administrator, of `providerId`. null when it could not be read: the screens then
 * follow the policy as before, which asks for every document, and the database still decides.
 */
export const getVerificationPlan = async (providerId: string): Promise<VerificationPlan | null> => {
  try {
    const { data, error } = await db().rpc('provider_verification_plan', { p_provider: providerId });
    return !error && isPlan(data) ? data : null;
  } catch {
    return null;
  }
};
