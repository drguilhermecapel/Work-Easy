import { findOccupation } from '../../catalog';
import { DOCUMENT_PART_LABELS, VERIFICATION_LABELS } from '../../catalog/labels';
import { inicio } from '../../copy/trabalho/inicio';
import type { BookingView } from '../../services/proAgenda';
import type { ServiceRow } from '../../services/proServices';
import type { ProviderOccupationRow } from '../../services/providers';
import type { ProviderRow } from '../../services/types';
import type { VerificationPlan } from '../../services/verificationPlan';
import { documentQueue, type DocumentTarget } from './documentQueue';

// Plan QT-07: the one thing to do now. Pure, so that every state is tested without a screen.

export interface NextStep {
  id: string;
  title: string;
  text: string;
  /** What the team wrote when it returned a document. */
  reason?: string;
  button: string;
  /** Address of the screen that solves it; `ajuda` is a person. */
  to: string;
}

export const HELP = 'ajuda';
const REGISTRATION = '/pro/cadastro';
const WHOLE_REGISTRATION = '/pro/cadastro?ver=tudo';

export interface NextStepInput {
  provider: Pick<ProviderRow, 'status'>;
  plan: VerificationPlan;
  /** The consent of the certificate was withdrawn. */
  consentWithdrawn: boolean;
  occupations: Pick<ProviderOccupationRow, 'occupation_slug' | 'approved' | 'registry_status'>[];
  neighborhoodCount: number;
  availabilityCount: number;
  services: Pick<ServiceRow, 'active'>[];
  bookings: Pick<BookingView, 'status' | 'origin'>[];
  /** Whether the client can already pay: the receiving account exists. */
  canReceive: boolean;
  openRequests: number;
}

const t = inicio.passos;
const nameOf = (slug: string) => findOccupation(slug)?.name ?? slug;

export const startStep: NextStep = { id: 'comecar', title: t.comecar.titulo, text: t.comecar.texto, button: t.comecar.botao, to: REGISTRATION };

const documentStep = (target: DocumentTarget): NextStep => {
  const label = target.part ? DOCUMENT_PART_LABELS[target.part] : VERIFICATION_LABELS[target.step];
  const base = { id: `documento-${target.id}`, to: REGISTRATION };
  if (target.withdrawn) return { ...base, title: t.autorizacao.titulo, text: t.autorizacao.texto, button: t.autorizacao.botao };
  if (target.rejected) {
    return { ...base, title: t.refazer.titulo(label), text: t.refazer.texto, button: t.refazer.botao, ...(target.reason ? { reason: target.reason } : {}) };
  }
  if (target.part) {
    const photo = t.foto[target.part];
    return { ...base, title: photo.titulo, text: photo.texto, button: photo.botao };
  }
  return { ...base, title: t.enviar.titulo(label), text: t.enviar.texto, button: t.enviar.botao };
};

/** Exactly one step for any state of a registration, by urgency. */
export const nextStep = (input: NextStepInput): NextStep => {
  const { provider, occupations } = input;
  const { status } = provider;
  if (status === 'suspended') return { id: 'suspenso', title: t.suspenso.titulo, text: t.suspenso.texto, button: t.suspenso.botao, to: HELP };

  const working = status === 'approved' && occupations.some(item => item.approved && item.registry_status !== 'rejected');
  const live = input.bookings.filter(item => item.origin === 'platform');
  if (working) {
    // Someone is waiting for this person: it comes before anything about the registration
    const waiting = live.filter(item => item.status === 'requested').length;
    if (waiting > 0) return { id: 'responder', title: t.responder.titulo(waiting), text: t.responder.texto, button: t.responder.botao, to: '/pro/pedidos' };
    if (!input.canReceive && live.some(item => item.status === 'accepted')) {
      return { id: 'receber', title: t.receber.titulo, text: t.receber.texto, button: t.receber.botao, to: '/pro/ganhos#recebimento' };
    }
  }

  const { targets } = documentQueue(input.plan, status, input.consentWithdrawn);
  // The screen of the documents opens the first one of the plan: the card has to name the same
  const [target] = targets;
  const refused = occupations.find(item => item.registry_status === 'rejected');
  // Who can already work is only stopped by what the team returned, not by a document of another occupation still to send
  if (target && (!working || target.rejected)) return documentStep(target);
  // No screen corrects the number of a registry yet: the way out is a person
  if (refused && !working) {
    return { id: 'registro', title: t.registro.titulo, text: t.registro.texto(nameOf(refused.occupation_slug)), button: t.registro.botao, to: HELP };
  }
  if (input.neighborhoodCount === 0) {
    return { id: 'bairros', title: t.bairros.titulo, text: t.bairros.texto, button: t.bairros.botao, to: WHOLE_REGISTRATION };
  }
  if (status === 'draft') {
    return { id: 'enviar', title: t.enviarCadastro.titulo, text: t.enviarCadastro.texto, button: t.enviarCadastro.botao, to: REGISTRATION };
  }

  const setUp =
    input.availabilityCount === 0
      ? { id: 'horarios' as const, to: '/pro/agenda' }
      : !input.services.some(item => item.active)
        ? { id: 'preco' as const, to: '/pro/servicos' }
        : null;
  if (!working) {
    // Waiting for the team, with something useful to do meanwhile
    const wait = status === 'pending_review' ? { id: 'analise' as const, to: REGISTRATION } : { id: 'liberacao' as const, to: WHOLE_REGISTRATION };
    const words = t[wait.id];
    return setUp
      ? { id: wait.id, title: words.titulo, text: t.enquanto[setUp.id], button: t[setUp.id].botao, to: setUp.to }
      : { id: wait.id, title: words.titulo, text: words.texto, button: words.botao, to: wait.to };
  }
  if (setUp) return { id: setUp.id, title: t[setUp.id].titulo, text: t[setUp.id].texto, button: t[setUp.id].botao, to: setUp.to };
  if (target) {
    const step = documentStep(target);
    const asking = input.plan.steps.find(item => item.step === target.step)?.occupations ?? [];
    const names = occupations.filter(item => !item.approved && asking.includes(item.occupation_slug)).map(item => nameOf(item.occupation_slug));
    return target.withdrawn || names.length === 0 ? step : { ...step, text: t.enviarOutra(names.join(', ')) };
  }
  if (refused) {
    return { id: 'registro', title: t.registro.titulo, text: t.registro.texto(nameOf(refused.occupation_slug)), button: t.registro.botao, to: HELP };
  }
  return {
    id: 'pronto',
    title: t.pronto.titulo,
    text: input.openRequests === 0 ? inicio.semPedidos : inicio.esperam(input.openRequests),
    button: t.pronto.botao,
    to: '/pro/pedidos',
  };
};
