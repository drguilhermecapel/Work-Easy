import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computePendencies, summarizeSteps } from '../../components/pro/pendencies';
import type { ProviderRow } from '../../services/types';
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

const provider = (status: ProviderRow['status']): ProviderRow => ({
  id: 'prov-1',
  display_name: 'Ana',
  slug: 'ana',
  bio: null,
  avatar_path: null,
  status,
  plan: 'free',
  base_neighborhood_id: null,
  accepts_platform_requests: true,
  created_at: '2026-10-01T00:00:00Z',
});

const policy = {
  slug: 'diarista',
  verification: ['documento_selfie', 'cadastro_fiscal', 'antecedentes'] as VerificationStep[],
} as never;
const occupation = { occupation_slug: 'diarista', is_primary: true, registry_number: null, registry_uf: null, registry_status: 'not_required' as const, approved: true };

const pendencies = (status: ProviderRow['status'], current: VerificationPlan | null, approved = true) =>
  computePendencies({
    provider: provider(status),
    occupations: [{ ...occupation, approved }],
    policies: { diarista: policy },
    documents: [],
    plan: current,
    neighborhoodCount: 1,
    services: [{ active: true }],
    availabilityCount: 1,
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

describe('what is still missing, by stage', () => {
  it('asks a draft only for the document and the selfie', () => {
    const list = pendencies('draft', plan('missing', 'missing', 'missing'));
    expect(list.map(item => item.id)).toEqual(['documents-missing']);
    expect(list[0].text).toContain('selfie');
    expect(list[0].text).not.toContain('antecedentes');
  });

  it('lets the draft be sent with the rest still missing', () => {
    expect(pendencies('draft', plan('submitted', 'missing', 'missing')).map(item => item.id)).toEqual(['submit']);
  });

  it('asks for the documents of the occupation after it is sent', () => {
    const list = pendencies('pending_review', plan('submitted', 'missing', 'missing'));
    expect(list.map(item => item.id)).toEqual(['documents-occupation']);
    expect(list[0].text).toContain('antecedentes');
    expect(list[0].text).not.toContain('CNPJ');
  });

  it('keeps asking an approved provider, and adds the receiving account', () => {
    expect(pendencies('approved', plan('accepted', 'missing', 'missing')).map(item => [item.id, item.to])).toEqual([
      ['documents-occupation', '/pro/cadastro'],
      ['payout', '/pro/recebimentos'],
    ]);
    expect(pendencies('approved', plan('accepted', 'accepted', 'accepted'))).toEqual([]);
  });

  it('says the occupation is under review, without offering a receiving account the server would refuse', () => {
    expect(pendencies('approved', plan('accepted', 'submitted', 'missing'), false).map(item => item.id)).toEqual(['occupation-review']);
    expect(pendencies('approved', plan('accepted', 'missing', 'missing'), false).map(item => item.id)).toEqual(['documents-occupation']);
  });

  it('names the half that is missing or refused', () => {
    const current = plan('missing', 'missing', 'missing');
    current.steps[0].parts = [
      { part: 'documento', state: 'submitted', rejection_reason: null },
      { part: 'selfie', state: 'missing', rejection_reason: null },
    ];
    expect(pendencies('draft', current)[0].text).toBe('Envie os documentos: Selfie.');
    current.steps[0] = { ...current.steps[0], state: 'rejected', rejection_reason: 'Rosto coberto' };
    current.steps[0].parts[1].state = 'rejected';
    expect(pendencies('draft', current)[0].text).toBe('Documento recusado (Selfie): Rosto coberto. Envie outro.');
  });

  it('still counts the halves when the switch goes off in the middle', () => {
    const file = (part: string | null) => ({
      id: `d-${part}`, step: 'documento_selfie' as const, storage_path: 'p', status: 'submitted' as const,
      rejection_reason: null, expires_at: null, created_at: '2026-10-02T00:00:00Z', part,
    });
    expect(summarizeSteps(['documento_selfie'], [file('documento')])[0].state).toBe('missing');
    expect(summarizeSteps(['documento_selfie'], [file('documento'), file('selfie')])[0].state).toBe('submitted');
    expect(summarizeSteps(['documento_selfie'], [file('documento'), file(null)])[0].state).toBe('submitted');
  });

  it('follows the policy when the switch is off or the plan is missing', () => {
    const off = { ...plan('missing', 'missing', 'missing'), progressive: false };
    for (const current of [off, null]) {
      const list = pendencies('draft', current);
      expect(list.map(item => item.id)).toEqual(['documents-missing']);
      expect(list[0].text).toContain('CNPJ');
      expect(list[0].text).toContain('antecedentes');
    }
  });
});
