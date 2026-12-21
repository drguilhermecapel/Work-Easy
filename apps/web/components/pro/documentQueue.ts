import type { VerificationStep } from '../../catalog/types';
import type { ProviderStatus } from '../../services/types';
import type { DocumentPart, VerificationPlan } from '../../services/verificationPlan';

/** One file the person still has to send. */
export interface DocumentTarget {
  id: string;
  step: VerificationStep;
  part?: DocumentPart;
  rejected: boolean;
  reason: string | null;
  /** The certificate was sent, but its consent was withdrawn: it will be removed. */
  withdrawn: boolean;
}

/**
 * The files to send now, one at a time (plan QT-04), from the server's plan: a draft is asked only for what lets it be
 * sent; after that comes what the occupation needs. The payout step is never a file here. `total` counts what was
 * asked in this stage, sent or not, for "Passo 1 de 2". A certificate whose consent was withdrawn counts as not sent:
 * the plan still shows it until the daily removal.
 */
export const documentQueue = (plan: VerificationPlan, status: ProviderStatus, consentWithdrawn = false): { targets: DocumentTarget[]; total: number } => {
  const asked = plan.steps
    .filter(item => item.stage !== 'repasse' && (status !== 'draft' || item.stage === 'entrada'))
    .flatMap(item =>
      item.parts.length > 0
        ? item.parts.map(part => ({ step: item.step, part: part.part as DocumentPart | undefined, state: part.state, reason: part.rejection_reason }))
        : [{ step: item.step, part: undefined, state: item.state, reason: item.rejection_reason }],
    );
  return {
    total: asked.length,
    targets: asked
      .map(item => ({ ...item, withdrawn: consentWithdrawn && item.step === 'antecedentes' && item.state !== 'missing' }))
      .filter(item => item.state === 'missing' || item.state === 'rejected' || item.withdrawn)
      .map(({ state, ...item }) => ({ ...item, id: item.part ? `${item.step}-${item.part}` : item.step, rejected: state === 'rejected' })),
  };
};
