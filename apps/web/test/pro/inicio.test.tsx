import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { baseTables, occupationRow, ok, providerRow, signInProvider, verificationPlanOf, type ProFake } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: 'opt_in' } }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { features } = await import('../../config/features');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

// Plan QT-07: /pro answers one question, "what do I do now?". The old panel, with the switch off, is painel.test.tsx.

let provider: (ReturnType<typeof providerRow> & { review_due_at?: string | null }) | null;
let documents: Array<Record<string, unknown>>;
const photo = (part: string, extra: object = {}) => ({ step: 'documento_selfie', part, status: 'accepted', rejection_reason: null, ...extra });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T15:00:00Z') });
  localStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ trabalho: 'opt_in' }));
  provider = providerRow();
  documents = [photo('documento'), photo('selfie')];
  fake.reset();
  signInProvider(fake);
  fake.tables = {
    ...baseTables({ provider: null }),
    providers: () => ok(provider),
    provider_occupations: () => ok([occupationRow('diarista', { approved: provider?.status === 'approved' })]),
    provider_neighborhoods: () => ok([{ neighborhood_id: 'nb-lapa' }]),
    bookings: () => ok([]),
    services: () => ok([{ id: 's1', active: true }]),
    availability: () => ok([{ id: 'a1', weekday: 1, start_time: '09:00:00', end_time: '18:00:00' }]),
    provider_payment_accounts: () => ok(null),
  };
  fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(['documento_selfie'], documents, true));
  fake.rpcs.open_requests_for_me = () => ok([{ id: 'r1', my_proposal_id: null }, { id: 'r2', my_proposal_id: 'p1' }]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The card of the step; the page has no other main button. */
const card = async (title: string) => {
  const heading = await screen.findByRole('heading', { name: title });
  expect(screen.getAllByText('Seu próximo passo')).toHaveLength(1);
  expect(document.querySelectorAll('main .bg-primary.min-h-12, section .bg-primary.min-h-12')).toHaveLength(1);
  return within(heading.closest('section') as HTMLElement);
};

describe('/pro in the new work journey', () => {
  it('invites who has no registration to create one', async () => {
    provider = null;
    renderPro('/pro');
    const step = await card('Crie o seu cadastro');
    expect(step.getByRole('link', { name: 'Começar' })).toHaveAttribute('href', '/pro/cadastro');
    expect(screen.queryByRole('heading', { name: /ainda não é profissional/ })).not.toBeInTheDocument();
  });

  it('shows the expected date to who is in review, and nothing about requests', async () => {
    provider = { ...providerRow({ status: 'pending_review' }), review_due_at: '2026-12-24' };
    renderPro('/pro');
    const step = await card('O seu cadastro está em análise');
    expect(await step.findByText('Previsão de resposta: até quinta, 24/12.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pedidos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Hoje' })).not.toBeInTheDocument();
    expect(fake.rpcCalls.some(call => call.name === 'open_requests_for_me')).toBe(false);
  });

  it('shows why a document came back and where to send it again', async () => {
    provider = providerRow({ status: 'pending_review' });
    documents = [photo('documento'), photo('selfie', { status: 'rejected', rejection_reason: 'Tire outra, de frente.' })];
    renderPro('/pro');
    const step = await card('Envie de novo: Selfie');
    expect(step.getByText('O que a equipe pediu: Tire outra, de frente.')).toBeInTheDocument();
    expect(step.getByRole('link', { name: 'Enviar de novo' })).toHaveAttribute('href', '/pro/cadastro');
  });

  it('shows the open requests on the card when everything is ready, without the old cards', async () => {
    renderPro('/pro');
    const step = await card('Você está pronto para trabalhar');
    expect(step.getByText('1 pedido espera a sua proposta.')).toBeInTheDocument();
    expect(step.getByRole('link', { name: 'Ver pedidos' })).toHaveAttribute('href', '/pro/pedidos');
    expect(screen.getByRole('heading', { name: 'Hoje' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pedidos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Pendências|Seu cadastro/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver minha página' })).toHaveAttribute('href', '/p/ana-souza');
    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the requests below another step', async () => {
    fake.tables.availability = () => ok([]);
    renderPro('/pro');
    await card('Diga quando você pode atender');
    expect(screen.getByRole('heading', { name: 'Pedidos' })).toBeInTheDocument();
    expect(screen.getByText('1 pedido espera a sua proposta.')).toBeInTheDocument();
  });

  it('takes a suspended person to a human, by WhatsApp when there is a number', async () => {
    provider = providerRow({ status: 'suspended' });
    const first = renderPro('/pro');
    expect((await card('O seu cadastro está suspenso')).getByRole('link', { name: 'Falar com uma pessoa' })).toHaveAttribute('href', '/sac');
    first.unmount();
    vi.spyOn(features, 'conciergeWhatsApp', 'get').mockReturnValue('5511900000000');
    renderPro('/pro');
    expect((await card('O seu cadastro está suspenso')).getByRole('link', { name: /Falar com uma pessoa/ })).toHaveAttribute('href', expect.stringContaining('wa.me/5511900000000'));
  });

  it('guesses nothing when a read fails, and tries again', async () => {
    fake.tables.availability = () => ({ data: null, error: { code: '42501', message: 'rls' } });
    renderPro('/pro');
    expect(await screen.findByRole('alert')).toHaveTextContent('Você não tem permissão');
    expect(screen.queryByText('Seu próximo passo')).not.toBeInTheDocument();
  });

  it('reads again after a failure of the connection', async () => {
    fake.rpcs.provider_verification_plan = () => ({ data: null, error: { message: 'offline' } });
    renderPro('/pro');
    await screen.findByRole('alert');
    fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(['documento_selfie'], documents, true));
    await userEvent.click(screen.getByRole('button', { name: /Tentar/ }));
    await card('Você está pronto para trabalhar');
  });

  it('drops the yellow notice of the other screens, which the home replaces', async () => {
    provider = providerRow({ status: 'draft' });
    renderPro('/pro/servicos');
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});
