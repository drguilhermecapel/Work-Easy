import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CLIENT_ID, bookingRow, newWorld, noAdmin, paymentRow, worldTables, type FakeSupabase, type World } from './fake';
import { atendimento as t, situacaoCliente } from '../../copy/cliente/atendimento';
import { bookingNumber, bookingSteps, canReview } from '../../components/cliente/clientBookingModel';
import { forgetRideNetwork } from '../../lib/useRideNetwork';
import type { BookingEventRow } from '../../services/bookings';
import type { PaymentRow } from '../../services/payments';

// Finish, review, problem and cancel in one screen (plan SC-10).
// The rides are part of the site here (surface_rides); without them: test/web/sem-mobilidade.test.tsx
vi.mock('../../lib/useRidesShown', () => ({ useRidesShown: () => ({ shown: true, loading: false }) }));
vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS }),
  };
});
// One occupation whose ratings are not public, so the test does not depend on edits of the catalog
vi.mock('../../catalog', async importOriginal => {
  const original = await importOriginal<typeof import('../../catalog')>();
  return { ...original, loadPolicies: () => Promise.resolve({ diarista: { ratingRanking: true }, 'sem-ranking': { ratingRanking: false } }) };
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

const start = (now: string) => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(now) });
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  forgetRideNetwork();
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

    // Sent without stars: it says what to touch, and nothing leaves
    await userEvent.click(screen.getByRole('button', { name: t.enviar }));
    expect(screen.getByRole('alert')).toHaveTextContent(t.notaFalta);
    expect(screen.getByLabelText('1 estrela')).toHaveFocus();
    expect(world.reviews).toEqual([]);
    await userEvent.click(screen.getByLabelText(/4/));
    expect(screen.queryByText(t.notaFalta)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.enviar }));
    expect(await screen.findByRole('heading', { name: t.obrigado })).toBeInTheDocument();
    expect(world.reviews[0]).toMatchObject({ booking_id: 'book-1', client_id: CLIENT_ID, rating: 4 });
    expect(screen.getByRole('link', { name: t.chamarDeNovo })).toHaveAttribute('href', '/p/ana-diarista');
  });

  it('says that the answer sends the money, only when the payment is kept (DD240)', async () => {
    start('2030-01-16T12:00:00Z');
    world.bookings = [bookingRow({ status: 'completed' })];
    world.payments = [paymentRow({ escrow: true })];
    const { unmount } = renderDetail();
    expect(await screen.findByText(t.foiFeitoRetido)).toBeInTheDocument();
    expect(screen.queryByText(/Se você não responder até/)).not.toBeInTheDocument();
    unmount();
    world.payments = [paymentRow()];
    renderDetail();
    expect(await screen.findByRole('heading', { name: t.foiFeitoTitulo })).toBeInTheDocument();
    expect(screen.queryByText(t.foiFeitoRetido)).not.toBeInTheDocument();
  });

  it('gives the date the kept payment leaves without an answer, and takes a problem until then (DD240)', async () => {
    // Marked as done 3 weeks after the date of the job: the old deadline is long gone
    start('2030-02-07T12:00:00Z');
    world.bookings = [bookingRow({ status: 'completed' })];
    world.payments = [paymentRow({ escrow: true })];
    world.events = [{ id: 'e1', booking_id: 'book-1', from_status: 'in_progress', to_status: 'completed', actor_id: null, reason: null, at: '2030-02-05T13:00:00Z' }];
    renderDetail();
    expect(await screen.findByText(t.foiFeitoPrazo('12/02/2030 10:00'))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.problema }));
    expect(screen.getByRole('button', { name: t.problemaEnviar })).toBeInTheDocument();
    expect(screen.queryByText(t.problemaPrazo)).not.toBeInTheDocument();
  });

  it('"Tive um problema" sends the reason and marks the booking as with a problem', async () => {
    start('2030-01-16T12:00:00Z');
    world.bookings = [bookingRow({ status: 'completed' })];
    world.payments = [paymentRow()];
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: t.problema }));
    expect(screen.getByRole('heading', { name: t.problema })).toHaveFocus();
    const send = screen.getByRole('button', { name: t.problemaEnviar });
    // Sent empty: it says what is missing and goes to the box, and nothing leaves
    await userEvent.click(send);
    expect(screen.getByRole('alert')).toHaveTextContent(t.problemaFalta);
    expect(screen.getByLabelText(t.problemaRotulo)).toHaveFocus();
    expect(transitions()).toEqual([]);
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

  it('paid straight to the professional, the confirmation of the client opens the stars (DD245)', async () => {
    start('2030-01-16T12:00:00Z');
    world.bookings = [bookingRow({ status: 'completed' })];
    renderDetail();
    const confirmed = fake.rpcs.transition_booking;
    fake.rpcs.transition_booking = call => {
      world.events = [{ id: 'e1', booking_id: 'book-1', from_status: 'completed', to_status: 'released', actor_id: CLIENT_ID, reason: null, at: '2030-01-16T12:00:00Z' }];
      return confirmed(call);
    };
    await userEvent.click(await screen.findByRole('button', { name: t.sim }));
    await userEvent.click(await screen.findByLabelText(/5/));
    await userEvent.click(screen.getByRole('button', { name: t.enviar }));
    expect(await screen.findByRole('heading', { name: t.obrigado })).toBeInTheDocument();
    expect(world.reviews[0]).toMatchObject({ booking_id: 'book-1', client_id: CLIENT_ID, rating: 5 });
  });

  it('a booking neither paid through the app nor confirmed by the client gets no stars, only "Chamar de novo"', async () => {
    start('2030-01-16T12:00:00Z');
    world.bookings = [bookingRow({ status: 'released' })];
    renderDetail();
    expect(await screen.findByText(t.semAvaliar)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.enviar })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.chamarDeNovo })).toBeInTheDocument();
  });

  it('asks nothing in the title of a finished service that cannot be rated', async () => {
    start('2030-01-16T12:00:00Z');
    world.bookings = [bookingRow({ status: 'released' })];
    renderDetail();
    expect(await screen.findByRole('heading', { name: t.concluidoTitulo })).toBeInTheDocument();
    expect(screen.queryByText(t.avaliarTitulo)).not.toBeInTheDocument();
  });

  it('says that the rating was sent, and thanks only once', async () => {
    start('2030-01-16T12:00:00Z');
    world.bookings = [bookingRow({ status: 'released' })];
    world.payments = [paymentRow()];
    renderDetail();
    await userEvent.click(await screen.findByLabelText(/5/));
    await userEvent.click(screen.getByRole('button', { name: t.enviar }));
    expect(await screen.findByText(t.notaEnviada)).toHaveFocus();
    expect(await screen.findAllByText(t.obrigado)).toHaveLength(1);
  });

  it('between payment and the end, "Tive um problema" opens human help', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'paid' })];
    world.payments = [paymentRow()];
    renderDetail();
    expect(await screen.findByText(t.pago)).toBeInTheDocument();
    const row = screen.getByText(t.problema).closest('details')!;
    expect(row.open).toBe(false);
    await userEvent.click(screen.getByText(t.problema));
    expect(row.open).toBe(true);
    expect(within(row).getByText(new RegExp('BOOK-1'))).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: t.sac })).toHaveAttribute('href', '/sac');
    // Paid: the database no longer lets the client cancel alone
    expect(screen.queryByRole('button', { name: t.cancelar })).not.toBeInTheDocument();
  });

  it('cancelling sits at the end and says what happens before it is done', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'accepted' })];
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: t.cancelar }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(t.cancelarConsequencia.accepted!)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(t.cancelarMotivo), 'Viajei');
    await userEvent.click(within(dialog).getByRole('button', { name: t.cancelarSim }));
    await waitFor(() => expect(transitions()).toEqual([{ p_booking: 'book-1', p_to: 'canceled', p_reason: 'Viajei' }]));
    expect(fake.functionCalls).toEqual([{ name: 'payments-void', body: { booking_id: 'book-1' } }]);
    expect(await screen.findByText(new RegExp(t.cancelado2))).toHaveFocus();
    expect(await screen.findByText(t.cancelado)).toBeInTheDocument();
  });

  it('a request nobody accepted yet is canceled without looking for a charge, and nothing is paid before the yes', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'requested' })];
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: t.cancelar }));
    expect(screen.queryByRole('heading', { name: /^Pagamento/ })).not.toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t.cancelarSim }));
    expect(await screen.findByText(t.cancelado2)).toBeInTheDocument();
    expect(fake.functionCalls).toEqual([]);
  });

  it('stays canceled and warns not to pay when the open Pix could not be turned off', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'accepted' })];
    fake.functionsHandlers['payments-void'] = () => ({
      data: null,
      error: { name: 'FunctionsHttpError', message: 'non-2xx', context: new Response(JSON.stringify({ ok: false, error: { code: 'upstream_error', message: 'x' } }), { status: 502 }) },
    });
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: t.cancelar }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t.cancelarSim }));
    expect(await screen.findByText(`${t.cancelado2} ${t.cancelarPixAberto}`)).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['invalid_transition', 'Esta mudança de situação não é permitida agora.'],
    ['not_allowed', 'Você não tem permissão para fazer isso.'],
  ])('says in plain words why the database did not cancel (%s)', async (message, sentence) => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'accepted' })];
    fake.rpcs.transition_booking = () => ({ data: null, error: { code: 'P0001', message } });
    renderDetail();
    await userEvent.click(await screen.findByRole('button', { name: t.cancelar }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t.cancelarSim }));
    expect(await screen.findByRole('alert')).toHaveTextContent(sentence);
    expect(screen.queryByText(t.cancelado2)).not.toBeInTheDocument();
  });

  it('the database has the last word on the stars, and the comment stays', async () => {
    start('2030-01-16T12:00:00Z');
    world.bookings = [bookingRow({ status: 'released' })];
    world.payments = [paymentRow()];
    renderDetail();
    await userEvent.click(await screen.findByLabelText('5 estrelas'));
    await userEvent.type(screen.getByLabelText(t.comentario), 'Ótimo trabalho');
    const read = fake.tables.reviews;
    fake.tables.reviews = call => (call.op === 'insert' ? { data: null, error: { code: 'P0001', message: 'review_not_allowed' } } : read(call));
    await userEvent.click(screen.getByRole('button', { name: t.enviar }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A avaliação abre depois que você paga pelo app ou confirma que o serviço foi feito.');
    expect(screen.getByLabelText(t.comentario)).toHaveValue('Ótimo trabalho');
  });

  it('says before the stars are sent when nobody else sees them, only in those occupations', async () => {
    start('2030-01-16T12:00:00Z');
    world.payments = [paymentRow()];
    world.bookings = [bookingRow({ status: 'released', occupation_slug: 'sem-ranking' })];
    const { unmount } = renderDetail();
    expect(await screen.findByText(t.notaPrivada)).toBeInTheDocument();
    unmount();
    world.bookings = [bookingRow({ status: 'released' })];
    renderDetail();
    expect(await screen.findByRole('button', { name: t.enviar })).toBeInTheDocument();
    expect(screen.queryByText(t.notaPrivada)).not.toBeInTheDocument();
  });

  it('the steps, each with its date, stay closed until they are asked for', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'paid' })];
    world.payments = [paymentRow()];
    world.events = [
      { id: 'ev-1', booking_id: 'book-1', from_status: null, to_status: 'requested', actor_id: CLIENT_ID, reason: null, at: '2030-01-10T12:00:00Z' },
      { id: 'ev-2', booking_id: 'book-1', from_status: 'requested', to_status: 'accepted', actor_id: 'prov-1', reason: null, at: '2030-01-10T13:00:00Z' },
    ];
    renderDetail();
    const row = (await screen.findByText(t.etapasTitulo)).closest('details')!;
    expect(row.open).toBe(false);
    await userEvent.click(screen.getByText(t.etapasTitulo));
    const steps = within(row).getAllByRole('listitem').map(item => item.textContent);
    expect(steps).toEqual(['Combinado (feita)10/01/2030 10:00', 'Pago (feita)', 'Em andamento', 'Feito', 'Avaliado']);
  });

  it('a canceled booking says why, and lists only what happened', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'canceled', canceled_reason: 'Viajei' })];
    world.events = [{ id: 'ev-1', booking_id: 'book-1', from_status: 'accepted', to_status: 'canceled', actor_id: CLIENT_ID, reason: null, at: '2030-01-10T13:00:00Z' }];
    renderDetail();
    expect(await screen.findByText(t.cancelado)).toBeInTheDocument();
    expect(screen.getByText('Viajei')).toBeInTheDocument();
    const row = screen.getByText(t.etapasTitulo).closest('details')!;
    expect(within(row).getAllByRole('listitem', { hidden: true })).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'Falar com o profissional' })).not.toBeInTheDocument();
  });

  it('a canceled booking leads to a new request for the same service', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'canceled' })];
    renderDetail();
    expect(await screen.findByRole('link', { name: t.pedirDeNovo })).toHaveAttribute('href', '/pedido?servico=diarista');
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

  const ride = { name: t.transporte };

  it('offers a ride for the professional only while the rides are open', async () => {
    start('2030-01-11T12:00:00Z');
    world.bookings = [bookingRow({ status: 'paid' })];
    fake.rpcs.ride_network_open = () => ({ data: false, error: null });
    const closed = renderDetail();
    expect(await screen.findByText(t.pago)).toBeInTheDocument();
    await waitFor(() => expect(fake.rpcCalls.some(call => call.name === 'ride_network_open')).toBe(true));
    expect(screen.queryByRole('link', ride)).not.toBeInTheDocument();
    closed.unmount();
    forgetRideNetwork();
    fake.rpcs.ride_network_open = () => ({ data: true, error: null });
    renderDetail();
    expect(await screen.findByRole('link', ride)).toHaveAttribute('href', '/atendimentos/book-1/mobilidade');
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

  it('reviews what the database reviews: paid in the app, or confirmed by the client (DD245)', () => {
    const booking = { origin: 'platform', status: 'released', client_id: CLIENT_ID } as const;
    const by = (actor: string | null) => [{ to_status: 'released', actor_id: actor }] as unknown as BookingEventRow[];
    const pay = (status: string) => [paymentRow({ status })] as unknown as PaymentRow[];
    expect(canReview({ ...booking, status: 'completed' }, pay('received'), [])).toBe(true);
    expect(canReview(booking, [], by(CLIENT_ID))).toBe(true);
    expect(canReview(booking, pay('pending'), by(CLIENT_ID))).toBe(true);
    expect(canReview(booking, [], by('admin'))).toBe(false);
    expect(canReview(booking, pay('refunded'), by(CLIENT_ID))).toBe(false);
    expect(canReview(booking, pay('held'), by(CLIENT_ID))).toBe(false);
    expect(canReview({ ...booking, origin: 'own' }, pay('received'), by(CLIENT_ID))).toBe(false);
    expect(bookingSteps('released', [], false, true)?.[4]).toBe('current');
    expect(bookingSteps('released', [], false)?.[4]).toBe('todo');
  });

  it('the booking number is short', () => {
    expect(bookingNumber('ab12cd34-0000')).toBe('AB12CD34');
  });
});
