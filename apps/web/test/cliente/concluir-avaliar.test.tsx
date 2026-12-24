import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CLIENT_ID, bookingRow, newWorld, noAdmin, paymentRow, worldTables, type FakeSupabase, type World } from './fake';
import { atendimento as t, situacaoCliente } from '../../copy/cliente/atendimento';
import { bookingNumber, bookingSteps } from '../../components/cliente/clientBookingModel';
import type { PaymentRow } from '../../services/payments';

// Finish, review, problem and cancel in one screen (plan SC-10), behind ui_journeys.cliente.
const state = vi.hoisted(() => ({ journey: 'opt_in' as 'off' | 'opt_in' | 'on' }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, cliente: state.journey } }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: AtendimentoDetalhe } = await import('../../pages/cliente/AtendimentoDetalhe');
const fake = supabase as unknown as FakeSupabase;

let world: World;

const renderDetail = () =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/atendimentos/book-1']}>
        <Routes>
          <Route path="/atendimentos/:id" element={<AtendimentoDetalhe />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

const transitions = () => fake.rpcCalls.filter(c => c.name === 'transition_booking').map(c => c.args);

const start = (now: string, journey: 'off' | 'opt_in' = 'opt_in') => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(now) });
  localStorage.setItem('we-ui-journeys', JSON.stringify({ cliente: journey }));
  state.journey = journey;
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  fake.reset();
  world = newWorld();
  fake.tables = worldTables(world);
  fake.rpcs = {
    ...noAdmin,
    booking_address: () => ({ data: null, error: null }),
    transition_booking: call => {
      const to = (call as { p_to: string }).p_to;
      world.bookings = [{ ...world.bookings[0], status: to }];
      return { data: to, error: null };
    },
  };
  fake.session = { access_token: 't', user: { id: CLIENT_ID, email: 'maria@example.com' } };
});

afterEach(() => {
  vi.useRealTimers();
});

describe('finishing and reviewing in one screen (plan SC-10)', () => {
  it('"Sim, foi feito" confirms the booking and then asks for the stars', async () => {
    start('2030-01-16T12:00:00Z');
    world.bookings = [bookingRow({ status: 'completed' })];
    world.payments = [paymentRow()];
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: t.sim }));
    await waitFor(() => expect(transitions()).toEqual([{ p_booking: 'book-1', p_to: 'released', p_reason: null }]));
    expect(await screen.findByRole('heading', { name: t.avaliarTitulo })).toBeInTheDocument();
    expect(screen.getByText(situacaoCliente.released)).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText(/4/));
    await userEvent.click(screen.getByRole('button', { name: t.enviar }));
    expect(await screen.findByRole('heading', { name: t.obrigado })).toBeInTheDocument();
    expect(world.reviews[0]).toMatchObject({ booking_id: 'book-1', client_id: CLIENT_ID, rating: 4 });
    expect(screen.getByRole('link', { name: t.chamarDeNovo })).toHaveAttribute('href', '/p/ana-diarista');
    // The old screen's pieces are not shown in the new journey
    expect(screen.queryByText('O que você pode fazer')).not.toBeInTheDocument();
  });

  it('"Tive um problema" sends the reason and marks the booking as with a problem', async () => {
    start('2030-01-16T12:00:00Z');
    world.bookings = [bookingRow({ status: 'completed' })];
    world.payments = [paymentRow()];
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: t.problema }));
    expect(screen.getByRole('heading', { name: t.problema })).toHaveFocus();
    const send = screen.getByRole('button', { name: t.problemaEnviar });
    expect(send).toBeDisabled();
    // transition_booking refuses more than 500 characters
    expect(screen.getByLabelText(t.problemaRotulo)).toHaveAttribute('maxlength', '500');
    await userEvent.type(screen.getByLabelText(t.problemaRotulo), 'Faltou limpar a cozinha');
    await userEvent.click(send);
    await waitFor(() =>
      expect(transitions()).toEqual([{ p_booking: 'book-1', p_to: 'disputed', p_reason: 'Faltou limpar a cozinha' }]),
    );
    expect(await screen.findByText(t.comProblema)).toBeInTheDocument();
  });

  it('after the 7 days, "Tive um problema" sends to a person instead', async () => {
    start('2030-01-30T12:00:00Z');
    world.bookings = [bookingRow({ status: 'completed' })];
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: t.problema }));
    expect(screen.getByText(t.problemaPrazo)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.problemaRotulo)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.sac })).toHaveAttribute('href', '/sac');
  });

  it('a booking not paid through the app gets no stars, only "Chamar de novo"', async () => {
    start('2030-01-16T12:00:00Z');
    world.bookings = [bookingRow({ status: 'released' })];
    renderDetail();
    expect(await screen.findByText(t.semAvaliar)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.enviar })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.chamarDeNovo })).toBeInTheDocument();
  });

  it('between payment and the end, "Tive um problema" opens human help', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'paid' })];
    world.payments = [paymentRow()];
    renderDetail();
    expect(await screen.findByText(t.pago)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.problema }));
    expect(screen.getByText(new RegExp('BOOK-1'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.sac })).toHaveAttribute('href', '/sac');
    expect(screen.queryByRole('button', { name: t.maisOpcoes })).not.toBeInTheDocument();
  });

  it('cancelling sits under "Mais opções" and says what happens', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'accepted' })];
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: t.maisOpcoes }));
    await userEvent.click(screen.getByRole('button', { name: t.cancelar }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(t.cancelarConsequencia.accepted!)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(t.cancelarMotivo), 'Viajei');
    await userEvent.click(within(dialog).getByRole('button', { name: t.cancelarSim }));
    await waitFor(() => expect(transitions()).toEqual([{ p_booking: 'book-1', p_to: 'canceled', p_reason: 'Viajei' }]));
    expect(fake.functionCalls).toEqual([{ name: 'payments-void', body: { booking_id: 'book-1' } }]);
    expect(await screen.findByText(new RegExp(t.cancelado2))).toHaveFocus();
    expect(await screen.findByText(t.cancelado)).toBeInTheDocument();
  });

  it('the history is behind "Mais detalhes"', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'requested' })];
    renderDetail();
    expect(await screen.findByText(t.esperando)).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: t.maisDetalhes });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(screen.getByRole('button', { name: t.menosDetalhes })).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows by itself that the provider accepted', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'requested' })];
    renderDetail();
    expect(await screen.findByText(t.esperando)).toBeInTheDocument();
    world.bookings = [bookingRow({ status: 'accepted' })];
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(await screen.findByText(situacaoCliente.accepted, { selector: 'span.text-sm' })).toBeInTheDocument();
  });

  it('a review sent before the confirmation stays on the screen', async () => {
    start('2030-01-16T12:00:00Z');
    world.bookings = [bookingRow({ status: 'completed' })];
    world.payments = [paymentRow()];
    world.reviews = [{ id: 'rev-1', booking_id: 'book-1', client_id: CLIENT_ID, provider_id: 'prov-1', rating: 3, comment: 'Chegou tarde', published: false, created_at: '2030-01-16T11:00:00Z' }];
    renderDetail();
    expect(await screen.findByText('Chegou tarde')).toBeInTheDocument();
    expect(screen.getByText(t.notaPrivada)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.sim })).toBeInTheDocument();
  });

  it('with the switch off, the old actions and review panel stay', async () => {
    start('2030-01-16T12:00:00Z', 'off');
    world.bookings = [bookingRow({ status: 'completed' })];
    world.payments = [paymentRow()];
    renderDetail();
    expect(await screen.findByText('O que você pode fazer')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.sim })).not.toBeInTheDocument();
  });
});

describe('client booking rules (plan SC-10)', () => {
  it('the step bar follows the status, and "Pago" follows the payments', () => {
    const paid = [paymentRow()] as unknown as PaymentRow[];
    expect(bookingSteps('requested', [], false)).toBeNull();
    expect(bookingSteps('disputed', paid, false)).toBeNull();
    expect(bookingSteps('accepted', [], false)).toEqual(['done', 'current', 'todo', 'todo', 'todo']);
    expect(bookingSteps('in_progress', paid, false)).toEqual(['done', 'done', 'current', 'todo', 'todo']);
    // The database lets a job start without a payment: the bar must not say it was paid
    expect(bookingSteps('in_progress', [], false)?.[1]).toBe('todo');
    expect(bookingSteps('completed', paid, true)?.[4]).toBe('todo');
    expect(bookingSteps('released', paid, true)).toEqual(['done', 'done', 'done', 'done', 'done']);
  });

  it('the booking number is short', () => {
    expect(bookingNumber('ab12cd34-0000')).toBe('AB12CD34');
  });
});
