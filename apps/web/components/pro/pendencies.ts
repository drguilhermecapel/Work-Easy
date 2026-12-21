import { findOccupation } from '../../catalog';
import { DOCUMENT_PART_LABELS, VERIFICATION_LABELS } from '../../catalog/labels';
import type { VerificationStep } from '../../catalog/types';
import type { PolicyView, ProviderDocumentRow, ProviderOccupationRow } from '../../services/providers';
import type { ServiceRow } from '../../services/proServices';
import type { ProviderRow } from '../../services/types';
import type { PlanStep, VerificationPlan, VerificationStage } from '../../services/verificationPlan';
import { verificacao } from '../../copy/trabalho/verificacao';

/** Verification steps the policies of the provider's occupations ask for, without repeats, in policy order. */
export const requiredSteps = (
  occupations: Pick<ProviderOccupationRow, 'occupation_slug'>[],
  policies: Record<string, PolicyView | undefined>,
): VerificationStep[] => {
  const steps: VerificationStep[] = [];
  for (const { occupation_slug } of occupations) {
    for (const step of policies[occupation_slug]?.verification ?? []) if (!steps.includes(step)) steps.push(step);
  }
  return steps;
};

export type StepState = 'missing' | 'submitted' | 'accepted' | 'rejected';

export interface StepSummary {
  step: VerificationStep;
  state: StepState;
  /** Newest document of the step, if any. */
  latest: ProviderDocumentRow | null;
  /** Why the newest rejected document was refused. */
  rejectionReason: string | null;
}

const RANK: Record<StepState, number> = { accepted: 3, submitted: 2, rejected: 1, missing: 0 };

/**
 * State of each required step: accepted beats submitted beats rejected, because the
 * database counts a step as done with a submitted or accepted document. When the photo document
 * came in halves (QT-03), both have to be there, whatever the switch says now.
 */
export const summarizeSteps = (steps: VerificationStep[], documents: ProviderDocumentRow[]): StepSummary[] =>
  steps.map(step => {
    const own = documents.filter(doc => doc.step === step);
    const best = (docs: ProviderDocumentRow[]) =>
      docs.reduce<StepState>((state, doc) => (RANK[doc.status] > RANK[state] ? doc.status : state), 'missing');
    const halves = ['documento', 'selfie'].map(part => best(own.filter(doc => !doc.part || doc.part === part)));
    const state = own.some(doc => doc.part)
      ? (['rejected', 'missing', 'submitted', 'accepted'] as const).find(item => halves.includes(item)) ?? 'missing'
      : best(own);
    const rejected = own.find(doc => doc.status === 'rejected') ?? null;
    return {
      step,
      state,
      latest: own[0] ?? null,
      rejectionReason: state === 'rejected' ? (rejected?.rejection_reason ?? null) : null,
    };
  });

/**
 * The provider may remove one of its documents only while the registration is a draft and nobody
 * has reviewed the document yet. The database refuses the delete in any other case, so the screen
 * offers the button only here.
 */
export const canRemoveDocument = (provider: Pick<ProviderRow, 'status'>, document: Pick<ProviderDocumentRow, 'status'>): boolean =>
  provider.status === 'draft' && document.status === 'submitted';

export interface Pendency {
  id: string;
  text: string;
  to: string;
}

export interface PendencyInput {
  provider: ProviderRow;
  occupations: ProviderOccupationRow[];
  policies: Record<string, PolicyView | undefined>;
  documents: ProviderDocumentRow[];
  /** The server's plan (QT-03). It only changes the list when the documents are asked for by stage. */
  plan?: VerificationPlan | null;
  neighborhoodCount: number;
  services: Pick<ServiceRow, 'active'>[];
  availabilityCount: number;
}

/** The name of a step or, when only one half of it is in that state, the name of the half. */
export const stepLabel = (item: Pick<PlanStep, 'step' | 'state'> & { parts?: PlanStep['parts'] }): string => {
  const halves = (item.parts ?? []).filter(part => part.state === item.state);
  return halves.length === 1 ? DOCUMENT_PART_LABELS[halves[0].part] : VERIFICATION_LABELS[item.step];
};

/** Whether the provider can already charge: approved, with an occupation approved (the server asks for both). */
export const canActivatePayout = (
  provider: Pick<ProviderRow, 'status'>,
  occupations: Pick<ProviderOccupationRow, 'approved' | 'registry_status'>[],
): boolean => provider.status === 'approved' && occupations.some(o => o.approved && o.registry_status !== 'rejected');

const stepLabels = (summaries: Asked[]): string => summaries.map(stepLabel).join('; ');

interface Asked {
  step: VerificationStep;
  state: StepState;
  rejectionReason: string | null;
  stage: VerificationStage;
  parts?: PlanStep['parts'];
}

/** What is still missing in the registration, each item with the screen that fixes it. */
export const computePendencies = (input: PendencyInput): Pendency[] => {
  const { provider, occupations, policies, documents, neighborhoodCount, services, availabilityCount } = input;
  const list: Pendency[] = [];
  const byStage = input.plan?.progressive ? input.plan : null;
  const asked: Asked[] = byStage
    ? byStage.steps.map(item => ({ ...item, rejectionReason: item.rejection_reason }))
    : summarizeSteps(requiredSteps(occupations, policies), documents).map(item => ({ ...item, stage: 'entrada' }));
  // A draft is asked only for what lets it be sent; the documents of the occupation come next
  const wanted = (state: StepState, stage: VerificationStage) => asked.filter(item => item.state === state && item.stage === stage);
  const missing = wanted('missing', 'entrada');
  const later = provider.status === 'draft' ? [] : wanted('missing', 'aprovacao');
  const rejected = [...wanted('rejected', 'entrada'), ...(provider.status === 'draft' ? [] : wanted('rejected', 'aprovacao'))];

  if (provider.status === 'suspended') {
    list.push({ id: 'suspended', text: 'Seu cadastro está suspenso. Fale com o suporte do WorkEasy.', to: '/pro/cadastro' });
  }
  for (const occupation of occupations.filter(o => o.registry_status === 'rejected')) {
    const name = findOccupation(occupation.occupation_slug)?.name ?? occupation.occupation_slug;
    list.push({ id: `registry-${occupation.occupation_slug}`, text: `O registro profissional de ${name} foi recusado. Confira o número e a UF.`, to: '/pro/cadastro' });
  }
  if (provider.status === 'draft' || provider.status === 'pending_review' || (byStage && provider.status === 'approved')) {
    if (missing.length > 0) list.push({ id: 'documents-missing', text: verificacao.faltaEntrada(stepLabels(missing)), to: '/pro/cadastro' });
    if (later.length > 0) list.push({ id: 'documents-occupation', text: verificacao.faltaAprovacao(stepLabels(later)), to: '/pro/cadastro' });
    for (const item of rejected) {
      list.push({
        id: `document-${item.step}`,
        text: `Documento recusado (${stepLabel(item)})${item.rejectionReason ? `: ${item.rejectionReason}` : ''}. Envie outro.`,
        to: '/pro/cadastro',
      });
    }
  }
  if (byStage && provider.status === 'approved' && missing.length + later.length + rejected.length === 0
    && occupations.some(o => o.registry_status !== 'rejected') && !occupations.some(o => o.approved)) {
    list.push({ id: 'occupation-review', text: verificacao.ocupacaoEmAnalise, to: '/pro/cadastro' });
  }
  if (canActivatePayout(provider, occupations) && wanted('missing', 'repasse').length > 0) {
    list.push({ id: 'payout', text: verificacao.faltaRepasse, to: '/pro/recebimentos' });
  }
  if (neighborhoodCount === 0) {
    list.push({ id: 'neighborhoods', text: 'Escolha os bairros em que você atende. Sem isso você não recebe pedidos.', to: '/pro/cadastro' });
  }
  if (provider.status === 'draft' && missing.length === 0 && rejected.length === 0) {
    list.push({ id: 'submit', text: 'Envie o cadastro para análise.', to: '/pro/cadastro' });
  }
  if (!services.some(service => service.active)) {
    list.push({ id: 'services', text: 'Cadastre ao menos um serviço com preço.', to: '/pro/servicos' });
  }
  if (availabilityCount === 0) {
    list.push({ id: 'availability', text: 'Defina os dias e horários em que você atende.', to: '/pro/agenda' });
  }
  return list;
};
