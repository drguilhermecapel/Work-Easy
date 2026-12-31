import { describe, expect, it } from 'vitest';
import { nextStep, startStep, type NextStepInput } from '../../components/pro/nextStep';
import { documentos } from '../../copy/trabalho/documentos';
import type { VerificationPlan } from '../../services/verificationPlan';
import { verificationPlanOf } from './fake';

// Plan QT-07: one step, with one button, for every state of the registration.

type Doc = { step: string; part?: string; status: string; rejection_reason?: string };
const FACE: Doc[] = [
  { step: 'documento_selfie', part: 'documento', status: 'accepted' },
  { step: 'documento_selfie', part: 'selfie', status: 'accepted' },
];
const CERTIFICATE: Doc = { step: 'antecedentes', status: 'accepted' };
const planOf = (documents: Doc[], steps = ['documento_selfie', 'antecedentes', 'cadastro_fiscal']) =>
  verificationPlanOf(steps, documents as never, true) as unknown as VerificationPlan;
const occupation = (extra: object = {}) => ({ occupation_slug: 'diarista', approved: true, registry_status: 'not_required' as const, ...extra });

const ready: NextStepInput = {
  provider: { status: 'approved' },
  plan: planOf([...FACE, CERTIFICATE]),
  consentWithdrawn: false,
  occupations: [occupation()],
  hasPlace: true,
  availabilityCount: 1,
  services: [{ active: true }],
  bookings: [],
  canReceive: false,
  acceptsRequests: true,
  openRequests: 0,
};
const step = (changes: Partial<NextStepInput>) => nextStep({ ...ready, ...changes });
const draft = { provider: { status: 'draft' as const }, occupations: [occupation({ approved: false })] };
const review = { ...draft, provider: { status: 'pending_review' as const } };
const unreleased = { occupations: [occupation({ approved: false })] };
const platform = (status: 'requested' | 'accepted' | 'paid', origin: 'platform' | 'own' = 'platform', price_cents = 15000) => ({ status, origin, price_cents });
const returned = planOf([{ ...FACE[0], status: 'rejected', rejection_reason: 'Foto escura.' }, FACE[1], CERTIFICATE]);

const CASES: Array<[string, Partial<NextStepInput>, string, string]> = [
  ['draft without photos', { ...draft, plan: planOf([]) }, 'documento-documento_selfie-documento', '/pro/cadastro'],
  ['draft without the selfie', { ...draft, plan: planOf(FACE.slice(0, 1)) }, 'documento-documento_selfie-selfie', '/pro/cadastro'],
  ['draft with the photos and no neighborhood', { ...draft, plan: planOf(FACE), hasPlace: false }, 'bairros', '/pro/cadastro?parte=bairros'],
  ['draft with everything', { ...draft, plan: planOf(FACE) }, 'enviar', '/pro/cadastro'],
  ['in review without the certificate', { ...review, plan: planOf(FACE) }, 'documento-antecedentes', '/pro/cadastro'],
  ['in review with a returned photo', { ...review, plan: returned }, 'documento-documento_selfie-documento', '/pro/cadastro'],
  ['in review, nothing to send, no hours', { ...review, availabilityCount: 0 }, 'analise', '/pro/agenda#horarios'],
  ['in review, nothing to send, no price', { ...review, services: [{ active: false }] }, 'analise', '/pro/servicos'],
  ['in review, nothing at all to do', review, 'analise', '/pro/cadastro'],
  ['in review with a refused registry', { ...review, occupations: [occupation({ approved: false, registry_status: 'rejected' })] }, 'registro', '/pro/cadastro?parte=registro'],
  ['approved, occupation not released, certificate missing', { ...unreleased, plan: planOf(FACE) }, 'documento-antecedentes', '/pro/cadastro'],
  ['approved, occupation waiting for the team', unreleased, 'liberacao', '/pro/cadastro'],
  ['approved, consent of the certificate withdrawn', { ...unreleased, consentWithdrawn: true }, 'documento-antecedentes', '/pro/cadastro'],
  ['a client waits for an answer', { bookings: [platform('requested')], availabilityCount: 0, openRequests: 2 }, 'responder', '/pro/pedidos'],
  ['a booked service nobody can pay', { bookings: [platform('accepted')], openRequests: 2 }, 'receber', '/pro/ganhos#recebimento'],
  ['a booked service, the data to receive in analysis', { bookings: [platform('accepted')], inAnalysis: true }, 'recebimento', '/pro/agenda'],
  ['data in analysis, requests come first', { bookings: [platform('accepted')], inAnalysis: true, openRequests: 2 }, 'pedidos', '/pro/pedidos'],
  ['data in analysis, no price', { bookings: [platform('accepted')], inAnalysis: true, services: [] }, 'preco', '/pro/servicos'],
  ['data in analysis, nothing booked', { inAnalysis: true }, 'pronto', '/pro/pedidos'],
  ['a booked service with nothing to pay', { bookings: [platform('accepted', 'platform', 0)] }, 'pronto', '/pro/pedidos'],
  ['a booked service, receiving set up', { bookings: [platform('accepted')], canReceive: true }, 'pronto', '/pro/pedidos'],
  ['a booking of the own agenda asks nothing', { bookings: [platform('requested', 'own'), platform('accepted', 'own')] }, 'pronto', '/pro/pedidos'],
  ['working, a returned photo and requests', { plan: returned, openRequests: 2 }, 'documento-documento_selfie-documento', '/pro/cadastro'],
  ['working, no neighborhood', { hasPlace: false }, 'bairros', '/pro/cadastro?parte=bairros'],
  ['working, requests before the hours and the price', { availabilityCount: 0, services: [], openRequests: 1 }, 'pedidos', '/pro/pedidos'],
  ['working, no hours', { availabilityCount: 0, services: [] }, 'horarios', '/pro/agenda#horarios'],
  ['working, no price', { services: [] }, 'preco', '/pro/servicos'],
  ['working, everything done, with requests', { openRequests: 2 }, 'pedidos', '/pro/pedidos'],
  ['working, everything done', {}, 'pronto', '/pro/pedidos'],
  ['working, new requests turned off by the person', { acceptsRequests: false }, 'desligado', '/pro/pedidos'],
  ['suspended', { provider: { status: 'suspended' }, bookings: [platform('requested')], plan: planOf([]) }, 'suspenso', 'ajuda'],
];

describe('next step', () => {
  it.each(CASES)('%s', (_name, changes, id, to) => {
    const found = step(changes);
    expect(found).toMatchObject({ id, to });
    expect(found.title).not.toBe('');
    expect(found.text).not.toBe('');
    expect(found.button).not.toBe('');
  });

  it('starts by the registration', () => {
    expect(startStep).toMatchObject({ id: 'comecar', to: '/pro/cadastro' });
  });

  it('tells why a document came back', () => {
    expect(step({ ...review, plan: returned })).toMatchObject({ reason: 'Foto escura.', button: 'Enviar de novo' });
    // Also for who already works: the team asked for it
    expect(step({ plan: returned, availabilityCount: 0 }).reason).toBe('Foto escura.');
  });

  it('calls each document by the name of the screen that asks for it', () => {
    expect(step({ ...review, plan: planOf(FACE) }).title).toBe(`Envie: ${documentos.nomes.antecedentes}`);
    const refused = planOf([...FACE, { ...CERTIFICATE, status: 'rejected' }]);
    expect(step({ ...review, plan: refused }).title).toBe(`Envie de novo: ${documentos.nomes.antecedentes}`);
  });

  it('never asks where to receive before the approval nor before a booked service', () => {
    for (const [, changes, id] of CASES) if (id !== 'receber') expect(step(changes).to).not.toBe('/pro/ganhos#recebimento');
    expect(step({ ...review, bookings: [platform('accepted')] }).id).not.toBe('receber');
  });

  it('lets who already works prepare first, then asks for the document of the other occupation, by name', () => {
    const plan = planOf(FACE);
    plan.steps.find(item => item.step === 'antecedentes')!.occupations = ['passadeira'];
    const two = { plan, occupations: [occupation(), occupation({ occupation_slug: 'passadeira', approved: false })] };
    expect(step({ ...two, availabilityCount: 0 }).id).toBe('horarios');
    expect(step(two)).toMatchObject({ id: 'documento-antecedentes', text: expect.stringContaining('Passadeira') });
  });

  it('says how many requests wait', () => {
    expect(step({ openRequests: 1 }).title).toBe('1 pedido espera o seu preço');
    expect(step({ openRequests: 2 }).title).toBe('2 pedidos esperam o seu preço');
    expect(step({}).text).toBe('Nenhum pedido novo agora. Quando chegar, ele aparece aqui.');
    expect(step({ bookings: [platform('requested'), platform('requested')] }).title).toBe('2 clientes esperam a sua resposta');
  });

  it('asks who waits for the team to come back, and never sends to the requests before the approval', () => {
    const waiting = step(review);
    expect(waiting).toMatchObject({ title: 'O seu cadastro está em análise', text: 'Volte aqui para ver a resposta.' });
    // With something useful to do, the button is about that, and the way to the answer is still said
    expect(step({ ...review, availabilityCount: 0 })).toMatchObject({ text: 'Volte aqui para ver a resposta. Enquanto espera, diga quando você pode atender.', button: 'Escolher os horários' });
    for (const [, changes] of CASES) if (changes.provider && changes.provider.status !== 'approved') expect(step(changes).to).not.toBe('/pro/pedidos');
  });
});
