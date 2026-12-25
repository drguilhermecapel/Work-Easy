import type { VerificationStep } from '../../catalog/types';
import type { ProviderStatus } from '../../services/types';
import type { DocumentPart, PlanState, VerificationPlan } from '../../services/verificationPlan';

/** One file the registration asks for. */
export interface DocumentTarget {
  id: string;
  step: VerificationStep;
  part?: DocumentPart;
  state: PlanState;
  rejected: boolean;
  reason: string | null;
  /** The certificate was sent, but its consent was withdrawn: it will be removed. */
  withdrawn: boolean;
}

/**
 * The files asked for now, sent or not, from the server's plan: a draft is asked only for what lets it be sent; after
 * that comes what the occupation needs. The payout step is never a file here.
 */
export const askedDocuments = (plan: VerificationPlan, status: ProviderStatus, consentWithdrawn = false): DocumentTarget[] =>
  plan.steps
    .filter(item => item.stage !== 'repasse' && (status !== 'draft' || item.stage === 'entrada'))
    .flatMap(item =>
      item.parts.length > 0
        ? item.parts.map(part => ({ step: item.step, part: part.part as DocumentPart | undefined, state: part.state, reason: part.rejection_reason }))
        : [{ step: item.step, part: undefined, state: item.state, reason: item.rejection_reason }],
    )
    .map(item => ({
      ...item,
      id: item.part ? `${item.step}-${item.part}` : item.step,
      rejected: item.state === 'rejected',
      withdrawn: consentWithdrawn && item.step === 'antecedentes' && item.state !== 'missing',
    }));

/**
 * Still to send. A certificate whose consent was withdrawn counts as not sent: the plan still shows it until the
 * daily removal.
 */
export const isToSend = (item: DocumentTarget): boolean => item.state === 'missing' || item.rejected || item.withdrawn;

/** The files still to send, one at a time (plan QT-04). `total` counts what was asked in this stage, sent or not, for "Passo 1 de 2". */
export const documentQueue = (plan: VerificationPlan, status: ProviderStatus, consentWithdrawn = false): { targets: DocumentTarget[]; total: number } => {
  const asked = askedDocuments(plan, status, consentWithdrawn);
  return { total: asked.length, targets: asked.filter(isToSend) };
};
