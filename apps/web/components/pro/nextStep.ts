import { findOccupation } from '../../catalog';
import { DOCUMENT_PART_LABELS } from '../../catalog/labels';
import { documentos } from '../../copy/trabalho/documentos';
import { inicio } from '../../copy/trabalho/inicio';
import type { BookingView } from '../../services/proAgenda';
import type { ServiceRow } from '../../services/proServices';
import type { ProviderOccupationRow } from '../../services/providers';
import type { ProviderRow } from '../../services/types';
import type { VerificationPlan } from '../../services/verificationPlan';
import { documentQueue, type DocumentTarget } from './documentQueue';
import { waitsForPayment } from './paymentGate';
import { RECEIVING } from './receivingAccount';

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
const REQUESTS = '/pro/pedidos';

export interface NextStepInput {
  provider: Pick<ProviderRow, 'status'>;
  plan: VerificationPlan;
  /** The consent of the certificate was withdrawn. */
  consentWithdrawn: boolean;
  occupations: Pick<ProviderOccupationRow, 'occupation_slug' | 'approved' | 'registry_status'>[];
  /** The person said where they are. */
  hasPlace: boolean;
  availabilityCount: number;
  services: Pick<ServiceRow, 'active'>[];
  bookings: Pick<BookingView, 'status' | 'origin' | 'price_cents'>[];
  /** Whether the client can already pay: the receiving account works. */
  canReceive: boolean;
  /** The data to receive went in and waits for the approval. */
  inAnalysis?: boolean;
  /** The person's own switch for new requests. */
  acceptsRequests: boolean;
  /** Requests of the area that still take a price of this person. */
  openRequests: number;
}

const t = inicio.passos;
const nameOf = (slug: string) => findOccupation(slug)?.name ?? slug;

export const startStep: NextStep = { id: 'comecar', title: t.comecar.titulo, text: t.comecar.texto, button: t.comecar.botao, to: REGISTRATION };

const documentStep = (target: DocumentTarget): NextStep => {
  const label = target.part ? DOCUMENT_PART_LABELS[target.part] : documentos.nomes[target.step];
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
    if (waiting > 0) return { id: 'responder', title: t.responder.titulo(waiting), text: t.responder.texto, button: t.responder.botao, to: REQUESTS };
    if (!input.canReceive && !input.inAnalysis && live.some(item => waitsForPayment(item))) {
      return { id: 'receber', title: t.receber.titulo, text: t.receber.texto, button: t.receber.botao, to: RECEIVING };
    }
  }

  const { targets } = documentQueue(input.plan, status, input.consentWithdrawn);
  // The screen of the documents opens the first one of the plan: the card has to name the same
  const [target] = targets;
  const refused = occupations.find(item => item.registry_status === 'rejected');
  // Who can already work is only stopped by what the team returned, not by a document of another occupation still to send
  if (target && (!working || target.rejected)) return documentStep(target);
  if (refused && !working) {
    return { id: 'registro', title: t.registro.titulo, text: t.registro.texto(nameOf(refused.occupation_slug)), button: t.registro.botao, to: `${REGISTRATION}?parte=registro` };
  }
  if (!input.hasPlace) {
    return { id: 'bairros', title: t.bairros.titulo, text: t.bairros.texto, button: t.bairros.botao, to: `${REGISTRATION}?parte=bairros` };
  }
  if (status === 'draft') {
    return { id: 'enviar', title: t.enviarCadastro.titulo, text: t.enviarCadastro.texto, button: t.enviarCadastro.botao, to: REGISTRATION };
  }
  // A request does not wait, and to answer it nobody needs hours nor a price on the page
  if (working && input.openRequests > 0) {
    return { id: 'pedidos', title: inicio.esperam(input.openRequests), text: t.pedidos.texto, button: inicio.verPedidos, to: REQUESTS };
  }

  const setUp =
    input.availabilityCount === 0
      ? { id: 'horarios' as const, to: '/pro/agenda#horarios' }
      : !input.services.some(item => item.active)
        ? { id: 'preco' as const, to: '/pro/servicos' }
        : null;
  if (!working) {
    // Waiting for the team, with something useful to do meanwhile
    const id = status === 'pending_review' ? 'analise' : 'liberacao';
    const { titulo: title, texto, botao } = t[id];
    return setUp
      ? { id, title, text: `${texto} ${t.enquanto[setUp.id]}`, button: t[setUp.id].botao, to: setUp.to }
      : { id, title, text: texto, button: botao, to: REGISTRATION };
  }
  if (setUp) return { id: setUp.id, title: t[setUp.id].titulo, text: t[setUp.id].texto, button: t[setUp.id].botao, to: setUp.to };
  if (target) {
    const step = documentStep(target);
    const asking = input.plan.steps.find(item => item.step === target.step)?.occupations ?? [];
    const names = occupations.filter(item => !item.approved && asking.includes(item.occupation_slug)).map(item => nameOf(item.occupation_slug));
    return target.withdrawn || names.length === 0 ? step : { ...step, text: t.enviarOutra(names.join(', ')) };
  }
  if (refused) {
    return { id: 'registro', title: t.registro.titulo, text: t.registro.texto(nameOf(refused.occupation_slug)), button: t.registro.botao, to: `${REGISTRATION}?parte=registro` };
  }
  // Nothing to do, and still not "everything is ready": the client of a booked job cannot pay yet
  if (input.inAnalysis && live.some(item => waitsForPayment(item))) {
    return { id: 'recebimento', title: t.receber.titulo, text: t.receber.emAnalise, button: inicio.verAgenda, to: '/pro/agenda' };
  }
  const id = input.acceptsRequests ? 'pronto' : 'desligado';
  return { id, title: t[id].titulo, text: t[id].texto, button: inicio.verPedidos, to: REQUESTS };
};
