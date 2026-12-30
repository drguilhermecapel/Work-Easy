import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanState, PlanStep, VerificationPlan, VerificationStage } from '../../services/verificationPlan';
import type { VerificationStep } from '../../catalog/types';

const rpc = vi.fn();
vi.mock('../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/client')>()),
  db: () => ({ rpc }),
}));
const { getVerificationPlan } = await import('../../services/verificationPlan');

const step = (name: VerificationStep, stage: VerificationStage, state: PlanState, reason: string | null = null): PlanStep => ({
  step: name,
  stage,
  state,
  rejection_reason: reason,
  occupations: ['diarista'],
  parts: [],
});

const plan = (id: PlanState, background: PlanState, payout: PlanState): VerificationPlan => ({
  progressive: true,
  steps: [step('documento_selfie', 'entrada', id), step('antecedentes', 'aprovacao', background), step('cadastro_fiscal', 'repasse', payout)],
});

describe('reading the plan', () => {
  beforeEach(() => rpc.mockReset());

  it('asks the server for the plan of the provider', async () => {
    rpc.mockResolvedValue({ data: plan('missing', 'missing', 'missing'), error: null });
    expect((await getVerificationPlan('prov-1'))?.progressive).toBe(true);
    expect(rpc).toHaveBeenCalledWith('provider_verification_plan', { p_provider: 'prov-1' });
  });

  it('answers null when it cannot be read, so the screens follow the policy', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'not_allowed' } });
    expect(await getVerificationPlan('prov-1')).toBeNull();
    rpc.mockRejectedValueOnce(new Error('offline'));
    expect(await getVerificationPlan('prov-1')).toBeNull();
    rpc.mockResolvedValueOnce({ data: 'x', error: null });
    expect(await getVerificationPlan('prov-1')).toBeNull();
  });
});
